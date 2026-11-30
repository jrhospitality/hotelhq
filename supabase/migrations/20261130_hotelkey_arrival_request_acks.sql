-- Arrival-day HotelKey reservation request cards and live acknowledgments.
-- Additive only. No table, column, or row is dropped or deleted.
--
-- Front desk should see one card per reservation for arrivals on the hotel's
-- local date (America/Chicago). Checkout or a departure before today hides
-- the card. The client merges identical remark text and hides booking
-- boilerplate. One acknowledgment covers every line on that reservation.
--
-- Select RLS already lets another person at the same hotel (or above-property)
-- read hotelkey_reservation_request_acks and guest_requests, so one
-- coworker can see another's acknowledgments. Realtime uses those same SELECT policies.
-- replica identity FULL is required so UPDATE events (guest_requests status
-- / ack_at) include hotel_id for the filter and for RLS.

create or replace function public.acknowledge_hotelkey_reservation(p_hotel text, p_reservation_id text, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_note text;
  v_name text;
  v_row record;
  v_acks jsonb := '[]'::jsonb;
  v_one jsonb;
  v_n integer := 0;
begin
  if (select auth.uid()) is null then
    raise exception 'not allowed';
  end if;
  if p_hotel is null or p_hotel not in ('MSPWE', 'MSPAM', 'MSPMS') then
    raise exception 'not found';
  end if;
  if p_reservation_id is null or p_reservation_id !~ '^[A-Za-z0-9_-]{1,80}$' then
    raise exception 'not found';
  end if;
  if not (
    (select private.is_above())
    or (
      (select private.my_role())::text in ('front_desk', 'gm', 'agm')
      and p_hotel = any ((select private.my_hotels())::text[])
    )
  ) then
    raise exception 'not allowed';
  end if;

  v_today := (pg_catalog.now() at time zone 'America/Chicago')::date;
  v_note := pg_catalog.left(pg_catalog.btrim(coalesce(p_note, '')), 500);
  select pg_catalog.left(coalesce(p.name, ''), 120)
    into v_name
    from public.profiles p
   where p.user_id = (select auth.uid())
   limit 1;

  for v_row in
    select q.id, q.hotel, q.content_hash
      from public.hotelkey_reservation_requests q
     where q.hotel = p_hotel
       and q.reservation_id = p_reservation_id
       and q.active is true
       and q.arrival = v_today
       and q.status is distinct from 'CHECKED_OUT'
       and (q.departure is null or q.departure >= v_today)
     order by q.id
  loop
    insert into public.hotelkey_reservation_request_acks (
      request_id, hotel, content_hash, acknowledged_by, acknowledged_name, note
    ) values (
      v_row.id, v_row.hotel, v_row.content_hash, (select auth.uid()), coalesce(v_name, ''), v_note
    )
    on conflict (request_id, content_hash) do update
      set note = case
        when public.hotelkey_reservation_request_acks.note = '' and excluded.note <> '' then excluded.note
        else public.hotelkey_reservation_request_acks.note
      end
    returning jsonb_build_object(
      'ok', true,
      'id', request_id,
      'request_id', request_id,
      'hotel', hotel,
      'content_hash', content_hash,
      'acknowledged_by', acknowledged_by,
      'acknowledged_name', acknowledged_name,
      'acknowledged_at', acknowledged_at,
      'note', note
    )
    into v_one;
    v_acks := v_acks || v_one;
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise exception 'not found';
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'hotel', p_hotel,
    'reservation_id', p_reservation_id,
    'acks', v_acks
  );
end;
$$;

comment on function public.acknowledge_hotelkey_reservation(text, text, text) is
  'Front desk, GM, AGM, and above-property acknowledge every active arrival-today line on one reservation. Existing ack rows are kept. A hash change needs a new call. Rows are never deleted.';

revoke all on function public.acknowledge_hotelkey_reservation(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.acknowledge_hotelkey_reservation(text, text, text) to authenticated;

alter table public.hotelkey_reservation_request_acks replica identity full;
alter table public.hotelkey_reservation_requests replica identity full;
alter table public.guest_requests replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'hotelkey_reservation_request_acks'
    ) then
      execute 'alter publication supabase_realtime add table public.hotelkey_reservation_request_acks';
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'hotelkey_reservation_requests'
    ) then
      execute 'alter publication supabase_realtime add table public.hotelkey_reservation_requests';
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'guest_requests'
    ) then
      execute 'alter publication supabase_realtime add table public.guest_requests';
    end if;
  end if;
end $$;
