// The board an ability is checked on: built from the card file alone. Plain filler cards (no abilities) of the card's clan fill
// every zone with plenty to pay costs and choose from, so the only abilities that trigger are the checked card's own
import { withNation } from "../data/cards";
import { refreshAwaiting } from "../engine/game";
import type { CardDB } from "../engine/rules";
import type { Card, CardInstance, Circle, GameState, PlayerId, PlayerState } from "../engine/types";

export const FILLER = "FILL/";
export const isFiller = (key: string) => key.startsWith(FILLER);

export interface Fillers { g0: string; g1: string; g2: string; g3: string; heal: string; g: string; gg: string }

const POWER = [5000, 7000, 9000, 11000];
const SKILL = ["boost", "boost", "intercept", "twin-drive"] as const;

// Filler cards of a clan, added to a copy of the card DB: grade 0-3 normal units, a Heal trigger, a G unit and a G guardian
export function fillersFor(db: CardDB, clan: string, race: string, side: string): Fillers {
  const make = (id: string, c: Partial<Card>): string => {
    const key = `${FILLER}${side}/${clan}/${id}`;
    if (!db[key]) {
      db[key] = withNation({ key, ids: [key], name: `Filler ${side} ${id}`, format: ["G"], type: "normal", grade: 0, race, clan, abilities: [], text: "", critical: 1, ...c });
    }
    return key;
  };
  const unit = (g: number) => make(`G${g}`, { grade: g, power: POWER[g], shield: g < 3 ? (g === 0 ? 10000 : 5000) : 0, skill: SKILL[g] });
  return {
    g0: unit(0), g1: unit(1), g2: unit(2), g3: unit(3),
    heal: make("HEAL", { type: "trigger", trigger: "heal", grade: 0, power: 5000, shield: 10000, triggerPower: 10000 }),
    g: make("GU", { type: "g-unit", grade: 4, power: 15000, powerPlus: true, skill: "triple-drive" }),
    gg: make("GG", { type: "g-guardian", grade: 4, shield: 15000 }),
  };
}

export class Builder {
  s: GameState;
  constructor(public db: CardDB, owner: PlayerId) {
    this.s = {
      seed: 7, rngState: 7, turn: 5, turnPlayer: owner, firstPlayer: owner, phase: "main", nextUid: 1, mulliganDone: ["me", "bot"],
      rodeThisTurn: true, strodeThisTurn: false, battlesThisTurn: 0, events: [], queue: [],
      players: { me: empty(), bot: empty() },
    };
  }
  inst(key: string, faceUp = true): CardInstance {
    if (!this.db[key]) throw new Error(`no card ${key}`);
    return { uid: `c${this.s.nextUid++}`, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] };
  }
  ps(p: PlayerId): PlayerState { return this.s.players[p]; }
  put(p: PlayerId, c: Circle, key: string): CardInstance { const i = this.inst(key); this.ps(p).circles[c] = i; return i; }
  add(p: PlayerId, pile: "hand" | "deck" | "drop" | "soul" | "damage" | "bind" | "gZone", key: string, n = 1, faceUp = pile !== "deck" && pile !== "gZone"): CardInstance[] {
    const out = Array.from({ length: n }, () => this.inst(key, faceUp));
    this.ps(p)[pile].push(...out);
    return out;
  }
  top(p: PlayerId, key: string): CardInstance { const i = this.inst(key, false); this.ps(p).deck.unshift(i); return i; }
  done(): GameState { refreshAwaiting(this.s); return this.s; }
}

const empty = (): PlayerState => ({ circles: {}, guardian: [], hand: [], deck: [], drop: [], soul: [], damage: [], gZone: [], bind: [], removed: [] });

// Every card instance in the game, wherever it is (a card found twice or lost shows up here)
export function allUids(s: GameState): string[] {
  const out: string[] = [];
  const walk = (i?: CardInstance) => { if (!i) return; out.push(i.uid); for (const u of i.soul ?? []) walk(u); };
  for (const ps of Object.values(s.players)) {
    for (const i of Object.values(ps.circles)) walk(i);
    for (const i of Object.values(ps.locked ?? {})) walk(i);
    walk(ps.heart); walk(ps.mate);
    for (const pile of [ps.guardian, ps.hand, ps.deck, ps.drop, ps.soul, ps.damage, ps.gZone, ps.bind, ps.removed]) for (const i of pile) walk(i);
  }
  walk(s.battle?.checkCard);
  return out;
}
