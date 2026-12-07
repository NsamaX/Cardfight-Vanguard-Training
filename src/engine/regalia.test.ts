import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { countCards, presetDecks, startingDecks, validateDeck } from "../data/decks";
import { apply, createGame, refreshAwaiting } from "./game";
import type { Action, CardInstance, GameState, PlayerId } from "./types";
import { policy } from "../bot/policy";

const regalia = presetDecks.find((d) => d.id === "regalia-minerva")!;
const K = {
  angelica: "G-BT14/020EN", hemera: "EB12/006EN", norn: "EB12/012EN", bragi: "G-BT14/066EN", genil: "G-BT14/067EN",
  daylight: "G-BT14/071EN", clear: "EB12/029EN", achlis: "EB12/035EN", dreaming: "G-BT04/082EN", minerva: "G-BT14/009EN", verthandi: "G-BT08/014EN",
};

let s: GameState;
const act = (p: PlayerId, a: Action) => { s = apply(db, s, p, a).state; };
const pick = (p: PlayerId, ...uids: string[]) => act(p, { type: "select-target", uids });

function inst(key: string, faceUp = true): CardInstance {
  return { uid: "t" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] };
}

// Our main phase on turn 3 with the given vanguard; both decks are the Regalia deck
function mainPhase(vc: string) {
  s = createGame(db, { seed: 5, firstPlayer: "me", decks: { me: regalia, bot: regalia } });
  act("me", { type: "mulligan", returnUids: [] });
  act("bot", { type: "mulligan", returnUids: [] });
  if (s.queue.some((e) => e.key === "g-assist")) act("me", { type: "decline-queue", index: 0 });
  s.players.me.circles = { vc: inst(vc) };
  Object.assign(s, { turn: 3, turnPlayer: "me", phase: "main", step: undefined });
  refreshAwaiting(s);
}

const keys = (list: CardInstance[]) => list.map((c) => c.key);

describe("Regalia deck", () => {
  it("is a legal deck: 50 main cards, 16 G zone cards", () => {
    expect(validateDeck(regalia)).toEqual([]);
    expect(countCards(regalia.main)).toBe(50);
    expect(countCards(regalia.g_zone)).toBe(16);
  });

  it("is the bot's starting deck; we get the other deck, also from a signed-in copy matched by name, and both fall back to the first deck", () => {
    const nightrose = presetDecks.find((d) => d.id === "nightrose-sample")!;
    expect(startingDecks(presetDecks)).toEqual({ me: nightrose, bot: regalia });
    const copy = { ...regalia, id: "uuid-1" };
    expect(startingDecks([copy, nightrose])).toEqual({ me: nightrose, bot: copy });
    expect(startingDecks([nightrose])).toEqual({ me: nightrose, bot: nightrose });
  });
});

describe("an optional AUTO with nothing to choose", () => {
  it("Angelica placed on VC with no normal Regalia unit in the drop zone: skipped with the reason, nobody is asked", () => {
    mainPhase(K.genil);
    Object.assign(s, { phase: "ride", step: "ride" });
    const me = s.players.me;
    me.drop = [inst(K.clear), inst(K.dreaming)];
    const angelica = inst(K.angelica);
    me.hand.push(angelica);
    refreshAwaiting(s);
    const r = apply(db, s, "me", { type: "ride", uid: angelica.uid });
    s = r.state;
    expect(s.players.me.circles.vc?.uid).toBe(angelica.uid);
    expect(s.queue.some((e) => e.uid === angelica.uid)).toBe(false);
    expect(s.awaiting?.choice).toBeUndefined();
    expect(r.events.some((e) => e.text.key === "log.blocked" && (e.text.params?.why as { key: string }).key === "reason.nothingToDo")).toBe(true);
  });

  it("with two in the drop zone, only the chosen one goes into the soul", () => {
    mainPhase(K.genil);
    Object.assign(s, { phase: "ride", step: "ride" });
    const me = s.players.me;
    const norn = inst(K.norn), hemera = inst(K.hemera);
    me.drop = [norn, hemera];
    const angelica = inst(K.angelica);
    me.hand.push(angelica);
    refreshAwaiting(s);
    act("me", { type: "ride", uid: angelica.uid });
    act("me", { type: "order-queue", index: 0 });
    const c = s.awaiting?.choice;
    expect(c?.kind === "cards" && [c.min, c.max]).toEqual([1, 1]);
    pick("me", hemera.uid);
    expect(keys(s.players.me.drop)).toEqual([K.norn]);
    expect(s.players.me.soul.map((x) => x.uid)).toContain(hemera.uid);
  });

  it("with one in the drop zone it is still offered", () => {
    mainPhase(K.genil);
    Object.assign(s, { phase: "ride", step: "ride" });
    const me = s.players.me;
    me.drop = [inst(K.clear), inst(K.norn)];
    const angelica = inst(K.angelica);
    me.hand.push(angelica);
    refreshAwaiting(s);
    act("me", { type: "ride", uid: angelica.uid });
    expect(s.queue.some((e) => e.uid === angelica.uid && e.optional)).toBe(true);
  });
});

describe("put into the drop zone from the soul", () => {
  // Minerva on VC with these cards in the soul, and two face-down Minervas in the G zone (one is flipped by the ACT's cost)
  function minervaWithSoul(...soul: string[]) {
    mainPhase(K.minerva);
    const me = s.players.me;
    me.soul = soul.map((k) => inst(k));
    me.gZone = [inst(K.minerva, false), inst(K.minerva, false)];
    refreshAwaiting(s);
  }
  const useMinervaAct = () => act("me", { type: "activate", cardUid: s.players.me.circles.vc!.uid, abilityIndex: 1 });

  it("Soul Blast with a filter: when the soul has more matching cards than needed, the player picks, and other cards aren't offered", () => {
    minervaWithSoul(K.norn, K.achlis, K.angelica, K.hemera, K.dreaming);
    useMinervaAct();
    const choice = s.awaiting?.choice;
    expect(choice?.kind).toBe("cards");
    if (choice?.kind !== "cards") return;
    expect(choice.min).toBe(3);
    expect(choice.options).toHaveLength(4);   // the four Regalia cards, not Dreaming Dragon
    pick("me", ...choice.options.slice(1));    // keep Norn in the soul
    expect(keys(s.players.me.soul)).toEqual(expect.arrayContaining([K.norn, K.dreaming]));
  });
});

// Production: the bot answered Laurier with the first two cards offered (different grades), the answer was refused, and the game stopped
describe("Laurier and the same-grade rule", () => {
  function laurierWith(drop: string[]) {
    mainPhase(K.angelica);
    const me = s.players.me, bot = s.players.bot;
    const laurier = "G-FC04/030EN", eir = "G-BT14/022EN";
    me.gZone = [inst(laurier, false), inst("G-FC03/030EN", false), inst(K.minerva, true)];
    me.drop = drop.map((k) => inst(k));
    me.soul = [];
    me.hand = [inst(eir)];
    bot.circles = { vc: inst(K.angelica) };
    Object.assign(s, { turnPlayer: "bot", phase: "battle", step: "attack" });
    refreshAwaiting(s);
    act("bot", { type: "attack", attacker: "vc", target: "vc" });
    for (let i = 0; i < 5 && s.awaiting?.player === "bot"; i++) act("bot", { type: "pass-queue" });
    act("me", { type: "call-g-guardian", gUid: me.gZone[0].uid, discardUid: me.hand[0].uid });
    for (let i = 0; i < 10 && s.awaiting?.player === "me"; i++) {
      const a = s.awaiting;
      if (a.kind === "order-queue") act("me", { type: "order-queue", index: 0 });
      else if (a.choice?.kind === "yesno") act("me", { type: "choose", option: "yes" });
      else if (a.choice?.kind === "cards" && a.choice.min >= 2) return a.choice;
      else if (a.choice?.kind === "cards") pick("me", a.choice.options[0]);
      else break;
    }
    return undefined;
  }

  it("only cards that can make a set of one grade are offered: with a lone grade 3 and two grade 2, the two return without a question", () => {
    expect(laurierWith([K.angelica, K.hemera, K.norn])).toBeUndefined();
    expect(keys(s.players.me.drop)).toEqual([K.angelica, "G-BT14/022EN"]);
  });

  it("with a choice between grades, the bot chooses cards of one grade", () => {
    const choice = laurierWith([K.angelica, K.hemera, K.norn, K.verthandi, K.verthandi]);
    expect(choice?.options).toHaveLength(5);
    act("me", policy(db, s, "me"));
    const returned = choice!.options.filter((u) => !s.players.me.drop.some((d) => d.uid === u)).map((u) => db[s.players.me.deck.find((d) => d.uid === u)!.key].grade);
    expect(returned.length).toBeGreaterThanOrEqual(2);
    expect(new Set(returned).size).toBe(1);
  });

  it("with no two cards of one grade, it returns nothing instead of asking for an impossible choice", () => {
    expect(laurierWith([K.angelica, K.hemera, "G-BT14/021EN"])).toBeUndefined();
    expect(s.players.me.drop).toHaveLength(3 + 1);   // the discarded Eir joins them
  });
});

describe("an ability that can't be used yet waits behind the others", () => {
  // Our G guardian Iris called by discarding Eir with no other heal card in the drop zone: Eir's AUTO (bind it and another heal) can't pay
  function irisWithEir(otherHeal: boolean) {
    mainPhase(K.angelica);
    const me = s.players.me, bot = s.players.bot;
    const iris = "G-FC03/030EN", eir = "G-BT14/022EN";
    me.gZone = [inst(iris, false), inst(K.minerva, true)];
    me.drop = otherHeal ? [inst(eir), inst(K.hemera)] : [inst(K.hemera), inst(K.achlis)];
    me.hand = [inst(eir)];
    bot.circles = { vc: inst(K.angelica) };
    Object.assign(s, { turnPlayer: "bot", phase: "battle", step: "attack" });
    refreshAwaiting(s);
    act("bot", { type: "attack", attacker: "vc", target: "vc" });
    for (let i = 0; i < 5 && s.awaiting?.player === "bot"; i++) act("bot", { type: "pass-queue" });
    return apply(db, s, "me", { type: "call-g-guardian", gUid: me.gZone[0].uid, discardUid: me.hand[0].uid });
  }

  it("Eir's AUTO isn't offered next to Iris's; after Iris put it into the soul it is skipped with the reason", () => {
    const r = irisWithEir(false);
    s = r.state;
    expect(s.awaiting?.kind).not.toBe("order-queue");      // Iris (forced) resolves by itself: no order to choose
    const all = [...r.events];
    for (let i = 0; i < 10 && s.awaiting?.player === "me" && s.awaiting.choice?.kind === "cards"; i++) {
      const res = apply(db, s, "me", { type: "select-target", uids: s.awaiting.choice.options.slice(0, s.awaiting.choice.max) });
      s = res.state;
      all.push(...res.events);
    }
    expect(s.queue.filter((e) => e.owner === "me")).toHaveLength(0);
    expect(all.some((e) => e.text.key === "log.blocked" && (e.text.params?.why as { key: string }).key === "reason.moved")).toBe(true);
    expect(s.players.me.bind).toHaveLength(0);
  });

  it("with another heal card in the drop zone, both are offered", () => {
    s = irisWithEir(true).state;
    expect(s.awaiting?.kind).toBe("order-queue");
    expect(s.queue.filter((e) => e.owner === "me" && !e.blocked)).toHaveLength(2);
  });
});

