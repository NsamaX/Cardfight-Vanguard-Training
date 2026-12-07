// Codes about abilities themselves (granting one, choosing between effects), keywords, and the G assist rule
import { msg } from "../../../i18n/msg";
import { splitTop } from "../../code";
import { shuffle } from "../../rng";
import { isG, lostAll } from "../../rules";
import { locate, playerMsg } from "../../state";
import { parseCode } from "../../code";
import { sourceAt } from "../ctx";
import { moveCard, strideOnto } from "../../zones";
import type { Ability, CardInstance } from "../../types";
import { ask, askCards, say } from "../ctx";
import { canPayCode, runCode } from "../index";
import { pickUnits } from "../selectors";
import type { Ctx, OpSpec } from "../types";
import { num } from "./resources";
import { costWords } from "../costWords";

// AUTO-VC[timing → effect] / AUTO-RC[timing : cost & cost → effect] (you may pay the cost) / AUTO-VC[timing if 1/turn → effect]
// (if may: "you may" with no cost)
// (conditions) / ACT-VC[cost & cost → effect & effect] /
// CONT[cond & cond → effect]: the ability inside a grant
export function grantedAbility(code: string): Ability | undefined {
  const plain = code.match(/^CONT(?:-([\w/]+))?\[([^→]*)\]$/);   // CONT-RC/GC[keyword(Resist)]: no condition
  if (plain) return { kind: "CONT", zone: plain[1], effect: splitTop(plain[2], "&") };
  const m = code.match(/^(AUTO|ACT|CONT)(?:-([\w/]+))?\[(.*) → (.*)\]$/);
  if (!m) return undefined;
  if (m[1] === "CONT") return { kind: "CONT", zone: m[2], cond: splitTop(m[3], "&"), effect: splitTop(m[4], "&") };
  const [when, cost] = m[3].split(" : ");
  const [timing, condText] = when.split(" if ");
  const conds = condText ? splitTop(condText, "&") : [];
  const cond = conds.filter((c) => c !== "may");
  return m[1] === "AUTO"
    ? { kind: "AUTO", zone: m[2], timing, ...(cond.length ? { cond } : {}), ...(conds.includes("may") ? { optional: true } : {}), ...(cost ? { cost: splitTop(cost, "&") } : {}), effect: splitTop(m[4], "&") }
    : { kind: "ACT", zone: m[2], cost: splitTop(m[3], "&"), effect: splitTop(m[4], "&") };
}

// Our vanguard's abilities (keys) with LB(from) in their condition (Doxic)
function lbAbilities(ctx: Ctx): string[] {
  const vc = ctx.s.players[ctx.owner].circles.vc;
  if (!vc) return [];
  return ctx.db[vc.key].abilities.flatMap((a, i) => ((a.cond ?? []).some((c) => splitTop(c, "&").includes(`LB(${ctx.c.named.from})`)) ? [String(i)] : []));
}

// Our vanguard's abilities (keys) whose cost has at least CB(n) and SB(m) (Hyakko: min-cost=CB(4)+SB(6))
function costAbilities(ctx: Ctx): string[] {
  const vc = ctx.s.players[ctx.owner].circles.vc;
  if (!vc) return [];
  const need = (ctx.c.named["min-cost"] ?? "").split("+").map(parseCode);
  return ctx.db[vc.key].abilities.flatMap((a, i) => {
    const cost = (a.cost ?? []).map(parseCode);
    return a.cost?.length && need.every((n) => cost.some((c) => c.name === n.name && num(c.pos[0]) >= num(n.pos[0]))) ? [String(i)] : [];
  });
}

// One of the vanguard's abilities (by key): asked as "Name #n" when there is more than one
function pickAbility(ctx: Ctx, vc: CardInstance, keys: string[], prompt: "choice.lbAbility" | "choice.costZeroAbility"): string | false {
  if (keys.length === 1) return keys[0];
  const label = (k: string) => `${ctx.db[vc.key].name} #${+k + 1}`;
  if (!ctx.r.answer?.option) return ask(ctx, { kind: "option", prompt: msg(prompt), options: keys.map(label), cards: [vc.uid] });
  return keys.find((k) => label(k) === ctx.r.answer!.option) ?? keys[0];
}

export const META_OPS: Record<string, OpSpec> = {
  // may-pay(PAY[cost & … → effect & …]): "Then, [cost], effect": the player may pay the costs (only if all can be paid); if so,
  // the effects follow in this same step
  "may-pay": {
    forms: ["may-pay(PAY[soul-from(hand+RC, n=#) → critical(-#, opp-unit, until=turn-end)])"], text: "In the middle of an effect: the player may pay the costs in brackets, and if they do, the effects after them happen",
    run: (ctx) => {
      const m = ctx.c.pos[0].match(/^PAY\[(.*) → (.*)\]$/);
      if (!m) return true;
      const costs = splitTop(m[1], "&"), effects = splitTop(m[2], "&"), list = [...costs, ...effects];
      const r = ctx.r;
      if (r.local.payStep === undefined) {
        if (!costs.every((code) => canPayCode(ctx, code))) return true;
        if (!r.answer?.option) return ask(ctx, { kind: "yesno", prompt: msg("choice.mayPay", { label: r.label, cost: costWords(costs) }), cards: [r.uid] });
        const yes = r.answer.option === "yes";
        r.answer = undefined;
        if (!yes) return true;
        r.local.payStep = 0;
      }
      for (let i = Number(r.local.payStep); i < list.length; i++) {
        if (!runCode(ctx, list[i])) return false;
        r.answer = undefined;
        r.local.payStep = i + 1;
      }
      return true;
    },
  },
  grant: {
    forms: ["grant(CONT-RC/GC[keyword(Resist)], self, until=turn-end)", "grant(AUTO-RC[turn-end → draw(1)], {target}, until=turn-end)", "grant(AUTO-RC[attack(own-VC) : soul-in(self) → draw(1)], self, until=turn-end)", "grant(ACT-VC[CB(1) → power(+5000, self)], {target}, until=turn-end)", "grant(CONT[own-turn & self-hollowed → power(+#, self)], self, until=turn-end)", "grant(AUTO[to-drop(self, from=RC) → bind(self)], self)", "grant(AUTO-VC[to-drop(own, from=GC, filter={filter}) → to-soul(drop, n=1, filter=that-card)], own-VC, filter={filter}, until=battle-end)", "grant(CONT-VC[power(+#, own-front-RC, filter={filter})], self, until=turn-end)", "grant(AUTO-VC[attack-hit(self, target=VC) : SB(#) → draw(1)], own-VC, until=turn-end)", "grant(AUTO-VC[drive-check(self, filter={filter}) if may → SC(#)], self, until=turn-end)", "grant(AUTO-VC[step(drive, own) → look-top(#, keep-top)], self, until=turn-end)"],
    text: "Give units an ability until the end of the turn (until=battle-end: of the battle; filter= which units may get it): AUTO-zone[timing → effect & …] (AUTO-zone[timing : cost & … → effect & …] when the player may pay a cost), ACT-zone[cost & … → effect & …] or CONT[cond & … → effect]; inside a CONT, the unit has it while the CONT's condition holds",
    // In a CONT: the units have the ability while the condition holds (marked fromCont, recomputed after every change)
    cont: (ctx) => {
      const ab = grantedAbility(ctx.c.pos[0]);
      if (!ab) return;
      const uids = pickUnits(ctx, { who: ctx.c.pos[1] ?? "self" });
      if (uids === false) return;
      for (const u of uids) { const i = locate(ctx.s, u); if (i?.zone === "circle" && !lostAll(i.inst)) (i.inst.grants ??= []).push({ ...ab, fromCont: true }); }
    },
    run: (ctx) => {
      const ab = grantedAbility(ctx.c.pos[0]);
      if (!ab) return true;
      const uids = pickUnits(ctx, { who: ctx.c.pos[1] ?? "self", filter: ctx.c.named.filter, upTo: true });
      if (uids === false) return false;
      // A unit that lost all its abilities can't gain one (lose-all-abilities)
      const granted = ctx.c.named.until === "battle-end" ? { ...ab, untilBattleEnd: true } : ab;
      for (const u of uids) { const i = locate(ctx.s, u); if ((i?.zone === "circle" || i?.zone === "guardian") && !lostAll(i.inst)) (i.inst.grants ??= []).push(granted); }
      say(ctx, "log.grant", { n: uids.length });
      return true;
    },
  },
  // Remember the chosen effect; it may ask further (e.g. CC must choose a damage card), then come back to this step again
  choose: {
    forms: ["choose(CC(1), SC(1))", "choose(draw(1), SC(≤1))", "choose(draw(1), CC(1))"], text: "The player chooses one of the effects (later steps can test it with if=picked(n))",
    run: (ctx) => {
      if (ctx.r.local.pick === undefined) {
        if (!ctx.r.answer?.option) return ask(ctx, { kind: "option", prompt: msg("choice.effect"), options: ctx.c.pos, cards: [ctx.r.uid] });
        ctx.r.local.pick = ctx.r.answer.option;
        // Remembered for later steps (if=picked(n)): the step's locals don't outlive it
        (ctx.r.done[`picked${ctx.c.pos.indexOf(ctx.r.answer.option) + 1}`] ??= []).push({ uid: ctx.r.uid, key: sourceAt(ctx)?.inst.key ?? "" });
        ctx.r.answer = undefined;
      }
      return runCode(ctx, String(ctx.r.local.pick));
    },
  },
  // Reveal the hand, look at the top 5 of the deck, add 1 unit of the wanted grade to hand, then shuffle; if you guard, remove 2 hand cards from the game
  "g-assist": {
    forms: ["g-assist(#)"], text: "The G assist step (added by the rules)",
    run: (ctx) => {
      const ps = ctx.s.players[ctx.owner], r = ctx.r;
      if (!r.local.stage) {
        const grade = num(ctx.c.pos[0]);
        const pool = ps.deck.slice(0, 5).filter((i) => !isG(ctx.db[i.key]) && ctx.db[i.key].grade === grade);
        if (!r.answer?.uids) {
          say(ctx, "log.revealHand", { player: playerMsg(ctx.owner), cards: ps.hand.map((h) => ctx.db[h.key].name).join(", ") });
          if (pool.length) return askCards(ctx, msg("choice.gAssistPick", { grade }), pool, 0, 1);
          say(ctx, "log.gAssistNone", { grade });
        }
        const picked = r.answer?.uids ?? [];
        for (const u of picked) { const inst = moveCard(ctx.db, ctx.s, u, "hand"); say(ctx, "log.searchHand", { card: ctx.db[inst.key].name }, u); }
        [ps.deck, ctx.s.rngState] = shuffle(ps.deck, ctx.s.rngState);
        say(ctx, "log.shuffle");
        if (!picked.length) return true;
        r.local.stage = 1;
        r.answer = undefined;
      }
      const n = Math.min(2, ps.hand.length);
      if (!n) return true;
      if (!r.answer?.uids) return askCards(ctx, msg("choice.gAssistRemove", { n }), ps.hand, n, n);
      for (const u of r.answer.uids) { const inst = moveCard(ctx.db, ctx.s, u, "removed", { as: "g-assist" }); say(ctx, "log.removed", { card: ctx.db[inst.key].name }, u); }
      return true;
    },
  },
  // STRIDE abilities: the rules do the stride in the stride step (game.ts); as an effect step it does nothing
  stride: { causes: () => [{ stride: true, who: "self" }, { move: { from: "G", to: "VC" }, who: "self" }], forms: ["stride(self)"], text: "STRIDE this card (the rules do it in the stride step)", run: () => true },
  // Sebreeze's ACT from the G zone: stride this card onto VC (not in the stride step, and without a stride cost)
  "stride-from-G": {
    forms: ["stride-from-G(self)", "stride-from-G(self, inherit=heart-triggers)"], text: "STRIDE this card from the G zone onto VC (an ACT used from the G zone); it takes the vanguard's [Rest] state (and an attack in progress goes on with it); inherit=heart-triggers: it gets the Power and Critical its heart got from trigger effects this turn, until end of turn",
    causes: () => [{ stride: true, who: "self" }, { move: { from: "G", to: "VC" }, who: "self" }],
    run: (ctx) => {
      const at = locate(ctx.s, ctx.r.uid);
      const ps = ctx.s.players[ctx.owner];
      if (at?.zone !== "gZone" || !ps.circles.vc) return true;
      strideOnto(ctx.db, ctx.s, ctx.owner, ctx.r.uid, ctx.out);
      if (ctx.c.named.inherit === "heart-triggers" && ps.heart) {
        const g = ps.circles.vc!;
        for (const m of ps.heart.mods) if (m.source === "trigger" && (m.stat === "power" || m.stat === "critical")) g.mods.push({ ...m, source: ctx.r.label, until: "turn-end" });
      }
      return true;
    },
  },
  // Restates rule 6.6.3.5 (an ultimate-strided G unit returning removes the whole G zone), which the rules apply themselves
  "stride-cost-sb": { forms: ["stride-cost-sb(#, filter={filter})"], text: "We may pay a Soul Blast of these cards instead of the discard as the cost of a normal stride (CONT; read by the stride rules, cont.ts)", run: () => true, cont: () => {} },
  "remove-G-zone": { forms: ["remove-G-zone(own, at=return-to-G)"], text: "The whole G zone is removed from the game when this G unit returns (ultimate stride rule)", passive: true, run: () => true },
  // CONT: attacking costs something (read by the rules when a unit attacks, see cont.ts)
  // CONT: read by the rules when the battle is decided (game.ts)
  "attack-hit-always": { forms: ["attack-hit-always(self)"], text: "This unit's \"when its attack hits\" abilities activate even if the attack didn't hit (CONT; Bandit Rum)", run: () => true, cont: () => {} },
  // CONT: the opponent must call n or more cards from hand to GC at once (read by the rules when they guard, see cont.ts)
  "opp-guard-min": { forms: ["opp-guard-min(#)"], text: "The opponent must call # or more cards from hand to GC at the same time (CONT; Bartholomew)", run: () => true, cont: () => {} },
  // CONTs the rules read where they apply (cont.ts activeConts)
  decoy: { forms: ["decoy(self)"], text: "When the opponent's effects choose our units, they must choose this one as far as possible (read when choosing, selectors.ts)", run: () => true, cont: () => {} },
  "legion-cost": { forms: ["legion-cost(drop-to-deck-top(#, filter=grade≥#))"], text: "Every unit's Legion cost becomes: put # matching drop zone cards on top of the deck (read by legion)", run: () => true, cont: () => {} },
  "must-attack-VC": { forms: ["must-attack-VC(all-VC)"], text: "Every vanguard must attack, and only the opponent's vanguard, during its battle phase (read by the rules)", run: () => true, cont: () => {} },
  "only-zeroth-dragons": { forms: ["only-zeroth-dragons(own)"], text: "We can ride or call only <Zeroth Dragon> (read by the rules and by ride / call)", run: () => true, cont: () => {} },
  "no-return-to-G": { forms: ["no-return-to-G(own)"], text: "Our units don't return to the G zone (read when the G unit would return)", run: () => true, cont: () => {} },
  "immune-except": { forms: ["immune-except(self & guardians)"], text: "Our units can't be affected by anything other than this card and our guardians (read when an effect picks units)", run: () => true, cont: () => {} },
  "no-attack-rear-guards": { forms: ["no-attack-rear-guards(own)"], text: "Our rear-guards can't be attacked (read by the rules)", run: () => true, cont: () => {} },
  "regard-as-G-unit": { forms: ["regard-as-G-unit(self)"], text: "In the G zone this card counts as a G unit (Generation Break counts it face up)", run: () => true, cont: () => {} },
  "trigger-power-becomes": { forms: ['trigger-power-becomes(bind-G(n≤#, filter=race("$")))'], text: "Our trigger effects' Power increase becomes this effect (read when a trigger resolves)", run: () => true, cont: () => {} },
  "bind-stay": { forms: ["bind-stay(filter={filter})"], text: "Matching cards in our bind zone can't move to other zones (read when cards are taken from the bind zone)", run: () => true, cont: () => {} },
  "guard-needs-guardian": { forms: ["guard-needs-guardian(self)"], text: "This card can't be called to GC while we have no guardian (read by the rules when guarding)", run: () => true, cont: () => {} },
  // Neon Gyze's ULTIMATE STRIDE: the rules do these in the stride step (game.ts)
  "remove-other-cards": { forms: ["remove-other-cards(own, from=circles+soul+G)"], text: "Remove all our other cards on the circles, in the soul and in the G zone (done by the rules in the stride)", run: () => true },
  "flip-stride": { forms: ['flip-stride(self, name("$"))'], text: "Flip this card over to the named card and STRIDE it on VC (done by the rules in the stride)", causes: () => [{ stride: true, who: "self" }, { move: { from: "G", to: "VC" }, who: "self" }], run: () => true },
  "cant-attack-VC": { forms: ["cant-attack-VC(self)"], text: "This unit can't attack a vanguard (CONT; read by the attack rules, cont.ts)", run: () => true, cont: () => {} },
  "attack-tax": { forms: ["attack-tax(CB(#), RC)"], text: "Rear-guards can't attack a vanguard unless the cost is paid (CONT; Honoly)", run: () => true, cont: () => {} },
  // CONT: read by the LB(n) condition (vocab/conditions.ts)
  "lb-always": { forms: ["lb-always(own-VC)", "lb-always(own-VC, n=#)"], text: "Our vanguard's Limit Break (n=: only its LBn abilities) is active at any damage (CONT; Brutal Shade, Mirror Angel)", run: () => true, cont: () => {} },
  keyword: {
    forms: ["keyword(Sentinel)", "keyword(Lord)", "keyword(Restraint)", "keyword(Resist)"],
    text: "A keyword (Sentinel: deck limit and guard rules; Lord: can't attack while we have a unit of another clan; Restraint: can't attack; Resist: the opponent's effects can't choose this unit)",
    passive: true, run: () => true,
    cont: (ctx) => { if (ctx.c.pos[0] === "Resist") { const at = sourceAt(ctx); if (at) at.inst.mods.push({ stat: "resist", value: 1, source: ctx.r.label, until: "cont" }); } },
  },
  // lb-change(own-VC, from=5, to=4, while=self-on-field): choose one of our vanguard's LB5 abilities; it is LB4 while this unit stays (Doxic)
  "lb-change": {
    forms: ["lb-change(own-VC, from=#, to=#, while=self-on-field)"], text: "Choose one of our vanguard's Limit Break abilities: its LB number changes while this unit stays on the field (read by LB(n))",
    canDo: (ctx) => lbAbilities(ctx).length > 0,
    run: (ctx) => {
      const vc = ctx.s.players[ctx.owner].circles.vc, self = sourceAt(ctx)?.inst;
      const opts = lbAbilities(ctx);
      if (!vc || !self || !opts.length) return true;
      const key = pickAbility(ctx, vc, opts, "choice.lbAbility");
      if (key === false) return false;
      self.mods.push({ stat: "lb-change", value: Number(ctx.c.named.to), source: ctx.r.label, until: "field", ref: `${vc.uid}:${key}` });
      say(ctx, "log.lbChange", { card: ctx.db[vc.key].name, from: ctx.c.named.from, to: ctx.c.named.to }, vc.uid);
      return true;
    },
  },
  // cost-zero(own-VC, min-cost=CB(4)+SB(6), until=turn-end): choose one of our vanguard's abilities whose cost has CB4+ and SB6+;
  // this turn, its cost is 0 the next time it is paid (Hyakko)
  "cost-zero": {
    forms: ["cost-zero(own-VC, min-cost=CB(#)+SB(#), until=turn-end)"], text: "Choose one of our vanguard's abilities with at least this cost: this turn its cost becomes 0 until it is next paid",
    run: (ctx) => {
      const vc = ctx.s.players[ctx.owner].circles.vc;
      const opts = costAbilities(ctx);
      if (!vc || !opts.length) return true;
      const key = pickAbility(ctx, vc, opts, "choice.costZeroAbility");
      if (key === false) return false;
      vc.mods.push({ stat: "cost-zero", value: 1, source: ctx.r.label, until: "turn-end", ref: `${vc.uid}:${key}` });
      say(ctx, "log.costZero", { card: ctx.db[vc.key].name }, vc.uid);
      return true;
    },
  },
  // grant-player(opp-attack-tax(CB(1), RC, from=battle-5), until=opp-next-turn-end): we get the effect until the end of the opponent's next turn (Honoly; read by the rules, cont.ts attackTaxes)
  // grant-player(trigger-all-units, until=turn-end): this turn our trigger effects go to all of our units (Ultima; read by game.ts triggerTarget)
  "grant-player": {
    forms: ["grant-player(opp-attack-tax(CB(#), RC, from=battle-#), until=opp-next-turn-end)", "grant-player(trigger-all-units, until=turn-end)"],
    text: "We (the player, not a unit) get an effect until the end of the turn or of the opponent's next turn (trigger-all-units: our trigger effects go to all of our units)",
    run: (ctx) => {
      const ps = ctx.s.players[ctx.owner];
      const thisTurn = ctx.c.named.until === "turn-end";
      const lastTurn = thisTurn ? ctx.s.turn : ctx.s.turn + (ctx.s.turnPlayer === ctx.owner ? 1 : 2);
      ps.effects = [...(ps.effects ?? []), { code: ctx.c.pos[0], lastTurn }];
      say(ctx, thisTurn ? "log.playerEffectTurn" : "log.playerEffect", { label: ctx.r.label });
      return true;
    },
  },
  "deck-limit": { forms: ["deck-limit(#)"], text: "A deck may have up to n copies of this card instead of 4 (deck building; Mike the Shipwright)", passive: true, run: () => true },
  "all-clan": { forms: ["all-clan(self)"], text: "Counts as every clan for deck building", passive: true, run: () => true },
};
