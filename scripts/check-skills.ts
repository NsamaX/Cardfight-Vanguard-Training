// Checks every card's AUTO, ACT and CONT abilities from the card files (src/cardcheck): each AUTO/ACT is set off on a board built
// for it, every answer to its questions is played, and the game must stay playable; each CONT must apply only while its
// conditions hold. Writes .temp/skill-check.md
//   npm run check-skills                 all cards
//   npm run check-skills -- <name part>  cards whose name contains it
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkCard, type AbilityResult } from "../src/cardcheck";
import { cards } from "../src/data/cards";

const ROOT = join(import.meta.dirname, "..");
const part = process.argv.slice(2).filter((a) => a !== "--").join(" ").toLowerCase();
const chosen = cards.filter((c) => !part || c.name.toLowerCase().includes(part));
const results: AbilityResult[] = chosen.flatMap((c) => checkCard(c));

// The same problem in many abilities usually has one cause: grouped by kind and message (card names taken out)
const groups = new Map<string, { kind: string; example: string; path: string[]; labels: Set<string> }>();
const unset: string[] = [];
const unsupported: string[] = [];
let ok = 0;
for (const r of results) {
  if (r.skipped) continue;
  if (r.unsupported) { unsupported.push(`- ${r.label} (${r.key}): ${r.unsupported.map((p) => p.split(": ").slice(1).join(": ")).join("; ")}`); continue; }
  let clean = true;
  for (const c of r.cases) {
    if (c.skip) { unset.push(`- ${r.label} (${r.key}), ${c.variant}: ${c.skip}`); clean = false; continue; }
    if (c.capped) unset.push(`- ${r.label} (${r.key}), ${c.variant}: only the first ${c.nodes} states were played`);
    for (const f of c.findings) {
      clean = false;
      const shape = `${f.kind}: ${f.detail.split(r.label).join("<ability>").split(r.card).join("<card>").split(": ")[0]}`;
      const g = groups.get(shape) ?? { kind: f.kind, example: `${c.variant}: ${f.detail}`, path: f.path, labels: new Set<string>() };
      g.labels.add(`${r.label} (${r.key})`);
      groups.set(shape, g);
    }
  }
  if (clean) ok++;
}

const checked = results.filter((r) => !r.skipped && !r.unsupported).length;
const notChecked = results.filter((r) => r.skipped).length;
const sorted = [...groups.values()].sort((a, z) => z.labels.size - a.labels.size);
const summary = `${chosen.length} cards, ${checked} abilities checked (${ok} clean), ${unsupported.length} not supported by the engine, ${notChecked} not checked (STRIDE, G GUARDIAN, keywords); ${sorted.length} problem(s), ${unset.length} case(s) not fully checked`;
const lines = ["# Skill check", "", summary, "", "## Problems", ""];
for (const g of sorted) {
  lines.push(`### ${g.kind} (${g.labels.size} abilit${g.labels.size > 1 ? "ies" : "y"})`, "", `- ${g.example}`);
  if (g.path.length) lines.push(`- path: ${g.path.join(" → ")}`);
  lines.push(`- in: ${[...g.labels].join(", ")}`, "");
}
lines.push("## Not fully checked (look at these by hand)", "", ...unset, "");
lines.push("## Not supported by the engine (not played; add the codes first, see npm run check-cards)", "", ...unsupported, "");
mkdirSync(join(ROOT, ".temp"), { recursive: true });
writeFileSync(join(ROOT, ".temp/skill-check.md"), lines.join("\n"));
console.log(`${summary}\nReport: .temp/skill-check.md`);
// Fails the gate (npm run gate: pre-commit hook and CI) on any problem or code the engine doesn't run
if (sorted.length || unsupported.length) process.exitCode = 1;
