import { describe, expect, it } from "vitest";
import { cardByKey } from "./cards";
import { presetDecks, validateDeck } from "./decks";

const granblue = presetDecks.find((d) => d.name === "Granblue Nightrose")!;
const keyOf = (name: string) => Object.keys(cardByKey).find((k) => cardByKey[k].name === name)!;

// The deck with exactly n copies of a card, other non-trigger cards taken out so the deck stays 50 cards
function withCopies(name: string, n: number) {
  const main = { ...granblue.main };
  const key = keyOf(name);
  let left = n - (main[key] ?? 0);
  for (const k of Object.keys(main)) {
    if (left <= 0) break;
    if (k === key || k === granblue.starter || cardByKey[k].type === "trigger") continue;
    const take = Math.min(main[k], left);
    main[k] -= take;
    if (!main[k]) delete main[k];
    left -= take;
  }
  main[key] = n;
  return validateDeck({ ...granblue, main });
}

const copiesError = (errors: ReturnType<typeof validateDeck>, name: string) =>
  errors.some((e) => e.key === "deck.err.copies" && e.params?.card === name);

describe("copies of one card in a deck", () => {
  it("allows four of a card and refuses five", () => {
    expect(copiesError(withCopies("Ruin Shade", 4), "Ruin Shade")).toBe(false);
    expect(copiesError(withCopies("Ruin Shade", 5), "Ruin Shade")).toBe(true);
  });

  it("allows sixteen Mike the Shipwright and refuses seventeen", () => {
    expect(withCopies("Mike the Shipwright", 16)).toEqual([]);
    expect(copiesError(withCopies("Mike the Shipwright", 17), "Mike the Shipwright")).toBe(true);
  });
});

describe("ban list", () => {
  it("refuses a banned card in the G zone", () => {
    const g_zone = { ...granblue.g_zone, "D-PV01/020EN": 1 };
    expect(validateDeck({ ...granblue, g_zone }).some((e) => e.key === "deck.err.banned")).toBe(true);
    expect(validateDeck(granblue).some((e) => e.key === "deck.err.banned")).toBe(false);
  });
});
