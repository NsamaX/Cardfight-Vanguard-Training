import { describe, expect, it } from "vitest";
import { cardByKey as db } from "../data/cards";
import { presetDecks } from "../data/decks";
import { createGame } from "./game";
import { luckStep, luckyCheck, shuffleDeck } from "./luck";
import type { GameState } from "./types";

const deck = presetDecks.find((d) => d.id === "nightrose-sample")!;
const decks = { me: deck, bot: deck };
// A game where the bot has luck and its deck starts with a non-trigger
function game(): GameState {
  const s = createGame(db, { seed: 3, decks, firstPlayer: "me", luck: ["bot"] });
  const d = s.players.bot.deck;
  d.unshift(...d.splice(d.findIndex((c) => !db[c.key].trigger), 1));
  return s;
}

describe("luck (Nightmare)", () => {
  it("only the players given luck have it", () => {
    const s = createGame(db, { seed: 3, decks, firstPlayer: "me", luck: ["bot"] });
    expect(s.players.bot.luck).toBe(0);
    expect(s.players.me.luck).toBeUndefined();
    const top = s.players.me.deck.map((c) => c.uid);
    luckyCheck(db, s, "me");
    expect(s.players.me.deck.map((c) => c.uid)).toEqual(top);
  });

  it("a check with no trigger adds 3% / 5% / 7% / 9% as the deck runs low (35+ / 25+ / 15+ / fewer cards)", () => {
    expect([44, 35, 34, 25, 24, 15, 14, 1].map(luckStep)).toEqual([3, 3, 5, 5, 7, 7, 9, 9]);
  });

  it("the n-th check in a row with no trigger adds n × the step for the deck's size, a trigger resets it to 0%", () => {
    const s = game();
    const d = s.players.bot.deck;
    const n = d.length;
    luckyCheck(db, s, "bot");
    expect(s.players.bot.luck).toBe(luckStep(n));
    d.shift();
    d.unshift(...d.splice(d.findIndex((c) => !db[c.key].trigger), 1));
    d[0].placed = true;
    luckyCheck(db, s, "bot");
    expect(s.players.bot.luck).toBe(luckStep(n) + 2 * luckStep(n - 1));
    expect(s.players.bot.luckMisses).toBe(2);
    s.players.bot.deck.unshift(...s.players.bot.deck.splice(s.players.bot.deck.findIndex((c) => db[c.key].trigger), 1));
    luckyCheck(db, s, "bot");
    expect(s.players.bot.luck).toBe(0);
    expect(s.players.bot.luckMisses).toBe(0);
  });

  it("a successful roll swaps a random trigger from the rest of the deck to the top and resets luck", () => {
    const picked = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      const s = game();
      s.rngState = seed;
      s.players.bot.luck = 100;
      const d = s.players.bot.deck;
      const was = d[0], triggers = d.flatMap((c, k) => (db[c.key].trigger ? [k] : []));
      luckyCheck(db, s, "bot");
      const at = d.indexOf(was);
      expect(triggers).toContain(at);
      expect(db[d[0].key].trigger).toBeTruthy();
      expect(s.players.bot.luck).toBe(0);
      picked.add(at);
    }
    expect(picked.size).toBeGreaterThan(1);
  });

  it("a card an ability placed is never moved: no roll for it, and a placed trigger is skipped", () => {
    const s = game();
    const d = s.players.bot.deck;
    s.players.bot.luck = 100;
    d[0].placed = true;
    const order = d.map((c) => c.uid);
    luckyCheck(db, s, "bot");
    expect(d.map((c) => c.uid)).toEqual(order);
    expect(s.players.bot.luck).toBe(100 + luckStep(d.length));

    delete d[0].placed;
    const triggers = d.filter((c, k) => k > 0 && db[c.key].trigger);
    triggers.slice(1).forEach((c) => { c.placed = true; });
    const before = d.map((c) => c.uid);
    luckyCheck(db, s, "bot");
    expect(d[0]).toBe(triggers[0]);
    for (const c of triggers.slice(1)) expect(d.indexOf(c)).toBe(before.indexOf(c.uid));
  });

  it("a shuffle clears every placed mark", () => {
    const s = game();
    const ps = s.players.bot;
    ps.deck.slice(0, 5).forEach((c) => { c.placed = true; });
    shuffleDeck(s, ps);
    expect(ps.deck.some((c) => c.placed)).toBe(false);
  });
});
