// Abilities that work from the drop zone (Granblue): ACT and AUTO from there, calling itself back, and riding from the drop zone
import { beforeEach, describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting, usableActs } from "./game";
import type { Ability, Action, CardInstance, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const PLEGETON = "G-FC02/043EN", COLOSSUS = "BT06/065EN", SKELETON_KNIGHT = "BT06/028EN", COCYTUS = "BT06/003EN";
const BAD_BOUNTY = "V-SS05/020EN", SWORDMASTER = "BT06/013EN", DEADLY_SPIRIT = "BT06/029EN", DEADLY_NIGHTMARE = "BT06/031EN";
const SLASH_SHADE = "G-BT06/086EN", GUILE = "G-CHB03/030EN";
const FRANKY = "G-CHB03/053EN", STYX = "G-CHB03/055EN";
const SAMURAI_SPIRIT = "BT02/050EN";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string, extra: Partial<CardInstance> = {}): CardInstance =>
  ({ uid: "t" + s.nextUid++, key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [], ...extra });
const me = () => s.players.me;
const actIndex = (key: string) => db[key].abilities.findIndex((a) => a.kind === "ACT");

beforeEach(() => {
  s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
});

// Our main phase on turn 4 with this vanguard; the opponent's vanguard is grade 3
function main(vc: CardInstance) {
  me().circles = { vc };
  s.players.bot.circles = { vc: inst(COCYTUS) };
  Object.assign(s, { turn: 4, turnPlayer: "me", phase: "main", step: undefined, queue: [], resume: undefined });
  refreshAwaiting(s);
}

// The opponent ends their turn: our turn starts and goes through the draw phase into the ride phase
function toOurRidePhase(vc: CardInstance) {
  me().circles = { vc };
  s.players.bot.circles = { vc: inst(COCYTUS) };
  Object.assign(s, { turn: 3, turnPlayer: "bot", phase: "battle", step: "attack", queue: [], resume: undefined });
  refreshAwaiting(s);
  act("bot", { type: "next-phase" });
}

describe("ACT from the drop zone", () => {
  it("while a G unit is on VC, Deadly Swordmaster rides in place of the heart; the old heart goes to the soul", () => {
    const heart = inst(COCYTUS), bounty = inst(BAD_BOUNTY), sword = inst(SWORDMASTER);
    main(bounty);
    me().heart = heart;
    me().drop = [sword];
    me().circles.front_left = inst(DEADLY_SPIRIT);
    me().circles.back_left = inst(DEADLY_NIGHTMARE);
    act("me", { type: "activate", cardUid: sword.uid, abilityIndex: actIndex(SWORDMASTER) });
    expect(me().circles.vc!.uid).toBe(bounty.uid);
    expect(me().heart!.uid).toBe(sword.uid);
    expect(me().soul.map((c) => c.uid)).toEqual([heart.uid]);
  });

  it("an ACT whose cost the engine doesn't know isn't offered", () => {
    const unit = inst(SAMURAI_SPIRIT);
    unit.grants = [{ kind: "ACT", zone: "RC", cost: ["made-up-cost(1)"], effect: ["draw(1)"] }];
    main(inst(SLASH_SHADE));
    me().circles.front_left = unit;
    expect(usableActs(db, s).map((a) => a.uid)).not.toContain(unit.uid);
  });

  it("Madness Franky called as hollowed by its ACT: its own Hollow AUTO doesn't ask again", () => {
    const franky = inst(FRANKY), styx = inst(STYX);
    main(inst(SLASH_SHADE));
    me().drop = [franky];
    me().circles.back_center = styx;
    me().damage = [inst(GUILE)];
    me().gZone = [inst(BAD_BOUNTY)];
    act("me", { type: "activate", cardUid: franky.uid, abilityIndex: actIndex(FRANKY) });
    act("me", { type: "select-target", uids: [], to: "front_left" });
    expect(me().circles.front_left!.hollowed).toBe(true);
    expect(s.queue).toHaveLength(0);
    expect(s.resolving).toBeUndefined();
  });

});

describe("riding from the drop zone", () => {
  it("Plegeton (drop zone AUTO, ride phase start) rides as [Stand]; the normal ride is still available", () => {
    const pleg = inst(PLEGETON);
    me().drop = [pleg];
    me().damage = [inst(GUILE), inst(GUILE)];
    me().hand.push(inst(COCYTUS));   // a grade 3 in hand: no G assist
    toOurRidePhase(inst(SLASH_SHADE));
    expect(s.phase).toBe("ride");
    expect(s.queue.map((e) => e.uid)).toContain(pleg.uid);
    act("me", { type: "order-queue", index: s.queue.filter((e) => e.owner === "me").findIndex((e) => e.uid === pleg.uid) });
    expect(me().circles.vc!.uid).toBe(pleg.uid);
    expect(me().circles.vc!.rested).toBe(false);
    expect(me().damage.every((c) => !c.faceUp)).toBe(true);
    expect(s.rodeThisTurn).toBe(false);
  });

  it("Skeleton Colossus rides Skeleton Demon World Knight from the drop zone, then can't normal ride", () => {
    const colossus = inst(COLOSSUS), knight = inst(SKELETON_KNIGHT), spirit = inst(DEADLY_SPIRIT);
    me().drop = [knight];
    me().hand = [spirit];   // a grade 2 in hand: no G assist
    toOurRidePhase(colossus);
    act("me", { type: "order-queue", index: s.queue.filter((e) => e.owner === "me").findIndex((e) => e.uid === colossus.uid) });
    // The discard cost asks only when the drawn card is a Granblue too
    const c = s.resolving?.choice;
    if (c?.kind === "cards" && c.options.includes(spirit.uid)) act("me", { type: "select-target", uids: [spirit.uid] });
    act("me", { type: "select-target", uids: [knight.uid] });
    expect(me().circles.vc!.uid).toBe(knight.uid);
    expect(me().soul.map((c) => c.uid)).toContain(colossus.uid);
    const g3 = inst(COCYTUS);
    me().hand.push(g3);
    expect(() => act("me", { type: "ride", uid: g3.uid })).toThrow();
  });

  // Bad Bounty's effect rides as [Stand] (after attacking it is rested), Nightzeolla's as [Rest]
  it.each([["stand", false], ["rest", true]] as const)("a G unit goes to the G zone face up, then a grade 3 rides from the drop zone in its place (%s)", (state, rested) => {
    const heart = inst(COCYTUS), bounty = inst(BAD_BOUNTY, { rested: true }), target = inst(COCYTUS);
    const ab: Ability = { kind: "ACT", zone: "VC", effect: ["to-G-faceup(self)", `ride(drop→VC, n≤1, filter=grade-3, ${state})`] };
    bounty.grants = [ab];
    main(bounty);
    me().heart = heart;
    me().drop = [target];
    act("me", { type: "activate", cardUid: bounty.uid, abilityIndex: db[BAD_BOUNTY].abilities.length });
    act("me", { type: "select-target", uids: [target.uid] });
    expect(me().gZone.find((g) => g.uid === bounty.uid)?.faceUp).toBe(true);
    expect(me().heart).toBeUndefined();
    expect(me().circles.vc!.uid).toBe(target.uid);
    expect(me().circles.vc!.rested).toBe(rested);
    expect(me().soul.map((c) => c.uid)).toContain(heart.uid);
  });
});
