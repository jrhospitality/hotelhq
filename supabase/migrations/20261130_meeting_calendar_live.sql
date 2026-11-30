-- Live meeting-room calendar: contact name, GM overlap override, staff view,
-- and a dedicated upsert used by the shared calendar. Additive only.
-- Does not seed room names. The GM (or corporate) adds rooms per hotel.
-- Cancelling stays a status change. No DELETE policy is added.

create or replace function private.meeting_can_calendar()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.is_above()
    or (
      (select auth.uid()) is not null
      and private.my_role() is not null
    ),
    false
  );
$$;

create or replace function private.meeting_can_edit()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.is_above()
    or private.my_role() in ('front_desk', 'agm', 'gm', 'above_property'),
    false
  );
$$;

create or replace function private.meeting_can_override()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.is_above() or private.my_role() in ('gm', 'above_property'), false);
$$;

alter table public.meeting_bookings
  add column if not exists contact_name text;

alter table public.meeting_bookings
  drop constraint if exists meeting_bookings_contact_name_check;

alter table public.meeting_bookings
  add constraint meeting_bookings_contact_name_check
  check (contact_name is null or char_length(btrim(contact_name)) between 1 and 80);

alter table public.meeting_bookings
  add column if not exists gm_override boolean not null default false;

alter table public.meeting_bookings
  add column if not exists gm_override_by uuid;

alter table public.meeting_bookings
  add column if not exists gm_override_at timestamptz;

comment on column public.meeting_bookings.contact_name is
  'Optional on-site contact. A company desk or role is preferred over a personal guest name.';
comment on column public.meeting_bookings.gm_override is
  'True when a GM or corporate user saved this booking over another hold on the same room.';

create or replace function private.meeting_upsert_booking(
  p_id bigint,
  p_hotel text,
  p_room_id bigint,
  p_status text,
  p_group_name text,
  p_contact text,
  p_phone text,
  p_starts timestamptz,
  p_ends timestamptz,
  p_setup_min integer,
  p_teardown_min integer,
  p_guaranteed integer,
  p_expected integer,
  p_style text,
  p_av_projector boolean,
  p_av_screen boolean,
  p_av_mic boolean,
  p_av_speaker boolean,
  p_av_flipchart boolean,
  p_wifi text,
  p_fb_coffee boolean,
  p_fb_breakfast boolean,
  p_fb_lunch boolean,
  p_fb_snacks boolean,
  p_dietary text,
  p_billing text,
  p_notes text,
  p_cleanup_assignee text,
  p_setup_enabled boolean,
  p_setup_lead_min integer,
  p_setup_assignee text,
  p_gm_override boolean
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_cap integer;
  v_styles text[];
  v_phone text;
  v_group text;
  v_contact text;
  v_billing text;
  v_old_start timestamptz;
  v_old_billing text;
  v_conflict boolean := false;
  v_override boolean := false;
begin
  if (select auth.uid()) is null or not private.meeting_can_edit() then
    raise exception 'not allowed';
  end if;
  if not private.meeting_hotel_ok(p_hotel) then
    raise exception 'unknown hotel';
  end if;
  if p_status not in ('tentative', 'definite', 'cancelled') then
    raise exception 'unknown status';
  end if;
  select r.capacity, r.styles into v_cap, v_styles
  from public.meeting_rooms r
  where r.id = p_room_id and r.hotel = p_hotel and r.active;
  if v_cap is null then
    raise exception 'unknown room';
  end if;
  if p_style is null or not (p_style = any (v_styles)) then
    raise exception 'style not allowed';
  end if;
  v_group := btrim(coalesce(p_group_name, ''));
  if char_length(v_group) < 2 or char_length(v_group) > 80 then
    raise exception 'name required';
  end if;
  v_contact := nullif(btrim(coalesce(p_contact, '')), '');
  if v_contact is not null and (char_length(v_contact) < 1 or char_length(v_contact) > 80) then
    raise exception 'contact';
  end if;
  if p_starts is null or p_ends is null or p_ends <= p_starts then
    raise exception 'time';
  end if;
  if coalesce(p_expected, 0) > v_cap or coalesce(p_guaranteed, 0) > v_cap then
    raise exception 'capacity';
  end if;
  v_phone := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), '');
  if v_phone is not null and char_length(v_phone) = 11 and left(v_phone, 1) = '1' then
    v_phone := substr(v_phone, 2);
  end if;
  if v_phone is not null and v_phone !~ '^[0-9]{10}$' then
    raise exception 'phone';
  end if;
  if p_status <> 'cancelled' then
    select exists (
      select 1
      from public.meeting_bookings o
      where o.room_id = p_room_id
        and o.status <> 'cancelled'
        and o.id is distinct from p_id
        and (o.starts_at - make_interval(mins => o.setup_min))
            < (p_ends + make_interval(mins => coalesce(p_teardown_min, 0)))
        and (p_starts - make_interval(mins => coalesce(p_setup_min, 0)))
            < (o.ends_at + make_interval(mins => o.teardown_min))
    ) into v_conflict;
  end if;
  if v_conflict then
    if coalesce(p_gm_override, false) and private.meeting_can_override() then
      v_override := true;
    else
      raise exception 'conflict';
    end if;
  end if;
  v_billing := nullif(btrim(coalesce(p_billing, '')), '');
  if p_id is not null then
    select b.starts_at, b.billing_notes into v_old_start, v_old_billing
    from public.meeting_bookings b
    where b.id = p_id and b.hotel = p_hotel;
    if v_old_start is null and not exists (
      select 1 from public.meeting_bookings b where b.id = p_id and b.hotel = p_hotel
    ) then
      raise exception 'unknown booking';
    end if;
  end if;
  if not private.meeting_can_bill() then
    v_billing := v_old_billing;
  end if;
  if p_id is null then
    insert into public.meeting_bookings (
      hotel, room_id, status, group_name, contact_name, onsite_phone, starts_at, ends_at,
      setup_min, teardown_min, guaranteed_count, expected_count, setup_style,
      av_projector, av_screen, av_mic, av_speaker, av_flipchart, wifi_code,
      fb_coffee, fb_breakfast, fb_lunch, fb_snacks, dietary_notes, billing_notes, special_notes,
      cleanup_assignee, setup_enabled, setup_lead_min, setup_assignee,
      gm_override, gm_override_by, gm_override_at, created_by
    ) values (
      p_hotel, p_room_id, p_status, v_group, v_contact, v_phone, p_starts, p_ends,
      coalesce(p_setup_min, 0), coalesce(p_teardown_min, 0), coalesce(p_guaranteed, 0), coalesce(p_expected, 0), p_style,
      coalesce(p_av_projector, false), coalesce(p_av_screen, false), coalesce(p_av_mic, false),
      coalesce(p_av_speaker, false), coalesce(p_av_flipchart, false), nullif(btrim(coalesce(p_wifi, '')), ''),
      coalesce(p_fb_coffee, false), coalesce(p_fb_breakfast, false), coalesce(p_fb_lunch, false), coalesce(p_fb_snacks, false),
      nullif(btrim(coalesce(p_dietary, '')), ''), v_billing, nullif(btrim(coalesce(p_notes, '')), ''),
      nullif(btrim(coalesce(p_cleanup_assignee, '')), ''), coalesce(p_setup_enabled, false), coalesce(p_setup_lead_min, 0),
      nullif(btrim(coalesce(p_setup_assignee, '')), ''),
      v_override,
      case when v_override then (select auth.uid()) else null end,
      case when v_override then pg_catalog.now() else null end,
      (select auth.uid())
    ) returning id into v_id;
    return v_id;
  end if;
  update public.meeting_bookings set
    room_id = p_room_id,
    status = p_status,
    group_name = v_group,
    contact_name = v_contact,
    onsite_phone = v_phone,
    starts_at = p_starts,
    ends_at = p_ends,
    setup_min = coalesce(p_setup_min, 0),
    teardown_min = coalesce(p_teardown_min, 0),
    guaranteed_count = coalesce(p_guaranteed, 0),
    expected_count = coalesce(p_expected, 0),
    setup_style = p_style,
    av_projector = coalesce(p_av_projector, false),
    av_screen = coalesce(p_av_screen, false),
    av_mic = coalesce(p_av_mic, false),
    av_speaker = coalesce(p_av_speaker, false),
    av_flipchart = coalesce(p_av_flipchart, false),
    wifi_code = nullif(btrim(coalesce(p_wifi, '')), ''),
    fb_coffee = coalesce(p_fb_coffee, false),
    fb_breakfast = coalesce(p_fb_breakfast, false),
    fb_lunch = coalesce(p_fb_lunch, false),
    fb_snacks = coalesce(p_fb_snacks, false),
    dietary_notes = nullif(btrim(coalesce(p_dietary, '')), ''),
    billing_notes = v_billing,
    special_notes = nullif(btrim(coalesce(p_notes, '')), ''),
    cleanup_assignee = nullif(btrim(coalesce(p_cleanup_assignee, '')), ''),
    setup_enabled = coalesce(p_setup_enabled, false),
    setup_lead_min = coalesce(p_setup_lead_min, 0),
    setup_assignee = nullif(btrim(coalesce(p_setup_assignee, '')), ''),
    gm_override = v_override,
    gm_override_by = case when v_override then (select auth.uid()) else null end,
    gm_override_at = case when v_override then pg_catalog.now() else null end,
    reminder_sent = case when p_starts is distinct from v_old_start then null else reminder_sent end,
    hour_alert_sent = case when p_starts is distinct from v_old_start then null else hour_alert_sent end,
    updated_at = pg_catalog.now()
  where id = p_id and hotel = p_hotel
  returning id into v_id;
  if v_id is null then
    raise exception 'unknown booking';
  end if;
  return v_id;
end;
$$;

create or replace function public.meeting_upsert_booking(
  p_id bigint,
  p_hotel text,
  p_room_id bigint,
  p_status text,
  p_group_name text,
  p_contact text,
  p_phone text,
  p_starts timestamptz,
  p_ends timestamptz,
  p_setup_min integer,
  p_teardown_min integer,
  p_guaranteed integer,
  p_expected integer,
  p_style text,
  p_av_projector boolean,
  p_av_screen boolean,
  p_av_mic boolean,
  p_av_speaker boolean,
  p_av_flipchart boolean,
  p_wifi text,
  p_fb_coffee boolean,
  p_fb_breakfast boolean,
  p_fb_lunch boolean,
  p_fb_snacks boolean,
  p_dietary text,
  p_billing text,
  p_notes text,
  p_cleanup_assignee text,
  p_setup_enabled boolean,
  p_setup_lead_min integer,
  p_setup_assignee text,
  p_gm_override boolean
)
returns bigint
language sql
security invoker
set search_path = ''
as $$
  select private.meeting_upsert_booking(
    p_id, p_hotel, p_room_id, p_status, p_group_name, p_contact, p_phone, p_starts, p_ends,
    p_setup_min, p_teardown_min, p_guaranteed, p_expected, p_style,
    p_av_projector, p_av_screen, p_av_mic, p_av_speaker, p_av_flipchart, p_wifi,
    p_fb_coffee, p_fb_breakfast, p_fb_lunch, p_fb_snacks, p_dietary, p_billing, p_notes,
    p_cleanup_assignee, p_setup_enabled, p_setup_lead_min, p_setup_assignee, p_gm_override
  );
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
  b.contact_name, b.gm_override, b.gm_override_at
from public.meeting_bookings b;

comment on view public.meeting_beo is
  'BEO for staff at the hotel. billing_notes is null unless the caller is AGM, GM, or corporate.';

revoke all on function private.meeting_can_override() from public, anon;
revoke all on function private.meeting_upsert_booking(bigint, text, bigint, text, text, text, text, timestamptz, timestamptz, integer, integer, integer, integer, text, boolean, boolean, boolean, boolean, boolean, text, boolean, boolean, boolean, boolean, text, text, text, text, boolean, integer, text, boolean) from public, anon;
revoke all on function public.meeting_upsert_booking(bigint, text, bigint, text, text, text, text, timestamptz, timestamptz, integer, integer, integer, integer, text, boolean, boolean, boolean, boolean, boolean, text, boolean, boolean, boolean, boolean, text, text, text, text, boolean, integer, text, boolean) from public, anon;

grant execute on function private.meeting_can_override() to authenticated;
grant execute on function private.meeting_upsert_booking(bigint, text, bigint, text, text, text, text, timestamptz, timestamptz, integer, integer, integer, integer, text, boolean, boolean, boolean, boolean, boolean, text, boolean, boolean, boolean, boolean, text, text, text, text, boolean, integer, text, boolean) to authenticated;
grant execute on function public.meeting_upsert_booking(bigint, text, bigint, text, text, text, text, timestamptz, timestamptz, integer, integer, integer, integer, text, boolean, boolean, boolean, boolean, boolean, text, boolean, boolean, boolean, boolean, text, text, text, text, boolean, integer, text, boolean) to authenticated;

grant select (
  id, hotel, room_id, status, group_name, contact_name, onsite_phone, starts_at, ends_at,
  setup_min, teardown_min, guaranteed_count, expected_count, setup_style,
  av_projector, av_screen, av_mic, av_speaker, av_flipchart, wifi_code,
  fb_coffee, fb_breakfast, fb_lunch, fb_snacks, dietary_notes, special_notes,
  cleanup_assignee, setup_enabled, setup_lead_min, setup_assignee,
  headcount_ok, av_ok, fb_ok, setup_ok,
  gm_override, gm_override_at,
  reminder_sent, hour_alert_sent, cleanup_task_id, setup_task_id,
  created_at, updated_at
) on public.meeting_bookings to authenticated;

grant select on table public.meeting_beo to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table only public.meeting_bookings;
    exception
      when duplicate_object then null;
      when undefined_table then null;
    end;
    begin
      alter publication supabase_realtime add table only public.meeting_rooms;
    exception
      when duplicate_object then null;
      when undefined_table then null;
    end;
    begin
      alter publication supabase_realtime add table only public.meeting_tasks;
    exception
      when duplicate_object then null;
      when undefined_table then null;
    end;
    begin
      alter publication supabase_realtime add table only public.meeting_settings;
    exception
      when duplicate_object then null;
      when undefined_table then null;
    end;
  end if;
end $$;
