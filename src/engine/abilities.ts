// The ability resolver: catch events → queue the AUTO abilities they trigger → resolve each ability step by step,
// stopping to ask the player midway. What each code means lives in vocab/ (one registry for every code).
import { costWords } from "./vocab/costWords";
import { msg, type Msg } from "../i18n/msg";
import { parseCode } from "./code";
import { RC, lostAll, other, type CardDB } from "./rules";
import { ev, locate, playerMsg, win, type Out } from "./state";
import type { Ability, CardInstance, Circle, GameState, PlayerId, QueueEntry, Resolving, TriggerEvent } from "./types";
import { OPS, canDoCode, canPayCode, delayOf, isPassive, runCode, withoutDelay } from "./vocab";
import { condsHold } from "./vocab/conditions";
import { willLeave } from "./vocab/ops/units";
import { TIMINGS } from "./vocab/timings";
import type { Ctx } from "./vocab/types";

export type ResumeHandlers = Record<string, (db: CardDB, s: GameState, out: Out) => void>;

// "Name [AUTO]"; a card with several abilities of that kind numbers them in card text order ("[AUTO 2]"), a granted one says so,
// so two of one card's abilities waiting at once can be told apart
function label(db: CardDB, inst: CardInstance, ab: Ability, key: string) {
  const name = db[inst.key].name;
  if (key.startsWith("g")) return `${name} [${ab.kind}, granted]`;
  const same = db[inst.key].abilities.filter((a) => a.kind === ab.kind);
  return same.length > 1 ? `${name} [${ab.kind} ${same.indexOf(ab) + 1}]` : `${name} [${ab.kind}]`;
}

// An ACT by index: printed abilities first, then granted ones (key "g<n>", same as granted AUTO)
export function actAt(db: CardDB, inst: CardInstance, index: number): { key: string; ab?: Ability } {
  const printed = db[inst.key].abilities;
  return index < printed.length ? { key: String(index), ab: printed[index] } : { key: "g" + (index - printed.length), ab: inst.grants?.[index - printed.length] };
}

function abilitiesOf(db: CardDB, inst: CardInstance, grants: Ability[]): [string, Ability][] {
  return [
    ...db[inst.key].abilities.map((a, i) => [String(i), a] as [string, Ability]),
    ...grants.map((a, i) => ["g" + i, a] as [string, Ability]),
  ];
}

// Is a card at `where` (a circle, "guardian", "hand", ...) in a zone the ability works from ("VC", "RC", "VC/RC", "GC", "hand", "drop")?
export function abilityZoneOk(zone: string | undefined, where: string): boolean {
  if (!zone) return true;
  return zone.split("/").some((z) =>
    z === "VC" ? where === "vc" : z === "RC" ? RC.includes(where as Circle) : z === "GC" ? where === "guardian"
      : z === "hand" || z === "drop" || z === "soul" || z === "bind" ? where === z : z === "G zone" ? where === "gZone" : false);
}

export const worksFromPile = (ab: Ability, pile: "drop" | "soul") => !!ab.zone?.split("/").includes(pile);
const autoFrom = (db: CardDB, inst: CardInstance, zone: "drop" | "bind" | "G zone") => db[inst.key].abilities.some((a) => a.kind === "AUTO" && !!a.zone?.split("/").includes(zone));

export function condOk(db: CardDB, s: GameState, owner: PlayerId, inst: CardInstance, key: string, ab: Ability, phase: "trigger" | "resolve"): boolean {
  return condsHold({ db, s, owner, source: inst, key }, ab.cond, phase);
}

// ---------- Catch events → queue ----------

// Send an event, then check right away which AUTO abilities trigger (using card positions at the moment the event happened)
export function emit(db: CardDB, s: GameState, e: TriggerEvent) {
  s.events.push(e);
  collectTriggers(db, s);
}

function triggers(db: CardDB, s: GameState, ab: Ability, e: TriggerEvent, uid: string, owner: PlayerId): boolean {
  if (ab.kind !== "AUTO" || !ab.timing) return false;
  const c = parseCode(ab.timing);
  return !!TIMINGS[c.name]?.matches(e, c, uid, owner, db, s);
}

function collectTriggers(db: CardDB, s: GameState) {
  for (const e of s.events.splice(0)) {
    for (const p of [s.turnPlayer, other(s.turnPlayer)]) {
      const ps = s.players[p];
      const cands: { inst: CardInstance; where: string; grants: Ability[] }[] = [];
      for (const [c, inst] of Object.entries(ps.circles)) if (inst) cands.push({ inst, where: c, grants: inst.grants ?? [] });
      for (const g of ps.guardian) cands.push({ inst: g, where: "guardian", grants: g.grants ?? [] });
      // The card the event is about may have just left the board: it can still trigger its own ability (with the grants it had)
      const selfUid = "uid" in e && e.player === p ? e.uid : undefined;
      // Drop zone and bind zone cards with an AUTO that works from there (e.g. "at the beginning of your ride phase"); the card the event is about is added below
      for (const zone of ["drop", "bind"] as const) for (const d of ps[zone]) if (d.uid !== selfUid && autoFrom(db, d, zone)) cands.push({ inst: d, where: zone, grants: [] });
      for (const g of ps.gZone) if (g.uid !== selfUid && autoFrom(db, g, "G zone")) cands.push({ inst: g, where: "gZone", grants: [] });
      const known = selfUid ? cands.find((c) => c.inst.uid === selfUid) : undefined;
      if (selfUid) {
        const at = locate(s, selfUid);
        const captured = e.kind === "move" ? e.grants : [];
        if (known) known.grants = [...known.grants, ...captured];
        else if (at) cands.push({ inst: at.inst, where: at.zone, grants: captured });
      }
      for (const { inst, where, grants } of cands) {
        if (lostAll(inst)) continue;   // lose-all-abilities: no ability triggers
        for (const [key, ab] of abilitiesOf(db, inst, grants)) {
          if (!triggers(db, s, ab, e, inst.uid, p)) continue;
          if (inst.usedThisTurn.includes(`lost:${key}`)) continue;   // lose-ability: this ability is gone until the end of the turn
          // Only a card that has left the field skips the zone check: one still on a circle (e.g. attacking from VC) needs its ability's zone,
          // and so does one moving between other zones (a soul card going to the drop zone doesn't have its (RC) ability)
          const leftField = e.kind !== "move" || ["VC", "RC", "GC"].includes(e.from);
          if ((inst.uid !== selfUid || known || !leftField) && !abilityZoneOk(ab.zone, where)) continue;
          if (!condOk(db, s, p, inst, key, ab, "trigger")) continue;
          // A 1/turn ability already waiting: it can resolve only once, so this event joins that offer
          const waiting = once(ab) && s.queue.find((q) => q.owner === p && q.uid === inst.uid && q.key === key && !q.carry);
          if (waiting) { (waiting.more ??= []).push(e); continue; }
          s.queue.push({ owner: p, uid: inst.uid, key, ability: ab, event: e, label: label(db, inst, ab, key), optional: isOptional(ab), moment: s.moment, gen: inst.gen ?? 0 });
        }
      }
    }
  }
}

// Once per turn / per battle: triggers waiting together are one offer (their cards are "that card")
const once = (ab: Ability) => !!ab.cond?.some((c) => c === "1/turn" || c === "1/battle");

// AUTO abilities the player may decline: marked optional, has a cost, or the first effect is a "may" (starter calling itself, choosing to hollow)
const MAY_FIRST = /^(call\(self→(RC|GC)(, to=[\w-]+)?\)|hollow\(self\))$/;
export const isOptional = (ab: Ability) => !!ab.optional || !!ab.cost?.length || MAY_FIRST.test(ab.effect[0] ?? "");

// ---------- Delayed steps ("at the end of that battle / turn, ...") ----------

// Queue the ability parts waiting for this moment; they resolve like forced AUTO abilities
export function releaseDelayed(s: GameState, at: "battle-end" | "turn-end") {
  const now = (s.delayed ?? []).filter((d) => d.at === at);
  if (!now.length) return;
  s.delayed = s.delayed!.filter((d) => d.at !== at);
  s.queue.push(...now.map((d) => ({ ...d.entry, moment: s.moment })));
}

// A step with at=…: it and the steps after it wait for that moment, keeping what the earlier steps did
function delay(db: CardDB, s: GameState, r: Resolving, out: Out) {
  const op = r.ops[r.i], at = delayOf(op)!;
  const effect = [withoutDelay(op), ...r.ops.slice(r.i + 1)];
  const entry: QueueEntry = { owner: r.owner, uid: r.uid, key: r.key, ability: { kind: "AUTO", effect }, event: r.event, label: r.label, optional: false, carry: { done: r.done, at }, gen: r.gen };
  (s.delayed ??= []).push({ at, entry });
  if (at === "turn-end") {
    for (const u of willLeave(stepCtx(db, s, r, out), effect[0])) { const l = locate(s, u); if (l) l.inst.leaving = true; }
  }
}

// ---------- Main loop ----------

// A new moment: abilities triggered from here on didn't trigger together with the ones before
export const nextMoment = (s: GameState) => { s.moment = (s.moment ?? 0) + 1; };

export function settle(db: CardDB, s: GameState, out: Out, resume: ResumeHandlers) {
  for (let guard = 0; guard < 2000; guard++) {
    if (s.winner) return;
    // rule action: a deck with 0 cards loses immediately, no need to wait for the draw
    const empty = [s.turnPlayer, other(s.turnPlayer)].find((q) => s.players[q].deck.length === 0);
    if (empty) { win(s, other(empty), out, msg("win.deckOut", { player: playerMsg(empty) })); return; }
    if (s.resolving) { if (!runResolving(db, s, out)) return; continue; }
    if (s.events.length) { collectTriggers(db, s); continue; }
    if (s.battle?.pendingTrigger) return;
    if (s.ordering && !s.queue.some((e) => e.owner === s.ordering)) s.ordering = undefined;
    const p = [s.turnPlayer, other(s.turnPlayer)].find((q) => s.queue.some((e) => e.owner === q));
    if (p) {
      const mine = s.queue.filter((e) => e.owner === p);
      // An ability that can't be used now isn't offered: it waits until the others are done, since they may make it usable
      // (e.g. hollow first, or CC before paying CB). Once none can be used, the first is skipped with a reason
      for (const e of mine) e.blocked = blocked(db, s, e) ? true : undefined;
      const open = mine.filter((e) => !e.blocked);
      if (!open.length) { startResolving(db, s, mine[0], out); continue; }
      const skip = mine.find((e) => e.passed && e.optional);
      if (skip) { declineEntry(s, skip, out); continue; }
      if (open.every((e) => e.passed)) { startResolving(db, s, open[0], out); continue; }
      // A forced ability that didn't trigger together with another waiting one resolves by itself; only abilities that
      // triggered at the same moment let the player choose which goes first
      const alone = open.length > 1 && open.find((e) => !e.optional && !open.some((o) => o !== e && o.moment === e.moment));
      if (alone) { startResolving(db, s, alone, out); continue; }
      if (open.length > 1 && !sameAbility(open)) { s.ordering = p; return; }   // wait for the owner to choose which one / which order
      else if (open[0].optional) return;   // one forced ability left (also after the player ordered the others): it resolves by itself
      startResolving(db, s, open[0], out);
      continue;
    }
    if (s.resume) { const r = s.resume; s.resume = undefined; nextMoment(s); resume[r](db, s, out); continue; }
    return;
  }
  throw new Error("ability resolution did not settle");
}

// The same ability of the same card waiting several times (e.g. several cards put into the soul at once): no order to choose
const sameAbility = (q: QueueEntry[]) => q.every((e) => e.uid === q[0].uid && e.key === q[0].key && !e.optional);

export function declineEntry(s: GameState, entry: QueueEntry, out: Out) {
  s.queue.splice(s.queue.indexOf(entry), 1);
  ev(out, "skip", entry.owner, msg("log.skip", { label: entry.label }), entry.uid);
}

const toResolving = (entry: QueueEntry, activated: boolean): Resolving => ({
  ...entry, ops: [...(entry.ability.cost ?? []), ...entry.ability.effect].filter((o) => !isPassive(o)),
  i: 0, asked: activated || !(entry.ability.cost?.length), confirmed: activated, local: {},
  done: Object.fromEntries(Object.entries(entry.carry?.done ?? {}).map(([k, v]) => [k, [...v]])), usedCircles: [],
  thatCards: entry.more?.length ? thatUids([entry]) : undefined,
});

// The cards the events of these entries were about (an entry may hold several events, see QueueEntry.more)
const thatUids = (entries: QueueEntry[]) => entries.flatMap((e) => [e.event, ...(e.more ?? [])]).map(eventUid).filter((u): u is string => !!u);

function stepCtx(db: CardDB, s: GameState, r: Resolving, out: Out): Omit<Ctx, "c"> {
  return { db, s, owner: r.owner, source: locate(s, r.uid)?.inst, key: r.key, r, out };
}

// Why a queued ability can't resolve right now (undefined = it can)
export function blocked(db: CardDB, s: GameState, entry: QueueEntry): Msg | undefined {
  if (entry.carry) return undefined;   // a delayed part: its conditions were checked when the ability first resolved
  const at = locate(s, entry.uid);
  // The old vanguard's "when it strides" ability can still resolve even though it's now the heart
  const asHeart = at?.zone === "heart" && entry.event?.kind === "stride";
  const where = at?.zone === "circle" ? at.circle! : asHeart ? "vc" : at?.zone ?? "";
  const self = entry.event && "uid" in entry.event && entry.event.uid === entry.uid;
  // The card left its zone (and maybe came back) while the ability waited: it is a new card, and the ability is gone
  if (at && entry.gen !== undefined && (at.inst.gen ?? 0) !== entry.gen) return msg("reason.moved");
  if (!at || ((!self || at.zone === "circle") && !abilityZoneOk(entry.ability.zone, where)) || !condOk(db, s, entry.owner, at.inst, entry.key, entry.ability, "resolve")) return msg("reason.condUnmet");
  const ctx = stepCtx(db, s, toResolving(entry, false), []);
  if (!costZero(at.inst, entry.key) && !(entry.ability.cost ?? []).every((code) => canPayCode(ctx, code))) return msg("reason.cannotPay");
  // A "you may" with no cost whose first step has nothing to work on (e.g. no card to choose): nothing to decide
  const first = entry.ability.effect[0];
  if (entry.optional && !entry.ability.cost?.length && first && !canDoCode(ctx, first)) return msg("reason.nothingToDo");
}

export function startResolving(db: CardDB, s: GameState, entry: QueueEntry, out: Out, activated = false) {
  s.queue.splice(s.queue.indexOf(entry), 1);
  const why = blocked(db, s, entry);
  if (why) { ev(out, "skip", entry.owner, msg("log.blocked", { label: entry.label, why }), entry.uid); return; }
  const r = toResolving(entry, activated);
  r.gen ??= locate(s, r.uid)?.inst.gen ?? 0;
  if (once(entry.ability)) {
    const same = s.queue.filter((e) => e.owner === entry.owner && e.uid === entry.uid && e.key === entry.key);
    if (same.length) r.thatCards = thatUids([entry, ...same]);
  }
  s.resolving = r;
  ev(out, "ability", entry.owner, msg("log.abilityStart", { label: entry.label }), entry.uid);
  if (r.asked) markUsed(s, r);
}

const eventUid = (e?: QueueEntry["event"]) => (e && "uid" in e ? e.uid : undefined);

// Hyakko's cost-zero on this ability of the vanguard (its next cost is 0)
const costZero = (inst: CardInstance, key: string) => inst.mods.find((m) => m.stat === "cost-zero" && m.ref === `${inst.uid}:${key}`);

// The ability is used: a cost made 0 (cost-zero) is paid by declaring it, and that change ends.
// Once a 1/turn ability is used, the same ability's other triggers waiting in the queue can't resolve this turn: drop them
// (their cards were already offered as "that card")
function markUsed(s: GameState, r: Resolving) {
  const inst = locate(s, r.uid)?.inst, zero = inst && costZero(inst, r.key);
  if (zero && r.ability.cost?.length) {
    inst!.mods = inst!.mods.filter((m) => m !== zero);
    r.ops = r.ability.effect.filter((o) => !isPassive(o));
  }
  if (!once(r.ability)) return;
  locate(s, r.uid)?.inst.usedThisTurn.push(r.ability.cond!.includes("1/turn") ? r.key : `${r.key}@${s.battlesThisTurn ?? 0}`);
  s.queue = s.queue.filter((e) => !(e.owner === r.owner && e.uid === r.uid && e.key === r.key));
}

function runResolving(db: CardDB, s: GameState, out: Out): boolean {
  const r = s.resolving!;
  if (!r.asked) {
    if (!r.answer) { r.choice = { kind: "yesno", prompt: msg("q.useCost", { label: r.label, cost: costWords(r.ability.cost!) }), cards: [r.uid] }; return false; }
    const yes = r.answer.option === "yes";
    r.answer = undefined;
    r.asked = true;
    if (!yes) { ev(out, "skip", r.owner, msg("log.skip", { label: r.label }), r.uid); s.resolving = undefined; return true; }
    markUsed(s, r);
  }
  while (r.i < r.ops.length) {
    if (delayOf(r.ops[r.i])) { delay(db, s, r, out); break; }
    nextMoment(s);
    // A step that moves the ability's own card (call this card, put it into the soul) keeps following it; a new card met later doesn't
    const before = locate(s, r.uid)?.inst.gen ?? 0;
    const ran = runCode(stepCtx(db, s, r, out), r.ops[r.i]);
    if (r.gen === before) r.gen = locate(s, r.uid)?.inst.gen ?? before;
    if (!ran) {
      // A card choice with only one possible answer (every option must be taken) answers itself
      const c = r.choice;
      if (c?.kind === "cards" && c.options.length > 0 && c.min === c.options.length) { r.answer = { uids: c.options }; r.choice = undefined; continue; }
      return false;
    }
    r.i++;
    r.local = {};
    r.answer = undefined;
    if (s.winner) break;
  }
  s.resolving = undefined;
  return true;
}
