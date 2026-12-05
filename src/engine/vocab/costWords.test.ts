import { describe, expect, it } from "vitest";
import { cards } from "../../data/cards";
import { translate } from "../../i18n";
import { costWords } from "./costWords";

describe("costWords", () => {
  const costs = [...new Set(cards.flatMap((c) => c.abilities.flatMap((a) => (a.cost?.length ? [JSON.stringify(a.cost)] : []))))].map((c) => JSON.parse(c) as string[]);

  it("every cost in the card files reads as words in both languages (no code left)", () => {
    for (const cost of costs) for (const locale of ["en", "ja"] as const) {
      const text = translate(locale, costWords(cost));
      expect(text, `${cost.join(", ")} → ${text}`).not.toMatch(/[=≥≤]|\w\(/);
    }
  });

  it("reads a Counter Blast with a filter and a retire", () => {
    expect(translate("en", costWords(["CB(1)", "retire-own(1, filter=grade≥1)"]))).toBe("Counter Blast 1, Retire 1 of your rear-guards (grade 1 or greater)");
    expect(translate("en", costWords(['SB(6, filter=name("Regalia"))']))).toBe('Soul Blast 6 ("Regalia" in its name)');
  });
});
