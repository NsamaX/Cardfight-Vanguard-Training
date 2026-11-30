-- Bernard the Ghostie: "when discarded for the cost of calling Diabolist of Solicitation, Negronora" checks the G guardian being
-- called (by=), not the discarded card itself (filter= never matched, so it never triggered).
-- Witch Doctor of the Abyss, Negromarl and Great Skipper, Supreme Solger need no data change: enter(VC/RC, self) now matches
-- in the engine; only their "engine gap" notes go.
-- Fix players' copies that still have the old default code (only where it's exactly the old default, so a card the player edited isn't overwritten).
-- Run once in Supabase Dashboard > SQL Editor, after 0011_granblue_fixes.sql (and run npm run sync-defaults for default_cards).

update public.cards set
  data = jsonb_set(data, '{abilities,0,timing}', to_jsonb('discarded(self, from=hand, as=g-guardian-cost, by=name("Diabolist of Solicitation, Negronora"))'::text)) - 'notes',
  updated_at = now()
where key = 'G-FC04/067EN'
  and data->'abilities'->0->>'timing' = 'discarded(self, from=hand, as=g-guardian-cost, filter=name("Diabolist of Solicitation, Negronora"))';

update public.cards set data = data - 'notes', updated_at = now()
where key in ('BT02/012EN', 'G-BT08/039EN') and data->>'notes' like '%Engine gap: enter(VC/RC, self)%';
