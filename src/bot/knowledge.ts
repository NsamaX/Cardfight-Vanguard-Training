// Shared knowledge of card values the bot uses (unit = roughly "1 card")
import { parseCode } from "../engine/code";
import { payRuleCost } from "../engine/cont";
import { generationBreak, isG, isSentinel, printedShield, vcGrade, type CardDB } from "../engine/rules";
import { cardMatches } from "../engine/vocab/filters";
import type { Card, CardInstance, GameState, PlayerId } from "../engine/types";
import { isHidden } from "./view";

export const vcAbilityCount = (card: Card) => card.abilities.filter((ab) =>
  (ab.zone ?? "").includes("VC") || /^(ridden-upon|enter\(VC)/.test(ab.timing ?? "")).length;

export const rcAbilityCount = (card: Card) => card.abilities.filter((ab) =>
  ab.kind !== "CONT" && ((ab.zone ?? "").includes("RC") || /enter\(RC/.test(ab.timing ?? ""))).length;

// Has an ability that searches the deck to hand for a grade 3 with a vanguard ability (deckKeys = cards that may be in the deck)
// onRC: only abilities that trigger when the card is placed on RC
export function findsVcGrade3(db: CardDB, card: Card, deckKeys: string[], onRC = false): boolean {
  const targets = deckKeys.map((k) => db[k]).filter((t) => t && !isG(t) && t.grade === 3 && vcAbilityCount(t) > 0);
  if (!targets.length) return false;
  return card.abilities.some((ab) => (!onRC || /^enter\(RC, self/.test(ab.timing ?? "")) && ab.effect.some((e) => {
    const c = parseCode(e);
    if (c.name !== "search" || !c.pos[0]?.startsWith("deck→hand")) return false;
    const flt = c.named.filter;
    return targets.some((t) => !flt || cardMatches(t, flt, { db, source: card, sourceKey: card.key }));
  }));
}

// The rules remove this unit at the end of the turn (hollowed, or a delayed effect retires it)
export const leavesThisTurn = (inst: CardInstance) => inst.hollowed || !!inst.leaving;

export const shieldIn = (db: CardDB, inst: CardInstance) => (isHidden(inst) ? 6000 : printedShield(db[inst.key]));

// Value of a hand card: Shield usable for guarding + key cards to keep for ride/stride/G guardian calls
export function keepValue(db: CardDB, s: GameState, p: PlayerId, inst: CardInstance): number {
  if (isHidden(inst)) return 0.9;
  const ps = s.players[p];
  const card = db[inst.key];
  if (isG(card)) return 2;
  let v = 0.55 + printedShield(card) / 10000 * 0.55;
  if (isSentinel(card)) v += 0.9;
  if (card.trigger === "heal" && ps.gZone.some((g) => !g.faceUp && db[g.key].type === "g-guardian")) v += 0.35;
  const g = vcGrade(db, ps);
  const sameGrade = ps.hand.filter((h) => !isHidden(h) && db[h.key].grade === card.grade && !isG(db[h.key]));
  if (card.grade === g + 1 && card.grade <= 3) v += sameGrade[0]?.uid === inst.uid ? 1.6 : 0.1;   // the card needed to ride next turn
  if (card.grade === 3 && g >= 3 && sameGrade[0]?.uid === inst.uid) v += 0.35;                   // discarded as next turn's stride cost
  return v;
}

// Value of a unit on the board (used when choosing which unit to lose)
export function unitValue(db: CardDB, inst: CardInstance): number {
  const card = db[inst.key];
  if (leavesThisTurn(inst)) return 0.1;
  return 0.35 + (card.power ?? 0) / 25000;
}

// Ride score: high for vanguard abilities, low for rear-guard abilities, never ride a sentinel
export function rideScore(card: Card): number {
  return vcAbilityCount(card) * 1.0 - rcAbilityCount(card) * 0.4 - (isSentinel(card) ? 5 : 0) - (card.trigger ? 3 : 0);
}

// G unit score: abilities actually usable after striding
export function strideScore(db: CardDB, s: GameState, p: PlayerId, g: CardInstance): number {
  const ps = s.players[p];
  const card = db[g.key];
  const gb = generationBreak(db, ps) + 1;
  const copies = ps.gZone.filter((x) => !x.faceUp && x.key === g.key).length;
  let v = 0.1 * copies;
  for (const ab of card.abilities) {
    if (ab.kind === "STRIDE" || ab.kind === "CONT") continue;
    const need = (ab.cond ?? []).map((c) => c.match(/GB\((\d+)\)/)).find(Boolean);
    if (need && gb < +need[1]) continue;
    if (!(ab.cost ?? []).every((c) => payRuleCost(db, s, p, c, "", [], true))) continue;
    if (ab.kind === "ACT" && (ab.zone ?? "").includes("G")) continue;   // ACT from the G zone
    v += 1;
  }
  return v;
}
