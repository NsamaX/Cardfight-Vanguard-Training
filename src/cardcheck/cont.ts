// Checks a CONT ability on a board built from its card file: with its conditions met it must hold and change the units it
// says (compared with the same board where the card lacks that ability), and with one condition failing it must not
import { cloneState } from "../engine/clone";
import { parseCode } from "../engine/code";
import { refreshContinuous } from "../engine/cont";
import type { CardDB } from "../engine/rules";
import { fieldUnits, locate } from "../engine/state";
import type { Card, GameState } from "../engine/types";
import { checkTerm, condTerms } from "../engine/vocab/conditions";
import type { Finding } from "./explore";
import { OWNER, RUNTIME_TERMS, buildCont, labelOf, uncountable, type Variant } from "./scenario";

export interface ContCase { variant: string; skip?: string; findings: Finding[] }

// Ops whose CONT form changes units (the others are read by the rules when they apply: keywords, stride cost, guard limits, ...)
const UNIT_OPS = new Set(["power", "shield", "critical", "drive", "skill", "grant"]);

// What CONT abilities gave each unit on the field or the guardian circle
function observe(db: CardDB, start: GameState): string {
  const s = cloneState(start);
  refreshContinuous(db, s);
  const out: string[] = [];
  for (const [p, ps] of Object.entries(s.players)) {
    for (const u of [...fieldUnits(ps), ...ps.guardian]) {
      const mods = u.mods.filter((m) => m.until === "cont").map((m) => `${m.stat}${m.value}`).sort();
      const grants = (u.grants ?? []).filter((g) => g.fromCont).length;
      if (mods.length || grants) out.push(`${p}:${u.uid}:${mods.join(",")}:${grants}`);
    }
  }
  return out.sort().join(" ");
}

export function checkCont(card: Card, idx: number, base: CardDB, terms: (term: string) => boolean): ContCase[] {
  const ab = card.abilities[idx], label = labelOf(card, idx);
  const variants: Variant[] = [{ kind: "positive" }];
  for (const term of (ab.cond ?? []).flatMap(condTerms)) if (term === "own-turn" || terms(term)) variants.push({ kind: "cond-false", term });
  const changesUnits = ab.effect.some((e) => UNIT_OPS.has(parseCode(e).name));
  return variants.map((v) => {
    const variant = v.kind === "cond-false" ? `not when ${v.term} fails` : "applies";
    const db: CardDB = { ...base };
    const built = buildCont(db, card, idx, v);
    if ("skip" in built) return { variant, skip: built.skip, findings: [] };
    const findings: Finding[] = [];
    const scope = { db, s: built.s, owner: OWNER, source: locate(built.s, built.uid)?.inst, key: String(idx) };
    try {
      const failing = (ab.cond ?? []).flatMap(condTerms).filter((t) => !checkTerm(scope, t, "resolve"));
      if (v.kind === "positive" && failing.length) {
        if (failing.every((t) => RUNTIME_TERMS.test(t))) return { variant, skip: `${failing.join(", ")} can't be set on a board`, findings: [] };
        findings.push({ kind: "cont-condition", detail: `${label}: ${failing.join(", ")} doesn't hold on a board built for it`, path: [] });
      }
      if (v.kind === "cond-false" && !failing.length) findings.push({ kind: "cont-ran-anyway", detail: `${label} holds although ${v.term} doesn't`, path: [] });
      if (changesUnits) {
        const without: CardDB = { ...db, [card.key]: { ...card, abilities: card.abilities.map((a, i) => (i === idx ? { ...a, effect: [] } : a)) } };
        const changed = observe(db, built.s) !== observe(without, built.s);
        const none = uncountable(db, card, ab);
        if (v.kind === "positive" && !failing.length && !changed && none) return { variant, skip: `no card in the library passes ${none}, so the effect counts 0`, findings: [] };
        if (v.kind === "positive" && !failing.length && !changed) findings.push({ kind: "cont-no-effect", detail: `${label} changed no unit although its conditions hold`, path: [] });
        if (v.kind === "cond-false" && changed) findings.push({ kind: "cont-ran-anyway", detail: `${label} changed a unit although ${v.term} doesn't hold`, path: [] });
      }
    } catch (e) {
      findings.push({ kind: "crash", detail: `${label}: ${(e as Error).message}`, path: [] });
    }
    return { variant, findings };
  });
}
