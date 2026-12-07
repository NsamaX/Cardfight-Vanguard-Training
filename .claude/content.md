# Content Files

| Folder                           | Contents |
| -------------------------------- | -------- |
| `content/cards/<clan>/g/`        | G units and G guardians |
| `content/cards/<clan>/normal/`   | Normal units, including non-trigger grade 0 |
| `content/cards/<clan>/trigger/`  | Trigger units |
| `content/decks/`                 | Default decks (the file name is the deck id) |
| `content/nations.yaml`           | Clans of each nation (ultimate stride needs the nations to match) |
| `content/banlist.yaml`           | Cards that can't be put in a deck (cards with an Imaginary Gift ability); their files keep text and stats, `abilities: []` |
| `content/images/<clan>/`         | Card images, 544×793 PNG, named by card code with `/` → `_`; not in git (uploaded by `sync-defaults` as WebP, backed up outside the repo) |
| `content/sleeves/`               | Sleeve images, 440×640 |

`<clan>` is the card's `clan` in lowercase with spaces → `-`. **Card code** = the first part of the first `ids` entry
(`"G-TD08/004EN"` → `G-TD08/004EN`, `"BT02/014EN RR"` → `BT02/014EN`). **Card fields:** `ids`, `name`, `format`, `type`, `trigger`, `grade`, `power`,
`shield`, `critical`, `skill`, `trigger_power`, `race`, `clan`, `abilities` (codes the engine runs: `kind`, `zone`,
`timing`, `cond`, `cost`, `effect`, optional `follows`), `text` (the real card text in Markdown, grouped by kind), `notes`.
**Deck fields:** `name`, `format`, `starter` (counted in `main`), `main` (50), `g_zone` (max 16), `sleeve`, `g_sleeve`, `cover`.
Add a card or sleeve from an image with the `/add-card` skill.
