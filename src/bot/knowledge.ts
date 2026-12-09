// Shared knowledge of card values the bot uses (unit = roughly "1 card")
import { parseCode } from "../engine/code";
import { guardianDiscardFilter, payRuleCost, strideCostGrade, strideGradeNeeded } from "../engine/cont";
import { generationBreak, isG, isSentinel, printedShield, vcGrade, type CardDB } from "../engine/rules";
import { amount } from "../engine/vocab/counters";
import { cardMatches } from "../engine/vocab/filters";
import type { Ability, Card, CardInstance, GameState, PlayerId, PlayerState } from "../engine/types";
import { intelOf, isHidden } from "./view";
import { HAND, RIDE, STRIDE, UNIT } from "./weights";

export const vcAbilityCount = (card: Card) => card.abilities.filter((ab) =>
  (ab.zone ?? "").includes("VC") || /^(ridden-upon|enter\(VC)/.test(ab.timing ?? "")).length;

export const rcAbilityCount = (card: Card) => card.abilities.filter((ab) =>
  ab.kind !== "CONT" && ((ab.zone ?? "").includes("RC") || /enter\(RC/.test(ab.timing ?? ""))).length;

// The ability's cost can be paid once this hand card has left the hand (it was called)
export const paidFromRest = (db: CardDB, s: GameState, p: PlayerId, inst: CardInstance) => (ab: Ability) => {
  const ps = s.players[p];
  const rest: GameState = { ...s, players: { ...s.players, [p]: { ...ps, hand: ps.hand.filter((h) => h.uid !== inst.uid) } } };
  return (ab.cost ?? []).every((c) => payRuleCost(db, rest, p, c, "", [], true));
};

// Has an ability that searches the deck to hand for a grade 3 with a vanguard ability (deckKeys = cards that may be in the deck)
// onRC: only abilities that trigger when the card is placed on RC; payable: only abilities whose cost this allows
export function findsVcGrade3(db: CardDB, card: Card, deckKeys: string[], onRC = false, payable: (ab: Ability) => boolean = () => true): boolean {
  const targets = deckKeys.map((k) => db[k]).filter((t) => t && !isG(t) && t.grade === 3 && vcAbilityCount(t) > 0);
  if (!targets.length) return false;
  return card.abilities.some((ab) => (!onRC || /^enter\(RC, self/.test(ab.timing ?? "")) && payable(ab) && ab.effect.some((e) => {
    const c = parseCode(e);
    if (c.name !== "search" || !c.pos[0]?.startsWith("deck→hand")) return false;
    const flt = c.named.filter;
    return targets.some((t) => !flt || cardMatches(t, flt, { db, source: card, sourceKey: card.key }));
  }));
}

// The rules remove this unit at the end of the turn (hollowed, or a delayed effect retires it)
export const leavesThisTurn = (inst: CardInstance) => inst.hollowed || !!inst.leaving;

// The card can pay the cost of a face-down G guardian in p's G zone (the card each G guardian discards)
export const paysGGuardian = (db: CardDB, ps: PlayerState, card: Card) =>
  ps.gZone.some((g) => !g.faceUp && !isHidden(g) && db[g.key].type === "g-guardian" && cardMatches(card, guardianDiscardFilter(db[g.key]), { db }));

export const shieldIn = (db: CardDB, inst: CardInstance) => (isHidden(inst) ? 6000 : printedShield(db[inst.key]));

// The grade 3 the vanguard grade 2 rides next turn (the highest rideRank, as the ride phase picks)
function nextRideGrade3(db: CardDB, s: GameState, p: PlayerId): CardInstance | undefined {
  if (vcGrade(db, s.players[p]) !== 2) return undefined;
  return s.players[p].hand.filter((h) => !isHidden(h) && !isG(db[h.key]) && db[h.key].grade === 3)
    .sort((a, b) => rideRank(db, s, p, db[b.key]) - rideRank(db, s, p, db[a.key]))[0];
}

// Hand cards kept to stride next turn: the fewest cards whose grades pay the lowest STRIDE cost among face-down G units
// (ties: the least Shield, sentinels last), while the deck has grade 3s and G units and next turn's vanguard is grade 3
// (grade 3 now, or grade 2 with a grade 3 in hand to ride, that card not counted)
// The same board gives the same answer (states are never changed in place), so cache it: keepValue asks for every card
const reserveCache = new WeakMap<GameState, Partial<Record<PlayerId, Set<string>>>>();
export function strideReserve(db: CardDB, s: GameState, p: PlayerId): Set<string> {
  const c = reserveCache.get(s) ?? {};
  if (!c[p]) { c[p] = computeStrideReserve(db, s, p); reserveCache.set(s, c); }
  return c[p]!;
}

function computeStrideReserve(db: CardDB, s: GameState, p: PlayerId): Set<string> {
  const ps = s.players[p];
  const none = new Set<string>();
  const gs = ps.gZone.filter((g) => !g.faceUp && !isHidden(g) && db[g.key].type === "g-unit" && !db[g.key].abilities.some((a) => a.kind === "ULTIMATE STRIDE"));
  if (!gs.length) return none;
  const pool = intelOf(s)?.pools[p].main;
  const deckKeys = pool ? [...pool].filter(([, n]) => n > 0).map(([k]) => k) : ps.deck.filter((c) => !isHidden(c)).map((c) => c.key);
  if (!deckKeys.some((k) => db[k] && !isG(db[k]) && db[k].grade === 3)) return none;
  const g = vcGrade(db, ps);
  const ride = nextRideGrade3(db, s, p);
  if (g < 2 || (g === 2 && !ride)) return none;
  const need = Math.min(...gs.map((x) => strideGradeNeeded(db[x.key])));
  // With no grade 3 with a vanguard ability in hand, a unit that searches for one (its cost payable) is called instead of kept
  const noVcGrade3 = !ps.hand.some((h) => !isHidden(h) && !isG(db[h.key]) && db[h.key].grade === 3 && vcAbilityCount(db[h.key]) > 0);
  const hand = ps.hand.filter((h) => !isHidden(h) && !isG(db[h.key]) && h.uid !== ride?.uid && strideCostGrade(db, s, p, h) > 0
    && !(noVcGrade3 && findsVcGrade3(db, db[h.key], deckKeys, true, paidFromRest(db, s, p, h))));
  const cost = (h: CardInstance) => printedShield(db[h.key]) / 10000 + (isSentinel(db[h.key]) ? HAND.reserveSentinelCost : 0);
  let best: { picks: CardInstance[]; cost: number } | undefined;
  const walk = (i: number, picks: CardInstance[], grade: number, c: number) => {
    if (grade >= need) {
      if (!best || picks.length < best.picks.length || (picks.length === best.picks.length && c < best.cost)) best = { picks, cost: c };
      return;
    }
    if (picks.length >= 3) return;
    for (let j = i; j < hand.length; j++) walk(j + 1, [...picks, hand[j]], grade + strideCostGrade(db, s, p, hand[j]), c + cost(hand[j]));
  };
  walk(0, [], 0, 0);
  return new Set(best?.picks.map((h) => h.uid));
}

// Value of a hand card: Shield usable for guarding + key cards to keep for ride/stride/G guardian calls
export function keepValue(db: CardDB, s: GameState, p: PlayerId, inst: CardInstance): number {
  if (isHidden(inst)) return HAND.unknown;
  const ps = s.players[p];
  const card = db[inst.key];
  if (isG(card)) return HAND.gCard;
  let v = HAND.base + printedShield(card) / 10000 * HAND.per10000Shield;
  if (isSentinel(card)) v += HAND.sentinel;
  if (paysGGuardian(db, ps, card)) v += HAND.paysGGuardian;
  const g = vcGrade(db, ps);
  const sameGrade = ps.hand.filter((h) => !isHidden(h) && db[h.key].grade === card.grade && !isG(db[h.key]));
  if (card.grade === g + 1 && card.grade <= 3) v += sameGrade[0]?.uid === inst.uid ? HAND.nextRide : HAND.nextRideSpare;   // the card needed to ride next turn
  if (strideReserve(db, s, p).has(inst.uid)) v += HAND.strideReserve;                                             // kept for next turn's stride cost
  if (ps.gZone.some((x) => !x.faceUp && db[x.key].type === "g-unit")) v += Math.max(0, strideCostGrade(db, s, p, inst) - card.grade) * HAND.strideGradeExtra;
  return v;
}

// Value of a unit on the board (used when choosing which unit to lose)
export function unitValue(db: CardDB, inst: CardInstance): number {
  const card = db[inst.key];
  if (leavesThisTurn(inst)) return UNIT.leaving;
  return UNIT.base + (card.power ?? 0) / 25000 * UNIT.per25000Power;
}

// Ride score: high for vanguard abilities, low for rear-guard abilities (lower still when mixed with vanguard ones), never ride a sentinel
export function rideScore(card: Card): number {
  const vc = vcAbilityCount(card), rc = rcAbilityCount(card);
  return vc * RIDE.vanguardAbility + rc * RIDE.rearGuardAbility + (vc && rc ? RIDE.mixedRearGuard : 0)
    + (isSentinel(card) ? RIDE.sentinel : 0) + (card.trigger ? RIDE.trigger : 0);
}

// Ride choice: rideScore, plus for a card with a vanguard ability the number of p's own cards that ask for its name
export const rideRank = (db: CardDB, s: GameState, p: PlayerId, card: Card) =>
  rideScore(card) + (vcAbilityCount(card) > 0 ? nameDemand(db, s, p, card) * RIDE.perNameDemand : 0);

// Every copy of p's own main deck cards, wherever they are (the cards not seen yet come from the pool)
function ownCards(s: GameState, p: PlayerId): Map<string, number> {
  const ps = s.players[p];
  const out = new Map<string, number>(intelOf(s)?.pools[p].main ?? []);
  const zones = [Object.values(ps.circles), [ps.heart, ps.mate], Object.values(ps.locked ?? {}), ps.guardian, ps.hand, ps.deck, ps.drop, ps.soul, ps.damage, ps.bind, ps.removed];
  for (const c of zones.flat()) if (c && !isHidden(c)) out.set(c.key, (out.get(c.key) ?? 0) + 1);
  return out;
}

// Names a card's abilities ask for: [word, exact] (name-is is exact; name, vc-name, heart-name, ... are words in the name)
const NAME_REF = /\b(name-is|name|vc-name|heart-name|souled-name|name-in-drop)\(((?:\s*"[^"]*"\s*\|?)+)\)/g;
const askedNames = (card: Card): [string, boolean][] => card.abilities.flatMap((ab) =>
  [ab.timing ?? "", ...(ab.cond ?? []), ...(ab.cost ?? []), ...ab.effect].flatMap((code) =>
    [...code.matchAll(NAME_REF)].flatMap((m) => [...m[2].matchAll(/"([^"]*)"/g)].map((q): [string, boolean] => [q[1], m[1] === "name-is"]))));

// How many of p's own cards (other than copies of this one) ask for this card's name
export function nameDemand(db: CardDB, s: GameState, p: PlayerId, card: Card): number {
  let n = 0;
  for (const [key, count] of ownCards(s, p)) {
    const c = db[key];
    if (!c || key === card.key || isG(c)) continue;
    if (askedNames(c).some(([w, exact]) => (exact ? card.name === w : card.name.includes(w)))) n += count;
  }
  return n;
}

// G unit score, judged on the board as it would be after striding it (it on VC, the old vanguard its heart).
// Abilities count when usable: GB met and cost payable; their GB raises the score (the highest GB the board allows first).
// It is "full" when every ability is usable and every if= on its steps can come true now, e.g. critical(if=called≥3)
// needs the call step to reach 3 units (counting G cards its own cost flips face up) and that many units in the drop zone.
// A full G unit comes before one that isn't; a Critical step that can come true counts extra.
export function strideScore(db: CardDB, s: GameState, p: PlayerId, g: CardInstance): number {
  const ps = s.players[p];
  const card = db[g.key];
  const after: GameState = { ...s, players: { ...s.players, [p]: { ...ps, circles: { ...ps.circles, vc: g }, heart: ps.circles.vc, gZone: ps.gZone.filter((x) => x.uid !== g.uid) } } };
  const gb = generationBreak(db, ps) + 1;
  const copies = ps.gZone.filter((x) => !x.faceUp && x.key === g.key).length;
  let v = STRIDE.copy * copies;
  let full = true;
  for (const ab of card.abilities) {
    if (ab.kind === "STRIDE" || (ab.kind === "ACT" && (ab.zone ?? "").includes("G"))) continue;   // ACT from the G zone
    const need = +((ab.cond ?? []).map((c) => c.match(/GB\((\d+)\)/)).find(Boolean)?.[1] ?? 0);
    if (gb < need || !(ab.cost ?? []).every((c) => payRuleCost(db, after, p, c, "", [], true))) { full = false; continue; }
    if (ab.kind === "CONT") continue;
    v += STRIDE.usableAbility + need * STRIDE.perGb;
    for (const e of ab.effect) {
      const reach = ifReachable(db, after, p, ab, parseCode(e).named.if);
      if (!reach) full = false;
      else if (/^critical\(\+/.test(e)) v += STRIDE.critical;
    }
  }
  return v + (full ? STRIDE.full : 0);
}

// Can this if= on an ability's step come true now? Only "called≥k" is judged (the ability's call step must reach k units,
// with G cards its cost flips face up counted, and the zone it calls from must hold k units); anything else counts as yes
function ifReachable(db: CardDB, s: GameState, p: PlayerId, ab: Ability, cond: string | undefined): boolean {
  const m = cond?.match(/^called≥(\d+)$/);
  if (!m) return true;
  const k = +m[1];
  const call = ab.effect.map(parseCode).find((c) => c.name === "call" && c.pos[0]?.endsWith("→RC"));
  if (!call) return false;
  const ps = s.players[p];
  const flips = (ab.cost ?? []).map(parseCode).filter((c) => c.name === "flip-G-up").reduce((n, c) => n + (+(c.pos[0] ?? 1) || 1), 0);
  let left = flips;
  const gZone = ps.gZone.map((x) => (!x.faceUp && left > 0 ? (left--, { ...x, faceUp: true }) : x));
  const flipped: GameState = { ...s, players: { ...s.players, [p]: { ...ps, gZone } } };
  const n = call.pos.find((x) => x.startsWith("n≤") || x.startsWith("n="));
  const most = n ? amount({ db, s: flipped, owner: p, source: ps.circles.vc }, n.slice(2)) : 1;
  const from = call.pos[0].split("→")[0] as "drop" | "soul" | "hand" | "deck";
  const pool = (ps[from] as CardInstance[] | undefined) ?? [];
  const units = pool.filter((c) => !isHidden(c) && !isG(db[c.key]) && db[c.key].type !== "g-guardian" && cardMatches(db[c.key], call.named.filter ?? "", { db })).length;
  return most >= k && units >= k;
}
