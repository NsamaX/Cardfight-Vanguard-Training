import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting } from "../engine/game";
import type { CardInstance, GameState } from "../engine/types";
import { abilitiesStarted, abilityResolving, nextLabel, stepText } from "./board";

const regalia = presetDecks.find((d) => d.id === "regalia-minerva")!;
const ANGELICA = "G-BT14/020TH", NORN = "EB12/012TH", GENIL = "G-BT14/067TH";

describe("abilitiesStarted", () => {
  it("the other side's ability: its card, its tag, and the card text of that ability", () => {
    let s: GameState = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: regalia, bot: regalia } });
    s = apply(db, s, "me", { type: "mulligan", returnUids: [] }).state;
    s = apply(db, s, "bot", { type: "mulligan", returnUids: [] }).state;
    const inst = (key: string): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
    const angelica = inst(ANGELICA);
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "ride", step: "ride", queue: [] });
    s.players.me.circles = { vc: inst(GENIL) };
    s.players.me.hand.push(angelica);
    s.players.me.drop = [inst(NORN), inst(GENIL)];
    refreshAwaiting(s);
    s = apply(db, s, "me", { type: "ride", uid: angelica.uid }).state;
    const r = apply(db, s, "me", { type: "order-queue", index: 0 });
    const shown = abilitiesStarted(db, r.events, r.state, "me");
    expect(shown).toHaveLength(1);
    expect(shown[0].inst.uid).toBe(angelica.uid);
    expect(shown[0].tag).toBe("[AUTO 1]");
    expect(shown[0].text).toContain("When this unit is placed on (VC)");
    expect(abilitiesStarted(db, r.events, r.state, "bot")).toHaveLength(0);
    // Waiting for the card choice, it is still resolving: it stays on show for the other side; once answered it is gone
    expect(r.state.awaiting?.choice).toBeTruthy();
    expect(abilityResolving(db, r.state, "me")?.tag).toBe("[AUTO 1]");
    expect(abilityResolving(db, r.state, "bot")).toBeUndefined();
    const done = apply(db, r.state, "me", { type: "select-target", uids: r.state.awaiting!.choice!.kind === "cards" ? r.state.awaiting!.choice!.options.slice(0, 1) : [] }).state;
    expect(abilityResolving(db, done, "me")).toBeUndefined();
  });
});

describe("ride step bar", () => {
  it("after an effect took the normal ride (Skeleton Colossus), the bar shows no Ride step and the button moves on instead of skipping", () => {
    let s: GameState = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: regalia, bot: regalia } });
    s = apply(db, s, "me", { type: "mulligan", returnUids: [] }).state;
    s = apply(db, s, "bot", { type: "mulligan", returnUids: [] }).state;
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "ride", step: "ride", queue: [] });
    refreshAwaiting(s);
    expect(stepText(s)).toBe("step.ride");
    expect(nextLabel(s)).toBe("btn.none");
    s.rodeThisTurn = true;
    expect(stepText(s)).toBeUndefined();
    expect(nextLabel(s)).toBe("next.afterRide");
  });
});

describe("next button on the other player's abilities", () => {
  it("our ability waiting during the opponent's turn: the button skips it, it isn't the opponent's next phase", () => {
    let s: GameState = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: regalia, bot: regalia } });
    s = apply(db, s, "me", { type: "mulligan", returnUids: [] }).state;
    s = apply(db, s, "bot", { type: "mulligan", returnUids: [] }).state;
    const me = s.players.me.circles.vc!;
    Object.assign(s, { turn: 4, turnPlayer: "bot", phase: "ride", step: "stride", strodeThisTurn: true, resolving: undefined,
      queue: [{ owner: "me", uid: me.uid, key: "0", ability: { kind: "AUTO", cost: ["CB(1)"], effect: ["draw(1)"] }, label: "Test [AUTO]", optional: true }] });
    refreshAwaiting(s);
    expect(s.awaiting?.player).toBe("me");
    expect(nextLabel(s)).toBe("btn.none");
    s.queue = [];
    refreshAwaiting(s);
    expect(nextLabel(s)).toBe("next.toMain");
  });
});

describe("riding over the starter", () => {
  it("with Forerunner pending, the button says Main: it declines the call (the starter stays in the soul) and goes on to the main phase", () => {
    const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
    let s: GameState = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
    s = apply(db, s, "me", { type: "mulligan", returnUids: [] }).state;
    s = apply(db, s, "bot", { type: "mulligan", returnUids: [] }).state;
    if (s.queue.length) s = apply(db, s, "me", { type: "decline-queue", index: 0 }).state;
    const starter = s.players.me.circles.vc!;
    const g1 = s.players.me.deck.find((c) => db[c.key].grade === 1 && db[c.key].type === "normal")!;
    s.players.me.deck = s.players.me.deck.filter((c) => c !== g1);
    s.players.me.hand.push({ ...g1, faceUp: true });
    s = apply(db, s, "me", { type: "ride", uid: g1.uid }).state;
    expect(s.awaiting?.kind).toBe("order-queue");
    expect(nextLabel(s, db)).toBe("next.toMain");
    s = apply(db, s, "me", { type: "pass-queue" }).state;
    expect(s.phase).toBe("main");
    expect(s.players.me.soul.map((c) => c.uid)).toContain(starter.uid);
  });
});
