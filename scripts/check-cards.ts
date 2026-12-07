// Lists ability codes in content/cards the engine doesn't know (unknown codes, conditions, filters, targets, amounts),
// then cards whose text and codes give different numbers (Power, CB, GB, cards drawn, ...; src/cardcheck/numbers.ts)
// Run: npm run check-cards
import { cards } from "../src/data/cards";
import { numberMismatches } from "../src/cardcheck/numbers";
import { BANLIST } from "../src/data/decks";
import { validateCard } from "../src/engine/vocab";

const problems = cards.flatMap(validateCard);
for (const p of problems) console.log(p);
console.log(problems.length ? `\n${problems.length} problem(s) in ${cards.length} cards` : `All ${cards.length} cards use known codes`);

// Banned cards keep their text but have no codes
const numbers = cards.filter((c) => !BANLIST.has(c.key)).flatMap(numberMismatches);
if (numbers.length) console.log(`\nText and codes give different numbers (check the card image):\n${numbers.join("\n")}`);
console.log(numbers.length ? `\n${numbers.length} number mismatch(es)` : "Every card's text and codes give the same numbers");
