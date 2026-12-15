-- On duty / off duty for push. Additive only.
-- Does not drop a table, column, or row, and does not update existing
-- notification or schedule rows.
--
-- Opening the app during a published schedule_shifts window turns that
-- person on. About 30 minutes after that shift ends they go off, and one
-- duty_shift_ended notification lets them stay on. With no published shift,
-- on duty lasts at most 16 hours. The sweep does not turn anyone on.
-- Demo mode does not call this file.
--
-- private.call_send_push already posts inserts to the send-push Edge
-- Function. The insert trigger uses it once. queue_notification no longer
-- calls it a second time. Do not deploy pin-auth or sales-lead-email.

create table if not exists public.staff_duty (
  user_id uuid primary key references public.profiles (user_id) on delete cascade,
  hotel_id text not null references public.hotels (id),
  status text not null default 'off',
  on_at timestamptz,
  off_at timestamptz,
  off_reason text,
  stay_on boolean not null default false,
  stay_shift_end timestamptz,
  always_notify boolean not null default false,
  updated_at timestamptz not null default pg_catalog.now(),
  constraint staff_duty_status_check check (status in ('on', 'off')),
  constraint staff_duty_reason_check check (off_reason is null or off_reason in ('manual', 'shift_end', 'max_hours')),
  constraint staff_duty_hotel_check check (hotel_id in ('MSPWE', 'MSPAM', 'MSPMS'))
);

comment on table public.staff_duty is
  'One duty row per staff member. On during a published shift after they open the app, off 30 minutes after that shift ends, or 16 hours after going on when they have no published shift. always_notify is only for GM and AGM.';

create index if not exists staff_duty_hotel_on_idx
  on public.staff_duty (hotel_id)
  where status = 'on';

alter table public.staff_duty enable row level security;

drop policy if exists staff_duty_select on public.staff_duty;
create policy staff_duty_select on public.staff_duty
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_mgr_of(hotel_id))
    or (select private.is_above())
  );

revoke all on table public.staff_duty from public, anon, authenticated;
grant select on table public.staff_duty to authenticated;

create or replace function private.duty_hotel_ok(p_hotel text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $duty_hotel_ok$
  select p_hotel in ('MSPWE', 'MSPAM', 'MSPMS')
    and exists (
      select 1
      from public.profiles p
      where p.user_id = (select auth.uid())
        and p.active
        and (
          p.hotel_id is not distinct from p_hotel
          or (select private.is_above())
          or p_hotel = any ((select private.my_hotels())::text[])
        )
    )
$duty_hotel_ok$;

create or replace function private.duty_windows(p_user uuid, p_hotel text)
returns table (start_at timestamptz, end_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $duty_windows$
  select
    (s.shift_date + s.start_time) at time zone 'America/Chicago',
    case
      when s.end_time <= s.start_time
        then ((s.shift_date + 1) + s.end_time) at time zone 'America/Chicago'
      else (s.shift_date + s.end_time) at time zone 'America/Chicago'
    end
  from public.schedule_shifts s
  where s.employee = p_user
    and s.hotel_id = p_hotel
    and s.published
$duty_windows$;

create or replace function private.duty_deadline(
  p_user uuid,
  p_hotel text,
  p_on timestamptz,
  p_stay boolean,
  p_stay_end timestamptz,
  p_now timestamptz
)
returns table (deadline timestamptz, reason text, shift_end timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $duty_deadline$
declare
  v_count integer;
  v_cap timestamptz;
  v_end timestamptz;
begin
  v_cap := p_on + interval '16 hours';
  select count(*)::integer into v_count from private.duty_windows(p_user, p_hotel);
  if coalesce(v_count, 0) = 0 then
    deadline := v_cap;
    reason := 'max_hours';
    shift_end := null;
    return next;
    return;
  end if;
  select w.end_at into v_end
  from private.duty_windows(p_user, p_hotel) w
  where w.start_at <= p_on
    and p_on < w.end_at
    and not (p_stay and p_stay_end is not distinct from w.end_at)
  order by w.end_at desc
  limit 1;
  if v_end is not null then
    deadline := v_end + interval '30 minutes';
    reason := 'shift_end';
    shift_end := v_end;
    return next;
    return;
  end if;
  select w.end_at into v_end
  from private.duty_windows(p_user, p_hotel) w
  where w.start_at <= p_now
    and p_now < w.end_at
    and not (p_stay and p_stay_end is not distinct from w.end_at)
  order by w.end_at desc
  limit 1;
  if v_end is not null then
    deadline := v_end + interval '30 minutes';
    reason := 'shift_end';
    shift_end := v_end;
    return next;
    return;
  end if;
  deadline := v_cap;
  reason := 'max_hours';
  shift_end := null;
  return next;
end
$duty_deadline$;

create or replace function private.expire_user_duty(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $expire_user_duty$
declare
  r public.staff_duty;
  d record;
  v_id uuid;
begin
  select * into r from public.staff_duty where user_id = p_user for update;
  if not found or r.status <> 'on' or r.on_at is null then
    return null;
  end if;
  select * into d
  from private.duty_deadline(r.user_id, r.hotel_id, r.on_at, r.stay_on, r.stay_shift_end, pg_catalog.now());
  if d.deadline is null or pg_catalog.now() < d.deadline then
    return null;
  end if;
  update public.staff_duty
  set status = 'off',
      off_at = d.deadline,
      off_reason = d.reason,
      stay_on = false,
      updated_at = pg_catalog.now()
  where user_id = p_user
    and status = 'on'
  returning user_id into v_id;
  if v_id is null then
    return null;
  end if;
  if d.reason = 'shift_end' then
    insert into public.notifications (event, hotel_id, recipients, payload, pending_action, requires_ack, status)
    values (
      'duty_shift_ended',
      r.hotel_id,
      array[p_user],
      jsonb_build_object('user_id', p_user),
      'initial',
      false,
      'pending'
    );
  end if;
  return d.reason;
end
$expire_user_duty$;

create or replace function private.sweep_staff_duty()
returns void
language plpgsql
security definer
set search_path = ''
as $sweep_staff_duty$
declare
  r record;
begin
  for r in select user_id from public.staff_duty where status = 'on' and on_at is not null
  loop
    perform private.expire_user_duty(r.user_id);
  end loop;
end
$sweep_staff_duty$;

create or replace function private.duty_row(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $duty_row$
  select jsonb_build_object(
    'status', d.status,
    'hotel_id', d.hotel_id,
    'on_at', d.on_at,
    'off_at', d.off_at,
    'off_reason', d.off_reason,
    'stay_on', d.stay_on,
    'stay_shift_end', d.stay_shift_end,
    'always_notify', d.always_notify,
    'suggest', false,
    'scheduled_now', exists (
      select 1 from private.duty_windows(d.user_id, d.hotel_id) w
      where w.start_at <= pg_catalog.now() and pg_catalog.now() < w.end_at
    ),
    'turned_on', false
  )
  from public.staff_duty d
  where d.user_id = p_user
$duty_row$;

create or replace function public.sync_my_duty(p_hotel text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $sync_my_duty$
declare
  v_uid uuid := (select auth.uid());
  v_hotel text := p_hotel;
  r public.staff_duty;
  v_start timestamptz;
  v_end timestamptz;
  v_now timestamptz := pg_catalog.now();
  v_suggest boolean := false;
  v_turned boolean := false;
  v_body jsonb;
begin
  if v_uid is null or not private.duty_hotel_ok(v_hotel) then
    raise exception 'not allowed';
  end if;
  insert into public.staff_duty (user_id, hotel_id, status)
  values (v_uid, v_hotel, 'off')
  on conflict (user_id) do nothing;
  perform private.expire_user_duty(v_uid);
  select * into r from public.staff_duty where user_id = v_uid for update;
  if r.hotel_id is distinct from v_hotel and r.status <> 'on' then
    update public.staff_duty set hotel_id = v_hotel, updated_at = v_now where user_id = v_uid;
    select * into r from public.staff_duty where user_id = v_uid;
  end if;
  select w.start_at, w.end_at into v_start, v_end
  from private.duty_windows(v_uid, r.hotel_id) w
  where w.start_at <= v_now and v_now < w.end_at
  order by w.end_at desc
  limit 1;
  if v_end is not null and r.status <> 'on' then
    if r.off_reason = 'manual' and r.off_at >= v_start and r.off_at < v_end then
      v_suggest := true;
    else
      update public.staff_duty
      set status = 'on',
          hotel_id = r.hotel_id,
          on_at = v_now,
          off_at = null,
          off_reason = null,
          stay_on = false,
          stay_shift_end = null,
          updated_at = v_now
      where user_id = v_uid;
      v_turned := true;
    end if;
  end if;
  v_body := private.duty_row(v_uid);
  v_body := v_body || jsonb_build_object('suggest', v_suggest, 'turned_on', v_turned);
  return v_body;
end
$sync_my_duty$;

create or replace function public.set_my_duty(p_status text, p_hotel text, p_always boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $set_my_duty$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
  v_now timestamptz := pg_catalog.now();
  r public.staff_duty;
  v_end timestamptz;
  v_past boolean := false;
  v_always boolean;
begin
  if v_uid is null or p_status not in ('on', 'off') or not private.duty_hotel_ok(p_hotel) then
    raise exception 'not allowed';
  end if;
  select p.role::text into v_role from public.profiles p where p.user_id = v_uid and p.active;
  insert into public.staff_duty (user_id, hotel_id, status)
  values (v_uid, p_hotel, 'off')
  on conflict (user_id) do nothing;
  select * into r from public.staff_duty where user_id = v_uid for update;
  v_always := r.always_notify;
  if p_always is not null then
    v_always := p_always and v_role in ('gm', 'agm');
  end if;
  if p_status = r.status and p_status = 'on' and p_always is not null and r.hotel_id = p_hotel then
    update public.staff_duty
    set always_notify = v_always, updated_at = v_now
    where user_id = v_uid;
    return private.duty_row(v_uid);
  end if;
  if p_status = 'off' and r.status = 'off' then
    update public.staff_duty
    set always_notify = v_always, hotel_id = p_hotel, updated_at = v_now
    where user_id = v_uid;
    return private.duty_row(v_uid);
  end if;
  if p_status = 'off' then
    update public.staff_duty
    set status = 'off',
        hotel_id = p_hotel,
        off_at = v_now,
        off_reason = 'manual',
        stay_on = false,
        always_notify = v_always,
        updated_at = v_now
    where user_id = v_uid;
    return private.duty_row(v_uid);
  end if;
  select w.end_at into v_end
  from private.duty_windows(v_uid, p_hotel) w
  where w.end_at <= v_now
  order by w.end_at desc
  limit 1;
  if v_end is not null and v_now >= v_end + interval '30 minutes' then
    if not exists (
      select 1 from private.duty_windows(v_uid, p_hotel) w
      where w.start_at <= v_now and v_now < w.end_at
    ) then
      v_past := true;
    end if;
  end if;
  update public.staff_duty
  set status = 'on',
      hotel_id = p_hotel,
      on_at = v_now,
      off_at = null,
      off_reason = null,
      stay_on = v_past,
      stay_shift_end = case when v_past then v_end else null end,
      always_notify = v_always,
      updated_at = v_now
  where user_id = v_uid;
  return private.duty_row(v_uid);
end
$set_my_duty$;

create or replace function public.stay_on_duty(p_hotel text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $stay_on_duty$
declare
  v_uid uuid := (select auth.uid());
  v_now timestamptz := pg_catalog.now();
  v_end timestamptz;
begin
  if v_uid is null or not private.duty_hotel_ok(p_hotel) then
    raise exception 'not allowed';
  end if;
  insert into public.staff_duty (user_id, hotel_id, status)
  values (v_uid, p_hotel, 'off')
  on conflict (user_id) do nothing;
  select w.end_at into v_end
  from private.duty_windows(v_uid, p_hotel) w
  where w.end_at <= v_now
  order by w.end_at desc
  limit 1;
  update public.staff_duty
  set status = 'on',
      hotel_id = p_hotel,
      on_at = v_now,
      off_at = null,
      off_reason = null,
      stay_on = true,
      stay_shift_end = coalesce(v_end, public.staff_duty.stay_shift_end),
      updated_at = v_now
  where user_id = v_uid;
  return private.duty_row(v_uid);
end
$stay_on_duty$;

create or replace function public.hotel_on_duty(p_hotel text)
returns table (role text, display_name text, on_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $hotel_on_duty$
declare
  r record;
begin
  if (select auth.uid()) is null
     or p_hotel not in ('MSPWE', 'MSPAM', 'MSPMS')
     or not ((select private.is_mgr_of(p_hotel)) or (select private.is_above())) then
    raise exception 'not allowed';
  end if;
  for r in select d.user_id from public.staff_duty d where d.hotel_id = p_hotel and d.status = 'on'
  loop
    perform private.expire_user_duty(r.user_id);
  end loop;
  return query
  select p.role::text,
         coalesce(nullif(btrim(p.preferred_name), ''), p.name),
         d.on_at
  from public.staff_duty d
  join public.profiles p on p.user_id = d.user_id
  where d.hotel_id = p_hotel
    and d.status = 'on'
    and p.active
  order by d.on_at;
end
$hotel_on_duty$;

create or replace function public.sweep_staff_duty()
returns void
language sql
security definer
set search_path = ''
as $public_sweep$
  select private.sweep_staff_duty();
$public_sweep$;

revoke all on function private.duty_hotel_ok(text) from public, anon, authenticated;
revoke all on function private.duty_windows(uuid, text) from public, anon, authenticated;
revoke all on function private.duty_deadline(uuid, text, timestamptz, boolean, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.expire_user_duty(uuid) from public, anon, authenticated;
revoke all on function private.sweep_staff_duty() from public, anon, authenticated;
revoke all on function private.duty_row(uuid) from public, anon, authenticated;
revoke all on function public.sync_my_duty(text) from public, anon;
revoke all on function public.set_my_duty(text, text, boolean) from public, anon;
revoke all on function public.stay_on_duty(text) from public, anon;
revoke all on function public.hotel_on_duty(text) from public, anon;
revoke all on function public.sweep_staff_duty() from public, anon, authenticated;

grant execute on function public.sync_my_duty(text) to authenticated;
grant execute on function public.set_my_duty(text, text, boolean) to authenticated;
grant execute on function public.stay_on_duty(text) to authenticated;
grant execute on function public.hotel_on_duty(text) to authenticated;
grant execute on function public.sweep_staff_duty() to service_role;

create or replace function private.queue_notification(p_event text, p_hotel text, p_record bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $queue_notification$
declare
  nid bigint;
  s public.alert_settings;
begin
  select * into s from public.alert_settings where hotel_id = p_hotel and event = p_event;
  if found and not s.enabled then
    return null;
  end if;
  insert into public.notifications (event, hotel_id, record_id, requires_ack, next_alert_at)
  values (
    p_event,
    p_hotel,
    p_record,
    coalesce(s.requires_ack, false),
    case
      when coalesce(s.requires_ack, false) then pg_catalog.now() + make_interval(mins => s.realert_minutes)
    end
  )
  returning id into nid;
  return nid;
end
$queue_notification$;

create or replace function private.trg_notifications_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $trg_notifications_push$
begin
  if new.pending_action is not null
     and pg_catalog.to_regprocedure('private.call_send_push(bigint)') is not null then
    perform private.call_send_push(new.id);
  end if;
  return new;
end
$trg_notifications_push$;

drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push
  after insert on public.notifications
  for each row execute function private.trg_notifications_push();

revoke all on function private.trg_notifications_push() from public, anon;
grant execute on function private.trg_notifications_push() to service_role, authenticated;

create or replace function private.trg_ops_request_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $trg_ops_request_notice$
declare
  v_event text;
  v_roles text[];
  v_title_en text;
  v_title_es text;
begin
  if coalesce(new.example, false) then
    return new;
  end if;
  if new.kind = 'work_order' and new.source_table = 'work_orders' then
    return new;
  end if;
  v_event := case new.kind
    when 'work_order' then 'ops_work_order'
    when 'rush' then 'ops_rush'
    when 'houseperson_help' then 'ops_houseperson'
    else 'ops_guest_request'
  end;
  v_roles := case new.kind
    when 'work_order' then array['maintenance', 'gm', 'agm']
    when 'rush' then array['hk_lead', 'housekeeper', 'gm', 'agm']
    when 'houseperson_help' then array['house_person', 'shuttle_driver']
    else array['front_desk', 'gm', 'agm']
  end;
  v_title_en := case new.kind
    when 'work_order' then 'New work order'
    when 'rush' then 'Rush room'
    when 'houseperson_help' then 'Houseperson help'
    else 'Staff request'
  end;
  v_title_es := case new.kind
    when 'work_order' then 'Nueva orden de trabajo'
    when 'rush' then 'Habitación urgente'
    when 'houseperson_help' then 'Ayuda de houseperson'
    else 'Solicitud del personal'
  end;
  begin
    insert into public.notifications (event, hotel_id, record_id, payload, pending_action, requires_ack, status)
    values (
      v_event,
      new.hotel_id,
      new.id,
      jsonb_build_object(
        'roles', to_jsonb(v_roles),
        'title_en', v_title_en,
        'title_es', v_title_es,
        'body_en', concat_ws(' · ', nullif(new.room, ''), v_title_en),
        'body_es', concat_ws(' · ', nullif(new.room, ''), v_title_es),
        'hash', case new.kind
          when 'work_order' then '#wo'
          when 'rush' then '#housekeeping'
          else '#home'
        end
      ),
      'initial',
      false,
      'pending'
    );
  exception when others then
    null;
  end;
  return new;
end
$trg_ops_request_notice$;

drop trigger if exists ops_request_notice on public.ops_requests;
create trigger ops_request_notice
  after insert on public.ops_requests
  for each row execute function private.trg_ops_request_notice();

create or replace function private.trg_sales_lead_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $trg_sales_lead_notice$
begin
  begin
    insert into public.notifications (event, hotel_id, record_id, payload, pending_action, requires_ack, status)
    values (
      'sales_lead.created',
      new.hotel,
      new.id,
      jsonb_build_object(
        'roles', jsonb_build_array('gm', 'agm'),
        'title_en', 'New sales lead',
        'title_es', 'Nuevo prospecto',
        'body_en', new.hotel || ' · ' || array_to_string(new.needs, ', '),
        'body_es', new.hotel || ' · ' || array_to_string(new.needs, ', '),
        'hash', '#sales'
      ),
      'initial',
      false,
      'pending'
    );
  exception when others then
    null;
  end;
  return new;
end
$trg_sales_lead_notice$;

drop trigger if exists sales_lead_notice on public.sales_leads;
create trigger sales_lead_notice
  after insert on public.sales_leads
  for each row execute function private.trg_sales_lead_notice();

create or replace function private.trg_briefing_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $trg_briefing_notice$
begin
  if new.kind = 'weather' or new.archived_at is not null then
    return new;
  end if;
  begin
    insert into public.notifications (event, hotel_id, record_id, payload, pending_action, requires_ack, status)
    values (
      'briefing_item',
      new.hotel,
      new.id,
      jsonb_build_object(
        'roles', jsonb_build_array('gm', 'agm'),
        'title_en', 'Briefing item',
        'title_es', 'Dato del informe',
        'body_en', new.kind,
        'body_es', new.kind,
        'hash', '#brief'
      ),
      'initial',
      false,
      'pending'
    );
  exception when others then
    null;
  end;
  return new;
end
$trg_briefing_notice$;

drop trigger if exists briefing_notice on public.fd_briefing_entries;
create trigger briefing_notice
  after insert on public.fd_briefing_entries
  for each row execute function private.trg_briefing_notice();

revoke all on function private.trg_ops_request_notice() from public, anon;
revoke all on function private.trg_sales_lead_notice() from public, anon;
revoke all on function private.trg_briefing_notice() from public, anon;
grant execute on function private.trg_ops_request_notice() to service_role, authenticated;
grant execute on function private.trg_sales_lead_notice() to service_role, authenticated;
grant execute on function private.trg_briefing_notice() to service_role, authenticated;

do $cron$
begin
  if exists (select 1 from pg_catalog.pg_namespace where nspname = 'cron') then
    if exists (select 1 from cron.job where jobname = 'staff-duty-sweep') then
      perform cron.unschedule('staff-duty-sweep');
    end if;
    perform cron.schedule('staff-duty-sweep', '*/5 * * * *', 'select private.sweep_staff_duty()');
  end if;
end
$cron$;
