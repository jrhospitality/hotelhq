-- Out-of-order room reasons. Additive only. Not applied by this change.
-- Review and run it when you are ready. Demo mode does not call this database.
--
-- New table, plus one nullable column on work_orders if it is missing.
-- No existing table, column, or row is dropped or deleted.
-- HotelKey still owns hotelkey_live_room_status. This table stores the reason
-- a room was marked out of order inside HotelHQ.
-- A reason is required. Other requires a note. The room number is stored as given.
-- GM and AGM read their own hotel. Corporate reads every hotel.
-- Staff at the hotel can save a reason when they mark a room out of order.
-- They cannot read the leader list. Nothing here deletes a row.
-- MSPWE starts on. Hampton (MSPAM) and SpringHill (MSPMS) start off.
-- The feature check keeps every feature named in 20261116 and adds ooo_rooms.

create schema if not exists private;

grant usage on schema private to authenticated;

alter table public.hotel_features drop constraint if exists hotel_features_feature_check;

alter table public.hotel_features add constraint hotel_features_feature_check
  check (feature in (
    'parking', 'sales_leads', 'greetings', 'guest_scores',
    'shuttle', 'meetings', 'winter', 'night_audit', 'guest_comments',
    'training', 'inspections', 'licenses',
    'fair_share', 'guest_messages',
    'ooo_rooms'
  ));

insert into public.hotel_features (hotel, feature, enabled)
values
  ('MSPWE', 'ooo_rooms', true),
  ('MSPAM', 'ooo_rooms', false),
  ('MSPMS', 'ooo_rooms', false)
on conflict (hotel, feature) do nothing;

create or replace function private.set_hotel_feature(
  p_hotel text,
  p_feature text,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not private.hotel_feature_is_corporate() then
    raise exception 'not allowed';
  end if;
  if p_hotel not in ('MSPWE', 'MSPAM', 'MSPMS') then
    raise exception 'unknown hotel';
  end if;
  if p_feature not in (
    'parking', 'sales_leads', 'greetings', 'guest_scores',
    'shuttle', 'meetings', 'winter', 'night_audit', 'guest_comments',
    'training', 'inspections', 'licenses',
    'fair_share', 'guest_messages',
    'ooo_rooms'
  ) then
    raise exception 'unknown feature';
  end if;
  insert into public.hotel_features (hotel, feature, enabled, updated_by, updated_at)
  values (p_hotel, p_feature, coalesce(p_enabled, true), (select auth.uid()), pg_catalog.now())
  on conflict (hotel, feature) do update
    set enabled = excluded.enabled,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;
end;
$$;

create table if not exists public.room_ooo (
  hotel_id text not null check (hotel_id in ('MSPWE', 'MSPAM', 'MSPMS')),
  room_number text not null check (room_number ~ '^[A-Za-z0-9-]{1,10}$'),
  reason text not null check (reason in ('maintenance', 'renovation', 'damage', 'pest', 'plumbing', 'hvac', 'other')),
  note text not null default '',
  since_at timestamptz not null,
  return_on date,
  cleared_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (hotel_id, room_number),
  constraint room_ooo_note_len check (char_length(note) <= 240),
  constraint room_ooo_other_note check (reason <> 'other' or char_length(btrim(note)) > 0)
);

comment on table public.room_ooo is
  'Why a room is out of order in HotelHQ. Room numbers come from the room board or HotelKey. Other requires a note. cleared_at is set when the room returns. Rows are not deleted.';

comment on column public.room_ooo.reason is
  'Required. maintenance, renovation, damage, pest, plumbing, hvac, or other.';

comment on column public.room_ooo.return_on is
  'Expected return date when someone entered one. Null when it is not known.';

create index if not exists room_ooo_hotel_idx
  on public.room_ooo (hotel_id, cleared_at);

alter table public.work_orders
  add column if not exists updated_at timestamptz;

comment on column public.work_orders.updated_at is
  'Last change to this work order. Null on rows saved before this column. The app does not copy created_at into it.';

alter table public.room_ooo enable row level security;

drop policy if exists room_ooo_select on public.room_ooo;
create policy room_ooo_select on public.room_ooo
  for select to authenticated
  using (
    (select private.is_above())
    or (
      hotel_id = (select private.my_hotel())
      and (select private.my_role())::text in ('gm', 'agm')
    )
  );

drop policy if exists room_ooo_insert on public.room_ooo;
create policy room_ooo_insert on public.room_ooo
  for insert to authenticated
  with check (
    (select private.is_above())
    or hotel_id = (select private.my_hotel())
  );

drop policy if exists room_ooo_update on public.room_ooo;
create policy room_ooo_update on public.room_ooo
  for update to authenticated
  using (
    (select private.is_above())
    or hotel_id = (select private.my_hotel())
  )
  with check (
    (select private.is_above())
    or hotel_id = (select private.my_hotel())
  );

revoke all on table public.room_ooo from public, anon;
grant select, insert, update on table public.room_ooo to authenticated;
