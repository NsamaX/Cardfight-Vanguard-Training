import { describe, expect, it } from "vitest";
import { cardByKey, withNation } from "../data/cards";
import type { Ability, Card } from "../engine/types";
import { checkCard } from ".";

const card = (key: string, ab: Ability): Card => withNation({
  key, ids: [key], name: `Check ${key}`, format: ["G"], type: "normal", grade: 1, power: 7000, shield: 5000, critical: 1, skill: "boost",
  race: "Ghost", clan: "Granblue", abilities: [ab], text: "",
});
const check = (c: Card) => checkCard(c, { ...cardByKey, [c.key]: c })[0];

describe("skill check", () => {
  it("a working ability triggers, and doesn't when its condition fails", () => {
    const r = check(card("T/1", { kind: "AUTO", timing: "enter(RC, self)", cond: ["GB(1)"], effect: ["power(+2000, self, until=turn-end)"] }));
    expect(r.cases.map((c) => c.variant)).toEqual(["triggers", "triggers on the opponent's turn", "not when GB(1) fails"]);
    expect(r.cases[0].findings).toEqual([]);
    expect(r.cases[2].findings).toEqual([]);
  });

  it("reports an ability the engine never sets off", () => {
    const r = check(card("T/2", { kind: "AUTO", timing: "enter(RC, self, from=soul)", effect: ["draw(1)"] }));
    expect(r.cases[0].findings.map((f) => f.kind)).toContain("not-triggered");
  });

  it("an ability with a code the engine doesn't know is reported unsupported, not played as clean", () => {
    const r = check(card("T/4", { kind: "AUTO", timing: "enter(RC, self)", effect: ["draw(1)", "no-such-op(1)"] }));
    expect(r.unsupported).toEqual(["Check T/4 #1 AUTO: unknown code no-such-op in no-such-op(1)"]);
    expect(r.cases).toEqual([]);
  });

  it("an ACT whose cost can't be paid isn't used", () => {
    const r = check(card("T/3", { kind: "ACT", zone: "RC", cost: ["CB(1)"], effect: ["draw(1)"] }));
    expect(r.cases.find((c) => c.variant.startsWith("not when CB"))?.findings).toEqual([]);
  });
});
