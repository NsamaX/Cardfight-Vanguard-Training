# Cards

Folders: `content/cards/<nation>/<clan>/<g|normal|trigger>/` (a clan without a nation: `content/cards/<clan>/…`); its image
in the same folder under `content/images/` without the type folder. Format: copy an existing card file of the same type; `npm test` and `npm run check-cards` reject a wrong shape, an
unknown code, or text and codes with different numbers. `content/banlist.yaml`: cards that can't be put in a deck.

## Reading a card (settled rules)

- Read each image on its own, cropping and enlarging the text box and small icons. Doubts: [audit.md](audit.md).
- The code printed on the image wins over the raw file's name and the wiki.
- `name`, `race`, `clan`, `text` in English, verbatim from an English image. A Japanese-only card: the printed number
  (`PR/0663`), the English name from `wiki_text.py` if it has one, the text translated with library terms, `notes` says so.
- A reprint from another era (D-PV01, V-SS…): the image's stats and text, `notes` says which reprint.
- A clan field holding a nation (`United Sanctuary`): kept as printed, the card directly in `content/cards/<nation>/`, the nation
  mapped in `content/nations.yaml`.
- A card with an Imaginary Gift ability: on the ban list, `abilities: []`, text and stats kept.
- The same name and word-for-word text as a library card (another printing): add the number to that file's `ids`.

## Adding cards

- A whole clan: `tools/wiki_images.py`, then one set (code prefix) at a time. Don't edit or delete files in `.temp/`.
- No code fits a text: add one to `src/engine/vocab/` with a test. If it can't be done now, write the code the text needs
  anyway and say `Engine gap: …` in `notes`.
- A library card whose code changes: replace the old code everywhere (decks, ledgers, tests, the image file name).
- After `tools/clean_images.py`, look at the new images beside others: trimmed tight, no edge left, not tilted. A bad
  crop gets its four corners in `CORNERS`; don't change values that apply to every card.
- Add the card to the "Cards that act" column of [timing-g.md](../documents/timing-g.md). Not to the sample decks unless asked.
- After deploying, the user runs `npm run sync-defaults`; decks saved with old codes need those cards re-added (ask before
  touching anyone's data in Supabase).
