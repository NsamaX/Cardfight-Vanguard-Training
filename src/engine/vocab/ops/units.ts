// Units on the board: call, ride from the drop zone, retire, stand, swap, hollow, can't be hit
import { msg } from "../../../i18n/msg";
import { FRONT, RC, RuleError, SAME_COLUMN, isG, other } from "../../rules";
import { circleOf, ev, locate } from "../../state";
import type { Ability, CardInstance, Circle, PlayerState, Zone } from "../../types";
import { markPlaced, shuffleDeck } from "../../luck";
import { lockUnit, moveCard, placeMate, placeOnRC, retireUnit, returnGUnit, rideOnto, strideOnto, takeForCircle } from "../../zones";
import { activeConts, placeBanned } from "../../cont";
import { emit } from "../../abilities";
import { amount, range } from "../counters";
import { findSet, setOk } from "../filters";
import { ask, askCards, checkChosen, matching, record, say, sourceAt, thatCards } from "../ctx";
import { isChoice, pickUnits } from "../selectors";
import { parseCode, quoted, type Code } from "../../code";
import type { Caused, Ctx, OpSpec } from "../types";
import { num } from "./resources";
import { lookOrder } from "./cards";

const me = (ctx: Ctx): PlayerState => ctx.s.players[ctx.owner];
const rcUnits = (ctx: Ctx, p = ctx.owner) => RC.map((c) => ctx.s.players[p].circles[c]).filter((i): i is CardInstance => !!i);
const why = (ctx: Ctx) => (ctx.r.carry?.at === "turn-end" ? msg("reason.turnEnd") : msg("reason.effect", { label: ctx.r.label }));

// Circles a card may be called to: never one with a locked card on it
function circleOptions(ctx: Ctx, to?: string): Circle[] {
  return circlesFor(ctx, to).filter((c) => !me(ctx).locked?.[c]);
}

function circlesFor(ctx: Ctx, to?: string): Circle[] {
  const ps = me(ctx), self = circleOf(ctx.s, ctx.owner, ctx.r.uid);
  if (to === "empty") return RC.filter((c) => !ps.circles[c]);
  if (to === "different") return RC.filter((c) => !ctx.r.usedCircles.includes(c));
  if (to === "different-occupied") return RC.filter((c) => !ctx.r.usedCircles.includes(c) && !!ps.circles[c]);
  // Separate circles in different rows: each call takes a row no earlier call of this step used
  if (to === "different-rows") return RC.filter((c) => !ctx.r.usedCircles.some((u) => u === c || FRONT.includes(u) === FRONT.includes(c)));
  if (to === "not-self") return RC.filter((c) => c !== self);
  if (to === "same-column") {
    // This unit's column; a card off the field (Hades Steersman in the drop zone) means the column of "that unit"
    const that = thatCards(ctx)[0];
    const ref = self ?? (that ? circleOf(ctx.s, ctx.owner, that) : undefined);
    if (ref === "vc") return ["back_center"];
    const pair = ref && SAME_COLUMN[ref];
    return pair ? [pair] : [];
  }
  return RC;
}

// Cards a call may take from its named zones (hand, drop, bind): no G cards, except from the bind zone (Gyze calls the Zeroth Dragons);
// Neon Gyze's bind-stay keeps its cards in the bind zone; Gyze's only-zeroth-dragons keeps other cards off the circles
function callSources(ctx: Ctx, src: string): CardInstance[] {
  const ps = me(ctx);
  const stay = activeConts(ctx.db, ctx.s, ctx.owner, "bind-stay").map((x) => x.code.named.filter ?? "");
  const bind = ps.bind.filter((b) => !stay.some((f) => matching(ctx, [b], f).length));
  return matching(ctx, [...(src.includes("hand") ? ps.hand : []), ...(src.includes("drop") ? ps.drop : []), ...(src.includes("bind") ? bind : [])])
    .filter((i) => (!isG(ctx.db[i.key]) || ps.bind.includes(i)) && !placeBanned(ctx.db, ctx.s, ctx.owner, i.key));
}

// call(self→RC) works on this card in the soul (a starter), the drop zone or the bind zone
const selfCallable = (ctx: Ctx) => { const z = sourceAt(ctx)?.zone; return z === "soul" || z === "drop" || z === "bind"; };

// call(drop→RC, n≤1, filter={filter}, to=…) / call(hand+drop→RC, …) / call(drop→GC, n≤2, filter=different-grades) / call(self→RC, to=…)
function runCall(ctx: Ctx): boolean {
  const [src, dst] = ctx.c.pos[0].split("→");
  const ps = me(ctx), r = ctx.r;
  if (src === "G") return true;   // a G guardian calling itself: done by the rules (game.ts)

  // call(deck→GC, n=5, rest): the top cards of the deck guard (Quintet Wall); filter=…, else=drop: reveal them, call the
  // matching ones, the rest go to the drop zone (Aegis)
  if (src === "deck") {
    if (!ctx.s.battle) return true;
    for (const top of ps.deck.slice(0, amount(ctx, ctx.c.named.n ?? "1"))) {
      if (ctx.c.named.filter && !matching(ctx, [top]).length) {
        say(ctx, "log.revealTop", { card: ctx.db[top.key].name }, top.uid);
        if (ctx.c.named.else === "drop") { moveCard(ctx.db, ctx.s, top.uid, "drop"); say(ctx, "log.searchDrop", { card: ctx.db[top.key].name }, top.uid); }
        else markPlaced([top]);
        continue;
      }
      ev(ctx.out, "call", ctx.owner, msg("log.callGC", { card: ctx.db[top.key].name }), top.uid);
      const inst = moveCard(ctx.db, ctx.s, top.uid, "GC");
      if (ctx.c.pos.includes("rest")) inst.rested = true;
    }
    return true;
  }

  // call(self→GC): during a guard step, this card guards (Skeleton Assault Soldier from the bind zone)
  if (src === "self" && dst === "GC") {
    const at = sourceAt(ctx);
    if (!at || !selfCallable(ctx) || !ctx.s.battle) return true;
    ev(ctx.out, "call", ctx.owner, msg("log.callGC", { card: ctx.db[at.inst.key].name }), at.inst.uid);
    moveCard(ctx.db, ctx.s, ctx.r.uid, "GC");
    return true;
  }

  if (src === "self") {
    const at = sourceAt(ctx);
    const circles = circleOptions(ctx, ctx.c.named.to);
    if (!at || !selfCallable(ctx) || !circles.length) return true;
    if (!r.answer) return ask(ctx, { kind: "circle", prompt: msg("choice.callSelf", { card: ctx.db[at.inst.key].name }), side: ctx.owner, options: circles, cards: [at.inst.uid] });
    if (r.answer.to) {
      const { inst, from } = takeForCircle(ctx.s, r.uid);
      placeOnRC(ctx.db, ctx.s, ctx.owner, inst, r.answer.to, from, ctx.out);
      record(ctx, "called", [inst]);
    }
    return true;
  }

  // The number is counted once, when the call starts (n≤rc-count: the rear-guards before any is called)
  if (r.local.max === undefined) {
    const n = range(ctx, ctx.c.pos.find((x) => x.startsWith("n≤")) ?? (ctx.c.named.n ? `n=${ctx.c.named.n}` : "1"), "1");
    Object.assign(r.local, n);
  }
  const min = Number(r.local.min), max = Number(r.local.max);
  // Set rules in the filter (grade-sum≤4, different-names): offer only cards that keep the cards called so far valid.
  // A card this call put on the field and that went back (called over) is a new card: it may be called again
  const so = () => (r.done.called ?? []).map((d) => ctx.db[d.key]);
  const pool = () => callSources(ctx, src).filter((i) => setOk([...so(), ctx.db[i.key]], ctx.c.named.filter ?? ""));

  if (dst === "GC") {
    // n=2 with "you may call them": all of them or none; as many as the drop zone allows when it can't give n (n≤: any number)
    const opts = pool();
    const flt = ctx.c.named.filter ?? "";
    let size = max;
    while (size > 0 && !findSet(opts.map((i) => ctx.db[i.key]), flt, size)) size--;
    if (!r.answer?.uids) {
      if (!opts.length) return true;
      return askCards(ctx, msg("choice.callToGC", { n: size }), opts, 0, size);
    }
    const n = r.answer.uids.length;
    if (min === max && n > 0 && n !== size) throw new RuleError("err.callAllOrNone", { n: size });
    checkChosen(ctx, r.answer.uids);
    for (const u of r.answer.uids) {
      ev(ctx.out, "call", ctx.owner, msg("log.callGC", { card: ctx.db[locate(ctx.s, u)!.inst.key].name }), u);
      moveCard(ctx.db, ctx.s, u, "GC");
    }
    return true;
  }

  // One card at a time: pick a card, then its circle
  for (;;) {
    const count = Number(r.local.count ?? 0);
    if (count >= max) return true;
    if (!r.local.card) {
      if (r.answer?.uids) {
        const picked = r.answer.uids[0];
        r.answer = undefined;
        if (!picked) return true;
        r.local.card = picked;
      } else {
        const opts = pool();
        if (!opts.length || !circleOptions(ctx, ctx.c.named.to).length) return true;
        return askCards(ctx, msg("choice.callPick", { i: count + 1, max }), opts, count < min ? 1 : 0, 1);
      }
    }
    const circles = circleOptions(ctx, ctx.c.named.to);
    if (!circles.length) { r.local.card = undefined; return true; }
    if (!r.answer?.to) {
      if (r.answer) { r.local.card = undefined; return true; }   // no circle chosen = stop calling
      const inst = locate(ctx.s, String(r.local.card))!.inst;
      return ask(ctx, { kind: "circle", prompt: msg("choice.callCircle", { card: ctx.db[inst.key].name }), side: ctx.owner, options: circles, cards: [inst.uid], ...(count < min ? { forced: true } : {}) });
    }
    const to = r.answer.to;
    r.answer = undefined;
    const { inst, from } = takeForCircle(ctx.s, String(r.local.card));
    placeOnRC(ctx.db, ctx.s, ctx.owner, inst, to, from, ctx.out);
    record(ctx, "called", [inst]);
    r.usedCircles.push(to);
    r.local.card = undefined;
    r.local.count = count + 1;
  }
}

function rcTo(ctx: Ctx, to: "deck" | "soul", prompt: ReturnType<typeof msg>): boolean {
  const n = num(ctx.c.pos[0]);
  if (!ctx.r.answer?.uids) return askCards(ctx, prompt, matching(ctx, rcUnits(ctx)), n, n);
  for (const u of ctx.r.answer.uids) {
    const inst = moveCard(ctx.db, ctx.s, u, to);
    say(ctx, to === "deck" ? "log.toDeckBottom" : "log.soulIn", { card: ctx.db[inst.key].name }, u);
  }
  return true;
}

const restable = (ctx: Ctx) => matching(ctx, rcUnits(ctx)).filter((u) => !u.rested);
// effect: rested by an effect (not a cost), which "when this unit [Rest]s due to the effect of your card" waits for
function restUnit(ctx: Ctx, u: CardInstance, effect = false, revelation = false) {
  u.rested = true;
  say(ctx, "log.rest", { card: ctx.db[u.key].name }, u.uid);
  const at = locate(ctx.s, u.uid);
  if (effect && at) emit(ctx.db, ctx.s, { kind: "rest", player: at.player, uid: u.uid, key: u.key, cause: ctx.owner, causeUid: ctx.r.uid, ...(revelation ? { revelation } : {}) });
}

// Our other rear-guards that may still be put into hollow
const hollowable = (ctx: Ctx) => matching(ctx, rcUnits(ctx)).filter((u) => u.uid !== ctx.r.uid && !u.hollowed);

const rideOptions = (ctx: Ctx) => matching(ctx, ctx.c.pos[0] === "deck→VC" ? me(ctx).deck.slice(0, ctx.c.named.look ? num(ctx.c.named.look) : undefined) : me(ctx).drop).filter((i) => !isG(ctx.db[i.key]) && !placeBanned(ctx.db, ctx.s, ctx.owner, i.key));

// The call in the same ability, and its filter (what "the called units" can be)
const callIn = (ab: Ability) => [...(ab.cost ?? []), ...ab.effect].map(parseCode).find((x) => x.name === "call");
const callFilter = (ab: Ability) => callIn(ab)?.named.filter;
const callsSelf = (ab: Ability) => !!callIn(ab)?.pos[0]?.startsWith("self→");

function callCauses(c: Code): Caused[] {
  const [src, to] = (c.pos[0] ?? "").split("→") as [string, Zone];
  if (src === "self") return [{ move: { from: "soul", to }, who: "self" }];
  if (src === "G") return [{ move: { from: "G", to }, who: "self" }];
  return src.split("+").map((from) => ({ move: { from: from as Zone, to }, who: "chosen" as const, filter: c.named.filter }));
}

// cant-be-chosen(self | chosen, by=opp): the opponent's effects can't choose the unit (Resist); a CONT keeps it while it holds
const markOp = (stat: "resist", forms: string[], text: string, log: "log.resist"): OpSpec => ({
  forms, text,
  cont: (ctx) => { const at = sourceAt(ctx); for (const u of ctx.c.pos[0] === "self" ? (at ? [at.inst] : []) : []) u.mods.push({ stat, value: 1, source: ctx.r.label, until: "cont" }); },
  run: (ctx) => {
    const uids = pickUnits(ctx, { who: ctx.c.pos[0] });
    if (uids === false) return false;
    for (const u of uids) {
      const inst = locate(ctx.s, u)!.inst;
      inst.mods.push({ stat, value: 1, source: ctx.r.label, until: (ctx.c.named.until ?? "turn-end") as "turn-end" | "battle-end" });
      say(ctx, log, { card: ctx.db[inst.key].name }, u);
    }
    return true;
  },
});

const shuffleOwn = (ctx: Ctx) => {
  shuffleDeck(ctx.s, me(ctx));
  say(ctx, "log.shuffle");
  emit(ctx.db, ctx.s, { kind: "shuffle", player: ctx.owner });
};

// Dogetts on any RC: the Legion cost becomes its code (drop-to-deck-top(4, filter=grade≥2))
const legionCost = (ctx: Ctx) => (["me", "bot"] as const).flatMap((p) => activeConts(ctx.db, ctx.s, p, "legion-cost"))[0]?.code.pos[0];
const legionReturnable = (ctx: Ctx) => { const c = legionCost(ctx); return c ? matching(ctx, me(ctx).drop, parseCode(c).named.filter ?? "") : me(ctx).drop; };

const strideTargets = (ctx: Ctx) => {
  const vc = me(ctx).circles.vc;
  if (!vc || ctx.db[vc.key].type === "g-unit") return [];
  return matching(ctx, me(ctx).gZone.filter((g) => g.faceUp && ctx.db[g.key].type === "g-unit"), ctx.c.pos[0]);
};

const lockedOf = (ctx: Ctx) => Object.values(me(ctx).locked ?? {}).filter((i): i is CardInstance => !!i);

// search-call(deck, n=4, call=2, to=different, rest=deck-top): search the deck for n cards, shuffle, call `call` of them to
// separate RC, put the rest on top of the deck in the order the player picks (first picked = top). The found cards wait on
// top of the deck between the steps (nothing else happens in between)
function runSearchCall(ctx: Ctx): boolean {
  const ps = me(ctx), r = ctx.r;
  const found = () => String(r.local.found ?? "").split(",").filter(Boolean).filter((u) => ps.deck.some((d) => d.uid === u));
  if (r.local.found === undefined) {
    const n = Math.min(num(ctx.c.named.n ?? "1"), ps.deck.length);
    if (!n) return true;
    if (!r.answer?.uids) return askCards(ctx, msg("choice.searchExact", { n }), ps.deck, n, n);
    const picked = r.answer.uids;
    r.answer = undefined;
    r.local.found = picked.join(",");
    const cards = picked.map((u) => ps.deck.find((d) => d.uid === u)!);
    shuffleDeck(ctx.s, ps, ps.deck.filter((d) => !picked.includes(d.uid)));
    ps.deck.unshift(...cards);
    markPlaced(cards);
    say(ctx, "log.searchFound", { n: picked.length });
    say(ctx, "log.shuffle");
    emit(ctx.db, ctx.s, { kind: "shuffle", player: ctx.owner });
  }
  const want = num(ctx.c.named.call ?? "1");
  for (;;) {
    const count = Number(r.local.count ?? 0);
    const circles = circleOptions(ctx, ctx.c.named.to);
    if (count >= want || !found().length || !circles.length) break;
    if (!r.local.card) {
      if (!r.answer?.uids) return askCards(ctx, msg("choice.callPick", { i: count + 1, max: want }), found().map((u) => ps.deck.find((d) => d.uid === u)!), 1, 1);
      r.local.card = r.answer.uids[0];
      r.answer = undefined;
    }
    if (!r.answer?.to) {
      const inst = ps.deck.find((d) => d.uid === r.local.card)!;
      return ask(ctx, { kind: "circle", prompt: msg("choice.callCircle", { card: ctx.db[inst.key].name }), side: ctx.owner, options: circles, cards: [inst.uid], forced: true });
    }
    const to = r.answer.to;
    r.answer = undefined;
    const { inst, from } = takeForCircle(ctx.s, String(r.local.card));
    placeOnRC(ctx.db, ctx.s, ctx.owner, inst, to, from, ctx.out);
    record(ctx, "called", [inst]);
    r.usedCircles.push(to);
    r.local.card = undefined;
    r.local.count = count + 1;
  }
  // The rest: the player picks the order, one card at a time from the top down
  const ordered = String(r.local.ordered ?? "").split(",").filter(Boolean);
  for (;;) {
    const left = found().filter((u) => !ordered.includes(u));
    if (left.length > 1 && !r.answer?.uids) {
      return askCards(ctx, msg("choice.deckTopOrder", { i: ordered.length + 1, n: ordered.length + left.length }), left.map((u) => ps.deck.find((d) => d.uid === u)!), 1, 1);
    }
    ordered.push(...(left.length > 1 ? r.answer!.uids! : left));
    r.answer = undefined;
    r.local.ordered = ordered.join(",");
    if (left.length <= 1) break;
  }
  const top = ordered.map((u) => ps.deck.find((d) => d.uid === u)!);
  ps.deck = [...top, ...ps.deck.filter((d) => !ordered.includes(d.uid))];
  for (const inst of top) say(ctx, "log.toDeckTop", { card: ctx.db[inst.key].name }, inst.uid);
  return true;
}

export const UNIT_OPS: Record<string, OpSpec> = {
  "search-call": {
    causes: () => [{ move: { from: "deck", to: "RC" }, who: "chosen" }],
    forms: ["search-call(deck, n=#, call=#, to=different, rest=deck-top)"],
    text: "Search the deck for n cards, shuffle, call some of them to separate RC (call=), put the rest on top of the deck in any order",
    canDo: (ctx) => me(ctx).deck.length > 0,
    run: runSearchCall,
  },
  "cant-be-chosen": markOp("resist", ["cant-be-chosen(self, by=opp)", "cant-be-chosen(chosen, by=opp, until=turn-end)"], "The unit can't be chosen by the effects of the opponent's cards (like Resist)", "log.resist"),
  // lose-all-abilities(opp-same-column, until=turn-end): the units lose all their abilities and can't gain any (Pichan)
  "lose-all-abilities": {
    forms: ["lose-all-abilities(opp-same-column, until=turn-end)"], text: "The units lose all their abilities and can't gain new ones until the end of the turn",
    run: (ctx) => {
      const uids = pickUnits(ctx, { who: ctx.c.pos[0] });
      if (uids === false) return false;
      for (const u of uids) {
        const inst = locate(ctx.s, u)!.inst;
        inst.mods.push({ stat: "lost-all", value: 1, source: ctx.r.label, until: "turn-end" });
        inst.grants = [];
        say(ctx, "log.loseAll", { card: ctx.db[inst.key].name }, u);
      }
      return true;
    },
  },
  // unlock(own, n=1): choose one of our locked cards and unlock it (it is a unit again, face up)
  unlock: {
    forms: ["unlock(own, n=#)"], text: "Choose our locked cards and unlock them",
    canDo: (ctx) => lockedOf(ctx).length > 0,
    run: (ctx) => {
      const ps = me(ctx), opts = lockedOf(ctx);
      if (!opts.length) return true;
      const n = Math.min(num(ctx.c.named.n ?? "1"), opts.length);
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.unlock", { n }), opts, n, n);
      for (const u of ctx.r.answer.uids) {
        const [c, inst] = (Object.entries(ps.locked ?? {}) as [Circle, CardInstance][]).find(([, i]) => i?.uid === u)!;
        delete ps.locked![c];
        inst.faceUp = true;
        ps.circles[c] = inst;
        say(ctx, "log.unlock", { card: ctx.db[inst.key].name }, u);
      }
      return true;
    },
  },
  // stride-from-G-faceup(name("…")): STRIDE a face-up card with this name from our G zone on our VC (Barigiran)
  "stride-from-G-faceup": {
    forms: ['stride-from-G-faceup(name("$"))'], text: "STRIDE a face-up G unit with this name from our G zone on VC",
    causes: () => [{ stride: true, who: "chosen" }],
    canDo: (ctx) => strideTargets(ctx).length > 0,
    run: (ctx) => {
      const opts = strideTargets(ctx);
      if (!opts.length) return true;
      if (opts.length > 1 && !ctx.r.answer?.uids) return askCards(ctx, msg("choice.strideFaceUp"), opts, 1, 1);
      strideOnto(ctx.db, ctx.s, ctx.owner, ctx.r.answer?.uids?.[0] ?? opts[0].uid, ctx.out);
      return true;
    },
  },
  // hand-keep(both, 8): each player (we first) chooses that many hand cards and discards the rest (Mistof)
  "hand-keep": {
    forms: ["hand-keep(both, #)"], text: "Each player keeps that many cards of their choice in hand and discards the rest",
    run: (ctx) => {
      const keep = num(ctx.c.pos[1]);
      for (const p of [ctx.owner, other(ctx.owner)]) {
        if (ctx.r.local[`kept-${p}`]) continue;
        const hand = ctx.s.players[p].hand;
        if (hand.length > keep) {
          if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.handKeep", { n: keep }), hand, keep, keep, p === ctx.owner ? undefined : { by: p });
          for (const h of hand.filter((x) => !ctx.r.answer!.uids!.includes(x.uid))) {
            const inst = moveCard(ctx.db, ctx.s, h.uid, "drop");
            ev(ctx.out, "discard", p, msg("log.discard", { card: ctx.db[inst.key].name }), inst.uid);
          }
          ctx.r.answer = undefined;
        }
        ctx.r.local[`kept-${p}`] = 1;
      }
      return true;
    },
  },
  // Bufoo's CONT: read by the rules before each damage check (game.ts, ops/damage.ts); as a step it binds this unit and the check is skipped
  "damage-check-bind-self": {
    forms: ["damage-check-bind-self(self)"], text: "We may bind this unit instead of a damage check (CONT, read by the rules before each damage check)",
    cont: () => {},
    run: (ctx) => {
      const at = sourceAt(ctx);
      if (at?.zone !== "circle" || ctx.s.battle?.checkReplaced) return true;   // another Bufoo already replaced this check
      moveCard(ctx.db, ctx.s, ctx.r.uid, "bind");
      say(ctx, "log.bindInstead", { card: ctx.db[at.inst.key].name }, ctx.r.uid);
      if (ctx.s.battle) ctx.s.battle.checkReplaced = true;
      return true;
    },
  },
  call: {
    causes: callCauses,
    forms: ["call(drop→RC, n≤#, filter={filter})", "call(hand→RC, n≤#, filter={filter})", "call(bind→RC, n=#, filter={filter}, to=different)", "call(drop→RC, n≤#, to=different-rows)", "call(drop→RC, n≤#, to=different-occupied)", "call(deck→GC, n=#, rest)", "call(deck→GC, n=#)", "call(deck→GC, n=dropped)", "call(deck→GC, n=#, filter={filter}, rest, else=drop)", "call(hand+drop→RC, n≤#, filter={filter}, to=empty)", "call(drop→RC, n=#, filter=that-card)", "call(drop→RC, n≤#, to=different)", "call(drop→RC, n≤#, filter={filter}, to=same-column)", "call(drop→RC, n≤#, filter={filter}, to=not-self)", "call(drop→GC, n≤#, filter=different-grades)", "call(self→RC)", "call(self→RC, to=empty)", "call(self→RC, to=same-column)", "call(self→GC)", "call(G→GC, self)"],
    text: "Call cards from hand / drop / bind to rear-guard circles (to= empty / different / different-rows / different-occupied (circles with a unit) / not-self / same-column) or to the guardian circle; self = this card from the soul or the drop zone; deck→GC = the top cards of the deck",
    // Something to call: a card in the named zones that passes the filter (e.g. "that card" is still in the drop zone)
    canDo: (ctx) => {
      const [src] = ctx.c.pos[0].split("→");
      if (src === "G") return true;
      if (src === "deck") return me(ctx).deck.length > 0 && !!ctx.s.battle;
      if (src === "self" && ctx.c.pos[0].endsWith("GC")) return selfCallable(ctx) && !!ctx.s.battle;
      if (src === "self") return selfCallable(ctx) && circleOptions(ctx, ctx.c.named.to).length > 0;
      return callSources(ctx, src).length > 0;
    },
    run: runCall,
  },
  // ride(self, rest): this card rides from the drop zone; ride(drop→VC, n≤1, filter={filter}, rest): ride a chosen drop zone card.
  // This isn't the ride step's normal ride (that one can still be used, unless no-normal-ride says otherwise)
  ride: {
    causes: (c) => [c.pos[0] === "self" ? { move: { from: "drop", to: "VC" }, who: "self" } : { move: { from: c.pos[0] === "deck→VC" ? "deck" : "drop", to: "VC" }, who: "chosen", filter: c.named.filter }],
    forms: ["ride(self)", "ride(self, rest)", "ride(self, stand)", "ride(drop→VC, n≤1, filter={filter})", "ride(drop→VC, n≤1, filter={filter}, rest)", "ride(drop→VC, n≤1, filter={filter}, stand)", "ride(deck→VC, n≤1, filter={filter}, stand)", "ride(deck→VC, n≤1, filter={filter}, look=top-#)"],
    text: "Ride this card, or a chosen card, from the drop zone or the deck (deck→VC: search it (look=top-n: among the top n), then shuffle; rest = as [Rest], stand = as [Stand], neither = as the old vanguard was; the old vanguard goes to the soul)",
    canDo: (ctx) => (ctx.c.pos[0] === "self" ? sourceAt(ctx)?.zone === "drop" : ctx.c.pos[0] === "deck→VC" || rideOptions(ctx).length > 0),
    run: (ctx) => {
      const rest = ctx.c.pos.includes("rest") ? true : ctx.c.pos.includes("stand") ? false : undefined;
      let uid: string | undefined;
      if (ctx.c.pos[0] === "self") {
        if (sourceAt(ctx)?.zone !== "drop") return true;
        uid = ctx.r.uid;
      } else {
        const fromDeck = ctx.c.pos[0] === "deck→VC";
        const opts = rideOptions(ctx);
        const { min } = range(ctx, ctx.c.pos[1] ?? "n≤1", "n≤1");
        if (opts.length && !ctx.r.answer?.uids) return askCards(ctx, msg("choice.ridePick"), opts, Math.min(min, 1), 1);
        uid = ctx.r.answer?.uids?.[0];
        if (uid) record(ctx, "rode", [rideOnto(ctx.db, ctx.s, ctx.owner, uid, ctx.out, rest)]);
        if (fromDeck) shuffleOwn(ctx);
        return true;
      }
      record(ctx, "rode", [rideOnto(ctx.db, ctx.s, ctx.owner, uid, ctx.out, rest)]);
      return true;
    },
  },
  // legion(20000, name("…")): if the opponent's vanguard is grade 3 or greater, once per turn: return 4 drop zone cards to the deck,
  // search the deck for the named card, put it beside the vanguard (Legion), and shuffle. 20000 is the pair's printed Power together
  legion: {
    causes: (c) => [{ move: { from: "drop", to: "deck" }, who: "chosen" }, { move: { from: "deck", to: "VC" }, who: "chosen", filter: c.pos[1] }],
    forms: ['legion(#, name("$"))'], text: "Legion with the named card (ACT of the vanguard; once per turn, the opponent's vanguard grade 3 or greater, return 4 drop zone cards to the deck)",
    canDo: (ctx) => {
      const ps = me(ctx), opp = ctx.s.players[other(ctx.owner)].circles.vc;
      return ps.circles.vc?.uid === ctx.r.uid && !ps.mate && ps.legionTurn !== ctx.s.turn && legionReturnable(ctx).length >= 4 && !!opp && ctx.db[opp.key].grade >= 3;
    },
    run: (ctx) => {
      const ps = me(ctx), r = ctx.r;
      if (!r.local.returned) {
        if (!r.answer?.uids) return askCards(ctx, msg("choice.legionReturn"), legionReturnable(ctx), 4, 4);
        for (const u of r.answer.uids) moveCard(ctx.db, ctx.s, u, "deck", { top: !!legionCost(ctx) });
        r.local.returned = 1;
        r.answer = undefined;
      }
      const mateName = quoted(ctx.c.pos[1]);
      const opts = matching(ctx, ps.deck, ctx.c.pos[1]);
      if (opts.length && !r.answer?.uids) return askCards(ctx, msg("choice.legionMate", { card: mateName }), opts, 1, 1);
      if (opts.length) placeMate(ctx.db, ctx.s, ctx.owner, r.answer!.uids![0], ctx.out);
      else say(ctx, "log.legionNoMate", { card: mateName });
      shuffleOwn(ctx);
      return true;
    },
  },
  "no-normal-ride": {
    forms: ["no-normal-ride(if=rode)"], text: "We can't normal ride for the rest of this turn's ride step",
    run: (ctx) => { ctx.s.rodeThisTurn = true; return true; },
  },
  "to-G-faceup": {
    causes: () => [{ move: { from: "VC", to: "G" }, who: "self" }],
    forms: ["to-G-faceup(self)"], text: "Put this unit into the G zone face up (a G unit on VC: its heart is the vanguard again; a rear-guard: it leaves the field, e.g. Twitterun)",
    run: (ctx) => {
      const at = sourceAt(ctx);
      if (at?.zone === "circle" && at.circle === "vc") returnGUnit(ctx.db, ctx.s, ctx.owner, ctx.out);
      else if (at?.zone === "circle") { moveCard(ctx.db, ctx.s, ctx.r.uid, "G"); say(ctx, "log.toGFaceUp", { card: ctx.db[at.inst.key].name }, ctx.r.uid); }
      return true;
    },
  },
  // retire(opp-RC, n≤1) (up to) / retire(opp-RC, n=1) (choose that many) / retire(own, target=boosted) / retire(own, target=called): the target= selector wins over the first argument
  retire: {
    causes: (c) => [{ move: { from: "RC", to: "drop", by: "retire" }, who: (c.named.target ?? c.pos[0]).startsWith("opp") ? "opp" : "chosen" }],
    forms: ["retire({target})", "retire(opp-RC, n≤#)", "retire(opp-RC, n=#)", "retire(own, target=boosted)", "retire(own, target=called, at=turn-end)"], text: "Retire units",
    run: (ctx) => {
      const who = ctx.c.named.target ?? ctx.c.pos[0];
      const opp = who.startsWith("opp");
      const n = ctx.c.pos[1] ?? (ctx.c.named.n ? `n=${ctx.c.named.n}` : undefined);
      const uids = pickUnits(ctx, { who, n, upTo: !n?.startsWith("n="), prompt: () => msg("choice.retireOpp") });
      if (uids === false) return false;
      for (const u of uids) {
        const l = locate(ctx.s, u);
        if (l?.zone === "circle" && l.circle !== "vc") { retireUnit(ctx.db, ctx.s, l.player, l.circle!, ctx.out, opp ? msg("reason.effect", { label: ctx.r.label }) : why(ctx)); record(ctx, "retired", [l.inst]); }
      }
      return true;
    },
  },
  // retire-recall(that): retire the opponent's rear-guard the timing was about; the opponent looks at their top card and calls it
  // to a rear-guard circle they choose (Jagdanarruga)
  "retire-recall": {
    causes: () => [{ move: { from: "RC", to: "drop", by: "retire" }, who: "opp" }, { move: { from: "deck", to: "RC" }, who: "opp" }],
    forms: ["retire-recall(that)"], text: "Retire that opponent's rear-guard; the opponent looks at the top card of their deck and calls it to a (RC) they choose",
    run: (ctx) => {
      const r = ctx.r, opp = other(ctx.owner);
      if (r.local.recalled === undefined) {
        const l = locate(ctx.s, thatCards(ctx)[0] ?? "");
        if (l?.zone !== "circle" || l.circle === "vc" || l.player === ctx.owner) return true;
        retireUnit(ctx.db, ctx.s, l.player, l.circle!, ctx.out, msg("reason.effect", { label: ctx.r.label }));
        r.local.recalled = ctx.s.players[opp].deck[0]?.uid ?? "";
      }
      const top = ctx.s.players[opp].deck.find((d) => d.uid === r.local.recalled);
      const circles = RC.filter((c) => !ctx.s.players[opp].locked?.[c]);
      if (!top || !circles.length) return true;
      if (!r.answer?.to) return ask(ctx, { kind: "circle", prompt: msg("choice.callCircle", { card: ctx.db[top.key].name }), side: opp, options: circles, cards: [top.uid], forced: true, by: opp });
      const { inst, from } = takeForCircle(ctx.s, top.uid);
      placeOnRC(ctx.db, ctx.s, opp, inst, r.answer.to, from, ctx.out);
      return true;
    },
  },
  "retire-own": {
    causes: () => [{ move: { from: "RC", to: "drop", by: "retire" }, who: "chosen" }],
    forms: ["retire-own(#)", "retire-own(#, filter={filter})"], text: "Retire our own rear-guards (usually a cost)",
    canPay: (ctx) => matching(ctx, rcUnits(ctx)).filter((u) => u.uid !== ctx.r.uid).length >= num(ctx.c.pos[0]),
    run: (ctx) => {
      const opts = matching(ctx, rcUnits(ctx)).filter((u) => u.uid !== ctx.r.uid);
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.retireOwn"), opts, 1, 1);
      retireUnit(ctx.db, ctx.s, ctx.owner, circleOf(ctx.s, ctx.owner, ctx.r.answer.uids[0])!, ctx.out, msg("reason.cost"));
      return true;
    },
  },
  "retire-self": {
    causes: () => [{ move: { from: "RC", to: "drop", by: "retire" }, who: "self" }],
    forms: ["retire-self"], text: "Retire this unit (a cost)",
    canPay: (ctx) => { const at = sourceAt(ctx); return at?.zone === "circle" && at.circle !== "vc"; },
    run: (ctx) => { const at = sourceAt(ctx); if (at?.zone === "circle" && at.circle !== "vc") retireUnit(ctx.db, ctx.s, ctx.owner, at.circle!, ctx.out, msg("reason.cost")); return true; },
  },
  // rc-to-deck-bottom(1, filter={filter}) / rc-to-soul(1, filter={filter}): a cost, chosen rear-guards go to the bottom of the deck / into the soul
  "rc-to-deck-bottom": {
    causes: (c) => [{ move: { from: "RC", to: "deck" }, who: "chosen", filter: c.named.filter }],
    forms: ["rc-to-deck-bottom(#, filter={filter})"], text: "Put chosen rear-guards of ours on the bottom of the deck (a cost)",
    canPay: (ctx) => matching(ctx, rcUnits(ctx)).length >= num(ctx.c.pos[0]),
    run: (ctx) => rcTo(ctx, "deck", msg("choice.rcToDeckBottom", { n: num(ctx.c.pos[0]) })),
  },
  "rc-to-soul": {
    causes: (c) => [{ move: { from: "RC", to: "soul" }, who: "chosen", filter: c.named.filter }],
    forms: ["rc-to-soul(#, filter={filter})"], text: "Put chosen rear-guards of ours into the soul (a cost)",
    canPay: (ctx) => matching(ctx, rcUnits(ctx)).length >= num(ctx.c.pos[0]),
    run: (ctx) => rcTo(ctx, "soul", msg("choice.rcToSoul", { n: num(ctx.c.pos[0]) })),
  },
  // lose-ability(self, until=turn-end): this ability can't trigger again this turn. lose-ability(self, Restraint, …): the unit loses the keyword (cont.ts attackBan)
  "lose-ability": {
    forms: ["lose-ability(self, until=turn-end)", "lose-ability(self, Restraint, until=turn-end)"], text: "This unit loses this ability (or a keyword) until the end of the turn",
    run: (ctx) => {
      const at = sourceAt(ctx);
      if (at) at.inst.usedThisTurn.push(`lost:${ctx.c.pos[1] ?? ctx.r.key}`);
      return true;
    },
  },
  // opp-retires(opp-RC, n=soul-charged(filter)): the opponent chooses that many of their rear-guards and retires them
  "opp-retires": {
    causes: () => [{ move: { from: "RC", to: "drop", by: "retire" }, who: "opp" }],
    forms: ["opp-retires(opp-RC, n=#)", "opp-retires(opp-RC, n=soul-charged(filter))"], text: "The opponent chooses and retires that many of their own rear-guards",
    run: (ctx) => {
      const n = amount(ctx, (ctx.c.named.n ?? "1"));
      const uids = pickUnits(ctx, { who: "opp-RC", n: `n=${n}`, by: "opp", prompt: (k) => msg("choice.oppRetires", { n: k }) });
      if (uids === false) return false;
      const opp = other(ctx.owner);
      for (const u of uids) retireUnit(ctx.db, ctx.s, opp, circleOf(ctx.s, opp, u)!, ctx.out, msg("reason.effect", { label: ctx.r.label }));
      return true;
    },
  },
  // stand(own, filter={filter}): stand our matching units; they're remembered as "stood" for later steps (e.g. drive(-3, stood))
  // choose-unit(own-rear-guard): only choose units; later steps and if=soul-has-chosen-name refer to them as chosen
  "choose-unit": {
    forms: ["choose-unit({target})"], text: "Choose units (nothing happens to them; later steps refer to them as chosen)",
    run: (ctx) => {
      const uids = pickUnits(ctx, { who: ctx.c.pos[0], filter: ctx.c.named.filter, prompt: (n) => msg("choice.chooseUnit", { n }) });
      if (uids === false) return false;
      record(ctx, "chosen", uids.map((u) => locate(ctx.s, u)!.inst));
      return true;
    },
  },
  stand: {
    forms: ["stand({target})", "stand(own, filter={filter})", "stand(own-RC, filter={filter})", "stand(own, filter={filter}, at=battle-end)"], text: "Stand units",
    run: (ctx) => {
      const uids = pickUnits(ctx, { who: ctx.c.pos[0], filter: ctx.c.named.filter, prompt: (n) => msg(ctx.c.pos[0].includes("≤") ? "choice.standUpTo" : "choice.stand", { n }) });
      if (uids === false) return false;
      const units = uids.map((u) => locate(ctx.s, u)!.inst);
      // stood: the chosen units; woke: those of them that were rested ("if you [Stand] it")
      record(ctx, "woke", units.filter((u) => u.rested));
      for (const u of units) {
        if (u.rested) { u.rested = false; say(ctx, "log.stand", { card: ctx.db[u.key].name }, u.uid); }
      }
      record(ctx, "stood", units);
      return true;
    },
  },
  // rest-own(1, filter={filter}): a cost, [Rest] standing rear-guards of ours
  "rest-own": {
    forms: ["rest-own(#)", "rest-own(#, filter={filter})"], text: "[Rest] our standing rear-guards (a cost; filter= which ones)",
    canPay: (ctx) => restable(ctx).length >= num(ctx.c.pos[0]),
    run: (ctx) => {
      const n = num(ctx.c.pos[0]);
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.restOwn", { n }), restable(ctx), n, n);
      for (const u of ctx.r.answer.uids) restUnit(ctx, locate(ctx.s, u)!.inst);
      return true;
    },
  },
  // lock-own(1, filter={filter}): a cost, lock one of our rear-guards (face down until the end of our turn)
  "lock-own": {
    forms: ["lock-own(#, filter={filter})"], text: "Lock our rear-guards (a cost): face down, not a unit, unlocked at the end of our turn",
    canPay: (ctx) => matching(ctx, rcUnits(ctx)).length >= num(ctx.c.pos[0]),
    run: (ctx) => {
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.lockOwn"), matching(ctx, rcUnits(ctx)), 1, 1);
      for (const u of ctx.r.answer.uids) lockUnit(ctx.db, ctx.s, ctx.owner, circleOf(ctx.s, ctx.owner, u)!, ctx.out);
      return true;
    },
  },
  // rest-self: a cost, [Rest] this unit (it must be standing)
  "rest-self": {
    forms: ["rest-self"], text: "[Rest] this unit (a cost)",
    canPay: (ctx) => { const at = sourceAt(ctx); return at?.zone === "circle" && !at.inst.rested; },
    run: (ctx) => { const at = sourceAt(ctx); if (at?.zone === "circle") restUnit(ctx, at.inst); return true; },
  },
  rest: {
    forms: ["rest(self)"], text: "[Rest] this unit (an effect, e.g. called as [Rest])",
    run: (ctx) => { const at = sourceAt(ctx); if (at?.zone === "circle" && !at.inst.rested) restUnit(ctx, at.inst, true); return true; },
  },
  swap: {
    forms: ["swap(self, other-own-RC)"], text: "Switch this rear-guard with another of our rear-guards (may skip)",
    run: (ctx) => {
      const ps = me(ctx), sc = circleOf(ctx.s, ctx.owner, ctx.r.uid);
      if (!sc || sc === "vc") return true;
      const opts = rcUnits(ctx).filter((u) => u.uid !== ctx.r.uid);
      if (!opts.length) return true;
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.swap"), opts, 0, 1);
      const u = ctx.r.answer.uids[0];
      if (u) { const oc = circleOf(ctx.s, ctx.owner, u)!; const a = ps.circles[sc]!, b = ps.circles[oc]!; ps.circles[sc] = b; ps.circles[oc] = a; say(ctx, "log.swap"); }
      return true;
    },
  },
  hollow: {
    causes: (c, ab) => [{ move: { from: "RC", to: "drop", by: "hollow" }, who: c.pos[0] === "self" || (c.pos[0] === "called" && callsSelf(ab)) ? "self" : "chosen", filter: c.pos[0] === "called" ? callFilter(ab) : c.named.filter }],
    forms: ["hollow(self)", "hollow(called)", "hollow(other-own-RC, n≤#, filter={filter})"], text: "Hollow: the unit is retired at the end of the turn (the player may choose not to hollow itself; other-own-RC: may choose another rear-guard)",
    // Already hollowed (e.g. called as hollowed by another effect): nothing to do, so the Hollow AUTO isn't offered again
    canDo: (ctx) => {
      if (ctx.c.pos[0] === "called") return true;
      if (ctx.c.pos[0] === "other-own-RC") return hollowable(ctx).length > 0;
      const at = sourceAt(ctx);
      return at?.zone === "circle" && !at.inst.hollowed;
    },
    run: (ctx) => {
      if (ctx.c.pos[0] === "called") {
        for (const d of ctx.r.done.called ?? []) {
          const i = locate(ctx.s, d.uid);
          if (i?.zone === "circle" && !i.inst.hollowed) { i.inst.hollowed = true; say(ctx, "log.hollow", { card: ctx.db[i.inst.key].name }, d.uid); }
        }
        return true;
      }
      if (ctx.c.pos[0] === "other-own-RC") {
        const opts = hollowable(ctx);
        if (!opts.length) return true;
        if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.hollowOther"), opts, 0, Math.min(range(ctx, ctx.c.pos[1], "n≤1").max, opts.length));
        for (const u of ctx.r.answer.uids) {
          const i = locate(ctx.s, u);
          if (i?.zone === "circle" && !i.inst.hollowed) { i.inst.hollowed = true; say(ctx, "log.hollow", { card: ctx.db[i.inst.key].name }, u); }
        }
        return true;
      }
      const at = sourceAt(ctx);
      if (at?.zone !== "circle" || at.inst.hollowed) return true;
      if (!ctx.r.confirmed && !ctx.r.answer?.option) return ask(ctx, { kind: "yesno", prompt: msg("choice.hollow", { card: ctx.db[at.inst.key].name }) });
      if (ctx.r.confirmed || ctx.r.answer?.option === "yes") { at.inst.hollowed = true; say(ctx, "log.hollow", { card: ctx.db[at.inst.key].name }, ctx.r.uid); }
      return true;
    },
  },
  // revelation(self): Revelation (Genesis keyword): look at the top card of the deck, may put it into the soul; if so,
  // [Rest] one of our standing rear-guards (none standing: nothing rests)
  revelation: {
    causes: () => [{ move: { from: "deck", to: "soul" }, who: "chosen" }],
    forms: ["revelation(self)"],
    text: "Revelation: look at the top card of the deck, you may put it into the soul; if you do, [Rest] one of your standing rear-guards (a rear-guard's Revelation under revelation-change: look at two, up to one into the soul, the rest back on top in any order)",
    run: (ctx) => {
      const ps = me(ctx), r = ctx.r;
      const at = sourceAt(ctx);
      if (at?.zone === "circle" && at.circle !== "vc" && activeConts(ctx.db, ctx.s, ctx.owner, "revelation-change").length) {
        if (r.local.souled === undefined) {
          const top = ps.deck.slice(0, 2);
          if (!top.length) return true;
          if (!r.answer?.uids) return askCards(ctx, msg("choice.lookSoul", { n: 1 }), top, 0, 1);
          const picked = r.answer.uids;
          r.answer = undefined;
          r.local.souled = picked.length ? "yes" : "no";
          for (const u of picked) {
            const inst = moveCard(ctx.db, ctx.s, u, "soul", { by: "revelation" });
            say(ctx, "log.soulIn", { card: ctx.db[inst.key].name }, inst.uid);
            record(ctx, "souled", [inst]);
          }
          r.local.looked = top.filter((c) => !picked.includes(c.uid)).map((c) => c.uid).join(",");
        }
        return !r.local.looked || lookOrder(ctx);
      }
      if (r.local.souled === undefined) {
        const top = ps.deck[0];
        if (!top) return true;
        if (!r.answer?.option) return ask(ctx, { kind: "yesno", prompt: msg("choice.revelation", { card: ctx.db[top.key].name }), cards: [top.uid] });
        const yes = r.answer.option === "yes";
        r.answer = undefined;
        r.local.souled = yes ? "yes" : "no";
        if (!yes) { markPlaced([top]); return true; }
        const inst = moveCard(ctx.db, ctx.s, top.uid, "soul", { by: "revelation" });
        say(ctx, "log.soulIn", { card: ctx.db[inst.key].name }, inst.uid);
        record(ctx, "souled", [inst]);
      }
      if (r.local.souled !== "yes") return true;
      const standing = rcUnits(ctx).filter((u) => !u.rested);
      if (!standing.length) return true;
      if (!r.answer?.uids) return askCards(ctx, msg("choice.revelationRest"), standing, 1, 1);
      restUnit(ctx, locate(ctx.s, r.answer.uids[0])!.inst, true, true);
      return true;
    },
  },
  // revelation-change(own-RC): CONT, our rear-guards' Revelation works differently (read by revelation)
  "revelation-change": { forms: ["revelation-change(own-RC)"], text: "Our rear-guards' Revelation becomes: look at two cards from the top of the deck, up to one into the soul, the rest back on top in any order (CONT; read by revelation)", run: () => true, cont: () => {} },
  // no-hit(own-attacked, filter={filter}): "choose one of your units … that is being attacked"
  // no-hit(own-unit, filter={filter}): "choose one of your units with …": any of them may be chosen; it only matters if it is the attacked one
  "no-hit": {
    forms: ["no-hit(own-attacked, until=battle-end)", "no-hit(own-attacked, filter={filter}, until=battle-end)", "no-hit(own-VC-attacked, until=battle-end)", "no-hit(own-unit, filter={filter}, until=battle-end)", "no-hit(own-rear-guard, until=turn-end)"],
    text: "The chosen unit can't be hit this battle (only the attacked one makes a difference); until=turn-end: for the rest of the turn (remembered as chosen)",
    run: (ctx) => {
      const turn = ctx.c.named.until === "turn-end";
      const uids = pickUnits(ctx, { who: ctx.c.pos[0], filter: ctx.c.named.filter, prompt: () => msg(turn ? "choice.noHitTurn" : "choice.noHit") });
      if (uids === false) return false;
      if (turn) {
        const units = uids.map((u) => locate(ctx.s, u)!.inst);
        for (const u of units) { u.mods.push({ stat: "no-hit", value: 1, source: ctx.r.label, until: "turn-end" }); say(ctx, "log.noHitTurn", { card: ctx.db[u.key].name }, u.uid); }
        record(ctx, "chosen", units);
        return true;
      }
      const b = ctx.s.battle, attacked = b && ctx.s.players[ctx.owner].circles[b.target];
      if (b && attacked && uids.includes(attacked.uid)) { b.noHit = true; say(ctx, "log.noHitEffect"); }
      return true;
    },
  },
  "no-guard-from-hand": {
    forms: ["no-guard-from-hand(opp, grade≥#, until=battle-end)", "no-guard-from-hand(opp, filter=sentinel, until=turn-end)"],
    text: "The opponent can't call units of grade n or greater from hand to GC for the rest of this battle (filter=sentinel: sentinels, for the rest of the turn)",
    run: (ctx) => {
      if (ctx.c.named.filter === "sentinel") {
        ctx.s.players[other(ctx.owner)].noSentinelGuard = true;
        say(ctx, "log.noSentinelGuard");
        return true;
      }
      const b = ctx.s.battle;
      const n = Number(ctx.c.pos[1]?.match(/^grade≥(\d+)$/)?.[1] ?? 1);
      if (b) { b.guardGradeBan = Math.min(b.guardGradeBan ?? n, n); say(ctx, "log.guardGradeBan", { grade: n }); }
      return true;
    },
  },
};


// Units a delayed step will remove from the field (e.g. retire the called units at the end of the turn), so the bot values them low meanwhile
export function willLeave(ctx: Omit<Ctx, "c">, code: string): string[] {
  const c = parseCode(code);
  if (c.name !== "retire") return [];
  const who = c.named.target ?? c.pos[0];
  if (isChoice(who)) return [];
  const uids = pickUnits({ ...ctx, c }, { who });
  return uids === false ? [] : uids;
}
