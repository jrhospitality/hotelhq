-- Golden Valley (MSPWE) has one meeting room. A second insert is rejected.
-- This does not insert a room, a name, a capacity, or a setup style.
-- It does not change hotel_features, so Hampton and SpringHill stay as they are.
--
-- Room writes stay on public.meeting_save_room. That function is security
-- invoker and calls private.meeting_save_room, which is security definer and
-- owned by a role that bypasses row security. meeting_rooms keeps its SELECT
-- policy only. A direct INSERT from the client stays denied, so the GM checks
-- in the function are the only write path.
--
-- booked_by_name is the staff display name for meeting_bookings.created_by.
-- A null created_by, or a profile with no name, yields null. The calendar
-- then says the booker was not recorded. No phone number is added here.

create or replace function private.meeting_booker_name(p_booking bigint)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then null
    when not (
      (select private.is_above())
      or b.hotel = any ((select private.my_hotels())::text[])
    ) then null
    else (
      select nullif(btrim(coalesce(nullif(btrim(p.preferred_name), ''), nullif(btrim(p.name), ''))), '')
      from public.profiles p
      where p.user_id = b.created_by
      limit 1
    )
  end
  from public.meeting_bookings b
  where b.id = p_booking;
$$;

create or replace function private.meeting_save_room(
  p_id bigint,
  p_hotel text,
  p_name text,
  p_capacity integer,
  p_styles text[],
  p_active boolean
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_name text;
begin
  if (select auth.uid()) is null or not private.meeting_can_configure() then
    raise exception 'not allowed';
  end if;
  if not private.meeting_hotel_ok(p_hotel) then
    raise exception 'unknown hotel';
  end if;
  if p_id is null and p_hotel = 'MSPWE' and exists (
    select 1 from public.meeting_rooms r where r.hotel = 'MSPWE'
  ) then
    raise exception 'one room';
  end if;
  v_name := btrim(coalesce(p_name, ''));
  if char_length(v_name) < 2 or char_length(v_name) > 40 then
    raise exception 'name required';
  end if;
  if p_capacity is null or p_capacity < 1 or p_capacity > 500 then
    raise exception 'capacity out of range';
  end if;
  if p_styles is null or cardinality(p_styles) < 1
     or not (p_styles <@ array['theater', 'classroom', 'u_shape', 'boardroom', 'banquet', 'reception']::text[]) then
    raise exception 'style required';
  end if;
  if p_id is null then
    insert into public.meeting_rooms (hotel, name, capacity, styles, active)
    values (p_hotel, v_name, p_capacity, p_styles, coalesce(p_active, true))
    returning id into v_id;
    return v_id;
  end if;
  update public.meeting_rooms
    set name = v_name, capacity = p_capacity, styles = p_styles, active = coalesce(p_active, true)
    where id = p_id and hotel = p_hotel
    returning id into v_id;
  if v_id is null then
    raise exception 'unknown room';
  end if;
  return v_id;
end;
$$;

create or replace view public.meeting_beo
with (security_invoker = true) as
select
  b.id, b.hotel, b.room_id, b.status, b.group_name, b.onsite_phone,
  b.starts_at, b.ends_at, b.setup_min, b.teardown_min,
  b.guaranteed_count, b.expected_count, b.setup_style,
  b.av_projector, b.av_screen, b.av_mic, b.av_speaker, b.av_flipchart, b.wifi_code,
  b.fb_coffee, b.fb_breakfast, b.fb_lunch, b.fb_snacks, b.dietary_notes,
  private.meeting_billing(b.id) as billing_notes,
  b.special_notes, b.cleanup_assignee, b.setup_enabled, b.setup_lead_min, b.setup_assignee,
  b.headcount_ok, b.av_ok, b.fb_ok, b.setup_ok,
  b.reminder_sent, b.hour_alert_sent, b.cleanup_task_id, b.setup_task_id,
  b.created_at, b.updated_at,
  b.contact_name, b.gm_override, b.gm_override_at,
  private.meeting_booker_name(b.id) as booked_by_name
from public.meeting_bookings b;

comment on view public.meeting_beo is
  'BEO for staff at the hotel. billing_notes is null unless the caller is AGM, GM, or corporate. booked_by_name is the staff name for created_by, or null when that was not recorded.';

revoke all on function private.meeting_booker_name(bigint) from public, anon;
grant execute on function private.meeting_booker_name(bigint) to authenticated;

grant select on table public.meeting_beo to authenticated;
