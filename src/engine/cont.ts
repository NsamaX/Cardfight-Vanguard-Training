// Continuous abilities (CONT) and the rules a card's own STRIDE / G GUARDIAN ability can change.
// CONT effects are not stored: after every change the engine drops the "cont" modifiers and computes them again,
// so they follow the board (a condition that stops holding takes the bonus away at once).
import { parseCode, type Code } from "./code";
import { PLAYERS, lostAll, other, type CardDB } from "./rules";
import { abilityZoneOk } from "./abilities";
import { fieldUnits, type Out } from "./state";
import { cardMatches } from "./vocab/filters";
import type { Ability, Card, CardInstance, Circle, GameState, PlayerId, Resolving } from "./types";
import { OPS } from "./vocab";
import { condsHold } from "./vocab/conditions";

// A stand-in for the resolving ability, so CONT effects can use the same ops and selectors as AUTO/ACT steps
const asResolving = (db: CardDB, owner: PlayerId, inst: CardInstance, key: string, ab: Ability): Resolving => ({
  owner, uid: inst.uid, key, ability: ab, label: `${db[inst.key].name} [CONT]`, optional: false,
  ops: ab.effect, i: 0, asked: true, local: {}, done: {}, usedCircles: [],
});

// Where CONT abilities work: units on the circles, guardians (a CONT with zone GC, e.g. Clemmie's Shield),
// and G zone cards (a CONT with zone G zone, e.g. Cycloned face up, Neon Gyze). A unit that lost all its abilities has none
function contPlaces(s: GameState, p: PlayerId): [string, CardInstance][] {
  const ps = s.players[p];
  return [...Object.entries(ps.circles), ...ps.guardian.map((g) => ["guardian", g]), ...ps.gZone.map((g) => ["gZone", g])]
    .filter((x): x is [string, CardInstance] => !!x[1] && !lostAll(x[1] as CardInstance));
}

// Our CONT abilities with this code that apply now (zone and condition), e.g. the Gyze on VC's no-attack-rear-guards
export function activeConts(db: CardDB, s: GameState, p: PlayerId, name: string): { inst: CardInstance; code: Code }[] {
  const out: { inst: CardInstance; code: Code }[] = [];
  for (const [where, inst] of contPlaces(s, p)) {
    [...db[inst.key].abilities.map((ab, i) => [String(i), ab] as [string, Ability]), ...(inst.grants ?? []).map((ab, i) => ["g" + i, ab] as [string, Ability])].forEach(([key, ab]) => {
      if (ab.kind !== "CONT" || !abilityZoneOk(ab.zone, where) || (where === "gZone" && !ab.zone)) return;
      const codes = ab.effect.map(parseCode).filter((c) => c.name === name);
      if (codes.length && condsHold({ db, s, owner: p, source: inst, key }, ab.cond, "resolve")) out.push(...codes.map((code) => ({ inst, code })));
    });
  }
  return out;
}

export const hasCont = (db: CardDB, s: GameState, p: PlayerId, name: string) => activeConts(db, s, p, name).length > 0;

// Gyze on VC: our units can't be affected by anything other than that card and our guardians (immune-except)
export function immuneTo(db: CardDB, s: GameState, unitOwner: PlayerId, sourceUid: string | undefined): boolean {
  const gyze = activeConts(db, s, unitOwner, "immune-except");
  if (!gyze.length) return false;
  return !gyze.some((g) => g.inst.uid === sourceUid) && !s.players[unitOwner].guardian.some((g) => g.uid === sourceUid);
}

// A card the rules can't put on our circles now: Gyze on VC lets us ride or call only Zeroth Dragons (only-zeroth-dragons)
export function placeBanned(db: CardDB, s: GameState, p: PlayerId, key: string): boolean {
  return hasCont(db, s, p, "only-zeroth-dragons") && db[key].race !== "Zeroth Dragon";
}

// Neon Gyze in the G zone: our trigger effects' Power increase becomes another effect (its code), or undefined
export function triggerPowerReplacement(db: CardDB, s: GameState, p: PlayerId): string | undefined {
  return activeConts(db, s, p, "trigger-power-becomes")[0]?.code.pos[0];
}

export function refreshContinuous(db: CardDB, s: GameState) {
  for (const p of PLAYERS) for (const u of [...fieldUnits(s.players[p]), ...s.players[p].guardian]) {
    if (u.mods.some((m) => m.until === "cont")) u.mods = u.mods.filter((m) => m.until !== "cont");
    if (u.grants?.some((g) => g.fromCont)) u.grants = u.grants.filter((g) => !g.fromCont);
  }
  for (const p of PLAYERS) {
    for (const [circle, inst] of contPlaces(s, p)) {
      // Printed CONT abilities, and CONT abilities granted until the end of the turn (Dianne)
      const conts: [string, Ability][] = [...db[inst.key].abilities.map((ab, i) => [String(i), ab] as [string, Ability]),
        ...(inst.grants ?? []).map((ab, i) => ["g" + i, ab] as [string, Ability])];
      conts.forEach(([key, ab]) => {
        if (ab.kind !== "CONT" || !abilityZoneOk(ab.zone, circle) || (circle === "gZone" && !ab.zone)) return;
        if (!condsHold({ db, s, owner: p, source: inst, key }, ab.cond, "resolve")) return;
        const r = asResolving(db, p, inst, key, ab);
        for (const code of ab.effect) {
          const c = parseCode(code);
          OPS[c.name]?.cont?.({ db, s, owner: p, source: inst, key, r, out: [], c });
        }
      });
    }
  }
}

// A card's grade while it's used for something (e.g. the stride cost: Flap Angel "while paying the cost for STRIDE, grade +2")
export function gradeWhile(db: CardDB, s: GameState, p: PlayerId, inst: CardInstance, mode: string): number {
  let g = db[inst.key].grade;
  db[inst.key].abilities.forEach((ab, i) => {
    if (ab.kind !== "CONT" || !condsHold({ db, s, owner: p, source: inst, key: String(i), mode }, ab.cond, "resolve")) return;
    for (const code of ab.effect) {
      const c = parseCode(code);
      if (c.name === "grade" && c.pos[1] === "self") g += parseInt(c.pos[0], 10) || 0;
    }
  });
  return g;
}

export const strideCostGrade = (db: CardDB, s: GameState, p: PlayerId, inst: CardInstance) => gradeWhile(db, s, p, inst, "stride-cost");

const costOf = (card: Card, kind: Ability["kind"]) => card.abilities.find((a) => a.kind === kind)?.cost ?? [];

// Can these hand cards pay the G unit's stride? Ultimate stride (rules 6.6.3): its own condition (3+ face-up in the G zone)
// and its discard (e.g. a card with the vanguard's name); a normal stride: grades adding up to its STRIDE cost
export function strideCostOk(db: CardDB, s: GameState, p: PlayerId, g: Card, discards: CardInstance[]): boolean {
  const ultimate = g.abilities.find((a) => a.kind === "ULTIMATE STRIDE");
  if (!ultimate) return discards.length > 0 && discards.reduce((n, c) => n + strideCostGrade(db, s, p, c), 0) >= strideGradeNeeded(g);
  if (!condsHold({ db, s, owner: p }, ultimate.cond, "resolve") || !nationOk(g, s.players[p].circles.vc && db[s.players[p].circles.vc.key])) return false;
  const discard = (ultimate.cost ?? []).map(parseCode).find((c) => c.name === "discard");
  const n = parseInt(discard?.pos[0] ?? "1", 10) || 1;
  const vc = s.players[p].circles.vc;
  const env = { db, vcName: vc && db[vc.key].name };
  return discards.length === n && discards.every((d) => cardMatches(db[d.key], discard?.named.filter ?? "", env));
}

// Amaruda: a normal stride's cost may instead be a Soul Blast of these soul cards (CONT stride-cost-sb(n, filter=…) on our VC)
export function strideSoulBlastOk(db: CardDB, s: GameState, p: PlayerId, g: Card, cards: CardInstance[]): boolean {
  const soul = s.players[p].soul;
  if (isUltimate(g) || !cards.length || !cards.every((c) => soul.some((x) => x.uid === c.uid))) return false;
  return activeConts(db, s, p, "stride-cost-sb").some(({ code }) =>
    cards.length === (parseInt(code.pos[0], 10) || 0) && cards.every((c) => cardMatches(db[c.key], code.named.filter ?? "", { db })));
}

// Rules 6.6.3: the G unit's nation must match the vanguard's; a vanguard with no nation takes only Cray Elemental G units.
// "all" (Cray Elemental, from all clans and nations) matches any nation
function nationOk(g: Card, vc?: Card): boolean {
  if (g.nation === "all" || vc?.nation === "all") return true;
  if (!vc?.nation) return g.clan === "Cray Elemental";
  return g.nation === vc.nation;
}

export const isUltimate = (g: Card) => g.abilities.some((a) => a.kind === "ULTIMATE STRIDE");

// A G zone card the stride step can stride: a face-down G unit, or a card whose ULTIMATE STRIDE works from the G zone (Neon Gyze, face up)
export const strideable = (db: CardDB, inst: CardInstance) =>
  (!inst.faceUp && db[inst.key].type === "g-unit") || db[inst.key].abilities.some((a) => a.kind === "ULTIMATE STRIDE" && a.zone === "G zone");

// Does the unit on this circle have an active CONT with this code (e.g. attack-hit-always)?
export function contEffect(db: CardDB, s: GameState, p: PlayerId, circle: Circle, name: string): boolean {
  const inst = s.players[p].circles[circle];
  if (!inst || lostAll(inst)) return false;
  return db[inst.key].abilities.some((ab, i) => ab.kind === "CONT" && abilityZoneOk(ab.zone, circle) && ab.effect.some((e) => parseCode(e).name === name)
    && condsHold({ db, s, owner: p, source: inst, key: String(i) }, ab.cond, "resolve"));
}

// Why the unit on this circle can't attack, if a keyword forbids it: Restraint (unless lost this turn, lose-ability),
// or Lord while we have a unit of another clan
export function attackBan(db: CardDB, s: GameState, p: PlayerId, circle: Circle): "err.restraint" | "err.lord" | undefined {
  const ps = s.players[p], inst = ps.circles[circle];
  if (!inst) return undefined;
  if (!inst.usedThisTurn.includes("lost:Restraint") && hasKeyword(db, s, p, circle, "Restraint")) return "err.restraint";
  const clan = db[inst.key].clan;
  if (hasKeyword(db, s, p, circle, "Lord") && fieldUnits(ps).some((u) => db[u.key].clan !== clan)) return "err.lord";
  return undefined;
}

// cant-attack-VC(self) (Ningal): this unit can't attack a vanguard while the CONT holds
export const targetBan = (db: CardDB, s: GameState, p: PlayerId, attacker: Circle, target: Circle): boolean =>
  target === "vc" && contEffect(db, s, p, attacker, "cant-attack-VC");

const hasKeyword = (db: CardDB, s: GameState, p: PlayerId, circle: Circle, word: string) => {
  const inst = s.players[p].circles[circle]!;
  return !lostAll(inst) && db[inst.key].abilities.some((ab, i) => ab.kind === "CONT" && abilityZoneOk(ab.zone, circle)
    && ab.effect.includes(`keyword(${word})`) && condsHold({ db, s, owner: p, source: inst, key: String(i) }, ab.cond, "resolve"));
};

// opp-guard-min(n) (Bartholomew): the fewest hand cards the defender may call to GC at once (0 is always allowed); 1 = no limit
export function guardMin(db: CardDB, s: GameState, attacker: PlayerId): number {
  let min = 1;
  for (const [circle, inst] of Object.entries(s.players[attacker].circles) as [Circle, CardInstance | undefined][]) {
    if (!inst || lostAll(inst)) continue;
    db[inst.key].abilities.forEach((ab, i) => {
      if (ab.kind !== "CONT" || !abilityZoneOk(ab.zone, circle) || !condsHold({ db, s, owner: attacker, source: inst, key: String(i) }, ab.cond, "resolve")) return;
      for (const code of ab.effect) { const c = parseCode(code); if (c.name === "opp-guard-min") min = Math.max(min, parseInt(c.pos[0], 10) || 1); }
    });
  }
  return min;
}

// Costs a CONT makes an attack pay (attack-tax(cost, RC): rear-guards attacking a vanguard), from either player's units,
// and the defender's own effects (Honoly's opp-attack-tax(cost, RC, from=battle-5): from the fifth battle of the turn)
export function attackTaxes(db: CardDB, s: GameState, attacker: Circle, target: Circle): string[] {
  if (attacker === "vc" || target !== "vc") return [];
  const out = PLAYERS.flatMap((p) => activeConts(db, s, p, "attack-tax").filter((x) => x.code.pos[1] === "RC").map((x) => x.code.pos[0]));
  for (const e of s.players[other(s.turnPlayer)].effects ?? []) {
    const c = parseCode(e.code);
    const from = Number(c.named.from?.match(/^battle-(\d+)$/)?.[1] ?? 1);
    if (c.name === "opp-attack-tax" && c.pos[1] === "RC" && (s.battlesThisTurn ?? 0) >= from) out.push(c.pos[0]);
  }
  return out;
}

// Pay a cost the rules ask for (not an ability's): uses the same ops; false = can't be paid
export function payRuleCost(db: CardDB, s: GameState, p: PlayerId, code: string, label: string, out: Out, check = false): boolean {
  const c = parseCode(code);
  const vc = s.players[p].circles.vc!;
  const r: Resolving = { owner: p, uid: vc.uid, key: "rule", ability: { kind: "AUTO", effect: [] }, label, optional: false, ops: [code], i: 0, asked: true, local: {}, done: {}, usedCircles: [] };
  const ctx = { db, s, owner: p, source: vc, key: "rule", r, out, c };
  const spec = OPS[c.name];
  if (!spec || (spec.canPay && !spec.canPay(ctx))) return false;
  if (!check) spec.run(ctx);
  return true;
}

// The grade total a G unit's STRIDE cost asks for: discard(n, grade-sum≥N); the rules' 3 when the card doesn't say
export function strideGradeNeeded(card: Card): number {
  for (const code of costOf(card, "STRIDE")) {
    const m = parseCode(code).pos.join(",").match(/grade-sum≥(\d+)/);
    if (m) return +m[1];
  }
  return 3;
}

// The hand card a G guardian's cost discards: discard(1, filter=…); the rules' Heal trigger when the card doesn't say
export function guardianDiscardFilter(card: Card): string {
  for (const code of costOf(card, "G GUARDIAN")) {
    const c = parseCode(code);
    if (c.name === "discard" && c.named.filter) return c.named.filter;
  }
  return "heal";
}
