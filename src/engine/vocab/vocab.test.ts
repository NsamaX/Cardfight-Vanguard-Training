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
  "Bernard the Ghostie #1 AUTO: unknown argument filter=name(\"Diabolist of Solicitation, Negronora\") in discarded(self, from=hand, as=g-guardian-cost, filter=name(\"Diabolist of Solicitation, Negronora\"))",
  "Captain Nightkid #1 AUTO: unknown argument by=Granblue in ridden-upon(self, by=Granblue)",
  "Captain Nightkid #2 ACT: unknown value look=top-10 in search(deck→drop, n≤1, filter=Granblue, look=top-10)",
  "Clemmie the Ghostie #3 CONT: unknown zone GC for CONT",
  "Diabolist of Corpse, Negrosonger #2 AUTO: unknown value look=top-4 in search(deck→drop, n≤1, look=top-4)",
  "Forbidden Space Banshee #2 ACT: unknown value look=top-10 in search(deck→drop, n≤3, filter=has-hollow, look=top-10)",
  "Great Skipper, Supreme Solger #2 AUTO: unknown argument VC/RC in enter(VC/RC, self)",
  "Guiding Zombie #1 AUTO: unknown argument by=Granblue in ridden-upon(self, by=Granblue)",
  "Ice Prison Hades Emperor, Cocytus \"Яeverse\" #3 CONT: unknown argument Lord in keyword(Lord)",
  "Lord of the Seven Seas, Nightmist #1 AUTO: unknown argument by=Granblue in ridden-upon(self, by=Granblue)",
  "Lord of the Seven Seas, Nightmist #3 CONT: unknown argument Lord in keyword(Lord)",
  "Mist Phantasm Pirate King, Nightrose #2 AUTO: unknown value to=different-rows in call(drop→RC, n≤2, to=different-rows)",
  "Performing Zombie #1 AUTO: unknown value look=top-10 in search(deck→drop, n≤1, look=top-10)",
  "Pirate King of Secret Schemes, Bandit Rum #3 ACT: unknown code gift in gift(Protect, 2)",
  "Pirate King of Secret Schemes, Bandit Rum #3 ACT: unknown condition no-gift-this-fight",
  "Pirate King of the Abyss, Blueheart #2 ACT: unknown value to=different-occupied in call(drop→RC, n≤2, to=different-occupied)",
  "Reef Banshee #1 AUTO: unknown argument deck→GC in call(deck→GC, n=5, rest)",
  "Reef Banshee #1 AUTO: unknown argument rest in call(deck→GC, n=5, rest)",
  "Regalia of Abundance, Freyja #2 AUTO: unknown argument filter=name(\"Regalia\") in attack(own-VC, filter=name(\"Regalia\"))",
  "Rough Seas Banshee #1 ACT: unknown amount ≤1 in draw(≤1)",
  "Screaming Banshee #2 AUTO: unknown argument filter=has-hollow in hollow(other-own-RC, n≤1, filter=has-hollow)",
  "Screaming Banshee #2 AUTO: unknown argument n≤1 in hollow(other-own-RC, n≤1, filter=has-hollow)",
  "Screaming Banshee #2 AUTO: unknown argument other-own-RC in hollow(other-own-RC, n≤1, filter=has-hollow)",
  "Seven Seas Dignitary, Nightzeolla #2 AUTO: unknown argument filter=name(\"Seven Seas\") in CB(1, filter=name(\"Seven Seas\"))",
  "Seven Seas Shipmate, Nightalert #1 AUTO: unknown argument filter=name(\"Seven Seas\") in CB(1, filter=name(\"Seven Seas\"))",
  "Skeleton Assault Troops Captain #1 AUTO: unknown argument by=Granblue in ridden-upon(self, by=Granblue)",
  "Stormride Ghost Ship #1 CONT: unknown argument Restraint in keyword(Restraint)",
  "Witch Doctor of the Abyss, Negromarl #1 AUTO: unknown argument VC/RC in enter(VC/RC, self)",
  "Zeroth Dragon of Zenith Peak, Ultima #2 AUTO: unknown code search-call in search-call(deck, n=4, call=2, to=different, rest=deck-top)",
  "Zeroth Dragon of Zenith Peak, Ultima #2 AUTO: unknown code trigger-all-units in trigger-all-units(own, until=turn-end)",
];

describe("vocabulary", () => {
  it("every card's ability codes are known, except the listed gaps", () => {
    expect(cards.flatMap(validateCard).sort()).toEqual([...KNOWN_GAPS].sort());
  });

  it("reports unknown codes, filters, conditions, targets, and amounts", () => {
    const card = { ...cards[0], name: "Test", abilities: [
      { kind: "AUTO" as const, timing: "when-moon-rises(self)", cond: ["full-moon"], effect: ["fly(1)", "power(+1000, everyone)", "draw(1, if=lucky≥1)", "to-soul(drop, n≤mystery, filter=shiny)"] },
    ] };
    expect(validateCard(card)).toEqual([
      "Test #1 AUTO: unknown timing when-moon-rises(self)",
      "Test #1 AUTO: unknown condition full-moon",
      "Test #1 AUTO: unknown code fly in fly(1)",
      "Test #1 AUTO: unknown target everyone in power(+1000, everyone)",
      "Test #1 AUTO: unknown condition lucky≥1 in draw(1, if=lucky≥1)",
      "Test #1 AUTO: unknown amount mystery in to-soul(drop, n≤mystery, filter=shiny)",
      "Test #1 AUTO: unknown filter shiny in to-soul(drop, n≤mystery, filter=shiny)",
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
