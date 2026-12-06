// Cray Elemental cards whose abilities no other card in the library can set off: Doxic (a vanguard's LB5 ability), Hyakko (a
// vanguard's ability costing CB4 and SB6) and Bikkun (the opponent's vanguard attacking a second time in a turn). A test card
// stands in for the vanguard each needs
import { beforeEach, describe, expect, it } from "vitest";
import { cardByKey, cards } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting, usableActs } from "./game";
import { powerOf } from "./rules";
import type { Action, Card, CardInstance, GameState, PlayerId } from "./types";

const key = (name: string) => cards.find((c) => c.name === name)!.key;
const DOXIC = key("Dark Elemental, Doxic"), HYAKKO = key("Snow Elemental, Hyakko"), BIKKUN = key("Shadow Elemental, Bikkun");
const BARIGIRAN = key("Thunder Elemental, Barigiran"), MAGUM = key("Heat Elemental, Magum"), ATMOS = key("Miracle Element, Atmos");
const BLUEBLOOD = key("Commodore Blueblood");
const LB5 = "TEST/LB5", COSTLY = "TEST/CB4-SB6";
const base = cardByKey[BARIGIRAN];
const db: Record<string, Card> = {
  ...cardByKey,
  [LB5]: { ...base, key: LB5, name: "Test LB5 Vanguard", abilities: [{ kind: "AUTO", zone: "VC", timing: "attack(self, target=VC)", cond: ["LB(5)"], effect: ["power(+5000, self, until=battle-end)"] }] },
  [COSTLY]: { ...base, key: COSTLY, name: "Test Costly Vanguard", abilities: [{ kind: "ACT", zone: "VC", cost: ["CB(4)", "SB(6)"], effect: ["draw(1)"] }] },
} as Record<string, Card>;

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (k: string): CardInstance => ({ uid: "t" + s.nextUid++, key: k, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me;
const answer = (p: PlayerId, uids: string[]) => { if (s.resolving?.choice) act(p, { type: "select-target", uids }); };

beforeEach(() => {
  s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
});

// The main phase of turn 5 (ours) or 6 (the opponent's), with these vanguards
function main(turnPlayer: PlayerId, vc: CardInstance, oppVc: CardInstance) {
  s.players[turnPlayer].circles = { vc };
  s.players[turnPlayer === "me" ? "bot" : "me"].circles = { vc: oppVc };
  for (const p of ["me", "bot"] as const) Object.assign(s.players[p], { hand: [], damage: [], soul: [], gZone: [] });
  Object.assign(s, { turn: turnPlayer === "me" ? 5 : 6, turnPlayer, phase: "main", step: undefined, queue: [], resume: undefined });
  refreshAwaiting(s);
}

const damage = (n: number) => Array.from({ length: n }, () => inst(BLUEBLOOD));

describe("Dark Elemental, Doxic", () => {
  function attackWithFourDamage(doxic: boolean): number {
    main("me", inst(LB5), inst(BARIGIRAN));
    me().damage = damage(4);
    const unit = inst(DOXIC);
    me().circles.front_left = unit;
    if (doxic) {
      act("me", { type: "activate", cardUid: unit.uid, abilityIndex: 0 });
      answer("me", [me().circles.vc!.uid]);
    }
    act("me", { type: "next-phase" });
    act("me", { type: "attack", attacker: "vc", target: "vc" });
    return powerOf(db, me(), "vc");
  }

  it("without Doxic, the vanguard's LB5 ability doesn't work with four damage", () => {
    expect(attackWithFourDamage(false)).toBe(11000);
  });

  it("Doxic makes the vanguard's LB5 ability LB4", () => {
    expect(attackWithFourDamage(true)).toBe(16000);
  });

  it("once Doxic leaves the field, the ability is LB5 again", () => {
    main("me", inst(LB5), inst(BARIGIRAN));
    me().damage = damage(4);
    const unit = inst(DOXIC);
    me().circles.front_left = unit;
    act("me", { type: "activate", cardUid: unit.uid, abilityIndex: 0 });
    answer("me", [me().circles.vc!.uid]);
    delete me().circles.front_left;
    me().drop.push(unit);
    act("me", { type: "next-phase" });
    act("me", { type: "attack", attacker: "vc", target: "vc" });
    expect(powerOf(db, me(), "vc")).toBe(11000);
  });

  it("is used once a turn", () => {
    main("me", inst(LB5), inst(BARIGIRAN));
    const unit = inst(DOXIC);
    me().circles.front_left = unit;
    act("me", { type: "activate", cardUid: unit.uid, abilityIndex: 0 });
    answer("me", [me().circles.vc!.uid]);
    expect(usableActs(db, s).some((a) => a.uid === unit.uid)).toBe(false);
  });
});

describe("Snow Elemental, Hyakko", () => {
  function setup(gb: boolean) {
    const vc = inst(COSTLY);
    main("me", vc, inst(BARIGIRAN));
    const a = inst(HYAKKO), b = inst(HYAKKO);
    Object.assign(me().circles, { front_left: a, back_left: b });
    me().gZone = [Object.assign(inst(ATMOS), { faceUp: gb })];
    refreshAwaiting(s);
    return { vc, a, b };
  }

  it("at GB1, binding two Hyakko makes the vanguard's CB4 + SB6 cost 0 the next time it is paid", () => {
    const { vc, a, b } = setup(true);
    act("me", { type: "activate", cardUid: a.uid, abilityIndex: 0 });
    answer("me", [vc.uid]);
    expect(me().bind.map((c) => c.uid).sort()).toEqual([a.uid, b.uid].sort());
    const hand = me().hand.length;
    act("me", { type: "activate", cardUid: vc.uid, abilityIndex: 0 });
    expect(me().hand.length).toBe(hand + 1);
    // the cost is back once paid
    expect(() => act("me", { type: "activate", cardUid: vc.uid, abilityIndex: 0 })).toThrow();
  });

  it("can't be used without GB1", () => {
    const { a } = setup(false);
    expect(usableActs(db, s).some((x) => x.uid === a.uid)).toBe(false);
  });

  it("needs a second Hyakko on RC to bind", () => {
    const { a, b } = setup(true);
    me().circles.back_left = inst(BLUEBLOOD);
    me().drop.push(b);
    refreshAwaiting(s);
    expect(usableActs(db, s).some((x) => x.uid === a.uid)).toBe(false);
  });
});

describe("Shadow Elemental, Bikkun", () => {
  // The opponent's vanguard (Magum on Barigiran: 27000) attacks ours; Bikkun guards from hand
  function guardWithBikkun(vcAttacksBefore: number): number {
    const attacker = inst(MAGUM);
    main("bot", attacker, inst(BARIGIRAN));
    s.players.bot.heart = inst(BARIGIRAN);
    const bikkun = inst(BIKKUN);
    me().hand = [bikkun];
    act("bot", { type: "next-phase" });
    s.vcAttacksThisTurn = vcAttacksBefore;
    act("bot", { type: "attack", attacker: "vc", target: "vc" });
    act("me", { type: "guard", uids: [bikkun.uid] });
    answer("me", [me().circles.vc!.uid]);
    act("me", { type: "end-guard" });
    while (s.awaiting?.kind === "trigger-target" || s.resolving?.choice) {
      if (s.awaiting?.kind === "trigger-target") act(s.awaiting.player, { type: "trigger-target", powerTo: "vc", extraTo: "vc" });
      else act(s.awaiting!.player, { type: "select-target", uids: [] });
    }
    return me().damage.length;
  }

  it("against the opponent vanguard's first attack of the turn, our unit can still be hit", () => {
    expect(guardWithBikkun(0)).toBeGreaterThan(0);
  });

  it("against the opponent vanguard's second attack of the turn, the unit chosen can't be hit", () => {
    expect(guardWithBikkun(1)).toBe(0);
  });
});
