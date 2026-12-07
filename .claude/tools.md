# Tools

Usage of every script is in its header (`scripts/*.ts`, `tools/*.py`); the scenario format is in `src/scenarios/build.ts`.

- `npm run gate` runs on every commit (`.githooks/pre-commit`, set by `npm install`) and on GitHub (`.github/workflows/ci.yml`):
  a failing commit shows the error then; fix it and commit again.
- `npm run sync-defaults` needs `SUPABASE_SECRET_KEY`: only the user runs it, after a card, deck, ban list or image change.
- `npm run typecheck` covers `src/` only.
- `npm run check-skills` checks that abilities run and the game stays playable, not that an effect's numbers match the
  text: that is `check-cards` and the scenario tests.
- The sandbox page (http://localhost:3000/?sandbox, dev server) shows the waiting question as the answering player sees it.
  Phone-size screenshot (audit layer d; 560 wide is still the phone layout, a narrower headless window gets cut off):
  `"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --hide-scrollbars --window-size=560,1000 --virtual-time-budget=20000 --screenshot=<file> "http://localhost:3000/?sandbox"`
- Online seat: rooms pair by commit hash, so don't commit during a game. Notes from past games: `.temp/playtest-notes.md`.
