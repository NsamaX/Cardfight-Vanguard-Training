// A 1/turn AUTO triggered by several events at once is offered once (any of those events can be "that card")
import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting } from "./game";
import type { Action, CardInstance, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const NIGHT_FOG = "G-TD08/004EN", GUILE = "G-CHB03/030EN", COCYTUS = "BT06/003EN", BAD_BOUNTY = "V-SS05/020EN";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me;

describe("1/turn AUTO triggered several times at once", () => {
  it("Night Fog Nightrose: 4 hollowed rear-guards retired at the end of the turn offer its AUTO once, and any of them can be called", () => {
    s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
    act("me", { type: "mulligan", returnUids: [] });
    act("bot", { type: "mulligan", returnUids: [] });
    const nightFog = inst(NIGHT_FOG);
    const units = [inst(GUILE), inst(GUILE), inst(GUILE), inst(GUILE)];
    units.forEach((u) => { u.hollowed = true; });
    me().circles = { vc: nightFog, front_left: units[0], front_right: units[1], back_left: units[2], back_right: units[3] };
    me().gZone = [inst(BAD_BOUNTY), inst(BAD_BOUNTY)];   // face up: Generation Break 2
    s.players.bot.circles = { vc: inst(COCYTUS) };
    Object.assign(s, { turn: 7, turnPlayer: "me", phase: "battle", step: "attack", queue: [], resume: undefined });
    refreshAwaiting(s);
    act("me", { type: "next-phase" });   // end of turn: the 4 hollowed units are retired
    const offers = s.queue.filter((e) => e.uid === nightFog.uid);
    expect(offers).toHaveLength(1);
    act("me", { type: "order-queue", index: s.queue.indexOf(offers[0]) });
    expect(s.resolving?.choice).toMatchObject({ kind: "cards" });
    expect((s.resolving!.choice as { options: string[] }).options.sort()).toEqual(units.map((u) => u.uid).sort());
  });
});
