// Deck editing in the deck builder (pure functions, always return a new deck)
import { cardByKey } from "../data/cards";
import { countCards } from "../data/decks";
import { isG, isSentinel } from "../engine/rules";
import type { Card, CardInstance, Deck } from "../engine/types";

export const MAX_COPIES = 4;
export const MAIN_SIZE = 50;
export const G_ZONE_SIZE = 16;
export const MAX_TRIGGERS = 16;
export const MAX_HEALS = 4;
export const MAX_SENTINELS = 4;

export const zoneOf = (key: string): "main" | "g_zone" => (isG(cardByKey[key]) ? "g_zone" : "main");
export const copiesIn = (deck: Deck, key: string) => deck[zoneOf(key)][key] ?? 0;
const countIn = (deck: Deck, is: (c: Card) => boolean) => Object.entries(deck.main).reduce((n, [k, v]) => n + (is(cardByKey[k]) ? v : 0), 0);
const isTrigger = (c: Card) => c.type === "trigger";
const isHeal = (c: Card) => c.trigger === "heal";

// Room for one more copy: copies per card, deck size, and the trigger / Heal / Sentinel caps
export function canAdd(deck: Deck, key: string): boolean {
  const zone = zoneOf(key);
  const card = cardByKey[key];
  if (copiesIn(deck, key) >= MAX_COPIES || countCards(deck[zone]) >= (zone === "main" ? MAIN_SIZE : G_ZONE_SIZE)) return false;
  if (isTrigger(card) && countIn(deck, isTrigger) >= MAX_TRIGGERS) return false;
  if (isHeal(card) && countIn(deck, isHeal) >= MAX_HEALS) return false;
  return !(isSentinel(card) && countIn(deck, isSentinel) >= MAX_SENTINELS);
}

export function newDeck(name: string): Deck {
  return { id: crypto.randomUUID(), name, format: "G", starter: "", main: {}, g_zone: {} };
}

export const duplicateDeck = (deck: Deck, name: string): Deck =>
  ({ ...deck, id: crypto.randomUUID(), name, main: { ...deck.main }, g_zone: { ...deck.g_zone } });

const inDeck = (deck: Deck, key?: string) => !!key && !!(deck.main[key] || deck.g_zone[key]);

// Adding a card: the first grade 0 added becomes the starting vanguard and the first card added becomes the cover,
// each only while that spot is empty
export function addCard(deck: Deck, key: string): Deck {
  if (!canAdd(deck, key)) return deck;
  const zone = zoneOf(key);
  const next = { ...deck, [zone]: { ...deck[zone], [key]: copiesIn(deck, key) + 1 } };
  if (!inDeck(deck, deck.starter) && zone === "main" && cardByKey[key].grade === 0) next.starter = key;
  if (!inDeck(deck, deck.cover)) next.cover = key;
  return next;
}

// Removing the last copy of the starting vanguard or the cover leaves that spot empty until the next card fills it
export function removeCard(deck: Deck, key: string): Deck {
  const zone = zoneOf(key);
  const { [key]: n = 0, ...rest } = deck[zone];
  const next = { ...deck, [zone]: n > 1 ? { ...rest, [key]: n - 1 } : rest };
  if (!inDeck(next, next.starter)) next.starter = "";
  if (!inDeck(next, next.cover)) next.cover = "";
  return next;
}

// The deck's clan: the clan with the most copies, counting only cards that belong to one clan (not Cray Elemental or a nation)
export function deckClan(deck: Deck): string | undefined {
  const n: Record<string, number> = {};
  for (const [k, v] of [...Object.entries(deck.main), ...Object.entries(deck.g_zone)]) {
    const c = cardByKey[k];
    if (c && c.clan && c.nation !== "all" && c.clan !== c.nation) n[c.clan] = (n[c.clan] ?? 0) + v;
  }
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0];
}

// Sort deck cards by grade (0 → 3), then by name
export const byGradeThenName = (a: string, b: string) => cardByKey[a].grade - cardByKey[b].grade || cardByKey[a].name.localeCompare(cardByKey[b].name, "en");

// Move G card from to the position of to (the g_zone order is the display order both in game and on the deck screen)
export function moveG(deck: Deck, from: string, to: string): Deck {
  const keys = Object.keys(deck.g_zone);
  const at = keys.indexOf(to);
  if (from === to || at < 0 || !keys.includes(from)) return deck;
  const next = keys.filter((k) => k !== from);
  next.splice(at, 0, from);
  return { ...deck, g_zone: Object.fromEntries(next.map((k) => [k, deck.g_zone[k]])) };
}

// Postgres jsonb doesn't keep an object's key order, so a deck written to Supabase carries its G zone order as a list
export type StoredDeck = Deck & { g_order?: string[] };
export const toStoredDeck = (deck: Deck): StoredDeck => ({ ...deck, g_order: Object.keys(deck.g_zone) });
// Decks stored before g_order keep the order Postgres gave them
export function fromStoredDeck({ g_order, ...deck }: StoredDeck): Deck {
  if (!g_order) return deck;
  const keys = [...g_order.filter((k) => k in deck.g_zone), ...Object.keys(deck.g_zone).filter((k) => !g_order.includes(k))];
  return { ...deck, g_zone: Object.fromEntries(keys.map((k) => [k, deck.g_zone[k]])) };
}

// A deck naming cards the library no longer has (removed from the default set, or made by the player when cards could be
// edited) plays without them: the main deck comes up short, and an empty starting vanguard or cover is picked again
export function withoutMissing(deck: Deck, has: (key: string) => boolean): Deck {
  const keep = (zone: Record<string, number>) => Object.fromEntries(Object.entries(zone).filter(([k]) => has(k)));
  return {
    ...deck, main: keep(deck.main), g_zone: keep(deck.g_zone),
    starter: has(deck.starter) ? deck.starter : "",
    cover: deck.cover && !has(deck.cover) ? undefined : deck.cover,
  };
}

export const setStarter = (deck: Deck, key: string): Deck => ({ ...deck, starter: key });

// A card not in a game, for display with CardView
export const displayInstance = (key: string): CardInstance =>
  ({ uid: key, key, rested: false, faceUp: true, hollowed: false, mods: [], usedThisTurn: [] });

// Deck image: the cover card (if still in the deck); "" = emptied in the deck builder, no image;
// unset (decks made before covers were tracked) = the first G unit, otherwise the highest-grade main deck card
export function coverCard(deck: Deck): string | undefined {
  if (inDeck(deck, deck.cover)) return deck.cover;
  if (deck.cover === "") return undefined;
  return Object.keys(deck.g_zone)[0] ?? Object.keys(deck.main).sort((a, b) => cardByKey[b].grade - cardByKey[a].grade)[0];
}
