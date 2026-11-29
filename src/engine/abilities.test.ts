import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting } from "./game";
import { powerOf, shieldOf } from "./rules";
import type { Action, CardInstance, GameState, PlayerId } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const K = {
  mist: "G-TD08/004EN", star: "G-CHB03/006EN", gun: "G-BT06/087EN", serp: "G-CHB03/026EN", bone: "G-BT06/040EN",
  lazy: "G-BT06/019EN", tommy: "V-SS10/050EN", dewey: "D-PV01/071EN", crit: "G-TD08/018EN", rampage: "D-PV01/047EN",
  gunit: "PR/0415EN", lily: "V-SS10/038EN", spout: "G-BT06/020EN",
};

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const pick = (p: PlayerId, ...uids: string[]) => act(p, { type: "select-target", uids });
const to = (p: PlayerId, circle: NonNullable<Extract<Action, { type: "select-target" }>["to"]>) => act(p, { type: "select-target", uids: [], to: circle });

function inst(key: string, faceUp = true): CardInstance {
  return { uid: "t" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] };
}

function newGame() {
  s = createGame(db, { seed: 11, firstPlayer: "me", decks: { me: deck, bot: deck } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
  // Tests in this file set up the board themselves, without the first turn's G assist
  if (s.queue.some((e) => e.key === "g-assist")) act("me", { type: "decline-queue", index: 0 });
}

// An ability waiting in the queue (name contains this word): use = activate (don't ask the cost again) / skip = don't use
function queued(p: PlayerId, word: string, key?: string) {
  expect(s.awaiting?.kind).toBe("order-queue");
  const i = s.queue.filter((e) => e.owner === p).findIndex((e) => e.label.includes(word) && (key === undefined || e.key === key));
  expect(i).toBeGreaterThanOrEqual(0);
  return i;
}
const use = (p: PlayerId, word: string, key?: string) => act(p, { type: "order-queue", index: queued(p, word, key) });
const skip = (p: PlayerId, word: string, key?: string) => act(p, { type: "decline-queue", index: queued(p, word, key) });

describe("off-turn shot combo", () => {
  function setup() {
    newGame();
    const me = s.players.me, bot = s.players.bot;
    me.circles = { vc: inst(K.mist), front_left: inst(K.gun), front_right: inst(K.serp), back_left: inst(K.bone), back_right: inst(K.lazy) };
    me.hand = [inst(K.dewey), inst(K.star), inst(K.spout)];
    me.damage = [inst(K.star), inst(K.serp), inst(K.bone), inst(K.star, false)];
    me.soul = [inst(K.bone), inst(K.bone), inst(K.bone)];
    me.drop = [inst(K.tommy), inst(K.dewey), inst(K.crit)];
    me.gZone = [inst(K.gunit), inst(K.gunit), inst(K.lily, false), inst(K.lily, false), inst(K.gunit, false)];
    bot.circles = { vc: inst(K.gunit), front_left: inst(K.lazy), front_right: inst(K.gun), back_center: inst(K.bone) };
    bot.heart = inst(K.star);
    bot.circles.vc!.rested = true;
    bot.circles.vc!.mods.push({ stat: "power", value: 7000, source: "boost", until: "battle-end" });
    bot.deck.unshift(inst(K.gun, false), inst(K.gun, false), inst(K.gun, false));
    Object.assign(s, { turn: 4, turnPlayer: "bot", phase: "battle", step: "guard",
      battle: { attacker: "vc", booster: "back_center", target: "vc", drivesLeft: 0, damageLeft: 0 } });
    refreshAwaiting(s);
  }

  it("plays the whole chain: guards, shoots the bot's rear-guard, draws, and gets CC back", () => {
    setup();
    expect(powerOf(db, s.players.bot, "vc")).toBe(33000);
    const gun = s.players.me.circles.front_left!.uid;
    const otherDewey = s.players.me.drop[1].uid;
    const botLazy = s.players.bot.circles.front_left!.uid;
    const lily = s.players.me.gZone[2].uid;

    act("me", { type: "call-g-guardian", gUid: lily, discardUid: s.players.me.hand[0].uid });
    expect(s.awaiting?.kind).toBe("order-queue");                 // Dewey + Negrolily trigger together
    use("me", "Dewey");                                           // pay the bind cost: the only other Heal in the drop is bound by itself
    expect(s.players.me.bind.map((c) => c.uid)).toContain(otherDewey);
    act("me", { type: "choose", option: "CC(1)" });
    expect(s.players.me.damage.filter((d) => d.faceUp)).toHaveLength(4);

    use("me", "Negrolily");                                     // CB1 + retire your own rear-guard
    pick("me", gun);                                              // Tommy, the only ghostie in the drop, is picked by itself
    to("me", "back_center");
    expect(shieldOf(db, s.players.me.guardian[0])).toBe(25000);

    use("me", "Night Fog");                                   // Nightrose triggers because a rear-guard went to the drop: mill 3, the retired unit is the only choice
    to("me", "front_left");

    use("me", "Skeleton Cannoneer", "0");                                  // hollow first, to get the draw
    const hand = s.players.me.hand.length;
    use("me", "Skeleton Cannoneer");                                       // CB1 shoot the bot's rear-guard
    pick("me", botLazy);
    expect(s.players.bot.circles.front_left).toBeUndefined();
    expect(s.players.me.hand).toHaveLength(hand + 1);

    expect(s.awaiting).toMatchObject({ player: "me", kind: "guard" });
    act("me", { type: "end-guard" });
    expect(s.players.me.damage).toHaveLength(4);                  // 33,000 vs 36,000, no hit
    expect(s.players.me.damage.filter((d) => d.faceUp)).toHaveLength(2);
    expect(s.players.me.circles.front_left).toMatchObject({ key: K.gun, hollowed: true });
    expect(s.players.me.circles.back_center?.key).toBe(K.tommy);
    expect(s.players.me.bind.map((c) => c.key)).toEqual([K.dewey, K.dewey]);
    expect(s.players.me.gZone.find((g) => g.uid === lily)?.faceUp).toBe(true);
    expect(s.battle).toBeUndefined();
  });

  it("choosing CC(1) with several face-down damage: asks which to flip, then continues without asking the effect again", () => {
    setup();
    for (const d of s.players.me.damage) d.faceUp = false;
    act("me", { type: "call-g-guardian", gUid: s.players.me.gZone[2].uid, discardUid: s.players.me.hand[0].uid });
    use("me", "Dewey");                                           // the only other Heal in the drop is bound by itself
    act("me", { type: "choose", option: "CC(1)" });
    expect(s.awaiting?.choice?.kind).toBe("cards");
    const chosen = s.players.me.damage[2].uid;
    pick("me", chosen);
    expect(s.players.me.damage.filter((d) => d.faceUp).map((d) => d.uid)).toEqual([chosen]);
    expect(s.awaiting?.kind).toBe("order-queue");
  });

  it("can decline a cost, and with no ability pending returns to guarding", () => {
    setup();
    act("me", { type: "call-g-guardian", gUid: s.players.me.gZone[2].uid, discardUid: s.players.me.hand[0].uid });
    skip("me", "Negrolily");
    skip("me", "Dewey");
    expect(s.awaiting).toMatchObject({ player: "me", kind: "guard" });
    expect(shieldOf(db, s.players.me.guardian[0])).toBe(15000);
  });

  it("wrong answers are rejected, and nothing else can be done while waiting for an answer", () => {
    setup();
    act("me", { type: "call-g-guardian", gUid: s.players.me.gZone[2].uid, discardUid: s.players.me.hand[0].uid });
    expect(() => act("me", { type: "end-guard" })).toThrow("err.resolveFirst");
    expect(() => skip("me", "Nightrose")).toThrow();
    use("me", "Negrolily");
    expect(() => pick("me", s.players.bot.circles.front_left!.uid)).toThrow();
  });
});

describe("hollow in the end phase", () => {
  function setup() {
    newGame();
    const me = s.players.me;
    me.circles = { vc: inst(K.gunit), front_left: inst(K.gun) };
    me.heart = inst(K.mist);
    me.circles.front_left!.hollowed = true;
    me.gZone = [inst(K.gunit), inst(K.lily, false)];
    s.players.bot.circles.vc = inst(K.mist);
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "battle", step: "attack" });
    refreshAwaiting(s);
  }

  it("the G unit returns to the G zone first, then Nightrose can call back the retired unit", () => {
    setup();
    const gun = s.players.me.circles.front_left!.uid;
    act("me", { type: "next-phase" });
    expect(s.players.me.circles.vc?.key).toBe(K.mist);            // the heart is the vanguard again
    use("me", "Night Fog");                                       // the retired unit is the only choice: picked by itself
    to("me", "front_left");
    skip("me", "Skeleton Cannoneer", "0");                                 // don't become hollowed
    // The shoot ability (CB1) is skipped automatically because there's no face-up damage to pay
    expect(s.turnPlayer).toBe("bot");
    expect(s.players.me.circles.front_left).toMatchObject({ uid: gun, hollowed: false });
  });

  it("hollowed again, retired again, and Nightrose can't be used again (1/Turn)", () => {
    setup();
    act("me", { type: "next-phase" });
    use("me", "Night Fog");
    to("me", "front_left");
    use("me", "Skeleton Cannoneer", "0");                                  // hollow again
    expect(s.turnPlayer).toBe("bot");
    expect(s.players.me.circles.front_left).toBeUndefined();
    expect(s.players.me.drop.some((c) => c.key === K.gun)).toBe(true);
  });
});

describe("pressing next with pending abilities", () => {
  it("declines all the optional ones, and the game continues", () => {
    newGame();
    const me = s.players.me;
    me.circles = { vc: inst(K.gunit), front_left: inst(K.gun) };
    me.heart = inst(K.mist);
    me.circles.front_left!.hollowed = true;
    me.gZone = [inst(K.gunit), inst(K.lily, false)];
    s.players.bot.circles.vc = inst(K.mist);
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "battle", step: "attack" });
    refreshAwaiting(s);
    act("me", { type: "next-phase" });
    expect(s.queue.map((e) => e.optional)).toEqual([true]);       // Nightrose (mill 3) waiting
    act("me", { type: "pass-queue" });
    expect(s.queue).toHaveLength(0);
    expect(s.turnPlayer).toBe("bot");
    expect(s.players.me.circles.front_left).toBeUndefined();
  });

  it("abilities triggered while the forced ones resolve are still offered (Immortal Galleon calls units that can hollow)", () => {
    newGame();
    const me = s.players.me;
    me.circles = { vc: inst(K.mist) };
    me.hand = [inst(K.star)];
    me.damage = [inst(K.bone)];
    me.gZone = [inst("G-FC04/019EN", false), ...Array.from({ length: 8 }, () => inst(K.gunit))];
    me.drop = [inst("V-SS09/129EN"), inst("G-BT06/094EN")];
    s.players.bot.circles.vc = inst(K.mist);
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "ride", step: "stride" });
    refreshAwaiting(s);
    act("me", { type: "stride", gUid: me.gZone[0].uid, discardUids: [me.hand[0].uid] });
    act("me", { type: "pass-queue" });                           // Nightrose (CB1, call 1) declined; Galleon resolves
    const [storm, mick] = s.players.me.drop.filter((c) => c.key === "V-SS09/129EN" || c.key === "G-BT06/094EN").map((c) => c.uid);
    pick("me", storm);
    to("me", "front_left");
    pick("me", mick);
    to("me", "back_center");
    if (s.awaiting?.kind === "select-target") pick("me");      // no more cards to call
    use("me", "Nightstorm", "0");
    use("me", "Mick", "0");
    pick("me", storm);                                            // Mick (hollowed, called from the drop): Power+10000
    expect(s.players.me.circles.front_left?.hollowed).toBe(true);
    expect(powerOf(db, s.players.me, "front_left")).toBe(11000 + 10000 + 10000);
  });
});

describe("other abilities", () => {
  it("Nightstorm: at the end of a battle attacking the vanguard, calls from the drop to any RC other than its own circle (can call over a unit)", () => {
    newGame();
    const me = s.players.me;
    me.circles = { vc: inst(K.mist), front_left: inst("V-SS09/129EN"), front_right: inst("G-TD08/007EN") };
    me.circles.front_left!.hollowed = true;
    me.gZone = [inst(K.gunit)];
    me.damage = [inst(K.bone)];
    me.drop = [inst(K.gun)];
    s.players.bot.circles = { vc: inst(K.mist) };
    s.players.bot.deck.unshift(inst(K.bone, false));
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "battle", step: "attack" });
    refreshAwaiting(s);
    act("me", { type: "attack", attacker: "front_left", target: "vc" });
    act("bot", { type: "end-guard" });
    use("me", "Nightstorm");
    pick("me", me.drop[0].uid);
    expect(s.awaiting?.choice).toMatchObject({ kind: "circle", options: ["front_right", "back_left", "back_center", "back_right"] });
    to("me", "front_right");
    expect(s.players.me.circles.front_right?.key).toBe(K.gun);
  });

  it("Rampage Shade: when the Nightrose vanguard attacks, goes to the soul, draws, and the vanguard gets Power+5000", () => {
    newGame();
    const me = s.players.me;
    me.circles = { vc: inst(K.mist), back_left: inst(K.rampage) };
    s.players.bot.circles.vc = inst(K.mist);
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "battle", step: "attack" });
    refreshAwaiting(s);
    const hand = me.hand.length;
    act("me", { type: "attack", attacker: "vc", target: "vc" });
    use("me", "Rampage Shade");
    expect(s.players.me.circles.back_left).toBeUndefined();
    expect(s.players.me.soul.some((c) => c.key === K.rampage)).toBe(true);
    expect(s.players.me.hand).toHaveLength(hand + 1);
    expect(powerOf(db, s.players.me, "vc")).toBe(16000);
  });

  it("Rough Seas Banshee: use ACT in the main phase, go to the soul and draw", () => {
    newGame();
    const me = s.players.me;
    me.circles = { vc: inst(K.mist), back_left: inst("G-TD08/018EN") };
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "main", step: undefined });
    refreshAwaiting(s);
    const hand = me.hand.length;
    act("me", { type: "activate", cardUid: me.circles.back_left!.uid, abilityIndex: 0 });
    expect(s.players.me.soul.some((c) => c.key === "G-TD08/018EN")).toBe(true);
    expect(s.players.me.hand).toHaveLength(hand + 1);
  });

  it("King Serpent: entering RC from the drop zone gives SC1 + CC1 automatically (no cost, no question)", () => {
    newGame();
    const me = s.players.me;
    me.circles = { vc: inst(K.mist), front_left: inst(K.serp) };
    me.damage = [inst(K.star, false)];
    me.gZone = [inst(K.gunit), inst(K.gunit)];
    s.players.bot.circles.vc = inst(K.mist);
    me.circles.front_left!.hollowed = true;
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "battle", step: "attack" });
    refreshAwaiting(s);
    const soul = me.soul.length;
    act("me", { type: "next-phase" });   // end phase: Serpent (hollow) is retired, Nightrose calls it back
    use("me", "Night Fog");
    to("me", "front_left");
    expect(s.players.me.soul).toHaveLength(soul + 1);
    expect(s.players.me.damage[0].faceUp).toBe(true);
  });
});

describe("1/turn abilities triggered by several cards at once", () => {
  it("Night Fog Nightrose: two hollowed rear-guards retired at end of turn, either one can be called back, and the other trigger is dropped", () => {
    newGame();
    const me = s.players.me;
    me.circles = { vc: inst(K.mist), front_left: inst(K.serp), front_right: inst(K.gun) };
    me.damage = [inst(K.star), inst(K.star)];
    me.gZone = [inst(K.gunit), inst(K.gunit)];
    s.players.bot.circles.vc = inst(K.mist);
    me.circles.front_left!.hollowed = true;
    me.circles.front_right!.hollowed = true;
    const serp = me.circles.front_left!.uid, gun = me.circles.front_right!.uid;
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "battle", step: "attack" });
    refreshAwaiting(s);
    act("me", { type: "next-phase" });
    use("me", "Night Fog");
    expect((s.awaiting?.choice as { options: string[] }).options).toEqual(expect.arrayContaining([serp, gun]));
    pick("me", gun);
    to("me", "front_right");
    expect(s.players.me.circles.front_right!.uid).toBe(gun);
    expect(s.queue.some((e) => e.label.includes("Night Fog"))).toBe(false);
  });
});

describe("order of simultaneous abilities", () => {
  it("striding Obadiah over Starlight Nightrose: after King Serpent (called by Nightrose) resolves, Obadiah, the last forced one, starts by itself", () => {
    newGame();
    const me = s.players.me;
    me.circles = { vc: inst(K.star) };
    me.hand = [inst(K.star)];
    me.damage = [inst(K.star), inst(K.star, false)];
    me.drop = [inst(K.serp)];
    me.gZone = [inst(Object.keys(db).find((k) => db[k].name === "Ghostie Great King, Obadiah")!, false)];
    s.players.bot.circles.vc = inst(K.star);
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "ride", step: "stride" });
    refreshAwaiting(s);
    act("me", { type: "stride", gUid: me.gZone[0].uid, discardUids: [me.hand[0].uid] });
    use("me", "Starlight");                                       // CB1, mill up to 3, call from the drop
    act("me", { type: "choose", option: "3" });                   // how many to mill
    pick("me", s.players.me.drop.find((c) => c.key === K.serp)!.uid);
    to("me", "front_left");
    const soul = s.players.me.soul.length;
    use("me", "King Serpent");
    pick("me", s.players.me.damage.find((c) => !c.faceUp)!.uid);  // CC1: choose which face-down damage card to turn up
    expect(s.players.me.soul).toHaveLength(soul + 1);             // SC1 + CC1 done
    expect(s.queue).toHaveLength(0);
    expect(s.resolving?.label).toContain("Obadiah");
  });

  it("Negrolazy calls Mick the Ghostie and Family from the drop: hollow first, then the power effect resolves", () => {
    newGame();
    const me = s.players.me;
    me.circles = { vc: inst(K.mist), front_left: inst(K.gun) };
    me.hand = [inst(K.lazy)];
    me.damage = [inst(K.star)];
    me.soul = [inst(K.bone)];
    me.drop = [inst("G-BT06/094EN")];
    me.gZone = [inst(K.gunit)];
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "main", step: undefined });
    refreshAwaiting(s);
    act("me", { type: "call", uid: me.hand[0].uid, to: "back_left" });
    skip("me", "Negrolazy", "0");                                // don't hollow Lazy
    use("me", "Negrolazy");                                      // CB1 + SB1 call Mick from the drop
    pick("me", s.players.me.drop.find((c) => c.key === "G-BT06/094EN")!.uid);
    to("me", "back_right");
    expect(s.queue.map((e) => e.label)).toEqual(["Mick the Ghostie and Family [AUTO 1]", "Mick the Ghostie and Family [AUTO 2]"]);   // told apart
    use("me", "Mick", "0");                                        // hollow first
    expect(s.awaiting?.choice?.kind).toBe("cards");               // the forced power effect left over starts by itself
    pick("me", s.players.me.circles.front_left!.uid);
    expect(powerOf(db, s.players.me, "front_left")).toBe(db[K.gun].power! + 10000);
  });

  it("Negrobone boosting a rear-guard (GB1, Nightrose vanguard): at battle end retires the boosted unit and calls from the drop", () => {
    newGame();
    const me = s.players.me;
    me.circles = { vc: inst(K.mist), front_left: inst(K.gun), back_left: inst(K.bone) };
    me.damage = [inst(K.star)];
    me.drop = [inst(K.lazy)];
    me.gZone = [inst(K.gunit)];
    s.players.bot.circles = { vc: inst(K.mist) };
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "battle", step: "attack" });
    refreshAwaiting(s);
    const gun = me.circles.front_left!.uid;
    act("me", { type: "attack", attacker: "front_left", target: "vc", booster: "back_left" });
    act("bot", { type: "end-guard" });
    while (s.awaiting?.kind === "trigger-target") act(s.awaiting.player, { type: "trigger-target", powerTo: "vc", extraTo: "vc" });
    use("me", "Negrobone");
    pick("me", s.players.me.drop.find((c) => c.key === K.lazy)!.uid);
    to("me", "front_left");
    expect(s.players.me.drop.some((c) => c.uid === gun)).toBe(true);
    expect(s.players.me.circles.front_left?.key).toBe(K.lazy);
  });

  it("Mick retired by Negrobone and called back by the same effect: its \"return to the deck\" leaves the new Mick on the circle", () => {
    newGame();
    const me = s.players.me;
    const mick = inst("G-BT06/094EN");
    mick.grants = [{ kind: "AUTO", timing: "retired(self, from=RC)", effect: ["return-to-deck(self)"] }];
    me.circles = { vc: inst(K.mist), front_left: mick, back_left: inst(K.bone) };
    me.damage = [inst(K.star)];
    me.gZone = [inst(K.gunit)];
    s.players.bot.circles = { vc: inst(K.mist) };
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "battle", step: "attack" });
    refreshAwaiting(s);
    act("me", { type: "attack", attacker: "front_left", target: "vc", booster: "back_left" });
    act("bot", { type: "end-guard" });
    while (s.awaiting?.kind === "trigger-target") act(s.awaiting.player, { type: "trigger-target", powerTo: "vc", extraTo: "vc" });
    use("me", "Negrobone");
    pick("me", mick.uid);                                         // the Mick it just retired, back from the drop
    to("me", "front_left");
    use("me", "Mick", s.queue.find((e) => e.ability.effect[0] === "return-to-deck(self)")!.key);
    expect(s.players.me.circles.front_left?.uid).toBe(mick.uid);
    expect(s.players.me.deck.some((c) => c.uid === mick.uid)).toBe(false);
  });
});
