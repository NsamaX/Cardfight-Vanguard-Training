// Counter Blast / Charge, Soul Blast / Charge, the G zone, and binding: the resources abilities pay with or refill
import { msg } from "../../../i18n/msg";
import { intoUnitSoul, moveCard } from "../../zones";
import { shuffle } from "../../rng";
import { other } from "../../rules";
import type { CardInstance, PlayerState } from "../../types";
import { amount } from "../counters";
import { ask, askCards, matching, record, say, sourceAt } from "../ctx";
import type { Ctx, OpSpec } from "../types";

export const num = (t?: string) => parseInt((t ?? "1").replace(/[^\d]/g, ""), 10) || 0;
const me = (ctx: Ctx): PlayerState => ctx.s.players[ctx.owner];
// This ability's card as a rear-guard (RC soul codes only work there)
const rearGuards = (ctx: Ctx) => (["front_left", "front_right", "back_left", "back_center", "back_right"] as const).map((c) => me(ctx).circles[c]).filter((i): i is NonNullable<typeof i> => !!i);
const rearGuard = (ctx: Ctx) => { const at = sourceAt(ctx); return at?.zone === "circle" && at.circle !== "vc" ? at.inst : undefined; };

function flipDamage(ps: PlayerState, n: number, toFaceUp: boolean) {
  let done = 0;
  for (const d of ps.damage) if (done < n && d.faceUp !== toFaceUp) { d.faceUp = toFaceUp; done++; }
}

export const RESOURCE_OPS: Record<string, OpSpec> = {
  // CB(1, filter=name("…")): only matching damage cards pay it. The player picks which when more could pay and they
  // aren't all the same card (an unfiltered Counter Blast may spend a card another ability's filtered one needs)
  CB: {
    forms: ["CB(#)", 'CB(#, filter=name("$"))'], text: "Counter Blast: turn face-up damage face down (filter= which ones)",
    canPay: (ctx) => matching(ctx, me(ctx).damage.filter((d) => d.faceUp)).length >= num(ctx.c.pos[0]),
    run: (ctx) => {
      const n = num(ctx.c.pos[0]);
      const opts = matching(ctx, me(ctx).damage.filter((d) => d.faceUp));
      const ask = opts.length > n && new Set(opts.map((d) => d.key)).size > 1;
      if (ask && !ctx.r.answer?.uids) return askCards(ctx, msg("choice.cb", { n }), opts, n, n);
      const picked = ask ? opts.filter((d) => ctx.r.answer!.uids!.includes(d.uid)) : opts.slice(0, n);
      for (const d of picked) d.faceUp = false;
      say(ctx, "log.cb", { n: picked.length });
      return true;
    },
  },
  CC: {
    forms: ["CC(#)", "CC(#, per=hearts)"], text: "Counter Charge: turn face-down damage face up (the player picks which when there are more; per= a counter multiplies it)",
    run: (ctx) => {
      const per = ctx.c.named.per ? amount(ctx, ctx.c.named.per) : 1;
      const down = me(ctx).damage.filter((d) => !d.faceUp), n = Math.min(amount(ctx, ctx.c.pos[0]) * per, down.length);
      if (!n) return true;
      if (down.length > n && !ctx.r.answer?.uids) return askCards(ctx, msg("choice.cc", { n }), down, n, n);
      const picked = down.length > n ? down.filter((d) => ctx.r.answer!.uids!.includes(d.uid)) : down;
      for (const d of picked) d.faceUp = true;
      say(ctx, "log.cc", { n: picked.length });
      return true;
    },
  },
  "damage-facedown": {
    forms: ["damage-facedown(#)"], text: "Turn face-up damage face down (not as a cost)",
    run: (ctx) => { flipDamage(me(ctx), num(ctx.c.pos[0]), false); say(ctx, "log.damageFacedown"); return true; },
  },
  SB: {
    causes: (c) => [{ move: { from: "soul", to: "drop" }, who: "chosen", filter: c.named.filter }],
    forms: ["SB(#)", 'SB(#, filter=name("$"))'], text: "Soul Blast: put cards from the soul into the drop zone (filter= which ones; the player picks when more could pay and they aren't all the same card)",
    canPay: (ctx) => matching(ctx, me(ctx).soul).length >= num(ctx.c.pos[0]),
    run: (ctx) => {
      const ps = me(ctx), n = num(ctx.c.pos[0]);
      const opts = matching(ctx, ps.soul);
      const ask = opts.length > n && new Set(opts.map((i) => i.key)).size > 1;
      if (ask && !ctx.r.answer?.uids) return askCards(ctx, msg("choice.soulBlast", { n }), opts, n, n);
      const picked = ask ? ctx.r.answer!.uids!.map((u) => ps.soul.find((i) => i.uid === u)!) : opts.slice(0, n);
      say(ctx, "log.sb", { n: picked.length });
      for (const inst of picked) moveCard(ctx.db, ctx.s, inst.uid, "drop");
      return true;
    },
  },
  SC: {
    causes: () => [{ move: { from: "deck", to: "soul" }, who: "chosen" }],
    forms: ["SC(#)", "SC(≤#)", "SC(#, per=hearts)"], text: "Soul Charge: put cards from the top of the deck into the soul (≤n: the player chooses up to n; per= a counter multiplies it)",
    run: (ctx) => {
      let n = num(ctx.c.pos[0]) * (ctx.c.named.per ? amount(ctx, ctx.c.named.per) : 1);
      if (ctx.c.pos[0].includes("≤")) {
        if (!ctx.r.answer?.option) return ask(ctx, { kind: "option", prompt: msg("choice.scUpTo", { n }), options: Array.from({ length: n + 1 }, (_, i) => String(n - i)) });
        n = Number(ctx.r.answer.option);
        if (!n) return true;
      }
      const charged = me(ctx).deck.slice(0, n).map((i) => moveCard(ctx.db, ctx.s, i.uid, "soul"));
      record(ctx, "charged", charged);
      say(ctx, "log.sc", { n });
      return true;
    },
  },
  // A rear-guard's own soul (cards under it)
  "RC-SB": {
    forms: ["RC-SB(#)"], text: "RC Soul Blast: put cards from the soul of this rear-guard into the drop zone",
    canPay: (ctx) => (rearGuard(ctx)?.soul?.length ?? 0) >= num(ctx.c.pos[0]),
    run: (ctx) => {
      const unit = rearGuard(ctx), n = num(ctx.c.pos[0]);
      const opts = unit?.soul ?? [];
      if (opts.length > n && !ctx.r.answer?.uids) return askCards(ctx, msg("choice.rcSoulBlast", { n }), opts, n, n);
      const picked = opts.length > n ? ctx.r.answer!.uids! : opts.slice(0, n).map((i) => i.uid);
      say(ctx, "log.rcSb", { n: picked.length });
      for (const u of picked) moveCard(ctx.db, ctx.s, u, "drop");
      return true;
    },
  },
  "RC-SC": {
    forms: ["RC-SC(#)"], text: "RC Soul Charge: put cards from the top of the deck into the soul of this rear-guard",
    run: (ctx) => {
      const unit = rearGuard(ctx);
      if (!unit) return true;
      const charged = me(ctx).deck.slice(0, num(ctx.c.pos[0])).map((i) => intoUnitSoul(ctx.db, ctx.s, i.uid, unit.uid));
      record(ctx, "charged", charged);
      say(ctx, "log.rcSc", { n: charged.length }, unit.uid);
      return true;
    },
  },
  "flip-G-up": {
    forms: ["flip-G-up(#, filter=same-name)", "flip-G-up(#, filter=G-GUARDIAN)"], text: "Turn a face-down card in our G zone face up",
    canPay: (ctx) => matching(ctx, me(ctx).gZone.filter((g) => !g.faceUp)).length > 0,
    run: (ctx) => {
      const ps = me(ctx);
      const opts = matching(ctx, ps.gZone.filter((g) => !g.faceUp));
      if (!opts.length) return true;
      // Copies of one card are all the same choice: no question
      const same = opts.every((o) => o.key === opts[0].key);
      if (!same && !ctx.r.answer?.uids) return askCards(ctx, msg("choice.flipG"), opts, 1, 1);
      const uid = same ? opts[0].uid : ctx.r.answer!.uids![0];
      // Moved to the end so the face-up cards stay in the order they were used (shown that way next to the G zone)
      const g = ps.gZone.splice(ps.gZone.findIndex((x) => x.uid === uid), 1)[0];
      g.faceUp = true;
      ps.gZone.push(g);
      say(ctx, "log.flipG", { card: ctx.db[g.key].name }, g.uid);
      return true;
    },
  },
  // flip-G-up-effect(≤1, filter=…): an effect, not a cost: turn up to n matching face-down G zone cards face up
  "flip-G-up-effect": {
    forms: ["flip-G-up-effect(≤#, filter={filter})"], text: "Turn up to n matching face-down cards in our G zone face up (an effect)",
    canDo: (ctx) => matching(ctx, me(ctx).gZone.filter((g) => !g.faceUp)).length > 0,
    run: (ctx) => {
      const ps = me(ctx), opts = matching(ctx, ps.gZone.filter((g) => !g.faceUp));
      const n = Math.min(num(ctx.c.pos[0]), opts.length);
      if (!n) return true;
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.flipGUpTo", { n }), opts, 0, n);
      for (const u of ctx.r.answer.uids) {
        const g = ps.gZone.splice(ps.gZone.findIndex((x) => x.uid === u), 1)[0];
        g.faceUp = true;
        ps.gZone.push(g);
        say(ctx, "log.flipG", { card: ctx.db[g.key].name }, g.uid);
      }
      return true;
    },
  },
  // bind-G(n≤1, filter=…): choose up to n matching cards from our G zone and bind them face up (Neon Gyze's trigger effect)
  "bind-G": {
    forms: ["bind-G(n≤#, filter={filter})"], text: "Bind up to n matching cards from our G zone face up",
    run: (ctx) => {
      const opts = matching(ctx, me(ctx).gZone), n = Math.min(num(ctx.c.pos[0]), opts.length);
      if (!n) return true;
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.bindFromG"), opts, 0, n);
      for (const u of ctx.r.answer.uids) { const inst = moveCard(ctx.db, ctx.s, u, "bind"); say(ctx, "log.bind", { card: ctx.db[inst.key].name }, u); }
      return true;
    },
  },
  // bind-own(2, filter=…): a cost, choose that many of our rear-guards and bind them face up
  "bind-own": {
    causes: (c) => [{ move: { from: "RC", to: "bind" }, who: "chosen", filter: c.named.filter }],
    forms: ["bind-own(#, filter={filter})"], text: "Bind chosen rear-guards of ours face up (a cost)",
    canPay: (ctx) => matching(ctx, rearGuards(ctx)).length >= num(ctx.c.pos[0]),
    run: (ctx) => {
      const n = num(ctx.c.pos[0]);
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.bindOwn", { n }), matching(ctx, rearGuards(ctx)), n, n);
      for (const u of ctx.r.answer.uids) { const inst = moveCard(ctx.db, ctx.s, u, "bind"); say(ctx, "log.bind", { card: ctx.db[inst.key].name }, u); }
      return true;
    },
  },
  // G-to-drop(self): this card goes from the G zone to the drop zone (Twitterun)
  "G-to-drop": {
    causes: () => [{ move: { from: "G", to: "drop" }, who: "self" }],
    forms: ["G-to-drop(self)"], text: "Put this card from the G zone into the drop zone",
    run: (ctx) => { const at = sourceAt(ctx); if (at?.zone === "gZone") { moveCard(ctx.db, ctx.s, ctx.r.uid, "drop"); say(ctx, "log.searchDrop", { card: ctx.db[at.inst.key].name }, ctx.r.uid); } return true; },
  },
  // to-G(self): this card (e.g. in the soul, rode upon) goes into the G zone face up (Neon Gyze)
  "to-G": {
    causes: () => [{ move: { from: "soul", to: "G" }, who: "self" }],
    forms: ["to-G(self)"], text: "Put this card into our G zone face up",
    run: (ctx) => { const at = sourceAt(ctx); if (at && at.zone !== "gZone") { moveCard(ctx.db, ctx.s, ctx.r.uid, "G"); say(ctx, "log.toGFaceUp", { card: ctx.db[at.inst.key].name }, ctx.r.uid); } return true; },
  },
  // remove-self: a cost, this unit is removed from the game (Honoly)
  "remove-self": {
    causes: () => [{ move: { from: "RC", to: "removed" }, who: "self" }],
    forms: ["remove-self"], text: "Remove this unit from the game (a cost)",
    canPay: (ctx) => !!rearGuard(ctx),
    run: (ctx) => { const u = rearGuard(ctx); if (u) { moveCard(ctx.db, ctx.s, u.uid, "removed"); say(ctx, "log.removed", { card: ctx.db[u.key].name }, u.uid); } return true; },
  },
  // bind-opp-hand(2, random): cards chosen at random from the opponent's hand are bound face down (Medusa); remembered as "bound"
  "bind-opp-hand": {
    causes: () => [{ move: { from: "hand", to: "bind" }, who: "opp" }],
    forms: ["bind-opp-hand(#, random)"], text: "Bind cards chosen at random from the opponent's hand face down (counter bound)",
    run: (ctx) => {
      const opp = ctx.s.players[other(ctx.owner)];
      let picked: CardInstance[];
      [picked, ctx.s.rngState] = shuffle(opp.hand, ctx.s.rngState);
      const bound = picked.slice(0, num(ctx.c.pos[0])).map((i) => { const inst = moveCard(ctx.db, ctx.s, i.uid, "bind"); inst.faceUp = false; return inst; });
      say(ctx, "log.bindOppHand", { n: bound.length });
      record(ctx, "bound", bound);
      return true;
    },
  },
  // bound-to-opp-hand: the cards an earlier step bound (still in the bind zone) go to their owner's hand (with at=turn-end)
  "bound-to-opp-hand": {
    causes: () => [{ move: { from: "bind", to: "hand" }, who: "opp" }],
    forms: ["bound-to-opp-hand(at=turn-end)"], text: "The opponent puts the cards bound by this effect into their hand",
    run: (ctx) => {
      const opp = ctx.s.players[other(ctx.owner)];
      for (const d of ctx.r.done.bound ?? []) if (opp.bind.some((b) => b.uid === d.uid)) moveCard(ctx.db, ctx.s, d.uid, "hand");
      return true;
    },
  },
  bind: {
    forms: ["bind(self)", "bind(self + 1 heal-trigger from drop)"], text: "Bind cards face up (this card, and another Heal trigger from the drop zone)",
    canPay: (ctx) => ctx.c.pos[0] === "self" || me(ctx).drop.some((d) => d.uid !== ctx.r.uid && ctx.db[d.key].trigger === "heal"),
    run: (ctx) => {
      const ps = me(ctx);
      if (!ctx.r.local.selfDone) {
        const at = sourceAt(ctx);
        if (at && at.zone !== "bind") { moveCard(ctx.db, ctx.s, ctx.r.uid, "bind"); say(ctx, "log.bind", { card: ctx.db[at.inst.key].name }, ctx.r.uid); }
        ctx.r.local.selfDone = 1;
      }
      if (ctx.c.pos[0] === "self") return true;
      const opts = ps.drop.filter((d) => ctx.db[d.key].trigger === "heal");
      if (!opts.length) return true;
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.bindHeal"), opts, 1, 1);
      const inst = moveCard(ctx.db, ctx.s, ctx.r.answer.uids[0], "bind");
      say(ctx, "log.bind", { card: ctx.db[inst.key].name }, inst.uid);
      return true;
    },
  },
};

