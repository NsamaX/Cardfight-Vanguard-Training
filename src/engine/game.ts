// G-era phase and battle mechanics + the hook into the ability system (abilities.ts)
// apply() takes state + an action and returns a new state + events; never modifies the old state, and randomizes only via the seed
import { actAt, blocked, condOk, declineEntry, emit, nextMoment, releaseDelayed, settle, startResolving, worksFromPile, type ResumeHandlers } from "./abilities";
import { collectMoves, drawCard, moveCard, moved, placeOnRC, retireUnit, returnGUnit, rideOnto, strideOnto, unlockAll, type CardMove } from "./zones";
import { activeConts, attackBan, attackTaxes, targetBan, contEffect, guardMin, guardianDiscardFilter, hasCont, immuneTo, isUltimate, payRuleCost, placeBanned, refreshContinuous, strideCostOk, strideSoulBlastOk, strideable, triggerPowerReplacement } from "./cont";
import { parseCode, quoted } from "./code";
import { cardMatches } from "./vocab/filters";
import { cloneState } from "./clone";
import { luckyCheck, shuffleDeck } from "./luck";
import { shuffle } from "./rng";
import { msg, type Msg } from "../i18n/msg";
import {
  BEHIND, FRONT, PLAYERS, RC, SAME_COLUMN, RuleError, attackPowerOf, bothVanguardsGrade3, canBoost, canIntercept, circleMsg, criticalOf, driveOf, isG, other, powerOf, shieldOf,
  isSentinel, lostAll,
  triggerPower,
  vcGrade,
  type CardDB,
} from "./rules";
import { abilityTag, ev, fieldUnits, locate, name, playerMsg, reset, takeFrom, win, type Out } from "./state";
import type { Action, CardInstance, Choice, GameEvent, GameState, PlayerId, PlayerState, Resolving } from "./types";

export interface NewGame {
  seed: number;
  decks: Record<PlayerId, import("./types").Deck>;
  firstPlayer: PlayerId;
  luck?: PlayerId[];   // players whose checks have luck (luck.ts)
}

export interface Result {
  state: GameState;
  events: GameEvent[];
  moves: CardMove[];   // cards moved, in order
}

function newInstance(s: GameState, key: string, faceUp = true): CardInstance {
  return { uid: "c" + s.nextUid++, key, rested: false, faceUp, hollowed: false, mods: [], usedThisTurn: [], grants: [] };
}

function emptyPlayer(): PlayerState {
  return { circles: {}, guardian: [], hand: [], deck: [], drop: [], soul: [], damage: [], gZone: [], bind: [], removed: [] };
}

// ---------- Create a game ----------

export function createGame(_db: CardDB, opts: NewGame): GameState {   // db kept for the same signature as the other engine entry points
  const s: GameState = {
    seed: opts.seed, rngState: opts.seed, turn: 0, turnPlayer: opts.firstPlayer, firstPlayer: opts.firstPlayer,
    phase: "setup", players: { me: emptyPlayer(), bot: emptyPlayer() }, nextUid: 1, mulliganDone: [],
    rodeThisTurn: false, strodeThisTurn: false, events: [], queue: [],
  };
  for (const p of PLAYERS) {
    const deck = opts.decks[p];
    const ps = s.players[p];
    const keys = Object.entries(deck.main).flatMap(([k, n]) => Array<string>(n).fill(k));
    keys.splice(keys.indexOf(deck.starter), 1);
    ps.circles.vc = newInstance(s, deck.starter, false);
    let shuffled: string[];
    [shuffled, s.rngState] = shuffle(keys, s.rngState);
    ps.deck = shuffled.map((k) => newInstance(s, k, false));
    ps.gZone = Object.entries(deck.g_zone).flatMap(([k, n]) => Array.from({ length: n }, () => newInstance(s, k, false)));
    ps.hand = ps.deck.splice(0, 5).map((c) => reset(c));
    if (opts.luck?.includes(p)) ps.luck = 0;
  }
  refreshAwaiting(s);
  return s;
}

// ---------- Entry point ----------

export const ANSWERS: Action["type"][] = ["choose", "select-target", "order-queue", "decline-queue", "pass-queue"];

export function apply(db: CardDB, state: GameState, player: PlayerId, action: Action): Result {
  if (state.winner) throw new RuleError("err.gameOver");
  if (state.awaiting && state.awaiting.player !== player) throw new RuleError("err.turnOf", { player: playerMsg(state.awaiting.player) });
  const busy = !!state.resolving || state.queue.length > 0;
  if (busy && !ANSWERS.includes(action.type)) throw new RuleError("err.resolveFirst");
  if (!busy && ANSWERS.includes(action.type)) throw new RuleError("err.noPendingAnswer");
  const s: GameState = cloneState(state);
  const out: Out = [];
  const { moves } = collectMoves(() => {
    refreshContinuous(db, s);
    nextMoment(s);
    HANDLERS[action.type](db, s, player, action as never, out);
    settle(db, s, out, RESUME);
    refreshContinuous(db, s);
    refreshAwaiting(s);
  });
  return { state: s, events: out, moves };
}

// A change made by a tool rather than a player's action (e.g. a card moved as some other card's effect would move it),
// run as one engine step: the abilities it sets off and the rest of the game settle as after an action
export function applyChange(db: CardDB, state: GameState, change: (s: GameState, out: Out) => void): Result {
  const s: GameState = cloneState(state);
  const out: Out = [];
  const { moves } = collectMoves(() => {
    refreshContinuous(db, s);
    nextMoment(s);
    change(s, out);
    settle(db, s, out, RESUME);
    refreshContinuous(db, s);
    refreshAwaiting(s);
  });
  return { state: s, events: out, moves };
}

type Handler<T extends Action["type"]> = (db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: T }>, out: Out) => void;

const HANDLERS: { [T in Action["type"]]: Handler<T> } = {
  mulligan, "next-phase": nextPhase, ride, stride, call, move, attack, guard, "end-guard": endGuard,
  "call-g-guardian": callGGuardian, "trigger-target": triggerTarget,
  activate, "order-queue": orderQueue, "decline-queue": declineQueue, "pass-queue": passQueue, "select-target": selectTarget, choose,
};

const RESUME: ResumeHandlers = { "stand-draw": standAndDraw, "battle-continue": continueBattle, close: closeBattle, "close-finish": finishClose, "end-finish": finishEnd, "ride-finish": finishRide, "stride-finish": finishStride, "draw-finish": finishDraw, "guard-start": startGuard };

function requirePhase(s: GameState, p: PlayerId, phase: GameState["phase"], step?: string) {
  if (s.turnPlayer !== p) throw new RuleError("err.notYourTurn");
  if (s.phase !== phase || (step && s.step !== step)) throw new RuleError("err.wrongPhase");
}

// ---------- Answer an ability's question ----------

const chooser = (r: Resolving) => ((r.choice?.kind === "cards" || r.choice?.kind === "circle") && r.choice.by) || r.owner;

function currentChoice(s: GameState, p: PlayerId): Choice {
  const r = s.resolving;
  if (!r?.choice || chooser(r) !== p) throw new RuleError("err.noQuestion");
  return r.choice;
}

function choose(_db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "choose" }>) {
  const c = currentChoice(s, p);
  const ok = c.kind === "yesno" ? ["yes", "no"] : c.kind === "option" ? c.options : [];
  if (!ok.includes(a.option)) throw new RuleError("err.badOption");
  s.resolving!.answer = { option: a.option };
  s.resolving!.choice = undefined;
}

function selectTarget(_db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "select-target" }>) {
  const c = currentChoice(s, p);
  if (c.kind === "cards") {
    if (a.uids.some((u) => !c.options.includes(u)) || new Set(a.uids).size !== a.uids.length) throw new RuleError("err.cardNotOption");
    if (a.uids.length < c.min || a.uids.length > c.max) throw new RuleError("err.pickCount", { range: c.min === c.max ? String(c.min) : `${c.min}-${c.max}` });
    s.resolving!.answer = { uids: a.uids };
  } else if (c.kind === "circle") {
    if (a.to && !c.options.includes(a.to)) throw new RuleError("err.circleNotOption");
    if (!a.to && c.forced) throw new RuleError("err.circleNeeded");
    s.resolving!.answer = { to: a.to, uids: [] };
  } else throw new RuleError("err.needOption");
  s.resolving!.choice = undefined;
}

// Use a pending ability (the player already chose to use it, so don't ask the cost again)
function orderQueue(db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "order-queue" }>, out: Out) {
  startResolving(db, s, queuedEntry(s, p, a.index), out, !a.ask);
}

function queuedEntry(s: GameState, p: PlayerId, index: number) {
  if (s.resolving) throw new RuleError("err.resolving");
  const entry = s.queue.filter((e) => e.owner === p)[index];
  if (!entry) throw new RuleError("err.noQueueIndex");
  return entry;
}

function declineQueue(_db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "decline-queue" }>, out: Out) {
  const entry = queuedEntry(s, p, a.index);
  if (!entry.optional) throw new RuleError("err.mandatory");
  declineEntry(s, entry, out);
}

function passQueue(_db: CardDB, s: GameState, p: PlayerId) {
  if (s.resolving || !s.queue.some((e) => e.owner === p)) throw new RuleError("err.noQueued");
  for (const e of s.queue) if (e.owner === p) e.passed = true;
}

function activate(db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "activate" }>, out: Out) {
  requirePhase(s, p, "main");
  const at = locate(s, a.cardUid);
  const fromG = at?.zone === "gZone" && !at.inst.faceUp;
  const pile = at?.zone === "drop" || at?.zone === "soul" ? at.zone : undefined;
  if (!at || at.player !== p || (at.zone !== "circle" && !fromG && !pile)) throw new RuleError("err.actOwnField");
  if (lostAll(at.inst)) throw new RuleError("err.notAct");
  const { key, ab } = actAt(db, at.inst, a.abilityIndex);
  if (ab?.kind !== "ACT") throw new RuleError("err.notAct");
  const zone = ab.zone ?? "";
  const zoneOk = fromG ? zone === "G zone" : pile ? worksFromPile(ab, pile)
    : !zone || zone.split("/").some((z) => (z === "VC" ? at.circle === "vc" : z === "RC" ? at.circle !== "vc" : false));
  if (!zoneOk) throw new RuleError("err.actZone", { zone });
  if (!condOk(db, s, p, at.inst, key, ab, "resolve")) throw new RuleError("err.condUnmet");
  const entry = { owner: p, uid: at.inst.uid, key, ability: ab, label: `${name(db, at.inst)} [ACT]`, optional: true };
  s.queue.push(entry);
  startResolving(db, s, entry, out, true);
  if (!s.resolving) throw new RuleError("err.cannotPay");
}

// ACT usable now: the turn player's main phase, no other pending ability, and the cost can be paid
export function usableActs(db: CardDB, s: GameState): { uid: string; index: number; label: string; cost: string[] }[] {
  const p = s.turnPlayer;
  if (s.phase !== "main" || s.awaiting?.kind !== "next-phase") return [];
  // Units' ACT, ACT of face-down G zone cards that work from the G zone (e.g. Sebreeze), and ACT of drop zone / soul cards that work from there
  const fromG = s.players[p].gZone.filter((g) => !g.faceUp && db[g.key].abilities.some((ab) => ab.kind === "ACT" && ab.zone === "G zone"));
  const fromDrop = s.players[p].drop.filter((d) => db[d.key].abilities.some((ab) => ab.kind === "ACT" && worksFromPile(ab, "drop")));
  const fromSoul = s.players[p].soul.filter((d) => db[d.key].abilities.some((ab) => ab.kind === "ACT" && worksFromPile(ab, "soul")));
  return [...Object.values(s.players[p].circles), ...fromG, ...fromDrop, ...fromSoul].flatMap((inst) => !inst || lostAll(inst) ? [] : [...db[inst.key].abilities, ...(inst.grants ?? [])].flatMap((ab, index) => {
    if (ab.kind !== "ACT") return [];
    if (fromG.includes(inst) !== (ab.zone === "G zone")) return [];
    if (fromDrop.includes(inst) !== worksFromPile(ab, "drop") || fromSoul.includes(inst) !== worksFromPile(ab, "soul")) return [];
    const label = `${name(db, inst)} [ACT]`;
    if (blocked(db, s, { owner: p, uid: inst.uid, key: actAt(db, inst, index).key, ability: ab, label, optional: true })) return [];
    return [{ uid: inst.uid, index, label, cost: ab.cost ?? [] }];
  }));
}

// ---------- Game setup ----------

function mulligan(db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "mulligan" }>, out: Out) {
  if (s.phase !== "setup" || s.mulliganDone.includes(p)) throw new RuleError("err.mulliganDone");
  const ps = s.players[p];
  const back = a.returnUids.map((uid) => takeFrom(ps.hand, uid, "hand"));
  ps.hand.push(...ps.deck.splice(0, back.length).map((c) => reset(c)));
  ps.deck.push(...back.map((c) => reset(c, false)));
  shuffleDeck(s, ps);
  s.mulliganDone.push(p);
  ev(out, "mulligan", p, msg("log.mulligan", { player: playerMsg(p), n: back.length }));
  if (s.mulliganDone.length === 2) {
    for (const q of PLAYERS) s.players[q].circles.vc!.faceUp = true;
    ev(out, "stand-up", s.firstPlayer, msg("log.standUp"));
    s.turn = 1;
    startTurn(db, s, out);
  }
}

// ---------- Phases ----------

// The turn begins ("at the beginning of your turn" abilities, Gyze), then the stand and draw phases
function startTurn(db: CardDB, s: GameState, out: Out) {
  const p = s.turnPlayer;
  s.rodeThisTurn = false;
  s.riddenThisTurn = false;
  s.strodeThisTurn = false;
  s.battlesThisTurn = 0;
  s.vcAttacksThisTurn = 0;
  for (const q of PLAYERS) { s.players[q].damagedThisTurn = 0; s.players[q].soulDroppedThisTurn = 0; s.players[q].souledThisTurn = 0; s.players[q].noSentinelGuard = false; }
  ev(out, "turn-start", p, msg("log.turnStart", { turn: s.turn, player: playerMsg(p) }));
  s.phase = "stand";
  emit(db, s, { kind: "phase-start", player: p, phase: "turn" });
  s.resume = "stand-draw";
}

function standAndDraw(db: CardDB, s: GameState, out: Out) {
  const p = s.turnPlayer;
  for (const inst of fieldUnits(s.players[p])) inst.rested = false;
  s.phase = "draw";
  if (!drawCard(db, s, p, out)) return;
  queueGAssist(db, s, p);
  s.resume = "draw-finish";
}

// G assist step: the vanguard is below grade 3 and the hand has no unit one grade above the vanguard; optional
function queueGAssist(db: CardDB, s: GameState, p: PlayerId) {
  const ps = s.players[p];
  const vc = ps.circles.vc;
  const next = vcGrade(db, ps) + 1;
  if (!vc || next > 3 || ps.hand.some((c) => !isG(db[c.key]) && db[c.key].grade === next)) return;
  s.queue.push({ owner: p, uid: vc.uid, key: "g-assist", ability: { kind: "AUTO", effect: [`g-assist(${next})`] }, label: "G ASSIST", optional: true });
}

function finishDraw(db: CardDB, s: GameState) {
  s.phase = "ride";
  s.step = "ride";
  emit(db, s, { kind: "phase-start", player: s.turnPlayer, phase: "ride" });
}

function enterMain(db: CardDB, s: GameState) {
  s.phase = "main";
  s.step = undefined;
  emit(db, s, { kind: "phase-start", player: s.turnPlayer, phase: "main" });
}

// The stride step happens when both vanguards are grade 3 or higher, otherwise go straight to the main phase
function enterStrideStep(db: CardDB, s: GameState) {
  if (bothVanguardsGrade3(db, s)) s.step = "stride";
  else enterMain(db, s);
}

// The guard step begins once the abilities of the attack (and boost) are done: "at the beginning of the guard step" abilities trigger
function startGuard(db: CardDB, s: GameState) {
  if (s.battle && s.step === "guard") emit(db, s, { kind: "guard-step", player: other(s.turnPlayer) });
}

// After riding (and once abilities triggered by the ride are done), go to the next step automatically
function finishRide(db: CardDB, s: GameState) {
  if (s.phase === "ride" && s.step === "ride") enterStrideStep(db, s);
}

// Striding happens once a turn, so the stride step ends with it (once abilities triggered by the stride are done)
function finishStride(db: CardDB, s: GameState) {
  if (s.phase === "ride" && s.step === "stride") enterMain(db, s);
}

function nextPhase(db: CardDB, s: GameState, p: PlayerId, _a: Action, out: Out) {
  if (s.turnPlayer !== p || s.battle) throw new RuleError("err.cannotSkipPhase");
  if (s.phase === "ride" && s.step === "ride") enterStrideStep(db, s);
  else if (s.phase === "ride") enterMain(db, s);
  else if (s.phase === "main" && s.turn === 1) endTurn(db, s, out);   // the first player can't attack on the first turn, so skip the battle phase
  else if (s.phase === "main") {
    s.phase = "battle";
    s.step = "attack";
    ev(out, "phase-start", p, msg("log.battlePhase"));
    emit(db, s, { kind: "phase-start", player: p, phase: "battle" });
  } else if (s.phase === "battle") {
    if (vcMustStillAttack(db, s)) throw new RuleError("err.mustAttackVC");
    endTurn(db, s, out);
  }
  else throw new RuleError("err.cannotSkipPhase");
}

// End phase: 1) G units return to the G zone 2) retire hollowed units (end-of-turn AUTO) 3) effects expire, then the turn changes
function endTurn(db: CardDB, s: GameState, out: Out) {
  const p = s.turnPlayer;
  const ps = s.players[p];
  s.phase = "end";
  s.step = undefined;
  if (!hasCont(db, s, p, "no-return-to-G")) returnGUnit(db, s, p, out);
  unlockAll(db, s, p, out);
  emit(db, s, { kind: "turn-end", player: p });
  releaseDelayed(s, "turn-end");
  retireEndOfTurn(db, s, out);
  s.resume = "end-finish";
}

function retireEndOfTurn(db: CardDB, s: GameState, out: Out): boolean {
  let any = false;
  for (const q of [s.turnPlayer, other(s.turnPlayer)]) {
    for (const c of RC) {
      const u = s.players[q].circles[c];
      if (u?.hollowed) { retireUnit(db, s, q, c, out, msg("reason.hollow"), "hollow"); any = true; }
    }
  }
  return any;
}

function finishEnd(db: CardDB, s: GameState, out: Out) {
  // A unit called back during the end phase and hollowed again is retired again
  if (retireEndOfTurn(db, s, out)) { s.resume = "end-finish"; return; }
  for (const q of PLAYERS) {
    for (const inst of fieldUnits(s.players[q])) {
      inst.mods = inst.mods.filter((m) => m.until !== "turn-end" && m.until !== "battle-end");
      inst.usedThisTurn = [];
      inst.grants = [];
    }
  }
  s.players[s.turnPlayer].rodeLastTurn = !!s.riddenThisTurn;
  for (const q of PLAYERS) if (s.players[q].effects?.some((e) => e.lastTurn <= s.turn)) s.players[q].effects = s.players[q].effects!.filter((e) => e.lastTurn > s.turn);
  s.turn++;
  s.turnPlayer = other(s.turnPlayer);
  startTurn(db, s, out);
}

// ---------- Ride phase ----------

function ride(db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "ride" }>, out: Out) {
  requirePhase(s, p, "ride", "ride");
  if (s.rodeThisTurn) throw new RuleError("err.rideOnce");
  const ps = s.players[p];
  const inst = ps.hand.find((c) => c.uid === a.uid);
  if (!inst) throw new RuleError("err.notInHand");
  const g = db[inst.key].grade, cur = vcGrade(db, ps);
  if (isG(db[inst.key]) || (g !== cur && g !== cur + 1)) throw new RuleError("err.rideGrade");
  if (placeBanned(db, s, p, inst.key)) throw new RuleError("err.onlyZerothDragons");
  s.rodeThisTurn = true;
  rideOnto(db, s, p, a.uid, out);
  s.resume = "ride-finish";
}

function stride(db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "stride" }>, out: Out) {
  requirePhase(s, p, "ride", "stride");
  if (s.strodeThisTurn) throw new RuleError("err.strideOnce");
  const ps = s.players[p];
  if (!bothVanguardsGrade3(db, s)) throw new RuleError("err.strideGrade3");
  const g = ps.gZone.find((c) => c.uid === a.gUid);
  if (!g || !strideable(db, g)) throw new RuleError("err.strideNeedG");
  // The cost: hand cards to discard, or (Amaruda) soul cards to Soul Blast
  const fromSoul = a.discardUids.length > 0 && a.discardUids.every((uid) => ps.soul.some((c) => c.uid === uid));
  const discards = a.discardUids.map((uid) => {
    const c = (fromSoul ? ps.soul : ps.hand).find((h) => h.uid === uid);
    if (!c) throw new RuleError("err.discardFromHand");
    return c;
  });
  if (fromSoul ? !strideSoulBlastOk(db, s, p, db[g.key], discards) : !strideCostOk(db, s, p, db[g.key], discards)) throw new RuleError(isUltimate(db[g.key]) ? "err.ultimateCost" : "err.strideCost");
  for (const c of discards) moveCard(db, s, c.uid, "drop", fromSoul ? {} : { as: "stride-cost" });
  s.strodeThisTurn = true;
  const flip = db[g.key].abilities.find((x) => x.kind === "ULTIMATE STRIDE")?.effect.map(parseCode).find((c) => c.name === "flip-stride");
  if (flip) flipStride(db, s, p, g.uid, quoted(flip.pos[1]), out);
  else strideOnto(db, s, p, g.uid, out);
  if (isUltimate(db[g.key])) ps.ultimateStrode = true;
  s.resume = "stride-finish";
}

// Neon Gyze's ultimate stride: remove all our other cards on the circles, in the soul and in the G zone,
// flip this card over to its back face and STRIDE it on VC (with no heart)
function flipStride(db: CardDB, s: GameState, p: PlayerId, uid: string, backName: string, out: Out) {
  const ps = s.players[p];
  const back = Object.values(db).find((c) => c.name === backName);
  if (!back) throw new Error(`no card ${backName}`);
  const others = [ps.circles.vc, ps.heart, ps.mate, ...RC.map((c) => ps.circles[c]), ...Object.values(ps.locked ?? {}), ...ps.soul, ...ps.gZone]
    .filter((i): i is CardInstance => !!i && i.uid !== uid);
  for (const i of others) if (locate(s, i.uid)) moveCard(db, s, i.uid, "removed");
  ev(out, "g-removed", p, msg("log.removedForStride", { player: playerMsg(p) }));
  const g = takeFrom(ps.gZone, uid, "G zone");
  emit(db, s, { kind: "stride", player: p, uid: g.uid, key: back.key });
  g.key = back.key;
  g.faceUp = true;
  g.rested = false;
  ps.heart = undefined;
  ps.circles.vc = g;
  ev(out, "stride", p, msg("log.flipStride", { player: playerMsg(p), card: back.name }), g.uid);
  moved(db, s, { player: p, uid: g.uid, key: g.key, from: "G", to: "VC" });
}

// ---------- Main phase ----------

function call(db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "call" }>, out: Out) {
  requirePhase(s, p, "main");
  if (!RC.includes(a.to)) throw new RuleError("err.callRcOnly");
  const ps = s.players[p];
  if (ps.locked?.[a.to]) throw new RuleError("err.circleLocked");
  const inst = ps.hand.find((c) => c.uid === a.uid);
  if (!inst) throw new RuleError("err.notInHand");
  if (isG(db[inst.key]) || db[inst.key].grade > vcGrade(db, ps)) throw new RuleError("err.callGrade");
  if (placeBanned(db, s, p, inst.key)) throw new RuleError("err.onlyZerothDragons");
  takeFrom(ps.hand, a.uid, "hand");
  placeOnRC(db, s, p, inst, a.to, "hand", out);
}

function move(db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "move" }>, out: Out) {
  requirePhase(s, p, "main");
  if (SAME_COLUMN[a.from] !== a.to) throw new RuleError("err.moveColumn");
  const ps = s.players[p];
  if (ps.locked?.[a.to]) throw new RuleError("err.circleLocked");
  const unit = ps.circles[a.from];
  if (!unit) throw new RuleError("err.moveEmpty");
  const swap = ps.circles[a.to];
  ps.circles[a.to] = unit;
  if (swap) ps.circles[a.from] = swap; else delete ps.circles[a.from];
  ev(out, "move", p, msg("log.move", { player: playerMsg(p), card: name(db, unit), circle: circleMsg(a.to) }), unit.uid);
}

// ---------- Battle phase ----------

function attack(db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "attack" }>, out: Out) {
  requirePhase(s, p, "battle", "attack");
  if (s.turn === 1 && p === s.firstPlayer) throw new RuleError("err.firstTurnAttack");
  const ps = s.players[p], opp = s.players[other(p)];
  const atk = ps.circles[a.attacker];
  if (!FRONT.includes(a.attacker) || !atk) throw new RuleError("err.attackFront");
  if (atk.rested) throw new RuleError("err.restedAttack");
  const ban = attackBan(db, s, p, a.attacker);
  if (ban) throw new RuleError(ban, { card: name(db, atk) });
  if (!FRONT.includes(a.target) || !opp.circles[a.target]) throw new RuleError("err.targetFront");
  if (targetBan(db, s, p, a.attacker, a.target)) throw new RuleError("err.cantAttackVC", { card: name(db, atk) });
  if (a.target !== "vc" && hasCont(db, s, other(p), "no-attack-rear-guards")) throw new RuleError("err.rearGuardsCantBeAttacked");
  if (a.attacker === "vc" && a.target !== "vc" && mustAttackVC(db, s)) throw new RuleError("err.mustAttackVC");
  let booster: CardInstance | undefined;
  if (a.booster) {
    booster = ps.circles[a.booster];
    if (BEHIND[a.attacker] !== a.booster || !booster) throw new RuleError("err.boostBehind");
    if (booster.rested || !canBoost(db[booster.key], booster)) throw new RuleError("err.boostGrade");
  }
  s.battlesThisTurn = (s.battlesThisTurn ?? 0) + 1;
  if (a.attacker === "vc") s.vcAttacksThisTurn = (s.vcAttacksThisTurn ?? 0) + 1;
  for (const cost of attackTaxes(db, s, a.attacker, a.target)) {
    if (!payRuleCost(db, s, p, cost, name(db, atk), out)) throw new RuleError("err.attackTax", { cost });
  }
  atk.rested = true;
  if (booster) {
    booster.rested = true;
    atk.mods.push({ stat: "power", value: powerOf(db, ps, a.booster!), source: "boost", until: "battle-end" });
  }
  s.battle = { attacker: a.attacker, booster: a.booster, boosterUid: booster?.uid, target: a.target, drivesLeft: 0, damageLeft: 0 };
  s.step = "guard";
  ev(out, "attack", p, msg("log.attack", { card: name(db, atk), target: name(db, opp.circles[a.target]!), power: attackPowerOf(db, ps, a.attacker) }), atk.uid);
  emit(db, s, { kind: "attack", player: p, uid: atk.uid, key: atk.key, circle: a.attacker, target: a.target });
  s.resume = "guard-start";
  if (booster) emit(db, s, { kind: "boost", player: p, uid: booster.uid, key: booster.key, boostedUid: atk.uid, boostedKey: atk.key, boostedCircle: a.attacker });
}

// Howam on either player's RC: every vanguard must attack the opponent's vanguard
const mustAttackVC = (db: CardDB, s: GameState) => PLAYERS.some((q) => hasCont(db, s, q, "must-attack-VC"));

// The vanguard still has to attack before the battle phase can end (it is standing and nothing forbids it to attack)
function vcMustStillAttack(db: CardDB, s: GameState): boolean {
  const p = s.turnPlayer, vc = s.players[p].circles.vc;
  return !!vc && !vc.rested && mustAttackVC(db, s) && !attackBan(db, s, p, "vc") && !(s.turn === 1 && p === s.firstPlayer);
}

function requireGuard(s: GameState, p: PlayerId) {
  if (!s.battle || s.step !== "guard" || p === s.turnPlayer) throw new RuleError("err.guardStep");
}

function guard(db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "guard" }>, out: Out) {
  requireGuard(s, p);
  const ps = s.players[p];
  const min = guardMin(db, s, other(p));
  if (a.uids.length > 0 && a.uids.length < min) throw new RuleError("err.guardMin", { n: min });
  // Gororo: can't be called to GC while we have no guardian
  if (!ps.guardian.length && a.uids.some((u) => needsGuardian(db, s, p, u))) throw new RuleError("err.needGuardian");
  if (ps.noSentinelGuard && a.uids.some((u) => { const h = ps.hand.find((c) => c.uid === u); return !!h && isSentinel(db[h.key]); })) throw new RuleError("err.noSentinelGuard");
  const ban = s.battle!.guardGradeBan;
  if (ban !== undefined && a.uids.some((u) => { const h = ps.hand.find((c) => c.uid === u); return !!h && db[h.key].grade >= ban; })) throw new RuleError("err.guardGradeBan", { grade: ban });
  for (const uid of a.uids) {
    const inst = ps.hand.find((c) => c.uid === uid);
    if (!inst) throw new RuleError("err.notInHand");
    ev(out, "guard", p, msg("log.guard", { player: playerMsg(p), card: name(db, inst), shield: shieldOf(db, reset(inst)) }), inst.uid);
    moveCard(db, s, uid, "GC");
  }
  for (const c of a.intercept ?? []) {
    const inst = ps.circles[c];
    if (!inst || (c !== "front_left" && c !== "front_right") || c === s.battle!.target || !canIntercept(db[inst.key], inst)) {
      throw new RuleError("err.intercept");
    }
    moveCard(db, s, inst.uid, "GC");
    ev(out, "intercept", p, msg("log.intercept", { card: name(db, inst), shield: shieldOf(db, inst) }), inst.uid);
  }
}

function needsGuardian(db: CardDB, s: GameState, p: PlayerId, uid: string): boolean {
  const inst = s.players[p].hand.find((c) => c.uid === uid);
  return !!inst && db[inst.key].abilities.some((ab, i) => ab.kind === "CONT" && ab.zone === "hand" && ab.effect.includes("guard-needs-guardian(self)")
    && condOk(db, s, p, inst, String(i), ab, "resolve"));
}

// Why the player can't call a G guardian right now (undefined = can)
export function gGuardianBlocked(db: CardDB, s: GameState, p: PlayerId): Msg | undefined {
  const ps = s.players[p];
  if (!bothVanguardsGrade3(db, s)) return msg("err.gGuardGrade3");
  if (ps.gZone.filter((c) => c.faceUp && db[c.key].type === "g-guardian").length > 3) return msg("err.gGuardLimit");
  // Some face-down G guardian's cost (the card's G GUARDIAN ability, by default a Heal trigger) can be paid from hand
  const payable = ps.gZone.some((g) => !g.faceUp && db[g.key].type === "g-guardian" && ps.hand.some((c) => cardMatches(db[c.key], guardianDiscardFilter(db[g.key]), { db })));
  if (!payable) return msg("err.gGuardNeedHeal");
}

function callGGuardian(db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "call-g-guardian" }>, out: Out) {
  requireGuard(s, p);
  const ps = s.players[p];
  const why = gGuardianBlocked(db, s, p);
  if (why) throw new RuleError(why);
  const g = ps.gZone.find((c) => c.uid === a.gUid);
  if (!g || g.faceUp || db[g.key].type !== "g-guardian") throw new RuleError("err.gGuardNeedG");
  const discard = ps.hand.find((c) => c.uid === a.discardUid);
  if (!discard || !cardMatches(db[discard.key], guardianDiscardFilter(db[g.key]), { db })) throw new RuleError("err.gGuardDiscard");
  ev(out, "discard", p, msg("log.discard", { card: name(db, discard) }), discard.uid);
  ev(out, "g-guardian", p, msg("log.gGuardian", { player: playerMsg(p), card: name(db, g), shield: shieldOf(db, g) }), g.uid);
  moveCard(db, s, discard.uid, "drop", { as: "g-guardian-cost", causeKey: g.key });
  moveCard(db, s, g.uid, "GC");
}

function endGuard(db: CardDB, s: GameState, p: PlayerId, _a: Action, out: Out) {
  requireGuard(s, p);
  const b = s.battle!;
  const atk = s.players[s.turnPlayer].circles[b.attacker];
  if (b.attacker === "vc" && atk) {
    s.step = "drive";
    b.drivesLeft = driveOf(db, atk);
    emit(db, s, { kind: "drive-step", player: s.turnPlayer });
    if (waitForAbilities(s)) return;
  } else s.step = "damage";
  continueBattle(db, s, out);
}

// Reveal the top card for a check; returns false if the deck is empty (loss)
function revealCheck(db: CardDB, s: GameState, p: PlayerId, during: "drive" | "damage", out: Out): boolean {
  luckyCheck(db, s, p);
  const top = s.players[p].deck.shift();
  if (!top) {
    win(s, other(p), out, msg("win.deckOutCheck", { player: playerMsg(p) }));
    return false;
  }
  s.battle!.checkCard = reset(top);
  const card = db[top.key];
  const trigger = s.noTriggers ? undefined : card.trigger;
  const text = trigger
    ? msg(during === "drive" ? "log.driveCheckTrigger" : "log.damageCheckTrigger", { card: card.name, trigger: msg(`trigger.${trigger}`) })
    : msg(during === "drive" ? "log.driveCheck" : "log.damageCheck", { card: card.name });
  ev(out, during === "drive" ? "drive-check" : "damage-check", p, text, top.uid);
  if (trigger) {
    s.battle!.pendingTrigger = { owner: p, kind: trigger, during, power: triggerPower(card) };
    (s.battle!.triggers ??= []).push({ card: reset(top), during, done: false });
  }
  return true;
}

function finishCheck(db: CardDB, s: GameState, p: PlayerId, during: "drive" | "damage", out: Out) {
  const ps = s.players[p];
  const inst = s.battle!.checkCard!;
  s.battle!.checkCard = undefined;
  if (during === "drive") ps.hand.push(inst);
  else {
    ps.damage.push(inst);
    ps.damagedThisTurn = (ps.damagedThisTurn ?? 0) + 1;
    ev(out, "damage", p, msg("log.damage", { player: playerMsg(p), n: ps.damage.length }), inst.uid);
    if (ps.damage.length >= 6) { win(s, other(p), out, msg("win.damage6", { player: playerMsg(p) })); return; }
  }
  moved(db, s, { player: p, uid: inst.uid, key: inst.key, from: "deck", to: during === "drive" ? "hand" : "damage", by: during === "drive" ? "drive-check" : "damage-check" });
}

// Abilities set off by a check resolve before the next check (the battle goes on from "battle-continue" once they're done)
const waitForAbilities = (s: GameState) => {
  if (!s.queue.length) return false;
  s.resume = "battle-continue";
  return true;
};

function continueBattle(db: CardDB, s: GameState, out: Out) {
  const b = s.battle!;
  const atkSide = s.turnPlayer, defSide = other(atkSide);
  if (b.pendingTrigger || s.winner) return;

  if (s.step === "drive") {
    while (b.drivesLeft > 0) {
      b.drivesLeft--;
      if (!revealCheck(db, s, atkSide, "drive", out)) return;
      if (b.pendingTrigger) { autoTrigger(db, s, out); return; }
      finishCheck(db, s, atkSide, "drive", out);
      if (waitForAbilities(s)) return;
    }
    s.step = "damage";
  }

  if (s.step === "damage") {
    refreshContinuous(db, s);
    const atk = s.players[atkSide], def = s.players[defSide];
    const target = def.circles[b.target];
    if (b.hit === undefined) {
      const ap = attackPowerOf(db, atk, b.attacker);
      const dp = powerOf(db, def, b.target) + def.guardian.reduce((n, g) => n + shieldOf(db, g), 0);
      b.hit = !!target && !b.noHit && !target.mods.some((m) => m.stat === "no-hit") && ap >= dp;
      ev(out, b.hit ? "hit" : "no-hit", atkSide, msg(b.hit ? "log.hit" : "log.noHit", { atk: ap, def: dp }), target?.uid);
      const attacker = atk.circles[b.attacker];
      // attack-hit-always (Bandit Rum): its own "when this unit's attack hits" abilities activate even if the attack didn't hit
      const always = !b.hit && !!attacker && contEffect(db, s, atkSide, b.attacker, "attack-hit-always");
      if (attacker && (b.hit || always)) emit(db, s, { kind: "attack-hit", player: atkSide, uid: attacker.uid, key: attacker.key, boosterUid: b.boosterUid, target: b.target, notHit: !b.hit });
      if (b.hit && b.target === "vc") b.damageLeft = criticalOf(db, atk.circles[b.attacker] ?? target!);
      else if (b.hit) retireUnit(db, s, defSide, b.target, out, msg("reason.attacked"));
    }
    while (b.damageLeft > 0) {
      // Bufoo: the defender may bind it instead of this damage check (asked once per check)
      if (b.replaceAsked !== b.damageLeft) {
        b.replaceAsked = b.damageLeft;
        if (offerCheckReplacement(db, s, defSide)) { s.resume = "battle-continue"; return; }
      }
      b.damageLeft--;
      if (b.checkReplaced) { b.checkReplaced = false; continue; }
      if (!revealCheck(db, s, defSide, "damage", out)) return;
      if (b.pendingTrigger) { autoTrigger(db, s, out); return; }
      finishCheck(db, s, defSide, "damage", out);
      if (s.winner || waitForAbilities(s)) return;
    }
    s.resume = "close";
  }
}

// Queue each Bufoo whose CONT applies as an ability its owner may use before the next damage check; true = one was queued
function offerCheckReplacement(db: CardDB, s: GameState, p: PlayerId): boolean {
  const ps = s.players[p];
  let any = false;
  for (const { inst } of activeConts(db, s, p, "damage-check-bind-self")) {
    if (!RC.some((c) => ps.circles[c]?.uid === inst.uid)) continue;
    const i = db[inst.key].abilities.findIndex((ab) => ab.kind === "CONT" && ab.effect.includes("damage-check-bind-self(self)"));
    const ab = db[inst.key].abilities[i];
    s.queue.push({ owner: p, uid: inst.uid, key: String(i), ability: { kind: "CONT", zone: "RC", cond: ab.cond, effect: ["damage-check-bind-self(self)"] }, label: `${name(db, inst)} [CONT]`, optional: true, moment: s.moment, gen: inst.gen ?? 0 });
    any = true;
  }
  return any;
}

// Close step: clear GC, then "at the end of the battle" AUTO abilities trigger, then "until end of battle" effects expire
function closeBattle(db: CardDB, s: GameState, _out: Out) {
  const b = s.battle!;
  s.step = "close";
  for (const p of PLAYERS) {
    const ps = s.players[p];
    for (const g of [...ps.guardian]) moveCard(db, s, g.uid, db[g.key].type === "g-guardian" ? "G" : "drop");
  }
  const tp = s.players[s.turnPlayer];
  releaseDelayed(s, "battle-end");
  const atk = tp.circles[b.attacker];
  if (atk) {
    emit(db, s, {
      kind: "battle-end", player: s.turnPlayer, attackerUid: atk.uid, attackerCircle: b.attacker,
      boosterUid: b.booster ? tp.circles[b.booster]?.uid : undefined, target: b.target,
    });
  }
  s.resume = "close-finish";
}

function finishClose(_db: CardDB, s: GameState, out: Out) {
  for (const p of PLAYERS) {
    for (const inst of fieldUnits(s.players[p])) {
      inst.mods = inst.mods.filter((m) => m.until !== "battle-end");
      if (inst.grants?.some((g) => g.untilBattleEnd)) inst.grants = inst.grants.filter((g) => !g.untilBattleEnd);
    }
  }
  s.battle = undefined;
  s.step = "attack";
  ev(out, "battle-end", s.turnPlayer, msg("log.battleEnd"));
}

export const allUnitsTrigger = (s: GameState, p: PlayerId) => !!s.players[p].effects?.some((e) => e.code === "trigger-all-units" && e.lastTurn >= s.turn);

// With trigger-all-units the trigger needs no answer, except a heal that heals one of damage cards that differ (card or face up/down)
function autoTrigger(db: CardDB, s: GameState, out: Out): boolean {
  const t = s.battle?.pendingTrigger;
  if (!t || !allUnitsTrigger(s, t.owner)) return false;
  const ps = s.players[t.owner], opp = s.players[other(t.owner)];
  if (t.kind === "heal" && ps.damage.length > 0 && ps.damage.length >= opp.damage.length
    && new Set(ps.damage.map((d) => `${d.key}:${d.faceUp}`)).size > 1) return false;
  triggerTarget(db, s, t.owner, { type: "trigger-target", powerTo: "vc" }, out);
  return true;
}

function triggerTarget(db: CardDB, s: GameState, p: PlayerId, a: Extract<Action, { type: "trigger-target" }>, out: Out) {
  const b = s.battle;
  const t = b?.pendingTrigger;
  if (!b || !t || t.owner !== p) throw new RuleError("err.noTrigger");
  const ps = s.players[p], opp = s.players[other(p)];
  const powerUnit = ps.circles[a.powerTo];
  if (!powerUnit) throw new RuleError("err.triggerPower");
  if (t.kind === "critical" && !ps.circles[a.extraTo ?? "vc"]) throw new RuleError("err.triggerCritical");
  // Ultima: this turn our trigger effects choose all of our units
  const all = allUnitsTrigger(s, p);
  const units = all ? fieldUnits(ps) : [];
  if (t.kind === "stand") {
    const u = a.extraTo && ps.circles[a.extraTo];
    if (u && a.extraTo === "vc") throw new RuleError("err.standRearOnly");
    for (const x of all ? RC.map((c) => ps.circles[c]).filter((i): i is CardInstance => !!i) : u ? [u] : []) x.rested = false;
  }
  // Neon Gyze in the G zone: the Power increase becomes its effect (queued like an ability, it may ask a question)
  const instead = triggerPowerReplacement(db, s, p);
  const neon = instead && activeConts(db, s, p, "trigger-power-becomes")[0].inst;
  // Gyze on VC: our units aren't affected by the trigger effect (immune-except)
  const immune = immuneTo(db, s, p, b.checkCard?.uid);
  if (neon) s.queue.push({ owner: p, uid: neon.uid, key: "trigger", ability: { kind: "CONT", effect: [instead] }, label: `${name(db, neon)} [CONT]`, optional: false, moment: s.moment });
  else if (!immune) {
    for (const u of all ? units : [powerUnit]) {
      u.mods.push({ stat: "power", value: t.power, source: "trigger", until: "turn-end" });
      ev(out, "trigger", p, msg("log.triggerPower", { card: name(db, u), v: String(t.power) }), u.uid);
    }
  }
  if (t.kind === "critical" && !immune) {
    for (const u of all ? units : [ps.circles[a.extraTo ?? "vc"]!]) {
      u.mods.push({ stat: "critical", value: 1, source: "trigger", until: "turn-end" });
      ev(out, "trigger", p, msg("log.triggerCritical", { card: name(db, u) }), u.uid);
    }
  }
  if (t.kind === "heal" && ps.damage.length > 0 && ps.damage.length >= opp.damage.length) {
    const healUid = a.healUid ?? ps.damage.at(-1)!.uid;
    if (!ps.damage.some((d) => d.uid === healUid)) throw new Error("card not found in damage zone");
    const healed = moveCard(db, s, healUid, "drop", { by: "heal" });
    ev(out, "heal", p, msg("log.heal", { card: name(db, healed) }), healed.uid);
  }
  if (t.kind === "draw") drawCard(db, s, p, out);
  b.pendingTrigger = undefined;
  const t2 = b.triggers?.filter((x) => !x.done).at(-1);
  if (t2) t2.done = true;
  finishCheck(db, s, p, t.during, out);
  if (!s.winner && !waitForAbilities(s)) continueBattle(db, s, out);
}

// ---------- Who must decide ----------

const CHOICE_ACTION = { yesno: "choose", option: "choose", cards: "select-target", circle: "select-target" } as const;

export function refreshAwaiting(s: GameState) {
  if (s.winner) { s.awaiting = undefined; return; }
  if (s.phase === "setup") {
    const p = [s.firstPlayer, other(s.firstPlayer)].find((q) => !s.mulliganDone.includes(q))!;
    s.awaiting = { player: p, kind: "mulligan", prompt: msg("prompt.mulligan") };
    return;
  }
  const r = s.resolving;
  if (r?.choice) {
    s.awaiting = { player: chooser(r), kind: CHOICE_ACTION[r.choice.kind], prompt: msg("prompt.ability", { label: abilityTag(r.label), prompt: r.choice.prompt }), choice: r.choice };
    return;
  }
  const qp = [s.turnPlayer, other(s.turnPlayer)].find((q) => s.queue.some((e) => e.owner === q));
  if (qp) {
    const all = s.queue.filter((e) => e.owner === qp);
    const mine = all.some((e) => !e.blocked) ? all.filter((e) => !e.blocked) : all;
    const bindInstead = mine.length === 1 && mine[0].ability.effect[0] === "damage-check-bind-self(self)";
    const prompt = mine.length > 1 ? msg("prompt.order")
      : bindInstead ? msg("prompt.bindInstead", { card: mine[0].label.replace(/ \[[^\]]+\]$/, "") })
      : msg(mine[0].optional ? "prompt.oneOptional" : "prompt.oneForced", { label: mine[0].label });
    s.awaiting = { player: qp, kind: "order-queue", prompt };
    return;
  }
  const t = s.battle?.pendingTrigger;
  if (t) {
    s.awaiting = { player: t.owner, kind: "trigger-target", prompt: allUnitsTrigger(s, t.owner) ? msg("prompt.healPick") : msg("prompt.trigger", { trigger: msg(`trigger.${t.kind}`) }) };
    return;
  }
  if (s.battle && s.step === "guard") {
    s.awaiting = { player: other(s.turnPlayer), kind: "guard", prompt: msg("prompt.guard") };
    return;
  }
  const prompts: Record<string, Msg> = {
    "ride:ride": msg("prompt.ride"), "ride:stride": msg("prompt.stride"),
    "main:": msg("prompt.main"), "battle:attack": msg("prompt.battle"),
  };
  s.awaiting = { player: s.turnPlayer, kind: "next-phase", prompt: prompts[`${s.phase}:${s.step ?? ""}`] };
}
