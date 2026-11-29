// Limit Break: LB(n) holds with n or more cards in the damage zone; Brutal Shade on RC makes the vanguard's Limit Break work at any damage
import { beforeEach, describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting, usableActs } from "./game";
import { powerOf } from "./rules";
import type { Action, CardInstance, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const COCYTUS = "BT06/003EN", BRUTAL = "BT17/131EN", NIGHTSNOW = "FC02/022EN", SPIRIT = "BT06/029EN", NIGHTMARE = "BT06/031EN";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me;

beforeEach(() => {
  s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
});

// Our main phase on turn 5 with this vanguard and this many damage
function main(vc: CardInstance, damage: number) {
  me().circles = { vc };
  me().damage = Array.from({ length: damage }, () => inst(NIGHTMARE));
  s.players.bot.circles = { vc: inst(COCYTUS) };
  s.players.bot.hand = [];
  Object.assign(s, { turn: 5, turnPlayer: "me", phase: "main", step: undefined, queue: [], resume: undefined });
  refreshAwaiting(s);
}

// Cocytus attacks the vanguard: its LB4 AUTO gives Power+5000 for the battle
function attackPower(): number {
  act("me", { type: "next-phase" });
  act("me", { type: "attack", attacker: "vc", target: "vc" });
  return powerOf(db, me(), "vc");
}

describe("Limit Break", () => {
  it("Cocytus gets Power+5000 when it attacks with 4 damage, not with 3", () => {
    main(inst(COCYTUS), 4);
    expect(attackPower()).toBe(15000);
  });

  it("with 3 damage, Cocytus's Limit Break doesn't work", () => {
    main(inst(COCYTUS), 3);
    expect(attackPower()).toBe(10000);
  });

  it("Brutal Shade on RC: the vanguard's Limit Break works with 3 damage or less", () => {
    main(inst(COCYTUS), 0);
    me().circles.front_left = inst(BRUTAL);
    expect(attackPower()).toBe(15000);
  });

  it("Nightsnow's LB4 ACT on VC can't be used with 3 damage, and can with Brutal Shade on RC", () => {
    const snow = inst(NIGHTSNOW);
    main(snow, 3);
    me().circles.front_left = inst(SPIRIT);
    me().circles.back_left = inst(NIGHTMARE);
    me().damage.forEach((d) => { d.faceUp = true; });
    expect(usableActs(db, s).map((a) => a.uid)).not.toContain(snow.uid);
    me().circles.front_right = inst(BRUTAL);
    refreshAwaiting(s);
    expect(usableActs(db, s).map((a) => a.uid)).toContain(snow.uid);
  });
});
