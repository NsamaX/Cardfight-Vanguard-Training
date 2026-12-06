import { describe, expect, it } from "vitest";
import { cards } from "../../data/cards";
import { createGame } from "../game";
import { presetDecks } from "../../data/decks";
import { cardByKey as db } from "../../data/cards";
import { checkTerm } from "./conditions";
import { amount, range } from "./counters";
import { cardMatches } from "./filters";
import { validateCard } from "./index";
import { vocabularyMarkdown, withGenerated } from "./doc";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Card texts the engine doesn't run yet. A new entry here means a card needs a new code in the vocabulary.
const KNOWN_GAPS: string[] = [
  "Pirate King of Secret Schemes, Bandit Rum #3 ACT: unknown code gift in gift(Protect, 2)",
  "Pirate King of Secret Schemes, Bandit Rum #3 ACT: unknown condition no-gift-this-fight",
  "Regalia of Abundance, Freyja #2 AUTO: unknown argument filter=name(\"Regalia\") in attack(own-VC, filter=name(\"Regalia\"))",
  "Zeroth Dragon of Zenith Peak, Ultima #2 AUTO: unknown code search-call in search-call(deck, n=4, call=2, to=different, rest=deck-top)",
  "Zeroth Dragon of Zenith Peak, Ultima #2 AUTO: unknown code trigger-all-units in trigger-all-units(own, until=turn-end)",
];

describe("vocabulary", () => {
  it("every card's ability codes are known, except the listed gaps", () => {
    expect(cards.flatMap(validateCard).sort()).toEqual([...KNOWN_GAPS].sort());
  });

  it("reports unknown codes, filters, conditions, targets, and amounts", () => {
    const card = { ...cards[0], name: "Test", abilities: [
      { kind: "AUTO" as const, timing: "when-moon-rises(self)", cond: ["full-moon"], effect: ["fly(1)", "power(+1000, everyone)", "draw(1, if=lucky≥1)", "to-soul(drop, n≤mystery, filter=shiny)", "draw(1, if=milled(shiny)≥2)", "to-soul(drop, n≤milled(shiny))"] },
    ] };
    expect(validateCard(card)).toEqual([
      "Test #1 AUTO: unknown timing when-moon-rises(self)",
      "Test #1 AUTO: unknown condition full-moon",
      "Test #1 AUTO: unknown code fly in fly(1)",
      "Test #1 AUTO: unknown target everyone in power(+1000, everyone)",
      "Test #1 AUTO: unknown condition lucky≥1 in draw(1, if=lucky≥1)",
      "Test #1 AUTO: unknown amount mystery in to-soul(drop, n≤mystery, filter=shiny)",
      "Test #1 AUTO: unknown filter shiny in to-soul(drop, n≤mystery, filter=shiny)",
      "Test #1 AUTO: unknown condition milled(shiny)≥2 in draw(1, if=milled(shiny)≥2)",
      "Test #1 AUTO: unknown amount milled(shiny) in to-soul(drop, n≤milled(shiny))",
    ]);
  });

  // The silent gaps the Granblue session found by play, one per class (each now an argument the forms don't list)
  it("reports arguments, zones, and timings the engine doesn't read", () => {
    const card = { ...cards[0], name: "Test", abilities: [
      { kind: "AUTO" as const, timing: "attack-hit(opp)", effect: ["soul-in(self, filter=Granblue)", "to-deck-top(drop)", "power(+moon-power, self)", "call(drop→RC, n≤1, filter=rear-guard)"] },
      { kind: "AUTO" as const, timing: "phase-start(end, own)", effect: ["draw(1)"] },
      { kind: "AUTO" as const, timing: "step(stride, own)", effect: ["draw(1)"] },
      { kind: "AUTO" as const, zone: "deck", timing: "to-drop(self, by=magic)", effect: ["draw(1)"] },
      { kind: "ACT" as const, zone: "hand", effect: ["draw(1)"] },
    ] };
    expect(validateCard(card)).toEqual([
      "Test #1 AUTO: unknown argument opp in attack-hit(opp)",
      "Test #1 AUTO: unknown argument filter=Granblue in soul-in(self, filter=Granblue)",
      "Test #1 AUTO: unknown argument drop in to-deck-top(drop)",
      "Test #1 AUTO: unknown amount moon-power in power(+moon-power, self)",
      "Test #1 AUTO: unknown filter rear-guard in call(drop→RC, n≤1, filter=rear-guard)",
      "Test #2 AUTO: unknown argument end in phase-start(end, own)",
      "Test #3 AUTO: unknown argument stride in step(stride, own)",
      "Test #3 AUTO: unknown argument own in step(stride, own)",
      "Test #4 AUTO: unknown zone deck for AUTO",
      "Test #4 AUTO: unknown by=magic in to-drop(self, by=magic)",
      "Test #5 ACT: unknown zone hand for ACT",
    ]);
  });

  it("counters, amounts, and conditions read the board", () => {
    const s = createGame(db, { seed: 1, firstPlayer: "me", decks: { me: presetDecks[0], bot: presetDecks[0] } });
    const sc = { db, s, owner: "me" as const };
    s.players.me.drop = s.players.me.deck.splice(0, 5);
    expect(amount(sc, "drop")).toBe(5);
    expect(amount(sc, "2 drop")).toBe(2);
    expect(amount(sc, "drop+1")).toBe(6);
    expect(range(sc, "n≤drop", "n≤1")).toEqual({ min: 0, max: 5 });
    expect(range(sc, "n=2..3", "n≤1")).toEqual({ min: 2, max: 3 });
    expect(checkTerm(sc, "drop-count≤5", "resolve")).toBe(true);
    expect(checkTerm(sc, "drop≥6", "resolve")).toBe(false);
    expect(checkTerm(sc, "no-such-thing", "resolve")).toBe(false);   // unknown conditions never hold
  });

  it("filters combine with &, and a capitalized word is a clan", () => {
    const angelica = db["G-BT14/020TH"];
    const env = { db };
    expect(cardMatches(angelica, 'grade-3 & name("Regalia")', env)).toBe(true);
    expect(cardMatches(angelica, "normal-unit & Genesis", env)).toBe(true);
    expect(cardMatches(angelica, "Granblue", env)).toBe(false);
    expect(cardMatches(angelica, "unknown-thing", env)).toBe(false);
  });
});

describe("documents/vocabulary.md", () => {
  it("its code reference matches the registry (run npm run vocab-doc after changing a code)", () => {
    const file = join(process.cwd(), "documents/vocabulary.md");
    const doc = readFileSync(file, "utf8").replace(/\r\n/g, "\n");   // git may check it out with CRLF
    expect(withGenerated(doc, vocabularyMarkdown(cards))).toBe(doc);
  });
});
