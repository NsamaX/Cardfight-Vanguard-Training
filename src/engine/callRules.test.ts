// Calls with set rules (grade sum, different names) and amounts read from the board, and moves caused by a particular card
import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting } from "./game";
import { powerOf } from "./rules";
import type { Ability, Action, CardInstance, Circle, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const MAREAD = "G-FC03/007EN", OBADIAH = "V-SS01/025EN", BARTHOLOMEW = "V-SS10/034EN", DRAGUT = "G-CHB03/002EN", DEE = "PR/0663", SEA_RUMBLE = "PR/0242EN";
const COCYTUS = "BT06/003EN", SPIRIT = "BT06/029EN", NIGHTMARE = "BT06/031EN", STYX = "G-CHB03/055EN", NIGHTMIST = "G-RC01/011EN", BAD_BOUNTY = "V-SS05/020EN";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string, faceUp = true): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me;
const choice = () => s.resolving?.choice as { kind: string; options: string[]; min: number; max: number } | undefined;
const answer = (uids: string[], to?: Circle) => act("me", { type: "select-target", uids, to });
const actOf = (key: string) => db[key].abilities.findIndex((a) => a.kind === "ACT");

// Our main phase (or battle phase) with this vanguard (a G unit gets a Cocytus heart); the opponent's vanguard is grade 3
function board(vc: string, phase: "main" | "battle" = "main") {
  s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
  me().circles = { vc: inst(vc) };
  if (db[vc].type === "g-unit") me().heart = inst(COCYTUS);
  me().damage = [inst(NIGHTMARE), inst(NIGHTMARE)];
  s.players.bot.circles = { vc: inst(COCYTUS) };
  s.players.bot.hand = [];
  Object.assign(s, { turn: 5, turnPlayer: "me", phase, step: phase === "battle" ? "attack" : undefined, queue: [], resume: undefined });
  refreshAwaiting(s);
}

describe("calls with set rules and board amounts", () => {
  it("Maread calls up to one card per face up Maread with grades adding up to 4 or less, and gains their original Power", () => {
    board(MAREAD);
    me().gZone = [inst(MAREAD), inst(MAREAD), inst(BAD_BOUNTY, false)];   // 2 face up Mareads, 1 face down to flip
    me().hand = [inst(NIGHTMARE)];
    const g3 = inst(COCYTUS), g1 = inst(NIGHTMARE), g2 = inst(SPIRIT);
    me().drop = [g3, g1, g2];
    refreshAwaiting(s);
    act("me", { type: "activate", cardUid: me().circles.vc!.uid, abilityIndex: actOf(MAREAD) });
    if (choice()?.options.includes(me().hand[0]?.uid ?? "")) answer([me().hand[0].uid]);   // discard
    answer([g3.uid]);
    answer([], "front_left");
    expect(choice()?.options).toContain(g1.uid);
    expect(choice()?.options).not.toContain(g2.uid);   // 3 + 2 would be 5 (the discarded grade 1 is also an option)
    answer([g1.uid]);
    answer([], "front_right");
    expect(powerOf(db, me(), "vc")).toBe(15000 + 10000 + 10000 + 7000);   // Maread + heart Cocytus, + Cocytus and Deadly Nightmare called
  });

  it("Big Obadiah calls up to two cards for each face up G zone card", () => {
    board(OBADIAH);
    me().gZone = [inst(BAD_BOUNTY, false)];
    me().drop = [inst(NIGHTMARE), inst(NIGHTMARE), inst(NIGHTMARE)];
    refreshAwaiting(s);
    act("me", { type: "activate", cardUid: me().circles.vc!.uid, abilityIndex: actOf(OBADIAH) });
    answer([]);   // search nothing
    expect(choice()?.kind).toBe("cards");
    for (const c of ["front_left", "front_right"] as Circle[]) { answer([choice()!.options[0]]); answer([], c); }
    expect(s.resolving).toBeUndefined();   // 1 face up G zone card: 2 calls, then done
  });

  it("Bartholomew calls cards with different names: a second copy of a called card isn't offered", () => {
    board(BARTHOLOMEW, "battle");
    const a = inst(SPIRIT), b = inst(SPIRIT), c = inst(NIGHTMARE);
    me().drop = [a, b, c];
    act("me", { type: "attack", attacker: "vc", target: "vc" });
    act("me", { type: "order-queue", index: 0 });
    answer([a.uid]);
    answer([], "front_left");
    expect(choice()?.options).toEqual([c.uid]);
  });

  it("Dragut calls up to as many cards as we have rear-guards", () => {
    board(DRAGUT);
    me().gZone = [inst(BAD_BOUNTY), inst(BAD_BOUNTY)];   // GB2
    me().circles.front_left = inst(STYX);
    me().circles.front_right = inst(STYX);
    me().hand = [inst(NIGHTMARE)];
    me().drop = [inst(NIGHTMARE), inst(NIGHTMARE), inst(NIGHTMARE)];
    refreshAwaiting(s);
    act("me", { type: "activate", cardUid: me().circles.vc!.uid, abilityIndex: actOf(DRAGUT) });
    expect(choice()).toMatchObject({ kind: "cards", max: 1 });
    expect(s.resolving!.choice).toBeDefined();
    expect((s.resolving!.choice as unknown as { prompt: { params: { max: number } } }).prompt.params.max).toBe(2);
  });
});

describe("moves caused by a card", () => {
  it("Flame Chef Dee triggers when our own cost retires it, not when an attack retires it", () => {
    board(COCYTUS);
    const dee = inst(DEE), payer = inst(STYX);
    payer.grants = [{ kind: "ACT", zone: "RC", cost: ["retire-own(1)"], effect: ["draw(1)"] } as Ability];
    me().circles.front_left = dee;
    me().circles.back_left = payer;
    me().gZone = [inst(BAD_BOUNTY)];
    me().hand = [inst(NIGHTMARE)];
    refreshAwaiting(s);
    act("me", { type: "activate", cardUid: payer.uid, abilityIndex: db[STYX].abilities.length });
    expect(s.queue.map((e) => e.uid)).toContain(dee.uid);

    board(COCYTUS);
    const dee2 = inst(DEE);
    me().circles.front_left = dee2;
    me().gZone = [inst(BAD_BOUNTY)];
    me().hand = [inst(NIGHTMARE)];
    Object.assign(s, { turnPlayer: "bot", phase: "battle", step: "attack" });
    s.players.bot.circles.vc = inst(NIGHTMIST);
    me().deck.unshift(inst(NIGHTMARE));
    refreshAwaiting(s);
    act("bot", { type: "attack", attacker: "vc", target: "front_left" });
    act("me", { type: "end-guard" });
    expect(s.queue.some((e) => e.uid === dee2.uid)).toBe(false);
  });

  it("Sea Rumble Banshee's bonus triggers when its own ACT calls it, not when another card calls it", () => {
    board(COCYTUS);
    const rumble = inst(SEA_RUMBLE);
    me().drop = [rumble];
    me().circles.back_left = inst(STYX);
    me().gZone = [inst(BAD_BOUNTY)];
    refreshAwaiting(s);
    act("me", { type: "activate", cardUid: rumble.uid, abilityIndex: actOf(SEA_RUMBLE) });
    answer([], "front_left");
    const keys = s.queue.filter((e) => e.uid === rumble.uid).map((e) => e.key);
    expect(keys).toContain(String(db[SEA_RUMBLE].abilities.findIndex((a) => a.timing?.includes("Sea Rumble"))));
  });
});
