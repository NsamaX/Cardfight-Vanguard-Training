// Moving cards: to the bottom of the deck, rear-guards into the soul or the deck, soul to drop, look at the top card, reveal until,
// retire this unit as a cost, lose an ability, and the deck limit of Mike the Shipwright
import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks, validateDeck } from "../data/decks";
import { apply, createGame, refreshAwaiting, usableActs } from "./game";
import { powerOf } from "./rules";
import { retireUnit } from "./zones";
import type { Action, CardInstance, Circle, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const NIGHT_FOG = "G-TD08/004EN", BAD_BOUNTY = "V-SS05/020EN", COCYTUS = "BT06/003EN", SPIRIT = "BT06/029EN", NIGHTMARE = "BT06/031EN";
const BALE = "G-BT08/090EN", FATAL = "G-CHB03/029EN", MALTREAT = "G-CHB03/013EN", QUINCY = "G-CHB03/050EN", SEAWALL = "G-CHB03/014EN";
const MIKE = "G-RC01/026EN", GOAUCHE = "G-BT08/009EN", THANATOS = "BT06/014EN", DEMETRIA = "G-CHB03/012EN", GINA = "G-BT08/093EN";
const STYX = "G-CHB03/055EN", HESKETH = "G-CHB03/048EN";

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const inst = (key: string, faceUp = true): CardInstance => ({ uid: "t" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
const me = () => s.players.me;
const actOf = (key: string) => db[key].abilities.findIndex((a) => a.kind === "ACT");
const answer = (uids: string[], to?: Circle) => act("me", { type: "select-target", uids, to });
const use = (uid: string) => act(s.queue.find((e) => e.uid === uid)!.owner, { type: "order-queue", index: s.queue.filter((e) => e.owner === s.queue.find((q) => q.uid === uid)!.owner).findIndex((e) => e.uid === uid) });
const faceUpG = (n: number) => Array.from({ length: n }, () => inst(BAD_BOUNTY));

// Turn 5 of `p` with our vanguard; the opponent's vanguard is grade 3; nobody has a hand
function turn(vc: string, phase: "main" | "battle" | "stride" = "main", p: PlayerId = "me") {
  s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: deck, bot: deck } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
  me().circles = { vc: inst(vc) };
  me().hand = [];
  s.players.bot.circles = { vc: inst(COCYTUS) };
  s.players.bot.hand = [];
  Object.assign(s, { turn: 5, turnPlayer: p, phase: phase === "stride" ? "ride" : phase, step: phase === "battle" ? "attack" : phase === "stride" ? "stride" : undefined, queue: [], resume: undefined });
  refreshAwaiting(s);
}

describe("to the bottom of the deck", () => {
  it("Fatal Shade: retired by Hollow, it goes to the bottom of the deck (with SB1) and calls a non-grade 1 card", () => {
    turn(NIGHT_FOG, "battle");
    const fatal = inst(FATAL), g2 = inst(SPIRIT);
    fatal.hollowed = true;
    me().circles.front_left = fatal;
    me().soul = [inst(NIGHTMARE)];
    me().gZone = faceUpG(1);
    me().drop = [g2, inst(NIGHTMARE)];
    act("me", { type: "next-phase" });   // end of turn: retired by Hollow
    use(fatal.uid);
    expect(me().deck[me().deck.length - 1].uid).toBe(fatal.uid);
    expect(s.resolving?.choice).toMatchObject({ kind: "circle" });   // the only non-grade 1 card was chosen by itself
    answer([], "front_right");
    expect(me().circles.front_right?.uid).toBe(g2.uid);
  });

  it("Bale the Ghostie: put into the drop zone from RC during a battle phase, it goes to the bottom of the deck for CC1", () => {
    turn(NIGHT_FOG, "battle");
    const bale = inst(BALE), down = inst(NIGHTMARE, false);
    me().circles.front_left = bale;
    me().damage = [down];
    retireUnit(db, s, "me", "front_left", [], { key: "reason.cost" });
    refreshAwaiting(s);
    use(bale.uid);
    expect(me().deck[me().deck.length - 1].uid).toBe(bale.uid);
    expect(me().damage[0].faceUp).toBe(true);
  });

  it("Quincy the Ghostie: CB1 and a grade 0 rear-guard to the bottom of the deck, then it calls itself to an open RC", () => {
    turn(DEMETRIA);
    const quincy = inst(QUINCY), styx = inst(STYX);
    me().drop = [quincy];
    me().circles.back_center = styx;
    me().damage = [inst(NIGHTMARE)];
    me().gZone = faceUpG(1);
    act("me", { type: "activate", cardUid: quincy.uid, abilityIndex: actOf(QUINCY) });
    expect(me().deck[me().deck.length - 1].uid).toBe(styx.uid);
    answer([], "front_left");
    expect(me().circles.front_left?.uid).toBe(quincy.uid);
  });

  it("Seawall Banshee (GB2): retired while hollowed, another Seawall Banshee goes to the bottom of the deck and it returns to hand", () => {
    turn(NIGHT_FOG, "battle");
    const seawall = inst(SEAWALL), other = inst(SEAWALL), discard = inst(NIGHTMARE);
    seawall.hollowed = true;
    me().circles.front_left = seawall;
    me().soul = [inst(NIGHTMARE)];
    me().hand = [discard];
    me().drop = [other];
    me().gZone = faceUpG(2);
    act("me", { type: "next-phase" });
    use(seawall.uid);
    expect(me().deck[me().deck.length - 1].uid).toBe(other.uid);
    expect(me().hand.map((c) => c.uid)).toContain(seawall.uid);
  });
});

describe("rear-guards and retire-self as costs", () => {
  it("Quincy the Ghostie: when our Ghostie vanguard is attacked, retire Quincy to give the vanguard Power+5000", () => {
    turn(DEMETRIA, "battle", "bot");
    const quincy = inst(QUINCY);
    me().circles.front_left = quincy;
    act("bot", { type: "attack", attacker: "vc", target: "vc" });
    use(quincy.uid);
    expect(me().circles.front_left).toBeUndefined();
    expect(powerOf(db, me(), "vc")).toBe(11000 + 5000);
  });

  it("Death Seeker, Thanatos: when its attack hits, CB1 and retire it to call a Granblue other than Thanatos", () => {
    turn(DEMETRIA, "battle");
    const thanatos = inst(THANATOS), spirit = inst(SPIRIT);
    me().circles.front_left = thanatos;
    me().damage = [inst(NIGHTMARE)];
    me().drop = [inst(THANATOS), spirit];
    s.players.bot.deck.unshift(inst(NIGHTMARE));   // no trigger on the damage check
    act("me", { type: "attack", attacker: "front_left", target: "vc" });
    act("bot", { type: "end-guard" });
    use(thanatos.uid);
    expect(s.resolving?.choice).toMatchObject({ kind: "circle" });   // only Deadly Spirit can be called
    answer([], "front_right");
    expect(me().circles.front_right?.uid).toBe(spirit.uid);
    expect(me().drop.map((c) => c.uid)).toContain(thanatos.uid);
  });

  it("Mike the Shipwright puts another Mike from RC into the soul and doubles its Power; a deck may hold 16 Mikes", () => {
    turn(DEMETRIA);
    const mike = inst(MIKE), other = inst(MIKE);
    me().circles.front_left = mike;
    me().circles.front_right = other;
    act("me", { type: "activate", cardUid: mike.uid, abilityIndex: actOf(MIKE) });
    expect(me().soul.map((c) => c.uid)).toContain(other.uid);
    expect(powerOf(db, me(), "front_left")).toBe(10000);

    const sixteen = { ...deck, main: { ...deck.main } };
    const spare = Object.keys(sixteen.main).filter((k) => k !== sixteen.starter);
    let take = 16;
    for (const k of spare) { const n = Math.min(take, sixteen.main[k]); sixteen.main[k] -= n; take -= n; if (!sixteen.main[k]) delete sixteen.main[k]; if (!take) break; }
    sixteen.main[MIKE] = 16;
    expect(validateDeck(sixteen).map((e) => e.key)).not.toContain("deck.err.copies");
  });
});

describe("soul to drop, reveal until, look at the top, lose an ability", () => {
  it("Goauche: put 2 soul cards into the drop zone, then call exactly that many cards", () => {
    turn(DEMETRIA, "stride");
    me().soul = [inst(NIGHTMARE), inst(NIGHTMARE), inst(NIGHTMARE)];
    me().damage = [inst(NIGHTMARE)];
    const g = inst(GOAUCHE, false), g2 = inst(GOAUCHE, false);
    me().gZone = [g, g2];
    me().hand = [inst(DEMETRIA)];
    act("me", { type: "stride", gUid: g.uid, discardUids: [me().hand[0].uid] });
    use(g.uid);
    const choice = () => s.resolving!.choice as { options: string[]; prompt: { key: string } };
    expect(choice().prompt.key).toBe("choice.soulBlast");
    answer([choice().options[0]]);   // SB1
    expect(choice().prompt.key).toBe("choice.soulToDrop");
    answer(choice().options.slice(0, 2));   // the 2 cards left in the soul
    expect(s.resolving?.choice).toMatchObject({ kind: "cards", min: 1, max: 1 });
    for (let i = 0; i < 2; i++) { const c = s.resolving!.choice as { options: string[] }; answer([c.options[0]]); answer([], i ? "front_right" : "front_left"); }
    expect([me().circles.front_left, me().circles.front_right].every(Boolean)).toBe(true);
    expect(s.resolving?.choice?.kind).not.toBe("cards");
  });

  it("Ghostie Leader, Demetria: on VC, SB2 (Ghost) and reveal until a grade 1; a Ghostie grade 1 goes to hand, the rest to the drop zone", () => {
    turn(COCYTUS, "main");
    const demetria = inst(DEMETRIA), g0 = inst(STYX), quincy = inst(QUINCY);
    me().hand = [demetria];
    me().soul = [inst(BALE), inst(FATAL)];
    me().deck.unshift(g0, quincy);
    Object.assign(s, { phase: "ride", step: "ride" });
    refreshAwaiting(s);
    act("me", { type: "ride", uid: demetria.uid });
    use(demetria.uid);
    answer([quincy.uid]);
    expect(me().hand.map((c) => c.uid)).toContain(quincy.uid);
    expect(me().drop.map((c) => c.uid)).toContain(g0.uid);
  });

  it("Ghostie Leader, Demetria: when a rear-guard is retired, call a lower grade Ghostie; then the ability is gone for the turn", () => {
    turn(DEMETRIA);
    const hes = inst(HESKETH), quincy = inst(QUINCY);
    me().circles.front_left = hes;
    me().drop = [quincy];
    retireUnit(db, s, "me", "front_left", [], { key: "reason.cost" });
    refreshAwaiting(s);
    const vc = me().circles.vc!.uid;
    act("me", { type: "pass-queue" });
    answer([quincy.uid]);
    answer([], "front_right");
    expect(me().circles.front_right?.uid).toBe(quincy.uid);
    retireUnit(db, s, "me", "front_right", [], { key: "reason.cost" });
    expect(s.queue.some((e) => e.uid === vc)).toBe(false);
  });

  it("Rookie Pirate, Gina looks at the top card and can put it on the bottom, then draws", () => {
    turn(DEMETRIA);
    const gina = inst(GINA), discard = inst(SPIRIT);
    me().circles.front_left = gina;
    me().hand = [discard];
    const top = me().deck[0].uid, second = me().deck[1].uid;
    act("me", { type: "activate", cardUid: gina.uid, abilityIndex: actOf(GINA) });
    act("me", { type: "choose", option: "bottom" });
    expect(me().deck[me().deck.length - 1].uid).toBe(top);
    expect(me().hand.map((c) => c.uid)).toContain(second);
  });

  it("Maltreat Shade gets Power+2000 for each of our hollowed units when it attacks", () => {
    turn(NIGHT_FOG, "battle");
    const maltreat = inst(MALTREAT), other = inst(FATAL);
    maltreat.hollowed = true;
    other.hollowed = true;
    me().circles.front_left = maltreat;
    me().circles.front_right = other;
    act("me", { type: "attack", attacker: "front_left", target: "vc" });
    expect(powerOf(db, me(), "front_left")).toBe(9000 + 4000);
  });
});
