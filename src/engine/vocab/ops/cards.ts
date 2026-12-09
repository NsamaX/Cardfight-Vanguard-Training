// Moving cards between hand, deck, drop zone, and soul
import { msg } from "../../../i18n/msg";
import { markPlaced, shuffleDeck as shuffleCards } from "../../luck";
import { ev, locate } from "../../state";
import { emit } from "../../abilities";
import { other } from "../../rules";
import { drawCard, moveCard } from "../../zones";
import type { CardInstance, PlayerState } from "../../types";
import { amount, range } from "../counters";
import { findSet } from "../filters";
import { ask, askCards, checkChosen, matching, record, say, sourceAt, thatCards } from "../ctx";
import { pickUnits } from "../selectors";
import type { Ctx, OpSpec } from "../types";
import { num } from "./resources";

const me = (ctx: Ctx): PlayerState => ctx.s.players[ctx.owner];
const cardName = (ctx: Ctx, i: CardInstance) => ctx.db[i.key].name;

function shuffleDeck(ctx: Ctx, log = true) {
  const ps = me(ctx);
  shuffleCards(ctx.s, ps);
  if (log) say(ctx, "log.shuffle");
  emit(ctx.db, ctx.s, { kind: "shuffle", player: ctx.owner });
}

// Our hand and rear-guards (soul-from)
const pool = (ctx: Ctx) => [...me(ctx).hand, ...(["front_left", "back_left", "back_center", "front_right", "back_right"] as const).map((c) => me(ctx).circles[c]).filter((i): i is CardInstance => !!i)];

function intoSoul(ctx: Ctx, uids: string[]) {
  const insts = uids.map((u) => {
    const inst = moveCard(ctx.db, ctx.s, u, "soul");
    ev(ctx.out, "to-soul", ctx.owner, msg("log.soulIn", { card: cardName(ctx, inst) }), inst.uid);
    return inst;
  });
  record(ctx, "souled", insts);
}

// look-top(n, order): the player picks the top n cards' order one at a time, from the top down
export function lookOrder(ctx: Ctx): boolean {
  const ps = me(ctx), r = ctx.r;
  const looked = (r.local.looked as string | undefined)?.split(",") ?? ps.deck.slice(0, num(ctx.c.pos[0])).map((c) => c.uid);
  r.local.looked = looked.join(",");
  const ordered = String(r.local.ordered ?? "").split(",").filter(Boolean);
  for (;;) {
    const left = looked.filter((u) => !ordered.includes(u));
    if (left.length > 1 && !r.answer?.uids) {
      return askCards(ctx, msg("choice.deckTopOrder", { i: ordered.length + 1, n: looked.length }), left.map((u) => ps.deck.find((d) => d.uid === u)!), 1, 1);
    }
    ordered.push(...(left.length > 1 ? r.answer!.uids! : left));
    r.answer = undefined;
    r.local.ordered = ordered.join(",");
    if (left.length <= 1) break;
  }
  const top = ordered.map((u) => ps.deck.find((d) => d.uid === u)!).filter(Boolean);
  ps.deck = [...top, ...ps.deck.filter((d) => !ordered.includes(d.uid))];
  markPlaced(top);
  say(ctx, "log.lookTopOrder", { n: top.length });
  return true;
}

// The bottom of the deck is its end (the top is index 0)
function toBottom(ctx: Ctx, uids: string[]) {
  for (const u of uids) { const inst = moveCard(ctx.db, ctx.s, u, "deck"); say(ctx, "log.toDeckBottom", { card: cardName(ctx, inst) }, u); }
}

// Can the player choose `min` cards from the pool that satisfy the filter's set rules (same-grade, different-grades)?
const setPossible = (ctx: Ctx, pool: CardInstance[], min: number) => !!findSet(pool.map((i) => ctx.db[i.key]), ctx.c.named.filter ?? "", min);

// How many: "n≤3" is positional, but "n=1" / "n=2..3" parse as a named argument (n)
const howMany = (ctx: Ctx) => ctx.c.pos[1] ?? (ctx.c.named.n !== undefined ? `n=${ctx.c.named.n}` : "all");

// Zones a code names as a source, e.g. "drop+soul"
const zonesOf = (ctx: Ctx, spec: string) => spec.split("+").flatMap((z) => (z === "drop" || z === "soul" || z === "hand" ? me(ctx)[z] : []));

export const CARD_OPS: Record<string, OpSpec> = {
  draw: {
    forms: ["draw(#)", "draw(≤#)", "draw(#, who=all)", "draw(retired)"], text: "Draw cards (≤n: the player chooses up to n; who=all: every player draws, we first; a counter: that many, e.g. retired = one per unit this ability retired)",
    run: (ctx) => {
      if (ctx.c.named.who === "all") {
        for (const p of [ctx.owner, other(ctx.owner)]) for (let i = 0; i < num(ctx.c.pos[0]); i++) if (!drawCard(ctx.db, ctx.s, p, ctx.out)) return true;
        return true;
      }
      let n = /^[a-z]/.test(ctx.c.pos[0]) ? amount(ctx, ctx.c.pos[0]) : num(ctx.c.pos[0]);
      if (ctx.c.pos[0].includes("≤")) {
        if (!ctx.r.answer?.option) return ask(ctx, { kind: "option", prompt: msg("choice.drawUpTo", { n }), options: Array.from({ length: n + 1 }, (_, i) => String(n - i)) });
        n = Number(ctx.r.answer.option);
      }
      for (let i = 0; i < n; i++) if (!drawCard(ctx.db, ctx.s, ctx.owner, ctx.out)) return true;
      return true;
    },
  },
  // mill(3) / mill(≤3): "up to" lets the player choose how many
  mill: {
    causes: () => [{ move: { from: "deck", to: "drop" }, who: "chosen" }],
    forms: ["mill(#)", "mill(≤#)"], text: "Put cards from the top of the deck into the drop zone (≤n: the player chooses up to n)",
    canPay: (ctx) => me(ctx).deck.length >= (ctx.c.pos[0].includes("≤") ? 0 : num(ctx.c.pos[0])),
    run: (ctx) => {
      const most = Math.min(num(ctx.c.pos[0]), me(ctx).deck.length);
      if (ctx.c.pos[0].includes("≤") && !ctx.r.answer?.option) {
        return ask(ctx, { kind: "option", prompt: msg("choice.millUpTo", { n: most }), options: Array.from({ length: most + 1 }, (_, i) => String(most - i)) });
      }
      const n = ctx.c.pos[0].includes("≤") ? Number(ctx.r.answer!.option) : num(ctx.c.pos[0]);
      const milled = me(ctx).deck.slice(0, n).map((i) => moveCard(ctx.db, ctx.s, i.uid, "drop"));
      record(ctx, "milled", milled);
      say(ctx, "log.mill", { n });
      return true;
    },
  },
  discard: {
    causes: (c, ab) => [{ move: { from: "hand", to: "drop", as: ab.kind === "G GUARDIAN" ? "g-guardian-cost" : undefined }, who: "chosen", filter: c.named.filter }],
    forms: ["discard(#)", "discard(#, filter=heal)", "discard(n, grade-sum≥3)"], text: "Discard cards from hand (filter= which ones)",
    canPay: (ctx) => matching(ctx, me(ctx).hand).length > 0,
    run: (ctx) => {
      const ps = me(ctx), opts = matching(ctx, ps.hand);
      const n = Math.min(num(ctx.c.pos[0]), opts.length);
      if (!n) return true;
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.discard", { n }), opts, n, n);
      for (const u of ctx.r.answer.uids) { const inst = moveCard(ctx.db, ctx.s, u, "drop"); say(ctx, "log.discard", { card: cardName(ctx, inst) }, u); }
      return true;
    },
  },
  reveal: {
    forms: ["reveal(#, filter={filter})"], text: "Reveal cards from hand (they stay in hand)",
    canPay: (ctx) => matching(ctx, me(ctx).hand).length > 0,
    run: (ctx) => {
      const opts = matching(ctx, me(ctx).hand), n = Math.min(num(ctx.c.pos[0]), opts.length);
      if (!n) return true;
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.reveal", { n }), opts, n, n);
      for (const u of ctx.r.answer.uids) say(ctx, "log.reveal", { card: cardName(ctx, me(ctx).hand.find((h) => h.uid === u)!) }, u);
      return true;
    },
  },
  search: {
    causes: (c) => [{ move: { from: "deck", to: c.pos[0].split("→")[1] === "hand" ? "hand" : c.pos[0].endsWith("soul") ? "soul" : "drop" }, who: "chosen", filter: c.named.filter }],
    forms: ["search(deck→hand, n≤#, filter={filter})", "search(deck→drop, n≤#, filter={filter})", "search(deck→soul, n≤#, filter={filter})", "search(deck→hand, n≤#, filter={filter}, look=top-#)", "search(deck→drop, n≤#, filter={filter}, look=top-#)", "search(deck→drop, n≤#, look=top-#)", "search(deck→hand, n≤#, filter={filter}, shuffle=later)"],
    text: "Search the deck (or its top n, look=top-n) for cards, put them into hand, the drop zone or the soul, then shuffle (shuffle=later: a later shuffle(deck) step does it, when the card does something in between)",
    run: (ctx) => {
      const ps = me(ctx), dst = ctx.c.pos[0].split("→")[1] as "hand" | "drop" | "soul";
      const max = num(ctx.c.pos.find((x) => x.startsWith("n")) ?? "n≤1");
      const pool = matching(ctx, ctx.c.named.look ? ps.deck.slice(0, num(ctx.c.named.look)) : ps.deck);
      const prompt = { hand: "choice.searchHand", drop: "choice.searchDrop", soul: "choice.searchSoul" } as const;
      if (pool.length && !ctx.r.answer?.uids) return askCards(ctx, msg(prompt[dst], { n: max }), pool, 0, max);
      if (ctx.r.answer?.uids) checkChosen(ctx, ctx.r.answer.uids);
      const found = (ctx.r.answer?.uids ?? []).map((u) => moveCard(ctx.db, ctx.s, u, dst));
      for (const inst of found) {
        say(ctx, dst === "hand" ? "log.searchHand" : dst === "soul" ? "log.soulIn" : "log.searchDrop", { card: cardName(ctx, inst) }, inst.uid);
      }
      if (dst === "drop") record(ctx, "milled", found);
      if (dst === "soul") record(ctx, "souled", found);
      if (ctx.c.named.shuffle !== "later") shuffleDeck(ctx);
      return true;
    },
  },
  // look(n, hand=1, soul=1 | soul=n≤1, rest=drop): look at the top n, pick some for hand, then for soul; the rest go to the drop zone (unset = stay on top)
  // reveal: both players see the cards (the card says "reveal"), not only their owner
  look: {
    causes: (c) => (["hand", "soul"] as const).filter((d) => c.named[d]).map((to) => ({ move: { from: "deck", to }, who: "chosen" as const })),
    forms: ["look(#, hand=1, soul=1, rest=drop)", "look(#, soul=n≤1, rest=drop)", "look(#, hand=1, soul=1)", "look(#, reveal, soul=n≤1, rest=drop)", "look(#, soul=1, rest=drop)", "look(#, hand=1, rest=soul)"],
    text: "Look at (or reveal) the top cards of the deck: some to hand, some to the soul, the rest to the drop zone",
    run: (ctx) => {
      const ps = me(ctx), r = ctx.r;
      if (r.local.looked === undefined) {
        const top = ps.deck.slice(0, num(ctx.c.pos[0]));
        if (!top.length) return true;
        r.local.looked = top.map((i) => i.uid).join(",");
        if (ctx.c.pos.includes("reveal")) for (const inst of top) say(ctx, "log.revealTop", { card: cardName(ctx, inst) }, inst.uid);
        else say(ctx, "log.lookTop", { n: top.length });
      }
      const left = () => String(r.local.looked).split(",").map((u) => ps.deck.find((d) => d.uid === u)).filter((i): i is CardInstance => !!i);
      const steps = (["hand", "soul"] as const).filter((d) => ctx.c.named[d] !== undefined);
      for (let i = Number(r.local.lookStep ?? 0); i < steps.length; i = Number(r.local.lookStep)) {
        const dest = steps[i], want = ctx.c.named[dest], opts = left();
        const max = Math.min(num(want), opts.length);
        if (max && !r.answer?.uids) return askCards(ctx, msg(dest === "hand" ? "choice.lookHand" : "choice.lookSoul", { n: max }), opts, want.startsWith("n≤") ? 0 : max, max);
        const picked = r.answer?.uids ?? [];
        r.answer = undefined;
        r.local.lookStep = i + 1;
        if (dest === "hand") for (const u of picked) { const inst = moveCard(ctx.db, ctx.s, u, "hand"); say(ctx, "log.searchHand", { card: cardName(ctx, inst) }, u); }
        else intoSoul(ctx, picked);
      }
      if (ctx.c.named.rest === "drop") for (const inst of left()) { moveCard(ctx.db, ctx.s, inst.uid, "drop"); say(ctx, "log.searchDrop", { card: cardName(ctx, inst) }, inst.uid); }
      if (ctx.c.named.rest === "soul") intoSoul(ctx, left().map((i) => i.uid));
      markPlaced(left());
      return true;
    },
  },
  // to-soul(drop, n≤3 | n=1 | all, filter={filter}) / to-soul(self)
  "to-soul": {
    causes: (c) => [c.pos[0] === "self" ? { move: { from: "RC", to: "soul" }, who: "self" } : { move: { from: "drop", to: "soul" }, who: "chosen", filter: c.named.filter }],
    forms: ["to-soul(drop, n≤#, filter={filter})", "to-soul(drop, n=#, filter={filter})", "to-soul(drop, all, filter={filter})", "to-soul(self)", "to-soul(hand, n=#)"],
    text: "Put cards from the drop zone or the hand (or this unit) into the soul (filter different-grades = all chosen differ in grade)",
    canDo: (ctx) => ctx.c.pos[0] === "self" || matching(ctx, zonesOf(ctx, ctx.c.pos[0])).length > 0,
    run: (ctx) => {
      if (ctx.c.pos[0] === "self") {
        const at = sourceAt(ctx);
        if (at?.zone === "circle" || at?.zone === "drop") intoSoul(ctx, [ctx.r.uid]);
        return true;
      }
      const pool = matching(ctx, zonesOf(ctx, ctx.c.pos[0]));
      const amount = howMany(ctx);
      let uids: string[];
      if (amount === "all") uids = pool.map((i) => i.uid);
      else {
        if (!pool.length) return true;
        const { min, max } = range(ctx, amount, "n≤1");
        const top = Math.min(max, pool.length);
        if (!setPossible(ctx, pool, Math.min(min, top))) return true;
        if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.toSoul", { n: top, min: Math.min(min, top) }), pool, Math.min(min, top), top);
        uids = ctx.r.answer.uids;
        checkChosen(ctx, uids);
      }
      intoSoul(ctx, uids);
      return true;
    },
  },
  "soul-in": {
    causes: () => [{ move: { from: "RC", to: "soul" }, who: "self" }],
    forms: ["soul-in(self)"], text: "Put this unit into the soul (usually a cost)",
    canPay: (ctx) => sourceAt(ctx)?.zone === "circle",
    run: (ctx) => {
      const at = sourceAt(ctx);
      if (at?.zone !== "circle") return true;
      say(ctx, "log.soulIn", { card: cardName(ctx, at.inst) }, ctx.r.uid);
      moveCard(ctx.db, ctx.s, ctx.r.uid, "soul");
      return true;
    },
  },
  // to-deck(drop, all) / to-deck(drop+soul, n=2..3, filter={filter}): return cards to the deck (shuffle with a separate shuffle(deck))
  "to-deck": {
    causes: (c) => [{ move: { from: "drop", to: "deck" }, who: "chosen", filter: c.named.filter }],
    forms: ["to-deck(drop, all)", "to-deck(drop+soul, n=#..#, filter={filter})"], text: "Return cards to the deck (filter same-grade = all chosen share a grade)",
    run: (ctx) => {
      const pool = matching(ctx, zonesOf(ctx, ctx.c.pos[0]));
      const amount = howMany(ctx);
      let uids: string[];
      if (amount === "all") uids = pool.map((i) => i.uid);
      else {
        const { min, max } = range(ctx, amount, "n≤1");
        if (pool.length < Math.max(min, 1) || !setPossible(ctx, pool, min)) return true;
        // Offer only cards that are part of some valid set (same-grade: a grade with min cards); findSet tries the first card first
        const flt = ctx.c.named.filter ?? "";
        const offer = pool.filter((c) => findSet([c, ...pool.filter((o) => o !== c)].map((i) => ctx.db[i.key]), flt, min)?.[0] === 0);
        if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.toDeck", { n: Math.min(max, offer.length), min }), offer, min, Math.min(max, offer.length));
        uids = ctx.r.answer.uids;
        checkChosen(ctx, uids);
      }
      const moved = uids.map((u) => moveCard(ctx.db, ctx.s, u, "deck"));
      for (const inst of moved) say(ctx, "log.toDeck", { card: cardName(ctx, inst) }, inst.uid);   // the shuffle is its own step (shuffle(deck))
      record(ctx, "returned", moved);
      return true;
    },
  },
  "to-deck-top": {
    causes: () => [{ move: { from: "RC", to: "deck" }, who: "self" }],
    forms: ["to-deck-top(self)"], text: "Put this unit on the top of the deck",
    run: (ctx) => {
      const at = sourceAt(ctx);
      if (at?.zone === "circle") { moveCard(ctx.db, ctx.s, ctx.r.uid, "deck", { top: true }); say(ctx, "log.toDeckTop", { card: cardName(ctx, at.inst) }, ctx.r.uid); }
      return true;
    },
  },
  "return-to-deck": {
    forms: ["return-to-deck(self)"], text: "Shuffle this card from the drop zone into the deck",
    run: (ctx) => {
      // Only while it is still in the drop zone: a card called back to a circle meanwhile is a new card the ability no longer follows
      const at = sourceAt(ctx);
      if (at?.zone === "drop") { moveCard(ctx.db, ctx.s, ctx.r.uid, "deck"); shuffleDeck(ctx, false); say(ctx, "log.returnToDeck", { card: cardName(ctx, at.inst) }, ctx.r.uid); }
      return true;
    },
  },
  "to-hand": {
    causes: (c) => [c.pos[0] === "self" ? { move: { from: "drop", to: "hand" }, who: "self" } : c.pos[0] === "boosted" ? { move: { from: "RC", to: "hand" }, who: "chosen" } : { move: { from: "drop", to: "hand" }, who: "chosen", filter: c.named.filter }],
    forms: ["to-hand(drop, n≤#, filter={filter})", "to-hand(drop, n=#, filter={filter})", "to-hand(self)", "to-hand(boosted)"], text: "Return cards from the drop zone (or this card, or the unit this card boosted) to hand (n= choose exactly that many when there are)",
    run: (ctx) => {
      if (ctx.c.pos[0] === "boosted") {
        const uids = pickUnits(ctx, { who: "boosted" });
        if (uids === false) return false;
        for (const u of uids) { const inst = moveCard(ctx.db, ctx.s, u, "hand"); say(ctx, "log.toHand", { card: cardName(ctx, inst) }, u); }
        return true;
      }
      if (ctx.c.pos[0] === "self") {
        const at = sourceAt(ctx);
        if (at && at.zone !== "hand") { const inst = moveCard(ctx.db, ctx.s, ctx.r.uid, "hand"); say(ctx, "log.toHand", { card: cardName(ctx, inst) }, inst.uid); }
        return true;
      }
      const ps = me(ctx), opts = matching(ctx, ps.drop);
      if (!opts.length) return true;
      const { min, max } = range(ctx, howMany(ctx) === "all" ? undefined : howMany(ctx), "n≤1");
      const top = Math.min(max, opts.length);
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.toHand", { n: max }), opts, Math.min(min, top), top);
      for (const u of ctx.r.answer.uids) { const inst = moveCard(ctx.db, ctx.s, u, "hand"); say(ctx, "log.toHand", { card: cardName(ctx, inst) }, u); }
      return true;
    },
  },
  shuffle: { forms: ["shuffle(deck)"], text: "Shuffle the deck", run: (ctx) => { shuffleDeck(ctx); return true; } },
  // to-deck-bottom(self): this card (e.g. just put into the drop zone) goes to the bottom of the deck (usually a cost)
  "to-deck-bottom": {
    causes: () => [{ move: { from: "drop", to: "deck" }, who: "self" }],
    forms: ["to-deck-bottom(self)", "to-deck-bottom(that-card)"], text: "Put this card (or that card: the one the timing was about, if it is still in the drop zone) on the bottom of the deck (self: usually a cost, from the drop zone)",
    canPay: (ctx) => { const z = sourceAt(ctx)?.zone; return !!z && z !== "deck"; },
    run: (ctx) => {
      if (ctx.c.pos[0] === "that-card") {
        // Several cards at once (a 1/turn ability offered once for them): the player picks which one, unless they are all the same card
        const cards = thatCards(ctx).map((u) => locate(ctx.s, u)).filter((l) => l?.zone === "drop").map((l) => l!.inst);
        if (new Set(cards.map((c) => c.key)).size > 1 && !ctx.r.answer?.uids) return askCards(ctx, msg("choice.thatCardToBottom"), cards, 1, 1);
        toBottom(ctx, ctx.r.answer?.uids ?? cards.slice(0, 1).map((c) => c.uid));
        return true;
      }
      if (sourceAt(ctx)) toBottom(ctx, [ctx.r.uid]);
      return true;
    },
  },
  // drop-to-deck-bottom(1, filter={filter}): a cost, chosen drop zone cards go to the bottom of the deck
  "drop-to-deck-bottom": {
    causes: (c) => [{ move: { from: "drop", to: "deck" }, who: "chosen", filter: c.named.filter }],
    forms: ["drop-to-deck-bottom(#, filter={filter})"], text: "Put chosen drop zone cards on the bottom of the deck (a cost)",
    canPay: (ctx) => matching(ctx, me(ctx).drop).length >= num(ctx.c.pos[0]),
    run: (ctx) => {
      const n = num(ctx.c.pos[0]);
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.toDeckBottom", { n }), matching(ctx, me(ctx).drop), n, n);
      toBottom(ctx, ctx.r.answer.uids);
      return true;
    },
  },
  // soul-to-drop(n≤5): an effect (not Soul Blast), chosen soul cards go to the drop zone; remembered as "dropped"
  "soul-to-drop": {
    causes: () => [{ move: { from: "soul", to: "drop" }, who: "chosen" }],
    forms: ["soul-to-drop(n≤#)", "soul-to-drop(any)"], text: "Put up to n (any: any number of) chosen soul cards into the drop zone (an effect; counter dropped)",
    canDo: (ctx) => me(ctx).soul.length > 0,
    run: (ctx) => {
      const { max } = ctx.c.pos[0] === "any" ? { max: me(ctx).soul.length } : range(ctx, ctx.c.pos[0], "n≤1");
      const top = Math.min(max, me(ctx).soul.length);
      if (!top) return true;
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.soulToDrop", { n: top }), me(ctx).soul, 0, top);
      const dropped = ctx.r.answer.uids.map((u) => moveCard(ctx.db, ctx.s, u, "drop"));
      for (const inst of dropped) say(ctx, "log.soulToDrop", { card: cardName(ctx, inst) }, inst.uid);
      record(ctx, "dropped", dropped);
      return true;
    },
  },
  // soul-from(hand+RC, n=2): a cost, chosen cards from our hand and rear-guards (any mix) go into the soul (Aanavarta)
  "soul-from": {
    causes: () => [{ move: { from: "hand", to: "soul" }, who: "chosen" }, { move: { from: "RC", to: "soul" }, who: "chosen" }],
    forms: ["soul-from(hand+RC, n=#)"], text: "Put a total of n chosen cards from our hand and rear-guards into the soul (a cost)",
    canPay: (ctx) => pool(ctx).length >= num(ctx.c.named.n),
    run: (ctx) => {
      const n = num(ctx.c.named.n);
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.soulFrom", { n }), pool(ctx), n, n);
      intoSoul(ctx, ctx.r.answer.uids);
      return true;
    },
  },
  // deck-bottom-to-hand(1): the bottom card of the deck goes to the hand, unseen by the opponent
  "deck-bottom-to-hand": {
    causes: () => [{ move: { from: "deck", to: "hand" }, who: "self" }],
    forms: ["deck-bottom-to-hand(1)"], text: "Put the bottom card of the deck into the hand",
    run: (ctx) => {
      const bottom = me(ctx).deck.at(-1);
      if (!bottom) return true;
      moveCard(ctx.db, ctx.s, bottom.uid, "hand");
      say(ctx, "log.bottomToHand", {});
      return true;
    },
  },
  // look-top(1, top-or-bottom): look at the top card, keep it on top or put it on the bottom
  "look-top": {
    forms: ["look-top(1, top-or-bottom)", "look-top(1, top-or-soul)", "look-top(#, order)", "look-top(#, keep-top)"], text: "Look at the top card of the deck and put it on the top or the bottom (top-or-soul: on the top or into the soul); order: look at the top n and put them back in the order the player picks (first picked = top); keep-top: the player keeps up to n of them on top in the order picked and the rest go to the bottom in the order picked",
    run: (ctx) => {
      if (ctx.c.pos[1] === "order") return lookOrder(ctx);
      if (ctx.c.pos[1] === "keep-top") {
        const r = ctx.r, ps = me(ctx);
        if (r.local.looked === undefined) {
          const top = ps.deck.slice(0, num(ctx.c.pos[0]));
          if (!top.length) return true;
          if (!r.answer?.uids) return askCards(ctx, msg("choice.keepTop", { n: top.length }), top, 0, top.length);
          const kept = r.answer.uids;
          r.answer = undefined;
          r.local.rest = top.map((i) => i.uid).filter((u) => !kept.includes(u)).join(",");
          r.local.looked = kept.join(",");
        }
        // The rest go to the bottom in the order the player picks (first picked = nearest the top)
        if (r.local.rest !== undefined) {
          const rest = String(r.local.rest).split(",").filter(Boolean);
          const placed = String(r.local.bottomed ?? "").split(",").filter(Boolean);
          for (;;) {
            const left = rest.filter((u) => !placed.includes(u));
            if (left.length > 1 && !r.answer?.uids) {
              return askCards(ctx, msg("choice.deckBottomOrder", { i: placed.length + 1, n: rest.length }), left.map((u) => ps.deck.find((d) => d.uid === u)!), 1, 1);
            }
            placed.push(...(left.length > 1 ? r.answer!.uids! : left));
            r.answer = undefined;
            r.local.bottomed = placed.join(",");
            if (left.length <= 1) break;
          }
          toBottom(ctx, placed);
          r.local.rest = undefined;
        }
        if (!r.local.looked) return true;
        return lookOrder(ctx);
      }
      const ps = me(ctx), top = ps.deck[0];
      if (!top) return true;
      const toSoul = ctx.c.pos[1] === "top-or-soul";
      if (!ctx.r.answer?.option) return ask(ctx, { kind: "option", prompt: msg(toSoul ? "choice.lookTopOrSoul" : "choice.lookTopOrBottom", { card: cardName(ctx, top) }), options: ["top", toSoul ? "soul" : "bottom"], cards: [top.uid] });
      if (ctx.r.answer.option === "soul") intoSoul(ctx, [top.uid]);
      else if (ctx.r.answer.option === "bottom") { ps.deck.push(ps.deck.shift()!); markPlaced([top]); say(ctx, "log.toBottom"); record(ctx, "bottomed", [top]); }
      else { markPlaced([top]); say(ctx, "log.keepTop"); }
      return true;
    },
  },
  // reveal-until(grade-1, hand=n≤1 & {filter}, rest=drop): reveal from the top until a card matching the first filter;
  // up to n of the revealed cards matching the hand= filter go to hand, the rest to the drop zone
  "reveal-until": {
    causes: () => [{ move: { from: "deck", to: "hand" }, who: "chosen" }, { move: { from: "deck", to: "drop" }, who: "chosen" }],
    forms: ["reveal-until({filter}, hand=n≤# & {filter}, rest=drop)"],
    text: "Reveal cards from the top of the deck until one matches; choose some for hand (hand= how many and which), the rest go to the drop zone",
    run: (ctx) => {
      const ps = me(ctx), r = ctx.r;
      if (r.local.revealed === undefined) {
        const shown: CardInstance[] = [];
        for (const inst of ps.deck) {
          shown.push(inst);
          say(ctx, "log.revealTop", { card: cardName(ctx, inst) }, inst.uid);
          if (matching(ctx, [inst], ctx.c.pos[0]).length) break;
        }
        r.local.revealed = shown.map((i) => i.uid).join(",");
      }
      const revealed = String(r.local.revealed).split(",").filter(Boolean).map((u) => ps.deck.find((d) => d.uid === u)).filter((i): i is CardInstance => !!i);
      const [n, ...flt] = (ctx.c.named.hand ?? "n≤1").split(" & ");
      const opts = matching(ctx, revealed, flt.join(" & "));
      const { min, max } = range(ctx, n, "n≤1");
      if (opts.length && !r.answer?.uids) return askCards(ctx, msg("choice.revealUntilHand", { n: max }), opts, Math.min(min, opts.length), Math.min(max, opts.length));
      const picked = r.answer?.uids ?? [];
      for (const u of picked) { const inst = moveCard(ctx.db, ctx.s, u, "hand"); say(ctx, "log.searchHand", { card: cardName(ctx, inst) }, u); }
      if (ctx.c.named.rest === "drop") for (const inst of revealed.filter((i) => !picked.includes(i.uid))) { moveCard(ctx.db, ctx.s, inst.uid, "drop"); say(ctx, "log.searchDrop", { card: cardName(ctx, inst) }, inst.uid); }
      markPlaced(revealed.filter((i) => ps.deck.includes(i)));
      return true;
    },
  },
};
