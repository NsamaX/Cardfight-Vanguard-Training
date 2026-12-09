import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { apply, createGame, refreshAwaiting } from "../engine/game";
import { shieldOf } from "../engine/rules";
import type { CardInstance, GameState } from "../engine/types";
import { playGame } from "./arena";
import { VanguardBot } from "./index";
import { estimateDefense, nextTurnNeed } from "./intel";
import { lethalGap, policy, rankedCalls, rearGuardTargetRank, recallable, rideAction, triggerDist } from "./policy";
import { strideReserve, strideScore, vcAbilityCount } from "./knowledge";
import { attachPools, deckOdds, determinize, guessDeck, HIDDEN, viewFor, withHidden } from "./view";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const decks = { me: deck, bot: deck };

describe("what the bot sees", () => {
  it("hides the opponent's hand and deck, then fills them randomly to match the deck list", () => {
    const s = createGame(db, { seed: 7, decks, firstPlayer: "me" });
    const v = viewFor(s, "bot");
    expect(v.players.me.hand.every((c) => c.key === HIDDEN)).toBe(true);
    expect(v.players.bot.hand.every((c) => c.key !== HIDDEN)).toBe(true);
    expect(v.players.bot.deck.every((c) => c.key === HIDDEN)).toBe(true);
    expect(v.rngState).toBe(0);
    const d = determinize(withHidden(db), v, decks, 123);
    const count = (st: GameState) => {
      const m = new Map<string, number>();
      for (const ps of Object.values(st.players)) for (const c of [...ps.hand, ...ps.deck, ps.circles.vc!]) m.set(c.key, (m.get(c.key) ?? 0) + 1);
      return m;
    };
    expect(count(d)).toEqual(count(s));
    expect(d.players.bot.hand.map((c) => c.key)).toEqual(s.players.bot.hand.map((c) => c.key));
  });
});

describe("guard decisions", () => {
  const inst = (s: GameState, key: string, faceUp = true): CardInstance =>
    ({ uid: "t" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
  const MIST = "G-TD08/004EN", ROOK = "G-TD08/007EN", BONE = "G-BT06/040EN", MICK = "G-BT06/094EN", LAZY = "G-BT06/019EN", SPOUT = "G-BT06/020EN";

  // The bot is attacked by a 21,000 vanguard (bot vanguard 11,000), with 25,000 total Shield in hand
  function attacked(damage: number, target: "vc" | "front_left" = "vc", hand = [MICK, MICK, LAZY]) {
    const s = createGame(db, { seed: 3, decks, firstPlayer: "me" });
    s.players.me.circles = { vc: inst(s, MIST), back_center: inst(s, BONE) };
    s.players.me.circles.vc!.mods.push({ stat: "power", value: 10000, source: "boost", until: "battle-end" });
    s.players.bot.circles = { vc: inst(s, MIST), front_left: inst(s, ROOK) };
    s.players.bot.hand = hand.map((k) => inst(s, k));
    s.players.bot.damage = Array.from({ length: damage }, () => inst(s, BONE));
    Object.assign(s, { turn: 5, turnPlayer: "me", phase: "battle", step: "guard", mulliganDone: ["me", "bot"],
      battle: { attacker: "vc", booster: "back_center", target, drivesLeft: 0, damageLeft: 0 } });
    refreshAwaiting(s);
    return s;
  }
  const bot = new VanguardBot(db, "normal", decks, 1);

  it("damage 5, vanguard attacked: guards enough to survive a trigger, never lets itself lose", async () => {
    const s = attacked(5);
    const a = await bot.decide(s, s.awaiting!);
    expect(a.type).toBe("guard");
    const r = apply(db, s, "bot", a).state;
    const shield = r.players.bot.guardian.reduce((n, g) => n + shieldOf(db, g), 0);
    expect(11000 + shield).toBeGreaterThan(21000 + 5000);   // holds even if 1 trigger is revealed
  });

  it("damage 5 with a sentinel: uses the sentinel (2 cards) instead of guarding with 3 cards", async () => {
    const s = attacked(5, "vc", [MICK, MICK, LAZY, SPOUT, BONE]);
    s.players.me.circles.vc!.mods.push({ stat: "power", value: 10000, source: "effect", until: "battle-end" });
    const a = await bot.decide(s, s.awaiting!);
    expect(a).toMatchObject({ type: "guard", uids: [s.players.bot.hand[3].uid] });
  });

  it("damage 3: takes the vanguard's hit; damage 4: guards a vanguard with a drive check", async () => {
    const s3 = attacked(3);
    expect((await bot.decide(s3, s3.awaiting!)).type).toBe("end-guard");
    const s4 = attacked(4);
    expect((await bot.decide(s4, s4.awaiting!)).type).toBe("guard");
  });

  it("Critical 0 attack: never guarded, even at damage 5", async () => {
    const s = attacked(5);
    s.players.me.circles.vc!.mods.push({ stat: "critical", value: -1, source: "effect", until: "battle-end" });
    expect((await bot.decide(s, s.awaiting!)).type).toBe("end-guard");
  });

  it("intercepts only with a unit the deck can call back from outside the hand", () => {
    const s = attacked(5);
    const rook = s.players.bot.circles.front_left!;
    s.players.bot.deck = [inst(s, "G-TD08/014EN")];            // Grenache: call(self→RC) only, nothing calls Negrorook back
    Object.assign(s.players.bot, { hand: [], drop: [], soul: [], damage: [], gZone: [], circles: { front_left: rook } });
    expect(recallable(db, s, "bot", rook)).toBe(false);
    s.players.bot.drop = [inst(s, BONE)];                       // Negrobone: call(drop→RC, filter=has-hollow)
    expect(recallable(db, s, "bot", rook)).toBe(true);
  });

  it("a unit the deck can't call back still intercepts when the hit would lose the game (Genesis, damage 5, empty hand)", async () => {
    const genesis = presetDecks.find((d) => d.id === "regalia-minerva")!;
    const s = createGame(db, { seed: 3, decks: { me: deck, bot: genesis }, firstPlayer: "me" });
    s.players.me.circles = { vc: inst(s, MIST), front_right: inst(s, MIST) };
    s.players.bot.circles = { vc: inst(s, "G-BT08/014EN"), front_left: inst(s, "EB12/012EN") };   // Verthandi, Norn (intercept)
    s.players.bot.hand = [];
    s.players.bot.damage = Array.from({ length: 5 }, () => inst(s, BONE));
    Object.assign(s, { turn: 7, turnPlayer: "me", phase: "battle", step: "guard", mulliganDone: ["me", "bot"],
      battle: { attacker: "front_right", target: "vc", drivesLeft: 0, damageLeft: 0 } });
    refreshAwaiting(s);
    const g = new VanguardBot(db, "normal", { me: deck, bot: genesis }, 1);
    expect(await g.decide(s, s.awaiting!)).toMatchObject({ type: "guard", intercept: ["front_left"] });
    s.players.bot.damage.pop();                                    // damage 4: not lethal, Norn can't be called back, so it stays
    expect((await g.decide(s, s.awaiting!)).type).toBe("end-guard");
  });

  it("damage 5: guards the vanguard with fewer cards to keep enough for a later attack that would lose the game", async () => {
    const s = attacked(5);
    s.players.me.circles.front_left = inst(s, MIST);               // 11,000 vanguard-sized rear-guard still to attack: needs 5,000
    delete s.players.bot.circles.front_left;
    const a = await bot.decide(s, s.awaiting!);
    expect(a.type).toBe("guard");
    const r = apply(db, s, "bot", a).state;
    expect(r.players.bot.hand.reduce((n, h) => n + shieldOf(db, h), 0)).toBeGreaterThanOrEqual(5000);
  });

  it("damage 1, rear-guard attacks a rear-guard: spends no guard cards", async () => {
    const s = attacked(1, "front_left");
    expect((await bot.decide(s, s.awaiting!)).type).toBe("end-guard");
  });
});

describe("no wasted plays (from a real game, seed 621023972)", () => {
  const inst = (s: GameState, key: string, faceUp = true): CardInstance =>
    ({ uid: "t" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
  const MIST = "G-TD08/004EN", STORM = "V-SS09/129EN", GUNIT = "PR/0415EN", BONE = "G-BT06/040EN", MICK = "G-BT06/094EN", TOMMY = "V-SS10/050EN", STAR = "G-CHB03/006EN", DEWEY = "D-PV01/071EN";
  const bot = new VanguardBot(db, "normal", decks, 1);

  it("Nightstorm at battle end: no card in the drop zone to call, doesn't pay CB", async () => {
    const battleEnd = (drop: string[]) => {
      let s = createGame(db, { seed: 3, decks, firstPlayer: "bot" });
      s.players.bot.circles = { vc: inst(s, MIST), front_left: inst(s, STORM) };
      s.players.bot.circles.front_left!.hollowed = true;
      s.players.bot.gZone = [inst(s, GUNIT)];
      s.players.bot.damage = [inst(s, BONE)];
      s.players.bot.drop = drop.map((k) => inst(s, k));
      s.players.me.circles = { vc: inst(s, MIST) };
      s.players.me.deck.unshift(inst(s, BONE, false));
      Object.assign(s, { turn: 4, turnPlayer: "bot", phase: "battle", step: "attack", mulliganDone: ["me", "bot"] });
      refreshAwaiting(s);
      s = apply(db, s, "bot", { type: "attack", attacker: "front_left", target: "vc" }).state;
      return apply(db, s, "me", { type: "end-guard" }).state;
    };
    const empty = battleEnd([]);                                            // nothing to call: offered (the cost may be paid anyway), the bot declines
    expect(empty.awaiting?.kind).toBe("order-queue");
    expect((await bot.decide(empty, empty.awaiting!)).type).toBe("decline-queue");
    const s = battleEnd([BONE]);                                            // Negrobone available to call: use it
    expect(s.awaiting?.kind).toBe("order-queue");
    expect((await bot.decide(s, s.awaiting!)).type).toBe("order-queue");
  });

  it("damage 4: doesn't guard a rear-guard if what's left can't guard the vanguard still to attack and that hit would lose", async () => {
    const s = createGame(db, { seed: 3, decks, firstPlayer: "me" });
    s.players.me.circles = { vc: inst(s, GUNIT), front_left: inst(s, STAR), back_left: inst(s, BONE) };
    s.players.me.heart = inst(s, MIST);
    s.players.me.circles.vc!.mods.push({ stat: "critical", value: 1, source: "effect", until: "turn-end" }, { stat: "power", value: 10000, source: "effect", until: "turn-end" });
    s.players.me.circles.front_left!.rested = true;
    s.players.me.circles.back_left!.rested = true;
    s.players.bot.circles = { vc: inst(s, "PR/0373EN") };
    s.players.bot.hand = [MICK, MICK, TOMMY].map((k) => inst(s, k));
    s.players.bot.damage = Array.from({ length: 4 }, () => inst(s, BONE));
    Object.assign(s, { turn: 7, turnPlayer: "me", phase: "battle", step: "guard", mulliganDone: ["me", "bot"],
      battle: { attacker: "front_left", booster: "back_left", target: "vc", drivesLeft: 0, damageLeft: 0 } });
    s.players.me.circles.front_left!.mods.push({ stat: "power", value: 7000, source: "boost", until: "battle-end" });
    refreshAwaiting(s);
    expect((await bot.decide(s, s.awaiting!)).type).toBe("end-guard");    // take it to damage 5, keep 25,000 to guard the 36,000 Critical 2 vanguard
  });

  it("Necronora calls to GC only cards that have Shield", async () => {
    let s = createGame(db, { seed: 3, decks, firstPlayer: "me" });
    s.players.me.circles = { vc: inst(s, GUNIT) };
    s.players.me.heart = inst(s, MIST);
    s.players.bot.circles = { vc: inst(s, MIST) };
    s.players.bot.hand = [inst(s, DEWEY)];
    s.players.bot.gZone = [inst(s, GUNIT), inst(s, "V-SS10/036EN", false), inst(s, "V-SS10/036EN", false)];   // GB1
    s.players.bot.soul = [inst(s, BONE)];
    s.players.bot.drop = [inst(s, STORM), inst(s, "G-BT06/019EN"), inst(s, "G-TD08/018EN")];
    s.players.bot.damage = Array.from({ length: 4 }, () => inst(s, BONE));
    Object.assign(s, { turn: 7, turnPlayer: "me", phase: "battle", step: "guard", mulliganDone: ["me", "bot"],
      battle: { attacker: "vc", target: "vc", drivesLeft: 0, damageLeft: 0 } });
    refreshAwaiting(s);
    // Vanguard 26,000 vs 11,000, damage 4: Necronora 15,000 + Dewey 15,000 (D-PV01 print) + Negrolazy 5,000 from the drop; never Nightstorm (Shield 0)
    for (let i = 0; i < 20 && s.awaiting?.player === "bot" && !(s.awaiting.kind === "guard" && s.players.bot.guardian.length); i++) {
      s = apply(db, s, "bot", await bot.decide(s, s.awaiting!)).state;
    }
    const gc = s.players.bot.guardian.map((g) => g.key);
    expect(gc).toContain("V-SS10/036EN");
    expect(gc).toContain("G-BT06/019EN");
    expect(gc).not.toContain(STORM);
  });
});

describe("bot formulas", () => {
  const inst = (s: GameState, key: string, faceUp = true): CardInstance =>
    ({ uid: "t" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] });

  it("trigger odds count draws without replacement (hypergeometric)", () => {
    expect(triggerDist(10, 5, 1)).toEqual([0.5, 0.5]);
    const d = triggerDist(10, 5, 2);
    expect(d[2]).toBeCloseTo((5 / 10) * (4 / 9));
    expect(d.reduce((n, x) => n + x, 0)).toBeCloseTo(1);
  });

  it("counts triggers left in the opponent's deck from cards already revealed (the deck itself is hidden)", () => {
    const s = createGame(db, { seed: 3, decks, firstPlayer: "me" });
    const me = s.players.me;
    const trig = me.deck.filter((c) => db[c.key].trigger).slice(0, 8);
    me.deck = me.deck.filter((c) => !trig.includes(c));
    me.damage.push(...trig.slice(0, 5));
    me.drop.push(...trig.slice(5));
    const v = viewFor(s, "bot");
    attachPools(withHidden(db), v, decks);
    const odds = deckOdds(withHidden(db), v, "me");
    const unseen = me.deck.length + me.hand.length;
    const left = [...me.deck, ...me.hand].filter((c) => db[c.key].trigger).length;
    expect(odds.count((c) => !!c.trigger)).toBeCloseTo(left * me.deck.length / unseen);
    expect(left).toBe(16 - 8);
  });
});

describe("pro formulas: read the opponent and plan the whole turn", () => {
  const inst = (s: GameState, key: string, faceUp = true): CardInstance =>
    ({ uid: "t" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
  const MIST = "G-TD08/004EN", GUNIT = "PR/0415EN", BONE = "G-BT06/040EN", MICK = "G-BT06/094EN";
  const xdb = withHidden(db);

  // Bot's turn in the battle phase: bot has a G vanguard (26,000) + the given front row; opponent (me) at damage dmg with the given hand
  function battle(dmg: number, hand: string[], front: Record<string, string> = {}) {
    const s = createGame(db, { seed: 3, decks, firstPlayer: "me" });
    s.players.bot.circles = { vc: inst(s, GUNIT), ...Object.fromEntries(Object.entries(front).map(([c, k]) => [c, inst(s, k)])) };
    s.players.bot.heart = inst(s, MIST);
    s.players.me.circles = { vc: inst(s, MIST) };
    s.players.me.hand = hand.map((k) => inst(s, k));
    s.players.me.damage = Array.from({ length: dmg }, () => inst(s, BONE));
    Object.assign(s, { turn: 6, turnPlayer: "bot", phase: "battle", step: "attack", mulliganDone: ["me", "bot"] });
    refreshAwaiting(s);
    return s;
  }
  const known = (s: GameState) => { const v = viewFor(s, "bot", new Set(s.players.me.hand.map((c) => c.uid))); attachPools(xdb, v, decks); return v; };

  it("estimates the opponent's defense: known hand cards use real values, unknown ones use the average of cards not yet seen", () => {
    const s = battle(3, [MICK, MICK, BONE]);
    expect(estimateDefense(xdb, known(s), "me").shield).toBe(25000);
    const v = viewFor(s, "bot");
    attachPools(xdb, v, decks);
    const e = estimateDefense(xdb, v, "me");
    expect(e.shield).toBeGreaterThan(5000);
    expect(e.shield).toBeLessThan(30000);
  });

  it("lethal: damage 5 with an empty hand = can kill / hand with enough Shield for every attack = can't kill", () => {
    const swings = [{ attacker: "vc" as const, power: 26000, crit: 1 }, { attacker: "front_left" as const, power: 21000, crit: 1 }];
    expect(lethalGap(xdb, known(battle(5, [])), "bot", swings)).toBeGreaterThan(0);
    expect(lethalGap(xdb, known(battle(5, [MICK, MICK, MICK, MICK])), "bot", swings)).toBeLessThanOrEqual(0);
  });

  it("target choice: if the vanguard can't be hit, attack a rear-guard that can", () => {
    const s = battle(2, [], { front_left: BONE });
    s.players.bot.circles.vc!.rested = true;
    s.players.me.circles.front_right = inst(s, BONE);   // 7,000 can be hit (vanguard 11,000 can't)
    expect(policy(xdb, known(s), "bot")).toMatchObject({ type: "attack", attacker: "front_left", target: "front_right" });
  });

  it("target choice: the vanguard whenever the attack can hit it, even with a rear-guard that gives more attacks", () => {
    const s = battle(2, [], { front_left: "V-SS09/129EN" });
    s.players.bot.circles.vc!.rested = true;
    s.players.me.circles.front_right = inst(s, "V-SS09/129EN");
    expect(policy(xdb, known(s), "bot")).toMatchObject({ type: "attack", attacker: "front_left", target: "vc" });
  });

  it("no rear-guard it can hit and the vanguard is out of reach: doesn't attack", () => {
    const s = battle(2, [], { front_left: BONE });
    s.players.bot.circles.vc!.rested = true;
    expect(policy(xdb, known(s), "bot")).toEqual({ type: "next-phase" });
  });

  it("out of reach but its battle-end ability (Nightstorm calls King Serpent from the drop) pays off: attacks the vanguard", () => {
    const at = (drop: string[]) => {
      const s = battle(2, [], { front_left: "V-SS09/129EN" });
      const b = s.players.bot;
      b.circles.vc!.rested = true;
      b.circles.front_left!.hollowed = true;
      b.gZone = [inst(s, GUNIT)];                                                    // GB1
      b.damage = [inst(s, BONE)];                                                    // CB1
      b.drop = drop.map((k) => inst(s, k));
      s.players.me.circles.vc!.mods.push({ stat: "power", value: 5000, source: "effect", until: "turn-end" });   // 16,000 > 11,000
      return policy(xdb, known(s), "bot");
    };
    expect(at(["G-CHB03/026EN"])).toMatchObject({ type: "attack", attacker: "front_left", target: "vc" });
    expect(at([])).toEqual({ type: "next-phase" });
  });

  it("rear-guard target order: gives more attacks (call/stand), then intercept, then higher grade", () => {
    const rank = (key: string) => rearGuardTargetRank(db, { uid: "x", key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
    const NIGHTSTORM = "V-SS09/129EN", NEGROROOK = "G-TD08/007EN", BANSHEE = "G-RC01/042EN";
    expect(rank(NIGHTSTORM)).toBeGreaterThan(rank(NEGROROOK));
    expect(rank(NEGROROOK)).toBeGreaterThan(rank(BANSHEE));
  });

  it("opponent's next-turn attack strength: at damage 5, keep Shield to guard the vanguard that will stride", () => {
    const s = battle(0, []);
    s.players.bot.damage = Array.from({ length: 5 }, () => inst(s, BONE));
    s.players.bot.circles = { vc: inst(s, MIST) };
    s.players.bot.heart = undefined;
    s.players.me.gZone = [inst(s, GUNIT, false)];
    expect(nextTurnNeed(xdb, s, "bot")).toBeGreaterThanOrEqual(15000);
  });

  it("opponent reveals a card from hand: the bot remembers it, so its randomized hand always keeps that card", () => {
    const s = battle(2, [MICK, MICK, "G-TD08/004EN"]);
    const shown = s.players.me.hand[2];
    const bot = new VanguardBot(db, "hard", decks, 1);
    bot.observe([{ code: "reveal", player: "me", cardUid: shown.uid, text: { key: "log.reveal" } } as never]);
    const v = viewFor(s, "bot", (bot as unknown as { seen: Set<string> }).seen);
    attachPools(xdb, v, decks);
    for (let seed = 1; seed <= 20; seed++) {
      expect(determinize(xdb, v, decks, seed).players.me.hand.find((c) => c.uid === shown.uid)?.key).toBe("G-TD08/004EN");
    }
  });
});

describe("levels", () => {
  it("Normal doesn't know the opponent's decklist: unknown opponent cards come from its own deck's list or cards it has seen", () => {
    const genesis = presetDecks.find((d) => d.id === "regalia-minerva")!;
    const s = createGame(db, { seed: 2, decks: { me: genesis, bot: deck }, firstPlayer: "me" });
    const xdb = withHidden(db);
    const v = viewFor(s, "bot");
    const guess = guessDeck(xdb, v, "me", deck);
    const allowed = new Set([...Object.keys(deck.main), s.players.me.circles.vc!.key]);
    for (let seed = 1; seed <= 10; seed++) {
      const w = determinize(xdb, v, { me: guess, bot: deck }, seed);
      for (const c of [...w.players.me.hand, ...w.players.me.deck]) expect(allowed.has(c.key)).toBe(true);
    }
  });
});

describe("bots playing each other", () => {
  it("Normal plays every seed to the end without an illegal action", async () => {
    for (let seed = 1; seed <= 12; seed++) {
      // ms 0: no search (the decision rules alone), so 12 games fit the time
      const bots = { me: new VanguardBot(db, "normal", decks, seed, { ms: 0 }), bot: new VanguardBot(db, "normal", decks, seed + 99, { ms: 0 }) };
      const r = await playGame(db, decks, bots, seed, seed % 2 ? "me" : "bot");
      expect(r.winner, `seed ${seed}`).toBeDefined();
    }
  }, 60000);
});

describe("mulligan", () => {
  const TOMMY = "V-SS10/050EN", NEGROBONE = "G-BT06/040EN", NEGROLAZY = "G-BT06/019EN", NIGHTROSE = "G-TD08/004EN";
  const mulliganWith = (keys: string[]) => {
    const xdb = withHidden(db);
    const s = createGame(db, { seed: 1, decks, firstPlayer: "bot" });
    s.players.bot.deck.push(...s.players.bot.hand);
    s.players.bot.hand = keys.map((key) => {
      const i = s.players.bot.deck.findIndex((c) => c.key === key);
      return i >= 0 ? s.players.bot.deck.splice(i, 1)[0] : { uid: "t" + s.nextUid++, key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [], grants: [] };
    });
    const v = viewFor(s, "bot");
    attachPools(xdb, v, decks);
    const a = policy(xdb, v, "bot") as Extract<ReturnType<typeof policy>, { type: "mulligan" }>;
    return s.players.bot.hand.filter((h) => !a.returnUids.includes(h.uid)).map((h) => h.key);
  };

  it("keeps both grade 1s (one searches for a grade 3) and returns the extra grade 3", () => {
    const kept = mulliganWith([NEGROBONE, TOMMY, NEGROLAZY, NIGHTROSE, "V-SS09/129EN"]);
    expect(kept.sort()).toEqual([NEGROBONE, TOMMY, NEGROLAZY, NIGHTROSE].sort());
  });

  it("rides the grade 1 that doesn't search for a grade 3 on RC, keeping the searcher in hand", () => {
    const xdb = withHidden(db);
    const s = createGame(db, { seed: 1, decks, firstPlayer: "bot" });
    const bot = s.players.bot;
    bot.deck.push(...bot.hand);
    bot.hand = [TOMMY, NEGROBONE].map((key) => bot.deck.splice(bot.deck.findIndex((c) => c.key === key), 1)[0]);
    const v = viewFor(s, "bot");
    attachPools(xdb, v, decks);
    const a = rideAction(xdb, v, "bot");
    expect(a.type === "ride" && bot.hand.find((h) => h.uid === a.uid)?.key).toBe(NEGROBONE);
  });

  it("of two grade 3s, keeps the one with a vanguard ability", () => {
    const noVc = Object.values(db).find((c) => c.grade === 3 && c.type === "normal" && !c.trigger && vcAbilityCount(c) === 0 && c.abilities.length > 0)!;
    const kept = mulliganWith([noVc.key, NIGHTROSE, NEGROBONE, NEGROLAZY, TOMMY]);
    expect(kept).toContain(NIGHTROSE);
    expect(kept).not.toContain(noVc.key);
  });

  it("mulligan: always keeps the ride line", () => {
    const xdb = withHidden(db);
    for (let seed = 1; seed <= 20; seed++) {
      const s = createGame(db, { seed, decks, firstPlayer: "bot" });
      const v = viewFor(s, "bot");
      attachPools(xdb, v, decks);
      const a = policy(xdb, v, "bot") as Extract<ReturnType<typeof policy>, { type: "mulligan" }>;
      const kept = s.players.bot.hand.filter((h) => !a.returnUids.includes(h.uid));
      for (const g of [1, 2, 3]) {
        if (s.players.bot.hand.some((h) => db[h.key].grade === g)) expect(kept.some((h) => db[h.key].grade === g)).toBe(true);
      }
    }
  });
});

describe("stride cost and the grade 3 to ride", () => {
  const inst = (s: GameState, key: string, faceUp = true): CardInstance =>
    ({ uid: "t" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] });
  const MIST = "G-TD08/004EN", STORM = "V-SS09/129EN", ROOK = "G-TD08/007EN", BONE = "G-BT06/040EN", LAZY = "G-BT06/019EN", TOMMY = "V-SS10/050EN", GUNIT = "PR/0415EN", STAR = "G-CHB03/006EN";
  function board(vc: string, hand: string[]) {
    const s = createGame(db, { seed: 3, decks, firstPlayer: "bot" });
    s.players.bot.circles = { vc: inst(s, vc) };
    s.players.bot.hand = hand.map((k) => inst(s, k));
    s.players.bot.gZone = [inst(s, GUNIT, false)];
    s.players.me.circles = { vc: inst(s, MIST) };
    Object.assign(s, { turn: 6, turnPlayer: "bot", phase: "main", mulliganDone: ["me", "bot"] });
    refreshAwaiting(s);
    return s;
  }

  it("keeps the cheapest stride cost: one grade 3 over grades 1 + 2; never calls it", () => {
    const s = board(MIST, [STORM, ROOK, BONE]);
    expect([...strideReserve(db, s, "bot")]).toEqual([s.players.bot.hand[0].uid]);
    expect(rankedCalls(db, s, "bot").some((c) => c.action.type === "call" && c.action.uid === s.players.bot.hand[0].uid)).toBe(false);
  });

  it("no grade 3 in hand: keeps grades that add up to 3; vanguard grade 2 with no grade 3 to ride: keeps nothing", () => {
    expect(strideReserve(db, board(MIST, [ROOK, BONE, LAZY]), "bot").size).toBe(2);
    expect(strideReserve(db, board(ROOK, [LAZY, BONE]), "bot").size).toBe(0);
  });

  it("rides the grade 3 whose name the deck asks for, with only vanguard abilities before one mixed with rear-guard abilities", () => {
    const ride = (hand: string[]) => { const s = board(ROOK, hand); const a = rideAction(db, s, "bot"); return a.type === "ride" ? db[s.players.bot.hand.find((h) => h.uid === a.uid)!.key].name : undefined; };
    expect(ride(["G-BT14/020EN", STAR])).toBe("Vampire Princess of Starlight, Nightrose");   // Angelica: more vanguard abilities, a name this deck never asks for
    expect(ride([STAR, MIST])).toBe("Vampire Princess of Night Fog, Nightrose");
  });

  it("vanguard grade 2: the grade 3 it rides isn't the one kept for the stride", () => {
    const s = board(ROOK, [MIST, STORM]);
    const ride = rideAction(db, s, "bot");
    const kept = strideReserve(db, s, "bot");
    expect(kept.size).toBe(1);
    expect(ride.type === "ride" && kept.has(ride.uid)).toBe(false);
  });

  it("no grade 3 with a vanguard ability in hand: calls the unit that searches for one first, only when its cost can be paid", () => {
    const THANATOS = "BT06/014EN";   // grade 3 with no vanguard ability: pays Tommy's reveal cost
    const s = board(MIST, [TOMMY, ROOK, LAZY, THANATOS]);
    expect(rankedCalls(db, s, "bot")[0].action).toMatchObject({ type: "call", uid: s.players.bot.hand[0].uid });
    const t = board(MIST, [TOMMY, ROOK, LAZY]);
    expect(rankedCalls(db, t, "bot")[0].action).not.toMatchObject({ uid: t.players.bot.hand[0].uid });
  });

  it("uses an ACT that calls units for this turn's attacks, though they leave at the end of the turn (Pirate King Nightrose)", () => {
    const s = board(MIST, []);
    const bot = s.players.bot;
    bot.circles = { vc: inst(s, GUNIT), front_left: inst(s, MIST) };
    bot.heart = inst(s, STAR);
    bot.gZone = [inst(s, GUNIT), inst(s, GUNIT, false)];
    bot.hand = [TOMMY, LAZY, "G-BT06/087EN"].map((k) => inst(s, k));
    bot.damage = [inst(s, MIST, false), inst(s, BONE), inst(s, ROOK)];
    bot.drop = ["G-CHB03/026EN", ROOK, "G-TD08/018EN", "G-BT06/087EN", "G-TD08/014EN"].map((k) => inst(s, k));
    s.players.me.circles.back_right = inst(s, TOMMY);
    s.players.me.damage = [inst(s, MIST), inst(s, MIST), inst(s, MIST)];
    expect(policy(db, s, "bot")).toMatchObject({ type: "activate", cardUid: bot.circles.vc!.uid });
  });

  it("units an effect calls: boosters behind units before a grade 3 that would only stand in the back row", () => {
    const WHALE = "PR/0373EN", SHADE = "D-PV01/047EN";
    let s = board(MIST, []);
    const bot = s.players.bot;
    bot.circles = { vc: inst(s, GUNIT), front_left: inst(s, MIST), front_right: inst(s, "G-BT06/087EN") };
    bot.heart = inst(s, STAR);
    bot.gZone = [inst(s, GUNIT, false)];
    bot.damage = [inst(s, MIST), inst(s, BONE), inst(s, ROOK)];
    bot.drop = [WHALE, SHADE, "G-TD08/018EN"].map((k) => inst(s, k));   // calls up to 2
    s = apply(db, s, "bot", { type: "activate", cardUid: bot.circles.vc!.uid, abilityIndex: 2 }).state;
    for (let i = 0; i < 10 && s.resolving; i++) s = apply(db, s, "bot", policy(db, s, "bot")).state;
    const called = Object.values(s.players.bot.circles).map((u) => u!.key);
    expect(called).toContain(SHADE);
    expect(called).not.toContain(WHALE);
  });

  it("a card with a guardian circle ability stays in hand: calling it scores lower", () => {
    const s = board(MIST, ["BT02/026EN", "G-TD08/014EN"]);   // Chappie: AUTO when placed on GC; the other: same grade, Power and Shield, no such ability
    expect(rankedCalls(db, s, "bot")[0].action).toMatchObject({ uid: s.players.bot.hand[1].uid });
  });

  it("strides the G unit whose abilities can all come true: Obadiah first, Pirate King once its call can reach 3 for +1 Critical", () => {
    const OBADIAH = "V-SS10/032EN";
    const pick = (faceUp: number) => {
      const s = board(MIST, []);
      const bot = s.players.bot;
      bot.gZone = [inst(s, GUNIT, false), inst(s, GUNIT, false), inst(s, OBADIAH, false), ...Array.from({ length: faceUp }, () => inst(s, OBADIAH))];
      bot.damage = [inst(s, MIST), inst(s, MIST), inst(s, MIST)];
      bot.drop = ["G-CHB03/026EN", ROOK, "G-BT06/087EN"].map((k) => inst(s, k));
      return bot.gZone.filter((g) => !g.faceUp).sort((a, b) => strideScore(db, s, "bot", b) - strideScore(db, s, "bot", a))[0].key;
    };
    expect(pick(0)).toBe(OBADIAH);
    expect(pick(1)).toBe(GUNIT);
  });

  it("cards an effect puts into the drop zone: ones that make a later step's condition true (Obadiah: 2 with Hollow, then calls a Ghostie)", () => {
    const OBADIAH = "V-SS10/032EN";
    let s = board(MIST, [STORM]);
    const bot = s.players.bot;
    bot.gZone = [inst(s, OBADIAH, false)];
    bot.drop = [inst(s, TOMMY)];
    Object.assign(s, { phase: "ride", step: "stride" });
    s.players.me.circles.vc = inst(s, "G-CHB03/006EN");
    refreshAwaiting(s);
    s = apply(db, s, "bot", { type: "stride", gUid: bot.gZone[0].uid, discardUids: [bot.hand[0].uid] }).state;
    for (let i = 0; i < 10 && (s.resolving || s.queue.length); i++) s = apply(db, s, "bot", policy(db, s, "bot")).state;
    expect(Object.values(s.players.bot.circles).some((u) => u!.key === TOMMY)).toBe(true);
  });

  it("pays an optional cost when the ability resolves in one step (Rampage Shade: soul itself when the vanguard attacks, draw and +5000)", () => {
    const SHADE = "D-PV01/047EN";
    let s = board(MIST, []);
    const bot = s.players.bot;
    bot.circles = { vc: inst(s, GUNIT), back_right: inst(s, SHADE) };
    bot.heart = inst(s, MIST);
    Object.assign(s, { phase: "battle", step: "attack" });
    refreshAwaiting(s);
    s = apply(db, s, "bot", { type: "attack", attacker: "vc", target: "vc" }).state;
    expect(s.awaiting?.kind).toBe("order-queue");
    expect(policy(db, s, "bot")).toMatchObject({ type: "order-queue" });
  });

  it("plans the turn: doesn't pay Night Fog's stride AUTO for a unit that Pirate King's ACT, calling 4, would replace", () => {
    let s = board(MIST, [MIST]);
    const bot = s.players.bot;
    bot.gZone = [inst(s, GUNIT, false), inst(s, GUNIT, false), inst(s, GUNIT), inst(s, GUNIT)];
    bot.damage = [inst(s, MIST), inst(s, BONE), inst(s, ROOK, false)];
    bot.drop = [STORM, ROOK, BONE, "G-BT06/087EN", "G-CHB03/026EN", LAZY].map((k) => inst(s, k));
    Object.assign(s, { phase: "ride", step: "stride" });
    refreshAwaiting(s);
    s = apply(db, s, "bot", { type: "stride", gUid: bot.gZone[0].uid, discardUids: [bot.hand[0].uid] }).state;
    expect(s.awaiting?.kind).toBe("order-queue");
    expect(policy(db, s, "bot")).toMatchObject({ type: "decline-queue" });
  });

  it("never calls a trigger unit from hand", () => {
    const CRIT = "G-BT06/092EN";
    const s = board(MIST, [CRIT]);
    expect(rankedCalls(db, s, "bot")).toEqual([]);
  });
});
