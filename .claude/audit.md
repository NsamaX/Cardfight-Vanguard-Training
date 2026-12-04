# Clan Audit — from new cards to "every card plays as printed"

The process for bringing a clan (≤ ~200 cards) to 100%: every card's file matches its image, its codes say what its text
says, and the engine plays them, without breaking cards already done. Granblue is the pilot (state:
`.temp/memory/granblue-audit.md`). Items marked **(to build)** don't exist yet.

## Steps

### 1. All YAML first

- Images: `python tools/wiki_images.py "<Clan>"` downloads every grade 0–4 card of the clan from the Fandom wiki.
- Add every card with `/add-card` (image → YAML), codes included, even codes the engine doesn't know yet. Every card's
  image is read on its own, in full, and the file is checked against it (layers (a) and (b) of step 5) before the next
  card. A reading in doubt is looked up with `python tools/wiki_text.py <card>`; the image wins, and a disagreement
  goes to the user.
- `npm run check-cards`: the unknown codes are the engine work list for step 2.

### 2. Engine, one code at a time

- Each new or changed code: its `forms`/`text` in `engine/vocab/`, a test, `npm run vocab-doc`.
- After each change, pass the regression gate (step 3) before the next one.

### 3. Regression gate

Run after every engine change:

1. `npm run typecheck`, `npm test`.
2. `npm run check-skills`: 0 problems.
3. **Behavior snapshot (to build)**: check-skills records each case's outcome (stat values, card moves, questions asked)
   to a committed file. A change in the outcome of a card the ledger (step 6) marks as audited fails the gate until someone
   decides whether it was intended. First check that check-skills is deterministic run to run.
4. **Scenario tests (to build)**: sandbox scenarios get `actions:` and `expect:` (e.g. VC Power, a question offered or
   not, zone contents), and `npm test` replays every scenario in `content/scenarios/` (or wherever they end up).
   A scenario played by hand becomes permanent protection.

### 4. Tool checks and fixes

- `check-cards` (unknown codes, text vs code numbers), `check-skills`.
- A card bug: fix the YAML. The same kind of mistake on several cards: a new check in `src/cardcheck/` (or the validator).

### 5. Card-by-card review against the image (the 100% pass)

After the engine is stable for the clan (a later code change reopens the card). Batches of 20–30 cards. Per card:

- **(a) Image → file**: every stat (grade, Power, Shield, Critical, skill, trigger, race, clan, ids) and the text, including
  reminder text.
- **(b) Text → code**: every sentence has a code with the same numbers, targets ("other", "up to", "choose"), filters,
  conditions, costs, timings and durations; nothing in the code that the text doesn't say. Check each code's meaning in
  `documents/vocabulary.md` or the engine, not by its name. The second reader is the user.
- **(c) Play**: every ability check-skills lists as "not fully checked", and every ability whose result check-skills can't
  judge (amounts, which unit gets the bonus, optional vs forced), has a scenario test (step 3.4).
- Clear `notes` lines whose check is now done; keep notes that explain a deliberate choice.

### 6. Ledger (to build)

- One file per clan: per card, the layers done (a, b, c), the date, and a hash of the card's text and abilities at that time.
- `npm run audit-status` **(to build)**: per clan, cards done / not done; a card whose hash no longer matches counts as not
  done.

## Done for a clan

- Every card in the ledger with (a), (b), (c) and a matching hash.
- `check-cards`: only gaps the user accepted (listed in `KNOWN_GAPS`, `src/engine/vocab/vocab.test.ts`).
- `check-skills`: 0 problems; every "not fully checked" case has a scenario test.
- The clan's cards are in the behavior snapshot.

## Order

1. Build the behavior snapshot, scenario tests and ledger on Granblue.
2. Finish Granblue step 5.
3. Turn this file into an `/audit-clan` skill from what the pilot taught.
