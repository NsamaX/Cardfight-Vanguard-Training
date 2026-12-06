-- A match's card data comes from default_cards, not from the players' clients: whenever a deck goes into a match row
-- (create room, join, change deck before Start, rematch), the row's cards are rebuilt from the cards that deck names.
-- A client can't send a card with altered stats, and a deck naming a card the default set doesn't have is refused.
-- Whether the deck itself is legal (50 cards, copies, triggers, ...) is checked by the opponent's client (OnlineRoom).
-- Run once in Supabase Dashboard > SQL Editor, after 0014_profiles_private.sql

-- Each card as the app reads it: the card data plus its key and image path
create function public.deck_cards(p_deck jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  keys text[];
  missing text;
  out jsonb;
begin
  keys := array(
    select jsonb_object_keys(coalesce(p_deck -> 'main', '{}'::jsonb))
    union
    select jsonb_object_keys(coalesce(p_deck -> 'g_zone', '{}'::jsonb))
  );
  select k into missing from unnest(keys) k where not exists (select 1 from public.default_cards d where d.key = k) limit 1;
  if missing is not null then raise exception 'unknown card %', missing; end if;
  select coalesce(jsonb_agg(d.data || jsonb_build_object('key', d.key, 'image_path', d.image_path)), '[]'::jsonb) into out
  from public.default_cards d where d.key = any(keys);
  return out;
end;
$$;

create function public.fill_match_cards() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A deck that stays the same keeps its cards: whatever the update sent for them is ignored, and a sync-defaults during
  -- a game doesn't change the cards under the players
  if tg_op = 'INSERT' or new.host_deck is distinct from old.host_deck then
    new.host_cards := public.deck_cards(new.host_deck);
  else
    new.host_cards := old.host_cards;
  end if;
  if new.guest_deck is null then
    new.guest_cards := null;
  elsif tg_op = 'INSERT' or new.guest_deck is distinct from old.guest_deck then
    new.guest_cards := public.deck_cards(new.guest_deck);
  else
    new.guest_cards := old.guest_cards;
  end if;
  return new;
end;
$$;

create trigger matches_fill_cards before insert or update on public.matches
  for each row execute function public.fill_match_cards();
