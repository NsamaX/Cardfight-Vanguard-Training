// Heuristic decision rules for every point where the engine waits: the Normal bot, and the rollout policy for simulation at higher levels
// Every function returns an Action intended to be legal; if it isn't, the caller uses fallbacks() instead
import { gGuardianBlocked, usableActs } from "../engine/game";
import { actAt } from "../engine/abilities";
import { attackBan, attackTaxes, targetBan, guardMin, guardianDiscardFilter, payRuleCost, strideCostGrade, strideGradeNeeded } from "../engine/cont";
import { parseCode } from "../engine/code";
import { amount } from "../engine/vocab/counters";
import { cardMatches, findSet, setOk } from "../engine/vocab/filters";
import {
  BEHIND, FRONT, RC, SAME_COLUMN, attackPowerOf, bothVanguardsGrade3, canBoost, canIntercept, criticalOf, driveOf, generationBreak, isG, isSentinel, other, powerOf, printedShield, shieldOf, triggerPower, vcGrade,
  type CardDB,
} from "../engine/rules";
import { cloneState } from "../engine/clone";
import { PILE_ZONES, circleOf, locate } from "../engine/state";
import type { Action, Card, CardInstance, Circle, GameState, PlayerId, PlayerState, QueueEntry } from "../engine/types";
import { distinctByKey, fallbacks, ownQueue, tryApply } from "./actions";
import { evaluate } from "./eval";
import { findsVcGrade3, keepValue, paidFromRest, strideReserve, leavesThisTurn, rideRank, rideScore, shieldIn, strideScore, unitValue, vcAbilityCount } from "./knowledge";
import { estimateDefense, nextTurnNeed, unitThreat } from "./intel";
import { deckOdds, intelOf, isHidden } from "./view";
import { ABILITY, CALL, CIRCLE, HAND, PICK, QUEUE, STAT_TARGET, THREAT, UNIT } from "./weights";

export function policy(db: CardDB, s: GameState, p: PlayerId): Action {
  const d = s.awaiting!;
  switch (d.kind) {
    case "mulligan": return mulligan(db, s, p);
    case "next-phase": return freeAction(db, s, p);
    case "guard": return guardAction(db, s, p);
    case "order-queue": return orderQueue(db, s, p);
    case "choose": return choose(db, s, p);
    case "select-target": return selectTarget(db, s, p);
    case "trigger-target": return triggerTarget(db, s, p);
  }
  return { type: "next-phase" };
}

// Cards that may be in p's deck: unseen cards from the decklist, or the deck itself when it is visible (a sampled world)
function deckKeysOf(s: GameState, p: PlayerId): string[] {
  const pool = intelOf(s)?.pools[p].main;
  if (pool) return [...pool].filter(([, n]) => n > 0).map(([k]) => k);
  return [...new Set(s.players[p].deck.filter((c) => !isHidden(c)).map((c) => c.key))];
}

// ---------- Mulligan: keep a grade 1-2-3 ride line, one each ----------
// Grade 3: one with a vanguard ability first. Grades 1-2: one that searches for a grade 3 with a vanguard ability first. Then rideScore

function mulligan(db: CardDB, s: GameState, p: PlayerId): Action {
  const hand = s.players[p].hand;
  const deckKeys = deckKeysOf(s, p);
  const rank = (c: CardInstance) => {
    const card = db[c.key];
    return (card.grade === 3 && vcAbilityCount(card) > 0 ? 100 : 0) + (card.grade < 3 && findsVcGrade3(db, card, deckKeys) ? 10 : 0) + rideScore(card);
  };
  const keep = new Set<string>();
  for (const g of [1, 2, 3]) {
    const pick = hand.filter((c) => db[c.key].grade === g && !isG(db[c.key])).sort((a, b) => rank(b) - rank(a))[0];
    if (pick) keep.add(pick.uid);
  }
  const lineDone = keep.size === 3;
  const back = hand.filter((c) => {
    if (keep.has(c.uid)) return false;
    const card = db[c.key];
    if (card.grade === 3) return true;
    if (card.trigger) return !lineDone;
    return false;
  });
  return { type: "mulligan", returnUids: back.map((c) => c.uid) };
}

// ---------- Own turn ----------

function freeAction(db: CardDB, s: GameState, p: PlayerId): Action {
  if (s.phase === "ride" && s.step === "ride") return rideAction(db, s, p);
  if (s.phase === "ride" && s.step === "stride") return strideAction(db, s, p);
  if (s.phase === "main") return mainAction(db, s, p);
  if (s.phase === "battle" && s.step === "attack") return attackAction(db, s, p);
  return { type: "next-phase" };
}

export function rideAction(db: CardDB, s: GameState, p: PlayerId): Action {
  const ps = s.players[p];
  if (s.rodeThisTurn) return { type: "next-phase" };
  const g = vcGrade(db, ps);
  const opts = ps.hand.filter((c) => !isG(db[c.key]) && db[c.key].grade === g + 1 && g < 3);
  if (!opts.length) return { type: "next-phase" };
  // Keep a card that searches for a grade 3 with a vanguard ability when placed on RC, and ride another one if there is one
  const deckKeys = deckKeysOf(s, p);
  const rank = (c: CardInstance) => (findsVcGrade3(db, db[c.key], deckKeys, true) ? -100 : 0) + rideRank(db, s, p, db[c.key]);
  const best = opts.sort((a, b) => rank(b) - rank(a))[0];
  return { type: "ride", uid: best.uid };
}

// Cards discarded for the stride cost: total grade `need` or more (the G unit's STRIDE cost), losing the least value
export function strideDiscard(db: CardDB, s: GameState, p: PlayerId, need = 3): string[] | undefined {
  const reserve = s.players[p].hand.filter((c) => strideReserve(db, s, p).has(c.uid));
  if (reserve.length && reserve.reduce((n, c) => n + strideCostGrade(db, s, p, c), 0) >= need) return reserve.map((c) => c.uid);
  const hand = s.players[p].hand.filter((c) => !isG(db[c.key]));
  let best: { uids: string[]; cost: number } | undefined;
  const walk = (i: number, picked: CardInstance[], grade: number, cost: number) => {
    if (grade >= need) {
      if (!best || cost < best.cost) best = { uids: picked.map((c) => c.uid), cost };
      return;
    }
    if (picked.length >= 3 || i >= hand.length) return;
    for (let j = i; j < hand.length; j++) {
      const c = hand[j];
      const g = strideCostGrade(db, s, p, c);
      if (g === 0) continue;
      walk(j + 1, [...picked, c], grade + g, cost + keepValue(db, s, p, c) + HAND.strideDiscardExtra);
    }
  };
  walk(0, [], 0, 0);
  return best?.uids;
}

export function strideOptions(db: CardDB, s: GameState, p: PlayerId): CardInstance[] {
  const ps = s.players[p];
  return distinctByKey(ps.gZone.filter((g) => !g.faceUp && db[g.key].type === "g-unit" && !db[g.key].abilities.some((a) => a.kind === "ULTIMATE STRIDE")));
}

function strideAction(db: CardDB, s: GameState, p: PlayerId): Action {
  if (s.strodeThisTurn || !bothVanguardsGrade3(db, s)) return { type: "next-phase" };
  const best = strideOptions(db, s, p).sort((a, b) => strideScore(db, s, p, b) - strideScore(db, s, p, a))[0];
  const discardUids = best && strideDiscard(db, s, p, strideGradeNeeded(db[best.key]));
  if (!discardUids) return { type: "next-phase" };
  return { type: "stride", gUid: best.uid, discardUids };
}

// ---------- Main phase ----------

// Number of Shields (5000 each) this column forces the opponent to use if they want to avoid the hit
const forced = (power: number, oppVc: number) => (power >= oppVc ? Math.min(3, Math.floor((power - oppVc) / 5000) + 1) : 0);
// Score of a column: reaching the vanguard (an attack that can hit) first, then each further Shield it forces
const columnScore = (power: number, oppVc: number) => {
  const n = forced(power, oppVc);
  return n ? CALL.perHit + (n - 1) * CALL.perShield : 0;
};

// Power of the opponent's vanguard on our next turn (rode one more grade, G unit returned to the G zone at end of turn)
const TYPICAL_VC = [5000, 7000, 9000, 11000];
function futureOppVc(db: CardDB, s: GameState, p: PlayerId) {
  const opp = s.players[other(p)];
  const vc = opp.circles.vc ? db[opp.circles.vc.key] : undefined;
  const g = vc?.type === "g-unit" && opp.heart ? db[opp.heart.key].grade : vc?.grade ?? 0;
  return TYPICAL_VC[Math.min(3, g + 1)];
}

// Board pressure (columnScore summed over the front row) when cards are placed as given
// Units stay on the board for several turns, so compare against both the opponent's vanguard now and on the next turn
function pressure(db: CardDB, s: GameState, p: PlayerId, place: Partial<Record<Circle, CardInstance | null>> = {}): number {
  return pressureVs(db, s, p, powerOf(db, s.players[other(p)], "vc") || 1, place)
    + pressureVs(db, s, p, futureOppVc(db, s, p), place) * (CALL.persist - 1);
}

function pressureVs(db: CardDB, s: GameState, p: PlayerId, oppVc: number, place: Partial<Record<Circle, CardInstance | null>>): number {
  const ps = s.players[p];
  const at = (c: Circle) => (c in place ? place[c] ?? undefined : ps.circles[c]);
  let n = 0;
  for (const c of FRONT) {
    const u = at(c);
    if (!u) continue;
    const back = BEHIND[c]!;
    const bu = at(back);
    const boost = bu && canBoost(db[bu.key]) ? db[bu.key].power ?? 0 : 0;
    const base = c === "vc" || u === ps.circles[c] ? attackPowerOf(db, ps, c) : db[u.key].power ?? 0;
    n += columnScore(base + boost, oppVc);
  }
  return n;
}

// Abilities that work on the guardian circle (or when placed there from hand): lost when the card is called to RC instead
// (one that works when it intercepts, placed there from RC, needs the call)
const guardianAbilityCount = (card: Card) => card.abilities.filter((ab) =>
  (ab.zone ?? "").includes("GC") || (/^enter\(GC/.test(ab.timing ?? "") && !/from=RC/.test(ab.timing ?? ""))).length;

export function callScore(db: CardDB, s: GameState, p: PlayerId, inst: CardInstance, to: Circle): number {
  const ps = s.players[p];
  const card = db[inst.key];
  const now = pressure(db, s, p);
  const old = ps.circles[to];
  let gain = pressure(db, s, p, { [to]: inst }) - now;
  if (FRONT.includes(to) && !ps.circles[BEHIND[to]!]) {
    // A front column without a booster: count it together with the best booster in hand
    const booster = ps.hand.filter((h) => h.uid !== inst.uid && !isG(db[h.key]) && canBoost(db[h.key]) && !isSentinel(db[h.key]))
      .sort((a, b) => (db[b.key].power ?? 0) - (db[a.key].power ?? 0))[0];
    if (booster) gain = Math.max(gain, (pressure(db, s, p, { [to]: inst, [BEHIND[to]!]: booster }) - now) - keepValue(db, s, p, booster));
  }
  if (!canBoost(card) && !FRONT.includes(to)) gain += CALL.notBoosterInBack;
  if (canBoost(card) && FRONT.includes(to)) gain += CALL.boosterInFront;
  gain += guardianAbilityCount(card) * CALL.guardianAbility;
  // The pressure lost from the replaced unit is already in gain; only the unit's other value remains (interceptor etc.)
  const loss = old && !leavesThisTurn(old) ? -CALL.replacesUnit : 0;
  // After calling this card the hand must still guard next turn's lethal attacks (opponent strides + existing columns); if not, this card is worth more
  const handShield = ps.hand.reduce((n, h) => n + (isSentinel(db[h.key]) ? 15000 : shieldIn(db, h)), 0);
  const short = handShield - (isSentinel(card) ? 15000 : shieldIn(db, inst)) < nextTurnNeed(db, s, p);
  const danger = short ? CALL.dangerShort : ps.damage.length >= 4 ? CALL.dangerDamage4 : 1;
  return gain - loss - keepValue(db, s, p, inst) * danger;
}

// The hand has a grade 3 with a vanguard ability
const hasVcGrade3 = (db: CardDB, hand: CardInstance[]) => hand.some((h) => !isHidden(h) && !isG(db[h.key]) && db[h.key].grade === 3 && vcAbilityCount(db[h.key]) > 0);

export function rankedCalls(db: CardDB, s: GameState, p: PlayerId): { action: Action; score: number }[] {
  const ps = s.players[p];
  const g = vcGrade(db, ps);
  const out: { action: Action; score: number }[] = [];
  const reserve = strideReserve(db, s, p);
  const searchFirst = !hasVcGrade3(db, ps.hand) ? deckKeysOf(s, p) : undefined;
  for (const inst of distinctByKey(ps.hand.filter((h) => !reserve.has(h.uid)))) {
    const card = db[inst.key];
    if (isG(card) || card.grade > g || isSentinel(card) || card.trigger) continue;   // sentinels and triggers stay in hand for their Shield
    const bonus = searchFirst && findsVcGrade3(db, card, searchFirst, true, paidFromRest(db, s, p, inst)) ? CALL.searchFirst : 0;
    for (const to of RC) if (!ps.locked?.[to]) out.push({ action: { type: "call", uid: inst.uid, to }, score: callScore(db, s, p, inst, to) + bonus });
  }
  return out.sort((a, b) => b.score - a.score);
}

// Use an ACT when it has something to take and, with the rest of the turn played out by the policy, the board at the end
// of the turn scores higher than without it (so units it calls count for the attacks they make, even if they leave at the end).
// Simulations nest up to MAX_SIM_DEPTH (so a choice now sees an ACT it leaves room for later in the turn); deeper, and in
// search rollouts, only ACTs that just boost this battle are used: using every ACT unchecked plays them where they hurt.
const declinedActs = new Set<string>();   // the ACT being judged, while the turn is played out without it
function wantAct(db: CardDB, s: GameState, p: PlayerId, uid: string, index: number): boolean {
  const at = locate(s, uid);
  if (!at) return false;
  const { ab } = actAt(db, at.inst, index);
  if (!ab || nothingToTake(db, s, p, uid, ab.effect)) return false;
  if (ab.effect.every((e) => COMBAT_EFFECT.test(e))) return true;
  const key = `${uid}#${index}`;
  if (declinedActs.has(key)) return false;
  if (simDepth >= MAX_SIM_DEPTH || fastMode.on) return false;
  simDepth++;
  try {
    const used = tryApply(db, s, p, { type: "activate", cardUid: uid, abilityIndex: index });
    if (!used) return false;
    const withAct = evaluate(db, playOutTurn(db, used.state, p), p);
    declinedActs.add(key);
    try {
      return withAct > evaluate(db, playOutTurn(db, s, p), p);
    } finally {
      declinedActs.delete(key);
    }
  } finally {
    simDepth--;
  }
}


function mainAction(db: CardDB, s: GameState, p: PlayerId): Action {
  const ps = s.players[p];
  for (const a of usableActs(db, s)) if (wantAct(db, s, p, a.uid, a.index)) return { type: "activate", cardUid: a.uid, abilityIndex: a.index };
  for (const front of ["front_left", "front_right"] as Circle[]) {
    const back = SAME_COLUMN[front]!;
    const f = ps.circles[front], b = ps.circles[back];
    if (b && !canBoost(db[b.key]) && (!f || canBoost(db[f.key])) && !ps.locked?.[front]) return { type: "move", from: back, to: front };
  }
  const best = rankedCalls(db, s, p)[0];
  if (best && best.score > 0) return best.action;
  return { type: "next-phase" };
}

// ---------- Battle phase ----------

export function attackPower(db: CardDB, ps: PlayerState, a: Circle, booster?: Circle) {
  return attackPowerOf(db, ps, a) + (booster ? powerOf(db, ps, booster) : 0);
}

export function attackOptions(db: CardDB, s: GameState, p: PlayerId): Extract<Action, { type: "attack" }>[] {
  if (s.turn === 1 && p === s.firstPlayer) return [];
  const ps = s.players[p], opp = s.players[other(p)];
  const out: Extract<Action, { type: "attack" }>[] = [];
  for (const a of FRONT) {
    const u = ps.circles[a];
    if (!u || u.rested || attackBan(db, s, p, a)) continue;
    const b = BEHIND[a]!;
    const bu = ps.circles[b];
    const booster = bu && !bu.rested && canBoost(db[bu.key]) ? b : undefined;
    // An attack a CONT taxes is left out when the tax can't be paid
    for (const t of FRONT) if (opp.circles[t] && !targetBan(db, s, p, a, t) && attackTaxes(db, s, a, t).every((c) => payRuleCost(db, s, p, c, "", [], true))) out.push({ type: "attack", attacker: a, target: t, booster });
  }
  return out;
}

interface Swing { attacker: Circle; booster?: Circle; power: number; crit: number }

const ceil5k = (n: number) => (n > 0 ? Math.ceil(n / 5000) * 5000 : 0);

// Can the opponent guard every remaining attack this turn (into the vanguard) so they don't reach damage 6?
// The opponent lets attacks through while total damage stays under 6 and guards the rest, using expected Shield + G guardians; sentinels stop one attack each
// Returns the missing Shield (> 0 = probably lethal)
export function lethalGap(db: CardDB, s: GameState, p: PlayerId, list: Swing[]): number {
  const q = other(p);
  const opp = s.players[q];
  const room = 5 - opp.damage.length;
  const def = powerOf(db, opp, "vc");
  const est = estimateDefense(db, s, q);
  const sentinels = Math.round(est.sentinels);
  const cap = est.shield + est.gGuard;
  let best = Infinity;
  for (let mask = 0; mask < 1 << list.length; mask++) {
    let taken = 0;
    const blocked: number[] = [];
    list.forEach((w, i) => { if (mask & (1 << i)) taken += w.crit; else blocked.push(ceil5k(w.power - def + 1)); });
    if (taken > room) continue;
    blocked.sort((a, b) => b - a);
    const cost = blocked.slice(sentinels).reduce((n, x) => n + x, 0);
    best = Math.min(best, cost);
  }
  return best - cap;
}

function swingsOf(db: CardDB, s: GameState, p: PlayerId): Swing[] {
  const ps = s.players[p];
  const seen = new Set<Circle>();
  return attackOptions(db, s, p).filter((o) => (seen.has(o.attacker) ? false : (seen.add(o.attacker), true)))
    .map((o) => ({ attacker: o.attacker, booster: o.booster, power: attackPower(db, ps, o.attacker, o.booster), crit: criticalOf(db, ps.circles[o.attacker]!) }));
}

// Chance of revealing at least 1 trigger of this kind from checking n cards
// Highest Power this kind of trigger can give (from the card files), used to estimate unrevealed triggers
const strongestTrigger = (db: CardDB, kind: string) =>
  Object.values(db).reduce((m, c) => (c.trigger === kind ? Math.max(m, triggerPower(c)) : m), 0);

function chanceOf(db: CardDB, s: GameState, p: PlayerId, kind: string, n: number) {
  const d = deckOdds(db, s, p);
  return 1 - (triggerDist(d.size, d.count((c) => c.trigger === kind), n)[0] ?? 1);
}

function attackAction(db: CardDB, s: GameState, p: PlayerId): Action {
  const ps = s.players[p], opp = s.players[other(p)];
  const list = swingsOf(db, s, p);
  if (!list.length) return { type: "next-phase" };
  // Order: normally the vanguard first (triggers go to units that haven't attacked), but while a Stand is left in the deck the vanguard waits
  // until at least one front-row unit is rested, so a Stand from the drive check has a unit to stand
  const vcSwing = list.find((w) => w.attacker === "vc");
  const standLeft = deckOdds(db, s, p).count((c) => c.trigger === "stand") > 0;
  const frontRested = (["front_left", "front_right"] as Circle[]).some((c) => ps.circles[c]?.rested);
  const rcFirst = !!vcSwing && list.length > 1 && standLeft && !frontRested;
  list.sort((a, b) => {
    if (a.attacker === "vc" || b.attacker === "vc") return (a.attacker === "vc" ? -1 : 1) * (rcFirst ? -1 : 1);
    return b.power - a.power;
  });
  // A unit with no worthwhile target doesn't attack; the next one in order is tried
  for (const w of list) {
    const target = attackTarget(db, s, p, w);
    if (target) return { type: "attack", attacker: w.attacker, target, booster: w.booster };
  }
  return { type: "next-phase" };
}

// The vanguard if the attack can hit it; else a rear-guard it can hit (rearGuardTargetRank); else the vanguard anyway when
// the attacker is our vanguard (drive check) or its attack ability pays off; else no attack
function attackTarget(db: CardDB, s: GameState, p: PlayerId, w: Swing): Circle | undefined {
  const opp = s.players[other(p)];
  const allowed = attackOptions(db, s, p).filter((o) => o.attacker === w.attacker).map((o) => o.target);
  const hits = (c: Circle) => allowed.includes(c) && !!opp.circles[c] && powerOf(db, opp, c) <= w.power;
  if (hits("vc")) return "vc";
  const rc = (["front_left", "front_right"] as Circle[]).filter((c) => hits(c) && !leavesThisTurn(opp.circles[c]!))
    .sort((a, b) => rearGuardTargetRank(db, opp.circles[b]!) - rearGuardTargetRank(db, opp.circles[a]!))[0];
  if (rc) return rc;
  if (!allowed.includes("vc")) return undefined;
  if (w.attacker === "vc") return "vc";
  const card = db[s.players[p].circles[w.attacker]!.key];
  if (hasAttackAbility(card) && !fastMode.on && attackPaysOff(db, s, p, w)) return "vc";
  return undefined;
}

// An ability of the attacker that works by attacking the vanguard even without a hit (when it attacks, or at the end of that battle)
const hasAttackAbility = (card: Card) => card.abilities.some((ab) => {
  const t = ab.timing ?? "";
  return (/^attack\(self/.test(t) && !/target=RC/.test(t)) || /^battle-end\(self(, did=attack-VC)?\)/.test(t);
});

// Play the turn to its end with the policy twice: attacking the vanguard with this unit, and this unit not attacking (rested)
// Worth it if the first ends with the higher board score. Nested checks inside these plays go at most ATTACK_SIM_DEPTH deep
const ATTACK_SIM_DEPTH = 2;
let attackSimDepth = 0;

function attackPaysOff(db: CardDB, s: GameState, p: PlayerId, w: Swing): boolean {
  if (attackSimDepth >= ATTACK_SIM_DEPTH) return false;
  attackSimDepth++;
  try {
    const attacked = tryApply(db, s, p, { type: "attack", attacker: w.attacker, target: "vc", booster: w.booster });
    if (!attacked) return false;
    const skipped = cloneState(s);
    skipped.players[p].circles[w.attacker]!.rested = true;
    return evaluate(db, playOutTurn(db, attacked.state, p), p) > evaluate(db, playOutTurn(db, skipped, p), p);
  } finally {
    attackSimDepth--;
  }
}

// The rest of p's turn played by the policy for both players
function playOutTurn(db: CardDB, s: GameState, p: PlayerId): GameState {
  let cur = s;
  for (let i = 0; i < 300 && !cur.winner && cur.turnPlayer === p; i++) {
    const q = cur.awaiting?.player;
    if (!q) break;
    let next: ReturnType<typeof tryApply> = undefined;
    for (const a of [policy(db, cur, q), ...fallbacks(cur)]) if ((next = tryApply(db, cur, q, a))) break;
    if (!next) break;
    cur = next.state;
  }
  return cur;
}

// A rear-guard ability that gives its side more attacks: calls units to RC or stands units (works while the unit is on RC)
const givesMoreAttacks = (card: Card) => card.abilities.some((ab) =>
  ((ab.zone ?? "").includes("RC") || (!ab.zone && !/^enter\(/.test(ab.timing ?? "")))
  && ab.effect.some((e) => /^stand\(/.test(e) || (/^call\(/.test(e) && /→RC/.test(e) && !/^call\(self→/.test(e))));

// Rear-guard target order: gives more attacks, then can intercept, then higher grade
export function rearGuardTargetRank(db: CardDB, u: CardInstance): number {
  const card = db[u.key];
  return (givesMoreAttacks(card) ? 1000 : 0) + (canIntercept(card, u) ? 100 : 0) + card.grade;
}

// ---------- Guarding ----------

interface GuardItem { uid?: string; intercept?: Circle; shield: number; cost: number; recall?: boolean; reserve?: boolean }

// Chance of revealing k triggers from checking n cards (drawn without replacement: hypergeometric) dist[k]
export function triggerDist(N: number, T: number, n: number): number[] {
  let dist = [1];
  for (let i = 0; i < Math.min(n, N); i++) {
    const next = Array<number>(dist.length + 1).fill(0);
    dist.forEach((pk, k) => {
      const q = Math.max(0, Math.min(1, (T - k) / (N - i)));
      next[k + 1] += pk * q;
      next[k] += pk * (1 - q);
    });
    dist = next;
  }
  return dist;
}

// The attacker's effect forbids calling cards of this grade or greater from hand to GC this battle
const guardBanned = (s: GameState, grade: number) => s.battle?.guardGradeBan !== undefined && grade >= s.battle.guardGradeBan;

// A unit the deck can call back from somewhere other than the hand (drop, soul, bind, deck), so losing it to intercept costs no hand card
export function recallable(db: CardDB, s: GameState, p: PlayerId, u: CardInstance): boolean {
  const ps = s.players[p];
  const keys = new Set<string>();
  for (const z of PILE_ZONES) for (const i of ps[z]) if (!isHidden(i)) keys.add(i.key);
  for (const i of Object.values(ps.circles)) if (i && !isHidden(i)) keys.add(i.key);
  for (const k of intelOf(s)?.pools[p].main.keys() ?? []) keys.add(k);
  const unit = db[u.key];
  for (const k of keys) {
    const card = db[k];
    if (!card) continue;
    for (const ab of card.abilities) for (const e of ab.effect) {
      const m = e.match(/^(?:search-)?call\(([a-z+]+)(?:→RC)?/);
      if (!m || !/→RC|^search-call/.test(e) || m[1] === "hand") continue;
      if (m[1] === "self") { if (k === u.key) return true; continue; }
      const flt = parseCode(e).named.filter;
      const env = { db, source: card, sourceKey: k };
      if (flt?.includes("that-card")) {
        // "that card" is the one the timing saw: it calls back an interceptor only when that timing is a card going from GC to the drop zone
        const t = ab.timing ? parseCode(ab.timing) : undefined;
        if (t?.name !== "to-drop" || (t.named.from && !t.named.from.includes("GC"))) continue;
        if (!t.named.filter || cardMatches(unit, t.named.filter, env)) return true;
        continue;
      }
      if (!flt || cardMatches(unit, flt, env)) return true;
    }
  }
  return false;
}

function guardItems(db: CardDB, s: GameState, p: PlayerId): GuardItem[] {
  const ps = s.players[p];
  const items: GuardItem[] = [];
  const reserve = strideReserve(db, s, p);
  for (const h of ps.hand) {
    const card = db[h.key];
    if (isG(card) || isSentinel(card) || guardBanned(s, card.grade)) continue;
    const shield = shieldIn(db, h);
    if (shield > 0) items.push({ uid: h.uid, shield, cost: keepValue(db, s, p, h), reserve: reserve.has(h.uid) });
  }
  for (const c of ["front_left", "front_right"] as Circle[]) {
    const u = ps.circles[c];
    if (u && c !== s.battle!.target && canIntercept(db[u.key], u)) items.push({ intercept: c, shield: shieldOf(db, u), cost: unitValue(db, u) * UNIT.interceptCost, recall: recallable(db, s, p, u) });
  }
  return items.sort((a, b) => b.shield - a.shield);
}

// The cheapest set (lowest total keepValue / unitValue) that gives at least need Shield
function cheapest(items: GuardItem[], need: number): { picks: GuardItem[]; cost: number } | undefined {
  if (need <= 0) return { picks: [], cost: 0 };
  let best: { picks: GuardItem[]; cost: number } | undefined;
  const suffix = items.map((_, i) => items.slice(i).reduce((n, x) => n + x.shield, 0));
  const walk = (i: number, picked: GuardItem[], shield: number, cost: number) => {
    if (best && cost >= best.cost) return;
    if (shield >= need) { best = { picks: picked, cost }; return; }
    if (i >= items.length || shield + suffix[i] < need) return;
    walk(i + 1, [...picked, items[i]], shield + items[i].shield, cost + items[i].cost);
    walk(i + 1, picked, shield, cost);
  };
  walk(0, [], 0, 0);
  return best;
}

// Shield a G guardian can actually give (including on-GC abilities whose cost can be paid)
function gGuardianShield(db: CardDB, s: GameState, p: PlayerId, g: CardInstance): number {
  const ps = s.players[p];
  const card = db[g.key];
  let v = card.shield ?? 0;
  for (const ab of card.abilities) {
    if (ab.kind !== "AUTO") continue;
    const gb = (ab.cond ?? []).map((c) => c.match(/GB\((\d+)\)/)).find(Boolean);
    if (gb && generationBreak(db, ps) < +gb[1]) continue;   // a G guardian adds GB when it returns to the G zone after the battle, not when called
    if (!(ab.cost ?? []).every((c) => payRuleCost(db, s, p, c, "", [], true))) continue;
    for (const e of ab.effect) {
      const m = e.match(/^shield\(\+(\d+), self/);
      if (m) v += +m[1];
      if (/^call\([a-z+]+→GC/.test(e)) v += gcCallShield(db, ps, card, e);
    }
  }
  return v;
}

// Shield from an effect that calls cards from the drop / hand / soul to GC: the best cards its filter (and set rule) allows
function gcCallShield(db: CardDB, ps: PlayerState, source: Card, code: string): number {
  const c = parseCode(code);
  const from = c.pos[0].split("→")[0];
  const n = Number(c.pos.map((x) => x.match(/^n[=≤](\d+)$/)).find(Boolean)?.[1] ?? 1);
  const flt = c.named.filter ?? "";
  const pool = [...(from.includes("drop") ? ps.drop : []), ...(from.includes("hand") ? ps.hand : []), ...(from.includes("soul") ? ps.soul : [])]
    .map((i) => db[i.key]).filter((k) => k && !isG(k) && printedShield(k) > 0 && (!flt || cardMatches(k, flt, { db, source, sourceKey: source.key })))
    .sort((a, b) => printedShield(b) - printedShield(a));
  const set = flt ? findSet(pool, flt, Math.min(n, pool.length)) : undefined;
  const picked = set ? set.map((k) => pool[k]) : pool.slice(0, n);
  return picked.reduce((sum, k) => sum + printedShield(k), 0);
}

// Take hits up to damage 5: below 4 take any hit that doesn't reach 6; at 4 only a Critical 1 hit that can't reveal triggers
// (a rear-guard, or a vanguard without a drive check). Attacks on rear-guards and Critical 0 attacks are never guarded
function takesHit(db: CardDB, s: GameState, p: PlayerId): boolean {
  const b = s.battle!;
  const atk = s.players[s.turnPlayer].circles[b.attacker];
  if (b.noHit || b.target !== "vc" || !atk) return true;
  const crit = criticalOf(db, atk);
  const d = s.players[p].damage.length;
  if (crit <= 0) return true;
  if (d + crit >= 6) return false;
  if (d <= 3) return true;
  return crit === 1 && (b.attacker !== "vc" || driveOf(db, atk) === 0);
}

// A sentinel whose no-hit covers the attacked unit and whose cost can be paid (discards: the cheapest cards its filter allows)
function sentinelGuard(db: CardDB, s: GameState, p: PlayerId): Action | undefined {
  const b = s.battle!;
  const ps = s.players[p];
  const target = ps.circles[b.target];
  if (ps.noSentinelGuard || !target) return undefined;
  const sentinels = ps.hand.filter((h) => !isHidden(h) && isSentinel(db[h.key]) && !guardBanned(s, db[h.key].grade))
    .sort((x, y) => keepValue(db, s, p, x) - keepValue(db, s, p, y));
  for (const sen of distinctByKey(sentinels)) {
    const card = db[sen.key];
    const ab = card.abilities.find((x) => x.effect.some((e) => e.startsWith("no-hit(")));
    if (!ab) continue;
    const nh = parseCode(ab.effect.find((e) => e.startsWith("no-hit("))!);
    const scope = nh.pos[0] ?? "";
    if ((scope.includes("VC") && b.target !== "vc") || (scope.includes("rear-guard") && b.target === "vc")) continue;
    const env = { db, source: card, sourceKey: card.key };
    if (nh.named.filter && !cardMatches(db[target.key], nh.named.filter, env)) continue;
    const used = new Set([sen.uid]);
    let payable = true;
    for (const code of ab.cost ?? []) {
      const c = parseCode(code);
      if (c.name !== "discard") { payable &&= payRuleCost(db, s, p, code, "", [], true); continue; }
      const n = parseInt(c.pos[0] ?? "1", 10) || 1;
      const picks = ps.hand.filter((h) => !used.has(h.uid) && !isG(db[h.key]) && (!c.named.filter || cardMatches(db[h.key], c.named.filter, env))).slice(0, n);
      if (picks.length < n) { payable = false; break; }
      for (const h of picks) used.add(h.uid);
    }
    if (payable) return { type: "guard", uids: [sen.uid] };
  }
  return undefined;
}

// Attacks still to come this turn (standing front-row units other than the attacker, boosted by a standing booster):
// the Shield each needs to miss our vanguard, not counting triggers
function laterAttacks(db: CardDB, s: GameState, p: PlayerId): { need: number; crit: number }[] {
  const atk = s.players[s.turnPlayer];
  const def = powerOf(db, s.players[p], "vc");
  const out: { need: number; crit: number }[] = [];
  for (const c of FRONT) {
    const u = atk.circles[c];
    if (!u || u.rested || c === s.battle!.attacker) continue;
    const bu = atk.circles[BEHIND[c]!];
    const boost = bu && !bu.rested && canBoost(db[bu.key]) ? powerOf(db, atk, BEHIND[c]!) : 0;
    const need = attackPowerOf(db, atk, c) + boost - def + 1;
    if (need > 0) out.push({ need, crit: criticalOf(db, u) });
  }
  return out;
}

// Once guarding: a sentinel against a vanguard with a drive check, or against any attack that would lose the game when nothing else stops it; otherwise hold the most drive-check triggers possible,
// at each count trying a G guardian alone (its Shield with abilities covers the attack), then cards from hand, then a G guardian topped up from hand.
// The first of these that leaves enough to guard every later attack this turn that would lose the game is used; if none does, the first.
// A unit the deck can't call back intercepts, and a card kept for the stride cost guards, only when this hit would lose the game
export function guardAction(db: CardDB, s: GameState, p: PlayerId): Action {
  const end: Action = { type: "end-guard" };
  if (takesHit(db, s, p)) return end;
  const b = s.battle!;
  const ps = s.players[p];
  const atkPs = s.players[s.turnPlayer];
  const atk = atkPs.circles[b.attacker]!;
  const drives = b.attacker === "vc" ? driveOf(db, atk) : 0;
  if (drives > 0) {
    const sen = sentinelGuard(db, s, p);
    if (sen) return sen;
  }
  const d = ps.damage.length;
  const A = attackPowerOf(db, atkPs, b.attacker);
  const D = powerOf(db, ps, b.target) + ps.guardian.reduce((n, g) => n + shieldOf(db, g), 0);
  const all = guardItems(db, s, p);
  const lethal = d + criticalOf(db, atk) >= 6;
  const items = all.filter((x) => (!x.intercept || x.recall || lethal) && (!x.reserve || lethal));
  const min = guardMin(db, s, s.turnPlayer);
  const idOf = (x: GuardItem) => x.uid ?? x.intercept!;
  const handGuard = (pool: GuardItem[], need: number) => {
    const c = cheapest(pool, need);
    if (!c) return undefined;
    const uids = c.picks.filter((x) => x.uid).map((x) => x.uid!);
    if (uids.length > 0 && uids.length < min) return undefined;
    return { picks: c.picks, action: { type: "guard", uids, intercept: c.picks.filter((x) => x.intercept).map((x) => x.intercept!) } as Action };
  };
  const gs = gGuardianBlocked(db, s, p) ? [] : distinctByKey(ps.gZone.filter((x) => !x.faceUp && db[x.key].type === "g-guardian")).flatMap((g) => {
    const flt = guardianDiscardFilter(db[g.key]);
    const discard = ps.hand.filter((h) => !isHidden(h) && cardMatches(db[h.key], flt, { db })).sort((x, y) => keepValue(db, s, p, x) - keepValue(db, s, p, y))[0];
    return discard ? [{ g, discard, shield: gGuardianShield(db, s, p, g) }] : [];
  }).sort((x, y) => y.shield - x.shield);

  // Can what's left after this guard (used ids, a G guardian called or not) still guard each later attack that would lose the game?
  const later = laterAttacks(db, s, p).filter((x) => d + x.crit >= 6).sort((x, y) => y.need - x.need);
  const sentinels = ps.noSentinelGuard ? [] : ps.hand.filter((h) => !isHidden(h) && isSentinel(db[h.key]) && !guardBanned(s, db[h.key].grade));
  const holdsLater = (used: Set<string>, usedG: boolean) => {
    let left = all.filter((x) => !used.has(idOf(x)));
    let sens = sentinels.filter((h) => !used.has(h.uid)).length;
    let g = usedG ? undefined : gs.find((x) => !used.has(x.discard.uid));
    const take = (picks: GuardItem[]) => { left = left.filter((x) => !picks.includes(x)); };
    for (const a of later) {
      if (sens > 0) {
        sens--;
        const discard = left.filter((x) => x.uid).sort((x, y) => x.cost - y.cost)[0];   // a sentinel's cost: about one more card
        if (discard) take([discard]);
        continue;
      }
      const c = cheapest(left, a.need);
      if (c) { take(c.picks); continue; }
      const gg = g;
      const t = gg && cheapest(left.filter((x) => x.uid !== gg.discard.uid), a.need - gg.shield);
      if (gg && t) { take([...t.picks, ...left.filter((x) => x.uid === gg.discard.uid)]); g = undefined; continue; }
      return false;
    }
    return true;
  };

  const options: { action: Action; used: Set<string>; usedG: boolean }[] = [];
  for (let L = drives; L >= 0; L--) {
    const need = A + 5000 * L - D + 1;
    if (need <= 0) { options.push({ action: end, used: new Set(), usedG: false }); break; }
    const callG = (x: (typeof gs)[number], picks: GuardItem[] = []): (typeof options)[number] =>
      ({ action: { type: "call-g-guardian", gUid: x.g.uid, discardUid: x.discard.uid }, used: new Set([x.discard.uid, ...picks.map(idOf)]), usedG: true });
    const g = gs.find((x) => x.shield >= need);
    if (g) options.push(callG(g));
    const hand = handGuard(items, need);
    if (hand) options.push({ action: hand.action, used: new Set(hand.picks.map(idOf)), usedG: false });
    for (const x of gs) {
      const t = handGuard(items.filter((i) => i.uid !== x.discard.uid), need - x.shield);
      if (t) { options.push(callG(x, t.picks)); break; }
    }
  }
  const pick = (options.find((o) => holdsLater(o.used, o.usedG)) ?? options[0])?.action;
  return pick ?? (lethal && drives === 0 ? sentinelGuard(db, s, p) : undefined) ?? end;
}

// ---------- Abilities ----------

export function wantUse(db: CardDB, s: GameState, entry: QueueEntry): boolean {
  if (!entry.optional) return true;
  const ps = s.players[entry.owner];
  const ab = entry.ability;
  for (const code of ab.cost ?? []) {
    const c = parseCode(code);
    const n = parseInt(c.pos[0] ?? "1", 10) || 1;
    if (c.name === "mill" && ps.deck.length <= n + ABILITY.millKeep) return false;
    if (c.name === "discard" && !ab.effect.some((e) => e.startsWith("no-hit"))) {
      const spare = ps.hand.filter((h) => h.uid !== entry.uid && keepValue(db, s, entry.owner, h) < HAND.spareBelow);
      if (!spare.length) return false;
    }
  }
  return true;
}

// Preferred order: CC/SC first (to pay later costs), CB payers later
function priority(entry: QueueEntry): number {
  const eff = entry.ability.effect.join(" ");
  const cost = (entry.ability.cost ?? []).join(" ");
  let v = 0;
  if (/\bCC\(|\bSC\(/.test(eff)) v += QUEUE.chargesResource;
  if (!entry.optional) v += QUEUE.mandatory;
  if (/CB\(/.test(cost)) v += QUEUE.paysCounterBlast;
  return v;
}

// The main effect must happen for the cost to be worth it; checked from events while this ability resolves (any one is enough)
type Ev = { code: string; player: PlayerId; text: { key: string } };
const MAIN_EFFECT: [RegExp, (e: Ev, p: PlayerId) => boolean][] = [
  [/^call\((?!self|G→)/, (e, p) => e.code === "call" && e.player === p],
  [/^search\(deck→hand/, (e, p) => e.text.key === "log.searchHand" && e.player === p],
  [/^draw\(/, (e, p) => e.code === "draw" && e.player === p],
  [/^retire\(opp-RC/, (e, p) => e.code === "retired" && e.player !== p],
];
// Effects the board score can't see (help guard or attack in this battle, including calls to GC) aren't judged by score
const COMBAT_EFFECT = /^(shield|power|critical|no-hit)\(|→GC/;
let simDepth = 0;
const MAX_SIM_DEPTH = 2;

// Keep stepping with the policy until the resolving ability and p's queue are empty
function settleOwn(db: CardDB, r: ReturnType<typeof tryApply>, p: PlayerId, events: Ev[]) {
  events.push(...(r?.events ?? []));
  for (let i = 0; r && i < 40 && r.state.awaiting?.player === p && (r.state.resolving || r.state.queue.some((e) => e.owner === p)); i++) {
    r = tryApply(db, r.state, p, policy(db, r.state, p));
    events.push(...(r?.events ?? []));
  }
  return r;
}

// CB to keep for the opponent's turn: G guardians whose ability costs CB and whose own cost a hand card can pay
function cbReserve(db: CardDB, s: GameState, p: PlayerId): number {
  const ps = s.players[p];
  return ps.gZone.some((g) => !g.faceUp && !isHidden(g) && db[g.key].type === "g-guardian"
    && db[g.key].abilities.some((a) => (a.cost ?? []).some((c) => c.startsWith("CB(")))
    && ps.hand.some((h) => !isHidden(h) && cardMatches(db[h.key], guardianDiscardFilter(db[g.key]), { db }))) ? 1 : 0;
}

function dipsBelowReserve(db: CardDB, s: GameState, p: PlayerId, cost: string[]): boolean {
  const pay = cost.map((c) => c.match(/^CB\((\d+)\)/)).reduce((n, m) => n + (m ? +m[1] : 0), 0);
  if (!pay) return false;
  return s.players[p].damage.filter((d) => d.faceUp).length - pay < cbReserve(db, s, p);
}

// Try a costed ability in the head (follow the policy to the end) before actually paying
// Don't use it if: the main effect doesn't happen (e.g. no card to call), or paying CB/SB leaves the end of the turn worse than not using it
// Fast check without simulating: call/search effects with no source card to choose at all
function nothingToTake(db: CardDB, s: GameState, p: PlayerId, uid: string, effect: string[]): boolean {
  const ps = s.players[p];
  return effect.every((e) => {
    const m = e.match(/^(call|search)\(([a-z+]+)→/);
    if (!m) return false;
    const src = m[2];
    const pool = [...(src.includes("drop") ? ps.drop : []), ...(src.includes("hand") ? ps.hand : []), ...(src.includes("deck") ? ps.deck : [])];
    return !pool.some((i) => i.uid !== uid && !isG(db[i.key]));
  });
}

// During game simulation (search) only the fast check is used, so many rollouts fit
export const fastMode = { on: false };

function worthPaying(db: CardDB, s: GameState, p: PlayerId, index: number): boolean {
  const entry = ownQueue(s, p)[index];
  const cost = entry.ability.cost ?? [];
  if (simDepth >= MAX_SIM_DEPTH || !cost.length) return true;
  const checks = MAIN_EFFECT.filter(([re]) => entry.ability.effect.some((e) => re.test(e)));
  const scarce = cost.some((c) => /^(CB|SB)\(/.test(c)) && !entry.ability.effect.every((e) => COMBAT_EFFECT.test(e));
  if (!checks.length && !scarce) return true;
  if (nothingToTake(db, s, p, entry.uid, entry.ability.effect)) return false;
  if (fastMode.on) return true;
  simDepth++;
  try {
    const events: Ev[] = [];
    const used = settleOwn(db, tryApply(db, s, p, { type: "order-queue", index }), p, events);
    if (!used) return false;
    if (checks.length && !checks.some(([, hit]) => events.some((e) => hit(e, p)))) return false;
    if (!scarce) return true;
    const skipped = settleOwn(db, tryApply(db, s, p, { type: "decline-queue", index }), p, []);
    if (!skipped) return true;
    // Judged at the end of the turn: paying now may leave too little for an ability later this turn (an ACT that does more)
    const gain = evaluate(db, playOutTurn(db, used.state, p), p) - evaluate(db, playOutTurn(db, skipped.state, p), p);
    return gain > (s.turnPlayer === p && dipsBelowReserve(db, s, p, cost) ? ABILITY.keepCbMargin : 0);
  } finally {
    simDepth--;
  }
}

function orderQueue(db: CardDB, s: GameState, p: PlayerId): Action {
  const q = ownQueue(s, p);
  const order = q.map((e, i) => ({ e, i, v: priority(e) })).sort((a, b) => b.v - a.v);
  for (const { e, i } of order) if (wantUse(db, s, e) && (!e.optional || worthPaying(db, s, p, i))) return { type: "order-queue", index: i };
  const skip = q.findIndex((e) => e.optional);
  return skip >= 0 ? { type: "decline-queue", index: skip } : { type: "order-queue", index: 0 };
}

function choose(db: CardDB, s: GameState, p: PlayerId): Action {
  const c = s.awaiting!.choice!;
  const r = s.resolving;
  if (c.kind === "yesno") {
    return { type: "choose", option: r && wantUse(db, s, { ...r, optional: true }) ? "yes" : "no" };
  }
  if (c.kind === "option") {
    const ps = s.players[p];
    const cc = c.options.find((o) => o.startsWith("CC"));
    const sc = c.options.find((o) => o.startsWith("SC"));
    if (cc && ps.damage.some((d) => !d.faceUp) && (ps.soul.length >= 2 || !sc)) return { type: "choose", option: cc };
    if (sc) return { type: "choose", option: sc };
    return { type: "choose", option: c.options[0] };
  }
  return { type: "choose", option: "yes" };
}

function currentOp(s: GameState) {
  const r = s.resolving;
  return r ? parseCode(r.ops[r.i] ?? "") : undefined;
}

// Value of a unit called to the board from `from`: the most pressure it adds on a free circle (a booster behind a unit,
// an attacker in front; a grade 3 in the back adds none), plus its abilities that work once it is there
function fieldValue(db: CardDB, s: GameState, p: PlayerId, inst: CardInstance, from = "") {
  const ps = s.players[p];
  const card = db[inst.key];
  const free = RC.filter((c) => !ps.locked?.[c] && (!ps.circles[c] || leavesThisTurn(ps.circles[c]!)));
  const now = pressure(db, s, p);
  const gain = Math.max(0, ...free.map((c) => pressure(db, s, p, { [c]: inst }) - now));
  return gain + calledAbilities(card, from) * PICK.calledAbility + (card.trigger ? PICK.fieldTrigger : 0);
}

// Abilities of a card that work after it is called from `from`: on RC, or when it is placed on RC (from there), not ones
// that only hollow or retire it; one that Counter Charges counts twice
function calledAbilities(card: Card, from: string): number {
  let n = 0;
  for (const ab of card.abilities) {
    const t = ab.timing ?? "";
    const enters = /^enter\(RC, self/.test(t) && (!/from=/.test(t) || t.includes(`from=${from}`));
    if (!enters && !(ab.zone ?? "").includes("RC")) continue;
    if (ab.effect.every((e) => /^(hollow|retire)\(self/.test(e))) continue;
    n += ab.effect.some((e) => /^CC\(/.test(e)) ? 2 : 1;
  }
  return n;
}

// Value of a card sent to the drop zone (search to drop): don't pull triggers out of the deck
function dropValue(db: CardDB, inst: CardInstance) {
  const card = db[inst.key];
  return card.type === "normal" && !card.trigger ? PICK.dropNormal : -1;
}

// A card put into the drop zone from the deck by this step counts toward an if= of a later step of the same ability
// that isn't met yet (e.g. Obadiah: hollow-milled≥2 before it calls a Ghostie)
function helpsLaterIf(db: CardDB, s: GameState, p: PlayerId, inst: CardInstance): boolean {
  const r = s.resolving;
  if (!r) return false;
  const sc = { db, s, owner: p, source: locate(s, r.uid)?.inst, r };
  const plus = { ...r, done: { ...r.done, milled: [...(r.done.milled ?? []), { uid: inst.uid, key: inst.key }] } };
  return r.ops.slice(r.i + 1).some((code) => {
    const m = parseCode(code).named.if?.match(/^([\w-]+(?:\([^)]*\))?)(≥|=)(\d+)$/);
    return !!m && amount(sc, m[1]) < +m[3] && amount({ ...sc, r: plus }, m[1]) > amount(sc, m[1]);
  });
}

// Value of a card searched to hand: grades not yet in hand first
function searchValue(db: CardDB, s: GameState, p: PlayerId, inst: CardInstance) {
  const card = db[inst.key];
  const hand = s.players[p].hand;
  const have = hand.filter((h) => db[h.key].grade === card.grade).length;
  const vcGrade3 = card.grade === 3 && !isG(card) && vcAbilityCount(card) > 0 && !hasVcGrade3(db, hand) ? CALL.searchFirst : 0;
  return keepValue(db, s, p, inst) + (have ? 0 : PICK.searchNewGrade) + rideScore(card) * PICK.searchRideScore + vcGrade3;
}

function threat(db: CardDB, s: GameState, q: PlayerId, inst: CardInstance) {
  const c = circleOf(s, q, inst.uid);
  // Units that haven't attacked yet on the opponent's turn (when we shoot off-turn) are more dangerous
  return unitThreat(db, s, q, inst.uid) + (s.turnPlayer === q && c && !inst.rested ? THREAT.notYetAttacked : 0);
}

function selectTarget(db: CardDB, s: GameState, p: PlayerId): Action {
  const c = s.awaiting!.choice!;
  if (c.kind === "circle") return { type: "select-target", uids: [], to: pickCircle(db, s, p, c.options) };
  if (c.kind !== "cards") return { type: "select-target", uids: [] };
  const op = currentOp(s);
  const insts = c.options.map((u) => locate(s, u)?.inst).filter((i): i is CardInstance => !!i);
  const top = (score: (i: CardInstance) => number, n: number) =>
    [...insts].sort((a, b) => score(b) - score(a)).slice(0, n).map((i) => i.uid);
  const ps = s.players[p];
  const name = op?.name ?? "";
  const dst = op?.pos[0]?.split("→")[1];
  let uids: string[];
  switch (name) {
    case "discard": uids = top((i) => -keepValue(db, s, p, i), c.min); break;
    case "retire-own": uids = top((i) => -unitValue(db, i), c.min); break;
    case "search":
      if (dst === "hand") { uids = top((i) => searchValue(db, s, p, i), c.max); break; }
      {
        const help = (i: CardInstance) => (dst === "drop" && helpsLaterIf(db, s, p, i) ? PICK.dropForCondition : 0);
        const v = (i: CardInstance) => dropValue(db, i) + help(i);
        uids = insts.filter((i) => v(i) > 0).sort((a, b) => v(b) - v(a))
          .slice(0, Math.max(0, Math.min(c.max, ps.deck.length - 10))).map((i) => i.uid);   // deck is low, don't send more to the drop
      }
      break;
    case "call":
      if (dst === "GC") {
        // Only cards with Shield, highest first; a set rule in the filter picks the largest set among them
        const shields = insts.filter((i) => shieldOf(db, i) > 0).sort((a, b) => shieldOf(db, b) - shieldOf(db, a));
        const flt = op?.named.filter ?? "";
        uids = shields.slice(0, c.max).map((i) => i.uid);
        if (flt) for (let n = Math.min(c.max, shields.length); n > 0; n--) {
          const found = findSet(shields.map((i) => db[i.key]), flt, n);
          if (found) { uids = found.map((k) => shields[k].uid); break; }
        }
      } else {
        const best = top((i) => fieldValue(db, s, p, i, op?.pos[0]?.split("→")[0]), 1);
        const anyRoom = RC.some((rc) => !ps.circles[rc] || leavesThisTurn(ps.circles[rc]!));
        uids = c.min > 0 || anyRoom ? best : [];
      }
      break;
    case "retire": {
      const opp = other(p);
      uids = top((i) => threat(db, s, opp, i), c.max);
      break;
    }
    case "opp-retires": uids = top((i) => -unitValue(db, i), c.min); break;   // the opponent's effect: give up our weakest rear-guards
    case "power": case "critical": case "shield": uids = top((i) => statTargetValue(db, s, p, i), c.max); break;
    case "swap": uids = []; break;
    case "no-hit": uids = top((i) => (s.battle && ps.circles[s.battle.target]?.uid === i.uid ? 1 : 0), 1); break;   // the attacked unit
    case "g-assist":
      uids = c.prompt.key === "choice.gAssistPick" ? top((i) => searchValue(db, s, p, i), c.max) : top((i) => -keepValue(db, s, p, i), c.min);
      break;
    default: uids = top(() => 0, Math.max(c.min, Math.min(1, c.max)));
  }
  if (uids.length < c.min) uids = [...uids, ...c.options.filter((u) => !uids.includes(u))].slice(0, c.min);
  uids = uids.slice(0, c.max);
  // A set rule in the filter (same-grade, different-grades): keep the preferred cards first, but choose a set the rule accepts
  const flt = op?.named.filter ?? "";
  const cardOf = (u: string) => db[locate(s, u)!.inst.key];
  if (flt && uids.length && !setOk(uids.map(cardOf), flt)) {
    const order = [...uids, ...c.options.filter((u) => !uids.includes(u))];
    const found = findSet(order.map(cardOf), flt, uids.length);
    if (found) uids = found.map((k) => order[k]);
  }
  return { type: "select-target", uids };
}

// Units that benefit from extra Power: those that will still attack or still boost
function statTargetValue(db: CardDB, s: GameState, p: PlayerId, inst: CardInstance) {
  const c = circleOf(s, p, inst.uid);
  if (!c) return 0;
  const W = STAT_TARGET;
  if (s.turnPlayer !== p) return c === s.battle?.target ? W.defendingAttacked : c === "vc" ? W.defendingVanguard : 0;
  if (inst.rested) return 0;
  if (c === "vc") return W.vanguard;
  if (FRONT.includes(c)) return W.frontRow;
  const front = FRONT.find((f) => BEHIND[f] === c);
  return front && s.players[p].circles[front] && canBoost(db[inst.key]) ? W.booster : W.other;
}

export function pickCircle(db: CardDB, s: GameState, p: PlayerId, options: Circle[]): Circle | undefined {
  const ps = s.players[p];
  const r = s.resolving;
  const uid = r ? (r.local.card ? String(r.local.card) : r.uid) : undefined;
  const inst = uid ? locate(s, uid)?.inst : undefined;
  if (!inst) return options[0];
  const card = db[inst.key];
  const score = (c: Circle) => {
    const occ = ps.circles[c];
    let v = 0;
    const isFront = FRONT.includes(c);
    if (canBoost(card)) {
      const front = FRONT.find((f) => BEHIND[f] === c);
      v += isFront ? CIRCLE.boosterFront : front && ps.circles[front] ? (front === "vc" ? CIRCLE.boosterBehindVanguard : CIRCLE.boosterBehindRearGuard) : CIRCLE.boosterEmptyColumn;
    } else v += isFront ? CIRCLE.attackerFront : CIRCLE.attackerBack;
    if (occ) v += leavesThisTurn(occ) ? CIRCLE.replaceLeaving : CIRCLE.replaceUnit + unitValue(db, occ) * CIRCLE.replaceUnitValue;
    return v;
  };
  const best = [...options].sort((a, b) => score(b) - score(a))[0];
  return best && score(best) > CIRCLE.skipBelow ? best : undefined;
}

// ---------- Triggers ----------

function triggerTarget(db: CardDB, s: GameState, p: PlayerId): Action {
  const b = s.battle!;
  const t = b.pendingTrigger!;
  const ps = s.players[p];
  const heal = () => {
    if (t.kind !== "heal") return undefined;
    const down = ps.damage.find((d) => !d.faceUp);
    return (down ?? ps.damage.at(-1))?.uid;
  };
  if (t.during === "damage" || s.turnPlayer !== p) return { type: "trigger-target", powerTo: "vc", extraTo: t.kind === "critical" ? "vc" : undefined, healUid: heal() };
  const opp = s.players[other(p)];
  const ap = attackPowerOf(db, ps, b.attacker);
  const dp = powerOf(db, opp, b.target) + opp.guardian.reduce((n, g) => n + shieldOf(db, g), 0);
  const blocked = b.noHit || !opp.circles[b.target];
  // Front-row units that haven't attacked, where trigger Power adds pressure
  const oppVc = powerOf(db, opp, "vc");
  const waiting = (["front_left", "front_right"] as Circle[]).filter((c) => ps.circles[c] && !ps.circles[c]!.rested)
    .sort((x, y) => {
      const gain = (c: Circle) => forced(attackPower(db, ps, c, BEHIND[c]) + t.power, oppVc) - forced(attackPower(db, ps, c, BEHIND[c]), oppVc);
      return gain(y) - gain(x) || attackPower(db, ps, y, BEHIND[y]) - attackPower(db, ps, x, BEHIND[x]);
    });
  const willHitWith = (extra: number) => !blocked && ap + extra >= dp;
  if (t.kind === "stand") {
    const rested = (["front_left", "front_right"] as Circle[]).filter((c) => ps.circles[c]?.rested).sort((x, y) => powerOf(db, ps, y) - powerOf(db, ps, x))[0];
    if (rested && b.attacker !== rested) return { type: "trigger-target", powerTo: willHitWith(0) || !willHitWith(t.power) ? rested : b.attacker, extraTo: rested };
  }
  const powerTo: Circle = willHitWith(t.power) && !willHitWith(0) ? b.attacker : waiting[0] ?? b.attacker;
  if (t.kind === "critical") {
    const hits = willHitWith(powerTo === b.attacker ? t.power : 0);
    const extraTo: Circle = hits && b.target === "vc" ? b.attacker : waiting[0] ?? b.attacker;
    return { type: "trigger-target", powerTo, extraTo };
  }
  return { type: "trigger-target", powerTo, healUid: heal() };
}
