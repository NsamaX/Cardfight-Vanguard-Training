// Conditions on the board: hand sizes, our Granblue rear-guards, the opponent's vanguard Power, the middle column,
// another clan on our field, and "if this unit is not hollowed"
import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { refreshContinuous } from "./cont";
import { apply, createGame, refreshAwaiting } from "./game";
import { powerOf } from "./rules";
import type { Action, CardInstance, Circle, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const GREED = "BT06/077EN", FRIGID = "BT06/063EN", NIGHTMIST = "G-RC01/011EN", BARBAROS = "BT13/036EN", SILVER = "BT06/064EN";
const MALEFIC = "PR/0065EN", NEGROBOLT = "BT17/051EN", HEADSTART = "G-BT06/090EN", SWORDMASTER = "BT06/013EN";
const COCYTUS = "BT06/003EN", NIGHTMARE = "BT06/031EN", FLAP_ANGEL = "G-BT14/039TH", BAD_BOUNTY = "V-SS05/020EN";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me;
const fill = (n: number) => Array.from({ length: n }, () => inst(NIGHTMARE));

// Our turn 5 with these units; the opponent's vanguard (Cocytus 10000 unless given) with no guard
function board(circles: Partial<Record<Circle, string>>, phase: "main" | "battle" = "battle", oppVc = COCYTUS) {
  s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
  me().circles = Object.fromEntries(Object.entries(circles).map(([c, k]) => [c, inst(k!)]));
  s.players.bot.circles = { vc: inst(oppVc) };
  s.players.bot.hand = [];
  Object.assign(s, { turn: 5, turnPlayer: "me", phase, step: phase === "battle" ? "attack" : undefined, queue: [], resume: undefined });
  refreshContinuous(db, s);   // CONT Power (recomputed inside apply; this board was set up by hand)
  refreshAwaiting(s);
}
const attackPower = (c: Circle) => { act("me", { type: "attack", attacker: c, target: "vc" }); return powerOf(db, me(), c); };

describe("conditions", () => {
  it.each([[3, 1, 11000], [1, 3, 8000]])("Greed Shade with %i cards in hand vs %i: Power %i when it attacks", (mine, theirs, power) => {
    board({ vc: COCYTUS, front_left: GREED });
    me().hand = fill(mine);
    s.players.bot.hand = fill(theirs);
    expect(attackPower("front_left")).toBe(power);
  });

  it("Undead Pirate of the Frigid Night gets Power+3000 when we have fewer cards in hand", () => {
    board({ vc: COCYTUS, front_left: FRIGID });
    me().hand = fill(1);
    s.players.bot.hand = fill(2);
    expect(attackPower("front_left")).toBe(11000);
  });

  it("Lord of the Seven Seas Nightmist and Barbaros get Power during our turn with 4 or more Granblue rear-guards", () => {
    board({ vc: NIGHTMIST, front_left: COCYTUS, front_right: COCYTUS, back_left: COCYTUS }, "main");
    expect(powerOf(db, me(), "vc")).toBe(11000);
    board({ vc: NIGHTMIST, front_left: COCYTUS, front_right: COCYTUS, back_left: COCYTUS, back_right: COCYTUS }, "main");
    expect(powerOf(db, me(), "vc")).toBe(13000);
    board({ vc: BARBAROS, front_left: COCYTUS, front_right: COCYTUS, back_left: COCYTUS, back_right: FLAP_ANGEL }, "main");
    expect(powerOf(db, me(), "vc")).toBe(10000);
  });

  it("Sea Navigator Silver draws on a hit only with 4 other Granblue rear-guards", () => {
    board({ vc: COCYTUS, front_left: SILVER, front_right: COCYTUS, back_left: COCYTUS, back_right: COCYTUS, back_center: COCYTUS }, "battle", HEADSTART);   // 7000: the attack hits
    s.players.bot.deck.unshift(inst(NIGHTMARE));
    const hand = me().hand.length;
    act("me", { type: "attack", attacker: "front_left", target: "vc" });
    act("bot", { type: "end-guard" });
    expect(me().hand.length).toBe(hand + 1);
  });

  it("Malefic Dragon gets Power+10000 only against a vanguard with 12000 or more Power", () => {
    board({ vc: MALEFIC }, "battle", COCYTUS);
    expect(attackPower("vc")).toBe(10000);
    board({ vc: MALEFIC }, "battle", BAD_BOUNTY);   // 15000
    expect(attackPower("vc")).toBe(20000);
  });

  it("Negrobolt gets Power+3000 when another unit is in our middle column", () => {
    board({ vc: NEGROBOLT });
    expect(attackPower("vc")).toBe(11000);
    board({ vc: NEGROBOLT, back_center: HEADSTART });
    expect(attackPower("vc")).toBe(11000 + 3000);
  });

  it("Deadly Swordmaster gets Power-2000 while we have a non-Granblue unit", () => {
    board({ vc: SWORDMASTER, front_left: COCYTUS }, "main");
    expect(powerOf(db, me(), "vc")).toBe(11000);
    board({ vc: SWORDMASTER, front_left: FLAP_ANGEL }, "main");
    expect(powerOf(db, me(), "vc")).toBe(9000);
  });

  it("Headstart Zombie (GB1) not hollowed: the top card of the deck goes to the drop zone", () => {
    board({ vc: COCYTUS }, "main");
    me().gZone = [inst(BAD_BOUNTY)];
    const zombie = inst(HEADSTART), top = me().deck[0].uid;
    me().hand = [zombie];
    refreshAwaiting(s);
    act("me", { type: "call", uid: zombie.uid, to: "front_left" });
    const hollowEntry = s.queue.find((e) => e.key === "0")!;
    act("me", { type: "decline-queue", index: s.queue.indexOf(hollowEntry) });
    if (s.queue.length) act("me", { type: "order-queue", index: 0 });
    expect(me().drop.map((c) => c.uid)).toContain(top);
  });
});
