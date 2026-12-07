import { describe, expect, it } from "vitest";
import { cards } from "../data/cards";
import { BANLIST } from "../data/decks";
import type { Ability, Card } from "../engine/types";
import { numberMismatches } from "./numbers";

const card = (text: string, ...abilities: Ability[]) => ({ name: "T", text, abilities }) as Card;
const act = (cost: string[], effect: string[]): Ability => ({ kind: "ACT", zone: "VC", cost, effect });

describe("text and code numbers", () => {
  it("flags a Power, CB or draw that differs, and a value missing on one side", () => {
    expect(numberMismatches(card("**Cost:** CB1 - Effect: this unit gets Power+5000.", act(["CB(1)"], ["power(+3000, self)"]))))
      .toEqual(["T Power: text +5000, codes +3000"]);
    expect(numberMismatches(card("**Cost:** CB1, SB1", act(["CB(2)", "SB(1)"], [])))).toEqual(["T CB: text 1, codes 2"]);
    expect(numberMismatches(card("Draw a card.", act([], ["draw(2)"])))).toEqual(["T draw: text 1, codes 2"]);
    expect(numberMismatches(card("**Condition:** GB1", act([], [])))).toEqual(["T GB: text 1, codes -"]);
  });

  it("reads the long forms: Counter Charge as turning a damage card face up, a quoted LB as another card's ability", () => {
    expect(numberMismatches(card("SC1, choose a card in your damage zone, and turn it face up.", act([], ["SC(1)", "CC(1)"])))).toEqual([]);
    expect(numberMismatches(card('Your vanguard\'s "LB4" is active.', act([], ["lb-always(own-VC)"])))).toEqual([]);
  });

  it("every bundled card's text and codes give the same numbers (banned cards have no codes)", () => {
    expect(cards.filter((c) => !BANLIST.has(c.key)).flatMap(numberMismatches)).toEqual([]);
  });
});
