// Counters: numbers an ability can read, used in conditions (souled≥2), amounts (n=count-in-drop(…)), and "for each" (per souled)
import { generationBreak, other, powerOf } from "../rules";
import type { CardInstance, Circle } from "../types";
import { cardMatches, unknownFilterTerms } from "./filters";
import type { CounterSpec, Scope } from "./types";

const env = (sc: Scope, i?: CardInstance) => ({ db: sc.db, source: sc.source && sc.db[sc.source.key], sourceKey: sc.source?.key, sourceUid: sc.source?.uid, uid: i?.uid });
const RC_CIRCLES: Circle[] = ["front_left", "front_right", "back_left", "back_center", "back_right"];
const countIn = (sc: Scope, list: CardInstance[], flt: string) => list.filter((i) => cardMatches(sc.db[i.key], flt, env(sc, i))).length;
const vcGradeOf = (sc: Scope, p: "own" | "opp") => {
  const vc = sc.s.players[p === "own" ? sc.owner : other(sc.owner)].circles.vc;
  return vc ? sc.db[vc.key].grade : 0;
};

// What this ability did so far (Resolving.done), optionally only the cards matching a filter
const did = (tag: string, text: string, flt = ""): CounterSpec => ({
  forms: [tag, `${tag}({filter})`], text,
  count: (sc, arg) => (sc.r?.done[tag] ?? []).filter((d) => cardMatches(sc.db[d.key], arg || flt, { db: sc.db, sourceKey: sc.source?.key })).length,
});

export const COUNTERS: Record<string, CounterSpec> = {
  GB: { forms: ["GB"], text: "Generation Break: face-up G units on VC and in the G zone", count: (sc) => generationBreak(sc.db, sc.s.players[sc.owner]) },
  "vc-grade": { forms: ["vc-grade"], text: "Our vanguard's grade", count: (sc) => vcGradeOf(sc, "own") },
  "opp-vc-grade": { forms: ["opp-vc-grade"], text: "The opponent's vanguard's grade", count: (sc) => vcGradeOf(sc, "opp") },
  "G-faceup": { forms: ["G-faceup", "G-faceup({filter})"], text: "Face-up cards in our G zone", count: (sc, f) => countIn(sc, sc.s.players[sc.owner].gZone.filter((g) => g.faceUp), f) },
  drop: { forms: ["drop"], text: "Cards in our drop zone", count: (sc) => sc.s.players[sc.owner].drop.length },
  "drop-count": { forms: ["drop-count"], text: "Cards in our drop zone", count: (sc) => sc.s.players[sc.owner].drop.length },
  soul: { forms: ["soul"], text: "Cards in our soul", count: (sc) => sc.s.players[sc.owner].soul.length },
  "attack-count": { forms: ["attack-count"], text: "This turn's battle number (the battle being started counts)", count: (sc) => sc.s.battlesThisTurn ?? 0 },
  hand: { forms: ["hand"], text: "Cards in our hand", count: (sc) => sc.s.players[sc.owner].hand.length },
  damage: { forms: ["damage"], text: "Cards in our damage zone", count: (sc) => sc.s.players[sc.owner].damage.length },
  "count-in-drop": { forms: ["count-in-drop({filter})"], text: "Cards in our drop zone matching the filter", count: (sc, f) => countIn(sc, sc.s.players[sc.owner].drop, f) },
  "rc-count": { forms: ["rc-count"], text: "Our rear-guards", count: (sc) => RC_CIRCLES.filter((c) => sc.s.players[sc.owner].circles[c]).length },
  "opp-rc-count": { forms: ["opp-rc-count"], text: "The opponent's rear-guards", count: (sc) => RC_CIRCLES.filter((c) => sc.s.players[other(sc.owner)].circles[c]).length },
  "called-power": {
    forms: ["called-power"], text: "The original Power of the units this ability called, added up",
    count: (sc) => (sc.r?.done.called ?? []).reduce((n, d) => n + (sc.db[d.key].power ?? 0), 0),
  },
  "count-rc": {
    forms: ["count-rc({filter})"], text: "Our rear-guards matching the filter (not-self: other than this unit)",
    count: (sc, f) => countIn(sc, RC_CIRCLES.map((c) => sc.s.players[sc.owner].circles[c]).filter((u): u is CardInstance => !!u), f),
  },
  "opp-hand": { forms: ["opp-hand"], text: "Cards in the opponent's hand", count: (sc) => sc.s.players[other(sc.owner)].hand.length },
  "heart-power": { forms: ["heart-power"], text: "Our heart card's printed Power (0 without a heart)", count: (sc) => { const h = sc.s.players[sc.owner].heart; return h ? sc.db[h.key].power ?? 0 : 0; } },
  "vc-power": { forms: ["vc-power"], text: "Our vanguard's Power now", count: (sc) => powerOf(sc.db, sc.s.players[sc.owner], "vc") },
  "G-count": { forms: ["G-count", "G-count({filter})"], text: "Cards in our G zone, face up or face down", count: (sc, f) => countIn(sc, sc.s.players[sc.owner].gZone, f) },
  "count-units": {
    forms: ["count-units({filter})"], text: "Our units (vanguard and rear-guards) matching the filter",
    count: (sc, f) => countIn(sc, Object.values(sc.s.players[sc.owner].circles).filter((u): u is CardInstance => !!u), f),
  },
  "soul-dropped-this-turn": { forms: ["soul-dropped-this-turn"], text: "Cards put into our drop zone from our soul this turn", count: (sc) => sc.s.players[sc.owner].soulDroppedThisTurn ?? 0 },
  "souled-this-turn": { forms: ["souled-this-turn"], text: "Cards put into our soul by card effects this turn", count: (sc) => sc.s.players[sc.owner].souledThisTurn ?? 0 },
  "damaged-this-turn": { forms: ["damaged-this-turn"], text: "Cards put into our damage zone this turn", count: (sc) => sc.s.players[sc.owner].damagedThisTurn ?? 0 },
  "opp-vc-attacks": { forms: ["opp-vc-attacks"], text: "Times the opponent's vanguard attacked this turn (0 during our turn)", count: (sc) => (sc.s.turnPlayer !== sc.owner ? sc.s.vcAttacksThisTurn ?? 0 : 0) },
  "opp-vc-power": {
    forms: ["opp-vc-power"], text: "The Power of the opponent's vanguard (e.g. our attack's battle opponent)",
    count: (sc) => powerOf(sc.db, sc.s.players[other(sc.owner)], "vc"),
  },
  // that-power: the printed Power of the card the timing was about (e.g. the rear-guard that was rested)
  "that-power": { forms: ["that-power"], text: "The original Power of the card the triggering event was about", count: (sc) => { const e = sc.r?.event; return e && "key" in e ? sc.db[e.key].power ?? 0 : 0; } },
  // hearts: a G unit's heart, and the heart's Legion mate when it strode onto a Legion
  hearts: { forms: ["hearts"], text: "Our heart cards (the Legion mate of a heart counts too)", count: (sc) => { const ps = sc.s.players[sc.owner]; return ps.heart ? (ps.mate ? 2 : 1) : 0; } },
  "count-in-soul": { forms: ["count-in-soul({filter})"], text: "Cards in our soul matching the filter", count: (sc, f) => countIn(sc, sc.s.players[sc.owner].soul, f) },
  souled: did("souled", "Cards this ability put into the soul"),
  called: did("called", "Cards this ability called"),
  returned: did("returned", "Cards this ability returned to the deck"),
  charged: did("charged", "Cards this ability soul charged"),
  "soul-charged": { ...did("charged", "Cards this ability soul charged"), forms: ["soul-charged({filter})"] },
  stood: did("stood", "Units this ability stood"),
  woke: did("woke", "Units this ability stood that were rested (\"if you [Stand] it\")"),
  retired: did("retired", "Units this ability retired"),
  milled: did("milled", "Cards this ability put into the drop zone from the deck"),
  dropped: did("dropped", "Cards this ability put into the drop zone from the soul (soul-to-drop)"),
  "self-power": {
    forms: ["self-power"], text: "This unit's Power now (power(+self-power, self): double it)",
    count: (sc) => {
      const ps = sc.s.players[sc.owner];
      const c = (Object.keys(ps.circles) as Circle[]).find((k) => ps.circles[k]?.uid === sc.source?.uid);
      return c ? powerOf(sc.db, ps, c) : 0;
    },
  },
  hollowed: { forms: ["hollowed"], text: "Our hollowed units", count: (sc) => Object.values(sc.s.players[sc.owner].circles).filter((u) => u?.hollowed).length },
  "hollow-milled": { ...did("milled", "Cards with Hollow this ability put into the drop zone from the deck", "has-hollow"), forms: ["hollow-milled"] },
};

// Parse "name" / "name(arg)" into a known counter
export function counterRef(expr: string): [string, string] | undefined {
  const m = expr.match(/^([\w-]+)(?:\((.*)\))?$/);
  return m && COUNTERS[m[1]] ? [m[1], m[2] ?? ""] : undefined;
}

// A number expression: 3, a counter, counter+1, "2 drop" (one for every 2 cards counted), or "2 per G-faceup" (2 for each)
export function amount(sc: Scope, expr: string): number {
  const e = expr.trim();
  if (/^\d+$/.test(e)) return +e;
  let m = e.match(/^(\d+) per (.+)$/);
  if (m) return +m[1] * amount(sc, m[2]);
  m = e.match(/^(.+)\+(\d+)$/);
  if (m) return amount(sc, m[1]) + +m[2];
  m = e.match(/^(\d+) (.+)$/);
  if (m) return Math.floor(amount(sc, m[2]) / +m[1]);
  const ref = counterRef(e);
  return ref ? COUNTERS[ref[0]].count(sc, ref[1]) : 0;
}

export function knownAmount(expr: string): boolean {
  const e = expr.trim();
  if (/^\d+$/.test(e)) return true;
  let m = e.match(/^(\d+) per (.+)$/);
  if (m) return knownAmount(m[2]);
  m = e.match(/^(.+)\+(\d+)$/);
  if (m) return knownAmount(m[1]);
  m = e.match(/^(\d+) (.+)$/);
  if (m) return knownAmount(m[2]);
  return knownCounter(e);
}

// For the validator: a known counter whose filter argument has only known terms (an unknown term would count nothing)
export function knownCounter(expr: string): boolean {
  const ref = counterRef(expr);
  return !!ref && !unknownFilterTerms(ref[1]).length;
}

// How many cards a choice allows: "n≤3" up to 3, "n=2" exactly 2, "n=2..3" two to three, n≤<amount> / n=<amount> also work
export function range(sc: Scope, spec: string | undefined, fallback: string): { min: number; max: number } {
  const t = (spec ?? fallback).trim();
  let m = t.match(/^n=(\d+)\.\.(\d+)$/);
  if (m) return { min: +m[1], max: +m[2] };
  m = t.match(/^n(≤|=)(.+)$/);
  if (m) { const v = amount(sc, m[2]); return { min: m[1] === "=" ? v : 0, max: v }; }
  if (/^\d+$/.test(t)) return { min: +t, max: +t };
  return { min: 0, max: 0 };
}

export function knownRange(spec: string): boolean {
  const t = spec.trim();
  if (/^n=\d+\.\.\d+$/.test(t) || /^\d+$/.test(t)) return true;
  const m = t.match(/^n(≤|=)(.+)$/);
  return !!m && knownAmount(m[2]);
}
