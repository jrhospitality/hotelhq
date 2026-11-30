-- Front Desk Daily Briefing extras. Additive only: two new tables, RLS,
-- and grants. Nothing existing is changed or deleted.
--
-- HotelKey / arrivals reviewed in project clxvmtbmveusrbxacnxe before this
-- file was written (describe_tables + aggregate counts only):
--   hotelkey_live_reservation_activity — confirmation, dates, room_type,
--     rate_code, channel, status. No guest name and no loyalty / elite tier
--     (rate_code and channel were unused).
--   hotelkey_reservation_requests — room, confirmation, preference, remarks.
--     No loyalty tier. Used for open guest requests, not VIP arrivals.
--   hotelkey_live_room_status — room_number, ooo, oos, arrival_today.
--     Source for out-of-order rooms (room number only).
--   hotelkey_live_occupancy — hotel-level ooo count, no room list.
--   meeting_bookings / meeting_rooms — existing banquet events (group_name
--     is a company or group, not a guest).
--   shift_notes + shift_note_acks — existing shift notes.
--   shuttle_signups — existing shuttle runs.
--   guest_requests — in-app requests (empty at review time).
-- No HotelKey table stores an elite tier, an arriving-guest name, a group
-- rooming list, weather, or nearby events. Those rows are GM/AGM-entered
-- here. VIP rows may store only a display name, a room, and an elite tier.

create table if not exists public.fd_briefing_entries (
  id bigint generated always as identity primary key,
  hotel text not null references public.hotels (id),
  work_date date not null default ((pg_catalog.now() at time zone 'America/Chicago')::date),
  kind text not null,
  title text,
  room text,
  guest_label text,
  elite_tier text,
  note text,
  starts_at timestamptz,
  ends_at timestamptz,
  rooms_count integer,
  in_house boolean,
  source text not null default 'gm',
  created_by uuid references public.profiles (user_id),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  archived_at timestamptz,
  constraint fd_briefing_entries_kind_check
    check (kind in ('vip', 'group', 'meeting', 'event', 'weather')),
  constraint fd_briefing_entries_source_check
    check (source in ('gm', 'brief_page')),
  constraint fd_briefing_entries_vip_check
    check (
      kind <> 'vip'
      or (
        guest_label is not null and length(btrim(guest_label)) between 1 and 80
        and room is not null and length(btrim(room)) between 1 and 12
        and elite_tier is not null and length(btrim(elite_tier)) between 1 and 40
      )
    ),
  constraint fd_briefing_entries_rooms_check
    check (rooms_count is null or (rooms_count >= 0 and rooms_count <= 5000)),
  constraint fd_briefing_entries_text_check
    check (
      (title is null or length(title) <= 160)
      and (note is null or length(note) <= 500)
    )
);

comment on table public.fd_briefing_entries is
  'GM-editable Front Desk briefing rows: elite VIP arrivals (name + room + tier only), groups, meeting notes when no banquet booking exists, events, and weather. Soft-archived, never deleted.';

create index if not exists fd_briefing_entries_hotel_date_idx
  on public.fd_briefing_entries (hotel, work_date)
  where archived_at is null;

create unique index if not exists fd_briefing_weather_uniq
  on public.fd_briefing_entries (hotel, work_date)
  where kind = 'weather' and archived_at is null;

alter table public.fd_briefing_entries enable row level security;

create policy fd_briefing_entries_select on public.fd_briefing_entries
  for select to authenticated
  using (
    (select private.is_above())
    or hotel = any ((select private.my_hotels())::text[])
  );

create policy fd_briefing_entries_insert on public.fd_briefing_entries
  for insert to authenticated
  with check (
    (select private.is_above())
    or (select private.is_mgr_of(hotel))
  );

create policy fd_briefing_entries_update on public.fd_briefing_entries
  for update to authenticated
  using (
    (select private.is_above())
    or (select private.is_mgr_of(hotel))
  )
  with check (
    (select private.is_above())
    or (select private.is_mgr_of(hotel))
  );

revoke all on table public.fd_briefing_entries from public, anon, authenticated;
grant select, insert, update on table public.fd_briefing_entries to authenticated;

create table if not exists public.fd_briefing_acks (
  user_id uuid not null references public.profiles (user_id),
  hotel text not null references public.hotels (id),
  work_date date not null,
  item_key text not null,
  acknowledged_at timestamptz not null default pg_catalog.now(),
  primary key (user_id, hotel, work_date, item_key),
  constraint fd_briefing_acks_key_check
    check (length(btrim(item_key)) between 1 and 120)
);

comment on table public.fd_briefing_acks is
  'Per-person acknowledgments of Front Desk briefing items for one hotel and Chicago date. Own rows only.';

create index if not exists fd_briefing_acks_hotel_date_idx
  on public.fd_briefing_acks (hotel, work_date);

alter table public.fd_briefing_acks enable row level security;

create policy fd_briefing_acks_select on public.fd_briefing_acks
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and (
      (select private.is_above())
      or hotel = any ((select private.my_hotels())::text[])
    )
  );

create policy fd_briefing_acks_insert on public.fd_briefing_acks
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      (select private.is_above())
      or hotel = any ((select private.my_hotels())::text[])
    )
  );

revoke all on table public.fd_briefing_acks from public, anon, authenticated;
grant select, insert on table public.fd_briefing_acks to authenticated;
