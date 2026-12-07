// Selectors: which units an effect acts on, e.g. self, own-VC, other-own (choose), front-row ≤3, called, opp-RC.
// "a & b" joins selectors that need no choice; a trailing " ≤n" sets how many may be chosen.
import { msg, type Msg } from "../../i18n/msg";
import { RC, other } from "../rules";
import { circleOf, fieldUnits, locate } from "../state";
import { activeConts, immuneTo } from "../cont";
import type { CardInstance, Circle } from "../types";
import { range } from "./counters";
import { askCards, matching, sourceAt } from "./ctx";
import type { Ctx, Doc } from "./types";

interface SelectorSpec extends Doc {
  pool(ctx: Ctx): CardInstance[];
  choose?: string;            // the player picks; the default range (e.g. n≤1). Unset = every unit in the pool
}

const own = (ctx: Ctx) => ctx.s.players[ctx.owner];
const at = (ctx: Ctx, uid: string) => locate(ctx.s, uid);
const onField = (ctx: Ctx, uids: string[]) => uids.map((u) => at(ctx, u)).filter((l) => l?.zone === "circle").map((l) => l!.inst);
const rcUnits = (ctx: Ctx, p = ctx.owner) => RC.map((c) => ctx.s.players[p].circles[c]).filter((i): i is CardInstance => !!i);
// The cards a step acted on, still the same cards (not ones that left the field and came back)
// (a card called, called over and called again by the same ability has two records: the one with its current gen counts)
const doneOnField = (tag: string) => (ctx: Ctx) => onField(ctx, [...new Set((ctx.r.done[tag] ?? []).map((d) => d.uid))])
  .filter((i) => ctx.r.done[tag]!.some((d) => d.uid === i.uid && (d.gen === undefined || (i.gen ?? 0) === d.gen)));
const attackedOwn = (ctx: Ctx) => {
  const b = ctx.s.battle;
  return b && ctx.s.turnPlayer !== ctx.owner ? own(ctx).circles[b.target] : undefined;
};

// The opponent's circles in a column, seen from our side (the boards face each other: our left column is their right)
const FACING: Record<Circle, Circle[]> = {
  front_left: ["front_right", "back_right"], back_left: ["front_right", "back_right"],
  front_right: ["front_left", "back_left"], back_right: ["front_left", "back_left"],
  vc: ["back_center"], back_center: ["back_center"],
};

export const SELECTORS: Record<string, SelectorSpec> = {
  self: {
    forms: ["self"], text: "This card (on a circle or the guardian circle)",
    pool: (ctx) => { const l = sourceAt(ctx); return l && (l.zone === "circle" || l.zone === "guardian") ? [l.inst] : []; },
  },
  "own-VC": { forms: ["own-VC"], text: "Our vanguard", pool: (ctx) => [own(ctx).circles.vc].filter((i): i is CardInstance => !!i) },
  own: { forms: ["own"], text: "All our units", pool: (ctx) => fieldUnits(own(ctx)) },
  "own-RC": { forms: ["own-RC"], text: "All our rear-guards", pool: (ctx) => rcUnits(ctx) },
  "other-own": { forms: ["other-own, n≤#"], text: "Our units other than this card (choose)", choose: "n≤1", pool: (ctx) => fieldUnits(own(ctx)).filter((u) => u.uid !== ctx.r.uid) },
  "own-unit": { forms: ["own-unit"], text: "One of our units (choose)", choose: "n=1", pool: (ctx) => fieldUnits(own(ctx)) },
  "own-units": { forms: ["own-units, n=count-in-drop({filter})"], text: "Our units (choose)", choose: "n≤1", pool: (ctx) => fieldUnits(own(ctx)) },
  "own-rear-guard": { forms: ["own-rear-guard"], text: "One of our rear-guards (choose)", choose: "n=1", pool: (ctx) => rcUnits(ctx) },
  "other-own-RC": { forms: ["other-own-RC"], text: "Our rear-guards other than this card (choose)", choose: "n≤1", pool: (ctx) => rcUnits(ctx).filter((u) => u.uid !== ctx.r.uid) },
  "front-row": { forms: ["front-row ≤#"], text: "Units in our front row (choose)", choose: "n≤3", pool: (ctx) => (["vc", "front_left", "front_right"] as Circle[]).map((c) => own(ctx).circles[c]).filter((i): i is CardInstance => !!i) },
  "own-front-RC": { forms: ["own-front-RC"], text: "All our rear-guards in the front row", pool: (ctx) => (["front_left", "front_right"] as Circle[]).map((c) => own(ctx).circles[c]).filter((i): i is CardInstance => !!i) },
  "opp-front-RC": { forms: ["opp-front-RC"], text: "All the opponent's rear-guards in the front row", pool: (ctx) => (["front_left", "front_right"] as Circle[]).map((c) => ctx.s.players[other(ctx.owner)].circles[c]).filter((i): i is CardInstance => !!i) },
  "opp-unit": { forms: ["opp-unit"], text: "One of the opponent's units (choose)", choose: "n=1", pool: (ctx) => fieldUnits(ctx.s.players[other(ctx.owner)]) },
  "opp-RC": { forms: ["opp-RC, n≤#"], text: "The opponent's rear-guards (choose)", choose: "n≤1", pool: (ctx) => rcUnits(ctx, other(ctx.owner)) },
  attacker: {
    forms: ["attacker"], text: "The opponent's unit attacking us (during their battle)",
    pool: (ctx) => { const b = ctx.s.battle; const u = b && ctx.s.turnPlayer !== ctx.owner ? ctx.s.players[other(ctx.owner)].circles[b.attacker] : undefined; return u ? [u] : []; },
  },
  "own-attacked": { forms: ["own-attacked"], text: "Our unit being attacked", pool: (ctx) => [attackedOwn(ctx)].filter((i): i is CardInstance => !!i) },
  "own-VC-attacked": { forms: ["own-VC-attacked"], text: "Our vanguard, if it's being attacked", pool: (ctx) => { const u = attackedOwn(ctx); return u && u === own(ctx).circles.vc ? [u] : []; } },
  boosted: {
    forms: ["boosted"], text: "The unit this card boosted (when it boosts, when that attack hits, or at the end of that battle)",
    pool: (ctx) => { const e = ctx.r.event; return e?.kind === "battle-end" ? onField(ctx, [e.attackerUid]) : e?.kind === "boost" ? onField(ctx, [e.boostedUid]) : e?.kind === "attack-hit" ? onField(ctx, [e.uid]) : []; },
  },
  called: { forms: ["called"], text: "The units this ability called", pool: doneOnField("called") },
  powered: { forms: ["powered"], text: "The units an earlier step of this ability gave a stat change (power, shield, critical)", pool: doneOnField("powered") },
  "powered-RC": { forms: ["powered-RC"], text: "The rear-guards an earlier step of this ability gave a stat change", pool: (ctx) => doneOnField("powered")(ctx).filter((u) => own(ctx).circles.vc?.uid !== u.uid) },
  chosen: { forms: ["chosen"], text: "The units an earlier step of this ability chose", pool: doneOnField("chosen") },
  "opp-same-column": {
    forms: ["opp-same-column"], text: "The opponent's rear-guards in this unit's column",
    pool: (ctx) => { const c = circleOf(ctx.s, ctx.owner, ctx.r.uid); return c ? FACING[c].map((x) => ctx.s.players[other(ctx.owner)].circles[x]).filter((i): i is CardInstance => !!i) : []; },
  },
  stood: { forms: ["stood"], text: "The units this ability stood", pool: doneOnField("stood") },
};

// "front-row ≤3" → ["front-row", "n≤3"]
function split(term: string): [string, string | undefined] {
  const m = term.trim().match(/^(\S+)\s+(≤\d+)$/);
  return m ? [m[1], "n" + m[2]] : [term.trim(), undefined];
}

export const selectorTerms = (who: string) => who.split("&").map((t) => split(t)[0]);
export const unknownSelectors = (who: string) => selectorTerms(who).filter((t) => !SELECTORS[t]);
export const isChoice = (who: string) => selectorTerms(who).some((t) => SELECTORS[t]?.choose);

export interface Pick {
  who: string;                 // selector, e.g. "other-own" or "own-VC & self"
  n?: string;                  // how many may be chosen (overrides the selector's default)
  filter?: string;
  prompt?: (n: number) => Msg;
  bonus?: { stat: "power" | "shield" | "critical"; value: number };
  by?: "opp";                  // the opponent chooses
  upTo?: boolean;              // the player may choose fewer (down to none)
}

// The units the effect acts on; false = asked the player (run the step again with the answer)
// Units this effect can't touch: a player's units under Gyze's immune-except (unless the effect is that card's or a guardian's)
const ownerOf = (ctx: Ctx, u: CardInstance) => locate(ctx.s, u.uid)?.player ?? ctx.owner;
const affectable = (ctx: Ctx, u: CardInstance) => !immuneTo(ctx.db, ctx.s, ownerOf(ctx, u), ctx.r.uid);

export function pickUnits(ctx: Ctx, p: Pick): string[] | false {
  const terms = p.who.split("&").map(split);
  const chosen = terms.find(([t]) => SELECTORS[t]?.choose);
  if (!chosen) {
    const all = terms.flatMap(([t]) => SELECTORS[t]?.pool(ctx) ?? []);
    return [...new Set(matching(ctx, all, p.filter ?? "").filter((u) => affectable(ctx, u)).map((i) => i.uid))];
  }
  // "choose units, and those units and this unit get …": the terms that need no choice (self) join the chosen units
  const fixed = terms.filter((t) => t !== chosen).flatMap(([t]) => SELECTORS[t]?.pool(ctx) ?? []).filter((u) => affectable(ctx, u)).map((i) => i.uid);
  if (ctx.r.answer?.uids) return [...new Set([...ctx.r.answer.uids, ...fixed])];
  const spec = SELECTORS[chosen[0]];
  // Units of the other player chosen by this effect: Resist (cant-be-chosen) keeps them out; Connell's decoy must be chosen first
  const theirs = (u: CardInstance) => ownerOf(ctx, u) !== ctx.owner;
  let opts = matching(ctx, spec.pool(ctx), p.filter ?? "").filter((u) => affectable(ctx, u) && !(theirs(u) && u.mods.some((m) => m.stat === "resist")));
  const decoys = opts.filter((u) => theirs(u) && activeConts(ctx.db, ctx.s, ownerOf(ctx, u), "decoy").some((d) => d.inst.uid === u.uid));
  const { min, max } = range(ctx, p.n ?? chosen[1], spec.choose!);
  if (decoys.length && Math.min(max, opts.length) <= decoys.length) opts = decoys;
  const top = Math.min(max, opts.length);
  if (!top) return fixed;
  const prompt = p.prompt?.(top) ?? msg("choice.grant", { n: top });
  askCards(ctx, prompt, opts, p.upTo ? 0 : Math.min(min, top), top, { bonus: p.bonus, by: p.by ? other(ctx.owner) : undefined });
  return false;
}
