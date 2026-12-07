// Board screen state and click handling; turns clicks into engine Actions
import { useEffect, useRef, useState } from "react";
import type { Bot } from "../bot/types";
import { cardByKey as db } from "../data/cards";
import { ANSWERS, allUnitsTrigger, apply, gGuardianBlocked, usableActs } from "../engine/game";
import { locate, playerMsg } from "../engine/state";
import { msg, type Msg } from "../i18n/msg";
import { fmt } from "../lib/format";
import { BEHIND, FRONT, RuleError, SAME_COLUMN, isSentinel, other, powerOf, shieldOf } from "../engine/rules";
import { activeConts, attackBan, guardianDiscardFilter, strideCostGrade, strideCostOk, strideSoulBlastOk, strideable } from "../engine/cont";
import { cardMatches } from "../engine/vocab/filters";
import type { Action, CardInstance, Circle, GameState, PlayerId, QueueEntry } from "../engine/types";
import type { RecordedAction } from "../replay/types";
import type { CardMove } from "../engine/zones";
import { BANNER_MS } from "./useBattlePops";
import { DEAL_GAP_MS, FLIP_MS, MOVE_MS, STRIDE_SHOW_MS } from "./useCardFlight";
import { abilitiesStarted, abilityResolving, breakOf, canBoost, canIntercept, columnOf, findCard, isTarget, returningToDeck, revealSteps, revealedBy, sourcePiles, type Light, type LogEntry, type Mode, type Sel, type ShownAbility, type Zone } from "../lib/board";

const BOT_DELAY_MS = 500;   // pause between bot actions so you can follow along (after what its last action set off has finished showing)
const BOT_TRIGGER_MS = 1800;   // the bot's trigger stays on show (lands, turns face up, glows) before the bot gives its effect
const REVEAL_MS = 800;      // how long revealed cards stay on show before going on
const RESULT_MS = 900;      // a battle's result (HIT / GUARD) stays on show this long, guardians still on GC, before the board goes on
const ABILITY_MS = 1000;    // how long an ability the other side started stays on show (at least: one still resolving stays until it's done)
const TICK_MS = 100;
const SHUFFLE_MS = 900;     // the deck's shuffle animation
// Answers an ability offers, as words: look-top's top or bottom, choose's Counter Charge or Soul Charge; the rest (numbers) as they are
const OPTION_LABELS: Record<string, Msg> = { top: msg("btn.keepTop"), bottom: msg("btn.toBottom"), soul: msg("btn.toSoul") };
function optionLabel(o: string): Msg | string {
  const charge = o.match(/^(CC|SC|draw)\((≤?)(\d+)\)$/);
  if (!charge) return OPTION_LABELS[o] ?? o;
  const n = Number(charge[3]);
  if (charge[1] === "draw") return msg("btn.drawN", { n });
  if (charge[1] === "SC" && charge[2]) return msg("btn.soulChargeUpTo", { n });
  return msg(charge[1] === "CC" ? "btn.counterCharge" : "btn.soulCharge", { n });
}

// A button in the middle bar; title = what it does, shown on hover
export interface QuestionButton { label: Msg | string; title?: string; disabled?: boolean; onClick: () => void }

// The board at one step, with the history and all actions up to that step (used for undo and saving replays)
interface Snapshot { s: GameState; log: LogEntry[]; actions: RecordedAction[] }

// An online match as seen by this client: seat = our side; actions = every action of the match so far in order (initial already includes
// the ones present when the board was created); send = hand our own new actions to the match;
// outOfSync = this board refused one of the other player's actions (tell them)
export interface OnlineSeat { seat: PlayerId; actions: RecordedAction[]; send: (done: RecordedAction[]) => void; outOfSync?: () => void }

// Every online action played, in the console: set localStorage "debug-online" to "1" and reload
const traceOnline = (() => { try { return globalThis.localStorage?.getItem("debug-online") === "1"; } catch { return false; } })();

// bot: the bot playing the "bot" side (none = control both sides yourself)
// view: replay viewer (shows the board with the given history; clicks don't affect the game); questions: the question waiting
// is shown as the player answering sees it (prompt, choice panel, answer buttons), and answering does nothing (the sandbox)
// online: the other side is a player on another client; there is no undo, since actions already sent can't be taken back
const guardiansLeave = (s: GameState, st: GameState) =>
  (["me", "bot"] as const).some((p) => s.players[p].guardian.length > 0 && st.players[p].guardian.length === 0);

// A replay step played forward by one: shown as it was in the game (revealed cards, results, abilities of both sides)
export interface ReplayStep { prev: GameState; entries: LogEntry[]; moves: CardMove[]; done: RecordedAction }
export interface BoardView { log: LogEntry[]; questions?: boolean; play?: ReplayStep; onBusy?: (busy: boolean) => void }

export function useBoard(initial: GameState, bot?: Bot, view?: BoardView, online?: OnlineSeat) {
  const readOnly = !!view;
  const showQuestions = !view || !!view.questions;
  const [s, setS] = useState(initial);
  const [log, setLog] = useState<LogEntry[]>(view?.log ?? []);
  const [actions, setActions] = useState<RecordedAction[]>([]);
  const [past, setPast] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);
  const [sel, setSel] = useState<Sel | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [inspect, setInspectUid] = useState<string>();   // the card last clicked, shown in the right panel
  const [hover, setHover] = useState<string>();         // hand card under the mouse (shown in the inspector temporarily)
  const [pile, setPile] = useState<{ player: PlayerId; zone: Zone; circle?: Circle } | null>(null);
  const [choicePicks, setChoicePicks] = useState<string[]>([]);
  const [error, setError] = useState<Msg>();
  const [latest, setLatest] = useState<CardMove[]>([]);   // the other side's latest units placed on VC/RC (outlined until we act)
  const [menu, setMenu] = useState<string>();           // a card with an ACT or a waiting ability was clicked: its abilities in a menu beside it
  const [opened, setOpened] = useState(false);
  const [flight, setFlight] = useState<{ s: GameState; moves: CardMove[] }>();   // the cards the last action moved, in order (animated one step after another)          // a pending ability was just opened by clicking: Cancel on its first question goes back
  const [trigArmed, setTrigArmed] = useState(false);    // the trigger card was clicked; the cursor shows what it will give
  const [popTo, setPopTo] = useState<number>();
  const [popsFrom, setPopsFrom] = useState(0);          // replay: log entries before here play no effects (they were jumped over)          // while cards are on show: the log entries up to here may play their effects (the battle's result waits)
  const [staged, setStaged] = useState(false);          // showing cards returning to the deck before the redraw, or revealed cards: undo/redo disabled
  const [reveal, setReveal] = useState<{ player: PlayerId; cards: CardInstance[]; drive: CardInstance[]; damage: CardInstance[] }>();   // cards shown in the middle of the board / drive and damage check cards on the battle bar
  const [millN, setMillN] = useState(0);                // "up to n" cards from the deck to the drop: how many pressed so far
  const [choiceMin, setChoiceMin] = useState(false);    // card choice dialog minimized to look at the board
  const [shownMin, setShownMin] = useState(false);      // the panel of cards off the field (waiting abilities, a question about them) hidden until the board changes
  useEffect(() => setShownMin(false), [s]);

  const [desync, setDesync] = useState(false);
  const [shownAbility, setShownAbility] = useState<ShownAbility>();   // the other side's ability on show in the middle (one at a time)
  const [holding, setHolding] = useState(false);   // a stride or a Limit Break / Generation Break banner is on show: ability and question panels wait until it is done
  const holdRef = useRef(false);
  const abilityQueue = useRef<ShownAbility[]>([]);
  const abilityTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const revealing = useRef(false);   // revealed cards are covering the middle of the board
  const [shuffling, setShuffling] = useState<Partial<Record<PlayerId, boolean>>>({});   // decks being shuffled (animation)
  const applied = useRef(online?.actions.length ?? 0);   // online: how many of the match's actions this board has played

  const actor = s.awaiting?.player;
  const remote: PlayerId | undefined = bot ? "bot" : online && other(online.seat);   // the side someone else plays
  const botTurn = !!remote && actor === remote && !s.winner;
  // Both sides pick their mulligan at the same time; one confirmed before its turn waits here and is played once the other side has
  const [queuedMull, setQueuedMull] = useState<string[]>();
  const mullSide = remote ? other(remote) : actor;
  const mulliganing = !readOnly && s.phase === "setup" && !!s.awaiting && !!mullSide && !s.mulliganDone.includes(mullSide) && !queuedMull;
  const choice = s.awaiting?.choice;
  const ordering = s.awaiting?.kind === "order-queue";
  const trig = choice || ordering ? undefined : s.battle?.pendingTrigger;
  const healing = mode?.kind === "trigger" && !!mode.powerTo && trig?.kind === "heal";   // the heal trigger's Power is placed: pick the damage card
  const guarding = s.step === "guard" && !!s.battle && actor !== s.turnPlayer;   // only the defender guards (the attacker may answer its own abilities during this step)
  // A card choice where every option is a unit on the board: choose on the board instead of in a dialog
  const fieldChoice = choice?.kind === "cards" && choice.options.every((u) => locate(s, u)?.zone === "circle") ? choice : undefined;
  const striding = s.phase === "ride" && s.step === "stride" && s.awaiting?.kind === "next-phase" && !s.strodeThisTurn;
  // Abilities waiting for the player: yellow-bordered cards (sources), clicking turns them orange (active) and asks whether to use it
  // While an ability resolves and waits for an answer, the source card has an orange border
  const queued = ordering ? s.queue.filter((e) => e.owner === actor) : [];   // indexes match the order-queue action
  const offered = queued.filter((e) => !e.blocked);   // the ones that can be used now (the others wait their turn)
  // Their cards that aren't on the field (drop zone, bind, soul): shown in a panel, since only the pile would light up
  const waitingAway = [...new Set(offered.map((e) => e.uid))].filter((u) => { const f = findCard(s, u); return f && !f.circle; });
  // Every pending ability is optional: the player may do something else (call, move, use ACT), treated as declining
  const skippable = queued.length > 0 && queued.every((e) => e.optional);
  const acts = usableActs(db, s);                                                       // ACT usable in the main phase
  const active = choice && s.resolving ? [s.resolving.uid] : [];
  const sources = [...offered, ...acts].map((e) => e.uid).filter((u) => !active.includes(u));
  const waitingPiles = sourcePiles(s, sources), activePiles = sourcePiles(s, active);
  // Piles a card choice picks from (deck, drop...): green for both players, so the opponent sees where a card is being chosen even without the dialog
  const choicePiles = sourcePiles(s, choice?.kind === "cards" ? choice.options : []);

  // Replay viewer: stepping shows that step's board (no new board is created, so cards move continuously).
  // One step forward plays as it did in the game; any other jump drops what was on show and shows the board at once
  useEffect(() => {
    if (!view) return;
    stageTimers.current.forEach(clearTimeout);
    stageTimers.current = [];
    setReveal(undefined);
    revealing.current = false;
    holdRef.current = false;
    setHolding(false);
    setPopTo(undefined);
    setStaged(false);
    setLog(view.log);
    const p = view.play;
    if (p) present(p.prev, initial, p.entries, [p.done], p.moves, view.log.length - p.entries.length);
    else { setS(initial); showAbilities([], true); setPopsFrom(view.log.length); }
  }, [initial]);
  useEffect(() => { view?.onBusy?.(staged); }, [staged]);
  useEffect(() => { if (!error) return; const t = setTimeout(() => setError(undefined), 2600); return () => clearTimeout(t); }, [error]);
  // The mulligan selection mode exists only until our mulligan is confirmed
  useEffect(() => {
    if (mulliganing && !mode) setMode({ kind: "mulligan", picks: [] });
    if (!mulliganing && mode?.kind === "mulligan") setMode(null);
    if (trig && mode?.kind !== "trigger") {
      // Ultima: the trigger's effects go to all units, so a heal asks only which damage card
      const all = allUnitsTrigger(s, trig.owner);
      setMode(all ? { kind: "trigger", powerTo: "vc" } : { kind: "trigger" });
      if (all && trig.owner === actor) setPile({ player: actor, zone: "damage" });
    }
  }, [s, mode, trig, mulliganing]);

  // Click a card anywhere: show its details; a card with a waiting ability or an ACT to use opens its menu of abilities
  // (Use opens the ability's first question; Cancel there closes it and the ability keeps waiting)
  function setInspect(uid: string) {
    if (findCard(s, uid)) setInspectUid(uid);
    if (choiceMin && s.resolving?.uid === uid) setChoiceMin(false);   // the resolving card brings its hidden choices back
    const usable = !botTurn && !readOnly && (offered.some((e) => e.uid === uid) || acts.some((e) => e.uid === uid));
    setMenu(usable ? uid : undefined);
  }

  // Use from the card's menu: the player already read the cost there, so the ability starts by paying it (its first question is the cost's)
  function openQueued(i: number) {
    act({ type: "order-queue", index: i });
    setOpened(!online);
  }

  // The card the right panel shows: the one under the mouse (hovered), the last one clicked (inspected); with its Power on a circle
  const hovered = () => withPower(hover);
  const inspected = () => withPower(inspect);
  function withPower(uid?: string) {
    const f = uid ? findCard(s, uid) : undefined;
    if (!f) return undefined;
    return { ...f, power: f.circle ? powerOf(db, s.players[f.player], f.circle) : undefined };
  }

  // then: a follow-up action computed from the new state (continues only if legal)
  // The bot's turn: only accept actions from the bot (fromBot); player clicks have no effect
  function act(action: Action, then?: (st: GameState) => Action | undefined, fromBot = false) {
    if (!actor || readOnly || botTurn !== fromBot) return;
    try {
      const done: RecordedAction[] = [];
      const events = [], moves: CardMove[] = [];
      let base = s;
      if (skippable && !ANSWERS.includes(action.type)) {
        const r0 = apply(db, s, actor, { type: "pass-queue" });
        base = r0.state;
        events.push(...r0.events);
        moves.push(...r0.moves);
        done.push({ player: actor, action: { type: "pass-queue" } });
      }
      const r = apply(db, base, actor, action);
      let st = r.state;
      events.push(...r.events);
      moves.push(...r.moves);
      const entries = events.map((e) => ({ ...e, turn: st.turn }));
      done.push({ player: actor, action });
      const follow = then?.(st);
      if (follow && st.awaiting && (!online || st.awaiting.player === online.seat)) {
        try {
          const p2 = st.awaiting.player;
          const r2 = apply(db, st, p2, follow);
          st = r2.state;
          entries.push(...r2.events.map((e) => ({ ...e, turn: st.turn })));
          moves.push(...r2.moves);
          done.push({ player: p2, action: follow });
        } catch (e) { if (!(e instanceof RuleError)) throw e; }
      }
      if (online) {
        if (traceOnline) console.info("[online] local", applied.current, JSON.stringify(done.map((r) => r.action)));
        online.send(done);
        applied.current += done.length;
      }
      commit(st, entries, done, moves);
    } catch (e) {
      if (e instanceof RuleError) setError(e.msg); else throw e;
    }
  }

  // Show the new board after actions were played: the mulligan's cards go back to the deck first, revealed cards stay on show for a moment
  // The other side's abilities, one after another, each for at least ABILITY_MS of time on screen (doesn't hold up the game).
  // Revealed cards cover the middle of the board, so the clock waits while they are shown.
  // The same ability of the same card used again right after is one showing (×n). fresh: the game now waits on us, so the
  // abilities still queued from before are dropped (they would cover the board while we decide); only this move's are shown
  function showAbilities(list: ShownAbility[], fresh: boolean) {
    if (fresh) { clearTimeout(abilityTimer.current); abilityQueue.current = []; setShownAbility(undefined); }
    const q = abilityQueue.current, idle = !q.length;
    for (const a of list) {
      const last = q.at(-1);
      if (last && last.inst.uid === a.inst.uid && last.tag === a.tag) last.times = (last.times ?? 1) + 1;
      else q.push(a);
    }
    if (!idle) { setShownAbility({ ...q[0] }); return; }
    if (!list.length) return;
    const step = () => {
      const a = abilityQueue.current[0];
      setShownAbility(a && { ...a });
      if (!a) return;
      const tick = (left: number) => abilityTimer.current = setTimeout(() => {
        const more = revealing.current || holdRef.current ? left : left - TICK_MS;
        if (more > 0) tick(more); else { abilityQueue.current.shift(); step(); }
      }, TICK_MS);
      tick(ABILITY_MS);
    };
    step();
  }

  function commit(st: GameState, entries: LogEntry[], done: RecordedAction[], moves: CardMove[]) {
    bot?.observe?.(entries);
    // The other side's move: remember the units it placed on the field; our own move clears them
    const placed = moves.filter((m) => m.to === "VC" || m.to === "RC");
    if (!remote || done.every((r) => r.player !== remote)) setLatest([]);
    else if (placed.length) setLatest(placed);
    setPast((h) => h.concat({ s, log, actions }));
    setFuture([]);
    setLog(log.concat(entries));
    setActions(actions.concat(done));
    present(s, st, entries, done, moves, log.length);
    clearUi();
  }

  // Timeouts of the steps on show (a replay stepping elsewhere cancels them)
  const stageTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (f: () => void, ms: number) => { stageTimers.current.push(setTimeout(f, ms)); };

  // Show the move from s to st: its revealed cards one step at a time, the battle's result while the board holds, then st.
  // logBefore: the log's length before entries (their battle result waits until the cards on show are done)
  function present(s: GameState, st: GameState, entries: LogEntry[], done: RecordedAction[], moves: CardMove[], logBefore: number) {
    const shown = revealedBy(entries, st);
    // A stride flies after the cards discarded for it have landed
    const strideMs = entries.some((e) => e.code === "stride") ? STRIDE_SHOW_MS + (moves.some((m) => m.from === "hand" && m.to === "drop") ? MOVE_MS : 0) : 0;
    const holdMs = strideMs + entries.filter((e) => breakOf(db, st, e)).length * BANNER_MS;
    if (holdMs) {
      holdRef.current = true;
      setHolding(true);
      later(() => { holdRef.current = false; setHolding(false); }, holdMs);
    }
    if (readOnly) showAbilities(view?.questions ? [] : abilitiesStarted(db, entries, st), false);
    else if (remote) showAbilities(abilitiesStarted(db, entries, st, remote), !!st.awaiting && st.awaiting.player !== remote);
    const shuffled = [...new Set(entries.filter((e) => e.text.key === "log.shuffle" || e.text.key === "log.returnToDeck").map((e) => e.player))];
    if (shuffled.length) {
      setShuffling(Object.fromEntries(shuffled.map((p) => [p, true])));
      setTimeout(() => setShuffling({}), SHUFFLE_MS);
    }
    const result = entries.some((e) => e.code === "hit" || e.code === "no-hit");
    const mull = done.find((r) => r.action.type === "mulligan" && r.action.returnUids.length);
    if (mull?.action.type === "mulligan") {
      const n = mull.action.returnUids.length;
      setS(returningToDeck(s, mull.player, mull.action.returnUids));
      setStaged(true);
      later(() => { setS(st); setStaged(false); }, MOVE_MS + (n - 1) * DEAL_GAP_MS);   // redraw once the last card reaches the deck
    } else if (shown) {
      const steps = revealSteps(s, shown, st);
      setStaged(true);
      setPopTo(logBefore);
      const finish = () => { setS(st); setReveal(undefined); revealing.current = false; setStaged(false); };
      // The battle's result shows after the drive checks, before the damage checks (on the board as it was, if nothing was driven)
      const resultAt = result ? steps.findIndex((x) => x.check?.kind === "damage") : -1;
      let resulted = false;
      const play = (i: number) => {
        if (i === resultAt && !resulted) {
          resulted = true;
          if (i === 0) { const hold = structuredClone(s); hold.awaiting = undefined; setS(hold); }
          setPopTo(undefined);
          later(() => play(i), RESULT_MS);
          return;
        }
        if (i === steps.length) { setPopTo(undefined); if (result && resultAt < 0) later(finish, RESULT_MS); else finish(); return; }
        setS(steps[i].s);
        setReveal({ player: shown.player, cards: steps[i].cards, drive: steps[i].drive, damage: steps[i].damage });
        revealing.current = steps[i].cards.length > 0;
        later(() => play(i + 1), MOVE_MS + REVEAL_MS + (steps[i].check ? FLIP_MS : 0));   // a check card (on the battle bar, or as a trigger) turns over
      };
      play(0);
    } else if (result || guardiansLeave(s, st)) {
      // The battle ended without revealing cards (no drive check): its result shows on the board as it was (the attacked
      // unit still there, guardians still on GC) before the board goes on
      const hold = structuredClone(s);
      hold.awaiting = undefined;
      setS(hold);
      setStaged(true);
      later(() => { setS(st); setFlight({ s: st, moves }); setStaged(false); }, RESULT_MS);
    } else { setS(st); setFlight({ s: st, moves }); }
  }

  // Online: play the opponent's new actions (after any cards on show have finished, so each step starts from the settled board)
  useEffect(() => {
    if (!online || staged || desync || !s.awaiting) return;   // no awaiting = not dealt yet (or the game is over)
    const fresh = online.actions.slice(applied.current);
    if (!fresh.length) return;
    if (traceOnline) console.info("[online] remote", applied.current, JSON.stringify(fresh.map((r) => r.action)));
    applied.current += fresh.length;
    let st = s;
    const entries: LogEntry[] = [], moves: CardMove[] = [];
    try {
      for (const r of fresh) {
        const res = apply(db, st, r.player, r.action);
        st = res.state;
        entries.push(...res.events.map((e) => ({ ...e, turn: st.turn })));
        moves.push(...res.moves);
      }
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      const zones = (p: "me" | "bot") => ({ hand: st.players[p].hand.map((h) => h.uid).join(" "), deckTop: st.players[p].deck.slice(0, 5).map((h) => h.uid).join(" "), drop: st.players[p].drop.map((h) => h.uid).join(" "), damage: st.players[p].damage.map((h) => h.uid).join(" "), soul: st.players[p].soul.map((h) => h.uid).join(" ") });
      console.error("[online] desync: a remote action was refused " + JSON.stringify({ applied: applied.current - fresh.length, fresh, error: e.msg.key, phase: st.phase, step: st.step, turn: st.turn, me: zones("me"), bot: zones("bot") }));
      setDesync(true);
      online.outOfSync?.();
      return;
    }
    commit(st, entries, fresh, moves);
  }, [online?.actions, staged, desync]);

  // The bot's turn: let the bot think and send an action (cancelled if the state changes before it finishes, e.g. undo).
  // It waits like a player would: until a stride, a break banner and its abilities on show have finished
  useEffect(() => {
    if (!bot || !botTurn || holding || shownAbility) return;
    let alive = true;
    const decision = s.awaiting!;
    const t = setTimeout(() => {
      bot.decide(s, decision).then((a) => { if (alive) act(a, undefined, true); }, (e) => console.error(e));
    }, decision.kind === "trigger-target" ? BOT_TRIGGER_MS : BOT_DELAY_MS);
    return () => { alive = false; clearTimeout(t); };
  }, [s, bot, botTurn, holding, !!shownAbility]);

  useEffect(() => {
    if (!queuedMull) return;
    if (s.phase !== "setup") { setQueuedMull(undefined); return; }
    if (actor !== mullSide || staged || holding) return;
    setQueuedMull(undefined);
    act({ type: "mulligan", returnUids: queuedMull });
  }, [s, queuedMull, staged, holding]);

  // Undo/redo one action at a time (state and log go back together)
  // Playing the bot: skip the points where the bot decides, stopping on the player's turn
  function travel(back: boolean) {
    let from = back ? past : future;
    let to = back ? future : past;
    let cur: Snapshot = { s, log, actions };
    do {
      const nx = from.at(-1);
      if (!nx) break;
      from = from.slice(0, -1);
      to = to.concat(cur);
      cur = nx;
    } while (bot && cur.s.awaiting?.player === "bot" && !cur.s.winner);
    if (cur.s === s) return;
    (back ? setPast : setFuture)(from);
    (back ? setFuture : setPast)(to);
    setS(cur.s);
    setLog(cur.log);
    setActions(cur.actions);
    clearUi();
  }

  // A heal trigger that will heal, with damage cards that differ (face up/down or card): the player picks which one, after the Power target
  function healPick(p: PlayerId) {
    const ps = s.players[p];
    return trig?.kind === "heal" && ps.damage.length > 0 && ps.damage.length >= s.players[other(p)].damage.length
      && new Set(ps.damage.map((d) => `${d.key}:${d.faceUp}`)).size > 1;
  }

  function clearUi() {
    setMenu(undefined);
    setOpened(false);
    setSel(null);
    setMode(null);
    setChoicePicks([]);
    setMillN(0);
    setTrigArmed(false);
    setChoiceMin(false);
    setHover(undefined);
  }

  function clickHand(p: PlayerId, inst: CardInstance) {
    if (p === remote) return;   // the opponent's hand is face down, can't be viewed
    setInspect(inst.uid);
    if (mode?.kind === "mulligan") {
      if (p === mullSide) setMode({ ...mode, picks: mode.picks.includes(inst.uid) ? mode.picks.filter((u) => u !== inst.uid) : mode.picks.concat(inst.uid) });
      return;
    }
    if (botTurn) return;
    if (actor && p !== actor) { setError(msg("err.turnOf", { player: playerMsg(actor) })); return; }
    if (choice || (ordering && !skippable) || offered.some((e) => e.uid === inst.uid)) return;
    if (guarding && mode?.kind !== "gguard") {
      const picks = mode?.kind === "guard" ? mode.picks : [], intercept = mode?.kind === "guard" ? mode.intercept : [];
      // A card an effect bans from guarding (Yggdrasil, Fenrir, Aphross) says why at once instead of when the guard is sent
      const ban = s.battle?.guardGradeBan;
      if (!picks.includes(inst.uid) && ban !== undefined && db[inst.key].grade >= ban) { setError(msg("err.guardGradeBan", { grade: ban })); return; }
      if (!picks.includes(inst.uid) && s.players[p].noSentinelGuard && isSentinel(db[inst.key])) { setError(msg("err.noSentinelGuard")); return; }
      const next = picks.includes(inst.uid) ? picks.filter((u) => u !== inst.uid) : picks.concat(inst.uid);
      setMode(next.length || intercept.length ? { kind: "guard", picks: next, intercept } : null);
      return;
    }
    if (mode?.kind === "stride") {
      const picks = mode.picks.includes(inst.uid) ? mode.picks.filter((u) => u !== inst.uid) : mode.picks.concat(inst.uid);
      setMode({ ...mode, picks });
      return;
    }
    if (mode?.kind === "gguard") {
      if (db[inst.key].trigger !== "heal") { setError(msg("ui.pickHealDiscard")); return; }
      setMode({ ...mode, discardUid: mode.discardUid === inst.uid ? undefined : inst.uid });
      return;
    }
    setSel(sel?.kind === "hand" && sel.uid === inst.uid ? null : { kind: "hand", player: p, uid: inst.uid });
  }

  function clickCircle(p: PlayerId, c: Circle) {
    const unit = s.players[p].circles[c];
    if (unit) setInspect(unit.uid);
    if (botTurn) return;
    if (choice?.kind === "circle") {
      if (p === choice.side && choice.options.includes(c)) act({ type: "select-target", uids: [], to: c });
      return;
    }
    if (fieldChoice) { if (unit && fieldChoice.options.includes(unit.uid)) toggleChoicePick(unit.uid); return; }
    if (choice || (ordering && !skippable) || (unit && offered.some((e) => e.uid === unit.uid))) return;
    const mine = p === actor;
    // Trigger: click the trigger card first, then choose the unit to receive the effect
    if (mine && mode?.kind === "trigger" && trig) {
      if (!unit || !trigArmed) return;
      if (trig.kind === "critical" || trig.kind === "stand") {
        if (!mode.powerTo) {
          const canStand = Object.entries(s.players[p].circles).some(([rc, u]) => rc !== "vc" && u?.rested);
          if (trig.kind === "stand" && !canStand) { act({ type: "trigger-target", powerTo: c }); return; }
          setMode({ kind: "trigger", powerTo: c });
          return;
        }
        act({ type: "trigger-target", powerTo: mode.powerTo, extraTo: c });
      } else if (healPick(p)) { setMode({ kind: "trigger", powerTo: c }); setPile({ player: p, zone: "damage" }); }   // then pick the damage card to heal
      else act({ type: "trigger-target", powerTo: c });
      return;
    }
    if (mine && guarding && unit && canIntercept(c) && c !== s.battle?.target && mode?.kind !== "gguard") {   // the attacked unit can't intercept
      const picks = mode?.kind === "guard" ? mode.picks : [], intercept = mode?.kind === "guard" ? mode.intercept : [];
      const next = intercept.includes(c) ? intercept.filter((x) => x !== c) : intercept.concat(c);
      setMode(picks.length || next.length ? { kind: "guard", picks, intercept: next } : null);
      return;
    }
    if (mine && sel?.kind === "hand") {
      if (s.phase === "ride" && s.step === "ride" && c === "vc") { act({ type: "ride", uid: sel.uid }); return; }
      if (s.phase === "main" && c !== "vc") { act({ type: "call", uid: sel.uid, to: c }); return; }
    }
    if (mine && s.phase === "main" && sel?.kind === "circle" && SAME_COLUMN[sel.circle] === c) {
      act({ type: "move", from: sel.circle, to: c });
      return;
    }
    if (s.phase === "battle" && s.step === "attack" && !mine && FRONT.includes(c) && unit && sel?.kind === "attack") {
      if (!sel.front) { setError(msg("ui.pickAttackerFirst")); return; }
      act({ type: "attack", attacker: sel.col, target: c, booster: sel.back ? BEHIND[sel.col] : undefined });
      return;
    }
    // Choose attacker/booster: in the same column, click to add/remove either card; clicking another column starts over
    if (mine && unit && s.phase === "battle" && s.step === "attack") {
      const col = columnOf(c), isFront = c === col;
      if (isFront && unit.rested) { setError(msg("err.restedAttack")); return; }
      const ban = isFront && attackBan(db, s, p, c);
      if (ban) { setError(msg(ban, { card: db[unit.key].name })); return; }
      if (!isFront && !canBoost(db, unit)) { setError(msg("err.boostGrade")); return; }
      const cur = sel?.kind === "attack" && sel.col === col ? sel : { kind: "attack" as const, player: p, col, front: false, back: false };
      const next = isFront ? { ...cur, front: !cur.front } : { ...cur, back: !cur.back };
      setSel(next.front || next.back ? next : null);
      return;
    }
    if (mine && unit) setSel(sel?.kind === "circle" && sel.circle === c ? null : { kind: "circle", player: p, circle: c });
  }

  function clickPileCard(p: PlayerId, zone: Zone, inst: CardInstance) {
    setInspect(inst.uid);
    if (healing && mode?.kind === "trigger" && mode.powerTo && zone === "damage" && p === actor) { act({ type: "trigger-target", powerTo: mode.powerTo, healUid: inst.uid }); setPile(null); return; }
    if (offered.some((e) => e.uid === inst.uid)) { setPile(null); return; }
    // Stride paid with a Soul Blast (Amaruda): soul cards are picked like hand cards
    if (zone === "soul" && p === actor && mode?.kind === "stride") {
      const picks = mode.picks.includes(inst.uid) ? mode.picks.filter((u) => u !== inst.uid) : mode.picks.concat(inst.uid);
      setMode({ ...mode, picks });
      return;
    }
    // A drop zone or soul card's ACT (e.g. Granblue calling itself back): the dialog closes on its menu
    if ((zone === "drop" || zone === "soul") && p === actor && acts.some((e) => e.uid === inst.uid)) { setPile(null); return; }
    if (zone !== "gZone" || p !== actor) return;
    const type = db[inst.key].type;
    // A face-down G unit, or Neon Gyze face up (its ULTIMATE STRIDE works from the G zone)
    if (s.phase === "ride" && s.step === "stride" && strideable(db, inst)) { setMode({ kind: "stride", gUid: inst.uid, picks: mode?.kind === "stride" ? mode.picks : [] }); setPile(null); }
    if (inst.faceUp) return;
    // A G zone card's ACT (e.g. Sebreeze): the dialog closes on its menu
    if (acts.some((e) => e.uid === inst.uid)) setPile(null);
    if (guarding && type === "g-guardian") {
      const why = gGuardianBlocked(db, s, p);
      if (why) { setError(why); return; }
      const heals = s.players[p].hand.filter((c) => cardMatches(db[c.key], guardianDiscardFilter(db[inst.key]), { db }));
      setMode({ kind: "gguard", gUid: inst.uid, discardUid: heals.length === 1 ? heals[0].uid : undefined });   // only one Heal, choose it automatically
      setSel(null);
      setPile(null);
    }
  }

  function toggleChoicePick(uid: string) {
    if (choice?.kind !== "cards") return;
    setChoicePicks((ps) => ps.includes(uid) ? ps.filter((x) => x !== uid) : ps.length >= choice.max ? [...ps.slice(1), uid] : [...ps, uid]);
    setInspect(uid);
  }

  // Clicking your own card on GC while waiting to guard: return that card to where it came from (hand, or the RC it intercepted from)
  // Done by going back to before that card was placed, then replaying the following actions without it (abilities caused by that card disappear too)
  function unguard(uid: string): boolean {
    if (online || readOnly || botTurn || s.awaiting?.kind !== "guard" || !actor) return false;
    if (!s.players[actor].guardian.some((g) => g.uid === uid)) return false;
    let i = past.length - 1;
    while (i >= 0 && past[i].s.players[actor].guardian.some((g) => g.uid === uid)) i--;
    if (i < 0) return false;
    const base = past[i];
    const circle = (Object.entries(base.s.players[actor].circles) as [Circle, CardInstance | undefined][]).find(([, u]) => u?.uid === uid)?.[0];
    const redo: RecordedAction[] = [];
    for (const r of actions.slice(base.actions.length)) {
      const a = r.action;
      if (a.type !== "guard" || r.player !== actor) { redo.push(r); continue; }
      const next = { ...a, uids: a.uids.filter((u) => u !== uid), intercept: a.intercept?.filter((c) => c !== circle) };
      if (next.uids.length || next.intercept?.length) redo.push({ ...r, action: next });
    }
    let cur: Snapshot = base;
    const snaps: Snapshot[] = [];
    try {
      for (const r of redo) {
        snaps.push(cur);
        const res = apply(db, cur.s, r.player, r.action);
        cur = { s: res.state, log: cur.log.concat(res.events.map((e) => ({ ...e, turn: res.state.turn }))), actions: cur.actions.concat(r) };
      }
    } catch (e) {
      if (e instanceof RuleError) { setError(msg("err.unguard")); return true; }
      throw e;
    }
    setPast(past.slice(0, i).concat(snaps));
    setFuture([]);
    setS(cur.s);
    setLog(cur.log);
    setActions(cur.actions);
    clearUi();
    return true;
  }

  // Close an ability just opened: go back to before the card was clicked (not counted as a redo-able step)
  function cancelOpened() {
    const prev = past.at(-1);
    if (!prev) return;
    setPast(past.slice(0, -1));
    setS(prev.s);
    setLog(prev.log);
    setActions(prev.actions);
    clearUi();
  }

  // The menu of the clicked card: one row per ability it can use now. A waiting ability: Use opens it (Skip when it is the only
  // one waiting and may be declined); an ACT: Use plays it. The same ability triggered by several events names the card each is about
  function cardMenu() {
    const uid = menu;
    const f = uid ? findCard(s, uid) : undefined;
    if (!uid || !f || botTurn || readOnly) return undefined;
    const card = db[f.inst.key];
    const abilityAt = (index: number) => [...card.abilities, ...(f.inst.grants ?? [])][index];
    const close = (go: () => void) => () => { setMenu(undefined); go(); };
    const waiting = queued.map((e, i) => ({ e, i })).filter(({ e }) => e.uid === uid && !e.blocked);
    const about = (e: QueueEntry) => {
      const u = e.event && "uid" in e.event ? e.event.uid : undefined;
      const on = u && u !== e.uid ? findCard(s, u) : undefined;
      return waiting.filter((w) => w.e.key === e.key).length > 1 && on ? db[on.inst.key].name : undefined;
    };
    const rows = [
      ...waiting.map(({ e, i }) => ({ key: `q${i}`, ability: e.ability, about: about(e), waiting: true,
        use: close(() => openQueued(i)), skip: offered.length === 1 && skippable ? close(next) : undefined })),
      ...acts.filter((a) => a.uid === uid).map((a) => ({ key: `a${a.index}`, ability: abilityAt(a.index), about: undefined, waiting: false,
        use: close(() => act({ type: "activate", cardUid: uid, abilityIndex: a.index })), skip: undefined })),
    ];
    return rows.length ? { uid, card, rows, close: () => setMenu(undefined) } : undefined;
  }

  // First question of an ability just opened by clicking: the decline/skip button becomes Cancel.
  // Picking one of the ability's effects needs no Cancel: opening the ability already said to use it (two buttons at most)
  function question(): { prompt?: Msg; buttons: QuestionButton[] } | undefined {
    const q = baseQuestion();
    if (!opened || !s.resolving || !choice || choice.kind === "option") return q;
    const cancel = { label: msg("btn.cancel"), onClick: cancelOpened };
    const keep = (q?.buttons ?? []).filter((b) => typeof b.label === "string" || !["btn.no", "btn.none", "btn.chooseNone"].includes(b.label.key));
    return { prompt: q?.prompt ?? s.awaiting?.prompt, buttons: [...keep, cancel] };
  }

  // Question in the middle bar: an ability chosen by clicking (yes/no), or a question while an ability resolves (yes/no, choose effect, choose circle)
  function baseQuestion(): { prompt?: Msg; buttons: QuestionButton[] } | undefined {
    const yes = msg("btn.yes"), no = msg("btn.no");
    if (botTurn || !showQuestions) return undefined;
    // Stride step: stride = click the G zone, pick a G unit, then pick hand cards to discard (total grade 3+)
    if (striding && mode?.kind === "stride") {
      const gs = mode.picks.reduce((n, u) => n + strideCostGrade(db, s, actor!, findCard(s, u)!.inst), 0);
      const g = mode.gUid && db[findCard(s, mode.gUid)!.inst.key].name;
      const gUid = mode.gUid, discardUids = mode.picks;
      const buttons = [{ label: msg("btn.cancel"), onClick: () => setMode(null) }];
      const picked = mode.picks.map((u) => findCard(s, u)!.inst);
      const fromHand = picked.every((c) => s.players[actor!].hand.some((h) => h.uid === c.uid));
      const gCard = gUid && db[findCard(s, gUid)!.inst.key];
      if (gCard && (fromHand ? strideCostOk(db, s, actor!, gCard, picked) : strideSoulBlastOk(db, s, actor!, gCard, picked))) buttons.unshift({ label: msg("btn.stride"), onClick: () => act({ type: "stride", gUid, discardUids }) });
      // A card that lets the stride be paid with a Soul Blast instead (Amaruda) says so: soul cards are picked from the soul pile
      const sb = activeConts(db, s, actor!, "stride-cost-sb")[0]?.code.pos[0];
      return { prompt: msg(sb ? "q.strideOrSoul" : "q.stride", { g: g ?? msg("q.pickGUnit"), n: gs, sb: sb ?? "" }), buttons };
    }
    // Guard: pick hand cards or a G guardian, then confirm
    if (guarding && mode?.kind === "gguard") {
      const g = findCard(s, mode.gUid)!.inst;
      const gCard = { card: db[g.key].name, shield: shieldOf(db, { ...g, mods: [] }) };
      const cancel = { label: no, onClick: () => setMode(null) };
      if (!mode.discardUid) return { prompt: msg("q.gGuardPickHeal", gCard), buttons: [cancel] };
      return { prompt: msg("q.gGuardConfirm", { ...gCard, discard: db[findCard(s, mode.discardUid)!.inst.key].name }), buttons: [
        { label: yes, onClick: () => act({ type: "call-g-guardian", gUid: mode.gUid, discardUid: mode.discardUid! }) }, cancel,
      ] };
    }
    // Guard: the cards picked so far (tap one again to put it back); the other answer, not guarding, is the phase button
    if (guarding && mode?.kind === "guard") {
      const { picks: uids, intercept } = mode;
      return { buttons: [{ label: msg("btn.guardWith", { n: uids.length + intercept.length }), onClick: () => act({ type: "guard", uids, intercept }) }] };
    }
    if (fieldChoice) {
      const ok = choicePicks.length >= fieldChoice.min && choicePicks.length <= fieldChoice.max;
      return { buttons: ok ? [{ label: yes, onClick: () => act({ type: "select-target", uids: choicePicks }) }] : [] };
    }
    if (choice?.kind === "cards" && choiceMin) return { prompt: s.awaiting?.prompt, buttons: [{ label: msg("btn.showChoices"), onClick: () => setChoiceMin(false) }] };
    // Cards to choose in the choice panel: the primary chooses the cards picked; choosing none is the other answer
    if (choice?.kind === "cards" && (!choice.by || choice.by === actor)) {
      const ok = choicePicks.length >= choice.min && choicePicks.length <= choice.max && choicePicks.length > 0;
      return { prompt: s.awaiting?.prompt, buttons: [
        { label: msg("btn.choose"), disabled: !ok,
          onClick: () => act({ type: "select-target", uids: choicePicks }) },
        ...(choice.min === 0 ? [{ label: msg("btn.chooseNone"), onClick: () => act({ type: "select-target", uids: [] }) }] : []),
      ] };
    }
    const prompt = s.awaiting?.prompt;
    if (choice?.kind === "circle") return { prompt, buttons: choice.forced ? [] : [{ label: msg("btn.none"), onClick: () => act({ type: "select-target", uids: [] }) }] };
    if (choice?.kind === "yesno") return { prompt, buttons: [{ label: yes, onClick: () => act({ type: "choose", option: "yes" }) }, { label: no, onClick: () => act({ type: "choose", option: "no" }) }] };
    // Up to n cards into the drop: one button adds a card each press (up to n), the other puts that many
    if (choice?.kind === "option" && choice.prompt.key === "choice.millUpTo") {
      const most = Math.max(...choice.options.map(Number));
      return { prompt, buttons: [
        { label: msg("btn.millMore", { n: millN, most }), disabled: millN >= most, onClick: () => setMillN(millN + 1) },
        { label: msg("btn.millN", { n: millN }), onClick: () => act({ type: "choose", option: String(millN) }) },
      ] };
    }
    if (choice?.kind === "option") return { prompt, buttons: choice.options.map((o) => ({ label: optionLabel(o), onClick: () => act({ type: "choose", option: o }) })) };
  }

  // Phase button: pending abilities are treated as declined (forced ones resolve automatically in order), then continue if still on the same step
  function next() {
    if (s.awaiting?.kind === "guard") { act({ type: "end-guard" }); return; }
    if (!ordering) { act({ type: "next-phase" }); return; }
    const at = `${s.turn}:${s.phase}:${s.step}`;
    act({ type: "pass-queue" }, (st) => `${st.turn}:${st.phase}:${st.step}` !== at ? undefined
      : st.awaiting?.kind === "next-phase" ? { type: "next-phase" } : st.awaiting?.kind === "guard" ? { type: "end-guard" } : undefined);
  }

  return {
    s, log, error, actor,
    shownLog: popTo ?? log.length,   // log entries whose effects (battle result) may show now
    popsFrom,
    moves: flight?.s === s ? flight.moves : undefined,
    lightOf: (uid: string): Light =>
      trig && !botTurn && uid === s.battle?.checkCard?.uid ? (trigArmed ? "active" : "source")
      : healing && s.players[actor!].damage.some((d) => d.uid === uid) ? "can"
      : fieldChoice?.options.includes(uid) ? (choicePicks.includes(uid) ? "chosen" : "can")
      : (striding || mode?.kind === "stride") && s.players[actor!]?.gZone.some((g) => g.uid === uid && strideable(db, g)) ? (mode?.kind === "stride" && mode.gUid === uid ? "chosen" : "can")
      : active.includes(uid) ? "active" : sources.includes(uid) ? "source" : undefined,
    // Trigger: click the revealed check card and the cursor shows what it will give (the trigger's Power first, then Critical/Stand); the unit chosen for Power shows the value in advance
    // Only the trigger's owner arms it; the other player (or the side the bot plays) just inspects the card
    clickCheck: (uid: string) => { setInspect(uid); if (trig && !botTurn && uid === s.battle?.checkCard?.uid) setTrigArmed(true); },
    trigTip: trig && trigArmed
      ? mode?.kind === "trigger" && mode.powerTo ? { text: trig.kind === "critical" ? msg("tip.critical", { v: "+1" }) : trig.kind === "heal" ? msg("tip.heal") : msg("tip.stand"), kind: "cri" } : { text: msg("tip.power", { v: `+${fmt(trig.power)}` }), kind: "pow" }
      : undefined,
    trigBonus: trig && mode?.kind === "trigger" && mode.powerTo ? { player: trig.owner, bonus: { [mode.powerTo]: trig.power } as Partial<Record<Circle, number>> }
      : fieldChoice?.bonus?.stat === "power" ? { player: actor!, bonus: Object.fromEntries(choicePicks.map((u) => [locate(s, u)!.circle!, fieldChoice.bonus!.value])) as Partial<Record<Circle, number>> }
      : undefined,
    // Choosing the unit to receive the effect on the board: the cursor shows what it will get (until all are chosen)
    choiceTip: fieldChoice?.bonus && choicePicks.length < fieldChoice.max
      ? { text: msg(`tip.${fieldChoice.bonus.stat}`, { v: `${fieldChoice.bonus.value > 0 ? "+" : ""}${fmt(fieldChoice.bonus.value)}` }), kind: fieldChoice.bonus.stat === "critical" ? "cri" : "pow" }
      : undefined,
    fieldChoice: !!fieldChoice, choiceMin, setChoiceMin, shownMin, setShownMin,
    pileLight: (p: PlayerId, zone: string): Light =>
      healing && p === actor && zone === "damage" ? "can"
      : (striding || mode?.kind === "stride") && p === actor && zone === "gZone" ? (mode?.kind === "stride" && mode.gUid ? "chosen" : "can")
      : activePiles[p].has(zone) ? "active" : waitingPiles[p].has(zone) ? "source" : choicePiles[p].has(zone) ? "can" : undefined,
    choice, ordering, trig, guarding, mode, choicePicks, pile,
    selUid: sel?.kind === "hand" ? sel.uid : sel?.kind === "circle" ? s.players[sel.player].circles[sel.circle]?.uid : undefined,
    // Units chosen to attack/boost (red border) and the Power the boost will give
    // A declared battle: attacker/booster red border, target red dashed border (the defender sees who attacks whom)
    battleMarks: s.battle ? {
      [s.turnPlayer]: { atk: [s.battle.attacker, s.battle.booster].filter((c): c is Circle => !!c), aimed: [] as Circle[] },
      [s.turnPlayer === "me" ? "bot" : "me"]: { atk: [] as Circle[], aimed: [s.battle.target] },
    } as Record<PlayerId, { atk: Circle[]; aimed: Circle[] }> : undefined,
    // Shield from the currently selected cards (shown in advance on the guard number) and whether a sentinel is among them
    guardPreview: guarding ? (() => {
      const uids = mode?.kind === "guard" ? [...mode.picks, ...mode.intercept.map((c) => s.players[actor!].circles[c]!.uid)] : mode?.kind === "gguard" ? [mode.gUid] : [];
      const insts = uids.map((u) => findCard(s, u)!.inst);
      return { shield: insts.reduce((n, i) => n + shieldOf(db, i), 0), sentinel: insts.some((i) => isSentinel(db[i.key])) };
    })() : undefined,
    attackPick: sel?.kind === "attack" ? {
      player: sel.player,
      circles: [sel.front && sel.col, sel.back && BEHIND[sel.col]].filter((c): c is Circle => !!c),
      bonus: sel.front && sel.back ? { [sel.col]: powerOf(db, s.players[sel.player], BEHIND[sel.col]!) } as Partial<Record<Circle, number>> : {},
    } : undefined,
    picks: mode && "picks" in mode && mode.kind !== "guard" ? mode.picks : mode?.kind === "gguard" && mode.discardUid ? [mode.discardUid] : [],
    // Chosen to guard but not yet confirmed (blue): hand cards and the circles of intercepting rear-guards
    guardPicks: mode?.kind === "guard" ? mode.picks : [],
    interceptPicks: mode?.kind === "guard" ? mode.intercept : [],
    inspected, hovered,
    setHover,
    isTarget: (p: PlayerId, c: Circle) => (mode?.kind !== "trigger" || trigArmed) && isTarget({ s, db, actor, choice, sel, mode }, p, c),
    // Mulligan at game start (once per player): choosing no cards = keep the hand
    mulligan: mulliganing && mode?.kind === "mulligan"
      ? { picks: mode.picks.length, confirm: () => (actor === mullSide ? act({ type: "mulligan", returnUids: mode.picks }) : setQueuedMull(mode.picks)) }
      : undefined,
    deselect: sel ? () => setSel(null) : undefined,
    actUids: acts.map((a) => a.uid),
    latest: readOnly ? [] : latest.filter((m) => locate(s, m.uid)?.zone === "circle"),   // a hand card or unit is picked: put it back
    undo: past.length && !readOnly && !staged && !online ? () => travel(true) : undefined,
    redo: future.length && !readOnly && !staged && !online ? () => travel(false) : undefined,
    act, unguard, clickHand, clickCircle, clickPileCard, toggleChoicePick, question, next, cardMenu,
    canNext: !botTurn && !readOnly && (s.awaiting?.kind === "next-phase" || s.awaiting?.kind === "guard" || ordering),
    botTurn, hiddenHand: remote, reveal, desync, shuffling,
    holding,
    shownAbility: holding ? undefined : shownAbility ?? (staged ? undefined
      : remote && !readOnly ? abilityResolving(db, s, remote)
      : readOnly && !view?.questions && s.resolving ? abilityResolving(db, s, s.resolving.owner) : undefined),
    actions, readOnly, showQuestions,
    waitingAway: botTurn || !showQuestions ? [] : waitingAway, menuOpen: !!menu,
    setInspect, setPile,
    setState: setS,   // replace the whole board, used when dealing after Start
  };
}

export type BoardModel = ReturnType<typeof useBoard>;
