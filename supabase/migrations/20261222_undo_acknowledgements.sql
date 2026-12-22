-- Bring an acknowledgement back to the open list.
-- Additive. Does not remove any table, does not change a PIN, and does not
-- delete a guest request, a checklist notice, or a work order.
--
-- What each undo does:
--   checklist_overdue_notices     clear acknowledged_at and acknowledged_by
--   work_order_close_acks         delete the acknowledgement row
--   guest_review_prompt_acks      delete the acknowledgement row
--   hotelkey_reservation_request_acks
--                                 delete acknowledgement rows for the current
--                                 text only. The request lines stay.
--   fd_briefing_acks              the owner may delete their own row
--   shift_note_acks               the owner may delete their own note key
--   notifications                 clear acknowledged_at when that column exists
--
-- pin_reset_requests is not here. acknowledged_at on that table means
-- reset_staff_pin already changed the PIN. The screen says so and does
-- not offer Undo.

create or replace function public.undo_mspwe_missed_checklist(p_assignment_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $undo$
begin
  if (select auth.uid()) is null or not (select private.is_mgr_of('MSPWE')) then
    raise exception 'not allowed';
  end if;
  update public.checklist_overdue_notices
    set acknowledged_at = null,
        acknowledged_by = null
    where assignment_id = p_assignment_id
      and hotel_id = 'MSPWE'
      and acknowledged_at is not null;
end
$undo$;

comment on function public.undo_mspwe_missed_checklist(bigint) is
  'MSPWE GM, AGM, or JR Corporate clears one missed-checklist acknowledgement so it returns to the Daily Briefing. The notice row stays.';

revoke all on function public.undo_mspwe_missed_checklist(bigint) from public, anon;
grant execute on function public.undo_mspwe_missed_checklist(bigint) to authenticated;

create or replace function public.undo_work_order_close(p_work_order_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $undo$
declare
  v_hotel text;
begin
  if (select auth.uid()) is null or p_work_order_id is null then
    raise exception 'not allowed';
  end if;
  select w.hotel_id into v_hotel
  from public.work_orders w
  where w.id = p_work_order_id;
  if v_hotel is null or not (select private.is_mgr_of(v_hotel)) then
    raise exception 'not allowed';
  end if;
  delete from public.work_order_close_acks
  where work_order_id = p_work_order_id
    and hotel_id = v_hotel;
end
$undo$;

comment on function public.undo_work_order_close(bigint) is
  'GM, AGM, or Above Property removes the closed-work-order acknowledgement for their hotel. The work order itself is not changed.';

revoke all on function public.undo_work_order_close(bigint) from public, anon;
grant execute on function public.undo_work_order_close(bigint) to authenticated;

create or replace function public.undo_guest_review_prompt(p_source text, p_source_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $undo$
declare
  v_hotel text;
begin
  if (select auth.uid()) is null or p_source_id is null then
    raise exception 'not allowed';
  end if;
  if p_source = 'guest_surveys' then
    select s.hotel into v_hotel from public.guest_surveys s where s.id = p_source_id;
  elsif p_source = 'guest_reviews' then
    select r.hotel_id into v_hotel from public.guest_reviews r where r.id = p_source_id;
  else
    raise exception 'not allowed';
  end if;
  if v_hotel is null or not private.guest_review_prompt_leader(v_hotel) then
    raise exception 'not allowed';
  end if;
  delete from public.guest_review_prompt_acks
  where source = p_source
    and source_id = p_source_id
    and hotel = v_hotel;
end
$undo$;

comment on function public.undo_guest_review_prompt(text, bigint) is
  'GM or AGM removes one guest-review acknowledgement for their hotel. The comment is not stored here and is not deleted.';

revoke all on function public.undo_guest_review_prompt(text, bigint) from public, anon;
grant execute on function public.undo_guest_review_prompt(text, bigint) to authenticated;

create or replace function public.undo_hotelkey_reservation(p_hotel text, p_reservation_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $undo$
declare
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
  delete from public.hotelkey_reservation_request_acks a
  using public.hotelkey_reservation_requests q
  where a.request_id = q.id
    and a.content_hash = q.content_hash
    and q.hotel = p_hotel
    and q.reservation_id = p_reservation_id
    and q.active is true;
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'hotel', p_hotel,
    'reservation_id', p_reservation_id,
    'removed', v_n
  );
end
$undo$;

comment on function public.undo_hotelkey_reservation(text, text) is
  'Front desk, GM, AGM, and above-property remove acknowledgements for the current text of one reservation. Request lines stay. A later text change still needs its own acknowledgement.';

revoke all on function public.undo_hotelkey_reservation(text, text) from public, anon, authenticated, service_role;
grant execute on function public.undo_hotelkey_reservation(text, text) to authenticated;

drop policy if exists fd_briefing_acks_delete on public.fd_briefing_acks;
create policy fd_briefing_acks_delete on public.fd_briefing_acks
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    and (
      (select private.is_above())
      or hotel = any ((select private.my_hotels())::text[])
    )
  );

grant delete on table public.fd_briefing_acks to authenticated;

create or replace function public.undo_my_shift_note(p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $undo$
begin
  if (select auth.uid()) is null then
    raise exception 'not allowed';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9_-]{1,80}$' then
    return;
  end if;
  delete from public.shift_note_acks
  where user_id = (select auth.uid())
    and note_key = p_key;
end
$undo$;

comment on function public.undo_my_shift_note(text) is
  'The signed-in person marks one of their own shift notes unread. Other people''s rows stay.';

revoke all on function public.undo_my_shift_note(text) from public, anon;
grant execute on function public.undo_my_shift_note(text) to authenticated;

-- notifications was created outside this repo. Clear the acknowledgement
-- only when the table and acknowledged_at column are already there.
create or replace function public.undo_acknowledge_alert(alert_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $undo$
declare
  v_id text := pg_catalog.btrim(coalesce(alert_id, ''));
  v_sql text;
  v_n integer := 0;
  v_hotel text;
begin
  if (select auth.uid()) is null or v_id = '' then
    return false;
  end if;
  if pg_catalog.to_regclass('public.notifications') is null then
    return false;
  end if;
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'notifications'
      and column_name = 'acknowledged_at'
  ) then
    return false;
  end if;
  if not (
    (select private.is_above())
    or (select private.my_role())::text in ('gm', 'agm', 'front_desk', 'night_audit')
  ) then
    return false;
  end if;
  v_sql := 'update public.notifications set acknowledged_at = null';
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'notifications' and column_name = 'acknowledged_by'
  ) then
    v_sql := v_sql || ', acknowledged_by = null';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'notifications' and column_name = 'acknowledged_by_name'
  ) then
    v_sql := v_sql || ', acknowledged_by_name = null';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'notifications' and column_name = 'acknowledged_name'
  ) then
    v_sql := v_sql || ', acknowledged_name = null';
  end if;
  v_sql := v_sql || ' where id::text = $1 and acknowledged_at is not null';
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'notifications' and column_name = 'hotel'
  ) then
    v_hotel := 'hotel';
  elsif exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'notifications' and column_name = 'hotel_id'
  ) then
    v_hotel := 'hotel_id';
  end if;
  if v_hotel is not null then
    v_sql := v_sql || ' and (' || v_hotel || ' is null or (select private.is_above()) or '
      || v_hotel || ' = any ((select private.my_hotels())::text[]))';
  end if;
  execute v_sql using v_id;
  get diagnostics v_n = row_count;
  return v_n > 0;
end
$undo$;

comment on function public.undo_acknowledge_alert(text) is
  'Clears acknowledged_at on one notifications row the caller can see, when that column exists. Does nothing if the table is not present.';

revoke all on function public.undo_acknowledge_alert(text) from public, anon;
grant execute on function public.undo_acknowledge_alert(text) to authenticated;
