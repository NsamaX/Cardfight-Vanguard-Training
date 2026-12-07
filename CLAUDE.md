# Cardfight Vanguard Training — Project Guide

A web app for practicing Cardfight!! Vanguard (G era): a rules engine that runs every phase and card ability, a bot
opponent, online play between friends, replays, and deck / sleeve building. Guests play the bundled default set;
signed-in players (Google) play the same cards with their own decks in Supabase. What the app does for players: [README.md](README.md).

## Tech Stack

| Layer          | Technology                                             |
| -------------- | ------------------------------------------------------ |
| Framework      | Next.js 16 (App Router), one page (`src/app/page.tsx`) |
| Language       | TypeScript                                             |
| UI             | React 19, plain CSS (`src/app/globals.css`)            |
| Backend        | Supabase: Postgres + RLS, Auth (Google), Realtime, Storage (card images, sleeves) |
| Tests          | Vitest (+ jsdom for components)                        |
| Hosting        | Vercel (https://vanguard.vijuksama.com)                |
| Tools          | vite-node scripts in `scripts/`, Python in `tools/`    |

---

## Project Structure

| Path                    | Responsibility |
| ----------------------- | -------------- |
| `src/app/`              | Next.js entry (layout, page) and `api/sandbox/` (dev only: the sandbox file for `/?sandbox`) |
| `src/components/`       | React UI, data and callbacks via props: `GameApp` (which screen), `board/` (the board), `deck/` (deck and card screens), `ReplayViewer`, `SandboxView`, `OnlineRoom` |
| `src/hooks/`            | Screen state: `useBoard` (clicks → engine actions), `useLibrary` (load/save cards, decks, sleeves), `useMatch` (online lockstep), `useAuth`, `useCardFlight` (card animations) |
| `src/lib/`              | Non-React helpers: board rules (`board.ts`), deck editing, ability drafts and the code picker for the card view, card text ↔ plain text (`cardText.ts`, checked by its round-trip test), settings, Supabase access (`library.ts`, `online.ts`, `supabase.ts`) |
| `src/engine/`           | Game state and rules: phases and actions (`game.ts`), ability resolver (`abilities.ts`), CONT and card-driven rules (`cont.ts`), code parser (`code.ts`), ability vocabulary (`vocab/`), shared types (`types.ts`) |
| `src/cardcheck/`        | The skill check: every AUTO/ACT set off on a board built from its card file, every answer played, the game must stay playable; every CONT applies only while its conditions hold |
| `src/bot/`              | The bot: rules (`policy.ts`), search (`search.ts`), evaluation, `arena.ts` (bot vs bot), `lab/` (combo lab boards and search) |
| `src/data/`             | In-memory card registry (bundled set, replaced by the Supabase library at runtime), default decks, deck validation, sleeves |
| `src/replay/`           | Replay format (`types.ts`), playback (`play.ts`), guest storage |
| `src/scenarios/`        | Scenario files → a board (`build.ts`, shared with the sandbox) and their `play:` steps checked (`run.ts`); `npm test` plays `content/scenarios/` |
| `src/i18n/`             | Dictionaries (`en.ts` defines the keys, `ja.ts`) and `useT()` |
| `content/`              | Default cards, decks, card images, sleeves (YAML; source of `src/data/content.json` and `sync-defaults`); `scenarios/` (card scenario tests), `audit/` (clan audit ledgers) |
| `supabase/migrations/`  | Database schema, RLS, and the online-match functions |
| `scripts/`              | Command-line tools (see Scripts) |
| `tools/`                | `clean_images.py`: card and sleeve images from raw scans; `wiki_images.py`: a clan's card images from the Fandom wiki; `wiki_text.py`: one card's wiki page, for a reading in doubt |
| `documents/`            | Development reference: rules, timing, ability codes (see Documentation), and the README screenshot |
| `.temp/`                | Git-ignored: raw scans, `memory/` (project notes), playtest notes, sandbox scenarios and state |

### Design

The engine is pure: `apply(db, state, player, action)` returns a new state plus events and randomizes only from the seed.
That gives undo/redo (keep old states), replays (seed or a start board + actions), the bot (answers the same `Decision`s
through `Bot.decide()`), online play, and the sandbox. The engine emits text as `Msg` keys, translated when displayed.

### Ability Engine

Card abilities are data: each card file lists its abilities as codes ([vocabulary.md](documents/vocabulary.md)), and the engine runs them.

| File                  | Job |
| --------------------- | --- |
| `engine/code.ts`      | Parses a code string into a name, positional and named arguments |
| `engine/vocab/`       | Every code declared once with its forms and meaning: `filters.ts`, `counters.ts`, `conditions.ts`, `selectors.ts`, `timings.ts`, `ops/` (costs and effects), `chains.ts` (moves each op causes) |
| `engine/abilities.ts` | Events → queued AUTO abilities → each ability's steps, asking the player midway; `at=` delays the rest of an ability |
| `engine/cont.ts`      | CONT effects (recomputed after every change) and rules a card can change (stride cost, G guardian discard) |
| `engine/game.ts`      | Phases, battle, and the player's actions |

To support a new card text: find the closest code in vocabulary.md; if none fits, add one to `engine/vocab/` with its
`forms` and `text`, then `npm run vocab-doc`. An unknown condition never holds and an unknown code is skipped;
`npm run check-cards` and the tests report them.

Online play (`join_match`, lockstep, rematches) and the bot's levels: [.claude/architecture.md](.claude/architecture.md).
Card and deck files (folders, card code, fields): [.claude/content.md](.claude/content.md).

---

## Scripts

Setup is in [README.md](README.md). `dev`, `build`, `test`, `typecheck` and the scripts first run `npm run content`
(YAML in `content/` → `src/data/content.json`). Restart the dev server after editing content files.

| Command                       | When to use |
| ----------------------------- | ----------- |
| `npm run dev`                 | Development server (http://localhost:3000) |
| `npm run build`               | Production build |
| `npm test`                    | All tests once (`scripts/test.mjs` fixes the drive-letter case on Windows) |
| `npm run typecheck`           | `tsc --noEmit` over `src/` (scripts are not included) |
| `npm run content`             | Regenerate `src/data/content.json` |
| `npm run sync-defaults`       | Upload `content/` to Supabase (needs `SUPABASE_SECRET_KEY`) |
| `npm run sandbox`             | Claude's card-testing table (see [.claude/tools.md](.claude/tools.md)) |
| `npm run seat`                | Claude as the second player of an online match |
| `npm run combos -- <deck>`    | Strongest turns of a deck, by playing them with the engine |
| `npm run chains`              | Combo chains from the ability codes |
| `npm run check-cards`         | Ability codes in `content/cards/` the engine doesn't run, and cards whose text and codes give different numbers (Power, CB, GB, draw, ...) |
| `npm run check-skills`        | Bugs: every card's AUTO/ACT abilities played on a board built for each, and its CONT abilities applied (report in `.temp/skill-check.md`) |
| `npm run audit-status`        | Clan audit progress per card from `content/audit/` (see [.claude/audit.md](.claude/audit.md)) |
| `npm run vocab-doc`           | Regenerate sections 1–8 of `documents/vocabulary.md` |

---

## Conventions

- **Language:** everything written into files (code, comments, tests, SQL, YAML text, docs, skills) is English; chat and
  AskUserQuestion dialogs are Thai.
- **UI text:** add the key to `src/i18n/en.ts` and `ja.ts` (typecheck fails if they differ). Engine and lib use
  `msg("key", {...})` / `throw new RuleError("key", {...})`; components use `const t = useT()`.
- **A rule bug** gets a test in `src/engine/*.test.ts` with the fix. **A card bug**: fix it, then `npm run check-skills`;
  a kind of bug that check can't see becomes a new check in `src/cardcheck/` (it then covers every card). A card's own
  behavior that no check can judge (amounts, which unit, a question asked or not) gets a scenario test in
  `content/scenarios/<clan>/` (format: `src/scenarios/run.ts`), as every card of an audited clan has.
- **Changing a card's stats or abilities on request:** first read its image in `content/images/<clan>/` and say so if it
  disagrees with the request.
- **Commits** only when asked, on `main`, never a new branch; the message says what changed for the player.

---

## Documentation

Read only what the task needs. Large files: grep or read one section, not the whole file.

| Document | Read when |
| -------- | --------- |
| [documents/rules-g.md](documents/rules-g.md) | Changing game rules or writing card ability code |
| [documents/timing-g.md](documents/timing-g.md) | Working out when an ability resolves during a turn |
| [documents/vocabulary.md](documents/vocabulary.md) | Writing or reading ability codes. 39 KB: never read it whole; grep for the code, or read one section (1 Timing, 2 Conditions, 3 Counters, 4 Costs, 5 Effects, 6 Targets, 7 Filters, 8 Parameters, 9 Combo chains) |
| [.claude/tools.md](.claude/tools.md) | Testing cards, playing online, finding combos |
| [.claude/content.md](.claude/content.md) | Adding or editing card, deck or sleeve files |
| [.claude/architecture.md](.claude/architecture.md) | Online play or the bot |
| [.claude/audit.md](.claude/audit.md) | Bringing a clan's cards to "every card plays as printed": steps, regression gate, done criteria |
| `/add-card` skill | Adding a card or sleeve from an image |
| [.temp/memory/project-roadmap.md](.temp/memory/project-roadmap.md) | Picking the next task |
| [.temp/memory/board-redesign.md](.temp/memory/board-redesign.md), [target-devices.md](.temp/memory/target-devices.md) | Any UI or layout change |
| [.temp/memory/sandbox-testing.md](.temp/memory/sandbox-testing.md) | Why check-skills comes before the sandbox |
| [.temp/memory/granblue-audit.md](.temp/memory/granblue-audit.md) | Continuing the Granblue audit: where it stands, the question kinds already checked, open findings |
| [.temp/memory/genesis-audit.md](.temp/memory/genesis-audit.md) | Genesis (+ Ultima, Megiddo) audit: EN ids, engine codes added, open findings |
| [.temp/memory/cray-elemental-audit.md](.temp/memory/cray-elemental-audit.md) | Continuing the Cray Elemental audit: where it stands, naming of double-faced / misnamed images, open questions |

`.temp/memory/` (git-ignored) holds project notes from past sessions; add a new note there and a row here.
