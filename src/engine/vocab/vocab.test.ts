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
  "Air Elemental Fwarlun #1 CONT: unknown amount 1000 per G-count(Cray Elemental) in power(+1000 per G-count(Cray Elemental), self)",
  "Air Elemental, Bluroon #1 AUTO: unknown granted ability in grant(CONT[keyword(Resist)], self, until=turn-end)",
  "Air Elemental, Bluroon #1 AUTO: unknown timing shuffle(opp, by=own-effect)",
  "Air Elemental, Bufoo #1 CONT: unknown code damage-check-bind-self in damage-check-bind-self(self)",
  "Air Elemental, Bufoo #1 CONT: unknown condition damaged-this-turn≥3",
  "Air Elemental, Bufoo #1 CONT: unknown condition opp-turn",
  "Air Elemental, Twitterun #2 CONT: unknown code regard-as-G-unit in regard-as-G-unit(self)",
  "Air Elemental, Twitterun #2 CONT: unknown zone G zone for CONT",
  "Air Elemental, Twitterun #3 AUTO: unknown argument opp in enter(VC, opp, filter=grade≥3)",
  "Air Elemental, Twitterun #3 AUTO: unknown code G-to-drop in G-to-drop(self)",
  "Air Elemental, Twitterun #3 AUTO: unknown zone G zone for AUTO",
  "Cloud Elemental, Mowark #1 ACT: unknown argument deck→VC in ride(deck→VC, n≤1, filter=name(\"Thunder Elemental, Barigiran\"), stand)",
  "Cloud Elemental, Mowark #1 ACT: unknown code flip-G-up-effect in flip-G-up-effect(≤1, filter=name(\"Storm Element, Cycloned\"), if=rode)",
  "Cloud Elemental, Mowark #1 ACT: unknown condition count-units(no-abilities)≥4",
  "Dark Element, Dizmel #2 CONT: unknown argument Resist in keyword(Resist)",
  "Dark Element, Dizmel #3 AUTO: unknown argument own-rear-guard in no-hit(own-rear-guard, until=turn-end)",
  "Dark Element, Dizmel #3 AUTO: unknown code cant-be-chosen in cant-be-chosen(that-unit, by=opp, until=turn-end)",
  "Dark Elemental, Doxic #1 ACT: unknown code lb-change in lb-change(own-VC, from=5, to=4, while=self-on-field)",
  "Dragon Deity of Destruction, Gyze #1 AUTO: unknown argument bind→RC in call(bind→RC, n=5, filter=race(\"Zeroth Dragon\"), to=different)",
  "Dragon Deity of Destruction, Gyze #2 CONT: unknown code immune-except in immune-except(self & guardians)",
  "Dragon Deity of Destruction, Gyze #2 CONT: unknown code no-attack-rear-guards in no-attack-rear-guards(own)",
  "Dragon Deity of Destruction, Gyze #2 CONT: unknown code no-return-to-G in no-return-to-G(own)",
  "Dragon Deity of Destruction, Gyze #2 CONT: unknown code only-zeroth-dragons in only-zeroth-dragons(own)",
  "Dragon Deity of Destruction, Gyze #3 AUTO: unknown argument turn in phase-start(turn, own)",
  "Dragon Deity of Destruction, Gyze #3 AUTO: unknown code damage-opp-VC in damage-opp-VC(count-rc(race(\"Zeroth Dragon\")))",
  "Earth Elemental, Connell #1 CONT: unknown code decoy in decoy(self)",
  "Earth Elemental, Dogetts #1 CONT: unknown code legion-cost in legion-cost(drop-to-deck-top(4, filter=grade≥2))",
  "Earth Elemental, Pokkur #1 AUTO: unknown code unlock in unlock(own, n=1)",
  "Heat Elemental, Bobo #1 AUTO: unknown code damage-own-VC in damage-own-VC(1)",
  "Heat Elemental, Bwah #1 AUTO: unknown filter has-limit-break in search(deck→hand, n≤1, filter=has-limit-break)",
  "Heat Elemental, Howam #1 CONT: unknown code must-attack-VC in must-attack-VC(all-VC)",
  "Heat Elemental, Juge #1 AUTO: unknown condition opp-vc-attacking",
  "Light Elemental, Honoly #2 ACT: unknown code grant-player in grant-player(opp-attack-tax(CB(1), RC, from=battle-5), until=opp-next-turn-end)",
  "Light Elemental, Honoly #2 ACT: unknown code remove-self in remove-self",
  "Light Elemental, Peaker #1 CONT: unknown code cant-be-chosen in cant-be-chosen(self, by=opp)",
  "Light Elemental, Peaker #2 AUTO: unknown condition vc-power≤11000",
  "Light Elemental, Sunny #2 AUTO: unknown argument who=all in draw(1, who=all)",
  "Light Elemental, Sunny #2 AUTO: unknown timing removed-for-g-assist(self)",
  "Mixed Element, Colburn #2 AUTO: unknown amount 5000 per 2 opp-hand in shield(+5000 per 2 opp-hand, self, until=battle-end)",
  "Mixed Element, Colburn #2 AUTO: unknown condition opp-vc-attacking",
  "Neon Gyze #1 ULTIMATE STRIDE: unknown code flip-stride in flip-stride(self, name(\"Dragon Deity of Destruction, Gyze\"))",
  "Neon Gyze #1 ULTIMATE STRIDE: unknown code remove-other-cards in remove-other-cards(own, from=circles+soul+G)",
  "Neon Gyze #2 AUTO: unknown code to-G in to-G(self)",
  "Neon Gyze #3 CONT: unknown code trigger-power-becomes in trigger-power-becomes(bind-G(n≤1, filter=race(\"Zeroth Dragon\")))",
  "Neon Gyze #3 CONT: unknown zone G zone for CONT",
  "Neon Gyze #4 CONT: unknown code bind-stay in bind-stay(filter=race(\"Zeroth Dragon\"))",
  "Neon Gyze #4 CONT: unknown zone G zone for CONT",
  "Rain Element, Madew #2 AUTO: unknown argument n=1 in to-hand(drop, n=1, filter=grade-3)",
  "Rain Element, Madew #2 AUTO: unknown condition heart-power≤10000",
  "Rain Elemental, Pichan #1 AUTO: unknown code lose-all-abilities in lose-all-abilities(opp-RC, filter=same-column, until=turn-end)",
  "Rain Elemental, Zarzan #1 AUTO: unknown argument hand→RC in call(hand→RC, n≤2, filter=no-abilities & not-G)",
  "Rain Elemental, Zarzan #1 AUTO: unknown code flip-G-up-effect in flip-G-up-effect(≤1, filter=name(\"Storm Element, Cycloned\"), if=called=2)",
  "Rain Elemental, Zarzan #1 AUTO: unknown filter no-abilities in call(hand→RC, n≤2, filter=no-abilities & not-G)",
  "Rain Elemental, Zarzan #1 AUTO: unknown filter not-G in call(hand→RC, n≤2, filter=no-abilities & not-G)",
  "Shadow Elemental, Bikkun #1 AUTO: unknown condition opp-vc-attacks≥2",
  "Snow Element, Valancher #2 ACT: unknown condition heart-power≤10000 in draw(1, if=heart-power≤10000)",
  "Snow Element, Valancher #2 ACT: unknown condition heart-power≤10000 in power(+5000, self, until=turn-end, if=heart-power≤10000)",
  "Snow Element, Valancher #3 AUTO: unknown condition heart-power≤10000",
  "Snow Elemental, Hyakko #1 ACT: unknown code bind-own in bind-own(2, filter=name(\"Snow Elemental, Hyakko\"))",
  "Snow Elemental, Hyakko #1 ACT: unknown code cost-zero in cost-zero(own-VC, filter=cost≥CB(4) & cost≥SB(6), until=paid)",
  "Storm Element, Cycloned #2 CONT: unknown condition self-faceup",
  "Storm Element, Cycloned #2 CONT: unknown filter no-abilities in power(+5000, own, filter=no-abilities)",
  "Storm Element, Cycloned #2 CONT: unknown zone VC/G zone for CONT",
  "Storm Element, Cycloned #3 AUTO: unknown filter no-abilities in drive-check(self, filter=normal-unit & no-abilities)",
  "Thunder Elemental, Barigiran #1 AUTO: unknown filter no-abilities in search(deck→hand, n≤2, filter=no-abilities & not-G, look=top-7)",
  "Thunder Elemental, Barigiran #1 AUTO: unknown filter not-G in search(deck→hand, n≤2, filter=no-abilities & not-G, look=top-7)",
  "Thunder Elemental, Barigiran #2 ACT: unknown code stride-from-G-faceup in stride-from-G-faceup(name(\"Storm Element, Cycloned\"))",
  "Thunder Elemental, Barigiran #2 ACT: unknown condition count-rc(no-abilities)≥4",
  "Thunder Elemental, Gororo #2 CONT: unknown code guard-needs-guardian in guard-needs-guardian(self)",
  "Thunder Elemental, Gororo #2 CONT: unknown zone hand for CONT",
  "Water Elemental, Mistof #1 AUTO: unknown code hand-keep in hand-keep(both, 8)",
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
