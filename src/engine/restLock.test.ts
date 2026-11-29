// [Rest] as a cost or an effect, and lock (a rear-guard turned face down until the end of its owner's turn)
import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting, usableActs } from "./game";
import type { Action, CardInstance, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const RAISTUTOR = "G-BT08/091EN", NIGHTCROW = "G-BT06/089EN", NIGHTRUNNER = "G-BT06/091EN", HESKETH = "G-CHB03/048EN", COCYTUS_R = "BT13/017EN";
const COCYTUS = "BT06/003EN", SLASH_SHADE = "G-BT06/086EN", SPIRIT = "BT06/029EN", NIGHTMARE = "BT06/031EN";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me;
const actOf = (key: string) => db[key].abilities.findIndex((a) => a.kind === "ACT");

// Our turn 5 with this vanguard, in the given phase; the opponent's vanguard is grade 3 with no hand
function turn(vc: string, phase: "main" | "ride" = "main") {
  s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
  me().circles = { vc: inst(vc) };
  s.players.bot.circles = { vc: inst(COCYTUS) };
  s.players.bot.hand = [];
  Object.assign(s, { turn: 5, turnPlayer: "me", phase, step: phase === "ride" ? "ride" : undefined, queue: [], resume: undefined });
  refreshAwaiting(s);
}

describe("[Rest]", () => {
  it("Raistutor rests itself, mills a Seven Seas card, and calls another drop zone card of that grade (not the milled one)", () => {
    turn(SLASH_SHADE);
    const rais = inst(RAISTUTOR), crow = inst(NIGHTCROW), g1 = inst(NIGHTMARE);
    me().circles.front_left = rais;
    me().deck.unshift(crow);
    me().drop = [g1, inst(SPIRIT)];
    act("me", { type: "activate", cardUid: rais.uid, abilityIndex: actOf(RAISTUTOR) });
    expect(me().circles.front_left!.rested).toBe(true);
    expect(s.resolving?.choice).toMatchObject({ kind: "cards", options: [g1.uid] });
    act("me", { type: "select-target", uids: [g1.uid] });
    act("me", { type: "select-target", uids: [], to: "front_right" });
    expect(me().circles.front_right!.uid).toBe(g1.uid);
    expect(usableActs(db, s).map((a) => a.uid)).not.toContain(rais.uid);   // already rested: can't pay again
  });

  it("Nightrunner is called from the drop zone as [Rest] at the beginning of the main phase", () => {
    turn(SLASH_SHADE, "ride");
    const runner = inst(NIGHTRUNNER);
    me().drop = [runner];
    act("me", { type: "next-phase" });
    act("me", { type: "order-queue", index: s.queue.findIndex((e) => e.uid === runner.uid) });
    act("me", { type: "select-target", uids: [], to: "front_left" });
    expect(me().circles.front_left!.uid).toBe(runner.uid);
    expect(me().circles.front_left!.rested).toBe(true);
  });

  it.each([[0, true], [4, false]])("Hesketh is rested when called with %i Ghostie in the drop zone: %s", (ghosties, rested) => {
    turn(SLASH_SHADE);
    const hes = inst(HESKETH);
    me().hand = [hes];
    me().drop = Array.from({ length: ghosties }, () => inst(HESKETH));
    refreshAwaiting(s);
    act("me", { type: "call", uid: hes.uid, to: "front_left" });
    expect(me().circles.front_left!.rested).toBe(rested);
  });
});

describe("lock", () => {
  it("Cocytus \"Яeverse\" (LB4) locks a Granblue rear-guard: face down, nothing can be called there, unlocked at the end of the turn", () => {
    turn(COCYTUS_R);
    const spirit = inst(SPIRIT), called = inst(NIGHTMARE), under = inst(NIGHTMARE);
    spirit.soul = [under];
    me().circles.front_left = spirit;
    me().damage = [inst(NIGHTMARE), inst(NIGHTMARE), inst(NIGHTMARE), inst(NIGHTMARE)];
    me().drop = [called];
    act("me", { type: "activate", cardUid: me().circles.vc!.uid, abilityIndex: actOf(COCYTUS_R) });
    expect(me().circles.front_left).toBeUndefined();
    expect(me().locked?.front_left?.uid).toBe(spirit.uid);
    expect(me().locked?.front_left?.faceUp).toBe(false);
    expect(me().locked?.front_left?.soul?.map((c) => c.uid)).toEqual([under.uid]);   // only the card is locked
    if (s.resolving?.choice?.kind === "cards") act("me", { type: "select-target", uids: [called.uid] });
    expect(s.resolving?.choice).toMatchObject({ kind: "circle" });
    expect((s.resolving!.choice as { options: string[] }).options).not.toContain("front_left");
    act("me", { type: "select-target", uids: [], to: "front_right" });

    const hand = inst(NIGHTMARE);
    me().hand.push(hand);
    expect(() => act("me", { type: "call", uid: hand.uid, to: "front_left" })).toThrow();

    act("me", { type: "next-phase" });   // battle phase
    act("me", { type: "next-phase" });   // end of turn
    expect(me().locked).toBeUndefined();
    expect(me().circles.front_left?.uid).toBe(spirit.uid);
    expect(me().circles.front_left?.faceUp).toBe(true);
    expect(me().circles.front_left?.soul?.map((c) => c.uid)).toEqual([under.uid]);
  });
});
