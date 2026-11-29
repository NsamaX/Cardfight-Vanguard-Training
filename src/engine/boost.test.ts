// "When this unit boosts" / "when this unit is boosted": the boost event at the attack, and "if this unit is boosted"
import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting } from "./game";
import { attackPowerOf, powerOf } from "./rules";
import type { Action, CardInstance, Circle, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const CLEAVING = "BT17/132EN", DRAGON_SPIRIT = "BT06/069EN", EVIL = "BT02/051EN", SULTANA = "G-TD08/013EN", SHARK = "BT06/061EN";
const COLOMBARD = "G-TD08/006EN", COCYTUS = "BT06/003EN", NIGHTMARE = "BT06/031EN", FLAP_ANGEL = "G-BT14/039TH", BLANC = "BT17/052EN", BAD_BOUNTY = "V-SS05/020EN";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me;

// Our battle phase with these units; the opponent has no hand (no guard question)
function battle(circles: Partial<Record<Circle, string>>) {
  s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
  me().circles = Object.fromEntries(Object.entries(circles).map(([c, k]) => [c, inst(k!)]));
  me().damage = [inst(NIGHTMARE), inst(NIGHTMARE)];
  me().soul = [inst(NIGHTMARE)];
  s.players.bot.circles = { vc: inst(COCYTUS) };
  s.players.bot.hand = [];
  Object.assign(s, { turn: 5, turnPlayer: "me", phase: "battle", step: "attack", queue: [], resume: undefined });
  refreshAwaiting(s);
}
const uidAt = (c: Circle) => me().circles[c]!.uid;
const queued = () => s.queue.map((e) => e.uid);
const attack = (attacker: Circle, booster?: Circle) => act("me", { type: "attack", attacker, target: "vc", booster });

describe("boost timings", () => {
  it("Lord's Shadow Sultana (GB1): when it boosts the vanguard, the vanguard gets Power+4000", () => {
    battle({ vc: COCYTUS, back_center: SULTANA });
    me().gZone = [inst(BAD_BOUNTY)];   // face up: Generation Break 1
    attack("vc", "back_center");
    expect(powerOf(db, me(), "vc")).toBe(10000 + 6000 + 4000);
  });

  it("Evil Shade triggers only when it boosts a Granblue vanguard, not a rear-guard", () => {
    battle({ vc: COCYTUS, front_left: COCYTUS, back_left: EVIL, back_center: EVIL });
    attack("front_left", "back_left");
    expect(queued()).not.toContain(uidAt("back_left"));
    battle({ vc: COCYTUS, back_center: EVIL });
    attack("vc", "back_center");
    expect(queued()).toContain(uidAt("back_center"));
    act("me", { type: "order-queue", index: 0 });
    expect(powerOf(db, me(), "vc")).toBe(10000 + 6000 + 4000);
    expect(me().drop).toHaveLength(2);
  });

  it("Dragon Spirit triggers only when it boosts Ice Prison Necromancer, Cocytus", () => {
    battle({ vc: COLOMBARD, back_center: DRAGON_SPIRIT });
    attack("vc", "back_center");
    expect(queued()).not.toContain(uidAt("back_center"));
    battle({ vc: COCYTUS, back_center: DRAGON_SPIRIT });
    attack("vc", "back_center");
    expect(queued()).toContain(uidAt("back_center"));
  });

  it("God-eating Zombie Shark gets Power+2000 when boosted by a Granblue, not by another clan", () => {
    battle({ vc: SHARK, back_center: FLAP_ANGEL });
    attack("vc", "back_center");
    expect(queued()).not.toContain(uidAt("vc"));
    battle({ vc: SHARK, back_center: EVIL });
    attack("vc", "back_center");
    expect(queued()).toContain(uidAt("vc"));
  });

  it("Cleaving Shade: Power+4000 to the boosted vanguard only while the vanguard is Legion", () => {
    battle({ vc: COCYTUS, back_center: CLEAVING });
    attack("vc", "back_center");
    expect(powerOf(db, me(), "vc")).toBe(10000 + 6000);
    battle({ vc: COCYTUS, back_center: CLEAVING });
    me().mate = inst(BLANC);
    attack("vc", "back_center");
    expect(attackPowerOf(db, me(), "vc")).toBe(10000 + 9000 + 6000 + 4000);
  });

  it("Pirate Swordsman Colombard (GB1): its attack AUTO needs it to be boosted", () => {
    battle({ vc: COCYTUS, front_left: COLOMBARD, back_left: EVIL });
    me().gZone = [inst(BAD_BOUNTY)];
    me().drop = [inst(NIGHTMARE)];
    attack("front_left");
    expect(queued()).not.toContain(uidAt("front_left"));
    battle({ vc: COCYTUS, front_left: COLOMBARD, back_left: EVIL });
    me().gZone = [inst(BAD_BOUNTY)];
    me().drop = [inst(NIGHTMARE)];
    attack("front_left", "back_left");
    expect(queued()).toContain(uidAt("front_left"));
  });
});
