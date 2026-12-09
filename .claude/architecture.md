# Architecture

- The engine is pure: `apply(db, state, player, action)` returns a new state plus events and randomizes only from the seed.
  Undo, replays, the bot, online play and the sandbox all rely on it. It emits text as `Msg` keys.
- Card abilities are data: codes in the card files, declared in `src/engine/vocab/` and run by `engine/abilities.ts`
  (AUTO/ACT) and `engine/cont.ts` (CONT).

| Not obvious from the name | |
| --- | --- |
| `src/cardcheck/` | The skill check behind `npm run check-skills` and `check-cards` |
| `src/scenarios/` | Scenario files → a board (shared with the sandbox) and their `play:` steps checked |
| `.temp/` | Git-ignored: raw scans, `memory/` (project notes), sandbox scenarios and state, check reports |

## Online play

Each client runs the engine locally and can read the whole state (hands, deck order): for friends, not strangers. The
database (`join_match`) rolls the seed and fills each deck's card data from `default_cards`; actions go through
`match_actions` (Realtime, polling as fallback). Rooms pair only on the same commit, so the dev server must be restarted
after a commit.

## Bot

Every level uses rules (`policy.ts`) + search to the end of the turn + memory of revealed cards; none sees your hand or the
deck order. Normal guesses your decklist (its own deck's shape + cards it has seen); Hard knows it; Nightmare = Hard + luck on
its checks (`engine/luck.ts`, set by createGame's `luck`, so replays rebuild it); players can only pick Beta (= Hard). It plays basic legal moves only: no combo knowledge,
no ultimate stride, no G zone ACTs.
