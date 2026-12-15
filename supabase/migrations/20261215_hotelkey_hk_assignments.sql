-- Golden Valley (MSPWE) housekeeping assignments mirrored from HotelKey.
-- Additive only. Not applied by this change. Review and run it when you are ready.
-- New tables and functions only. No existing table, column, or row is dropped or deleted.
-- No PINs. No Hotel Effectiveness codes.
-- HotelKey itself stays read-only. This file never calls HotelKey.
-- The mini PC already GETs the housekeeping dashboard and posts the parsed
-- body to public.hotelkey_live_ingest. Assignment fields ride in p.hk_assignments.
-- Hampton (MSPAM) and SpringHill (MSPMS) may store rows if a feed sends them.
-- Only MSPWE is copied onto public.hk_assignments.

create table if not exists public.hotelkey_hk_assignments (
  hotel_id text not null check (hotel_id in ('MSPWE', 'MSPAM', 'MSPMS')),
  business_date date not null,
  room text not null check (room ~ '^[A-Za-z0-9-]{1,10}$'),
  hotelkey_user_id text,
  hotelkey_user_name text,
  sequence_no integer,
  service_code text check (service_code is null or service_code in ('CO', 'SO')),
  priority text not null default 'normal' check (priority in ('normal', 'priority', 'rush')),
  dnd boolean not null default false,
  denied_service boolean not null default false,
  fetched_at timestamptz not null default pg_catalog.now(),
  primary key (hotel_id, business_date, room),
  constraint hotelkey_hk_assignments_user_len check (
    hotelkey_user_id is null or char_length(hotelkey_user_id) between 1 and 80
  ),
  constraint hotelkey_hk_assignments_name_len check (
    hotelkey_user_name is null or char_length(hotelkey_user_name) <= 80
  )
);

comment on table public.hotelkey_hk_assignments is
  'One HotelKey housekeeping assignment per hotel, business date, and room. Refreshed by the read-only dashboard pull. Rows are updated, not deleted.';

comment on column public.hotelkey_hk_assignments.service_code is
  'CO checkout or SO stayover. Credits on the board stay 1 for VD/OOO and 0.5 for OD.';

comment on column public.hotelkey_hk_assignments.hotelkey_user_id is
  'HotelKey attendant id. Null when the room is unassigned. Not a HotelHQ staff id.';

create index if not exists hotelkey_hk_assignments_hotel_date_idx
  on public.hotelkey_hk_assignments (hotel_id, business_date);

-- Same shape as punch_user_map: an external id, a nullable HotelHQ staff id,
-- and who confirmed it. ignored means not housekeeping / do not link.
create table if not exists public.hotelkey_staff_map (
  hotel_id text not null check (hotel_id in ('MSPWE', 'MSPAM', 'MSPMS')),
  hotelkey_user_id text not null check (char_length(hotelkey_user_id) between 1 and 80),
  staff_id uuid,
  ignored boolean not null default false,
  confirmed_by uuid,
  confirmed_at timestamptz,
  primary key (hotel_id, hotelkey_user_id)
);

comment on table public.hotelkey_staff_map is
  'HotelKey attendant to HotelHQ staff, per hotel. staff_id null means not linked. ignored means an owner marked not housekeeping, and the link screen does not ask again.';

comment on column public.hotelkey_staff_map.ignored is
  'Per hotel. True: not housekeeping / do not link. The attendant is left off the link screen and off My Rooms.';

comment on column public.hotelkey_staff_map.staff_id is
  'HotelHQ profile. Null until a confident name match or a lead confirms. Cleared when ignored is true.';

create index if not exists hotelkey_staff_map_staff_idx
  on public.hotelkey_staff_map (hotel_id, staff_id);

create or replace function private.hotelkey_staff_map_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'hotelkey staff links cannot be deleted';
  end if;
  if tg_op = 'UPDATE' then
    new.hotel_id := old.hotel_id;
    new.hotelkey_user_id := old.hotelkey_user_id;
  end if;
  if new.ignored then
    new.staff_id := null;
  end if;
  if new.staff_id is not null and not exists (
    select 1
      from public.profiles p
     where p.user_id = new.staff_id
       and p.active is true
       and p.hotel_id = new.hotel_id
  ) then
    raise exception 'not allowed';
  end if;
  if new.confirmed_by is null then
    new.confirmed_by := (select auth.uid());
  end if;
  new.confirmed_at := pg_catalog.now();
  return new;
end;
$$;

comment on function private.hotelkey_staff_map_guard() is
  'Blocks deletes, keeps the hotel and HotelKey id fixed, clears staff when ignored, and checks the HotelHQ person works at that hotel.';

revoke all on function private.hotelkey_staff_map_guard() from public, anon, authenticated;

drop trigger if exists hotelkey_staff_map_guard on public.hotelkey_staff_map;
create trigger hotelkey_staff_map_guard
  before insert or update or delete on public.hotelkey_staff_map
  for each row execute function private.hotelkey_staff_map_guard();

alter table public.hotelkey_hk_assignments enable row level security;
alter table public.hotelkey_staff_map enable row level security;

drop policy if exists hotelkey_hk_assignments_select on public.hotelkey_hk_assignments;
create policy hotelkey_hk_assignments_select on public.hotelkey_hk_assignments
  for select to authenticated
  using (
    (select private.is_above())
    or hotel_id = (select private.my_hotel())
  );

drop policy if exists hotelkey_staff_map_select on public.hotelkey_staff_map;
create policy hotelkey_staff_map_select on public.hotelkey_staff_map
  for select to authenticated
  using (
    (select private.is_above())
    or hotel_id = (select private.my_hotel())
  );

drop policy if exists hotelkey_staff_map_insert on public.hotelkey_staff_map;
create policy hotelkey_staff_map_insert on public.hotelkey_staff_map
  for insert to authenticated
  with check (
    (select private.is_above())
    or (select private.is_mgr_of(hotel_id))
    or (
      hotel_id = (select private.my_hotel())
      and (select private.my_role()) = 'hk_lead'::public.app_role
    )
  );

drop policy if exists hotelkey_staff_map_update on public.hotelkey_staff_map;
create policy hotelkey_staff_map_update on public.hotelkey_staff_map
  for update to authenticated
  using (
    (select private.is_above())
    or (select private.is_mgr_of(hotel_id))
    or (
      hotel_id = (select private.my_hotel())
      and (select private.my_role()) = 'hk_lead'::public.app_role
    )
  )
  with check (
    (select private.is_above())
    or (select private.is_mgr_of(hotel_id))
    or (
      hotel_id = (select private.my_hotel())
      and (select private.my_role()) = 'hk_lead'::public.app_role
    )
  );

revoke all on table public.hotelkey_hk_assignments from public, anon, authenticated;
grant select on table public.hotelkey_hk_assignments to authenticated;

revoke all on table public.hotelkey_staff_map from public, anon, authenticated;
grant select, insert, update on table public.hotelkey_staff_map to authenticated;

-- Copy today's MSPWE rows onto the board. Other hotels return without writing.
-- Mapped attendants get assignee, clean_type, and credits. HotelKey wins on
-- assignee, clean type, credits, and priority. Start and finish stay put.
-- Unmapped and ignored attendants do not get a staff assignee, so My Rooms
-- does not show those rooms.
create or replace function private.hotelkey_hk_apply_board(p_hotel text, p_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.hotelkey_hk_assignments%rowtype;
  v_staff uuid;
  v_ignored boolean;
  v_status text;
  v_credits numeric;
  v_clean text;
  v_has_credits boolean;
  v_exists boolean;
  v_linked int := 0;
  v_unlinked int := 0;
  v_ignored_n int := 0;
begin
  if p_hotel is distinct from 'MSPWE' or p_date is null then
    return jsonb_build_object('synced', 0, 'skipped', true);
  end if;

  select exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'hk_assignments'
       and column_name = 'credits'
  ) into v_has_credits;

  for v_row in
    select *
      from public.hotelkey_hk_assignments a
     where a.hotel_id = p_hotel
       and a.business_date = p_date
  loop
    v_staff := null;
    v_ignored := false;
    if v_row.hotelkey_user_id is not null then
      select m.staff_id, m.ignored
        into v_staff, v_ignored
        from public.hotelkey_staff_map m
       where m.hotel_id = p_hotel
         and m.hotelkey_user_id = v_row.hotelkey_user_id;
      if not found then
        v_staff := null;
        v_ignored := false;
      end if;
    end if;

    v_status := null;
    select r.hk_status into v_status
      from public.rooms r
     where r.hotel_id = p_hotel
       and r.room_number = v_row.room
     limit 1;

    v_clean := v_row.service_code;
    v_credits := case
      when v_status in ('VD', 'OOO') then 1
      when v_status = 'OD' then 0.5
      when v_clean = 'CO' then 1
      when v_clean = 'SO' then 0.5
      else 0.5
    end;

    select exists (
      select 1
        from public.hk_assignments b
       where b.hotel_id = p_hotel
         and b.work_date = p_date
         and b.room_number = v_row.room
    ) into v_exists;

    if v_ignored or v_staff is null or v_row.hotelkey_user_id is null then
      if v_ignored then
        v_ignored_n := v_ignored_n + 1;
      elsif v_row.hotelkey_user_id is not null then
        v_unlinked := v_unlinked + 1;
      end if;
      if v_exists then
        if v_has_credits then
          update public.hk_assignments a
             set assignee = null,
                 clean_type = v_clean,
                 priority = v_row.priority,
                 credits = v_credits
           where a.ctid = (
             select b.ctid
               from public.hk_assignments b
              where b.hotel_id = p_hotel
                and b.work_date = p_date
                and b.room_number = v_row.room
              order by b.created_at desc nulls last
              limit 1
           );
        else
          update public.hk_assignments a
             set assignee = null,
                 clean_type = v_clean,
                 priority = v_row.priority
           where a.ctid = (
             select b.ctid
               from public.hk_assignments b
              where b.hotel_id = p_hotel
                and b.work_date = p_date
                and b.room_number = v_row.room
              order by b.created_at desc nulls last
              limit 1
           );
        end if;
      end if;
    else
      v_linked := v_linked + 1;
      if v_exists then
        if v_has_credits then
          update public.hk_assignments a
             set assignee = v_staff,
                 clean_type = v_clean,
                 priority = v_row.priority,
                 credits = v_credits
           where a.ctid = (
             select b.ctid
               from public.hk_assignments b
              where b.hotel_id = p_hotel
                and b.work_date = p_date
                and b.room_number = v_row.room
              order by b.created_at desc nulls last
              limit 1
           );
        else
          update public.hk_assignments a
             set assignee = v_staff,
                 clean_type = v_clean,
                 priority = v_row.priority
           where a.ctid = (
             select b.ctid
               from public.hk_assignments b
              where b.hotel_id = p_hotel
                and b.work_date = p_date
                and b.room_number = v_row.room
              order by b.created_at desc nulls last
              limit 1
           );
        end if;
      elsif v_has_credits then
        insert into public.hk_assignments (
          hotel_id, department, work_date, room_number, status, clean_type, priority, assignee, credits
        ) values (
          p_hotel, 'housekeeping', p_date, v_row.room, 'assigned', v_clean, v_row.priority, v_staff, v_credits
        );
      else
        insert into public.hk_assignments (
          hotel_id, department, work_date, room_number, status, clean_type, priority, assignee
        ) values (
          p_hotel, 'housekeeping', p_date, v_row.room, 'assigned', v_clean, v_row.priority, v_staff
        );
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'synced', v_linked,
    'unlinked', v_unlinked,
    'ignored', v_ignored_n,
    'hotel', p_hotel
  );
end;
$$;

comment on function private.hotelkey_hk_apply_board(text, date) is
  'Refreshes MSPWE hk_assignments from HotelKey for one date. Other hotels are skipped. Does not delete rows.';

revoke all on function private.hotelkey_hk_apply_board(text, date) from public, anon, authenticated, service_role;

create or replace function public.hotelkey_hk_sync_board(p_hotel text, p_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_date date;
begin
  if (select auth.uid()) is null then
    raise exception 'not allowed';
  end if;
  if p_hotel is distinct from 'MSPWE' then
    return jsonb_build_object('synced', 0, 'skipped', true);
  end if;
  if not (
    (select private.is_above())
    or (select private.is_mgr_of(p_hotel))
    or (
      (select private.my_hotel()) = p_hotel
      and (select private.my_role()) = 'hk_lead'::public.app_role
    )
  ) then
    raise exception 'not allowed';
  end if;
  v_date := coalesce(p_date, (pg_catalog.now() at time zone 'America/Chicago')::date);
  return private.hotelkey_hk_apply_board(p_hotel, v_date);
end;
$$;

comment on function public.hotelkey_hk_sync_board(text, date) is
  'Lead, GM, AGM, or corporate refresh of today''s Golden Valley board from HotelKey. Hampton and SpringHill are skipped.';

revoke all on function public.hotelkey_hk_sync_board(text, date) from public, anon;
grant execute on function public.hotelkey_hk_sync_board(text, date) to authenticated;

-- Store p.hk_assignments for the device-token hotel, then mirror MSPWE.
-- Omit the key to leave stored rows unchanged. An array is the full set for that date.
-- Rooms left out are kept and marked unassigned. Nothing is deleted.
create or replace function private.hotelkey_live_save_hk_assignments(p_token text, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hotel text;
  v_now timestamptz := pg_catalog.now();
  v_date date;
  v_r jsonb;
  v_room text;
  v_user text;
  v_name text;
  v_service text;
  v_pri text;
  v_seq integer;
  v_count int := 0;
  v_seen text[] := '{}';
  v_applied jsonb := '{}'::jsonb;
begin
  select t.hotel_id into v_hotel
    from private.hotelkey_live_tokens t
   where t.token_sha256 = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
     and t.revoked_at is null;
  if v_hotel is null then
    raise exception 'not allowed';
  end if;
  if coalesce(p ->> 'hotel', v_hotel) <> v_hotel then
    raise exception 'hotel mismatch';
  end if;
  if jsonb_typeof(p -> 'hk_assignments') is distinct from 'array' then
    return jsonb_build_object('hk_assignments', 0);
  end if;
  if coalesce(p ->> 'status', 'ok') is distinct from 'ok' then
    return jsonb_build_object('hk_assignments', 0, 'hk_skipped', 'status');
  end if;
  if jsonb_array_length(p -> 'hk_assignments') > 400 then
    raise exception 'too many housekeeping assignments';
  end if;

  if coalesce(p ->> 'hk_business_date', '') ~ '^\d{4}-\d{2}-\d{2}$' then
    v_date := (p ->> 'hk_business_date')::date;
  elsif jsonb_typeof(p -> 'occupancy') = 'object'
    and coalesce(p -> 'occupancy' ->> 'business_date', '') ~ '^\d{4}-\d{2}-\d{2}$' then
    v_date := (p -> 'occupancy' ->> 'business_date')::date;
  else
    v_date := (v_now at time zone 'America/Chicago')::date;
  end if;

  for v_r in select * from jsonb_array_elements(p -> 'hk_assignments') loop
    v_room := v_r ->> 'room';
    continue when v_room is null or v_room !~ '^[A-Za-z0-9-]{1,10}$';
    continue when v_room = any (v_seen);
    v_seen := v_seen || v_room;
    v_user := nullif(left(btrim(coalesce(v_r ->> 'hotelkey_user_id', '')), 80), '');
    if v_user is not null and v_user !~ '^[A-Za-z0-9_.:-]{1,80}$' then
      v_user := null;
    end if;
    v_name := nullif(left(regexp_replace(coalesce(v_r ->> 'hotelkey_user_name', ''), '[[:cntrl:]]', ' ', 'g'), 80), '');
    v_service := case upper(left(coalesce(v_r ->> 'service_code', ''), 8))
      when 'CO' then 'CO'
      when 'SO' then 'SO'
      else null
    end;
    v_pri := case lower(left(coalesce(v_r ->> 'priority', 'normal'), 20))
      when 'rush' then 'rush'
      when 'priority' then 'priority'
      else 'normal'
    end;
    begin
      v_seq := (v_r ->> 'sequence_no')::integer;
    exception when others then
      v_seq := null;
    end;
    insert into public.hotelkey_hk_assignments as a (
      hotel_id, business_date, room, hotelkey_user_id, hotelkey_user_name,
      sequence_no, service_code, priority, dnd, denied_service, fetched_at
    ) values (
      v_hotel, v_date, v_room, v_user, v_name,
      v_seq, v_service, v_pri,
      lower(coalesce(v_r ->> 'dnd', '')) in ('true', 't', '1'),
      lower(coalesce(v_r ->> 'denied_service', '')) in ('true', 't', '1'),
      v_now
    )
    on conflict (hotel_id, business_date, room) do update set
      hotelkey_user_id = excluded.hotelkey_user_id,
      hotelkey_user_name = excluded.hotelkey_user_name,
      sequence_no = excluded.sequence_no,
      service_code = excluded.service_code,
      priority = excluded.priority,
      dnd = excluded.dnd,
      denied_service = excluded.denied_service,
      fetched_at = excluded.fetched_at;
    v_count := v_count + 1;
  end loop;

  -- A non-empty payload that produced no valid rooms does not clear the day.
  if v_count > 0 or jsonb_array_length(p -> 'hk_assignments') = 0 then
    update public.hotelkey_hk_assignments a
       set hotelkey_user_id = null,
           hotelkey_user_name = null,
           sequence_no = null,
           service_code = null,
           priority = 'normal',
           dnd = false,
           denied_service = false,
           fetched_at = v_now
     where a.hotel_id = v_hotel
       and a.business_date = v_date
       and not (a.room = any (v_seen));
  end if;

  if v_hotel = 'MSPWE' then
    v_applied := private.hotelkey_hk_apply_board(v_hotel, v_date);
  else
    v_applied := jsonb_build_object('synced', 0, 'skipped', true);
  end if;

  return jsonb_build_object('hk_assignments', v_count) || v_applied;
end;
$$;

comment on function private.hotelkey_live_save_hk_assignments(text, jsonb) is
  'Upserts HotelKey assignment rows from a device-token pull. MSPWE is copied onto the board. Nothing is deleted. HotelKey is not called.';

revoke all on function private.hotelkey_live_save_hk_assignments(text, jsonb) from public, anon, authenticated, service_role;

create or replace function public.hotelkey_live_ingest(p_token text, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base jsonb;
  v_hk jsonb;
begin
  v_base := private.hotelkey_live_ingest(p_token, p);
  v_hk := private.hotelkey_live_save_hk_assignments(p_token, p);
  return v_base || v_hk;
end;
$$;

revoke all on function public.hotelkey_live_ingest(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hotelkey_live_ingest(text, jsonb) to anon, authenticated;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
    grant execute on function public.hotelkey_live_ingest(text, jsonb) to service_role;
  end if;
end $$;
