// Moving cards between zones. Every move goes through here and sends one kind of event, { kind: "move", from, to, by, as },
// so a timing like "when this card is put into the drop zone from your soul" is only a filter on that event (vocab/timings.ts).
import { msg, type Msg } from "../i18n/msg";
import { emit } from "./abilities";
import { circleMsg, type CardDB } from "./rules";
import { ev, locate, name, playerMsg, pull, reset, takeFrom, win, type Out } from "./state";
import { other } from "./rules";
import type { Ability, CardInstance, Circle, GameState, MoveEvent, PlayerId, Zone } from "./types";

// The zone a located card is in, as move events name it
export function zoneOf(at: NonNullable<ReturnType<typeof locate>>): Zone {
  if (at.zone === "circle") return at.circle === "vc" ? "VC" : "RC";
  if (at.zone === "heart" || at.zone === "mate") return "VC";
  if (at.zone === "locked") return "RC";
  if (at.zone === "gZone") return "G";
  if (at.zone === "guardian") return "GC";
  if (at.zone === "rcSoul") return "RC-soul";
  return at.zone;
}

export interface CardMove { uid: string; from: Zone; to: Zone }

// Moves made while apply() runs, in order (the board animates them one step after another); not part of the state
let moveLog: CardMove[] | undefined;
export function collectMoves<T>(run: () => T): { result: T; moves: CardMove[] } {
  const outer = moveLog, moves: CardMove[] = [];
  moveLog = moves;
  try { return { result: run(), moves }; } finally { moveLog = outer; }
}

export function moved(db: CardDB, s: GameState, e: Omit<MoveEvent, "kind" | "grants"> & { grants?: Ability[] }) {
  moveLog?.push({ uid: e.uid, from: e.from, to: e.to });
  const r = s.resolving;
  emit(db, s, { kind: "move", grants: [], cause: r?.owner, causeKey: r ? locate(s, r.uid)?.inst.key : undefined, ...e });
}

type Pile = Exclude<Zone, "VC" | "RC" | "RC-soul">;
const PILE: Record<Pile, keyof Pick<GameState["players"]["me"], "hand" | "deck" | "drop" | "soul" | "damage" | "bind" | "gZone" | "guardian" | "removed">> = {
  hand: "hand", deck: "deck", drop: "drop", soul: "soul", damage: "damage", bind: "bind", G: "gZone", GC: "guardian", removed: "removed",
};

// Move a card to a pile of its owner (not onto a circle, see placeOnRC); top = the top of the deck instead of the bottom
export function moveCard(db: CardDB, s: GameState, uid: string, to: Pile, opts: { top?: boolean; by?: MoveEvent["by"]; as?: MoveEvent["as"]; causeKey?: string } = {}): CardInstance {
  const at = locate(s, uid);
  if (!at) throw new Error("card not found");
  const from = zoneOf(at), grants = at.inst.grants ?? [];
  // A rear-guard leaving the field: the cards under it go to the drop zone first
  if (at.zone === "circle" && at.inst.soul?.length) for (const c of [...at.inst.soul]) moveCard(db, s, c.uid, "drop");
  // The booster leaving the field stops boosting (10.4.1.12.1): the attacker loses the boost
  if (at.zone === "circle" && s.battle?.boosterUid === uid) {
    const atk = s.players[at.player].circles[s.battle.attacker];
    if (atk) atk.mods = atk.mods.filter((m) => m.source !== "boost");
    s.battle.boosterUid = undefined;
  }
  pull(s, uid);
  const inst = reset(at.inst, to !== "deck");
  const list = s.players[at.player][PILE[to]];
  if (to === "deck" && opts.top) list.unshift(inst); else list.push(inst);
  if (to === "deck") inst.placed = true;
  moved(db, s, { player: at.player, uid, key: inst.key, from, to, by: opts.by, as: opts.as, grants, ...(opts.causeKey ? { cause: at.player, causeKey: opts.causeKey } : {}) });
  if (from === "soul" && to === "drop") s.players[at.player].soulDroppedThisTurn = (s.players[at.player].soulDroppedThisTurn ?? 0) + 1;
  if (to === "soul" && from !== "soul" && s.resolving) s.players[at.player].souledThisTurn = (s.players[at.player].souledThisTurn ?? 0) + 1;
  return inst;
}

// Put a card into the soul of the rear-guard unitUid (under it)
export function intoUnitSoul(db: CardDB, s: GameState, uid: string, unitUid: string): CardInstance {
  const unitAt = locate(s, unitUid), at = locate(s, uid);
  if (!unitAt || unitAt.zone !== "circle" || !at) throw new Error("card not found");
  const from = zoneOf(at);
  pull(s, uid);
  const inst = reset(at.inst);
  (unitAt.inst.soul ??= []).push(inst);
  moved(db, s, { player: at.player, uid, key: inst.key, from, to: "RC-soul" });
  return inst;
}

// Draw the top card; false = the deck was empty (that player loses)
export function drawCard(db: CardDB, s: GameState, p: PlayerId, out: Out): boolean {
  const top = s.players[p].deck[0];
  if (!top) {
    win(s, other(p), out, msg("win.deckOutDraw", { player: playerMsg(p) }));
    return false;
  }
  moveCard(db, s, top.uid, "hand", { by: "draw" });
  ev(out, "draw", p, msg("log.draw", { player: playerMsg(p) }));
  return true;
}

// A rear-guard leaves the board for the drop zone (retire)
export function retireUnit(db: CardDB, s: GameState, p: PlayerId, c: Circle, out: Out, why: Msg, by: "retire" | "hollow" = "retire") {
  const inst = s.players[p].circles[c];
  if (!inst) return;
  ev(out, "retired", p, msg("log.retired", { card: name(db, inst), why }), inst.uid);
  moveCard(db, s, inst.uid, "drop", { by });
}

// Lock a rear-guard: only the card itself is turned face down (the cards under it stay); it stays on its circle but isn't a unit
export function lockUnit(db: CardDB, s: GameState, p: PlayerId, c: Circle, out: Out) {
  const ps = s.players[p], inst = ps.circles[c];
  if (!inst || c === "vc") return;
  const rested = inst.rested;
  delete ps.circles[c];
  (ps.locked ??= {})[c] = reset(inst, false);
  inst.rested = rested;
  ev(out, "lock", p, msg("log.lock", { card: name(db, inst) }), inst.uid);
}

// At the end of the owner's turn, locked cards turn face up and are units again
export function unlockAll(db: CardDB, s: GameState, p: PlayerId, out: Out) {
  const ps = s.players[p];
  for (const [c, inst] of Object.entries(ps.locked ?? {}) as [Circle, CardInstance | undefined][]) {
    if (!inst) continue;
    inst.faceUp = true;
    ps.circles[c] = inst;
    ev(out, "unlock", p, msg("log.unlock", { card: name(db, inst) }), inst.uid);
  }
  ps.locked = undefined;
}

// Place a unit on RC; if a unit is already there, the old unit is retired. from: the zone it came from
export function placeOnRC(db: CardDB, s: GameState, p: PlayerId, inst: CardInstance, c: Circle, from: Zone, out: Out) {
  if (s.players[p].circles[c]) retireUnit(db, s, p, c, out, msg("reason.overCall"));
  s.players[p].circles[c] = reset(inst);
  ev(out, "call", p, msg("log.call", { player: playerMsg(p), card: name(db, inst), circle: circleMsg(c) }), inst.uid);
  moved(db, s, { player: p, uid: inst.uid, key: inst.key, from, to: "RC" });
}

// Stride a G unit from the G zone onto VC: the vanguard becomes its heart (the stride step, or an effect such as Sebreeze's)
export function strideOnto(db: CardDB, s: GameState, p: PlayerId, gUid: string, out: Out) {
  const ps = s.players[p];
  const g = takeFrom(ps.gZone, gUid, "G zone");
  const heart = ps.circles.vc!;
  // The old vanguard's (about to become the heart) AUTO (VC) "when your G unit strides" must be checked while it's still on VC
  emit(db, s, { kind: "stride", player: p, uid: g.uid, key: g.key });
  g.faceUp = true;
  g.rested = heart.rested;
  ps.heart = heart;
  ps.circles.vc = g;
  ev(out, "stride", p, msg("log.stride", { player: playerMsg(p), card: name(db, g), heart: name(db, heart) }), g.uid);
  moved(db, s, { player: p, uid: g.uid, key: g.key, from: "G", to: "VC" });
}

// The Legion vanguard is ridden upon (also as the heart under a G unit): its mate goes to the soul. Striding keeps the Legion
function leaveLegion(db: CardDB, s: GameState, p: PlayerId) {
  const mate = s.players[p].mate;
  if (mate) moveCard(db, s, mate.uid, "soul");
}

// Put a card from the deck beside the vanguard as its Legion mate
export function placeMate(db: CardDB, s: GameState, p: PlayerId, uid: string, out: Out) {
  const ps = s.players[p];
  const { inst, from } = takeForCircle(s, uid);
  ps.mate = reset(inst);
  ps.legionTurn = s.turn;
  ev(out, "legion", p, msg("log.legion", { player: playerMsg(p), card: name(db, ps.circles.vc!), mate: name(db, inst) }), inst.uid);
  moved(db, s, { player: p, uid: inst.uid, key: inst.key, from, to: "VC" });
  emit(db, s, { kind: "legion", player: p, uid: ps.circles.vc!.uid });
}

// Ride a card onto VC (from hand in the ride step, or from the drop zone by an effect): the old vanguard goes to the soul.
// With a G unit on VC, the card takes the heart's place and the old heart goes to the soul. rest: ride it as [Rest]
export function rideOnto(db: CardDB, s: GameState, p: PlayerId, uid: string, out: Out, rest?: boolean): CardInstance {
  const ps = s.players[p];
  const { inst, from } = takeForCircle(s, uid);
  const underG = !!ps.heart;
  const old = underG ? ps.heart! : ps.circles.vc!;
  inst.rested = rest ?? old.rested;
  leaveLegion(db, s, p);
  ps.soul.push(reset(old));
  moved(db, s, { player: p, uid: old.uid, key: old.key, from: "VC", to: "soul" });
  if (underG) ps.heart = inst; else ps.circles.vc = inst;
  s.riddenThisTurn = true;
  ev(out, "ride", p, msg("log.ride", { player: playerMsg(p), card: name(db, inst) }), inst.uid);
  emit(db, s, { kind: "ridden-upon", player: p, uid: old.uid, key: old.key, riderKey: inst.key });
  moved(db, s, { player: p, uid: inst.uid, key: inst.key, from, to: "VC" });
  return inst;
}

// The G unit on VC returns to the G zone face up and its heart is the vanguard again (end phase, or an effect);
// after an ultimate stride the whole G zone is removed from the game (rules 6.6.3.5)
export function returnGUnit(db: CardDB, s: GameState, p: PlayerId, out: Out) {
  const ps = s.players[p], vc = ps.circles.vc, heart = ps.heart;
  if (!vc || db[vc.key].type !== "g-unit" || !heart) return;
  heart.rested = vc.rested;
  ps.circles.vc = heart;
  ps.heart = undefined;
  ps.gZone.push(reset(vc, true));
  ev(out, "g-return", p, msg("log.gReturn", { card: name(db, vc) }), vc.uid);
  if (ps.ultimateStrode) {
    ps.ultimateStrode = false;
    for (const g of [...ps.gZone]) moveCard(db, s, g.uid, "removed");
    ev(out, "g-removed", p, msg("log.gZoneRemoved", { player: playerMsg(p) }));
  }
}

// Take a card out of its zone to put it on a circle, returning the zone it came from
export function takeForCircle(s: GameState, uid: string): { inst: CardInstance; from: Zone } {
  const at = locate(s, uid);
  if (!at) throw new Error("card not found");
  const from = zoneOf(at);
  pull(s, uid);
  return { inst: at.inst, from };
}
