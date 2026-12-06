# Online Play and the Bot

## Online Play

`join_match` rolls the seed and first player in the database and stores both decks in the `matches` row; a trigger fills in
each deck's card data from `default_cards` (clients can't send their own), and each client checks the opponent's deck
against the deck rules and ends the match if it breaks them (a guest card whose key the host uses with different data,
after a `sync-defaults` between create and join, is renamed `<key>~2`). Each client runs the engine locally, so either
client can read the whole state (hands, deck order): online play is for friends, not strangers.
Actions go into `match_actions` with a `seq`; the other client gets them through Realtime (poll every 4 s as a fallback).
Host = engine `me`, guest = `bot`; the board shows the local side at the bottom. Rooms pair only on the same commit
(`NEXT_PUBLIC_BUILD_ID` from `next.config.ts`), so the dev server must be restarted after a commit. Rematches:
`ready_rematch` → `set_match_deck` → `start_match`.

## Bot

Plays the `bot` side; knows both decklists but not the deck order. Levels: Normal (rules only, `policy.ts`), Hard (rules +
plays options forward to the end of the turn with hidden information randomized), Nightmare (Hard + sees your hand),
Beta (= Nightmare; the only level players can pick for now). It doesn't ultimate stride or use G zone ACTs yet.
