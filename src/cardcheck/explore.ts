// Plays a plan: the scripted actions at free decisions, and every answer to each ability's question (cards, circles, yes/no,
// which ability first, decline), checking after every step that the game is in a state a player can go on from
import { applyChange, apply, type Result } from "../engine/game";
import { RuleError, type CardDB } from "../engine/rules";
import { locate } from "../engine/state";
import type { Action, Decision, GameState } from "../engine/types";
import { nextLabel } from "../lib/board";
import { allUids } from "./board";
import type { Plan } from "./scenario";

export interface Finding { kind: string; detail: string; path: string[] }

export interface Explored {
  triggered: boolean;    // the checked ability was queued (or activated)
  started: boolean;      // it began resolving
  findings: Finding[];
  nodes: number;
  capped: boolean;       // stopped before every branch was played
  refused?: string;      // a scripted action the rules refused (e.g. an ACT whose cost can't be paid)
  startPath?: string[];  // the first path on which it began resolving
  startFrom?: GameState; // the state that path started from
}

const MAX_NODES = 1500;
const MAX_DEPTH = 80;
const PHASE_LABELS = new Set(["next.toMain", "next.toBattle", "next.endTurn", "next.afterRide"]);

interface Node { s: GameState; step: number; path: string[] }

export function explore(db: CardDB, plan: Plan): Explored {
  const out: Explored = { triggered: false, started: false, findings: [], nodes: 0, capped: false };
  const seen = new Set<string>();
  const find = (kind: string, detail: string, path: string[]) => {
    const id = `${kind}|${detail}`;
    if (seen.has(id)) return;
    seen.add(id);
    out.findings.push({ kind, detail, path });
  };
  const uids = allUids(plan.start).sort().join(",");
  const name = (s: GameState, uid: string) => { const at = locate(s, uid); return at ? db[at.inst.key].name : uid; };
  const watch = (s: GameState) => {
    if (s.queue.some((e) => e.uid === plan.uid && e.key === plan.key) || (s.resolving?.uid === plan.uid && s.resolving.key === plan.key)) out.triggered = true;
    if (s.resolving?.uid === plan.uid && s.resolving.key === plan.key) out.started = true;
  };
  const watchEvents = (r: Result) => {
    if (r.events.some((e) => e.code === "ability" && e.cardUid === plan.uid && (e.text.params?.label as string | undefined)?.includes(plan.label))) { out.triggered = true; out.started = true; }
    if (r.events.some((e) => e.code === "skip" && e.cardUid === plan.uid && JSON.stringify(e.text).includes(plan.label))) out.triggered = true;
  };

  const stack: Node[] = [{ s: plan.start, step: 0, path: [] }];
  while (stack.length) {
    if (out.nodes >= MAX_NODES) { out.capped = true; break; }
    const { s, step, path } = stack.pop()!;
    out.nodes++;
    watch(s);
    check(db, s, uids, path, find, name);
    if (s.winner || !s.awaiting || path.length > MAX_DEPTH) { if (path.length > MAX_DEPTH) out.capped = true; continue; }
    const d = s.awaiting;
    const branches: { label: string; run: () => Result; step: number; scripted?: boolean }[] = [];
    const scripted = plan.steps[step];
    if (isAnswer(d)) {
      for (const a of answers(s, d)) branches.push({ label: describe(s, d.player, a, name), run: () => apply(db, s, d.player, a), step });
    } else if (scripted && ("change" in scripted || scripted.player === d.player) && (d.kind !== "guard" || !("change" in scripted))) {
      if ("change" in scripted) branches.push({ label: scripted.what, run: () => applyChange(db, s, (st, o) => scripted.change(db, st, o)), step: step + 1 });
      else {
        const a = typeof scripted.action === "function" ? scripted.action(s) : scripted.action;
        branches.push({ label: describe(s, scripted.player, a, name), run: () => apply(db, s, scripted.player, a), step: step + 1, scripted: true });
      }
    } else if (d.kind === "guard") {
      branches.push({ label: `${d.player}: no guard`, run: () => apply(db, s, d.player, { type: "end-guard" }), step });
    } else if (d.kind === "trigger-target") {
      branches.push({ label: `${d.player}: trigger to VC`, run: () => apply(db, s, d.player, { type: "trigger-target", powerTo: "vc" }), step });
    } else continue;   // the scripted actions are done and the game is back to a free decision

    let accepted = 0;
    const refused: string[] = [];
    for (const br of branches) {
      try {
        const r = br.run();
        watchEvents(r);
        if (out.started && !out.startPath) { out.startPath = [...path, br.label]; out.startFrom = s; }
        accepted++;
        stack.push({ s: r.state, step: br.step, path: [...path, br.label] });
      } catch (e) {
        if (e instanceof RuleError && br.scripted) out.refused = `${br.label} → ${e.msg.key}`;
        else if (e instanceof RuleError) refused.push(`${br.label} → ${e.msg.key}`);
        else find("crash", `${br.label}: ${e instanceof Error ? e.message : String(e)}`, [...path, br.label]);
      }
    }
    if (branches.length && !accepted && refused.length) find("no-answer", `every answer to "${d.kind}" was refused: ${refused.join("; ")}`, path);
    else for (const r of refused) if (/order-queue|decline|choose/.test(r) || !isAnswer(d)) find("refused", r, path);
  }
  return out;
}

const isAnswer = (d: Decision) => d.kind === "order-queue" || d.kind === "choose" || d.kind === "select-target";

// Every answer worth trying: all orders and declines, every option, and for card choices the fewest, each single card, and the most
function answers(s: GameState, d: Decision): Action[] {
  const c = d.choice;
  if (d.kind === "order-queue") {
    const mine = s.queue.filter((e) => e.owner === d.player);
    const out: Action[] = [];
    mine.forEach((e, index) => {
      if (e.blocked) return;
      out.push({ type: "order-queue", index });
      if (e.optional) out.push({ type: "decline-queue", index });
    });
    out.push({ type: "pass-queue" });
    return out;
  }
  if (!c) return [];
  if (c.kind === "yesno") return [{ type: "choose", option: "yes" }, { type: "choose", option: "no" }];
  if (c.kind === "option") return c.options.map((option) => ({ type: "choose", option }));
  if (c.kind === "circle") return [...c.options.map((to) => ({ type: "select-target", uids: [], to }) as Action), ...(c.forced ? [] : [{ type: "select-target", uids: [] } as Action])];
  const sets = new Map<string, string[]>();
  const add = (u: string[]) => { if (u.length >= c.min && u.length <= c.max) sets.set([...u].sort().join(","), u); };
  add(c.options.slice(0, c.min));
  add(c.options.slice(0, c.max));
  for (const o of c.options.slice(0, 4)) add([o]);
  return [...sets.values()].map((uids) => ({ type: "select-target", uids }));
}

function describe(s: GameState, p: string, a: Action, name: (s: GameState, uid: string) => string): string {
  const parts = Object.entries(a).filter(([k]) => k !== "type").map(([k, v]) => {
    if (k === "uids" || k === "discardUids") return `${k}=[${(v as string[]).map((u) => name(s, u)).join(", ")}]`;
    if (k === "uid" || k === "cardUid" || k === "gUid") return `${k}=${name(s, v as string)}`;
    return `${k}=${String(v)}`;
  });
  return `${p}: ${a.type}${parts.length ? ` ${parts.join(" ")}` : ""}`;
}

// ---------- What must hold in every state ----------

function check(db: CardDB, s: GameState, uids: string, path: string[], find: (k: string, d: string, p: string[]) => void, name: (s: GameState, uid: string) => string) {
  const now = allUids(s);
  if (new Set(now).size !== now.length) find("cards", `a card is in two places: ${now.filter((u, i) => now.indexOf(u) !== i).map((u) => name(s, u)).join(", ")}`, path);
  else if ([...now].sort().join(",") !== uids) find("cards", `cards lost or created (${now.length} cards, expected ${uids.split(",").length})`, path);
  if (!s.winner && !s.awaiting) find("stuck", "the game waits for nobody", path);
  const d = s.awaiting;
  if (!d) return;
  const c = d.choice;
  if (c?.kind === "cards") {
    if (!c.options.length) find("choice", `a card choice with no cards: ${c.prompt.key}`, path);
    if (c.min > c.max || c.min > c.options.length) find("choice", `a card choice that can't be answered: pick ${c.min}-${c.max} of ${c.options.length} (${c.prompt.key})`, path);
    if (new Set(c.options).size !== c.options.length) find("choice", `a card offered twice (${c.prompt.key})`, path);
    const lost = c.options.filter((u) => !locate(s, u) && s.battle?.checkCard?.uid !== u);
    if (lost.length) find("choice", `options that aren't anywhere: ${lost.join(", ")} (${c.prompt.key})`, path);
  }
  if ((c?.kind === "circle" || c?.kind === "option") && !c.options.length) find("choice", `a ${c.kind} choice with no options (${c.prompt.key})`, path);
  if (d.kind === "order-queue") {
    const mine = s.queue.filter((e) => e.owner === d.player);
    if (!mine.length) find("queue", "asked to order abilities but none of theirs is waiting", path);
    const open = mine.filter((e) => !e.blocked);
    // Choosing the order is for abilities that triggered together; a forced one that triggered on its own must not wait for a click
    const alone = open.filter((e) => !e.optional && !open.some((o) => o !== e && o.moment === e.moment));
    if (alone.length || (open.length === 1 && !open[0].optional)) find("forced-click", `a forced ability that didn't trigger together with another waits for a click: ${(alone.length ? alone : open).map((e) => e.label).join(", ")}`, path);
  }
  const label = nextLabel(s, db);
  if (d.player !== s.turnPlayer && label && PHASE_LABELS.has(label)) find("button", `the ${d.player} side (not the turn player) is shown the "${label}" button while deciding ${d.kind}`, path);
}
