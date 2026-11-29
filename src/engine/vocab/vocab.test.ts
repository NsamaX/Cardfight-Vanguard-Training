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
  "Demon Sea Queen, Maread #2 ACT: unknown filter grade-sum≤4 in call(drop→RC, n≤G-faceup(same-name), filter=normal-unit & grade-sum≤4, to=different)",
  "Diabolist Princess Singing Under the Moonlight, Oriana #2 AUTO: unknown target attacker in critical(-1 per 10 drop, attacker, until=battle-end)",
  "Ghostie Great Emperor, Big Obadiah #2 ACT: unknown amount n≤2 per G-faceup in call(drop→RC, n≤2 per G-faceup)",
  "Pirate King of Everlasting Darkness, Bartholomew #2 AUTO: unknown filter different-names in call(drop→RC, n≤3, filter=different-names)",
  "Pirate King of Everlasting Darkness, Bartholomew #3 CONT: unknown code opp-guard-min in opp-guard-min(3)",
  "Pirate King of Redemption, Dragut #2 ACT: unknown amount n≤rc-count in call(drop→RC, n≤rc-count, to=different)",
  "Pirate King of Redemption, Dragut #2 ACT: unknown condition opp-rc-count=0 in draw(1, if=opp-rc-count=0)",
  "Pirate King of Secret Schemes, Bandit Rum #3 ACT: unknown condition no-gift-this-fight",
  "Pirate King of Secret Schemes, Bandit Rum #3 ACT: unknown code gift in gift(Protect, 2)",
  "Pirate King of Secret Schemes, Bandit Rum #4 CONT: unknown code attack-hit-always in attack-hit-always(self)",
  "Seven Seas Dignitary, Nightzeolla #2 AUTO: unknown condition LB(4)",
  "Seven Seas Dignitary, Nightzeolla #2 AUTO: unknown code to-G-faceup in to-G-faceup(self)",
  "Seven Seas Dignitary, Nightzeolla #2 AUTO: unknown code ride in ride(drop→VC, n≤1, filter=grade-3 & name(\"Seven Seas\"), rest)",
  "Tempest-calling Pirate King, Goauche #2 AUTO: unknown code soul-to-drop in soul-to-drop(n≤5)",
  "Tempest-calling Pirate King, Goauche #2 AUTO: unknown amount n=dropped in call(drop→RC, n=dropped, to=different)",
  "Wight Legion Sailing Ship, Bad Bounty #2 AUTO: unknown code to-G-faceup in to-G-faceup(self)",
  "Wight Legion Sailing Ship, Bad Bounty #2 AUTO: unknown code ride in ride(drop→VC, n≤1, filter=grade-3, rest)",
  "Bale the Ghostie #2 AUTO: unknown condition battle-phase",
  "Bale the Ghostie #2 AUTO: unknown code to-deck-bottom in to-deck-bottom(self)",
  "Brutal Shade #1 CONT: unknown code lb-always in lb-always(own-VC)",
  "Cleaving Shade #1 AUTO: unknown timing boost(self, target=VC)",
  "Cleaving Shade #1 AUTO: unknown condition vc-legion",
  "Deadly Swordmaster #1 CONT: unknown condition own-non-clan(Granblue)",
  "Deadly Swordmaster #2 ACT: unknown code ride in ride(self)",
  "Death Seeker, Thanatos #1 AUTO: unknown code retire-self in retire-self",
  "Demonic Sword Pirate, Dianne #3 AUTO: unknown granted ability in grant(CONT[own-turn & self-hollowed → power(+5000, self)], self, until=turn-end)",
  "Dragon Spirit #1 AUTO: unknown timing boost(self, filter=name(\"Ice Prison Necromancer, Cocytus\"))",
  "Dragon Undead, Malefic Dragon #1 AUTO: unknown condition opp-vc-power≥12000",
  "Evil Shade #1 AUTO: unknown timing boost(self, target=VC, filter=Granblue)",
  "Fatal Shade #2 AUTO: unknown code to-deck-bottom in to-deck-bottom(self)",
  "Fatal Shade #2 AUTO: unknown filter not-grade-1 in call(drop→RC, n=1, filter=not-grade-1)",
  "Flame Chef, Dee #1 AUTO: unknown filter rear-guard in power(+2000, own-unit, filter=rear-guard, until=turn-end)",
  "Fledgling Pirate, Pinot Gris #2 AUTO: unknown timing legion(own-VC)",
  "Ghostie Leader, Demetria #1 AUTO: unknown filter grade<that-card in call(drop→RC, n≤1, filter=normal-unit & name(\"Ghostie\") & grade<that-card)",
  "Ghostie Leader, Demetria #1 AUTO: unknown code lose-ability in lose-ability(self, until=turn-end, if=called≥1)",
  "Ghostie Leader, Demetria #2 AUTO: unknown filter race(\"Ghost\") in SB(2, filter=race(\"Ghost\"))",
  "Ghostie Leader, Demetria #2 AUTO: unknown code reveal-until in reveal-until(grade-1, hand=n≤1 & grade-1 & name(\"Ghostie\"), rest=drop)",
  "God-eating Zombie Shark #1 AUTO: unknown timing boosted(self, by=Granblue)",
  "Greed Shade #1 AUTO: unknown condition hand>opp-hand",
  "Guile Shade #4 ACT: unknown code rest-own in rest-own(1, filter=grade≥1)",
  "Headstart Zombie #2 AUTO: unknown condition not-self-hollowed in mill(1, if=not-self-hollowed)",
  "Hesketh the Ghostie #1 AUTO: unknown code rest in rest(self, if=count-in-drop(name(\"Ghostie\"))≤3)",
  "Ice Floe Swordsman, Nightsnow #1 ACT: unknown condition LB(4)",
  "Ice Floe Swordsman, Nightsnow #2 ACT: unknown code ride in ride(self, rest)",
  "Ice Prison Hades Emperor, Cocytus \"Яeverse\" #1 ACT: unknown condition LB(4)",
  "Ice Prison Hades Emperor, Cocytus \"Яeverse\" #1 ACT: unknown code lock-own in lock-own(1, filter=Granblue)",
  "Ice Prison Necromancer, Cocytus #1 AUTO: unknown condition LB(4)",
  "Jackie the Ghostie #3 CONT: unknown code skill in skill(intercept, self)",
  "Lord of the Seven Seas, Nightmist #1 AUTO: unknown condition LB(4)",
  "Lord of the Seven Seas, Nightmist #2 CONT: unknown condition count-rc(Granblue)≥4",
  "Lord's Shadow, Sultana #1 AUTO: unknown timing boost(self, target=VC)",
  "Madness Franky #2 ACT: unknown code rest-own in rest-own(1, filter=grade-0)",
  "Maltreat Shade #2 AUTO: unknown code to-deck-bottom in to-deck-bottom(self)",
  "Maltreat Shade #3 AUTO: unknown amount hollowed in power(+2000 per hollowed, self, until=battle-end)",
  "Mike the Shipwright #1 CONT: unknown code deck-limit in deck-limit(16)",
  "Mike the Shipwright #2 ACT: unknown code rc-to-soul in rc-to-soul(1, filter=name(\"Mike the Shipwright\") & not-self)",
  "Monster Frank #1 ACT: unknown code ride in ride(self)",
  "Pirate Belle, Pinot Blanc #1 AUTO: unknown timing legion(own-VC)",
  "Pirate Swordsman, Colombard #1 AUTO: unknown condition self-boosted",
  "Quincy the Ghostie #1 ACT: unknown code rc-to-deck-bottom in rc-to-deck-bottom(1, filter=grade-0)",
  "Quincy the Ghostie #2 AUTO: unknown timing attacked(own-VC)",
  "Quincy the Ghostie #2 AUTO: unknown code retire-self in retire-self",
  "Rookie Pirate, Gina #2 ACT: unknown code look-top in look-top(1, top-or-bottom)",
  "Rotten Sea Necromancer, Barbaros #1 AUTO: unknown timing drive-check(self, filter=grade-3 & Granblue)",
  "Rotten Sea Necromancer, Barbaros #2 CONT: unknown condition count-rc(Granblue)≥4",
  "Sea Navigator, Silver #1 AUTO: unknown condition count-rc(Granblue & not-self)≥4",
  "Seawall Banshee #3 AUTO: unknown code drop-to-deck-bottom in drop-to-deck-bottom(1, filter=name(\"Seawall Banshee\") & not-self)",
  "Seven Seas Apprentice, Nightrunner #2 AUTO: unknown code rest in rest(self)",
  "Seven Seas Sage, Plegeton #1 AUTO: unknown code ride in ride(self, rest)",
  "Skeleton Assault Soldier #3 CONT: grant can't be used in a CONT ability",
  "Skeleton Colossus #1 AUTO: unknown code ride in ride(drop→VC, n≤1, filter=name(\"Skeleton Demon World Knight\"))",
  "Skeleton Colossus #1 AUTO: unknown code no-normal-ride in no-normal-ride(if=rode)",
  "Skeleton Demon World Knight #1 AUTO: unknown code ride in ride(drop→VC, n≤1, filter=name(\"Ice Prison Necromancer, Cocytus\"))",
  "Skeleton Demon World Knight #1 AUTO: unknown code no-normal-ride in no-normal-ride(if=rode)",
  "Skeleton Marauder #2 ACT: unknown code rest-own in rest-own(1, filter=grade-1)",
  "Spirit Exceed #1 ACT: unknown code rc-to-soul in rc-to-soul(1, filter=name(\"Samurai Spirit\"))",
  "Spirit Exceed #1 ACT: unknown code rc-to-soul in rc-to-soul(1, filter=name(\"Knight Spirit\"))",
  "Spirit Exceed #1 ACT: unknown code ride in ride(self)",
  "Stormride Ghost Ship #2 AUTO: unknown code lose-ability in lose-ability(self, Restraint, until=turn-end)",
  "Stormride Ghost Ship #3 AUTO: unknown timing boosted(self, by=Granblue)",
  "Undead Pirate of the Frigid Night #1 AUTO: unknown condition hand<opp-hand",
  "Witch Doctor of the Dead Sea, Negrobolt #1 ACT: unknown code legion in legion(20000, name(\"Dragon Undead, Ghoul Dragon\"))",
  "Witch Doctor of the Dead Sea, Negrobolt #2 AUTO: unknown condition self-legion",
  "Witch Doctor of the Dead Sea, Negrobolt #3 AUTO: unknown condition middle-column-other-unit",
  "Witch Doctor of the Seven Seas, Raistutor #1 ACT: unknown code rest-self in rest-self",
  "Witch Doctor of the Seven Seas, Raistutor #1 ACT: unknown filter same-grade-as-milled in call(drop→RC, n≤1, filter=same-grade-as-milled & not-self, to=empty, if=milled(name(\"Seven Seas\"))≥1)",
  "Witch Doctor of the Seven Seas, Raistutor #1 ACT: unknown filter not-self in call(drop→RC, n≤1, filter=same-grade-as-milled & not-self, to=empty, if=milled(name(\"Seven Seas\"))≥1)",
  "Young Pirate Noble, Pinot Noir #1 ACT: unknown code legion in legion(20000, name(\"Pirate Belle, Pinot Blanc\"))",
  "Young Pirate Noble, Pinot Noir #2 AUTO: unknown timing legion(self)",
  "Cody the Ghostie #1 AUTO: unknown filter not-name(\"Ghostie\") in to-drop(own, from=RC, filter=not-name(\"Ghostie\"))",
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
      "Test #1 AUTO: unknown filter shiny in to-soul(drop, n≤mystery, filter=shiny)",
      "Test #1 AUTO: unknown amount n≤mystery in to-soul(drop, n≤mystery, filter=shiny)",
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
