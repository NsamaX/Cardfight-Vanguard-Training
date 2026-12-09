// What the bot may see by the rules, and filling hidden information randomly to simulate ahead (determinization)
// The bot knows its own decklist and, from Hard up, the opponent's; never the deck order, the opponent's hand, or the opponent's face-down G zone
import { cloneState } from "../engine/clone";
import { nextRandom, shuffle } from "../engine/rng";
import { PLAYERS, isG, other, type CardDB } from "../engine/rules";
import { PILE_ZONES } from "../engine/state";
import type { Card, CardInstance, Deck, GameState, PlayerId } from "../engine/types";

export const HIDDEN = "?";

const PLACEHOLDER: Card = {
  key: HIDDEN, ids: [HIDDEN], name: HIDDEN, format: [], type: "normal", grade: 0, power: 0,
  race: "", clan: "", abilities: [], text: "",
};

// db that knows the hidden card (engine functions can read db[key] without crashing)
export const withHidden = (db: CardDB): CardDB => ({ ...db, [HIDDEN]: PLACEHOLDER });

export const isHidden = (inst: CardInstance) => inst.key === HIDDEN;

// seen = uids of cards that were revealed (drive checks, searches to hand, reveals); if still in the opponent's hand we still know which card it is
export function viewFor(s: GameState, p: PlayerId, seen: ReadonlySet<string> = new Set()): GameState {
  const v = cloneState(s);
  v.rngState = 0;
  const keep = new Set(seen);
  if (s.awaiting?.player === p && s.awaiting.choice?.kind === "cards") for (const u of s.awaiting.choice.options) keep.add(u);
  const hide = (i: CardInstance) => { if (!keep.has(i.uid)) i.key = HIDDEN; };
  const me = v.players[p], opp = v.players[other(p)];
  me.deck.forEach(hide);
  opp.deck.forEach(hide);
  opp.hand.forEach(hide);
  opp.gZone.filter((g) => !g.faceUp).forEach(hide);
  return v;
}

function ownedInstances(s: GameState, p: PlayerId): CardInstance[] {
  const ps = s.players[p];
  const list: CardInstance[] = [...Object.values(ps.circles).filter((i): i is CardInstance => !!i)];
  if (ps.heart) list.push(ps.heart);
  if (ps.mate) list.push(ps.mate);
  for (const z of PILE_ZONES) list.push(...ps[z]);
  const b = s.battle;
  if (b?.checkCard) {
    const owner = b.pendingTrigger?.owner ?? (s.step === "drive" ? s.turnPlayer : other(s.turnPlayer));
    if (owner === p) list.push(b.checkCard);
  }
  const seen = new Set<string>();
  return list.filter((i) => (seen.has(i.uid) ? false : (seen.add(i.uid), true)));
}

// Normal's guess at q's decklist: own decklist (a typical deck's shape) plus every card of q it can see now, so that once
// the visible cards are taken off (unseenPool), the unknown cards are drawn from a deck shaped like its own
export function guessDeck(db: CardDB, view: GameState, q: PlayerId, own: Deck): Deck {
  const main = { ...own.main }, g_zone = { ...own.g_zone };
  for (const inst of ownedInstances(view, q)) {
    const card = db[inst.key];
    if (isHidden(inst) || !card) continue;
    const m = isG(card) ? g_zone : main;
    m[inst.key] = (m[inst.key] ?? 0) + 1;
  }
  return { ...own, main, g_zone };
}

// Cards not yet seen = decklist − every visible card of p (main = unknown hand + deck, g = face-down unknown G zone)
export function unseenPool(db: CardDB, s: GameState, p: PlayerId, deck: Deck) {
  const pool = { main: new Map(Object.entries(deck.main)), g: new Map(Object.entries(deck.g_zone)) };
  const hidden = { main: [] as CardInstance[], g: [] as CardInstance[] };
  for (const inst of ownedInstances(s, p)) {
    if (isHidden(inst)) { (s.players[p].gZone.includes(inst) ? hidden.g : hidden.main).push(inst); continue; }
    const card = db[inst.key];
    if (!card) continue;
    const m = isG(card) ? pool.g : pool.main;
    const n = m.get(inst.key);
    if (n) m.set(inst.key, n - 1);
  }
  return { pool, hidden };
}

// Counts the bot keeps, attached to the view (a randomly filled board has none, since the deck is already visible)
export interface Reads {
  oppPassive: number;     // how often the opponent took damage at high damage (suggests little Shield in hand)
}
export interface Intel {
  pools: Record<PlayerId, { main: Map<string, number>; g: Map<string, number> }>;
  reads: Reads;
}
const INTEL = new WeakMap<GameState, Intel>();
export const intelOf = (s: GameState) => INTEL.get(s);
export function attachPools(db: CardDB, view: GameState, decks: Record<PlayerId, Deck>, reads: Reads = { oppPassive: 0 }) {
  INTEL.set(view, {
    pools: { me: unseenPool(db, view, "me", decks.me).pool, bot: unseenPool(db, view, "bot", decks.bot).pool },
    reads,
  });
}

// Cards that may be in p's deck: visible deck = real deck, hidden deck = cards not yet seen (counted from the decklist)
export function deckOdds(db: CardDB, s: GameState, p: PlayerId): { size: number; count: (f: (c: Card) => boolean) => number } {
  const deck = s.players[p].deck;
  const pool = INTEL.get(s)?.pools[p].main;
  if (!deck.some(isHidden) || !pool) {
    return { size: deck.length, count: (f) => deck.filter((c) => !isHidden(c) && f(db[c.key])).length };
  }
  const total = [...pool.values()].reduce((n, x) => n + Math.max(0, x), 0) || 1;
  // Use the ratios from cards not yet seen (unknown hand + deck) times the real deck size
  return { size: deck.length, count: (f) => [...pool].reduce((n, [k, x]) => n + (db[k] && f(db[k]) ? Math.max(0, x) : 0), 0) * deck.length / total };
}

// Fill hidden cards with not-yet-seen cards from the decklist, then re-randomize rng (the simulated game's future doesn't match the real one)
export function determinize(db: CardDB, view: GameState, decks: Record<PlayerId, Deck>, seed: number): GameState {
  const s = cloneState(view);
  let r = seed >>> 0 || 1;
  for (const p of PLAYERS) {
    const { pool, hidden } = unseenPool(db, s, p, decks[p]);
    for (const kind of ["main", "g"] as const) {
      const keys = [...pool[kind]].flatMap(([k, n]) => Array<string>(Math.max(0, n)).fill(k));
      let shuffled: string[];
      [shuffled, r] = shuffle(keys, r);
      hidden[kind].forEach((inst, i) => { inst.key = shuffled[i] ?? HIDDEN; });
    }
  }
  let v: number;
  [v, r] = nextRandom(r);
  s.rngState = Math.floor(v * 2 ** 31) | 1;
  return s;
}
