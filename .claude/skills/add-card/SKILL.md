---
name: add-card
description: Add a new card or sleeve to the default library from an image the user placed in .temp/ (or .temp/sleeves/). Use when the user asks to add a card or sleeve from a picture.
---

# Add a card or sleeve from an image

Follow the sections in order and finish with the report at the end.

This is step 1 of [audit.md](../../audit.md): every card file is written from its own image, read in full, so the file is
right from the start (layers (a) and (b) of audit step 5) instead of being compared with the wiki afterwards. The wiki is
only a second opinion for a reading in doubt (step 1).

Reference docs: the card file format in [README.md](../../../README.md#content-files), [vocabulary.md](../../../documents/vocabulary.md) (ability codes), [timing-g.md](../../../documents/timing-g.md) (timing), [rules-g.md](../../../documents/rules-g.md) (rules).

## What the user provides

| What | Where | File name |
|---|---|---|
| One raw card image | `.temp/` | Anything, e.g. `G-RC02-002EN-ZR.webp` |
| A whole clan (wiki downloads) | `.temp/cards/...` (from `python tools/wiki_images.py "<Clan>"`, or a folder the user names) | The wiki's file name: card code + rarity, e.g. `G-TD08-004EN.webp`, `BT02-026EN_R.webp`, `VGE_BT02-014EN.webp` |
| Raw sleeve image | `.temp/sleeves/` | Anything |

If the user doesn't name the file, look for files in `.temp/` not yet in `SOURCES` (and files in `.temp/sleeves/` not yet in `SLEEVES`) of `tools/clean_images.py`. If there are several, ask which ones to add.

Don't edit or delete files in `.temp/` unless the user asks: the script rebuilds images from them on each run.

### A whole clan

1. **Check it is complete:** `wiki_images.py` takes its card list from the clan's wiki page ("List of <clan> cards", Grade 0–4) and prints how many cards it found; the folder should hold that many images. Report the cards in its `_failed.txt` (no image downloaded) and duplicates (same card, different codes).
2. **Make the images first:** add `"<folder>": "<clan folder>"` to `FOLDERS` in `tools/clean_images.py` and run it (step 6). Every image is named by the code in its file name, so no card file is needed yet.
3. **Add the cards one set at a time** (e.g. G-TD08, then G-CHB03), commit after each set, and report each set before starting the next. Every card goes through steps 1–5 on its own image: no sheets of several cards, no field filled from the wiki, memory, or a similar card.
4. **Library cards already in the set:** change their `ids` to the English code and replace the old code everywhere it is referenced (`content/decks/`, `src/**/*.test.ts`, `scripts/`). Keep the abilities unless the English text differs.
5. **After the last set:** the user runs `npm run sync-defaults` (see Publish). Old card keys left in players' libraries and decks that reference them need cleaning in Supabase; ask before touching anyone's data.

---

## Part 1: Add a card

### Step 1: Read the card image

Open this card's image on its own and read every item below from it. Always crop and enlarge the text box (and any small icon or number) before reading it; a whole card at once is too small to be sure of costs, numbers and icons.

**A reading in doubt** (a blurred word or number, Soul Blast vs Soul Charge, a cut-off rarity): look the card up with
`python tools/wiki_text.py <card code, image file name, or card name>`, which prints the wiki's stats, printings and
effect text. The image wins:
- The wiki fits what the image shows: use it, and list the card in the report as "settled with the wiki".
- The wiki disagrees with what the image shows, shows another printing, or the image still can't tell: ask the user, and say what you read and what the wiki says. Don't guess.

| Data | Where on the card |
|---|---|
| Card number and rarity | Bottom left, e.g. `G-TD08/004EN` or `BT02/014EN RR` |
| Card name | Name bar at the bottom |
| Grade | Top left (G units and G guardians = 4) |
| Power / Critical | Bottom bar |
| Shield | Left bar (cards without a Shield bar, such as grade 3 and G units, omit it) |
| Skill icon | Under the grade (Boost, Intercept, Twin Drive, Triple Drive) |
| Trigger icon and the Power on it | Top right (Critical, Heal, Stand, Draw) |
| Race and clan | Bottom bar under the name |
| Ability text | Text box |

**Card language:** `name`, `race`, `clan`, and `text` are in English as on the EN card, and `ids` use the English card number printed on the image (ending in `EN`). Decks and images reference cards by that number.
- **English card image:** use the number, name, race, clan, and text from the image verbatim.
- **Other language (e.g. a Japanese-only promo):** translate the name and text with the same terminology as other library cards, use the printed number (e.g. `PR/0663`), and note in `notes` that it was translated from the Japanese card.
- **Reprint from another era (e.g. D-PV01, V-SS10):** use the stats and text printed on the image (e.g. Shield 15000, +10000 triggers), and note in `notes` which reprint the image is.
- **The clan field holds a nation** (Zeroth Dragons, e.g. `Magallanica`, `United Sanctuary`): keep it as printed, put the card in `content/cards/<nation>/g/`, and make sure `content/nations.yaml` maps that nation to the library's clans.

### Step 2: Check whether the card already exists

Search `content/cards/` for the name. If a card with the same name and word-for-word identical ability text exists (only a different printing), don't create a new file: add the number to that file's `ids` and explain why in `notes` (see `Tommy the Ghostie Brothers.yaml`). Then skip to step 6.

### Step 3: Create the card file

**Folder:** `content/cards/<clan>/<type>/`, where `<clan>` is the `clan` field in lowercase with spaces → `-` (e.g. `granblue`, `cray-elemental`, `genesis`)

| Type | Folder |
|---|---|
| G unit, G guardian | `content/cards/<clan>/g/` |
| Normal unit (including non-trigger grade 0) | `content/cards/<clan>/normal/` |
| Trigger unit | `content/cards/<clan>/trigger/` |

**File name:** the card name without `,` plus `.yaml`, e.g. `Undying Departed, Grenache` → `Undying Departed Grenache.yaml`

**Fields (in this order):**

```yaml
ids: ["BT02/014EN RR"]          # number + rarity as printed; the part before the space is the card code
name: "Gust Jinn"               # exactly as on the card, including ,
format: [G]
type: normal                    # normal | trigger | g-unit | g-guardian
trigger: critical               # triggers only: critical | heal | stand | draw
grade: 1
power: 6000                     # number / G units as the string "15000+" / G guardians have none
shield: 0                       # per the Shield bar; no bar = omit (treated as 0)
critical: 1
skill: boost                    # skill icon: boost | intercept | twin-drive | triple-drive (G guardians have none)
trigger_power: 5000             # triggers only: the Power on the trigger icon
race: "Demon"
clan: "Granblue"
abilities: [...]                # step 4
text: |                         # step 5
  ...
notes: |                        # optional
  ...
```

- If the rarity is cut off or there's a stamp, add it in parentheses in `ids`, e.g. `"BT02/026EN R (stamp)"`. If the file name's rarity differs from the card, follow the card.
- A card with no abilities gets `abilities: []` and no `text`.
- A sentence that does two things with "then, if …" inside a CONT is two CONT abilities with their own `cond` (a CONT effect has no `if=` per step); write the text as two lines too, so the text and abilities pair up (see `Clemmie the Ghostie.yaml`).

### Step 4: Write `abilities` (code the engine runs)

One entry per ability on the card, in card order, using only codes from [vocabulary.md](../../../documents/vocabulary.md).

```yaml
abilities:
  - kind: "AUTO"                # AUTO | ACT | CONT | STRIDE | ULTIMATE STRIDE | G GUARDIAN
    zone: "RC"                  # where it works: VC | RC | GC | VC/RC | hand | G zone | drop (omit = anywhere)
    timing: "enter(RC, self)"   # AUTO, STRIDE, G GUARDIAN only
    cond: ["GB(1)", "1/turn"]   # conditions
    cost: ["CB(1)"]             # costs
    effect: ["draw(1)"]         # effects, in resolution order
```

- **Keywords:** Hollow = AUTO `enter(RC, self)` + effect `["hollow(self)", "retire(self, at=turn-end, if=self-hollowed)"]`; Sentinel = CONT `["keyword(Sentinel)"]`; Forerunner = see `Undying Departed Grenache.yaml`; Cray Elemental cards = CONT `["all-clan(self)"]`.
- **Words inside codes are English, as on the card:** clan names in `filter=` and `vc-clan(...)` match the `clan` field, e.g. `Granblue`; words in `name("...")` match the card name, e.g. `name("Nightrose")`.
- **STRIDE / G GUARDIAN:** copy the pattern from a library card of the same type.
- **No undefined codes:** every code must be one the engine knows. [vocabulary.md](../../../documents/vocabulary.md) sections 1–8 are generated from the engine's registry (`src/engine/vocab/`), so they list exactly what runs. After writing the file, run `npm run check-cards`: it lists any unknown code, condition, filter, target, or amount.
- **A card text with no code yet:** unless the user asks for engine work, don't change the engine. Write the code the text needs anyway (a clear new name, e.g. `LB(4)`, `rest-own(1)`), so it is ready when the engine learns it, then:
  1. Say in the card's `notes` what is missing and what happens during play, starting with `Engine gap:` (e.g. "Engine gap: the cost rest-own doesn't exist yet, so the ACT can't be used.").
  2. Run `npm run check-cards` and copy its lines into `KNOWN_GAPS` in `src/engine/vocab/vocab.test.ts` (the test fails on any unlisted gap, and on a listed gap that is gone).
  3. A code the checker accepts but you aren't sure the engine runs as the card means (e.g. a `filter=` on a timing) gets a `Check that …` line in `notes`.
  During play an unknown code is skipped, an unknown cost can't be paid, and an unknown condition never holds. To support a code, add it to the registry in `src/engine/vocab/` (a filter, counter, condition, selector, timing, or op, with its `forms` and `text`; an op that moves cards also declares `causes` for `npm run chains`), run `npm run vocab-doc`, and add a test for the card.

### Step 5: Write `text` (what the player reads)

Copy the English text from the card verbatim. Group by kind in this order: ULTIMATE STRIDE, STRIDE, G GUARDIAN, AUTO, ACT, CONT (one heading per kind).

```markdown
### AUTO

- Hollow
- **Condition:** GB1 | **Timing:** When this unit is placed on (RC) from your drop zone | **Cost:** CB1
  - **Effect:** You may pay the cost. If you do, choose up to one of your opponent's rear-guards, and retire it.

### CONT

- Sentinel
```

- The main line starts with `- ` and has **Zone** / **Condition** / **Timing** / **Cost** only where the card has them, separated by ` | `.
- **Effect** goes on a sub-line indented 2 spaces.
- Keywords are a single line, e.g. `- Hollow`.
- Clan names use `<<Granblue>>` as printed.
- Card icons are written as text: circles in parentheses, e.g. `(RC)`; costs abbreviated, e.g. `CB1`, `SC1`.

### Step 5b: Check the file against the image

Before the next card, check the finished file against its image once more, as [audit.md](../../audit.md) step 5 does:
- **(a) Image → file:** grade, Power, Shield, Critical, skill, trigger and its Power, race, clan, `ids`, and the text sentence by sentence, including reminder text.
- **(b) Text → code:** every sentence has a code with the same numbers, targets ("other", "up to", "choose"), filters, conditions, costs, timings and durations, and the code says nothing the text doesn't. Check each code's meaning in [vocabulary.md](../../../documents/vocabulary.md), not by its name.

A difference found here is fixed before moving on.

### Step 6: Make the card image

1. Tell `tools/clean_images.py` about the raw image:
   - **One image:** add a line to `SOURCES`, alphabetically: `"file in .temp": "name in the card file"` (must match `name` exactly, or the script stops). The image is named after the card file's first `ids` code.
   - **A folder of wiki downloads:** add `"<folder in .temp>": "<clan folder>"` to `FOLDERS`. Every image in it (any depth) is named after the code in its file name (`G-BT08-S29EN-SP.webp` → `G-BT08_S29EN.png`); a file with no code in its name is skipped and reported.
2. Run `python tools/clean_images.py`. It trims the background, resizes to 544×793, evens out brightness and saturation with the other cards, rounds the corners, and saves `content/images/<clan>/<card code with / replaced by _>.png`. Entries with no raw file print "Skipped", which is normal; images already in `content/images/<clan>/` are kept.
3. **Always look at the result** next to other cards in `content/images/<clan>/` (several cards in one sheet): trimmed tight to the card, no white, grey, or black edge left, not tilted, colors not washed out or oversaturated.
4. **If the crop is off, fix it yourself, don't just report it:** a photo shot at an angle or a scan with a frame the automatic crop misses gets its four card corners in `CORNERS` (`"raw file name": [top-left, top-right, bottom-right, bottom-left]` in raw-image pixels). Find them by drawing a pixel grid over the raw image (and zooming into the edges), then rerun the script and look again; the card is straightened from those points. Don't change script values that apply to every card. Tell the user if the raw image itself is too small or blurry to give a good card.
5. `content/images/` is not in git (the app loads images from the Supabase bucket); remind the user to keep a backup of it.

### Step 7: Update the docs

- **[vocabulary.md](../../../documents/vocabulary.md):** run `npm run vocab-doc`; sections 1–8 (including the "Cards" columns) are generated from the card files. By hand: add a row to the section 9 table if the card causes or waits for an event that chains with other cards.
- **[timing-g.md](../../../documents/timing-g.md):** add the card name to the "Cards that act" column of the timings it acts at.
- Don't add the card to the sample deck unless the user asks.

### Step 8: Check

```
npm run typecheck
npm test
```

Both regenerate `src/data/content.json` from `content/` first, so a malformed YAML file fails here. Failures you will meet:
- `vocab.test.ts`: a gap missing from `KNOWN_GAPS` (step 4).
- `cardText.test.ts` (text round trip): every text line needs the `- **Zone:** …` / `  - **Effect:** …` shape or a single keyword line; a zoneless sentence such as "You may have up to sixteen …" is written as a keyword line (`- You may have …`).
- A test that names a card by its old code, or whose expected result changed because a card's stats changed (e.g. a reprint's Shield): update the test's data, keep what it checks.

### Step 9: Commit

Commit on `main` once the checks pass (for a whole clan, once per set). The message says what changed for the player, including which abilities don't work yet.

---

## Part 2: Add a sleeve

1. Add a line to `SLEEVES` in `tools/clean_images.py`: `"file in .temp/sleeves": "sleeve name"`. The name is lowercase English, no spaces, no extension, e.g. `"Sleeve_Nightrose_01.png": "nightrose"` (shown in the deck builder's sleeve list).
2. Run `python tools/clean_images.py`. It trims the background, resizes to 440×640 (cropping the overflow from the center, no stretching), and saves `content/sleeves/<name>.jpg`. Sleeves get no color adjustment or rounded corners.
3. Look at the result: no background or frame left, nothing important cropped.

---

## Publish to the app

The app reads the default set from Supabase, not from `content/`. Tell the user to run `npm run sync-defaults` (it needs `SUPABASE_SECRET_KEY` in `.env`, so only on their machine). Guests and new players get the whole set; players who already signed in get the new cards on their next load (cards they edited are kept).

## Report to the user

Cover all of these:
- Files created or changed, with paths
- Anything unreadable from the image, or translated; cards settled with `wiki_text.py` and what was read from it; questions still open for the user
- Ability codes the engine doesn't support yet, and what happens during play (they are in the card's `notes` and `KNOWN_GAPS`)
- The image check result (and any card you straightened with `CORNERS`), and the `npm run typecheck` / `npm test` results
- That `npm run sync-defaults` is needed to publish
