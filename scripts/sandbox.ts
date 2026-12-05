// A practice table for Claude to try out card abilities: a scenario file sets up both sides (any cards in any zone, the deck order
// from the top), then Claude plays both sides from the command line. Every action is written to .temp/sandbox.json (a replay with
// a start board), which the app shows live at http://localhost:3000/?sandbox (dev server only). Uses the bundled cards and decks.
//   npm run sandbox -- new <scenario.yaml>     set up the board from a scenario; prints it and the first decision
//   npm run sandbox -- act '<json>' ['<json>' ...]   play actions in order, each by whoever the game waits for
//   npm run sandbox -- show                    print the board now
//   npm run sandbox -- play <scenario.yaml>    set up and play its play: steps, checking each expect: (as the scenario tests do)
//
// Scenario format: src/scenarios/build.ts (the board) and src/scenarios/run.ts (play: steps).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { cardByKey as db, cards } from "../src/data/cards";
import { apply } from "../src/engine/game";
import { RuleError } from "../src/engine/rules";
import type { Action, GameState } from "../src/engine/types";
import { translate } from "../src/i18n";
import type { Replay } from "../src/replay/types";
import { buildStart, type Scenario } from "../src/scenarios/build";
import { play } from "../src/scenarios/run";
import { table } from "./table";

const ROOT = join(import.meta.dirname, "..");
const SANDBOX_FILE = join(ROOT, ".temp/sandbox.json");

function build(sc: Scenario): Replay {
  const { start, decks } = buildStart(sc);
  return {
    version: 1, id: `sandbox-${Date.now()}`, createdAt: new Date().toISOString(), title: sc.title ?? "Sandbox",
    seed: start.seed, firstPlayer: start.firstPlayer, decks, start, actions: [], turn: start.turn, cards,
  };
}

function replay(r: Replay): GameState {
  let s = structuredClone(r.start!);
  for (const a of r.actions) s = apply(db, s, a.player, a.action).state;
  return s;
}

const view = table(db, { me: "Me", bot: "Bot" }, { label: { me: "ME (me)", bot: "BOT (bot)" }, open: ["me", "bot"], deckTop: 5 });
const print = (s: GameState) => console.log(`${view.board(s, "me")}\n${view.decision(s)}`);
const write = (r: Replay) => { mkdirSync(join(ROOT, ".temp"), { recursive: true }); writeFileSync(SANDBOX_FILE, JSON.stringify(r)); };
const load = (): Replay => {
  if (!existsSync(SANDBOX_FILE)) throw new Error("No sandbox yet: npm run sandbox -- new <scenario.yaml>");
  return JSON.parse(readFileSync(SANDBOX_FILE, "utf8"));
};

function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === "new") {
    if (!args[0]) throw new Error("Usage: npm run sandbox -- new <scenario.yaml>");
    const r = build(parse(readFileSync(args[0], "utf8")) as Scenario);
    write(r);
    print(r.start!);
  } else if (cmd === "act") {
    const r = load();
    let s = replay(r);
    try {
      for (const json of args) {
        const player = s.awaiting?.player;
        if (!player) throw new Error("The game isn't waiting for anyone");
        const action = JSON.parse(json) as Action;
        const res = apply(db, s, player, action);   // throws a RuleError if the action isn't allowed
        r.actions.push({ player, action });
        s = res.state;
        console.log(`> ${player}: ${json}\n${view.log(res.events)}`);
      }
    } finally {
      r.turn = s.turn;
      r.winner = s.winner;
      write(r);   // the actions before a refused one are kept
    }
    print(s);
  } else if (cmd === "play") {
    if (!args[0]) throw new Error("Usage: npm run sandbox -- play <scenario.yaml>");
    const sc = parse(readFileSync(args[0], "utf8")) as Scenario;
    const r = build(sc);
    const { s, done, failures } = play(r.start!, sc);
    r.actions = done;
    r.turn = s.turn;
    write(r);
    print(s);
    console.log(failures.length ? `FAILED\n${failures.join("\n")}` : `PASSED (${sc.play?.length ?? 0} steps)`);
    if (failures.length) process.exitCode = 1;
  } else if (cmd === "show") {
    print(replay(load()));
  } else {
    console.log("Commands: new <scenario.yaml> | act '<json>' ['<json>' ...] | show | play <scenario.yaml>");
  }
}

try { main(); } catch (e) { console.error(e instanceof RuleError ? translate("en", e.msg) : e instanceof Error ? e.message : e); process.exit(1); }
