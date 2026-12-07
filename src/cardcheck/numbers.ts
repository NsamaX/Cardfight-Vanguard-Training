// The numbers in a card's text against the numbers in its ability codes: Power / Shield / Critical / drive changes, CB / SB /
// CC / SC amounts, GB / LB, and cards drawn. Each kind is compared as a list per card (not per ability), so a value written
// in one and missing or different in the other shows up. Run by npm run check-cards.
import type { Card } from "../engine/types";

const WORDS: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };

// [kind, pattern in the text, pattern in the codes]; the first group that matched is the number (with its sign for stat
// changes). A quoted "LB4" / "GB1" names another card's ability, not this card's condition
const KINDS: [string, RegExp, RegExp][] = [
  ["Power", /Power ?([+-]\d+)/g, /\bpower\(([+-]\d+)/g],
  ["Shield", /Shield ?([+-]\d+)/g, /\bshield\(([+-]\d+)/g],
  ["Critical", /Critical ?([+-]\d+)/g, /\bcritical\(([+-]\d+)/g],
  ["drive", /\bdrive ?([+-]\d+)/gi, /\bdrive\(([+-]\d+)/g],
  ["CB", /\b(?:CB ?|Counter Blast )(\d+)/g, /\bCB\((\d+)/g],
  ["SB", /\b(?:SB ?|Soul Blast )(\d+)/g, /\b(?:SB|stride-cost-sb)\((\d+)/g],
  ["CC", /\b(?:CC ?|Counter Charge )(\d+)|choose (a|one|two) cards? (?:in|from) your damage zone, and turn (?:it|them) face up/g, /\bCC\((\d+)/g],
  ["SC", /\b(?:SC ?|Soul Charge )(\d+)|put up to (one|two|three) cards? from the top of your deck into your soul/g, /\bSC\(≤?(\d+)/g],
  ["GB", /(?<!")\b(?:GB ?|Generation Break )(\d+)/g, /\bGB\((\d+)/g],
  ["LB", /(?<!")\b(?:LB ?|Limit Break )(\d+)/g, /\bLB\((\d+)/g],
  // "draw a card for each unit retired" is a count (draw(retired)), not one card
  ["draw", /\bdraw (?:up to )?(a|one|two|three|\d+) cards?(?! for each)/gi, /\bdraw\(≤?(\d+)/g],
];

const values = (s: string, re: RegExp) => [...s.matchAll(re)].map((m) => {
  const v = m.slice(1).find((g) => g !== undefined)!.toLowerCase();
  return String(WORDS[v] ?? (/^[+-]/.test(v) ? v : Number(v)));
});

const codesOf = (card: Card) => card.abilities.flatMap((a) => [a.timing ?? "", ...(a.cond ?? []), ...(a.cost ?? []), ...a.effect]).join("\n");

// "<card> Power: text +5000 +5000, codes +5000" for each kind whose lists differ
export function numberMismatches(card: Card): string[] {
  const codes = codesOf(card), out: string[] = [];
  for (const [kind, inText, inCode] of KINDS) {
    const t = values(card.text, inText).sort(), c = values(codes, inCode).sort();
    if (t.join() !== c.join()) out.push(`${card.name} ${kind}: text ${t.join(" ") || "-"}, codes ${c.join(" ") || "-"}`);
  }
  return out;
}
