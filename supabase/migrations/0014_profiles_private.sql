-- A profile's display_name is the Google account's full name, so it is readable only by its owner and by players who
-- share a match with them (the app reads it only to show the opponent's name).
-- Run once in Supabase Dashboard > SQL Editor, after 0013_shared_cards.sql

drop policy "profiles: readable by any signed-in player" on public.profiles;
create policy "profiles: readable by self and opponents" on public.profiles
  for select to authenticated using (
    id = auth.uid()
    or exists (
      select 1 from public.matches m
      where (m.host = auth.uid() and m.guest = profiles.id) or (m.guest = auth.uid() and m.host = profiles.id)
    )
  );
