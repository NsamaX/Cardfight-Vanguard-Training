// Card-specific rules: Intercept from an effect, granted CONT abilities, CONT that grants an AUTO, bind zone guarding,
// the guard minimum, "when the attack hits" variants, the attacking unit as a target, drive check timing, not-name filters
import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { refreshContinuous } from "./cont";
import { apply, createGame, refreshAwaiting } from "./game";
import { criticalOf, powerOf } from "./rules";
import { moveCard, retireUnit } from "./zones";
import type { Action, CardInstance, Circle, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const ORIANA = "D-PS01/043EN", BANDIT_RUM = "D-PV01/020EN", DIANNE = "PR/0276EN", JACKIE = "G-CHB03/051EN", SOLDIER = "G-BT08/092EN";
const CODY = "G-BT08/094EN", JOHN = "BT06/067EN", BARBAROS = "BT13/036EN", BARTHOLOMEW = "V-SS10/034EN", GUILE = "G-CHB03/030EN";
const NIGHT_FOG = "G-TD08/004EN", COCYTUS = "BT06/003EN", SPIRIT = "BT06/029EN", NIGHTMARE = "BT06/031EN", BAD_BOUNTY = "V-SS05/020EN", HEADSTART = "G-BT06/090EN";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string, faceUp = true): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me, bot = () => s.players.bot;
const queued = () => s.queue.map((e) => e.uid);
const use = (uid: string) => { const e = s.queue.find((q) => q.uid === uid)!; act(e.owner, { type: "order-queue", index: s.queue.filter((q) => q.owner === e.owner).indexOf(e) }); };

// Turn 5 of `turn` in the battle (or main) phase; nobody has a hand
function board(mine: Partial<Record<Circle, string>>, theirs: Partial<Record<Circle, string>>, turn: PlayerId = "me", phase: "battle" | "main" = "battle") {
  s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
  me().circles = Object.fromEntries(Object.entries(mine).map(([c, k]) => [c, inst(k!)]));
  bot().circles = Object.fromEntries(Object.entries(theirs).map(([c, k]) => [c, inst(k!)]));
  me().hand = [];
  bot().hand = [];
  for (const p of [me(), bot()]) p.deck.unshift(inst(NIGHTMARE), inst(NIGHTMARE), inst(NIGHTMARE));   // no triggers on checks
  Object.assign(s, { turn: 5, turnPlayer: turn, phase, step: phase === "battle" ? "attack" : undefined, queue: [], resume: undefined });
  refreshContinuous(db, s);
  refreshAwaiting(s);
}

describe("special rules", () => {
  it("Cody the Ghostie triggers from the drop zone when a non-Ghostie rear-guard is put there, not a Ghostie", () => {
    board({ vc: COCYTUS, front_left: SPIRIT, front_right: JOHN }, { vc: COCYTUS }, "me", "main");
    const cody = inst(CODY);
    me().drop = [cody];
    me().damage = [inst(NIGHTMARE)];
    retireUnit(db, s, "me", "front_right", [], { key: "reason.cost" });   // John the Ghostie
    expect(queued()).not.toContain(cody.uid);
    retireUnit(db, s, "me", "front_left", [], { key: "reason.cost" });    // Deadly Spirit
    expect(queued()).toContain(cody.uid);
  });

  it("Oriana on GC lowers the attacker's Critical by 1 for every 10 cards in our drop zone", () => {
    board({ vc: COCYTUS }, { vc: COCYTUS }, "bot");
    act("bot", { type: "attack", attacker: "vc", target: "vc" });
    const oriana = inst(ORIANA, false);
    me().gZone = [oriana];
    me().damage = [inst(NIGHTMARE)];
    me().drop = Array.from({ length: 10 }, () => inst(NIGHTMARE));
    moveCard(db, s, oriana.uid, "GC");
    refreshAwaiting(s);
    use(oriana.uid);
    expect(criticalOf(db, bot().circles.vc!)).toBe(0);
  });

  it("Barbaros triggers when its drive check reveals a grade 3 Granblue", () => {
    board({ vc: BARBAROS, front_left: COCYTUS }, { vc: HEADSTART });
    me().deck.unshift(inst(COCYTUS));
    act("me", { type: "attack", attacker: "vc", target: "vc" });
    act("bot", { type: "end-guard" });
    expect(queued()).toContain(me().circles.vc!.uid);
  });

  it("Jackie the Ghostie can intercept only while hollowed", () => {
    board({ vc: COCYTUS, front_left: JACKIE }, { vc: COCYTUS }, "bot");
    act("bot", { type: "attack", attacker: "vc", target: "vc" });
    expect(() => act("me", { type: "guard", uids: [], intercept: ["front_left"] })).toThrow();
    me().circles.front_left!.hollowed = true;
    refreshContinuous(db, s);
    act("me", { type: "guard", uids: [], intercept: ["front_left"] });
    expect(me().guardian.map((g) => g.key)).toContain(JACKIE);
  });

  it("Dianne's granted CONT: Power+5000 during our turn while it is hollowed", () => {
    board({ vc: COCYTUS, front_left: DIANNE }, { vc: COCYTUS }, "me", "main");
    const dianne = me().circles.front_left!;
    dianne.grants = [{ kind: "CONT", cond: ["own-turn", "self-hollowed"], effect: ["power(+5000, self)"] }];
    refreshContinuous(db, s);
    expect(powerOf(db, me(), "front_left")).toBe(5000);
    dianne.hollowed = true;
    refreshContinuous(db, s);
    expect(powerOf(db, me(), "front_left")).toBe(10000);
  });

  it("Skeleton Assault Soldier: hollowed, it is bound when retired; from the bind zone it guards when our unit is attacked", () => {
    board({ vc: NIGHT_FOG, front_left: SOLDIER }, { vc: COCYTUS }, "me");
    const soldier = me().circles.front_left!;
    soldier.hollowed = true;
    refreshContinuous(db, s);
    act("me", { type: "next-phase" });   // end of turn: retired by Hollow, then bound
    while (s.queue.some((e) => e.uid === soldier.uid)) use(soldier.uid);
    expect(me().bind.map((c) => c.uid)).toContain(soldier.uid);
    for (let i = 0; i < 5 && !(s.turnPlayer === "bot" && s.phase === "battle"); i++) act(s.awaiting!.player, { type: "next-phase" });
    act("bot", { type: "attack", attacker: "vc", target: "vc" });
    use(soldier.uid);
    expect(me().guardian.map((g) => g.uid)).toContain(soldier.uid);
  });

  it("Bartholomew with 30 cards in the drop zone: the opponent must guard with 3 or more cards from hand at once", () => {
    board({ vc: BARTHOLOMEW }, { vc: COCYTUS });
    me().drop = Array.from({ length: 30 }, () => inst(NIGHTMARE));
    bot().hand = [inst(NIGHTMARE), inst(NIGHTMARE), inst(NIGHTMARE)];
    act("me", { type: "attack", attacker: "vc", target: "vc" });
    if (s.queue.length) act("me", { type: "decline-queue", index: 0 });
    expect(() => act("bot", { type: "guard", uids: [bot().hand[0].uid] })).toThrow();
    act("bot", { type: "guard", uids: bot().hand.map((c) => c.uid) });
    expect(bot().guardian).toHaveLength(3);
  });

  it("Bandit Rum's \"when its attack hits\" ability activates even if the attack doesn't hit", () => {
    board({ vc: BANDIT_RUM }, { vc: COCYTUS });
    me().heart = inst(COCYTUS);
    me().drop = [inst(NIGHTMARE)];
    bot().hand = [inst(SPIRIT), inst(SPIRIT), inst(SPIRIT), inst(SPIRIT)];
    act("me", { type: "attack", attacker: "vc", target: "vc" });
    act("bot", { type: "guard", uids: bot().hand.map((c) => c.uid) });
    act("bot", { type: "end-guard" });
    expect(s.battle?.hit ?? false).toBe(false);
    expect([...queued(), s.resolving?.uid]).toContain(me().circles.vc!.uid);   // a forced ability: already resolving
  });

  it("Guile Shade triggers when a Nightrose unit's attack hits; John the Ghostie when the Granblue it boosted hits", () => {
    board({ vc: NIGHT_FOG, front_left: GUILE, back_center: JOHN }, { vc: HEADSTART });
    me().damage = [inst(NIGHTMARE)];
    me().drop = [inst(NIGHTMARE)];
    act("me", { type: "attack", attacker: "vc", target: "vc", booster: "back_center" });
    act("bot", { type: "end-guard" });
    expect(queued()).toEqual(expect.arrayContaining([me().circles.front_left!.uid, me().circles.back_center!.uid]));
    const john = s.queue.find((e) => e.uid === me().circles.back_center!.uid)!;
    expect(john.optional).toBe(true);   // "you may return this unit"
    act("me", { type: "decline-queue", index: s.queue.filter((e) => e.owner === "me").indexOf(john) });
    expect(me().circles.back_center?.key).toBe(JOHN);
  });
});
