// One ability → a board where it should trigger (or, for a negative case, where one condition or cost fails) and the real actions
// that set it off. Card positions come from the ability's zone and timing; conditions and costs are met by setting the board
import { parseCode, quoted, type Code } from "../engine/code";
import { emit } from "../engine/abilities";
import type { CardDB } from "../engine/rules";
import { locate, pull, reset, type Out } from "../engine/state";
import { condTerms, checkTerm } from "../engine/vocab/conditions";
import { counterRef } from "../engine/vocab/counters";
import { cardMatches } from "../engine/vocab/filters";
import { guardianDiscardFilter } from "../engine/cont";
import { placeMate } from "../engine/zones";
import type { Ability, Action, Card, CardInstance, Circle, GameState, MoveEvent, PlayerId, Zone } from "../engine/types";
import { Builder, fillersFor, isFiller, type Fillers } from "./board";

export const OWNER: PlayerId = "me";
const OPP: PlayerId = "bot";

// A scripted step: taken when the game waits for a free decision (not an ability's question)
// (an action can be worked out from the board at that moment, e.g. whether a unit behind the attacker can boost)
export type Step = { player: PlayerId; action: Action | ((s: GameState) => Action) } | { change: (db: CardDB, s: GameState, out: Out) => void; what: string };

// opp-turn: the same timing during the opponent's turn (its stride step, after it strode), for abilities that don't need our turn
export type Variant = { kind: "positive" } | { kind: "opp-turn" } | { kind: "cond-false"; term: string } | { kind: "cost-short"; code: string };

export interface Plan {
  start: GameState;
  steps: Step[];
  uid: string;           // the checked card
  key: string;           // the ability's key on it
  label: string;         // the ability's label in the game log
  notes: string[];       // conditions that don't hold before the timing (setup gaps)
}

export type Built = { plan: Plan } | { skip: string };

// The ability's key on the card and the label the engine logs for it ("Name [AUTO 2]" when the card has several of that kind)
export const abilityKey = (idx: number) => String(idx);
export function labelOf(card: Card, idx: number): string {
  const ab = card.abilities[idx];
  if (ab.kind === "ACT") return `${card.name} [ACT]`;
  const same = card.abilities.filter((a) => a.kind === ab.kind);
  return same.length > 1 ? `${card.name} [${ab.kind} ${same.indexOf(ab) + 1}]` : `${card.name} [${ab.kind}]`;
}

export const RUNTIME_TERMS = /^(battle-phase|own-turn|opp-vc-attacking|self-boosted|souled-name|rode|called-has-hollow|attack-count|self-hollowed)|^(souled|called|returned|charged|stood|milled|soul-charged|hollow-milled|called-power|self-power|dropped)/;

export function build(db: CardDB, card: Card, idx: number, v: Variant): Built {
  const ab = card.abilities[idx];
  const t = parseCode(ab.timing ?? "");
  const defending = ab.kind === "AUTO" && (t.name === "attacked" || (t.name === "step" && t.pos[0] === "guard") || (t.name === "enter" && t.pos[0] === "GC")
    || (t.name === "discarded" && t.named.as === "g-guardian-cost"));
  const b = new Builder(db, defending ? OPP : OWNER);
  const own = fillersFor(db, card.clan, card.race, "A");
  const opp = fillersFor(db, "Filler Clan", "Filler", "B");
  base(b, own, OWNER);
  base(b, opp, OPP);

  const placed = place(b, card, ab, t, own);
  if (typeof placed === "string") return { skip: placed };
  const c = placed;
  seedFilters(b, card, ab);

  seedCosts(b, ab, c, own);
  const lbNeed = seedVanguardAbility(b, ab);
  if (lbNeed) return { skip: lbNeed };
  for (const term of (ab.cond ?? []).flatMap(condTerms)) {
    const r = setTerm(b, card, c, term, true, own, idx);
    if (r) return { skip: r };
  }
  const plan: Step[] = [];
  const r = timing(b, card, ab, t, c, own, plan, v);
  if (typeof r === "string") return { skip: r };

  if (v.kind === "cond-false") {
    const r2 = setTerm(b, card, c, v.term, false, own, idx);
    if (r2) return { skip: r2 };
  }
  if (v.kind === "cost-short") {
    const r3 = shortOf(b, c, v.code);
    if (r3) return { skip: r3 };
  }
  const s = b.done();
  const notes = (ab.cond ?? []).flatMap(condTerms).filter((term) => !RUNTIME_TERMS.test(term) && !(v.kind === "cond-false" && v.term === term)
    && !checkTerm({ db, s, owner: OWNER, source: locate(s, c.uid)?.inst, key: abilityKey(idx) }, term, "trigger")).map((term) => `condition ${term} doesn't hold on the board`);
  return { plan: { start: s, steps: plan, uid: c.uid, key: abilityKey(idx), label: labelOf(card, idx), notes } };
}

// A CONT ability's board: the card where its zone says, its conditions met (or, for a negative case, one of them failing).
// own-turn fails on the opponent's turn
export function buildCont(db: CardDB, card: Card, idx: number, v: Variant): { s: GameState; uid: string } | { skip: string } {
  const ab = card.abilities[idx];
  if (ab.zone === "hand") return { skip: "a CONT in hand is read by the rules while a cost is paid" };
  const b = new Builder(db, OWNER);
  const own = fillersFor(db, card.clan, card.race, "A");
  base(b, own, OWNER);
  base(b, fillersFor(db, "Filler Clan", "Filler", "B"), OPP);
  let c: CardInstance;
  if (ab.zone === "GC") { c = b.inst(card.key); b.ps(OWNER).guardian.push(c); }
  else {
    const placed = place(b, card, ab, parseCode(""), own);
    if (typeof placed === "string") return { skip: placed };
    c = placed;
  }
  seedFilters(b, card, ab);
  for (const term of (ab.cond ?? []).flatMap(condTerms)) {
    if (term === "own-turn") continue;
    const r = setTerm(b, card, c, term, true, own, idx);
    if (r) return { skip: r };
  }
  if (v.kind === "cond-false") {
    if (v.term === "own-turn") b.s.turnPlayer = OPP;
    else { const r = setTerm(b, card, c, v.term, false, own, idx); if (r) return { skip: r }; }
  }
  return { s: b.done(), uid: c.uid };
}

// ---------- The board both sides start with ----------

function base(b: Builder, f: Fillers, p: PlayerId) {
  b.put(p, "vc", f.g3);
  b.put(p, "front_right", f.g2);
  for (const c of ["back_left", "back_center", "back_right"] as Circle[]) b.put(p, c, f.g1);
  if (p === OPP) b.put(p, "front_left", f.g2);
  for (const k of [f.g0, f.g1, f.g2, f.g3, f.heal]) b.add(p, "hand", k);
  b.add(p, "soul", f.g1, 5);
  for (const k of [f.g0, f.g1, f.g2, f.g3]) b.add(p, "drop", k, 2);
  b.add(p, "damage", f.g2, 4);
  if (p === OPP) b.ps(p).damage.splice(3);
  b.add(p, "gZone", f.g, 3, true);
  b.add(p, "gZone", f.g, 4, false);
  b.add(p, "gZone", f.gg, 2, false);
  for (let i = 0; i < 8; i++) for (const k of [f.g0, f.g1, f.g2, f.g3]) b.add(p, "deck", k);
}

// ---------- Where the checked card starts ----------

function place(b: Builder, card: Card, ab: Ability, t: Code, f: Fillers): CardInstance | string {
  const isGUnit = card.type === "g-unit";
  const self = t.pos.includes("self");
  const zone = ab.zone ?? "";
  let where: string;
  if (ab.kind === "ACT") where = zone === "G zone" ? "gZone" : zone === "drop" || zone === "soul" ? zone : zone === "VC" || isGUnit ? "vc" : "front_left";
  else if (self && t.name === "enter" && card.type === "g-guardian") where = t.pos[0] === "GC" ? "gZone" : "none";
  else if (self && t.name === "enter" && isGUnit) where = t.pos[0] === "VC" ? "gZone" : "none";
  else if (self && t.name === "enter" && t.pos[0] === "GC" && t.named.from === "RC") where = "front_left";
  else if (self && t.name === "enter") where = t.named.from === "drop" ? "drop" : "hand";
  else if (self && (t.name === "move" || t.name === "to-drop")) where = fromZone(t.named.from) ?? "front_left";
  else if (self && t.name === "discarded") where = "hand";
  else if (self && t.name === "retired") where = "front_left";
  else if (self && t.name === "boost") where = t.named.target === "VC" ? "back_center" : "back_left";
  else if (t.name === "attack-hit" && t.pos[0] === "boosted") where = "back_left";
  else if (self && t.name === "battle-end" && t.named.did === "boost-RC") where = "back_left";
  else if (self && (t.name === "ridden-upon" || t.name === "drive-check" || t.name === "legion")) where = "vc";
  else if (self && t.name === "removed-for-g-assist") where = "hand";
  else if (zone === "VC" || zone === "VC/G zone" || (zone === "" && isGUnit)) where = "vc";
  else if (zone.startsWith("RC") || zone.includes("/RC") || zone === "") where = "front_left";
  else if (zone === "drop" || zone === "bind" || zone === "hand") where = zone;
  else if (zone === "GC") where = "hand";
  else if (zone === "G zone") where = "gZone";
  else return `no starting place for zone ${zone}`;

  if (where === "none") return `${card.type} can't be placed for ${ab.timing}`;
  if (where === "vc") {
    if (isGUnit) {
      b.ps(OWNER).heart = b.ps(OWNER).circles.vc;
      b.s.strodeThisTurn = true;
    }
    return b.put(OWNER, "vc", card.key);
  }
  if (where === "gZone") {
    // A card that isn't a G card is in the G zone face up (Twitterun, Neon Gyze)
    return b.add(OWNER, "gZone", card.key, 1, !isGUnit && card.type !== "g-guardian")[0];
  }
  if (isGUnit) return `a G unit can't start in ${where}`;
  if (["front_left", "back_left", "back_center", "front_right", "back_right"].includes(where)) {
    if (card.grade > 3) return "grade above 3 on RC";
    return b.put(OWNER, where as Circle, card.key);
  }
  void f;
  if (where === "guardian") { const g = b.inst(card.key); b.ps(OWNER).guardian.push(g); return g; }
  return b.add(OWNER, where as "hand" | "drop" | "bind" | "soul", card.key)[0];
}

function fromZone(z?: string): string | undefined {
  return z === "RC" ? "front_left" : z === "VC" ? "vc" : z === "hand" || z === "drop" || z === "soul" || z === "bind" ? z : z === "deck" ? "deck" : z === "GC" ? "guardian" : undefined;
}

// ---------- Cards the ability's filters ask for ----------

const FILTER_RE = /filter=((?:[^,()]|\([^()]*\))+)/g;
const COUNTER_FILTER_RE = /(count-in-drop|count-in-soul|count-rc|G-faceup)\(([^)]*\)?)\)/g;

// Real cards (not fillers) that pass a filter, best first: the card's own clan, then lower grades
function realMatches(db: CardDB, card: Card, flt: string, wantG = false): Card[] {
  const env = { db, source: card, sourceKey: card.key };
  return Object.values(db).filter((c) => !isFiller(c.key) && (wantG ? c.type === "g-unit" || c.type === "g-guardian" : c.type === "normal" || c.type === "trigger"))
    .filter((c) => { try { return cardMatches(c, flt, env); } catch { return false; } })
    .sort((a, z) => (a.clan === card.clan ? 0 : 1) - (z.clan === card.clan ? 0 : 1) || a.grade - z.grade);
}

// A filter the ability counts (count-in-soul(…), …) that no real card in the library passes: the board can't hold one
export function uncountable(db: CardDB, card: Card, ab: Ability): string | undefined {
  const codes = [...(ab.cost ?? []), ...ab.effect, ...(ab.cond ?? [])].join(" ; ");
  return [...codes.matchAll(COUNTER_FILTER_RE)].map((m) => m[2].trim()).find((flt) => flt && !realMatches(db, card, flt, /G-GUARDIAN/.test(flt)).length);
}

function filtersIn(ab: Ability): string[] {
  const codes = [...(ab.cost ?? []), ...ab.effect, ...(ab.cond ?? [])].join(" ; ");
  return [...[...codes.matchAll(FILTER_RE)].map((m) => m[1].trim()), ...[...codes.matchAll(COUNTER_FILTER_RE)].map((m) => m[2].trim()).filter(Boolean)];
}

function seedFilters(b: Builder, card: Card, ab: Ability) {
  for (const flt of new Set(filtersIn(ab))) {
    if (/that-card|milled/.test(flt)) continue;
    const wantG = /G-GUARDIAN/.test(flt);
    const found = realMatches(b.db, card, flt, wantG).filter((c) => c.key !== card.key || /same-name/.test(flt));
    const picks = [...new Map(found.map((c) => [c.key, c])).values()].slice(0, 2);
    for (const c of picks) {
      if (wantG) { b.add(OWNER, "gZone", c.key, 1, false); continue; }
      b.add(OWNER, "drop", c.key, 3);
      b.add(OWNER, "hand", c.key);
      b.add(OWNER, "soul", c.key, 3);
      b.top(OWNER, c.key);
    }
  }
  // same-name costs and filters (flip-G-up(1, filter=same-name), SB of the same card): copies of the card itself
  if (filtersIn(ab).some((f) => f.includes("same-name")) && card.type === "g-unit") b.add(OWNER, "gZone", card.key, 2, false);
}

// Enough of each resource the costs take: soul for SB(n), face-up damage for CB(n), hand cards for discard(n),
// and rear-guards matching the filter of costs that move our own rear-guards
const RC_COSTS = new Set(["retire-own", "rc-to-soul", "rc-to-deck-bottom", "rest-own", "lock-own", "bind-own"]);
// lb-change (Doxic) works on one of our vanguard's Limit Break abilities: the vanguard is a real card that has one
function seedVanguardAbility(b: Builder, ab: Ability): string | undefined {
  const lb = ab.effect.map(parseCode).find((k) => k.name === "lb-change");
  if (!lb) return;
  const want = `LB(${lb.named.from})`;
  const card = Object.values(b.db).find((x) => !isFiller(x.key) && x.type !== "g-unit" && x.abilities.some((a) => (a.cond ?? []).some((cd) => condTerms(cd).includes(want))));
  if (!card) return `no card in the library has a ${want} ability for lb-change`;
  b.ps(OWNER).circles.vc = b.inst(card.key);
}

function seedCosts(b: Builder, ab: Ability, c: CardInstance, f: Fillers) {
  const ps = b.ps(OWNER);
  const free: Circle[] = ["back_right", "front_right", "back_left", "back_center"];
  for (const code of ab.cost ?? []) {
    const k = parseCode(code), n = parseInt(k.pos[0], 10) || 1;
    if (k.name === "SB") while (ps.soul.length < n + 1) b.add(OWNER, "soul", f.g1);
    if (k.name === "CB") while (ps.damage.length < Math.min(5, n)) b.add(OWNER, "damage", f.g2);
    if (k.name === "discard") while (ps.hand.length < n + 2) b.add(OWNER, "hand", f.g1);
    if (RC_COSTS.has(k.name) && k.named.filter) {
      const flt = k.named.filter;
      const env = { db: b.db, source: b.db[c.key], sourceKey: c.key, sourceUid: c.uid };
      const fits = (key: string, uid?: string) => cardMatches(b.db[key], flt, { ...env, uid });
      const have = Object.values(ps.circles).filter((u) => u && u.uid !== c.uid && fits(u.key, u.uid)).length;
      if (have >= n) continue;
      const key = [f.g0, f.g1, f.g2, f.g3].find((x) => fits(x)) ?? realMatches(b.db, b.db[c.key], flt).find((x) => x.grade <= 3 && x.type !== "trigger" || x.type === "trigger")?.key;
      if (!key) continue;
      for (let i = have; i < n; i++) { const at = free.shift(); if (at && ps.circles[at]?.uid !== c.uid) b.put(OWNER, at, key); }
    }
  }
}

// ---------- Conditions ----------

const COMPARE = /^(.+?)(≥|≤|=)(\d+)$/;

// Make a condition term hold (or fail); a returned string = the board can't be set that way
function setTerm(b: Builder, card: Card, c: CardInstance, term: string, hold: boolean, f: Fillers, idx: number): string | undefined {
  const ps = b.ps(OWNER), opp = b.ps(OPP);
  const call = term.match(/^([\w/-]+)\((.*)\)$/);
  const name = call ? call[1] : term, arg = call ? call[2] : "";
  const onVc = ps.circles.vc?.uid === c.uid;
  const striding = card.type === "g-unit" && ps.gZone.some((g) => g.uid === c.uid);   // it will stride: it counts for GB and its heart is the vanguard now
  const gFaceUp = (n: number) => {
    const ups = ps.gZone.filter((g) => g.faceUp), downs = ps.gZone.filter((g) => !g.faceUp);
    for (const g of ups.slice(n)) g.faceUp = false;
    for (const g of downs.slice(0, Math.max(0, n - ups.length))) g.faceUp = true;
  };
  switch (name) {
    case "GB": {
      const n = +arg, g = (onVc && card.type === "g-unit") || striding ? 1 : 0;
      if (hold) gFaceUp(Math.max(0, n - g));
      else if (n - 1 - g < 0) return "GB can't fail with a G unit on VC";
      else gFaceUp(n - 1 - g);
      return;
    }
    case "LB": { const n = +arg; ps.damage.splice(hold ? 5 : n - 1); while (ps.damage.length < (hold ? n : 0)) b.add(OWNER, "damage", f.g2); return; }
    case "1/turn": if (!hold) c.usedThisTurn.push(abilityKey(idx)); return;
    case "hand>opp-hand": case "hand<opp-hand": {
      const more = (name === "hand>opp-hand") === hold ? OWNER : OPP, less = more === OWNER ? OPP : OWNER;
      while (b.ps(more).hand.length <= b.ps(less).hand.length + 1) b.add(more, "hand", f.g1);
      return;
    }
    case "own-non-clan": {
      const opF = fillersFor(b.db, "Filler Clan", "Filler", "B");
      if (hold) b.put(OWNER, "back_right", opF.g1);
      return;
    }
    case "middle-column-other-unit": {
      // with a filter (Mint: a "Witch" unit), a real card that matches when it holds, a filler that doesn't when it fails
      const pick = arg ? realMatches(b.db, card, `${arg} & normal-unit`).find((x) => x.grade <= 2)?.key : f.g1;
      if (!pick) return `no card for middle-column-other-unit(${arg})`;
      if (hold) b.put(OWNER, "back_center", pick); else if (arg) b.put(OWNER, "back_center", f.g1); else delete ps.circles.back_center;
      return;
    }
    case "not-self-hollowed": c.hollowed = !hold; return;
    case "self-hollowed": if (!hold) c.hollowed = false; else c.hollowed = true; return;
    case "vc-name": case "heart-name": {
      const word = quoted(arg);
      const target = name === "heart-name" ? ps.heart : ps.circles.vc;
      const has = (i?: CardInstance) => !!i && b.db[i.key].name.includes(word);
      if (name === "vc-name" && onVc) return has(c) === hold ? undefined : "vc-name can't change: the checked card is the vanguard";
      if (hold) {
        if (name === "vc-name" && has(ps.heart)) return;
        if (has(target)) return;
        const pick = realMatches(b.db, card, `name("${word}") & normal-unit`).sort((a, z) => z.grade - a.grade)[0];
        if (!pick) return `no card named "${word}" for ${name}`;
        const inst = b.inst(pick.key);
        if (name === "heart-name" && striding) ps.circles.vc = inst;
        else if (name === "heart-name" || (ps.circles.vc && b.db[ps.circles.vc.key].type === "g-unit")) ps.heart = inst;
        else ps.circles.vc = inst;
        if (name === "heart-name" && !striding && b.db[ps.circles.vc!.key].type !== "g-unit") { ps.circles.vc = b.inst(f.g); b.s.strodeThisTurn = true; }
      } else {
        if (name === "heart-name" && striding && has(ps.circles.vc)) ps.circles.vc = b.inst(f.g3);
        if (has(ps.heart)) ps.heart = b.inst(f.g3);
        if (name === "vc-name" && has(ps.circles.vc)) ps.circles.vc = b.inst(f.g3);
      }
      return;
    }
    case "vc-is": {
      if (onVc) return cardMatches(b.db[c.key], arg, { db: b.db }) === hold ? undefined : "vc-is can't change: the checked card is the vanguard";
      const pick = hold ? realMatches(b.db, card, `${arg} & normal-unit`).sort((a, z) => z.grade - a.grade)[0]?.key : f.g3;
      if (!pick) return `no card for vc-is(${arg})`;
      ps.circles.vc = b.inst(pick);
      return;
    }
    case "vc-clan": {
      if (onVc) return (b.db[c.key].clan === (quoted(arg) || arg)) === hold ? undefined : "vc-clan can't change: the checked card is the vanguard";
      const clan = hold ? quoted(arg) || arg : "Filler Clan";
      ps.circles.vc = b.inst(fillersFor(b.db, clan, "Filler", clan === "Filler Clan" ? "B" : "A").g3);
      return;
    }
    case "name-in-drop": {
      const word = quoted(arg);
      if (!hold) { ps.drop = ps.drop.filter((i) => !b.db[i.key].name.includes(word)); return; }
      const pick = realMatches(b.db, card, `name("${word}")`)[0];
      if (!pick) return `no card named "${word}" for name-in-drop`;
      b.add(OWNER, "drop", pick.key);
      return;
    }
    case "vc-legion": case "self-legion":
      if (name === "self-legion" && !onVc) return "self-legion needs the checked card on VC";
      if (hold) ps.mate = b.inst(f.g3); else ps.mate = undefined;
      return;
    case "opp-no-ride-last-turn": opp.rodeLastTurn = hold ? undefined : true; return;
    case "legioned-this-turn": ps.legionTurn = hold ? b.s.turn : undefined; if (hold && !ps.mate) ps.mate = b.inst(f.g3); return;
    case "self-boosted": return;
    case "opp-turn": b.s.turnPlayer = hold ? OPP : OWNER; return;
    case "self-faceup": c.faceUp = hold; return;
    case "opp-vc-attacking": return hold ? undefined : `${name} depends on the timing`;
    case "battle-phase": case "own-turn": case "souled-name": case "rode": case "called-has-hollow": case "while":
      return hold ? undefined : `${name} depends on the timing`;
  }
  const m = term.match(COMPARE);
  const ref = m && counterRef(m[1]);
  if (!m || !ref) return `unknown condition ${term}`;
  const [counter, carg] = ref, op = m[2], n = +m[3];
  // The value to set: holds → exactly n (≥, ≤, =); fails → one below (≥) or above (≤, =)
  const want = hold ? n : op === "≥" ? n - 1 : op === "=" && n > 0 ? n - 1 : n + 1;
  if (want < 0) return `${term} can't fail`;
  return setCounter(b, card, c, counter, carg, want, f);
}

function setCounter(b: Builder, card: Card, c: CardInstance, counter: string, arg: string, n: number, f: Fillers): string | undefined {
  const ps = b.ps(OWNER), opp = b.ps(OPP);
  const fit = (list: CardInstance[], flt: string) => list.filter((i) => cardMatches(b.db[i.key], flt, { db: b.db, source: card, sourceKey: card.key, sourceUid: c.uid, uid: i.uid }));
  const sizePile = (pile: "drop" | "soul" | "hand" | "damage", key: string) => {
    const list = ps[pile];
    const keep = list.filter((i) => i.uid === c.uid);
    const rest = list.filter((i) => i.uid !== c.uid);
    while (rest.length + keep.length < n) rest.push(b.inst(key));
    ps[pile] = [...keep, ...rest.slice(0, Math.max(0, n - keep.length))];
  };
  switch (counter) {
    case "GB": return setTerm(b, card, c, `GB(${n})`, true, f, -1);
    case "vc-grade": case "opp-vc-grade": {
      const side = counter === "vc-grade" ? ps : opp;
      if (side.circles.vc?.uid === c.uid) return b.db[c.key].grade === n ? undefined : "vc-grade can't change: the checked card is the vanguard";
      if (side.circles.vc && b.db[side.circles.vc.key].grade === n) return;
      const fs = counter === "vc-grade" ? f : fillersFor(b.db, "Filler Clan", "Filler", "B");
      if (n > 3) return `${counter}=${n} needs a G unit`;
      side.circles.vc = b.inst([fs.g0, fs.g1, fs.g2, fs.g3][n]);
      return;
    }
    case "drop": case "drop-count": sizePile("drop", f.g1); return;
    case "soul": sizePile("soul", f.g1); return;
    case "hand": sizePile("hand", f.g1); return;
    case "damage": if (n > 5) return "damage above 5"; sizePile("damage", f.g2); return;
    case "count-in-drop": case "count-in-soul": case "G-faceup": {
      const pile = counter === "count-in-drop" ? "drop" : counter === "count-in-soul" ? "soul" : "gZone";
      const list = pile === "gZone" ? ps.gZone.filter((g) => g.faceUp) : ps[pile];
      const have = fit(list, arg);
      if (have.length > n) { const drop = new Set(have.slice(n).map((i) => i.uid)); ps[pile] = ps[pile].filter((i) => !drop.has(i.uid)); return; }
      const pick = realMatches(b.db, card, arg, pile === "gZone")[0] ?? (fit([b.inst(f.g1)], arg).length ? b.db[f.g1] : undefined);
      if (!pick) return `no card for ${counter}(${arg})`;
      for (let i = have.length; i < n; i++) b.add(OWNER, pile, pick.key, 1, true);
      return;
    }
    case "rc-count": case "count-rc": case "opp-rc-count": {
      const side = counter === "opp-rc-count" ? opp : ps;
      const circles: Circle[] = ["front_right", "back_left", "back_center", "back_right", "front_left"];
      const units = circles.filter((x) => side.circles[x] && side.circles[x]!.uid !== c.uid && (counter !== "count-rc" || fit([side.circles[x]!], arg).length));
      if (units.length > n) { for (const x of units.slice(n)) delete side.circles[x]; return; }
      const pick = counter === "count-rc" ? realMatches(b.db, card, arg).find((k) => k.grade <= 3 && k.type === "normal") ?? (fit([b.inst(f.g1)], arg).length ? b.db[f.g1] : undefined) : b.db[f.g1];
      if (!pick) return `no card for count-rc(${arg})`;
      let need = n - units.length;
      for (const x of circles) {
        if (need <= 0) break;
        const u = side.circles[x];
        if (u?.uid === c.uid || (u && units.includes(x))) continue;
        side.circles[x] = b.inst(pick.key);
        need--;
      }
      return need > 0 ? `not enough circles for ${counter}≥${n}` : undefined;
    }
    case "opp-vc-power": {
      const vc = opp.circles.vc!;
      vc.mods.push({ stat: "power", value: n - (b.db[vc.key].power ?? 0), source: "check", until: "turn-end" });
      return;
    }
    case "hollowed": {
      const units = Object.values(ps.circles).filter((u): u is CardInstance => !!u);
      units.forEach((u, i) => { u.hollowed = i < n; });
      return units.length < n ? "not enough units to hollow" : undefined;
    }
    case "attack-count": b.s.battlesThisTurn = n - 1; return;
    case "damaged-this-turn": ps.damagedThisTurn = n; return;
    case "opp-vc-attacks": b.s.vcAttacksThisTurn = n; return;
    case "opp-hand": { while (opp.hand.length < n) b.add(OPP, "hand", f.g1); opp.hand.splice(n); return; }
    case "vc-power": {
      const vc = ps.circles.vc!;
      if (vc.uid === c.uid) return "vc-power can't change: the checked card is the vanguard";
      vc.mods.push({ stat: "power", value: n - (b.db[vc.key].power ?? 0), source: "check", until: "turn-end" });
      return;
    }
  }
  return `${counter} depends on the ability's own steps`;
}

// ---------- A cost that can't be paid ----------

function shortOf(b: Builder, c: CardInstance, code: string): string | undefined {
  const ps = b.ps(OWNER), k = parseCode(code);
  switch (k.name) {
    case "CB": for (const d of ps.damage) d.faceUp = false; return;
    case "SB": ps.soul = []; return;
    case "discard": case "reveal": ps.hand = ps.hand.filter((i) => i.uid === c.uid); return;
    case "flip-G-up": for (const g of ps.gZone) g.faceUp = true; return;
    case "retire-own": case "rc-to-soul": case "rc-to-deck-bottom": case "lock-own":
      for (const x of Object.keys(ps.circles) as Circle[]) if (x !== "vc" && ps.circles[x]!.uid !== c.uid) delete ps.circles[x];
      return;
    case "rest-own": for (const u of Object.values(ps.circles)) if (u && u.uid !== c.uid) u.rested = true; return;
    case "drop-to-deck-bottom": ps.drop = ps.drop.filter((i) => i.uid === c.uid); return;
  }
  return `no way to make ${k.name} unpayable`;
}

// ---------- The timing: the actions that set it off ----------

// Timings a tool can set off during the opponent's turn (a card moved as an effect would move it)
export const OPP_TURN_TIMINGS = new Set(["enter", "move", "to-drop", "retired", "discarded", "to-soul"]);

// The opponent's turn, its stride step after it strode (so the game waits for the opponent unless our ability is pending)
function oppTurn(b: Builder) {
  const opp = b.ps(OPP), f = fillersFor(b.db, "Filler Clan", "Filler", "B");
  b.s.turnPlayer = OPP; b.s.firstPlayer = OPP;
  b.s.phase = "ride"; b.s.step = "stride"; b.s.strodeThisTurn = true;
  opp.heart = opp.circles.vc;
  opp.circles.vc = b.inst(f.g);
}

type Change = (db: CardDB, s: GameState, out: Out) => void;

function inject(uid: string, to: Zone, circle: Circle | undefined, extra: Partial<MoveEvent> = {}): Change {
  return (db, s) => {
    const at = locate(s, uid)!;
    const from: Zone = at.zone === "circle" ? (at.circle === "vc" ? "VC" : "RC") : at.zone === "gZone" ? "G" : at.zone === "guardian" ? "GC" : at.zone as Zone;
    const p = at.player;
    pull(s, uid);
    const inst = reset(at.inst, to !== "deck");
    if (to === "RC" || to === "VC") s.players[p].circles[circle!] = inst;
    else {
      const pile = { hand: "hand", deck: "deck", drop: "drop", soul: "soul", damage: "damage", bind: "bind", G: "gZone", GC: "guardian", removed: "removed" }[to as string] as "hand";
      s.players[p][pile].push(inst);
    }
    emit(db, s, { kind: "move", player: p, uid, key: inst.key, from, to, grants: [], ...extra });
  };
}

function timing(b: Builder, card: Card, ab: Ability, t: Code, c: CardInstance, f: Fillers, steps: Step[], v: Variant): string | undefined {
  const ps = b.ps(OWNER), s = b.s;
  const setPhase = (phase: GameState["phase"], step?: string) => { s.phase = phase; s.step = step; };
  const filler = (k: string) => b.inst(k);
  const someCard = (flt?: string) => (flt ? realMatches(b.db, card, flt).find((x) => x.grade <= 3 && x.type === "normal")?.key : undefined) ?? f.g1;
  const noBoost = v.kind === "cond-false" && v.term === "self-boosted";
  const attack = (p: PlayerId, attacker: Circle, target: Circle = "vc") => {
    const behind: Circle = attacker === "vc" ? "back_center" : attacker === "front_left" ? "back_left" : "back_right";
    // A unit with Restraint attacks only after losing it this turn (Stormride Ghost Ship's own AUTO): start the turn that way
    const u = b.ps(p).circles[attacker];
    if (u && b.db[u.key].abilities.some((x) => x.effect.includes("keyword(Restraint)"))) u.usedThisTurn.push("lost:Restraint");
    steps.push({ player: p, action: (st) => {
      const bst = st.players[p].circles[behind];
      const booster = !noBoost && bst && !bst.rested && b.db[bst.key].skill === "boost" ? behind : undefined;
      return { type: "attack", attacker, target, booster };
    } });
  };
  const circleOf = (i: CardInstance) => (Object.entries(ps.circles).find(([, u]) => u?.uid === i.uid)?.[0] as Circle | undefined);
  const strongAttacker = (x: CardInstance) => x.mods.push({ stat: "power", value: 30000, source: "check", until: "turn-end" });

  if (ab.kind === "ACT") {
    setPhase("main");
    const index = card.abilities.indexOf(ab);
    steps.push({ player: OWNER, action: { type: "activate", cardUid: c.uid, abilityIndex: index } });
    return;
  }
  const who = t.pos[0], self = t.pos.includes("self");
  switch (t.name) {
    case "enter": {
      const [zone] = t.pos, from = t.named.from;
      if (zone === "GC") {
        setPhase("battle", "attack");
        attack(OPP, "vc");
        const at = circleOf(c);
        if (card.type === "g-guardian") {
          const discard = realMatches(b.db, card, guardianDiscardFilter(card))[0]?.key ?? f.heal;
          const d = b.add(OWNER, "hand", discard)[0];
          steps.push({ player: OWNER, action: { type: "call-g-guardian", gUid: c.uid, discardUid: d.uid } });
        } else steps.push({ player: OWNER, action: from === "RC" && at ? { type: "guard", uids: [], intercept: [at] } : { type: "guard", uids: [c.uid] } });
        return;
      }
      if (zone === "VC" && self && card.type === "g-unit") {
        setPhase("ride", "stride");
        const d = b.add(OWNER, "hand", f.g3)[0];
        steps.push({ player: OWNER, action: { type: "stride", gUid: c.uid, discardUids: [d.uid] } });
        return;
      }
      if (zone === "VC" && t.pos[1] === "opp") {
        // The opponent rides a grade 3 on their turn
        const of = fillersFor(b.db, "Filler Clan", "Filler", "B"), opp = b.ps(OPP);
        s.turnPlayer = OPP; s.firstPlayer = OPP;
        setPhase("ride", "ride"); s.rodeThisTurn = false;
        opp.circles.vc = filler(of.g2);
        const rider = b.add(OPP, "hand", of.g3)[0];
        steps.push({ player: OPP, action: { type: "ride", uid: rider.uid } });
        return;
      }
      if (zone === "RC" && t.pos[1] === "opp") {
        // The opponent calls a unit from hand on their turn
        const of = fillersFor(b.db, "Filler Clan", "Filler", "B");
        s.turnPlayer = OPP; s.firstPlayer = OPP;
        setPhase("main");
        const called = b.add(OPP, "hand", of.g1)[0];
        steps.push({ player: OPP, action: { type: "call", uid: called.uid, to: "front_left" } });
        return;
      }
      if (zone === "VC") {
        setPhase("ride", "ride"); s.rodeThisTurn = false;
        const rider = self ? c : b.add(OWNER, "hand", someCard(t.named.filter))[0];
        const g = b.db[rider.key].grade;
        if (ps.circles.vc?.uid !== c.uid) ps.circles.vc = filler([f.g0, f.g1, f.g2, f.g3][Math.max(0, Math.min(3, g - 1))]);
        steps.push({ player: OWNER, action: { type: "ride", uid: rider.uid } });
        return;
      }
      setPhase("main");
      const mover = self ? c : b.add(OWNER, from === "drop" ? "drop" : "hand", someCard(t.named.filter))[0];
      const empty: Circle = mover.uid === c.uid || !ps.circles.front_left ? "front_left" : (["back_left", "back_center", "back_right", "front_right"] as Circle[]).find((x) => !ps.circles[x])
        ?? (delete ps.circles.back_right, "back_right");
      const by = t.named.by;
      if ((from ?? "hand") === "hand" && !by && v.kind !== "opp-turn") { steps.push({ player: OWNER, action: { type: "call", uid: mover.uid, to: empty } }); return; }
      if (v.kind === "opp-turn") oppTurn(b);
      const causeKey = by && /\(/.test(by) ? realMatches(b.db, card, by)[0]?.key : undefined;
      if (by && /\(/.test(by) && !causeKey) return `no card for by=${by}`;
      steps.push({ change: inject(mover.uid, "RC", empty, { cause: causeKey ? OWNER : undefined, causeKey }), what: `place ${b.db[mover.key].name} on RC from ${from ?? "hand"}` });
      return;
    }
    case "discarded":
      if (t.named.as === "g-guardian-cost") {
        setPhase("battle", "attack");
        attack(OPP, "vc");
        const by = t.named.by;
        const gKey = by ? realMatches(b.db, card, by, true).find((x) => x.type === "g-guardian")?.key : f.gg;
        if (!gKey) return `no G guardian for by=${by}`;
        const g = b.add(OWNER, "gZone", gKey, 1, false)[0];
        steps.push({ player: OWNER, action: { type: "call-g-guardian", gUid: g.uid, discardUid: c.uid } });
        return;
      }
    // falls through
    case "move": case "to-drop": case "retired": case "to-soul": {
      if ((ab.cond ?? []).some((x) => x.includes("battle-phase"))) setPhase("battle", "attack"); else setPhase("main");
      if (v.kind === "opp-turn") oppTurn(b);
      const to: Zone = t.name === "move" ? (t.named.to as Zone) : t.name === "to-soul" ? "soul" : "drop";
      const from: Zone = (t.named.from as Zone) ?? (t.name === "retired" ? "RC" : t.name === "discarded" ? "hand" : t.name === "to-soul" ? "hand" : "RC");
      let by = t.named.by as MoveEvent["by"] | undefined;
      if (t.name === "retired") by = by ?? "retire";
      const mine = who !== "opp";
      let mover: CardInstance;
      if (self) mover = c;
      else if (!mine) mover = b.ps(OPP).circles.front_left!;
      else if (from === "RC") { mover = b.put(OWNER, ps.circles.front_left && ps.circles.front_left.uid !== c.uid ? "front_left" : "back_right", someCard(t.named.filter)); }
      else if (from === "VC") return "a vanguard leaving VC";
      // same-name-as-VC(-unit): a copy of the vanguard
      else mover = b.add(OWNER, (from === "G" ? "gZone" : from) as "hand", /^same-name-as-VC/.test(t.named.filter ?? "") && ps.circles.vc ? ps.circles.vc.key : someCard(t.named.filter))[0];
      if (!mine && from !== "RC") return `opp move from ${from}`;
      const own = by === ("own-effect-or-cost" as string) ? { cause: OWNER, by: undefined } : {};
      if (by && /\(/.test(by)) return `move by=${by}`;
      const as = t.named.as as MoveEvent["as"] | undefined;
      if (by === "hollow") mover.hollowed = true;
      steps.push({ change: inject(mover.uid, to, undefined, { by: by === ("own-effect-or-cost" as string) ? undefined : by, as, ...own }), what: `move ${b.db[mover.key].name} ${from}→${to}${by ? ` by ${by}` : ""}` });
      return;
    }
    // rested(self | other-own-RC, by=…): a unit is [Rest]ed by an effect of one of our cards (the vanguard's, so never this card's; by=other-revelation: its Revelation)
    case "rested": {
      setPhase("main");
      const unit = self ? c : b.put(OWNER, ps.circles.front_right && ps.circles.front_right.uid !== c.uid ? "back_right" : "front_right", someCard());
      const cause = ps.circles.vc?.uid ?? unit.uid;
      steps.push({ change: (db, st) => { const at = locate(st, unit.uid); if (!at) return; at.inst.rested = true; emit(db, st, { kind: "rest", player: OWNER, uid: unit.uid, key: unit.key, cause: OWNER, causeUid: cause, ...(t.named.by === "other-revelation" ? { revelation: true } : {}) }); }, what: `rest ${b.db[unit.key].name} by an effect` });
      return;
    }
    case "stride": {
      setPhase("ride", "stride");
      if (ps.circles.vc?.uid === c.uid && b.db[c.key].grade < 3) return "stride needs a grade 3 vanguard";
      const gKey = t.named.filter ? realMatches(b.db, card, t.named.filter.replace(/^name/, "name"), true).find((x) => x.type === "g-unit" && x.clan === card.clan)?.key : f.g;
      if (!gKey) return `no G unit for ${t.named.filter}`;
      const g = b.add(OWNER, "gZone", gKey, 1, false)[0];
      const d = b.add(OWNER, "hand", f.g3)[0];
      steps.push({ player: OWNER, action: { type: "stride", gUid: g.uid, discardUids: [d.uid] } });
      return;
    }
    case "ridden-upon": {
      setPhase("ride", "ride"); s.rodeThisTurn = false;
      const g = b.db[c.key].grade;
      // by= a card filter: a real card that matches and may ride it (grade g + 1, or g)
      const by = t.named.by && t.named.by !== "same-clan"
        ? realMatches(b.db, card, t.named.by).filter((x) => x.type === "normal" && (x.grade === g + 1 || x.grade === g)).sort((x, z) => z.grade - x.grade)[0]?.key : undefined;
      const rider = b.add(OWNER, "hand", by ?? [f.g0, f.g1, f.g2, f.g3][Math.min(3, g + 1)])[0];
      steps.push({ player: OWNER, action: { type: "ride", uid: rider.uid } });
      return;
    }
    case "attack": {
      setPhase("battle", "attack");
      const at = who === "own-VC" ? "vc" : circleOf(c);
      if (!at || !["vc", "front_left", "front_right"].includes(at)) return "the checked card isn't in the front row";
      if (who === "own-VC" && t.named.filter && !cardMatches(b.db[ps.circles.vc!.key], t.named.filter, { db: b.db })) ps.circles.vc = filler(someCard(t.named.filter));
      attack(OWNER, at, t.named.target === "RC" ? "front_left" : "vc");
      return;
    }
    case "attacked": case "step": {
      if (t.name === "step" && !(t.pos[0] === "guard" && t.pos[1] === "own-attacked")) return `rule step ${ab.timing}`;
      setPhase("battle", "attack");
      attack(OPP, "vc");
      return;
    }
    case "attack-hit": case "battle-end": case "boost": case "boosted": case "drive-check": {
      setPhase("battle", "attack");
      let attacker: CardInstance;
      if (t.name === "drive-check") { attacker = ps.circles.vc!; b.top(OWNER, someCard(t.named.filter)); }
      else if (t.name === "boost" || (t.name === "attack-hit" && who === "boosted") || t.named.did === "boost-RC") {
        const at = circleOf(c);
        const front = at === "back_center" ? "vc" : "front_left";
        if (front !== "vc") ps.circles.front_left = filler(t.named.filter ? someCard(t.named.filter) : f.g2);
        else if (t.named.filter && !cardMatches(b.db[ps.circles.vc!.key], t.named.filter, { db: b.db })) ps.circles.vc = filler(someCard(t.named.filter));
        attacker = ps.circles[front]!;
      } else if (who === "own" && t.name === "attack-hit") {
        const k = t.named.filter ? realMatches(b.db, card, t.named.filter).filter((x) => x.type === "normal" && x.grade <= 3).sort((a, z) => z.grade - a.grade)[0]?.key ?? f.g3 : f.g3;
        if (ps.circles.vc?.uid === c.uid) attacker = ps.circles.front_left = filler(k);
        else attacker = ps.circles.vc = filler(k);
      } else attacker = c;
      if (t.name === "boosted" && t.named.by) {
        const k = realMatches(b.db, card, `${t.named.by}`).find((x) => x.skill === "boost");
        if (!k) return `no booster for by=${t.named.by}`;
        ps.circles.back_left = filler(k.key);
      }
      const at = circleOf(attacker);
      if (!at || !["vc", "front_left", "front_right"].includes(at)) return "the attacker isn't in the front row";
      strongAttacker(attacker);
      const target = t.named.target === "RC" ? "front_left" : t.named.did === "attack-VC" || t.named.target === "VC" ? "vc" : "vc";
      attack(OWNER, at, target);
      return;
    }
    case "phase-start": {
      const [phase] = t.pos;
      if (phase === "ride" || phase === "turn") { s.turnPlayer = OPP; s.firstPlayer = OPP; setPhase("battle", "attack"); steps.push({ player: OPP, action: { type: "next-phase" } }); return; }
      if (phase === "main") { setPhase("ride", "stride"); steps.push({ player: OWNER, action: { type: "next-phase" } }); return; }
      setPhase("main");
      steps.push({ player: OWNER, action: { type: "next-phase" } });
      return;
    }
    case "shuffle": {
      setPhase("main");
      const who = t.pos[0] === "opp" ? OPP : OWNER;
      steps.push({ change: (db, st) => emit(db, st, { kind: "shuffle", player: who }), what: `${who} shuffles the deck by an effect` });
      return;
    }
    case "removed-for-g-assist":
      setPhase("main");
      steps.push({ change: inject(c.uid, "removed", undefined, { as: "g-assist" }), what: `remove ${b.db[c.key].name} from hand for G assist` });
      return;
    case "turn-end": setPhase("battle", "attack"); steps.push({ player: OWNER, action: { type: "next-phase" } }); return;
    case "legion": {
      setPhase("main");
      const mate = b.add(OWNER, "deck", f.g2)[0];
      steps.push({ change: (db, st, out) => placeMate(db, st, OWNER, mate.uid, out), what: "Legion" });
      return;
    }
  }
  return t.name ? `timing ${t.name} has no scripted actions` : "an AUTO ability without a timing";
}
