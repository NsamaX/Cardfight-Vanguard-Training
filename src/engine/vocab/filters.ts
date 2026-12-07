// Card filters (filter=a & b & ...): which cards an ability may pick, count, or look for
import { quoted, splitTop } from "../code";
import { RuleError, hasHollow, isG } from "../rules";
import type { Card } from "../types";
import type { FilterEnv, FilterSpec } from "./types";

const hasKeyword = (card: Card, word: string) => card.abilities.some((a) => a.effect.includes(`keyword(${word})`));

export const FILTERS: Record<string, FilterSpec> = {
  "grade-": { forms: ["grade-#"], text: "Grade exactly n", test: (c, n) => c.grade === +n },
  "grade≤": { forms: ["grade≤#"], text: "Grade n or less", test: (c, n) => c.grade <= +n },
  "grade≥": { forms: ["grade≥#"], text: "Grade n or more", test: (c, n) => c.grade >= +n },
  "not-grade-": { forms: ["not-grade-#"], text: "Any grade but n", test: (c, n) => c.grade !== +n },
  "grade<that-card": { forms: ["grade<that-card"], text: "A lower grade than the card the triggering event was about", test: (c, _a, env) => env.thatGrade !== undefined && c.grade < env.thatGrade },
  race: { forms: ['race("$")'], text: "Of this race, e.g. race(\"Ghost\")", test: (c, arg) => c.race === quoted(arg) },
  "not-self": { forms: ["not-self"], text: "Not the ability's own card", test: (_c, _a, env) => !env.uid || env.uid !== env.sourceUid },
  name: { forms: ['name("$")'], text: "Has this word in its card name", test: (c, arg) => c.name.includes(quoted(arg)) },
  "name-is": { forms: ['name-is("$")', 'name-is("$" | "$")'], text: "Is named exactly this (or one of these, split by |)", test: (c, arg) => arg.split("|").some((a) => c.name === quoted(a.trim())) },
  "not-name": { forms: ['not-name("$")'], text: "Doesn't have this word in its card name", test: (c, arg) => !c.name.includes(quoted(arg)) },
  "same-name": { forms: ["same-name"], text: "The same card as the ability's source", test: (c, _a, env) => !env.sourceKey || c.key === env.sourceKey },
  "same-name-as-VC": { forms: ["same-name-as-VC"], text: "The same card name as our vanguard", test: (c, _a, env) => !!env.vcName && c.name === env.vcName },
  "same-name-as-chosen": { forms: ["same-name-as-chosen"], text: "The same card name as a unit an earlier step chose (choose-unit)", test: (c, _a, env) => !!env.chosenNames?.includes(c.name) },
  "name-on-own-RC": { forms: ["name-on-own-RC"], text: "The same card name as one of our rear-guards", test: (c, _a, env) => !!env.rcNames?.includes(c.name) },
  "same-name-as-VC-unit": { forms: ["same-name-as-VC-unit"], text: "The same card name as a unit on our VC (the vanguard or its Legion mate)", test: (c, _a, env) => c.name === env.vcName || (!!env.mateName && c.name === env.mateName) },
  "not-same-name": { forms: ["not-same-name"], text: "A different card name than the source", test: (c, _a, env) => !env.source || c.name !== env.source.name },
  "normal-unit": { forms: ["normal-unit"], text: "A normal unit (not a trigger or G card)", test: (c) => c.type === "normal" },
  "trigger-unit": { forms: ["trigger-unit"], text: "A trigger unit", test: (c) => c.type === "trigger" },
  heal: { forms: ["heal"], text: "A Heal trigger", test: (c) => c.trigger === "heal" },
  "heal-trigger": { forms: ["heal-trigger"], text: "A Heal trigger", test: (c) => c.trigger === "heal" },
  "not-G": { forms: ["not-G"], text: "Not a G card (a unit card of the main deck)", test: (c) => !isG(c) },
  "no-abilities": { forms: ["no-abilities"], text: "Has no CONT, ACT or AUTO ability", test: (c) => !c.abilities.some((a) => a.kind === "CONT" || a.kind === "ACT" || a.kind === "AUTO") },
  "has-limit-break": { forms: ["has-limit-break"], text: "Has a Limit Break (LB) ability", test: (c) => c.abilities.some((a) => (a.cond ?? []).some((x) => /(^|[^\w-])LB\(/.test(x))) },
  "has-LB": { forms: ["has-LB(#)"], text: "Has a Limit Break n ability (\"with LB4\")", test: (c, n) => c.abilities.some((a) => (a.cond ?? []).some((x) => x.split(/\s*&\s*/).includes(`LB(${n})`))) },
  "G-GUARDIAN": { forms: ["G-GUARDIAN"], text: "A G guardian", test: (c) => c.type === "g-guardian" },
  "has-hollow": { forms: ["has-hollow"], text: "Has the Hollow ability", test: (c) => hasHollow(c) },
  "has-revelation": { forms: ["has-revelation"], text: "Has the Revelation ability", test: (c) => c.abilities.some((a) => a.effect.includes("revelation(self)")) },
  "same-grade-as-milled": { forms: ["same-grade-as-milled"], text: "The same grade as a card this ability put into the drop zone from the deck", test: (c, _a, env) => !!env.milled?.some((m) => m.grade === c.grade) },
  "not-milled": { forms: ["not-milled"], text: "Not a card this ability put into the drop zone from the deck", test: (_c, _a, env) => !env.uid || !env.milled?.some((m) => m.uid === env.uid) },
  "that-card": { forms: ["that-card"], text: "The card the triggering event was about", test: (_c, _a, env) => !env.thatUids || !env.uid || env.thatUids.includes(env.uid) },
  clan: { forms: ['clan("$")', "Granblue"], text: "Of this clan (a bare capitalized word is a clan name too)", test: (c, arg) => c.clan === (quoted(arg) || arg) },
};

// Constraints on the whole chosen set rather than each card: checked when the player answers
export const SET_RULES: Record<string, { text: string; ok(cards: Card[]): boolean; error: "err.differentGrades" | "err.sameGrade" | "err.sameName" | "err.strideCost" | "err.gradeSum4" | "err.differentNames" }> = {
  "grade-sum≤4": { text: "The chosen cards' grades add up to 4 or less", ok: (cs) => cs.reduce((n, c) => n + c.grade, 0) <= 4, error: "err.gradeSum4" },
  "different-names": { text: "All chosen cards have different names", ok: (cs) => new Set(cs.map((c) => c.name)).size === cs.length, error: "err.differentNames" },
  "different-grades": { text: "All chosen cards have different grades", ok: (cs) => new Set(cs.map((c) => c.grade)).size === cs.length, error: "err.differentGrades" },
  "same-grade": { text: "All chosen cards share one grade", ok: (cs) => new Set(cs.map((c) => c.grade)).size <= 1, error: "err.sameGrade" },
  "one-name": { text: "All chosen cards share one card name", ok: (cs) => new Set(cs.map((c) => c.name)).size <= 1, error: "err.sameName" },
  "grade-sum≥3": { text: "The chosen cards' grades add up to 3 or more", ok: (cs) => cs.reduce((n, c) => n + c.grade, 0) >= 3, error: "err.strideCost" },
};

// Split one filter term into its registry name and argument, e.g. grade-3 → ["grade-", "3"], name("X") → ["name", '"X"']
export function filterTerm(t: string): [string, string] | undefined {
  if (t === "grade<that-card") return [t, ""];
  const m = t.match(/^(grade-|grade≤|grade≥|not-grade-)(\d+)$/);
  if (m) return [m[1], m[2]];
  const call = t.match(/^([\w-]+)\((.*)\)$/);
  if (call && FILTERS[call[1]]) return [call[1], call[2]];
  if (FILTERS[t] || SET_RULES[t]) return [t, ""];
  if (/^[A-Z][\w ]*$/.test(t)) return ["clan", t];   // a bare capitalized word is a clan name, e.g. Granblue
  return undefined;
}

export const filterTerms = (flt: string) => splitTop(flt, "&").filter(Boolean);

// Does the card pass every per-card term of the filter? Set rules pass here (checked on the chosen set)
export function cardMatches(card: Card, flt: string, env: FilterEnv): boolean {
  for (const t of filterTerms(flt)) {
    const term = filterTerm(t);
    if (!term) return false;   // unknown term: never matches (the validator reports it)
    if (SET_RULES[term[0]]) continue;
    if (!FILTERS[term[0]].test(card, term[1], env)) return false;
  }
  return true;
}

// Would these cards together satisfy the filter's set rules? (choosing one card at a time: only offer cards that keep the set valid)
export const setOk = (cards: Card[], flt: string) => filterTerms(flt).every((t) => !SET_RULES[t] || SET_RULES[t].ok(cards));

// Indexes of `size` cards that together satisfy the filter's set rules (the first such set in list order), or undefined
export function findSet(cards: Card[], flt: string, size: number): number[] | undefined {
  const pick: number[] = [];
  const go = (from: number): boolean => {
    if (pick.length === size) return true;
    for (let i = from; i <= cards.length - (size - pick.length); i++) {
      pick.push(i);
      if (setOk(pick.map((k) => cards[k]), flt) && go(i + 1)) return true;
      pick.pop();
    }
    return false;
  };
  return go(0) ? pick : undefined;
}

export function checkSet(cards: Card[], flt: string) {
  for (const t of filterTerms(flt)) {
    const rule = SET_RULES[t];
    if (rule && !rule.ok(cards)) throw new RuleError(rule.error);
  }
}

// Unknown terms in a filter (for the validator)
export const unknownFilterTerms = (flt: string) => filterTerms(flt).filter((t) => !filterTerm(t));
