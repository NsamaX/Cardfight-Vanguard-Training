// Abilities that work from the drop zone (Granblue): ACT and AUTO from there, calling itself back, and riding from the drop zone
import { beforeEach, describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting, usableActs } from "./game";
import type { Ability, Action, CardInstance, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const FRANK = "BT01/037EN", PLEGETON = "G-FC02/043EN", COLOSSUS = "BT06/065EN", SKELETON_KNIGHT = "BT06/028EN", COCYTUS = "BT06/003EN";
const BAD_BOUNTY = "V-SS05/020EN", SWORDMASTER = "BT06/013EN", DEADLY_SPIRIT = "BT06/029EN", DEADLY_NIGHTMARE = "BT06/031EN";
const CAPTAIN = "BT02/013EN", SLASH_SHADE = "G-BT06/086EN", GUILE = "G-CHB03/030EN", STEERSMAN = "BT06/076EN", NIGHTSNOW = "FC02/022EN";
const FRANKY = "G-CHB03/053EN", STYX = "G-CHB03/055EN";
const SPIRIT_EXCEED = "BT02/002EN", SAMURAI_SPIRIT = "BT02/050EN", KNIGHT_SPIRIT = "BT02/052EN";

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
  it("Monster Frank rides itself from the drop zone (SB3); the normal ride isn't used up", () => {
    const vc = inst(SKELETON_KNIGHT), frank = inst(FRANK);
    main(vc);
    me().drop = [frank];
    me().soul = me().deck.splice(0, 3).map((c) => ({ ...c, faceUp: true }));
    expect(usableActs(db, s).map((a) => a.uid)).toContain(frank.uid);
    act("me", { type: "activate", cardUid: frank.uid, abilityIndex: actIndex(FRANK) });
    expect(me().circles.vc!.uid).toBe(frank.uid);
    expect(me().soul.map((c) => c.uid)).toEqual([vc.uid]);
    expect(me().drop.some((c) => c.uid === frank.uid)).toBe(false);
    expect(s.rodeThisTurn).toBe(false);
  });

  it("Nightsnow rides as [Stand] over a vanguard that has already attacked (rested), so it can attack again", () => {
    const vc = inst(COCYTUS, { rested: true }), snow = inst(NIGHTSNOW);
    main(vc);
    me().drop = [snow];
    me().damage = [inst(GUILE), inst(GUILE)];
    me().soul = [inst(GUILE), inst(GUILE)];
    act("me", { type: "activate", cardUid: snow.uid, abilityIndex: db[NIGHTSNOW].abilities.findIndex((a) => a.zone === "drop") });
    expect(me().circles.vc!.uid).toBe(snow.uid);
    expect(me().circles.vc!.rested).toBe(false);
  });

  it("Deadly Swordmaster's cost takes only a Deadly Spirit and a Deadly Nightmare (retire-own reads its filter)", () => {
    const sword = inst(SWORDMASTER);
    main(inst(SKELETON_KNIGHT));
    me().drop = [sword];
    me().circles.front_left = inst(CAPTAIN);
    me().circles.front_right = inst(DEADLY_NIGHTMARE);
    expect(usableActs(db, s).map((a) => a.uid)).not.toContain(sword.uid);

    const spirit = inst(DEADLY_SPIRIT);
    me().circles.front_left = spirit;
    refreshAwaiting(s);
    act("me", { type: "activate", cardUid: sword.uid, abilityIndex: actIndex(SWORDMASTER) });
    expect(me().circles.vc!.uid).toBe(sword.uid);
    expect(me().drop.map((c) => c.key)).toEqual(expect.arrayContaining([DEADLY_SPIRIT, DEADLY_NIGHTMARE]));
  });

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

  it("Captain Nightmist calls itself from the drop zone to a chosen circle", () => {
    const captain = inst(CAPTAIN);
    main(inst(SLASH_SHADE));
    me().drop = [captain];
    me().damage = [inst(GUILE)];
    me().circles.back_left = inst(DEADLY_SPIRIT);
    act("me", { type: "activate", cardUid: captain.uid, abilityIndex: actIndex(CAPTAIN) });
    act("me", { type: "select-target", uids: [], to: "front_right" });
    expect(me().circles.front_right!.uid).toBe(captain.uid);
    expect(me().circles.back_left).toBeUndefined();
  });

  it("an ACT whose cost the engine doesn't know isn't offered", () => {
    const unit = inst(SAMURAI_SPIRIT);
    unit.grants = [{ kind: "ACT", zone: "RC", cost: ["made-up-cost(1)"], effect: ["draw(1)"] }];
    main(inst(SLASH_SHADE));
    me().circles.front_left = unit;
    expect(usableActs(db, s).map((a) => a.uid)).not.toContain(unit.uid);
  });

  it("Spirit Exceed puts Samurai Spirit and Knight Spirit from RC into the soul and rides itself from the drop zone", () => {
    const exceed = inst(SPIRIT_EXCEED), samurai = inst(SAMURAI_SPIRIT), knight = inst(KNIGHT_SPIRIT);
    main(inst(SLASH_SHADE));
    me().drop = [exceed];
    me().circles.front_left = samurai;
    me().circles.front_right = knight;
    act("me", { type: "activate", cardUid: exceed.uid, abilityIndex: actIndex(SPIRIT_EXCEED) });
    expect(me().circles.vc!.uid).toBe(exceed.uid);
    expect(me().soul.map((c) => c.uid)).toEqual(expect.arrayContaining([samurai.uid, knight.uid]));
  });

  it("Guile Shade (GB1): SB1 and [Rest] a grade 1 or greater rear-guard, then it calls itself to an open RC as hollowed", () => {
    const guile = inst(GUILE), standing = inst(DEADLY_SPIRIT), grade0 = inst(GUILE);
    main(inst(SLASH_SHADE));
    me().drop = [guile];
    me().soul = [inst(GUILE)];
    me().circles.front_left = standing;
    me().circles.back_center = grade0;
    me().gZone = [inst(BAD_BOUNTY)];   // face up: Generation Break 1
    act("me", { type: "activate", cardUid: guile.uid, abilityIndex: actIndex(GUILE) });
    // only the grade 1 or greater rear-guard can be rested, so it is chosen by itself
    expect(me().circles.front_left!.uid).toBe(standing.uid);
    expect(me().circles.front_left!.rested).toBe(true);
    expect(me().circles.back_center!.rested).toBe(false);
    act("me", { type: "select-target", uids: [], to: "front_right" });
    if (s.resolving?.choice?.kind === "yesno") act("me", { type: "choose", option: "yes" });
    expect(me().circles.front_right!.uid).toBe(guile.uid);
    expect(me().circles.front_right!.hollowed).toBe(true);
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

  it("Guile Shade can't be used when every grade 1 or greater rear-guard is already rested", () => {
    const guile = inst(GUILE), rested = inst(DEADLY_SPIRIT);
    rested.rested = true;
    main(inst(SLASH_SHADE));
    me().drop = [guile];
    me().soul = [inst(GUILE)];
    me().circles.front_left = rested;
    me().gZone = [inst(BAD_BOUNTY)];
    expect(usableActs(db, s).map((a) => a.uid)).not.toContain(guile.uid);
  });
});

describe("AUTO from the drop zone", () => {
  it("Hades Steersman (may) calls itself to the column of the grade 3 Granblue that was placed on VC", () => {
    const steersman = inst(STEERSMAN), g3 = inst(COCYTUS);
    me().circles = { vc: inst(SLASH_SHADE) };
    me().hand = [g3];
    me().drop = [steersman];
    Object.assign(s, { turn: 4, turnPlayer: "me", phase: "ride", step: "ride", queue: [], resume: undefined });
    refreshAwaiting(s);
    act("me", { type: "ride", uid: g3.uid });
    const entry = s.queue.find((e) => e.uid === steersman.uid);
    expect(entry?.optional).toBe(true);
    act("me", { type: "order-queue", index: s.queue.filter((e) => e.owner === "me").indexOf(entry!) });
    expect(s.resolving?.choice).toMatchObject({ kind: "circle", options: ["back_center"] });
    act("me", { type: "select-target", uids: [], to: "back_center" });
    expect(me().circles.back_center!.uid).toBe(steersman.uid);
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
