// Forms as a schema: each op's / timing's forms list the arguments its code reads, so the validator checks a card's code
// against them. A positional argument must fit some form's argument at the same position; a named argument's key must
// appear in some form, and its value must fit one of that key's form values (or pass the key's own check, see KeyCheck).
// In a form, # is an amount, "$" a quoted text, {filter} a card filter, {target} a selector, {until} until=battle-end / turn-end,
// and AUTO-…[…] / ACT-…[…] / CONT[…] a granted ability (checked on its own by the validator).
import { parseCode } from "../code";
import { knownAmount } from "./counters";
import { unknownFilterTerms } from "./filters";
import { SELECTORS, unknownSelectors } from "./selectors";

// Problems with one value, e.g. ["filter shiny"]; empty = fine
export type KeyCheck = (v: string) => string[];

interface Pattern { re: RegExp; slots: KeyCheck[] }
interface Schema { pos: Pattern[][]; named: Record<string, Pattern[]> }

export const DELAY_POINTS = ["battle-end", "turn-end"] as const;
export const delay: KeyCheck = (v) => (DELAY_POINTS.some((p) => p === v) ? [] : [`value ${v}`]);

const SLOTS: Record<string, { re: string; check: KeyCheck }> = {
  "#": { re: "([\\s\\S]+?)", check: (v) => (knownAmount(v) ? [] : [`amount ${v}`]) },
  '"$"': { re: '("[^"]*")', check: () => [] },
  "{filter}": { re: "([\\s\\S]+?)", check: (v) => unknownFilterTerms(v).map((t) => `filter ${t}`) },
  "{target}": { re: "([\\s\\S]+?)", check: (v) => unknownSelectors(v).map((t) => `target ${t}`) },
  "{until}": { re: "([\\s\\S]+?)", check: delay },
};
const SLOT_RE = /#|"\$"|\{filter\}|\{target\}|\{until\}/g;
const ABILITY = /^(AUTO|ACT|CONT)(-[\w/ ]+)?\[/;

function pattern(template: string): Pattern {
  if (ABILITY.test(template)) return { re: /^(AUTO|ACT|CONT)(-[\w/ ]+)?\[[\s\S]*\]$/, slots: [] };
  const slots: KeyCheck[] = [];
  let re = "", last = 0;
  for (const m of template.matchAll(SLOT_RE)) {
    re += escape(template.slice(last, m.index)) + SLOTS[m[0]].re;
    slots.push(SLOTS[m[0]].check);
    last = m.index! + m[0].length;
  }
  return { re: new RegExp(`^${re}${escape(template.slice(last))}$`), slots };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const cache = new Map<string[], Schema>();
function schemaOf(forms: string[]): Schema {
  let sc = cache.get(forms);
  if (sc) return sc;
  sc = { pos: [], named: {} };
  // A selector form may bring its own arguments (other-own, n≤#): a {target} form takes those too
  const withSelectorArgs = Object.values(SELECTORS).flatMap((x) => x.forms).filter((f) => f.includes(","));
  const all = [...forms, ...forms.filter((f) => f.includes("{target}")).flatMap((f) => withSelectorArgs.map((x) => f.replace("{target}", x)))];
  for (const f of all) {
    const c = parseCode(f);
    // {until} stands for the named argument until=…
    c.pos.filter((p) => p !== "{until}").forEach((p, i) => (sc!.pos[i] ??= []).push(pattern(p)));
    if (c.pos.includes("{until}")) (sc.named.until ??= []).push(pattern("{until}"));
    for (const [k, v] of Object.entries(c.named)) (sc.named[k] ??= []).push(pattern(v));
  }
  cache.set(forms, sc);
  return sc;
}

// Problems from the first pattern the value fits; [] when one fits without problems; undefined when none fits
function fit(patterns: Pattern[], v: string): string[] | undefined {
  let first: string[] | undefined;
  for (const p of patterns) {
    const m = p.re.exec(v);
    if (!m) continue;
    const problems = p.slots.flatMap((check, i) => check(m[i + 1]));
    if (!problems.length) return [];
    first ??= problems;
  }
  return first;
}

// Problems with a code's arguments against the forms of its op or timing.
// typed: checks for named values beyond the forms' own (a filter=, a zone); anywhere: keys any code may have (if=, at=)
export function argProblems(code: string, forms: string[], typed: Record<string, KeyCheck>, anywhere: string[] = []): string[] {
  const c = parseCode(code), sc = schemaOf(forms);
  const out: string[] = [];
  c.pos.forEach((p, i) => out.push(...(fit(sc.pos[i] ?? [], p) ?? [`argument ${p}`])));
  for (const [k, v] of Object.entries(c.named)) {
    const patterns = sc.named[k];
    if (!patterns && !anywhere.includes(k)) { out.push(`argument ${k}=${v}`); continue; }
    const r = fit(patterns ?? [], v);
    if (r && !r.length) continue;
    out.push(...(typed[k] ? typed[k](v) : r ?? [`value ${k}=${v}`]));
  }
  return out;
}
