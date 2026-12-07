// Checks every AUTO, ACT and CONT ability of a card from its card file alone (CONT: cont.ts): builds a board where it should trigger, sets it off with
// real actions, plays every answer to its questions, and checks the game stays playable; then one condition or cost at a time
// is made to fail, and the ability must not run. An ability with codes the engine doesn't know isn't played: it is reported as
// unsupported (the engine would skip those codes and the rest would look clean)
import { cardByKey } from "../data/cards";
import { parseCode } from "../engine/code";
import type { CardDB } from "../engine/rules";
import type { Card } from "../engine/types";
import { blocked } from "../engine/abilities";
import { locate } from "../engine/state";
import type { GameState } from "../engine/types";
import { isPassive, validateAbility } from "../engine/vocab";
import { condTerms, condsHold } from "../engine/vocab/conditions";
import { checkCont } from "./cont";
import { explore, type Finding } from "./explore";
import { OPP_TURN_TIMINGS, build, labelOf, type Variant } from "./scenario";

export interface CaseResult { variant: string; skip?: string; findings: Finding[]; notes: string[]; nodes: number; capped: boolean }
export interface AbilityResult { card: string; key: string; label: string; kind: string; skipped?: string; unsupported?: string[]; cases: CaseResult[] }

const CHECKED = new Set(["AUTO", "ACT", "CONT"]);
const STATIC_TERM = /^(GB|LB|1\/turn|hand[<>]opp-hand|middle-column-other-unit|not-self-hollowed|vc-name|vc-is|heart-name|vc-clan|name-in-drop|vc-legion|self-legion|legioned-this-turn|opp-no-ride-last-turn|self-boosted)|^(GB|vc-grade|opp-vc-grade|G-faceup|drop|drop-count|soul|hand|damage|count-in-drop|count-in-soul|rc-count|count-rc|opp-rc-count|hollowed)[(≥≤=]/;
const SHORTABLE = new Set(["CB", "SB", "discard", "reveal", "flip-G-up", "retire-own", "rc-to-soul", "rc-to-deck-bottom", "lock-own", "rest-own", "drop-to-deck-bottom"]);

export function checkCard(card: Card, base: CardDB = cardByKey): AbilityResult[] {
  return card.abilities.map((ab, idx) => {
    const res: AbilityResult = { card: card.name, key: card.key, label: labelOf(card, idx), kind: ab.kind, cases: [] };
    if (!CHECKED.has(ab.kind)) { res.skipped = `${ab.kind} isn't checked yet`; return res; }
    const unsupported = validateAbility(card, idx);
    if (unsupported.length) { res.unsupported = unsupported; return res; }
    if (!ab.cost?.length && !ab.cond?.length && ab.effect.every(isPassive)) { res.skipped = "a keyword, nothing to run"; return res; }
    if (ab.kind === "CONT") {
      res.cases = checkCont(card, idx, base, (term) => STATIC_TERM.test(term)).map((c) => ({ ...c, notes: [], nodes: 0, capped: false }));
      return res;
    }
    const variants: Variant[] = [{ kind: "positive" }];
    const t = parseCode(ab.timing ?? "");
    const ownTurnOnly = (ab.cond ?? []).some((x) => /own-turn|battle-phase/.test(x)) || (t.name === "enter" && t.pos[0] !== "RC");
    if (ab.kind === "AUTO" && OPP_TURN_TIMINGS.has(t.name) && !ownTurnOnly && t.pos[0] !== "opp") variants.push({ kind: "opp-turn" });
    for (const term of (ab.cond ?? []).flatMap(condTerms)) if (STATIC_TERM.test(term)) variants.push({ kind: "cond-false", term });
    for (const code of ab.cost ?? []) if (SHORTABLE.has(parseCode(code).name)) variants.push({ kind: "cost-short", code });
    for (const v of variants) {
      const db: CardDB = { ...base };
      const name = v.kind === "positive" ? "triggers" : v.kind === "opp-turn" ? "triggers on the opponent's turn" : v.kind === "cond-false" ? `not when ${v.term} fails` : `not when ${v.code} can't be paid`;
      const built = build(db, card, idx, v);
      if ("skip" in built) { res.cases.push({ variant: name, skip: built.skip, findings: [], notes: [], nodes: 0, capped: false }); continue; }
      const x = explore(db, built.plan);
      const findings = [...x.findings];
      const expectsRun = v.kind === "positive" || v.kind === "opp-turn";
      if (expectsRun && x.refused) findings.push({ kind: "setup", detail: `the action that should set it off was refused: ${x.refused}`, path: [] });
      else if (expectsRun && !x.triggered) findings.push({ kind: "not-triggered", detail: `${res.label} never triggered${built.plan.notes.length ? ` (${built.plan.notes.join("; ")})` : ""}`, path: [] });
      if (!expectsRun && x.started && x.startFrom && shouldNotStart(db, x.startFrom, built.plan.uid, built.plan.key, card, idx)) findings.push({ kind: "ran-anyway", detail: `${res.label} resolved although ${v.kind === "cond-false" ? `${v.term} doesn't hold` : `${v.code} can't be paid`}`, path: x.startPath ?? [] });
      res.cases.push({ variant: name, findings, notes: built.plan.notes, nodes: x.nodes, capped: x.capped });
    }
    return res;
  });
}

// The failed condition or cost may have been fixed by the game before the ability began (riding puts a card into the soul,
// a drive check adds a hand card): it is a problem only if, right before it began, the engine itself says it can't be used
function shouldNotStart(db: CardDB, s: GameState, uid: string, key: string, card: Card, idx: number): boolean {
  const ab = card.abilities[idx];
  const queued = s.queue.find((e) => e.uid === uid && e.key === key);
  if (queued) return !!blocked(db, s, queued);
  if (ab.kind === "ACT") return true;
  return !condsHold({ db, s, owner: "me", source: locate(s, uid)?.inst, key }, ab.cond, "trigger");
}
