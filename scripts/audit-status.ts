// The clan audit ledger (.claude/audit.md, step 5): content/audit/<clan>.yaml records, per card, the layers checked and when,
// with a hash of the card's file at that time. A card is done when every layer is checked and the hash still matches; a card
// file changed since (stats, text, abilities) counts as not done again.
//   npm run audit-status                                 every clan with a ledger
//   npm run audit-status -- <clan>                       one clan (its folder under content/cards), with the cards not done
//   npm run audit-status -- mark <clan> <layers> <card>...   record layers (e.g. a,b) for cards (code or exact name) today
// Layers: a image → file, b text → code, c plays as written (scenario tests), d its questions are easy to answer (UI)
import { createHash } from "node:crypto";
import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, stringify } from "yaml";

const ROOT = join(import.meta.dirname, "..");
const LAYERS = ["a", "b", "c", "d"] as const;
type Layer = (typeof LAYERS)[number];
type Entry = { hash: string } & Partial<Record<Layer, string>>;
type Ledger = Record<string, Entry>;

interface CardFile { key: string; name: string; hash: string }

function cardFiles(clan: string): CardFile[] {
  // The clan's folder anywhere under content/cards (a nation's clans sit in the nation's folder): its cards are in its
  // type folders, or directly in it (a nation's own cards)
  const files = globSync(`content/cards/**/${clan}/{*.yaml,g/*.yaml,normal/*.yaml,trigger/*.yaml}`, { cwd: ROOT });
  if (!files.length) throw new Error(`No cards in a content/cards/**/${clan}/ folder`);
  return files.map((f) => {
    const text = readFileSync(join(ROOT, f), "utf8");
    const data = parse(text) as { ids: string[]; name: string; notes?: unknown };
    const { notes: _, ...rest } = data;   // notes are the audit's own remarks, not the card
    return { key: data.ids[0].split(" ")[0], name: data.name, hash: createHash("sha1").update(JSON.stringify(rest)).digest("hex").slice(0, 10) };
  }).sort((x, y) => x.key.localeCompare(y.key));
}

const ledgerPath = (clan: string) => join(ROOT, `content/audit/${clan}.yaml`);
const readLedger = (clan: string): Ledger => (existsSync(ledgerPath(clan)) ? (parse(readFileSync(ledgerPath(clan), "utf8")) ?? {}) : {});
function writeLedger(clan: string, l: Ledger) {
  mkdirSync(join(ROOT, "content/audit"), { recursive: true });
  const sorted = Object.fromEntries(Object.entries(l).sort(([x], [y]) => x.localeCompare(y)));
  writeFileSync(ledgerPath(clan), `# ${clan} audit ledger: npm run audit-status (scripts/audit-status.ts)\n${stringify(sorted)}`);
}

function status(clan: string, list: boolean) {
  const cards = cardFiles(clan), ledger = readLedger(clan);
  const rows = cards.map((c) => {
    const e = ledger[c.key];
    const stale = !!e && e.hash !== c.hash;
    const have = e && !stale ? LAYERS.filter((l) => e[l]) : [];
    return { c, stale, have };
  });
  const done = rows.filter((r) => r.have.length === LAYERS.length).length;
  const per = LAYERS.map((l) => `${l} ${rows.filter((r) => r.have.includes(l)).length}`).join(", ");
  const stale = rows.filter((r) => r.stale);
  console.log(`${clan}: ${done}/${cards.length} done (${per})${stale.length ? `, ${stale.length} changed since checked` : ""}`);
  if (!list) return;
  for (const r of rows) if (r.have.length < LAYERS.length) {
    console.log(`  ${r.c.key.padEnd(16)} ${r.stale ? "changed" : (r.have.join("") || "-").padEnd(7)} ${r.c.name}`);
  }
}

function mark(clan: string, layers: string, refs: string[]) {
  const ls = layers.split(",").map((l) => l.trim()) as Layer[];
  if (!ls.length || ls.some((l) => !LAYERS.includes(l))) throw new Error(`Layers: ${LAYERS.join(",")}`);
  const cards = cardFiles(clan), ledger = readLedger(clan), today = new Date().toISOString().slice(0, 10);
  for (const ref of refs) {
    const c = cards.find((x) => x.key === ref || x.name.toLowerCase() === ref.toLowerCase());
    if (!c) throw new Error(`No ${clan} card "${ref}"`);
    const old = ledger[c.key];
    const e: Entry = old && old.hash === c.hash ? old : { hash: c.hash };   // the file changed: the older checks no longer count
    for (const l of ls) e[l] = today;
    ledger[c.key] = e;
    console.log(`${c.key} ${c.name}: ${LAYERS.filter((l) => e[l]).join("")}`);
  }
  writeLedger(clan, ledger);
}

const [cmd, ...args] = process.argv.slice(2).filter((a) => a !== "--");
try {
  if (cmd === "mark") {
    const [clan, layers, ...refs] = args;
    if (!clan || !layers || !refs.length) throw new Error("Usage: npm run audit-status -- mark <clan> <layers> <card>...");
    mark(clan, layers, refs);
  } else if (cmd) status(cmd, true);
  else {
    const clans = globSync("content/audit/*.yaml", { cwd: ROOT }).map((f) => f.replaceAll("\\", "/").split("/").pop()!.replace(".yaml", ""));
    if (!clans.length) console.log("No ledger yet: npm run audit-status -- mark <clan> <layers> <card>...");
    for (const c of clans) status(c, false);
  }
} catch (e) { console.error(e instanceof Error ? e.message : e); process.exit(1); }
