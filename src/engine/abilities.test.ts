import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting } from "./game";
import { powerOf, shieldOf } from "./rules";
import { moveCard, placeOnRC, takeForCircle } from "./zones";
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
  it("striding Obadiah over Starlight Nightrose: Obadiah and King Serpent (called by Nightrose) didn't trigger together, so they start by themselves in that order", () => {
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
    expect(s.resolving?.label).toContain("Obadiah");
    expect(s.queue.map((e) => e.label).join()).toContain("King Serpent");   // waits until Obadiah is done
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

  it("a forced ability that triggered on its own resolves by itself: Bale called by Negrolazy's AUTO 2 doesn't wait beside Negrolazy's Hollow", () => {
    newGame();
    const me = s.players.me;
    const bale = "G-BT08/090EN";
    me.circles = { vc: inst(K.mist) };
    me.hand = [inst(K.lazy)];
    me.damage = [inst(K.star)];
    me.soul = [inst(K.bone)];
    me.drop = [inst(bale)];
    me.gZone = [inst(K.gunit)];
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "main", step: undefined });
    refreshAwaiting(s);
    act("me", { type: "call", uid: me.hand[0].uid, to: "front_left" });
    expect(s.queue.filter((e) => e.owner === "me")).toHaveLength(2);   // Hollow and AUTO 2 triggered together: the player picks
    use("me", "Negrolazy", "1");
    pick("me", s.players.me.drop.find((c) => c.key === bale)!.uid);
    to("me", "back_left");
    expect(s.queue.map((e) => e.label)).toEqual(["Witch Doctor of Languor, Negrolazy [AUTO 1]"]);   // only the Hollow still waits
    expect(powerOf(db, s.players.me, "back_left")).toBe(db[bale].power! + 2000);                  // Bale's GB1 +2000 already resolved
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
    while (s.awaiting?.kind === "order-queue") use("me", "Mick");   // the return to the deck resolved by itself (it triggered alone)
    expect(s.players.me.circles.front_left?.uid).toBe(mick.uid);
    expect(s.players.me.deck.some((c) => c.uid === mick.uid)).toBe(false);
  });
});

describe("a card that changes zone is a new card", () => {
  const TEST = "TEST/NEW-CARD", PLAIN = "TEST/PLAIN";
  const power = (u: CardInstance) => u.mods.filter((m) => m.stat === "power").reduce((n, m) => n + m.value, 0);
  // Leave the field and come back on the same circle (e.g. retired, then called again from the drop zone)
  const leaveAndReturn = (u: CardInstance) => {
    moveCard(db, s, u.uid, "drop");
    const { inst: back, from } = takeForCircle(s, u.uid);
    placeOnRC(db, s, "me", back, "front_left", from, []);
  };

  it("an ability still waiting for the old card doesn't give the new one Power", () => {
    newGame();
    db[TEST] = { ...db[K.gun], key: TEST, abilities: [{ kind: "AUTO", timing: "attack(self)", effect: ["power(+5000, self, until=turn-end)"] }] };
    const u = inst(TEST);
    s.players.me.circles.front_left = u;
    const ab = db[TEST].abilities[0];
    s.queue.push({ owner: "me", uid: u.uid, key: "0", ability: ab, label: "test [AUTO]", optional: false, gen: 0 },
      { owner: "me", uid: u.uid, key: "0", ability: ab, label: "test [AUTO]", optional: true, gen: 0 });
    leaveAndReturn(u);
    refreshAwaiting(s);
    act("me", { type: "order-queue", index: 0 });
    expect(power(s.players.me.circles.front_left!)).toBe(0);
    delete db[TEST];
  });

  it("a delayed step about the called units doesn't follow one that left and was called again", () => {
    newGame();
    db[TEST] = { ...db[K.gun], key: TEST, abilities: [{ kind: "ACT", zone: "VC", effect: ["call(drop→RC, n≤1)", "power(+5000, called, until=turn-end)", "retire(own, target=called, at=turn-end)"] }] };
    const me = s.players.me;
    me.circles = { vc: inst(TEST) };
    db[PLAIN] = { ...db[K.gun], key: PLAIN, abilities: [] };
    const card = inst(PLAIN);
    me.drop = [card];
    s.phase = "main";
    refreshAwaiting(s);
    act("me", { type: "activate", cardUid: me.circles.vc!.uid, abilityIndex: 0 });
    const front = () => s.players.me.circles.front_left;
    pick("me", card.uid);
    to("me", "front_left");
    expect(power(front()!)).toBe(5000);
    leaveAndReturn(front()!);
    expect(power(front()!)).toBe(0);
    for (let i = 0; i < 5 && s.turnPlayer === "me"; i++) act("me", { type: "next-phase" });
    expect(s.turnPlayer).toBe("bot");
    expect(front()?.uid).toBe(card.uid);   // still on the field: the delayed retire was about the old card
    delete db[TEST];
    delete db[PLAIN];
  });
});

describe("call", () => {
  const TEST = "TEST/NEW-CARD", PLAIN = "TEST/PLAIN";

  // Negronora-like: "choose two cards of different grades from your drop zone, and you may call them to (GC)"
  function gcCall(dropKeys: string[]) {
    newGame();
    db[TEST] = { ...db[K.gun], key: TEST, abilities: [{ kind: "ACT", zone: "VC", effect: ["call(drop→GC, n=2, filter=different-grades)"] }] };
    const me = s.players.me;
    me.circles = { vc: inst(TEST) };
    me.drop = dropKeys.map((k) => inst(k));
    s.phase = "main";
    refreshAwaiting(s);
    act("me", { type: "activate", cardUid: me.circles.vc!.uid, abilityIndex: 0 });
    return me.drop;
  }

  it("n=2 to the guardian circle: both or none, not one", () => {
    const drop = gcCall([K.bone, K.gun, K.bone]);
    expect(() => pick("me", drop[0].uid)).toThrow("err.callAllOrNone");
    pick("me", drop[0].uid, drop[1].uid);
    expect(s.players.me.guardian.map((c) => c.uid)).toEqual([drop[0].uid, drop[1].uid]);
    delete db[TEST];
  });

  it("n=2 to the guardian circle with only one grade in the drop zone: one card may be called", () => {
    const drop = gcCall([K.bone, K.bone]);
    pick("me", drop[0].uid);
    expect(s.players.me.guardian.map((c) => c.uid)).toEqual([drop[0].uid]);
    delete db[TEST];
  });
  const power = (u: CardInstance) => u.mods.filter((m) => m.stat === "power").reduce((n, m) => n + m.value, 0);

  it("up to the number of rear-guards counts them once, before the first call", () => {
    newGame();
    db[TEST] = { ...db[K.gun], key: TEST, abilities: [{ kind: "ACT", zone: "VC", effect: ["call(drop→RC, n≤rc-count, to=different)"] }] };
    db[PLAIN] = { ...db[K.gun], key: PLAIN, abilities: [] };
    const me = s.players.me;
    me.circles = { vc: inst(TEST), front_left: inst(PLAIN), back_left: inst(PLAIN) };
    const drop = [inst(PLAIN), inst(PLAIN), inst(PLAIN)];
    me.drop = [...drop];
    s.phase = "main";
    refreshAwaiting(s);
    act("me", { type: "activate", cardUid: me.circles.vc!.uid, abilityIndex: 0 });
    pick("me", drop[0].uid);
    to("me", "front_right");
    pick("me", drop[1].uid);
    to("me", "back_center");
    expect(s.awaiting?.choice).toBeUndefined();
    expect(s.players.me.drop.map((c) => c.uid)).toEqual([drop[2].uid]);
    delete db[TEST];
    delete db[PLAIN];
  });

  it("a card called over by the same call is in the drop zone again and may be called again, and gets the effect once", () => {
    newGame();
    db[TEST] = { ...db[K.gun], key: TEST, abilities: [{ kind: "ACT", zone: "VC", effect: ["call(drop→RC, n≤3)", "power(+5000, called, until=turn-end)"] }] };
    db[PLAIN] = { ...db[K.gun], key: PLAIN, abilities: [] };
    const me = s.players.me;
    me.circles = { vc: inst(TEST) };
    const [a, b] = [inst(PLAIN), inst(PLAIN)];
    me.drop = [a, b];
    s.phase = "main";
    refreshAwaiting(s);
    act("me", { type: "activate", cardUid: me.circles.vc!.uid, abilityIndex: 0 });
    pick("me", a.uid);
    to("me", "front_left");
    pick("me", b.uid);
    to("me", "front_left");                                   // over a: a goes back to the drop zone
    const c = s.awaiting?.choice;
    expect(c?.kind === "cards" && c.options).toContain(a.uid);
    pick("me", a.uid);
    to("me", "back_center");
    expect(s.players.me.circles.front_left?.uid).toBe(b.uid);
    expect(s.players.me.circles.back_center?.uid).toBe(a.uid);
    expect(power(s.players.me.circles.front_left!)).toBe(5000);
    expect(power(s.players.me.circles.back_center!)).toBe(5000);
    delete db[TEST];
    delete db[PLAIN];
  });
});

describe("Forerunner", () => {
  // Our ride step on turn 3 with this grade 0 on VC; the rider is Negrobone (Granblue, grade 1)
  function rideOver(starter: string) {
    newGame();
    const vc = inst(starter);
    s.players.me.circles = { vc };
    const rider = inst(K.bone);
    s.players.me.hand.push(rider);
    Object.assign(s, { turn: 3, turnPlayer: "me", phase: "ride", step: "ride" });
    refreshAwaiting(s);
    act("me", { type: "ride", uid: rider.uid });
    return s.queue.some((e) => e.uid === vc.uid);
  }

  it("triggers when a unit of the same clan rides it", () => {
    expect(rideOver("G-BT08/093EN")).toBe(true);   // Rookie Pirate, Gina (Granblue)
  });

  it("doesn't trigger when a unit of another clan rides it", () => {
    expect(rideOver("G-BT14/071EN")).toBe(false);   // Regalia of Dawn, Daylight Angel (Genesis)
  });
});
