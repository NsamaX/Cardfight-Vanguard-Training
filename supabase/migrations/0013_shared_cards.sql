-- Every player plays the default cards directly: decks name cards by key and the app reads them from default_cards, so a
-- card fixed by sync-defaults reaches everyone at once and no migration has to patch players' copies.
-- Also: no uploads by players (cards and sleeves are no longer edited in the app), decks readable by their owner only,
-- at most 30 replays per player, and online matches deleted a week after they were created.
-- Run once in Supabase Dashboard > SQL Editor, after 0012_bernard_vc_rc.sql

-- Defaults reach a player as decks only
create or replace function public.claim_defaults() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  got_decks text[];
begin
  -- Not synced yet: claim nothing, so the player still gets the set once it is uploaded
  if not exists (select 1 from public.default_decks) then return; end if;

  -- Lock the profile so two loads at once don't copy a deck twice
  select claimed_decks into got_decks from public.profiles where id = me for update;
  if not found then return; end if;

  insert into public.decks (owner, name, data)
  select me, d.name, d.data from public.default_decks d
  where not (d.id = any(got_decks))
  order by d.id;

  update public.profiles set
    defaults_claimed = true,
    claimed_decks = array(select distinct k from unnest(got_decks || array(select id from public.default_decks)) k)
  where id = me;
end;
$$;

drop table public.cards;
alter table public.profiles drop column claimed_cards;

-- Uploads: the bucket stays readable by URL; files already in players' folders stay where they are
drop policy "card-images: owner can list own folder" on storage.objects;
drop policy "card-images: upload to own folder only" on storage.objects;
drop policy "card-images: update own folder only" on storage.objects;
drop policy "card-images: delete own folder only" on storage.objects;
-- Sleeves a player uploaded before stay listed and usable
drop policy "sleeves: insert as self only" on public.sleeves;
drop policy "sleeves: owner can delete" on public.sleeves;

-- Online matches carry their own copy of both decks, so no one needs to read another player's decks
drop policy "decks: readable by any signed-in player" on public.decks;
create policy "decks: owner can read" on public.decks
  for select to authenticated using (owner = auth.uid());

-- Replays: the app lists the newest 30; an older one would only take up space, out of the player's reach
create function public.trim_replays() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.replays r
  where r.owner = new.owner
    and r.id not in (select x.id from public.replays x where x.owner = new.owner order by x.created_at desc limit 30);
  return null;
end;
$$;
create trigger replays_trim after insert on public.replays
  for each row execute function public.trim_replays();
-- Players who already have more than 30
delete from public.replays r
where r.id not in (select x.id from public.replays x where x.owner = r.owner order by x.created_at desc limit 30);

-- Matches: each new room clears out matches over a week old (their actions go with them)
create function public.purge_old_matches() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.matches where created_at < now() - interval '7 days';
  return null;
end;
$$;
create trigger matches_purge after insert on public.matches
  for each statement execute function public.purge_old_matches();
delete from public.matches where created_at < now() - interval '7 days';
