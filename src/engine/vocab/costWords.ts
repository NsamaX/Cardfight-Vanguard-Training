// An ability's cost codes as words for the question "Use it? Cost: ...": each code its own phrase, its filter= in brackets.
// A code or filter word without a phrase here is shown as written
import { msg, type Msg, type MsgKey } from "../../i18n/msg";
import { parseCode, quoted, splitTop } from "../code";

const COSTS: Record<string, MsgKey> = {
  CB: "cost.CB", SB: "cost.SB", discard: "cost.discard", mill: "cost.mill", "flip-G-up": "cost.flipGUp",
  "retire-own": "cost.retireOwn", "rest-own": "cost.restOwn", "lock-own": "cost.lockOwn", "bind-own": "cost.bindOwn", "rc-to-soul": "cost.rcToSoul",
  "rc-to-deck-bottom": "cost.rcToDeckBottom", "drop-to-deck-bottom": "cost.dropToDeckBottom", reveal: "cost.reveal",
};
const SELF: Record<string, MsgKey> = {
  "soul-in": "cost.soulIn", "retire-self": "cost.retireSelf", "rest-self": "cost.restSelf", bind: "cost.bindSelf",
  "to-deck-bottom": "cost.toDeckBottom", "to-deck-top": "cost.toDeckTop",
};
const WORDS: Record<string, MsgKey> = {
  heal: "filt.heal", "heal-trigger": "filt.heal", "normal-unit": "filt.normalUnit", "G-GUARDIAN": "filt.gGuardian",
  "same-name": "filt.sameName", "same-name-as-VC": "filt.sameNameAsVc", "not-same-name": "filt.notSameName", "not-self": "filt.notSelf",
};

function filterWords(f: string): Msg {
  const parts = splitTop(f, "&").map((t): Msg | string => {
    let m: RegExpMatchArray | null;
    if ((m = t.match(/^grade(≥|≤|-)(\d+)$/))) return msg(m[1] === "≥" ? "filt.gradeUp" : m[1] === "≤" ? "filt.gradeDown" : "filt.grade", { n: Number(m[2]) });
    if ((m = t.match(/^grade-sum≥(\d+)$/))) return msg("filt.gradeSum", { n: Number(m[1]) });
    if (t.startsWith("name(")) return msg("filt.name", { name: quoted(t) });
    if (t.startsWith("race(")) return quoted(t);
    return WORDS[t] ? msg(WORDS[t]) : t;
  });
  return parts.slice(1).reduce<Msg>((all, p) => msg("cost.and", { a: all, b: p }), msg("cost.one", { a: parts[0] }));
}

function one(code: string): Msg | string {
  const c = parseCode(code);
  const self = c.pos[0] === "self" || c.pos[0]?.startsWith("self ");
  if (c.name === "bind" && c.pos[0]?.includes("+")) {
    const [, n, what] = c.pos[0].match(/\+\s*(\d+)\s+(\S+)/) ?? [];
    return msg("cost.bindSelfAnd", { n: Number(n ?? 1), which: filterWords(what ?? "") });
  }
  if (self && SELF[c.name]) return msg(SELF[c.name]);
  if (c.name === "soul-from") return msg("cost.soulFrom", { n: parseInt(c.named.n ?? "1", 10) || 1 });
  const key = COSTS[c.name];
  if (!key) return code;
  const which = c.named.filter ?? (c.pos[1] && c.pos[1] !== "self" ? c.pos[1] : undefined);
  const base = c.name === "discard" && c.pos[0] === "n" ? msg("cost.discardCards") : msg(key, { n: parseInt(c.pos[0] ?? "1", 10) || 1 });
  return which ? msg("cost.with", { cost: base, which: filterWords(which) }) : base;
}

export function costWords(cost: string[]): Msg {
  const parts = cost.map(one);
  return parts.slice(1).reduce<Msg>((all, p) => msg("cost.and", { a: all, b: p }), msg("cost.one", { a: parts[0] ?? "" }));
}
