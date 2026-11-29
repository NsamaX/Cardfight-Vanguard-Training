-- Granblue card fixes from playtesting:
-- Ice Floe Swordsman, Nightsnow; Seven Seas Sage, Plegeton; Wight Legion Sailing Ship, Bad Bounty: ride from the drop zone as [Stand]
--   (the icon on the card), not [Rest]; the card text changes to match.
-- Witch Doctor of the Seven Seas, Raistutor: "your other cards" means other than the milled card (not-milled), not other than itself.
-- Flame Chef Dee: "choose one of your rear-guards" uses the own-rear-guard target (the old filter=rear-guard never matched).
-- John the Ghostie: "you may return this unit" is a choice (optional).
-- Fix players' copies that still have the old default code (only where it's exactly the old default, so a card the player edited isn't overwritten).
-- Run once in Supabase Dashboard > SQL Editor, after 0010_jotun_flap_angel.sql (and run npm run sync-defaults for default_cards).

update public.cards set
  data = jsonb_set(jsonb_set(data, '{abilities,1,effect}', '["ride(self, stand)"]'::jsonb),
                   '{text}', to_jsonb(replace(data->>'text', 'as [Rest].', 'as [Stand].'))),
  updated_at = now()
where key = 'FC02/022EN'
  and data->'abilities'->1->'effect' = '["ride(self, rest)"]'::jsonb;

update public.cards set
  data = jsonb_set(jsonb_set(data, '{abilities,0,effect}', '["ride(self, stand)"]'::jsonb),
                   '{text}', to_jsonb(replace(data->>'text', 'as [Rest].', 'as [Stand].'))),
  updated_at = now()
where key = 'G-FC02/043EN'
  and data->'abilities'->0->'effect' = '["ride(self, rest)"]'::jsonb;

update public.cards set
  data = jsonb_set(jsonb_set(data, '{abilities,1,effect}', '["to-G-faceup(self)", "ride(drop→VC, n≤1, filter=grade-3, stand)"]'::jsonb),
                   '{text}', to_jsonb(replace(data->>'text', 'as [Rest].', 'as [Stand].'))),
  updated_at = now()
where key = 'V-SS05/020EN'
  and data->'abilities'->1->'effect' = '["to-G-faceup(self)", "ride(drop→VC, n≤1, filter=grade-3, rest)"]'::jsonb;

update public.cards set
  data = jsonb_set(data, '{abilities,0,effect}', '["mill(1)", "call(drop→RC, n≤1, filter=same-grade-as-milled & not-milled, to=empty, if=milled(name(\"Seven Seas\"))≥1)", "retire(own, target=called, at=turn-end)"]'::jsonb),
  updated_at = now()
where key = 'G-BT08/091EN'
  and data->'abilities'->0->'effect' = '["mill(1)", "call(drop→RC, n≤1, filter=same-grade-as-milled & not-self, to=empty, if=milled(name(\"Seven Seas\"))≥1)", "retire(own, target=called, at=turn-end)"]'::jsonb;

update public.cards set
  data = jsonb_set(data, '{abilities,0,effect}', '["draw(1)", "power(+2000, own-rear-guard, until=turn-end)"]'::jsonb),
  updated_at = now()
where key = 'PR/0663'
  and data->'abilities'->0->'effect' = '["draw(1)", "power(+2000, own-unit, filter=rear-guard, until=turn-end)"]'::jsonb;

update public.cards set
  data = jsonb_set(data, '{abilities,0,optional}', 'true'::jsonb),
  updated_at = now()
where key = 'BT06/067EN'
  and data->'abilities'->0->>'timing' = 'attack-hit(boosted, target=VC, filter=Granblue)'
  and data->'abilities'->0->'optional' is null;
