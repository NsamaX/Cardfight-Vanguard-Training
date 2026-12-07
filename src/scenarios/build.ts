// A scenario file sets up any board (any cards in any zone, the deck order from the top) for the sandbox and for scenario tests.
// A card is its key ("G-BT06/040EN") or its exact name. Everything but `deck` is optional.
//   title: Nightrose retire test
//   seed: 1                  # for shuffles during the game
//   turn: 5                  # odd turns belong to the first player
//   turnPlayer: me           # me (bottom of the board) | bot
//   phase: main              # ride | stride | main | battle (the turn's stand and draw are already done)
//   me:
//     deck: Granblue Nightrose   # a bundled deck: its G zone, and the rest of its main deck shuffled under deckTop
//     vc: <card>
//     heart: <card>          # vc is a G unit: the card it strode on (its Power is added)
//     mate: <card>           # the vanguard is Legion with this card (Legioned on an earlier turn)
//     legionedThisTurn: true # ... or Legioned this turn
//     rc: { front_left: <card>, back_center: <card> }
//     rested: [front_left]
//     hollowed: [front_left]   # retired at the end of the turn, as Hollow does
//     hand: [<card>, ...]
//     soul / drop / bind: [...]
//     damage: [...]          # face up
//     damageDown: [...]      # face down (counter blast already paid)
//     deckTop: [<card>, ...]    # first = top of the deck
//     gZone: [...]           # face down; default: the deck's G zone less gFaceUp
//     gFaceUp: [...]
//     rodeLastTurn: true     # a unit was ridden on this side's VC during its preceding turn
//   bot: { ... the same ... }
//   play: [...]              # scenario tests only: actions and what must hold after them (see run.ts)
import { cardByKey as db, cards } from "../data/cards";
import { presetDecks } from "../data/decks";
import { refreshContinuous } from "../engine/cont";
import { refreshAwaiting } from "../engine/game";
import { shuffle } from "../engine/rng";
import { other } from "../engine/rules";
import type { CardInstance, Circle, Deck, GameState, PlayerId, PlayerState } from "../engine/types";
import type { PlayStep } from "./run";

export interface Side {
  deck: string;
  vc?: string;
  heart?: string;
  mate?: string;
  legionedThisTurn?: boolean;
  rc?: Partial<Record<Exclude<Circle, "vc">, string>>;
  rested?: Circle[];
  hollowed?: Circle[];
  hand?: string[]; soul?: string[]; drop?: string[]; bind?: string[];
  damage?: string[]; damageDown?: string[];
  deckTop?: string[];
  gZone?: string[]; gFaceUp?: string[];
  rodeLastTurn?: boolean;
}
export interface Scenario { title?: string; seed?: number; turn?: number; turnPlayer?: PlayerId; phase?: "ride" | "stride" | "main" | "battle"; me: Side; bot: Side; play?: PlayStep[] }

const PHASES = { ride: ["ride", "ride"], stride: ["ride", "stride"], main: ["main", undefined], battle: ["battle", "attack"] } as const;

export function cardOf(ref: string): string {
  if (db[ref]) return ref;
  const byName = cards.filter((c) => c.name.toLowerCase() === ref.toLowerCase());
  // Two different cards with one name (e.g. TD13/001EN and G-BT14/020EN Angelica): the scenario names one by its code
  if (byName.length > 1) throw new Error(`"${ref}" is the name of ${byName.map((c) => c.key).join(", ")}: use the card code`);
  if (byName.length) return byName[0].key;
  const near = cards.filter((c) => c.name.toLowerCase().includes(ref.toLowerCase())).map((c) => `${c.name} (${c.key})`);
  throw new Error(`No card "${ref}"${near.length ? `; did you mean: ${near.join(", ")}` : ""}`);
}

export function buildStart(sc: Scenario): { start: GameState; decks: Record<PlayerId, Deck> } {
  const turn = sc.turn ?? 3, turnPlayer = sc.turnPlayer ?? "me";
  const [phase, step] = PHASES[sc.phase ?? "main"];
  const seed = sc.seed ?? 1;
  const decks = Object.fromEntries((["me", "bot"] as const).map((p) => {
    const d = presetDecks.find((x) => x.name === sc[p].deck || x.id === sc[p].deck);
    if (!d) throw new Error(`${p}: no deck "${sc[p].deck}" (decks: ${presetDecks.map((x) => x.name).join(", ")})`);
    return [p, d];
  })) as Record<PlayerId, Deck>;

  const s = {
    seed, rngState: seed, turn, turnPlayer, firstPlayer: turn % 2 ? turnPlayer : other(turnPlayer), phase, step,
    nextUid: 1, mulliganDone: ["me", "bot"], rodeThisTurn: phase !== "ride", strodeThisTurn: false, battlesThisTurn: 0,
    events: [], queue: [], players: {} as GameState["players"],
  } as GameState;
  const inst = (ref: string, faceUp = true): CardInstance =>
    ({ uid: `c${s.nextUid++}`, key: cardOf(ref), rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] });

  for (const p of ["me", "bot"] as const) {
    const side = sc[p], deck = decks[p];
    const ps: PlayerState = { circles: {}, guardian: [], hand: [], deck: [], drop: [], soul: [], damage: [], gZone: [], bind: [], removed: [] };
    ps.circles.vc = inst(side.vc ?? deck.starter);
    if (side.heart) ps.heart = inst(side.heart);
    if (side.mate) ps.mate = inst(side.mate);
    if (side.legionedThisTurn) ps.legionTurn = turn;
    for (const [c, k] of Object.entries(side.rc ?? {})) if (k) ps.circles[c as Circle] = inst(k);
    for (const c of side.rested ?? []) {
      if (!ps.circles[c]) throw new Error(`${p}: rested ${c} has no unit`);
      ps.circles[c]!.rested = true;
    }
    for (const c of side.hollowed ?? []) {
      if (!ps.circles[c] || c === "vc") throw new Error(`${p}: hollowed ${c} has no rear-guard`);
      ps.circles[c]!.hollowed = true;
    }
    ps.hand = (side.hand ?? []).map((k) => inst(k));
    ps.soul = (side.soul ?? []).map((k) => inst(k));
    ps.drop = (side.drop ?? []).map((k) => inst(k));
    ps.bind = (side.bind ?? []).map((k) => inst(k));
    ps.damage = [...(side.damageDown ?? []).map((k) => inst(k, false)), ...(side.damage ?? []).map((k) => inst(k))];
    const top = (side.deckTop ?? []).map((k) => inst(k, false));

    // The rest of the main deck: one copy less of each card placed somewhere above
    const pool = new Map(Object.entries(deck.main));
    for (const u of [...Object.values(ps.circles), ps.heart, ps.mate, ...ps.hand, ...ps.soul, ...ps.drop, ...ps.bind, ...ps.damage, ...top]) {
      if (!u) continue;
      const n = pool.get(u.key) ?? 0;
      if (n > 0) pool.set(u.key, n - 1);
    }
    let rest = [...pool].flatMap(([k, n]) => Array<string>(n).fill(k));
    [rest, s.rngState] = shuffle(rest, s.rngState);
    ps.deck = [...top, ...rest.map((k) => inst(k, false))];

    // The deck's G zone by default, less the cards listed face up
    const gDown = side.gZone ?? Object.entries(deck.g_zone).flatMap(([k, n]) => Array<string>(n).fill(k));
    if (!side.gZone) for (const k of (side.gFaceUp ?? []).map(cardOf)) { const i = gDown.indexOf(k); if (i >= 0) gDown.splice(i, 1); }
    ps.gZone = [...gDown.map((k) => inst(k, false)), ...(side.gFaceUp ?? []).map((k) => inst(k))];
    if (side.rodeLastTurn) ps.rodeLastTurn = true;
    s.players[p] = ps;
  }
  refreshContinuous(db, s);
  refreshAwaiting(s);
  return { start: s, decks };
}
