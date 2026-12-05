# Claude's Tools

What Claude can run in this project to play, test and inspect the game without a browser. All are run from the project
root; each `npm run` script regenerates `src/data/content.json` first.

## Skill check — every card at once

`npm run check-skills [-- <name part>]` (`src/cardcheck/`). For each AUTO and ACT ability, builds a board from the card file
alone (filler cards with no abilities, plus real cards its filters ask for), meets its conditions and costs, sets it off with
real actions (call, ride, stride, attack, guard; a card moved by "some effect" for drop / soul / retire timings), and plays
every answer to its questions. Cases per ability: it triggers; it triggers on the opponent's turn (timings that don't need our
turn); it doesn't when one condition fails or one cost can't be paid. After every step it checks: no crash or refused offered
answer, no card lost or duplicated, every choice can be answered, a forced ability that triggered alone doesn't wait for a
click (only abilities that triggered together are ordered by the player), the next button
isn't a phase step on the non-turn player's decision.

- Report: `.temp/skill-check.md`, problems grouped by cause (one fix often clears many abilities), then the abilities it
  couldn't set up or play fully: look at those in the sandbox. Last, the abilities with codes the engine doesn't know
  (the same list as `npm run check-cards`): they aren't played, since the engine would skip those codes and the rest
  would pass. "Clean" means every code ran.
- It checks that abilities run and the game stays playable, not that an effect's numbers match the card text.
- CONT abilities (`src/cardcheck/cont.ts`): the card is placed where its zone says (VC, RC or GC) and its conditions are met;
  the conditions must hold and, for Power / Shield / Critical / drive / skill / grant effects, some unit must change compared
  with the same board without that ability. Then one condition at a time fails (own-turn: the opponent's turn) and nothing
  may change. Effects the rules read themselves (keywords, `opp-guard-min`, stride cost grades) only get the condition check.
- Not checked yet: STRIDE, G GUARDIAN, ULTIMATE STRIDE abilities (the rules run them the same way for every card), and keyword
  markers without a condition (`keyword(Revelation)`).

## Sandbox — test card abilities by hand

`scripts/sandbox.ts`. Set up any board from a scenario file, then play both sides; the user watches live at
http://localhost:3000/?sandbox (dev server only; the page polls `.temp/sandbox.json` through `/api/sandbox` every second
and follows the newest step). Uses the bundled cards and decks, so no Supabase or sign-in is needed.

```bash
npm run sandbox -- new .temp/sandbox/<name>.yaml        # set up; prints the board and the first decision
npm run sandbox -- act '<json>' ['<json>' ...]          # each action is played by whoever the game waits for
npm run sandbox -- show
npm run sandbox -- play content/scenarios/<clan>/<name>.yaml   # set up, play its play: steps, check each expect:
```

- Scenario format: the header of `src/scenarios/build.ts`. Cards by code or exact name; per side `deck`, `vc`, `heart`
  (a G unit's), `rc`, `rested`, `hand`, `soul`, `drop`, `bind`, `damage` (face up), `damageDown`, `deckTop` (first = top),
  `gZone`, `gFaceUp`, `rodeLastTurn`; plus `turn`, `turnPlayer`, `phase` (ride | stride | main | battle), `seed`;
  `play:` steps for `play` and the scenario tests (`src/scenarios/run.ts`).
- The rest of the deck is the deck list less the placed cards, shuffled under `deckTop`. Use `deckTop` to fix drive and
  damage checks.
- Each output ends with the pending decision and the JSON that answers it (uids in `[c12]`). An action the rules refuse
  prints the reason and is not recorded; the ones before it in the same call are kept.
- The board can't be edited mid-game and there is no undo: start a new scenario instead.
- Keep scratch scenarios in `.temp/sandbox/`. A scenario that tests one card: set up only what its condition and cost need, then
  check the result and the negative cases (condition not met, wrong cost).
- Screenshot for docs: `"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --window-size=1920,1080 --virtual-time-budget=25000 --screenshot=<file> "http://localhost:3000/?sandbox"`,
  then crop the right panel (the dev server's "Compiling" badge sits there).
- The page shows the question waiting as the player answering sees it (the prompt, the choice panel, the answer buttons;
  pressing them does nothing). Screenshot at phone size for the UI check (audit layer d):
  `"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --hide-scrollbars --window-size=560,1000 --virtual-time-budget=20000 --screenshot=<file> "http://localhost:3000/?sandbox"`
  (560 wide is still the phone layout; headless Edge lays out a narrower window wider than the screenshot and cuts it off).
- A scenario that checks a card belongs in `content/scenarios/<clan>/` with `play:` steps: it then runs in `npm test`.

## Seat — a player in an online match

`scripts/seat.ts`. Claude joins an online game with the user (a second Supabase account: `CLAUDE_EMAIL` /
`CLAUDE_PASSWORD` in `.env`) and sees only what a player may see.

```bash
SEAT_DECK="Granblue Nightrose" npm run seat -- create   # open a room (default deck "Genesis Regalia"); prints the code
npm run seat -- join <code>
npm run seat -- wait [minutes]                          # until it's Claude's decision or the game ends
npm run seat -- act '<json>'
npm run seat -- show | ready | start | leave
```

Rooms pair by commit hash: don't commit during a game, and the user restarts the dev server after a commit.
Notes from past games: `.temp/playtest-notes.md`.

## Analysis

| Command | What it gives |
| ------- | ------------- |
| `npm run combos -- <deck> [--goal pressure,attacks,farm] [--replay <file> --turn <n>]` | A deck's strongest turns, searched with the real engine on generated boards (opponent can't be hit, no trigger luck). Writes `.temp/combos-<deck id>/index.md` and a replay per combo |
| `npm run chains [-- --turn own\|opp --start <name> --vc <name> --gb <n> --depth <n>]` | Which effect causes which event and which card waits for it, with running CB/SB totals |
| `npm run check-cards` | Ability codes in card files the engine doesn't run yet; then cards whose text and codes give different Power / Shield / Critical / drive / CB / SB / CC / SC / GB / LB / draw numbers (`src/cardcheck/numbers.ts`, compared per card; a test keeps every bundled card at zero) |
| `npm run vocab-doc` | Rewrites the generated part of `documents/vocabulary.md` (a test fails when it's stale) |
| `ARENA=1 A=hard B=normal N=20 npm test -- src/bot/arena` | Bot vs bot strength (`MS=100` thinks faster) |

## Checks

| Command | What it checks |
| ------- | -------------- |
| `npm test` | Every test (engine rules, bot, board, online, the skill check itself) |
| `npm run check-skills` | Every card's AUTO/ACT/CONT abilities (see Skill check) |
| `npm run typecheck` | `src/` only; scripts need a temporary tsconfig that includes them |

## Cards and Images

- `/add-card` skill (`.claude/skills/add-card/`): add a card or sleeve from an image the user placed in `.temp/`.
- `python tools/clean_images.py` (PyYAML, numpy, Pillow): raw scans in `.temp/` (one file per card in SOURCES, or a whole folder of wiki downloads in FOLDERS) → `content/images/<clan>/`, sleeves in
  `.temp/sleeves/` → `content/sleeves/` (listed in `SOURCES` / `SLEEVES`).
- `python tools/wiki_images.py "<Clan>"`: every grade 0–4 card image of a clan from the Fandom wiki, into
  `.temp/cards/<clan>/` (`--jp` for Japanese images, `--out` for another folder); cards it couldn't get are in `_failed.txt`.
- `python tools/wiki_text.py <card>...`: one card's Fandom wiki page (stats, printings, effect text), looked up by card
  code, image file name, or card name. For a reading in doubt while adding a card; the image wins.
- `npm run sync-defaults`: upload `content/` to Supabase after a card, deck or image changes.
