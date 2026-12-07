// Plays a scenario's `play` steps (build.ts sets up the board) and checks what must hold after them. Used by the scenario tests
// (content/scenarios/, scenarios.test.ts) and by `npm run sandbox -- play <file>`.
//   play:
//     - act: { type: activate, cardUid: "@Rookie Pirate, Gina", abilityIndex: 1 }   # played by whoever the game waits for
//     - act: { type: select-target, uids: ["@Seven Seas Shipmate, Nightalert"] }
//       refused: err.cannotPay   # the rules must refuse this action with this message key (any: whatever the reason); nothing changes
//     - expect:
//         awaits: choice.lookTopOrBottom   # the decision kind (next-phase, guard, order-queue, ...) or the question's message key
//         power: { me.vc: 26000, me.front_left: 11000 }
//         critical: { me.vc: 2 }
//         shield: { me.guardian: 25000 }   # a unit's Shield, or me.guardian: every guardian's Shield added up
//         units: { me.front_left: "Seven Seas Master Swordsman, Slash Shade", me.back_left: null }   # null: no unit there
//         count: { me.hand: 2, bot.damage: 1 }   # zones: hand deck drop soul damage bind gZone guardian
//         has: { me.drop: ["Witch Doctor of Powdered Bone, Negrobone"] }
//         lacks: { me.drop: ["Seven Seas Pillager, Nightspinel"] }
//         deckTop: { me: ["Witch of Frogs, Melissa"] }      # the top of the deck, first = top
//         deckBottom: { me: ["Battle Maiden, Kotonoha"] }   # the bottom of the deck, last = the very bottom
//         offers: ["Carl the Ghostie"]      # the cards the question waiting lets the player pick include these
//         notOffers: ["Doctor Rouge"]       # ... and not these
//         logs: [log.keepTop]     # message keys in the game log since the previous expect
//         noLogs: [log.toBottom]
// "@<card name>" in an action is that card's uid: among the cards the question offers first, then the side answering, then the other
// side; "@<card name>#2" is the second such card.
import { cardByKey as db } from "../data/cards";
import { apply } from "../engine/game";
import { en } from "../i18n/en";
import { attackPowerOf, criticalOf, RuleError, shieldOf } from "../engine/rules";
import type { Action, CardInstance, Circle, GameEvent, GameState, PlayerId, PlayerState } from "../engine/types";
import { cardOf, type Scenario } from "./build";

type Where = `${PlayerId}.${string}`;
export interface Expect {
  awaits?: string;
  power?: Record<Where, number>;
  critical?: Record<Where, number>;
  shield?: Record<Where, number>;
  units?: Record<Where, string | null>;
  count?: Record<Where, number>;
  has?: Record<Where, string[]>;
  lacks?: Record<Where, string[]>;
  deckTop?: Partial<Record<PlayerId, string[]>>;
  deckBottom?: Partial<Record<PlayerId, string[]>>;
  offers?: string[];
  notOffers?: string[];
  logs?: string[];
  noLogs?: string[];
}
export type PlayStep = { act: Record<string, unknown>; refused?: string } | { expect: Expect };

const ZONES = ["hand", "deck", "drop", "soul", "damage", "bind", "gZone", "guardian"] as const;
type PileZone = (typeof ZONES)[number];

function everyCard(ps: PlayerState): CardInstance[] {
  return [...Object.values(ps.circles).filter((c): c is CardInstance => !!c), ...ZONES.flatMap((z) => ps[z])];
}

// "@Name" / "@Name#2" → uid, everywhere in the action
function resolveRefs(s: GameState, player: PlayerId, value: unknown): unknown {
  if (Array.isArray(value)) return value.map((v) => resolveRefs(s, player, v));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveRefs(s, player, v)]));
  if (typeof value !== "string" || !value.startsWith("@")) return value;
  const [name, nth] = value.slice(1).split("#");
  const key = cardOf(name);
  const choice = s.awaiting?.choice;
  const offered = choice?.kind === "cards" ? choice.options : [];
  const pool = [...everyCard(s.players[player]), ...everyCard(s.players[player === "me" ? "bot" : "me"])];
  const ordered = [...pool.filter((c) => offered.includes(c.uid)), ...pool.filter((c) => !offered.includes(c.uid))];
  const found = ordered.filter((c) => c.key === key)[Number(nth ?? 1) - 1];
  if (!found) throw new Error(`no card ${value} on the board`);
  return found.uid;
}

function split(where: string): [PlayerId, string] {
  const [p, place] = where.split(".");
  if (p !== "me" && p !== "bot") throw new Error(`"${where}": start with me. or bot.`);
  return [p, place];
}

function unitAt(s: GameState, where: string): CardInstance | undefined {
  const [p, c] = split(where);
  return s.players[p].circles[c as Circle];
}

function pile(s: GameState, where: string): CardInstance[] {
  const [p, z] = split(where);
  if (!ZONES.includes(z as PileZone)) throw new Error(`"${where}": no zone ${z} (${ZONES.join(", ")})`);
  return s.players[p][z as PileZone];
}

const nameOf = (i?: CardInstance) => (i ? db[i.key].name : "nothing");

export function check(s: GameState, e: Expect, logs: GameEvent[]): string[] {
  const out: string[] = [];
  // a misspelt message key would make noLogs always pass and awaits always fail
  for (const k of [...(e.logs ?? []), ...(e.noLogs ?? []), ...(e.awaits?.includes(".") ? [e.awaits] : [])]) if (!(k in en)) out.push(`no message key ${k}`);
  if (e.awaits) {
    const a = s.awaiting;
    const now = ([a?.kind, a?.prompt?.key, a?.choice?.prompt.key] as (string | undefined)[]).filter((k): k is string => !!k);
    if (!now.includes(e.awaits)) out.push(`awaits ${e.awaits}, but the game waits for ${now.join(" / ") || "nothing"}`);
  }
  for (const [w, v] of Object.entries(e.power ?? {})) {
    const [p, c] = split(w);
    const got = unitAt(s, w) ? attackPowerOf(db, s.players[p], c as Circle) : undefined;
    if (got !== v) out.push(`${w} Power ${got ?? "(no unit)"}, expected ${v}`);
  }
  for (const [w, v] of Object.entries(e.critical ?? {})) {
    const u = unitAt(s, w);
    const got = u && criticalOf(db, u);
    if (got !== v) out.push(`${w} Critical ${got ?? "(no unit)"}, expected ${v}`);
  }
  for (const [w, v] of Object.entries(e.shield ?? {})) {
    const [p, c] = split(w);
    const units = c === "guardian" ? s.players[p].guardian : [unitAt(s, w)].filter((u): u is CardInstance => !!u);
    const got = units.length ? units.reduce((n, u) => n + shieldOf(db, u), 0) : undefined;
    if (got !== v) out.push(`${w} Shield ${got ?? "(no unit)"}, expected ${v}`);
  }
  for (const [w, v] of Object.entries(e.units ?? {})) {
    const u = unitAt(s, w);
    if (v === null ? u : u?.key !== cardOf(v)) out.push(`${w} has ${nameOf(u)}, expected ${v ?? "nothing"}`);
  }
  for (const [w, v] of Object.entries(e.count ?? {})) {
    const n = pile(s, w).length;
    if (n !== v) out.push(`${w} has ${n} cards, expected ${v}`);
  }
  for (const [w, names] of Object.entries(e.has ?? {})) {
    const keys = pile(s, w).map((c) => c.key);
    for (const n of names) {
      const i = keys.indexOf(cardOf(n));
      if (i < 0) out.push(`${w} lacks ${n}`); else keys.splice(i, 1);
    }
  }
  for (const [w, names] of Object.entries(e.lacks ?? {})) {
    for (const n of names) if (pile(s, w).some((c) => c.key === cardOf(n))) out.push(`${w} has ${n}, expected not`);
  }
  for (const [p, names] of Object.entries(e.deckTop ?? {}) as [PlayerId, string[]][]) {
    const got = s.players[p].deck.slice(0, names.length).map((c) => c.key);
    if (got.join() !== names.map(cardOf).join()) out.push(`${p} deck top is ${got.map((k) => db[k]?.name).join(", ")}, expected ${names.join(", ")}`);
  }
  for (const [p, names] of Object.entries(e.deckBottom ?? {}) as [PlayerId, string[]][]) {
    const got = s.players[p].deck.slice(-names.length).map((c) => c.key);
    if (got.join() !== names.map(cardOf).join()) out.push(`${p} deck bottom is ${got.map((k) => db[k]?.name).join(", ")}, expected ${names.join(", ")}`);
  }
  if (e.offers || e.notOffers) {
    const c = s.awaiting?.choice;
    const offered = c?.kind === "cards" ? c.options.map((u) => [...everyCard(s.players.me), ...everyCard(s.players.bot)].find((i) => i.uid === u)?.key) : [];
    if (c?.kind !== "cards") out.push(`offers: no card question waiting`);
    for (const n of e.offers ?? []) if (!offered.includes(cardOf(n))) out.push(`${n} isn't offered`);
    for (const n of e.notOffers ?? []) if (offered.includes(cardOf(n))) out.push(`${n} is offered, expected not`);
  }
  const keys: string[] = logs.map((l) => l.text.key);
  for (const k of e.logs ?? []) if (!keys.includes(k)) out.push(`no ${k} in the log (got: ${[...new Set(keys)].join(", ") || "nothing"})`);
  for (const k of e.noLogs ?? []) if (keys.includes(k)) out.push(`${k} in the log, expected not`);
  return out;
}

// Plays every step; stops at the first failure. Returns the state reached and the failures (empty = passed)
export function play(start: GameState, sc: Scenario): { s: GameState; failures: string[]; done: { player: PlayerId; action: Action }[] } {
  let s = start, logs: GameEvent[] = [];
  const done: { player: PlayerId; action: Action }[] = [];
  for (const [i, step] of (sc.play ?? []).entries()) {
    const at = `step ${i + 1}`;
    if ("expect" in step) {
      const failed = check(s, step.expect, logs);
      if (failed.length) return { s, done, failures: failed.map((f) => `${at}: ${f}`) };
      logs = [];
      continue;
    }
    const player = s.awaiting?.player;
    if (!player) return { s, done, failures: [`${at}: the game isn't waiting for anyone`] };
    let action: Action;
    try { action = resolveRefs(s, player, step.act) as Action; } catch (e) { return { s, done, failures: [`${at}: ${(e as Error).message}`] }; }
    try {
      const res = apply(db, s, player, action);
      if (step.refused) return { s, done, failures: [`${at}: ${JSON.stringify(step.act)} was allowed, expected refused (${step.refused})`] };
      s = res.state;
      logs.push(...res.events);
      done.push({ player, action });
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      if (step.refused && (step.refused === "any" || e.msg.key === step.refused)) continue;
      return { s, done, failures: [`${at}: ${JSON.stringify(step.act)} refused: ${e.msg.key}${step.refused ? `, expected ${step.refused}` : ""}`] };
    }
  }
  return { s, done, failures: [] };
}
