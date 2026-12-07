// Power, Shield, Critical, drive, and grade changes
import { msg, type Msg } from "../../../i18n/msg";
import { locate } from "../../state";
import { amount } from "../counters";
import { record, say } from "../ctx";
import { isChoice, pickUnits } from "../selectors";
import type { Ctx, OpSpec } from "../types";

type Stat = "power" | "shield" | "critical";

// e.g. Power+5000 (no thousands separator, as printed on the card)
const statMsg = (stat: Stat | "drive", value: number): Msg => msg(`stat.${stat}`, { v: `${value > 0 ? "+" : ""}${value}` });

// "+3000", "+3000 per souled", "+1000 per 2 drop"; per=<counter> multiplies too (per=returned); "+self-power": a counter's value
function valueOf(ctx: Ctx): number {
  const byCounter = ctx.c.pos[0].match(/^([+-])([a-z][\w-]*)$/);
  if (byCounter) return (byCounter[1] === "-" ? -1 : 1) * amount(ctx, byCounter[2]);
  const m = ctx.c.pos[0].match(/^([+-]\d+)(?: per (.+))?$/);
  if (!m) return 0;
  return +m[1] * (m[2] ? amount(ctx, m[2]) : 1) * (ctx.c.named.per ? amount(ctx, ctx.c.named.per) : 1);
}

// The units a stat change goes to: the second argument is the selector; how many from the third argument or n=.
// n= is "choose n" (every one a different unit; fewer only when there are fewer); otherwise up to that many
function targets(ctx: Ctx, bonus?: { stat: Stat; value: number }) {
  const n = ctx.c.pos[2] ?? (ctx.c.named.n ? `n=${ctx.c.named.n}` : undefined);
  const upTo = !n?.startsWith("n=");
  return pickUnits(ctx, {
    who: ctx.c.pos[1] ?? "self", n, filter: ctx.c.named.filter, upTo, bonus,
    prompt: bonus ? (k) => msg(upTo ? "choice.stat" : "choice.statExact", { bonus: statMsg(bonus.stat, bonus.value), n: k }) : undefined,
  });
}

// CONT: the same value and targets, but only selectors that need no choice ("all of your rear-guards get ...")
function contMods(ctx: Ctx, stat: Stat | "drive" | "intercept", value: number) {
  if (!value || isChoice(ctx.c.pos[1] ?? "self")) return;
  const uids = targets(ctx);
  if (uids === false) return;
  for (const u of uids) {
    const at = locate(ctx.s, u);
    if (at?.zone === "circle" || at?.zone === "guardian") at.inst.mods.push({ stat, value, source: ctx.r.label, until: "cont" });
  }
}

const statOp = (stat: Stat, forms: string[], text: string): OpSpec => ({
  forms, text,
  cont: (ctx) => contMods(ctx, stat, valueOf(ctx)),
  run: (ctx) => {
    const value = valueOf(ctx);
    if (!value) return true;
    const until = (ctx.c.named.until ?? "turn-end") as "battle-end" | "turn-end";
    const give = (uids: string[]) => {
      for (const u of uids) {
        const at = locate(ctx.s, u);
        if (!at || (at.zone !== "circle" && at.zone !== "guardian")) continue;
        at.inst.mods.push({ stat, value, source: ctx.r.label, until });
        say(ctx, "log.stat", { card: ctx.db[at.inst.key].name, bonus: statMsg(stat, value) }, u);
        record(ctx, "powered", [at.inst]);
      }
    };
    // each=<counter>: one unit chosen that many times, the same unit may be chosen again ("for each card, choose one")
    if (ctx.c.named.each) {
      const times = amount(ctx, ctx.c.named.each);
      for (let i = Number(ctx.r.local.each ?? 0); i < times; i++) {
        const uids = pickUnits(ctx, { who: ctx.c.pos[1] ?? "self", n: "n=1", filter: ctx.c.named.filter, bonus: { stat, value },
          prompt: () => msg("choice.statEach", { bonus: statMsg(stat, value), i: i + 1, n: times }) });
        if (uids === false) return false;
        give(uids);
        ctx.r.answer = undefined;
        ctx.r.local.each = i + 1;
      }
      return true;
    }
    const uids = targets(ctx, { stat, value });
    if (uids === false) return false;
    give(uids);
    return true;
  },
});

export const STAT_OPS: Record<string, OpSpec> = {
  power: statOp("power", [
    "power(+#, {target}, {until})", "power(-#, {target}, {until})",
    "power(+#, self, until=turn-end)", "power(+#, own-VC, until=turn-end)", "power(+#, other-own, n≤#, filter={filter}, until=turn-end)",
    "power(+#, front-row ≤#, filter={filter})", "power(+#, called, until=turn-end)", "power(+# per souled, own-VC & self, until=turn-end)",
    "power(+# per # drop, self, until=battle-end)", "power(+#, own-units, n=count-in-drop(filter), until=turn-end)",
    "power(+# per count-in-soul(filter), own-RC)", "power(-#, self)", "power(+#, own-rear-guard, each=dropped, until=turn-end)", "power(+# per dropped, own-RC, until=turn-end)",
  ], "Change Power (until= battle-end or turn-end)"),
  shield: statOp("shield", ["shield(+#, {target}, {until})", "shield(+#, self, until=battle-end)", "shield(+#, self, per=returned, until=battle-end)"], "Change Shield"),
  critical: statOp("critical", ["critical(+#, self)", "critical(+#, {target}, {until})", "critical(-#, {target}, {until})"], "Change Critical"),
  // skill(intercept, self): the unit gets the Intercept skill (CONT: while the condition holds)
  skill: {
    forms: ["skill(intercept, self)", "skill(boost, self)"], text: "The unit gets a skill icon (intercept, boost) until end of turn",
    cont: (ctx) => { if (ctx.c.pos[0] === "intercept") contMods(ctx, "intercept", 1); },
    run: (ctx) => {
      const stat = ctx.c.pos[0];
      if (stat !== "intercept" && stat !== "boost") return true;
      const uids = targets(ctx);
      if (uids === false) return false;
      for (const u of uids) { const at = locate(ctx.s, u); if (at?.zone === "circle") at.inst.mods.push({ stat, value: 1, source: ctx.r.label, until: "turn-end" }); }
      return true;
    },
  },
  drive: {
    forms: ["drive(+#, self)", "drive(-#, stood, until=turn-end)"], text: "Change drive (how many drive checks a vanguard makes)",
    cont: (ctx) => contMods(ctx, "drive", parseInt(ctx.c.pos[0], 10)),
    run: (ctx) => {
      const value = parseInt(ctx.c.pos[0], 10);
      const uids = targets(ctx);
      if (uids === false) return false;
      for (const u of uids) {
        const at = locate(ctx.s, u);
        if (at?.zone !== "circle") continue;
        at.inst.mods.push({ stat: "drive", value, source: ctx.r.label, until: (ctx.c.named.until ?? "turn-end") as "battle-end" | "turn-end" });
        say(ctx, "log.stat", { card: ctx.db[at.inst.key].name, bonus: statMsg("drive", value) }, u);
      }
      return true;
    },
  },
  // Only in CONT abilities (read by the rules, e.g. the stride cost); as an effect step it does nothing
  grade: { forms: ["grade(+#, self)"], text: "Change grade (CONT, e.g. while paying the stride cost; read by the rules, see cont.ts)", run: () => true, cont: () => {} },
};
