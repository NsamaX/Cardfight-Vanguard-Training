// Luck (the Nightmare bot is lucky): each check that reveals no trigger rolls again at the player's luck %.
// The % starts at 0 and goes up after every check with no trigger, in growing steps: the n-th check in a row with no trigger
// adds n × luckStep (luckStep: more as the deck runs low, so luck shows late in the game). Both go back to 0 when a trigger comes out. A successful roll swaps the checked card with a random trigger
// from the rest of the deck, so the check reveals that trigger instead (a random one, not the nearest: the nearest would
// come out in a few checks anyway, so taking it would only move a trigger earlier, not add one).
// A card an ability put in its place or looked at (placed) never moves: if the checked card is one, there is no roll,
// and a placed trigger is never picked. So a card the player knows the place of is always checked where it is.
import { nextRandom, shuffle } from "./rng";
import type { CardDB } from "./rules";
import type { CardInstance, GameState, PlayerId, PlayerState } from "./types";

// Luck % added after a check with no trigger, by cards left in the deck: [at least this many cards, %]
export const LUCK_STEPS: [number, number][] = [[35, 3], [25, 5], [15, 7], [0, 9]];
export const luckStep = (deckSize: number) => LUCK_STEPS.find(([n]) => deckSize >= n)![1];

// Shuffle a player's deck (cards = the cards to shuffle, if not the whole deck): no card keeps a known place
export function shuffleDeck(s: GameState, ps: PlayerState, cards = ps.deck) {
  [ps.deck, s.rngState] = shuffle(cards, s.rngState);
  for (const c of ps.deck) delete c.placed;
}

export function markPlaced(cards: (CardInstance | undefined)[]) {
  for (const c of cards) if (c) c.placed = true;
}

// Called right before the top card of p's deck is revealed for a drive or damage check
export function luckyCheck(db: CardDB, s: GameState, p: PlayerId) {
  const ps = s.players[p];
  const top = ps.deck[0];
  if (ps.luck === undefined || !top || s.noTriggers) return;
  if (db[top.key].trigger) { ps.luck = ps.luckMisses = 0; return; }
  if (!top.placed && ps.luck > 0) {
    let r: number;
    [r, s.rngState] = nextRandom(s.rngState);
    const free = ps.deck.flatMap((c, k) => (k > 0 && !c.placed && db[c.key].trigger ? [k] : []));
    if (r * 100 < ps.luck && free.length) {
      [r, s.rngState] = nextRandom(s.rngState);
      const i = free[Math.floor(r * free.length)];
      [ps.deck[0], ps.deck[i]] = [ps.deck[i], ps.deck[0]];
      ps.luck = ps.luckMisses = 0;
      return;
    }
  }
  ps.luckMisses = (ps.luckMisses ?? 0) + 1;
  ps.luck += ps.luckMisses * luckStep(ps.deck.length);
}
