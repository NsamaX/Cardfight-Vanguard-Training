// The ability vocabulary in one place: every code a card file may use, how it runs, and a validator that reports codes the engine doesn't know.
// To support a new card text: add the code to the matching registry (ops/*, timings, conditions, counters, selectors, filters),
// document it in its forms/text, and the editor and the validator pick it up.
import { abilityZoneOk } from "../abilities";
import { parseCode, splitTop } from "../code";
import type { Ability, Card, Zone } from "../types";
import { condsHold, unknownCondTerms } from "./conditions";
import { knownAmount, knownRange } from "./counters";
import { unknownFilterTerms } from "./filters";
import { CARD_OPS } from "./ops/cards";
import { DAMAGE_OPS } from "./ops/damage";
import { META_OPS, grantedAbility } from "./ops/meta";
import { RESOURCE_OPS } from "./ops/resources";
import { STAT_OPS } from "./ops/stats";
import { UNIT_OPS } from "./ops/units";
import { delay, DELAY_POINTS, argProblems, type KeyCheck } from "./schema";
import { unknownSelectors } from "./selectors";
import { TIMINGS, isCardFilter } from "./timings";
import type { Ctx, OpSpec } from "./types";

export const OPS: Record<string, OpSpec> = { ...RESOURCE_OPS, ...CARD_OPS, ...UNIT_OPS, ...STAT_OPS, ...META_OPS, ...DAMAGE_OPS };

// Codes that only restate a rule the engine already applies (Hollow: retired at the end of the turn)
const RULE_RESTATEMENTS = [/^retire\(self, at=turn-end, if=self-hollowed\)$/];

export const isRestatement = (code: string) => RULE_RESTATEMENTS.some((re) => re.test(code));
export const isPassive = (code: string) => isRestatement(code) || !!OPS[parseCode(code).name]?.passive;

// at=battle-end / at=turn-end: this step and the ones after it wait for that moment
export function delayOf(code: string): (typeof DELAY_POINTS)[number] | undefined {
  const at = parseCode(code).named.at;
  return DELAY_POINTS.find((p) => p === at);
}

export const withoutDelay = (code: string) => code.replace(/, at=(battle-end|turn-end)(?=[,)])/, "").replace(/\(at=(battle-end|turn-end)(, )?/, "(");

// Run one step: skip it when its if= doesn't hold, or when the engine doesn't know the code; true = done, false = waiting for an answer
export function runCode(ctx: Omit<Ctx, "c"> | Ctx, code: string): boolean {
  const c = parseCode(code);
  const step: Ctx = { ...ctx, c };
  if (c.named.if && !condsHold(step, [c.named.if], "resolve")) return true;
  const spec = OPS[c.name];
  if (!spec) return true;
  return spec.run(step);
}

// A cost the engine doesn't know can't be paid, so its ability is never used for free
export function canPayCode(ctx: Omit<Ctx, "c">, code: string): boolean {
  const c = parseCode(code);
  const spec = OPS[c.name];
  if (!spec) return false;
  return spec.canPay?.({ ...ctx, c }) ?? true;
}

export function canDoCode(ctx: Omit<Ctx, "c">, code: string): boolean {
  const c = parseCode(code);
  return OPS[c.name]?.canDo?.({ ...ctx, c }) ?? true;
}

// ---------- Validation ----------

const bad = (where: string, code: string, out: string[]) => (what: string) => out.push(`${where}: unknown ${what} in ${code}`);

// Named values an op's forms don't spell out, checked by kind; if= and at= work on any step
const OP_KEYS: Record<string, KeyCheck> = {
  if: (v) => unknownCondTerms(v).map((t) => `condition ${t}`),
  at: delay, until: delay,
  filter: (v) => unknownFilterTerms(v).map((t) => `filter ${t}`),
  target: (v) => unknownSelectors(v).map((t) => `target ${t}`),
  n: (v) => (knownRange(`n=${v}`) ? [] : [`amount n=${v}`]),
  per: (v) => (knownAmount(v) ? [] : [`amount ${v}`]),
};

function checkCode(code: string, where: string, out: string[]) {
  if (isRestatement(code)) return;
  const c = parseCode(code);
  const spec = OPS[c.name];
  if (!spec) { out.push(`${where}: unknown code ${c.name} in ${code}`); return; }
  // may-pay(PAY[cost & … → effect & …]): each cost and effect is a code of its own
  if (c.name === "may-pay") {
    const m = c.pos[0]?.match(/^PAY\[(.*) → (.*)\]$/);
    if (!m) bad(where, code, out)("PAY[cost → effect]");
    else for (const x of [...splitTop(m[1], "&"), ...splitTop(m[2], "&")]) checkCode(x, where, out);
    return;
  }
  // choose(…): each option is a code of its own
  const args = c.name === "choose" ? `choose(${Object.entries(c.named).map(([k, v]) => `${k}=${v}`).join(", ")})` : code;
  argProblems(args, spec.forms, OP_KEYS, ["if", "at"]).forEach(bad(where, code, out));
  if (c.name === "choose") for (const o of c.pos) checkCode(o, where, out);
  if (c.name === "grant") {
    const ab = grantedAbility(c.pos[0]);
    if (!ab) bad(where, code, out)("granted ability");
    else checkAbility(ab, `${where} (granted)`, out);
  }
}

// A CONT effect works when its op has a continuous form (cont) or no in-game effect
const contOk = (code: string) => { const spec = OPS[parseCode(code).name]; return !spec || !!spec.cont || !!spec.passive; };

// Timings about a card move, and the by= values a move can have (by= on boosted(…) is a filter instead)
const MOVE_TIMINGS = ["enter", "move", "to-soul", "retired", "discarded", "to-drop"];
const MOVE_BY = ["retire", "hollow", "draw", "drive-check", "damage-check", "heal", "own-effect-or-cost"];
const ZONES: Zone[] = ["hand", "deck", "drop", "soul", "RC-soul", "damage", "bind", "G", "VC", "RC", "GC", "removed"];

const TIMING_KEYS: Record<string, KeyCheck> = {
  filter: OP_KEYS.filter,
  from: (v) => (ZONES.includes(v as Zone) ? [] : [`zone from=${v}`]),
  to: (v) => (ZONES.includes(v as Zone) ? [] : [`zone to=${v}`]),
  by: (v) => (isCardFilter(v) ? OP_KEYS.filter(v) : MOVE_BY.includes(v) ? [] : [`by=${v}`]),
};

// Where the engine looks for each kind of ability (activate / usableActs, collectTriggers, cont.ts), as abilityZoneOk names them
const PLACES: Partial<Record<Ability["kind"], string[]>> = {
  ACT: ["vc", "front_left", "gZone", "drop", "soul"],
  AUTO: ["vc", "front_left", "guardian", "drop", "bind", "gZone"],
  CONT: ["vc", "front_left", "guardian", "gZone"],
};

function zoneOk(ab: Ability): boolean {
  const places = PLACES[ab.kind];
  if (!ab.zone || !places) return true;
  // A CONT grade change in hand is read by the rules when the card pays a stride cost (cont.ts gradeWhile), guard-needs-guardian when it guards
  const extra = ab.kind === "CONT" && ab.effect.every((e) => ["grade", "guard-needs-guardian"].includes(parseCode(e).name)) ? ["hand"] : [];
  return ab.zone.split("/").every((z) => [...places, ...extra].some((p) => abilityZoneOk(z, p)));
}

function checkAbility(ab: Ability, where: string, out: string[]) {
  if (!zoneOk(ab)) out.push(`${where}: unknown zone ${ab.zone} for ${ab.kind}`);
  if (ab.kind === "CONT") for (const e of ab.effect.filter((x) => !contOk(x))) out.push(`${where}: ${parseCode(e).name} can't be used in a CONT ability`);
  if (ab.timing) {
    const t = parseCode(ab.timing), spec = TIMINGS[t.name];
    if (!spec) out.push(`${where}: unknown timing ${ab.timing}`);
    else {
      // The rules use some timings in their own step (STRIDE, G GUARDIAN); an AUTO with one of those never triggers
      const forms = ab.kind === "AUTO" ? spec.forms : [...spec.forms, ...(spec.ruleForms ?? [])];
      const keys = MOVE_TIMINGS.includes(t.name) ? TIMING_KEYS : { filter: TIMING_KEYS.filter };
      argProblems(ab.timing, forms, keys).forEach(bad(where, ab.timing, out));
    }
  }
  for (const c of ab.cond ?? []) for (const t of unknownCondTerms(c)) out.push(`${where}: unknown condition ${t}`);
  for (const code of [...(ab.cost ?? []), ...ab.effect]) checkCode(code, where, out);
}

// Problems with a card's ability codes (empty = the engine runs every ability as written)
export const validateCard = (card: Card): string[] => card.abilities.flatMap((_, i) => validateAbility(card, i));

export function validateAbility(card: Card, idx: number): string[] {
  const out: string[] = [];
  const ab = card.abilities[idx];
  checkAbility(ab, `${card.name} #${idx + 1} ${ab.kind}`, out);
  return out;
}

