// Damage dealt by an effect (not a battle): one damage check per damage, with the damaged player's trigger effects
// and Bufoo's "bind this unit instead" (damage-check-bind-self), asked of the damaged player
import { msg } from "../../../i18n/msg";
import { parseCode } from "../../code";
import { activeConts, triggerPowerReplacement } from "../../cont";
import { RC, other, triggerPower } from "../../rules";
import { ev, fieldUnits, playerMsg, win } from "../../state";
import { drawCard, moveCard } from "../../zones";
import { luckyCheck } from "../../luck";
import type { CardInstance, PlayerId } from "../../types";
import { amount } from "../counters";
import { askCards, matching, say } from "../ctx";
import type { Ctx, OpSpec } from "../types";

const askOf = (ctx: Ctx, victim: PlayerId) => (victim === ctx.owner ? {} : { by: victim });

// Bufoo units that may replace this damage check
const replacers = (ctx: Ctx, victim: PlayerId): CardInstance[] =>
  activeConts(ctx.db, ctx.s, victim, "damage-check-bind-self").map((x) => x.inst).filter((u) => fieldUnits(ctx.s.players[victim]).includes(u));

function damageChecks(ctx: Ctx, victim: PlayerId, n: number): boolean {
  const r = ctx.r, ps = ctx.s.players[victim];
  if (r.local.left === undefined) r.local.left = n;
  for (;;) {
    const left: number = Number(r.local.left);
    if (left <= 0 || ctx.s.winner) return true;
    if (!r.local.stage) {
      const bufoo = replacers(ctx, victim);
      if (bufoo.length && r.local.asked !== left) {
        if (!r.answer?.uids) return askCards(ctx, msg("choice.bindInstead"), bufoo, 0, 1, askOf(ctx, victim));
        const picked = r.answer.uids[0];
        r.answer = undefined;
        r.local.asked = left;
        if (picked) {
          const inst = moveCard(ctx.db, ctx.s, picked, "bind");
          say(ctx, "log.bind", { card: ctx.db[inst.key].name }, inst.uid);
          r.local.left = left - 1;
          continue;
        }
      }
      luckyCheck(ctx.db, ctx.s, victim);
      const top = ps.deck[0];
      if (!top) { win(ctx.s, other(victim), ctx.out, msg("win.deckOutCheck", { player: playerMsg(victim) })); return true; }
      const card = ctx.db[top.key];
      const trigger = ctx.s.noTriggers ? undefined : card.trigger;
      ev(ctx.out, "damage-check", victim, trigger ? msg("log.damageCheckTrigger", { card: card.name, trigger: msg(`trigger.${trigger}`) }) : msg("log.damageCheck", { card: card.name }), top.uid);
      r.local.stage = trigger ? "power" : "place";
    }
    const top = ps.deck[0], card = ctx.db[top.key], trigger = card.trigger;
    if (r.local.stage === "power") {
      const instead = triggerPowerReplacement(ctx.db, ctx.s, victim);
      if (instead) {
        const c = parseCode(instead);
        const opts = matching(ctx, ps.gZone, c.named.filter ?? "");
        if (opts.length && !r.answer?.uids) return askCards(ctx, msg("choice.bindFromG"), opts, 0, 1, askOf(ctx, victim));
        for (const u of r.answer?.uids ?? []) { const inst = moveCard(ctx.db, ctx.s, u, "bind"); say(ctx, "log.bind", { card: ctx.db[inst.key].name }, u); }
      } else {
        const units = fieldUnits(ps);
        if (!r.answer?.uids) return askCards(ctx, msg("choice.triggerPower", { v: triggerPower(card) }), units, 1, 1, askOf(ctx, victim));
        const u = units.find((x) => x.uid === r.answer!.uids![0]);
        if (u) { u.mods.push({ stat: "power", value: triggerPower(card), source: "trigger", until: "turn-end" }); ev(ctx.out, "trigger", victim, msg("log.triggerPower", { card: ctx.db[u.key].name, v: String(triggerPower(card)) }), u.uid); }
      }
      r.answer = undefined;
      r.local.stage = trigger === "critical" || trigger === "stand" ? trigger : "heal";
    }
    if (r.local.stage === "critical" || r.local.stage === "stand") {
      const crit = r.local.stage === "critical";
      const units = crit ? fieldUnits(ps) : RC.map((c) => ps.circles[c]).filter((i): i is CardInstance => !!i);
      if (units.length && !r.answer?.uids) return askCards(ctx, msg(crit ? "choice.triggerCritical" : "choice.triggerStand"), units, crit ? 1 : 0, 1, askOf(ctx, victim));
      const u = units.find((x) => x.uid === r.answer?.uids?.[0]);
      if (u && crit) { u.mods.push({ stat: "critical", value: 1, source: "trigger", until: "turn-end" }); ev(ctx.out, "trigger", victim, msg("log.triggerCritical", { card: ctx.db[u.key].name }), u.uid); }
      if (u && !crit && u.rested) { u.rested = false; say(ctx, "log.stand", { card: ctx.db[u.key].name }, u.uid); }
      r.answer = undefined;
      r.local.stage = "heal";
    }
    if (r.local.stage === "heal") {
      if (trigger === "heal" && ps.damage.length > 0 && ps.damage.length >= ctx.s.players[other(victim)].damage.length) {
        const healed = moveCard(ctx.db, ctx.s, ps.damage[ps.damage.length - 1].uid, "drop", { by: "heal" });
        ev(ctx.out, "heal", victim, msg("log.heal", { card: ctx.db[healed.key].name }), healed.uid);
      }
      r.local.stage = "place";
    }
    // The checked card goes to the damage zone; a Draw trigger draws after that
    moveCard(ctx.db, ctx.s, top.uid, "damage", { by: "damage-check" });
    ps.damagedThisTurn = (ps.damagedThisTurn ?? 0) + 1;
    ev(ctx.out, "damage", victim, msg("log.damage", { player: playerMsg(victim), n: ps.damage.length }), top.uid);
    r.local.stage = undefined;
    r.local.left = left - 1;
    if (ps.damage.length >= 6) { win(ctx.s, other(victim), ctx.out, msg("win.damage6", { player: playerMsg(victim) })); return true; }
    if (trigger === "draw" && !ctx.s.noTriggers && !drawCard(ctx.db, ctx.s, victim, ctx.out)) return true;
  }
}

export const DAMAGE_OPS: Record<string, OpSpec> = {
  // deck-to-damage(1): the top card of the deck goes into the damage zone (not a damage check: no trigger)
  "deck-to-damage": {
    causes: () => [{ move: { from: "deck", to: "damage" }, who: "chosen" }],
    forms: ["deck-to-damage(#)"], text: "Put cards from the top of the deck into the damage zone face up (not a damage check)",
    run: (ctx) => {
      const ps = ctx.s.players[ctx.owner];
      for (let i = 0; i < amount(ctx, ctx.c.pos[0]); i++) {
        const top = ps.deck[0];
        if (!top) return true;
        moveCard(ctx.db, ctx.s, top.uid, "damage");
        say(ctx, "log.deckToDamage", { card: ctx.db[top.key].name }, top.uid);
        if (ps.damage.length >= 6) { win(ctx.s, other(ctx.owner), ctx.out, msg("win.damage6", { player: playerMsg(ctx.owner) })); return true; }
      }
      return true;
    },
  },
  // damage-to-deck(1): choose a damage zone card and return it to the deck (shuffle with a separate shuffle(deck))
  "damage-to-deck": {
    causes: () => [{ move: { from: "damage", to: "deck" }, who: "chosen" }],
    forms: ["damage-to-deck(#)"], text: "Choose cards from the damage zone and return them to the deck (shuffle with shuffle(deck))",
    run: (ctx) => {
      const ps = ctx.s.players[ctx.owner], n = Math.min(amount(ctx, ctx.c.pos[0]), ps.damage.length);
      if (!n) return true;
      if (!ctx.r.answer?.uids) return askCards(ctx, msg("choice.damageToDeck"), ps.damage, n, n);
      for (const u of ctx.r.answer.uids) { const inst = moveCard(ctx.db, ctx.s, u, "deck"); say(ctx, "log.toDeck", { card: ctx.db[inst.key].name }, u); }
      return true;
    },
  },
  // drive-again(1): the attacking vanguard performs that many more drive checks this battle (resolved during the drive step)
  "drive-again": {
    forms: ["drive-again(#)"], text: "Perform additional drive checks (during the drive step)",
    run: (ctx) => {
      const b = ctx.s.battle;
      if (b) { b.drivesLeft += amount(ctx, ctx.c.pos[0]); say(ctx, "log.extraDrive"); }
      return true;
    },
  },
  "damage-own-VC": {
    forms: ["damage-own-VC(#)"], text: "Deal damage to our own vanguard (a damage check for each, with triggers)",
    run: (ctx) => damageChecks(ctx, ctx.owner, amount(ctx, ctx.c.pos[0])),
  },
  "damage-opp-VC": {
    forms: ["damage-opp-VC(#)"], text: "Deal damage to the opponent's vanguard (they damage check for each, with triggers)",
    run: (ctx) => damageChecks(ctx, other(ctx.owner), amount(ctx, ctx.c.pos[0])),
  },
};
