// CONT abilities whose condition reads the board: our Granblue rear-guards, another clan on our field
// (AUTO and ACT conditions are checked for every card by npm run check-skills)
import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { refreshContinuous } from "./cont";
import { apply, createGame, refreshAwaiting } from "./game";
import { powerOf } from "./rules";
import type { Action, CardInstance, Circle, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const NIGHTMIST = "G-RC01/011EN", BARBAROS = "BT13/036EN", SWORDMASTER = "BT06/013EN", COCYTUS = "BT06/003EN", FLAP_ANGEL = "G-BT14/039EN";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me;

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

describe("CONT conditions", () => {
  it("Lord of the Seven Seas Nightmist and Barbaros get Power during our turn with 4 or more Granblue rear-guards", () => {
    board({ vc: NIGHTMIST, front_left: COCYTUS, front_right: COCYTUS, back_left: COCYTUS }, "main");
    expect(powerOf(db, me(), "vc")).toBe(11000);
    board({ vc: NIGHTMIST, front_left: COCYTUS, front_right: COCYTUS, back_left: COCYTUS, back_right: COCYTUS }, "main");
    expect(powerOf(db, me(), "vc")).toBe(13000);
    board({ vc: BARBAROS, front_left: COCYTUS, front_right: COCYTUS, back_left: COCYTUS, back_right: FLAP_ANGEL }, "main");
    expect(powerOf(db, me(), "vc")).toBe(10000);
  });

  it("Deadly Swordmaster gets Power-2000 while we have a non-Granblue unit", () => {
    board({ vc: SWORDMASTER, front_left: COCYTUS }, "main");
    expect(powerOf(db, me(), "vc")).toBe(11000);
    board({ vc: SWORDMASTER, front_left: FLAP_ANGEL }, "main");
    expect(powerOf(db, me(), "vc")).toBe(9000);
  });
});
