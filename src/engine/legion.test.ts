// Legion: the vanguard's ACT returns 4 drop zone cards to the deck and puts the named card beside it (once per turn, the opponent's
// vanguard grade 3 or greater). Attacking, the pair has both Powers; attacked, only the vanguard's. Ridden upon, the mate goes to the soul
import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { blocked } from "./abilities";
import { apply, createGame, refreshAwaiting, usableActs } from "./game";
import { attackPowerOf, criticalOf, powerOf } from "./rules";
import { returnGUnit, rideOnto, strideOnto } from "./zones";
import type { Action, CardInstance, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const NOIR = "BT17/023EN", BLANC = "BT17/052EN", GRIS = "BT17/133EN", COCYTUS = "BT06/003EN", NIGHTMARE = "BT06/031EN", SKELETON_KNIGHT = "BT06/028EN", BAD_BOUNTY = "V-SS05/020EN";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me;
const legionAct = () => db[NOIR].abilities.findIndex((a) => a.kind === "ACT");
// A choice where every option must be taken answers itself, so answer only when asked
const answer = (uids: string[]) => { if (s.resolving?.choice) act("me", { type: "select-target", uids }); };

function newGame() {
  s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
}

// Our main phase: Pinot Noir on VC, 4 cards in the drop zone, a Pinot Blanc in the deck
function setup(oppVc = COCYTUS) {
  newGame();
  const noir = inst(NOIR), blanc = inst(BLANC);
  me().circles = { vc: noir };
  me().drop = [inst(NIGHTMARE), inst(NIGHTMARE), inst(NIGHTMARE), inst(NIGHTMARE)];
  me().deck.push(blanc);
  s.players.bot.circles = { vc: inst(oppVc) };
  Object.assign(s, { turn: 5, turnPlayer: "me", phase: "main", step: undefined, queue: [], resume: undefined });
  refreshAwaiting(s);
  return { noir, blanc };
}

function legion(noir: CardInstance, blanc: CardInstance) {
  const back = me().drop.map((c) => c.uid);
  act("me", { type: "activate", cardUid: noir.uid, abilityIndex: legionAct() });
  answer(back);
  answer([blanc.uid]);
  return back;
}

describe("Legion", () => {
  it("returns 4 drop zone cards to the deck and puts Pinot Blanc beside Pinot Noir", () => {
    const { noir, blanc } = setup();
    const back = legion(noir, blanc);
    expect(me().mate?.uid).toBe(blanc.uid);
    expect(me().drop).toHaveLength(0);
    expect(me().deck.map((c) => c.uid)).toEqual(expect.arrayContaining(back));
    expect(me().deck.some((c) => c.uid === blanc.uid)).toBe(false);
  });

  it("attacking, the pair has both Powers (11000 + 9000); attacked, only the vanguard's; Critical is the vanguard's", () => {
    const { noir, blanc } = setup();
    legion(noir, blanc);
    expect(attackPowerOf(db, me(), "vc")).toBe(20000);
    expect(powerOf(db, me(), "vc")).toBe(11000);
    expect(criticalOf(db, me().circles.vc!)).toBe(1);
  });

  it("can't Legion when the opponent's vanguard is below grade 3, with fewer than 4 drop zone cards, or twice in a turn", () => {
    let { noir } = setup(SKELETON_KNIGHT);
    expect(usableActs(db, s).map((a) => a.uid)).not.toContain(noir.uid);

    ({ noir } = setup());
    me().drop.pop();
    refreshAwaiting(s);
    expect(usableActs(db, s).map((a) => a.uid)).not.toContain(noir.uid);

    const next = setup();
    legion(next.noir, next.blanc);
    me().mate = undefined;   // even without the mate, a second Legion this turn isn't allowed
    me().drop = [inst(NIGHTMARE), inst(NIGHTMARE), inst(NIGHTMARE), inst(NIGHTMARE)];
    refreshAwaiting(s);
    expect(usableActs(db, s).map((a) => a.uid)).not.toContain(next.noir.uid);
  });

  it("when Pinot Noir Legions, its own AUTO, Pinot Blanc in the drop zone and Pinot Gris on RC trigger", () => {
    const { noir, blanc } = setup();
    const gris = inst(GRIS), blanc2 = inst(BLANC);
    me().circles.back_left = gris;
    me().damage = [inst(NIGHTMARE)];
    const back = me().drop.map((c) => c.uid);
    me().drop.push(blanc2);
    act("me", { type: "activate", cardUid: noir.uid, abilityIndex: legionAct() });
    answer(back);
    answer([blanc.uid]);
    expect(s.queue.map((e) => e.uid).sort()).toEqual([noir.uid, blanc2.uid, gris.uid].sort());
  });

  it("Pinot Noir's AUTO is offered with an empty drop zone, since its cost (mill 3) fills it before the call", () => {
    const { noir, blanc } = setup();
    legion(noir, blanc);
    expect(me().drop).toHaveLength(0);
    const entry = s.queue.find((e) => e.uid === noir.uid)!;
    expect(blocked(db, s, entry)).toBeUndefined();
    act("me", { type: "order-queue", index: s.queue.filter((e) => e.owner === "me").indexOf(entry) });
    expect(s.resolving?.choice).toMatchObject({ kind: "cards", min: 1, max: 1 });
    expect(me().drop).toHaveLength(3);
  });

  it("striding keeps the mate: the G unit gets only the heart's Power, and the Legion goes on after the G unit returns", () => {
    const { noir, blanc } = setup();
    legion(noir, blanc);
    const g = inst(BAD_BOUNTY);
    me().gZone.push(g);
    strideOnto(db, s, "me", g.uid, []);
    expect(me().mate?.uid).toBe(blanc.uid);
    expect(attackPowerOf(db, me(), "vc")).toBe(15000 + 11000);
    returnGUnit(db, s, "me", []);
    expect(me().mate?.uid).toBe(blanc.uid);
    expect(attackPowerOf(db, me(), "vc")).toBe(20000);
  });

  it("riding onto the heart while strided ends the Legion: the mate goes to the soul", () => {
    const { noir, blanc } = setup();
    legion(noir, blanc);
    const g = inst(BAD_BOUNTY), next = inst(COCYTUS);
    me().gZone.push(g);
    me().hand.push(next);
    strideOnto(db, s, "me", g.uid, []);
    rideOnto(db, s, "me", next.uid, []);
    expect(me().mate).toBeUndefined();
    expect(me().soul.map((c) => c.uid)).toEqual(expect.arrayContaining([noir.uid, blanc.uid]));
  });

  it("riding a new vanguard puts the mate into the soul with the old vanguard", () => {
    const { noir, blanc } = setup();
    legion(noir, blanc);
    const next = inst(COCYTUS);
    me().hand.push(next);
    rideOnto(db, s, "me", next.uid, []);
    expect(me().mate).toBeUndefined();
    expect(me().soul.map((c) => c.uid)).toEqual(expect.arrayContaining([noir.uid, blanc.uid]));
  });
});
