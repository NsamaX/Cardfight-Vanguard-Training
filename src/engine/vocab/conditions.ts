// Conditions: an ability's cond list and an effect's if=. A term is a named predicate, e.g. own-turn or vc-name("Regalia"),
// or a comparison of a counter with a number, e.g. souled≥2, G-faceup(name("Regalia"))≥2, opp-vc-grade=2
import { quoted, splitTop } from "../code";
import { RC, generationBreak, hasHollow } from "../rules";
import { COUNTERS, counterRef, knownCounter } from "./counters";
import type { PredicateSpec, Scope } from "./types";

const opp = (sc: Scope) => (sc.owner === "me" ? "bot" : "me");

const vcNames = (sc: Scope) => {
  const ps = sc.s.players[sc.owner];
  const vc = ps.circles.vc && sc.db[ps.circles.vc.key];
  // A G unit on VC also has its heart's name
  return [vc?.name ?? "", ps.heart && vc?.type === "g-unit" ? sc.db[ps.heart.key].name : ""].join(" ");
};

// Brutal Shade on our RC: our vanguard's Limit Break is active at any damage (CONT lb-always(own-VC))
const lbAlways = (sc: Scope) => {
  const ps = sc.s.players[sc.owner];
  if (!sc.source || ps.circles.vc?.uid !== sc.source.uid) return false;
  return RC.some((c) => {
    const u = ps.circles[c];
    return !!u && sc.db[u.key].abilities.some((ab) => ab.kind === "CONT" && ab.zone?.split("/").includes("RC") && ab.effect.includes("lb-always(own-VC)")
      && condsHold({ ...sc, source: u }, ab.cond, "resolve"));
  });
};

// Doxic on our RC changed this vanguard ability's Limit Break number (lb-change): the new number
const lbChanged = (sc: Scope): number | undefined => {
  const ps = sc.s.players[sc.owner];
  if (!sc.source || !sc.key || ps.circles.vc?.uid !== sc.source.uid) return undefined;
  const ref = `${sc.source.uid}:${sc.key}`;
  const m = RC.flatMap((c) => ps.circles[c]?.mods ?? []).find((x) => x.stat === "lb-change" && x.ref === ref);
  return m?.value;
};

export const PREDICATES: Record<string, PredicateSpec> = {
  GB: { forms: ["GB(#)"], text: "Generation Break n or more", test: (sc, n) => generationBreak(sc.db, sc.s.players[sc.owner]) >= +n },
  LB: {
    forms: ["LB(#)"], text: "Limit Break: n or more cards in our damage zone (or lb-always for our vanguard; lb-change lowers n for one vanguard ability)",
    test: (sc, n) => sc.s.players[sc.owner].damage.length >= Math.min(+n, lbChanged(sc) ?? +n) || lbAlways(sc),
  },
  "1/turn": { forms: ["1/turn"], text: "Once per turn", test: (sc) => !sc.source || !sc.key || !sc.source.usedThisTurn.includes(sc.key) },
  "hand>opp-hand": { forms: ["hand>opp-hand"], text: "We have more cards in hand than the opponent", test: (sc) => sc.s.players[sc.owner].hand.length > sc.s.players[opp(sc)].hand.length },
  "hand<opp-hand": { forms: ["hand<opp-hand"], text: "We have fewer cards in hand than the opponent", test: (sc) => sc.s.players[sc.owner].hand.length < sc.s.players[opp(sc)].hand.length },
  "own-non-clan": {
    forms: ["own-non-clan(Granblue)"], text: "We have a vanguard or rear-guard not of this clan",
    test: (sc, a) => Object.values(sc.s.players[sc.owner].circles).some((u) => !!u && sc.db[u.key].clan !== (quoted(a) || a)),
  },
  "middle-column-other-unit": { forms: ["middle-column-other-unit"], text: "We have another unit in the middle column (on the back center RC)", test: (sc) => !!sc.s.players[sc.owner].circles.back_center },
  "not-self-hollowed": { forms: ["not-self-hollowed"], text: "This unit is not hollowed", test: (sc) => !sc.source?.hollowed },
  "battle-phase": { forms: ["battle-phase"], text: "During a battle phase (either player's)", test: (sc) => sc.s.phase === "battle" },
  "own-turn": { forms: ["own-turn"], text: "During our turn", test: (sc) => sc.s.turnPlayer === sc.owner },
  "opp-turn": { forms: ["opp-turn"], text: "During the opponent's turn", test: (sc) => sc.s.turnPlayer !== sc.owner },
  "opp-vc-attacking": { forms: ["opp-vc-attacking"], text: "During a battle in which the opponent's vanguard attacked", test: (sc) => !!sc.s.battle && sc.s.turnPlayer !== sc.owner && sc.s.battle.attacker === "vc" },
  "self-faceup": { forms: ["self-faceup"], text: "This card is face up (e.g. in the G zone)", test: (sc) => !!sc.source?.faceUp },
  // As a cond it's checked when resolving (the unit may be hollowed by another ability that resolves first);
  // a card that has left the field (Seawall Banshee "when this hollowed unit is retired") asks whether it was hollowed as it left
  "self-hollowed": {
    forms: ["self-hollowed"], text: "This card is hollowed",
    test: (sc, _a, phase) => !!sc.source && Object.values(sc.s.players[sc.owner].circles).some((u) => u?.uid === sc.source?.uid)
      ? phase === "trigger" || !!sc.source?.hollowed
      : !!sc.source?.wasHollowed,
  },
  "vc-name": { forms: ['vc-name("$")'], text: "Our vanguard (or its heart) has this word in its name", test: (sc, a) => vcNames(sc).includes(quoted(a)) },
  "heart-name": { forms: ['heart-name("$")'], text: "Our heart card has this word in its name", test: (sc, a) => { const h = sc.s.players[sc.owner].heart; return !!h && sc.db[h.key].name.includes(quoted(a)); } },
  "vc-clan": { forms: ['vc-clan("$")'], text: "Our vanguard is of this clan", test: (sc, a) => { const vc = sc.s.players[sc.owner].circles.vc; return !!vc && sc.db[vc.key].clan === (quoted(a) || a); } },
  "souled-name": { forms: ['souled-name("$")'], text: "This ability put a card with this word in its name into the soul", test: (sc, a) => (sc.r?.done.souled ?? []).some((d) => sc.db[d.key].name.includes(quoted(a))) },
  "name-in-drop": { forms: ['name-in-drop("$")'], text: "A card with this word in its name is in our drop zone", test: (sc, a) => sc.s.players[sc.owner].drop.some((i) => sc.db[i.key].name.includes(quoted(a))) },
  "self-legion": { forms: ["self-legion"], text: "This unit is our vanguard and is Legion", test: (sc) => { const ps = sc.s.players[sc.owner]; return !!ps.mate && !!sc.source && ps.circles.vc?.uid === sc.source.uid; } },
  "vc-legion": { forms: ["vc-legion"], text: "Our vanguard is Legion", test: (sc) => !!sc.s.players[sc.owner].mate },
  "self-boosted": { forms: ["self-boosted"], text: "This unit is attacking and is boosted", test: (sc) => { const b = sc.s.battle; return !!b?.boosterUid && !!sc.source && sc.s.players[sc.owner].circles[b.attacker]?.uid === sc.source.uid; } },
  rode: { forms: ["rode"], text: "This ability rode a card", test: (sc) => !!sc.r?.done.rode?.length },
  "called-has-hollow": { forms: ["called-has-hollow"], text: "A card this ability called has Hollow", test: (sc) => (sc.r?.done.called ?? []).some((d) => hasHollow(sc.db[d.key])) },
  "opp-no-ride-last-turn": { forms: ["opp-no-ride-last-turn"], text: "No unit was ridden on the opponent's VC during their preceding turn", test: (sc) => !sc.s.players[sc.owner === "me" ? "bot" : "me"].rodeLastTurn },
  while: { forms: ["while(stride-cost)"], text: "Only while doing this (CONT): stride-cost = paying the stride cost", test: (sc, a) => sc.mode === a },
};

const COMPARE = /^(.+?)(≥|≤|=)(\d+)$/;

function parseTerm(t: string): { pred: string; arg: string } | { counter: [string, string]; op: string; n: number } | undefined {
  const call = t.match(/^([\w/-]+)\((.*)\)$/);
  if (call && PREDICATES[call[1]]) return { pred: call[1], arg: call[2] };
  if (PREDICATES[t]) return { pred: t, arg: "" };
  const m = t.match(COMPARE);
  const counter = m && counterRef(m[1]);
  if (m && counter) return { counter, op: m[2], n: +m[3] };
  return undefined;
}

export function checkTerm(sc: Scope, t: string, phase: "trigger" | "resolve"): boolean {
  const p = parseTerm(t);
  if (!p) return false;   // unknown: never true, so an unsupported condition can't give an effect for free (the validator reports it)
  if ("pred" in p) return PREDICATES[p.pred].test(sc, p.arg, phase);
  const v = COUNTERS[p.counter[0]].count(sc, p.counter[1]);
  return p.op === "≥" ? v >= p.n : p.op === "≤" ? v <= p.n : v === p.n;
}

export const condTerms = (c: string) => splitTop(c, "&").filter(Boolean);

// Every term of every cond entry holds
export function condsHold(sc: Scope, conds: string[] | undefined, phase: "trigger" | "resolve"): boolean {
  return (conds ?? []).every((c) => condTerms(c).every((t) => checkTerm(sc, t, phase)));
}

export const unknownCondTerms = (c: string) => condTerms(c).filter((t) => {
  const p = parseTerm(t);
  return !p || ("counter" in p && !knownCounter(t.match(COMPARE)![1]));
});
