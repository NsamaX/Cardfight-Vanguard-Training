// Card-driven rules the skill check (npm run check-skills) doesn't cover yet: Intercept from an effect, granted CONT abilities,
// the guard minimum, "when the attack hits" without a hit
import { describe, expect, it } from "vitest";
import { cardByKey } from "../data/cards";
import { presetDecks } from "../data/decks";
import { refreshContinuous } from "./cont";
import { apply, createGame, refreshAwaiting } from "./game";
import { powerOf, type CardDB } from "./rules";
import type { Action, CardInstance, Circle, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const BANDIT_RUM = "TEST/RUM", DIANNE = "PR/0276EN", JACKIE = "G-CHB03/051EN", BARTHOLOMEW = "V-SS10/034EN";
const COCYTUS = "BT06/003EN", SPIRIT = "BT06/029EN", NIGHTMARE = "BT06/031EN";

// A G unit with attack-hit-always and a "when this unit's attack hits" AUTO (Bandit Rum's codes; the card itself is banned)
const db: CardDB = { ...cardByKey, [BANDIT_RUM]: { ...cardByKey["D-PV01/020EN"], key: BANDIT_RUM, abilities: [
  { kind: "AUTO", zone: "VC", timing: "attack-hit(self, target=VC)", effect: ["call(drop→RC, n≤1)", "power(+2000, called, until=turn-end)"] },
  { kind: "CONT", zone: "VC", effect: ["attack-hit-always(self)"] },
] } };

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string, faceUp = true): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me, bot = () => s.players.bot;
const queued = () => s.queue.map((e) => e.uid);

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
});
