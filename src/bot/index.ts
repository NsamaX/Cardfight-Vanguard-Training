// Every level uses all the bot has: decision rules, remembering cards the opponent revealed (drive checks, searches to hand), and
// playing every option forward in its head to the end of the turn (unknown cards randomized), then picking the best. None sees
// the opponent's hand or either deck's order. They differ in:
// Normal    = doesn't know the opponent's decklist: guesses it as shaped like its own deck plus every opponent card it has seen
// Hard      = knows the opponent's decklist (unknown cards are drawn from the cards of it not yet seen)
// Nightmare = Hard, and its checks have luck (engine/luck.ts)
// Beta      = Hard
import { other, type CardDB } from "../engine/rules";
import type { Action, Decision, Deck, GameEvent, GameState, PlayerId } from "../engine/types";
import { candidates, fallbacks, legal } from "./actions";
import { policy } from "./policy";
import { search, searchCandidates, type SearchConfig } from "./search";
import type { Bot } from "./types";
import { attachPools, guessDeck, viewFor, withHidden, type Reads } from "./view";

// Beta = Hard's settings; while in beta it's the only level players can pick
export type BotLevel = "beta" | "normal" | "hard" | "nightmare";
export const BOT_LEVELS: BotLevel[] = ["beta", "normal", "hard", "nightmare"];
export const SELECTABLE_BOT_LEVELS: BotLevel[] = ["beta"];

type LevelConfig = SearchConfig & { knowsDeck: boolean };
const SEARCH: SearchConfig = { ms: 1500, maxIter: 4000, horizon: 0, margin: 0.15 };
const CONFIG: Record<BotLevel, LevelConfig> = {
  beta: { ...SEARCH, knowsDeck: true },
  normal: { ...SEARCH, knowsDeck: false },
  hard: { ...SEARCH, knowsDeck: true },
  nightmare: { ...SEARCH, knowsDeck: true },
};

// Levels whose own checks have luck: the game is created with luck for the bot's side (createGame's luck option)
export const hasLuck = (level: BotLevel | "off" | undefined) => level === "nightmare";

export class VanguardBot implements Bot {
  readonly name: string;
  private readonly db: CardDB;
  private readonly xdb: CardDB;
  private readonly seen = new Set<string>();
  private readonly seed: { v: number };

  private readonly cfg: LevelConfig;

  // tune: search settings (used when measuring bots against each other, to think faster)
  constructor(db: CardDB, readonly level: BotLevel, private readonly decks: Record<PlayerId, Deck>, seed = Math.floor(Math.random() * 2 ** 31), tune?: Partial<SearchConfig>) {
    this.name = level;
    this.db = db;
    this.xdb = withHidden(db);
    this.seed = { v: seed | 1 };
    this.cfg = { ...CONFIG[level], ...tune };
  }

  // Track battles: did the opponent guard before taking damage?
  private guarded = false;
  private readonly reads: Reads = { oppPassive: 0 };

  observe(events: GameEvent[]) {
    for (const e of events) {
      if (e.cardUid && (e.code === "drive-check" || e.code === "reveal" || e.text.key === "log.searchHand" || e.text.key === "log.revealTop")) this.seen.add(e.cardUid);
      const opp = e.player !== this.side;
      if (e.code === "attack") this.guarded = false;
      if (opp && (e.code === "guard" || e.code === "intercept" || e.code === "g-guardian")) this.guarded = true;
      // Opponent at damage 4+ but let it through = probably little Shield in hand / heavy guard = gradually forget
      if (opp && e.code === "damage" && !this.guarded && Number(e.text.params?.n ?? 0) >= 5) this.reads.oppPassive++;
      if (opp && e.code === "guard" && this.reads.oppPassive > 0) this.reads.oppPassive -= 0.5;
    }
  }

  private side: PlayerId = "bot";

  async decide(state: GameState, decision: Decision): Promise<Action> {
    const p = decision.player;
    this.side = p;
    const cfg = this.cfg;
    const view = viewFor(state, p, this.seen);
    const q = other(p);
    const decks = cfg.knowsDeck ? this.decks : { [p]: this.decks[p], [q]: guessDeck(this.xdb, view, q, this.decks[p]) } as Record<PlayerId, Deck>;
    attachPools(this.xdb, view, decks, this.reads);
    let action: Action = policy(this.xdb, view, p);
    const cands = searchCandidates(this.xdb, view, p);
    if (cands.length > 1) action = (await search(this.xdb, view, decks, p, cands, cfg, this.seed)).action;
    // Check against the real game before sending (hidden information can make the planned action illegal)
    if (legal(this.db, state, p, action)) return action;
    for (const a of [...fallbacks(state), ...candidates(this.db, state, p)]) if (legal(this.db, state, p, a)) return a;
    throw new Error("bot found no legal action");
  }
}
