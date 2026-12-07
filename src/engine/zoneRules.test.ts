// Rules found while adding the Genesis cards: an RC ability doesn't trigger from the soul, and a guard ban by grade
import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { buildStart } from "../scenarios/build";
import { apply } from "./game";
import type { Action, GameState, PlayerId } from "./types";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const uidOf = (zone: { uid: string; key: string }[], name: string) => zone.find((c) => db[c.key].name === name)!.uid;

describe("abilities of a card moving between non-field zones", () => {
  it("an (RC) AUTO of a soul card going to the drop zone doesn't trigger for that card itself", () => {
    s = buildStart({
      turn: 5,
      me: { deck: "Genesis Regalia", vc: "Midnight Regalia, Nyx", hand: ["Reflector Angel"], soul: ["Myth Guard, Achernar", "Myth Guard, Achernar", "Myth Guard, Achernar"] },
      bot: { deck: "Genesis Regalia", vc: "Battle Maiden, Mihikarihime" },
    }).start;
    act("me", { type: "activate", cardUid: s.players.me.circles.vc!.uid, abilityIndex: 2 });
    expect(s.players.me.drop).toHaveLength(3);
    expect(s.queue).toHaveLength(0);
    expect(s.players.me.drop.every((c) => c.mods.length === 0)).toBe(true);
  });
});

describe("no-guard-from-hand", () => {
  it("bans hand cards of the grade or greater from GC for that battle only", () => {
    s = buildStart({
      turn: 5, phase: "battle",
      me: { deck: "Genesis Regalia", vc: "Cosmic Regalia, CEO Yggdrasil", mate: "Regalia of Fate, Norn", soul: Array(6).fill("Reflector Angel"), deckTop: Array(4).fill("Reflector Angel") },
      bot: { deck: "Genesis Regalia", vc: "Battle Maiden, Mihikarihime", hand: ["Battle Maiden, Sahohime", "Lemon Witch, Limonccino"], deckTop: Array(4).fill("Reflector Angel") },
    }).start;
    act("me", { type: "attack", attacker: "vc", target: "vc" });
    act("me", { type: "order-queue", index: 0 });
    expect(s.battle?.guardGradeBan).toBe(1);
    expect(() => act("bot", { type: "guard", uids: [uidOf(s.players.bot.hand, "Battle Maiden, Sahohime")] })).toThrow();
    act("bot", { type: "end-guard" });
    expect(s.battle).toBeUndefined();   // the next battle starts without the ban
  });
});
