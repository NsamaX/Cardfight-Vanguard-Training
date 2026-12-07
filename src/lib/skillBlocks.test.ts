import { describe, expect, it } from "vitest";
import { cards } from "../data/cards";
import { BANLIST } from "../data/decks";
import { parseBlocks } from "./skillBlocks";

describe("skill blocks", () => {
  // Banned cards keep their text but have no abilities to pair with
  it.each(cards.filter((c) => !BANLIST.has(c.key)).map((c) => [c.name, c] as const))("%s: text splits into complete boxes and pairs with every ability", (_, c) => {
    const blocks = parseBlocks(c.text, c.abilities);
    expect(blocks.length).toBe(c.abilities.length);
    expect(new Set(blocks.map((b) => b.ability)).size).toBe(c.abilities.length);
    expect(blocks.every((b) => b.ability)).toBe(true);
  });
});
