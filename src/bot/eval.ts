// Board score from player p's point of view (unit = 1 card), used to judge each simulation run
import { BEHIND, FRONT, canBoost, generationBreak, isSentinel, other, powerOf, type CardDB } from "../engine/rules";
import type { GameState, PlayerId } from "../engine/types";
import { keepValue, leavesThisTurn, unitValue } from "./knowledge";
import { isHidden } from "./view";
import { BOARD as W } from "./weights";

function side(db: CardDB, s: GameState, p: PlayerId): number {
  const ps = s.players[p], opp = s.players[other(p)];
  let v = -W.damage[Math.min(5, ps.damage.length)];
  const vc = ps.circles.vc ? db[ps.circles.vc.key] : undefined;
  v += (vc?.type === "g-unit" && ps.heart ? db[ps.heart.key].grade : vc?.grade ?? 0) * W.vanguardGrade;
  const cb = ps.damage.filter((d) => d.faceUp).length;
  v += Math.min(cb, 2) * W.counterBlastFirst + Math.max(0, cb - 2) * W.counterBlastMore;
  for (const h of ps.hand) v += keepValue(db, s, p, h);
  if (ps.damage.length >= 4 && ps.hand.some((h) => !isHidden(h) && isSentinel(db[h.key]))) v += W.sentinelAtDamage4;
  const oppVc = powerOf(db, opp, "vc") || 1;
  for (const c of FRONT) {
    const u = ps.circles[c];
    if (!u) continue;
    if (c !== "vc") v += unitValue(db, u);
    const b = BEHIND[c];
    const bu = b ? ps.circles[b] : undefined;
    const boost = bu && canBoost(db[bu.key]) && !leavesThisTurn(bu) ? (db[bu.key].power ?? 0) : 0;
    if (bu) v += unitValue(db, bu) * (boost ? 1 : W.unboostedBack);
    const col = (c === "vc" ? powerOf(db, ps, c) : db[u.key].power ?? 0) + boost;
    if (col >= oppVc) v += W.columnHits + Math.min(W.columnPer5000Max, Math.floor((col - oppVc) / 5000)) * W.columnPer5000;
  }
  v += generationBreak(db, ps) * W.generationBreak + ps.gZone.filter((g) => !g.faceUp).length * W.faceDownG;
  v += Math.min(ps.soul.length, W.soulMax) * W.soul + Math.min(ps.drop.length, W.dropMax) * W.drop;
  if (ps.deck.length < W.lowDeckBelow) v -= (W.lowDeckBelow - ps.deck.length) * W.lowDeck;
  return v;
}

export function evaluate(db: CardDB, s: GameState, p: PlayerId): number {
  if (s.winner) return s.winner === p ? W.win : -W.win;
  return side(db, s, p) - side(db, s, other(p));
}
