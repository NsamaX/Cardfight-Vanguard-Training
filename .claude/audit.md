# Clan Audit: every card plays as printed

For a clan (≤ ~200 cards): every card's file matches its image, its codes say what its text says, the engine plays them,
and their questions are easy to answer, without breaking cards already done. State per clan: `.temp/memory/<clan>-audit.md`
and `npm run audit-status -- <clan>`. Work through it without waiting on the user (see Doubts and questions).

## Doubts and questions

Decide by yourself; the user answers little or nothing.
1. Read the image first (crop and enlarge).
2. Can't read it (blurred word or number, an icon, a cut-off code): `python tools/wiki_text.py <card>`. The wiki fits
   what the image shows: use it, note "settled with the wiki" in the report.
3. Still unsure, or a choice the rules and [cards.md](cards.md) don't settle: take the most likely reading or the choice
   closest to the printed text, go on, and put it on the confirm-later list.
4. Truly stuck (nothing reasonable to go on with): skip that card or ability, go on with the rest.

At the end, one list for the user: the confirm-later items (what was read or chosen, and why) and the stuck ones. Record
each answer: a general rule in [cards.md](cards.md), a card's choice in its `notes`.

## Steps

1. **All YAML first:** add every card ([cards.md](cards.md)), codes included.
   `npm run check-cards`: the unknown codes are the engine work list.
2. **Engine, one code at a time:** its `forms`/`text` in `engine/vocab/`, a test, `npm run vocab-doc`; pass the gate (3)
   before the next.
3. **Regression gate:** `npm run gate` (typecheck, tests and scenarios, check-skills with 0 problems); every commit runs
   it (pre-commit hook) and so does CI on push.
4. **Per card, batches of 20–30**, after the engine is stable for the clan (a later code change reopens the card):
   - **(a) Image → file:** every stat (grade, Power, Shield, Critical, skill, trigger, race, clan, ids) and the text,
     including reminder text.
   - **(b) Text → code:** every sentence has a code with the same numbers, targets ("other", "up to", "choose"), filters,
     conditions, costs, timings and durations; nothing in the code that the text doesn't say. Check each code's meaning
     in vocabulary.md or the engine, not by its name. Doubts as above; no question to the user per card.
   - **(c) Play:** every ability check-skills lists as "not fully checked", and every ability whose result it can't judge
     (amounts, which unit, optional vs forced), has a scenario test in `content/scenarios/<clan>/` with the negative cases
     (condition not met, cost can't be paid).
   - **(d) UI:** each kind of question its abilities ask is screenshot once at phone size in the sandbox
     ([tools.md](tools.md)) and checked: the card it is about is visible, the question says what and for which card, the
     buttons are words in both languages, a "may" can be declined, a waiting ability can be found, nothing covers the
     board. A card whose questions are all of kinds already checked passes on that.
   - Clear `notes` lines whose check is done; keep notes that explain a deliberate choice.
5. **Ledger:** `npm run audit-status` (usage in its header); a changed card file counts as not done until marked again.
   Banned cards get (a) only.

## Done for a clan

- Every card except banned ones has (a), (b), (c), (d) with a matching hash.
- `check-cards`: no unknown codes and no number mismatches, or only gaps the user accepted (`KNOWN_GAPS`).
- `check-skills`: 0 problems; every "not fully checked" case has a scenario test.
- The confirm-later list is reported to the user.

**To build:** a behavior snapshot: check-skills records each case's outcome (stat values, card moves, questions asked) to
a committed file, and a change for an audited card fails the gate until someone decides it was intended (first check
that check-skills is deterministic run to run).
