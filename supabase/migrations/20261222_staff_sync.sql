-- Daily Hotel Effectiveness staff sync. Additive only.
-- Does not delete profiles, auth users, punches, or history.
-- Does not apply itself. Review this file, then run it when ready.
-- Demo mode does not call this database.
--
-- Today there is no stored Hotel Effectiveness employee roster.
-- time_punches and punch_snapshots are empty, and the morning labor
-- ingest stores hours, not a roster. This job no-ops until
-- ingest_he_roster saves a fresh employee list.
--
-- Matching prefers profiles.he_employee_id. When that is blank, the job
-- matches by folded name inside one hotel. Ambiguous names are flagged
-- and left unchanged. Corporate profiles with a null hotel_id are ignored.
-- A person missing from one week of schedule is never deactivated.
-- GM and AGM accounts are flagged, not deactivated, because Golden Valley's
-- GM is not in Hotel Effectiveness.
-- New accounts follow private.provision_staff: a pending staff_invites row,
-- then an auth user. The temporary PIN is random, 6 digits, and not stored
-- on the GM note. pin_reset_required is set so the person chooses a PIN.
-- The GM gives that person a code with the existing Reset PIN action.
-- JR Corporate reactivates an account with reactivate_staff.
-- The GM note is an in-app row. This job does not send email or push.

create table if not exists public.staff_sync_settings (
  hotel_id text primary key references public.hotels (id),
  enabled boolean not null default false,
  absence_weeks integer not null default 3,
  roster_max_age_hours integer not null default 36,
  updated_at timestamptz not null default pg_catalog.now(),
  constraint staff_sync_settings_weeks_chk check (absence_weeks between 2 and 12),
  constraint staff_sync_settings_age_chk check (roster_max_age_hours between 12 and 168)
);

comment on table public.staff_sync_settings is
  'Per-hotel staff sync switches. absence_weeks is how long someone can be off the schedule and punches before the GM is asked to confirm. One week is never enough.';

insert into public.staff_sync_settings (hotel_id, enabled, absence_weeks)
values
  ('MSPWE', true, 3),
  ('MSPAM', false, 3),
  ('MSPMS', false, 3)
on conflict (hotel_id) do nothing;

create table if not exists public.he_roster_loads (
  id bigint generated always as identity primary key,
  hotel_id text not null references public.hotels (id),
  loaded_at timestamptz not null default pg_catalog.now(),
  employee_count integer not null default 0 check (employee_count >= 0),
  source text not null default 'he'
);

comment on table public.he_roster_loads is
  'One accepted Hotel Effectiveness employee-list load. The daily sync uses the newest load for the hotel.';

create index if not exists he_roster_loads_hotel_loaded_idx
  on public.he_roster_loads (hotel_id, loaded_at desc);

create table if not exists public.he_employees (
  hotel_id text not null references public.hotels (id),
  he_employee_id text not null,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  position_label text not null default '' check (char_length(position_label) <= 80),
  load_id bigint not null references public.he_roster_loads (id),
  primary key (hotel_id, he_employee_id)
);

comment on table public.he_employees is
  'Current Hotel Effectiveness employee list for one hotel. Replaced on each successful ingest. he_employee_id is the Hotel Effectiveness id, never a PIN.';

create index if not exists he_employees_load_idx
  on public.he_employees (load_id);

create table if not exists public.he_activity (
  id bigint generated always as identity primary key,
  hotel_id text not null references public.hotels (id),
  he_employee_id text,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  work_date date not null,
  kind text not null check (kind in ('schedule', 'punch')),
  loaded_at timestamptz not null default pg_catalog.now()
);

comment on table public.he_activity is
  'Hotel Effectiveness schedule or punch days used only to flag a long absence. Missing activity never deactivates an account.';

create index if not exists he_activity_hotel_date_idx
  on public.he_activity (hotel_id, work_date);

create table if not exists public.staff_sync_runs (
  id bigint generated always as identity primary key,
  hotel_id text not null references public.hotels (id),
  ran_at timestamptz not null default pg_catalog.now(),
  status text not null check (status in ('ok', 'skipped')),
  skip_reason text,
  note_en text not null,
  note_es text not null,
  deactivated_count integer not null default 0,
  flagged_count integer not null default 0,
  added_count integer not null default 0
);

comment on table public.staff_sync_runs is
  'One daily staff-sync result per hotel. note_en and note_es are the in-app GM note. PINs are not stored.';

create index if not exists staff_sync_runs_hotel_ran_idx
  on public.staff_sync_runs (hotel_id, ran_at desc);

create table if not exists public.staff_sync_flags (
  id bigint generated always as identity primary key,
  run_id bigint not null references public.staff_sync_runs (id),
  hotel_id text not null references public.hotels (id),
  kind text not null check (kind in ('absence', 'ambiguous', 'leadership', 'returned', 'unknown_role', 'create_failed')),
  display_name text not null,
  detail text not null,
  user_id uuid references public.profiles (user_id),
  created_at timestamptz not null default pg_catalog.now()
);

comment on table public.staff_sync_flags is
  'People the daily sync would not change on its own. The GM confirms these. Rows are kept.';

create index if not exists staff_sync_flags_run_idx
  on public.staff_sync_flags (run_id);

alter table public.staff_sync_settings enable row level security;
alter table public.he_roster_loads enable row level security;
alter table public.he_employees enable row level security;
alter table public.he_activity enable row level security;
alter table public.staff_sync_runs enable row level security;
alter table public.staff_sync_flags enable row level security;

create policy staff_sync_settings_read on public.staff_sync_settings
  for select to authenticated
  using ((select private.is_above()) or (select private.is_mgr_of(hotel_id)));

create policy he_roster_loads_read on public.he_roster_loads
  for select to authenticated
  using ((select private.is_above()) or (select private.is_mgr_of(hotel_id)));

create policy he_employees_read on public.he_employees
  for select to authenticated
  using ((select private.is_above()) or (select private.is_mgr_of(hotel_id)));

create policy he_activity_read on public.he_activity
  for select to authenticated
  using ((select private.is_above()) or (select private.is_mgr_of(hotel_id)));

create policy staff_sync_runs_read on public.staff_sync_runs
  for select to authenticated
  using ((select private.is_above()) or (select private.is_mgr_of(hotel_id)));

create policy staff_sync_flags_read on public.staff_sync_flags
  for select to authenticated
  using ((select private.is_above()) or (select private.is_mgr_of(hotel_id)));

revoke all on public.staff_sync_settings from public, anon;
revoke all on public.he_roster_loads from public, anon;
revoke all on public.he_employees from public, anon;
revoke all on public.he_activity from public, anon;
revoke all on public.staff_sync_runs from public, anon;
revoke all on public.staff_sync_flags from public, anon;

grant select on public.staff_sync_settings to authenticated;
grant select on public.he_roster_loads to authenticated;
grant select on public.he_employees to authenticated;
grant select on public.he_activity to authenticated;
grant select on public.staff_sync_runs to authenticated;
grant select on public.staff_sync_flags to authenticated;

create or replace function private.fold_staff_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.btrim(pg_catalog.regexp_replace(
    pg_catalog.lower(pg_catalog.translate(
      coalesce(p_name, ''),
      'ÁÀÂÄÃÅáàâäãåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖÕóòôöõÚÙÛÜúùûüÑñÇçÝý',
      'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuNnCcYy'
    )),
    '[^a-z0-9]+', ' ', 'g'
  ));
$$;

create or replace function private.role_from_he_position(p_position text)
returns public.app_role
language plpgsql
immutable
set search_path = ''
as $$
declare
  label text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_position, '')));
begin
  if label in ('general manager', 'gm') then return 'gm'; end if;
  if label in ('asst general manager', 'asst. general manager', 'assistant general manager', 'agm') then return 'agm'; end if;
  if label ~ 'front desk|night audit|guest service|gsr' then return 'front_desk'; end if;
  if label ~ 'hskp supervisor|housekeeping supervisor|executive housekeeper|hk lead|hk supervisor' then return 'hk_lead'; end if;
  if label ~ 'room attendant|housekeeper|housekeeping training|deep clean' then return 'housekeeper'; end if;
  if label ~ 'maintenance' then return 'maintenance'; end if;
  if label ~ 'shuttle' or label = 'driver' then return 'shuttle_driver'; end if;
  if label ~ 'houseperson|houseman|hskp houseman' then return 'house_person'; end if;
  if label ~ 'laundry' then return 'laundry'; end if;
  if label ~ 'breakfast' then return 'breakfast'; end if;
  if label ~ 'bartender' or label = 'bar' then return 'bartender'; end if;
  if label ~ 'sales' then return 'sales_manager'; end if;
  return null;
end;
$$;

create or replace function private.profile_name_keys(p public.profiles)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(pg_catalog.array_agg(distinct k), '{}'::text[])
  from (
    select private.fold_staff_name(p.name) as k
    union
    select private.fold_staff_name(p.preferred_name)
    union
    select private.fold_staff_name(alias)
    from pg_catalog.unnest(coalesce(p.aliases, '{}'::text[])) as alias
  ) keys
  where k is not null and k <> '';
$$;

create or replace function private.protect_staff_reactivate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.active is false and new.active is true then
    if pg_catalog.current_setting('hotelhq.staff_reactivate', true) is distinct from 'on'
       and not coalesce(private.is_above(), false) then
      raise exception 'JR Corporate reactivates a staff account' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_staff_reactivate on public.profiles;
create trigger profiles_protect_staff_reactivate
  before update of active on public.profiles
  for each row execute function private.protect_staff_reactivate();

create or replace function private.create_hotel_staff(
  p_name text,
  p_hotel text,
  p_role public.app_role,
  p_he_employee_id text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := pg_catalog.gen_random_uuid();
  login text;
  mail text;
  pin text;
  instance uuid;
begin
  if p_hotel is null or not exists (select 1 from public.hotels h where h.id = p_hotel) then
    raise exception 'Unknown hotel';
  end if;
  if p_role is null or p_role in ('above_property'::public.app_role, 'gm'::public.app_role, 'agm'::public.app_role) then
    raise exception 'Role cannot be created by staff sync';
  end if;
  login := 's' || pg_catalog.encode(extensions.gen_random_bytes(8), 'hex');
  mail := login || '@staff.jrhospitality.local';
  pin := private.random_pin();
  perform pg_catalog.set_config('hotelhq.pin_write', 'on', true);
  insert into public.staff_invites (
    email, display_name, hotel_id, role, language, status, invited_by
  ) values (
    mail, pg_catalog.btrim(p_name), p_hotel, p_role, 'en', 'pending', null
  );
  select id into instance from auth.instances limit 1;
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, is_sso_user, is_anonymous
  ) values (
    coalesce(instance, '00000000-0000-0000-0000-000000000000'::uuid),
    uid, 'authenticated', 'authenticated', mail,
    extensions.crypt(pin, extensions.gen_salt('bf', 10)),
    pg_catalog.now(),
    '', '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    pg_catalog.now(), pg_catalog.now(), false, false
  );
  insert into auth.identities (
    id, user_id, provider_id, identity_data, provider,
    last_sign_in_at, created_at, updated_at
  ) values (
    pg_catalog.gen_random_uuid(),
    uid,
    uid::text,
    pg_catalog.jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true),
    'email',
    pg_catalog.now(), pg_catalog.now(), pg_catalog.now()
  );
  insert into private.staff_login (user_id, login_id) values (uid, login);
  update public.profiles
  set pin_reset_required = true,
      he_employee_id = nullif(pg_catalog.btrim(coalesce(p_he_employee_id, '')), '')
  where user_id = uid;
  if not found then
    raise exception 'Profile was not created from the invite';
  end if;
  return uid;
end;
$$;

create or replace function private.ingest_he_roster(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hotel text;
  v_property text;
  v_enabled boolean;
  v_saved text;
  v_load bigint;
  v_count integer := 0;
  emp jsonb;
  day jsonb;
  v_id text;
  v_name text;
begin
  if p is null or pg_catalog.jsonb_typeof(p) <> 'object' then
    raise exception 'body';
  end if;
  if p ? 'pin' or p ? 'password' or p ? 'ssn' then
    raise exception 'refusing PIN or secret';
  end if;
  v_hotel := pg_catalog.upper(pg_catalog.btrim(coalesce(p->>'hotel', '')));
  select s.enabled, h.he_property_id
    into v_enabled, v_saved
  from public.staff_sync_settings s
  left join public.labor_daily_hotels h on h.hotel_id = s.hotel_id
  where s.hotel_id = v_hotel;
  if v_hotel is null or v_hotel = '' or not found then
    raise exception 'unknown hotel';
  end if;
  if not v_enabled then
    raise exception 'hotel not enabled';
  end if;
  v_property := pg_catalog.btrim(coalesce(p->>'he_property_id', ''));
  if v_saved is not null and v_property <> '' and v_property is distinct from v_saved then
    raise exception 'property id';
  end if;
  if pg_catalog.jsonb_typeof(p->'employees') <> 'array' or pg_catalog.jsonb_array_length(p->'employees') < 1 then
    raise exception 'roster';
  end if;
  if pg_catalog.jsonb_array_length(p->'employees') > 400 then
    raise exception 'too many rows';
  end if;

  insert into public.he_roster_loads (hotel_id, employee_count, source)
  values (v_hotel, 0, 'he')
  returning id into v_load;

  delete from public.he_employees where hotel_id = v_hotel;

  for emp in select value from pg_catalog.jsonb_array_elements(p->'employees')
  loop
    if emp ? 'pin' or emp ? 'password' or emp ? 'ssn' then
      raise exception 'refusing PIN or secret';
    end if;
    v_name := pg_catalog.btrim(coalesce(emp->>'name', ''));
    v_id := pg_catalog.btrim(coalesce(emp->>'he_employee_id', ''));
    if v_name = '' or pg_catalog.char_length(v_name) > 80 then
      continue;
    end if;
    if v_id = '' then
      v_id := 'n:' || private.fold_staff_name(v_name);
    end if;
    insert into public.he_employees (hotel_id, he_employee_id, display_name, position_label, load_id)
    values (v_hotel, v_id, v_name, pg_catalog.left(pg_catalog.btrim(coalesce(emp->>'position', '')), 80), v_load)
    on conflict (hotel_id, he_employee_id) do update
      set display_name = excluded.display_name,
          position_label = excluded.position_label,
          load_id = excluded.load_id;
    v_count := v_count + 1;
  end loop;

  if v_count < 1 then
    raise exception 'roster';
  end if;
  update public.he_roster_loads set employee_count = v_count where id = v_load;

  if pg_catalog.jsonb_typeof(p->'schedule') = 'array' then
    delete from public.he_activity where hotel_id = v_hotel and kind = 'schedule';
    for day in select value from pg_catalog.jsonb_array_elements(p->'schedule')
    loop
      v_name := pg_catalog.btrim(coalesce(day->>'name', ''));
      if v_name = '' or coalesce(day->>'work_date', '') !~ '^\d{4}-\d{2}-\d{2}$' then
        continue;
      end if;
      insert into public.he_activity (hotel_id, he_employee_id, display_name, work_date, kind)
      values (
        v_hotel,
        nullif(pg_catalog.btrim(coalesce(day->>'he_employee_id', '')), ''),
        v_name,
        (day->>'work_date')::date,
        'schedule'
      );
    end loop;
  end if;

  if pg_catalog.jsonb_typeof(p->'punches') = 'array' then
    delete from public.he_activity where hotel_id = v_hotel and kind = 'punch';
    for day in select value from pg_catalog.jsonb_array_elements(p->'punches')
    loop
      v_name := pg_catalog.btrim(coalesce(day->>'name', ''));
      if v_name = '' or coalesce(day->>'work_date', '') !~ '^\d{4}-\d{2}-\d{2}$' then
        continue;
      end if;
      insert into public.he_activity (hotel_id, he_employee_id, display_name, work_date, kind)
      values (
        v_hotel,
        nullif(pg_catalog.btrim(coalesce(day->>'he_employee_id', '')), ''),
        v_name,
        (day->>'work_date')::date,
        'punch'
      );
    end loop;
  end if;

  return pg_catalog.jsonb_build_object('ok', true, 'hotel', v_hotel, 'employees', v_count, 'load_id', v_load);
end;
$$;

create or replace function private.staff_seen(
  p_hotel text,
  p_user uuid,
  p_he_id text,
  p_names text[],
  p_from date,
  p_to date
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.he_activity a
    where a.hotel_id = p_hotel
      and a.work_date between p_from and p_to
      and (
        (p_he_id is not null and a.he_employee_id = p_he_id)
        or private.fold_staff_name(a.display_name) = any (p_names)
      )
  ) or exists (
    select 1 from public.schedule_shifts s
    where s.hotel_id = p_hotel
      and s.employee = p_user
      and s.shift_date between p_from and p_to
  ) or exists (
    select 1 from public.time_punches t
    where t.hotel_id = p_hotel
      and t.employee = p_user
      and t.work_date between p_from and p_to
  );
$$;

create or replace function private.activity_covers(p_hotel text, p_from date, p_to date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.he_activity a
    where a.hotel_id = p_hotel and a.work_date between p_from and p_to
  ) or exists (
    select 1 from public.schedule_shifts s
    where s.hotel_id = p_hotel and s.shift_date between p_from and p_to
  ) or exists (
    select 1 from public.time_punches t
    where t.hotel_id = p_hotel and t.work_date between p_from and p_to
  );
$$;

create or replace function private.run_staff_sync_hotel(p_hotel text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  settings public.staff_sync_settings;
  load public.he_roster_loads;
  today date := (pg_catalog.timezone('America/Chicago', pg_catalog.now()))::date;
  window_start date;
  run_id bigint;
  note_en text;
  note_es text;
  deactivated text[] := '{}';
  flagged text[] := '{}';
  added text[] := '{}';
  profile public.profiles;
  emp public.he_employees;
  match_count integer;
  roster_matches integer;
  role_name public.app_role;
  keys text[];
begin
  select * into settings from public.staff_sync_settings where hotel_id = p_hotel;
  if not found or not settings.enabled then
    return null;
  end if;

  select * into load
  from public.he_roster_loads
  where hotel_id = p_hotel
  order by loaded_at desc
  limit 1;

  if load.id is null
     or load.loaded_at < pg_catalog.now() - pg_catalog.make_interval(hours => settings.roster_max_age_hours)
     or not exists (select 1 from public.he_employees e where e.hotel_id = p_hotel and e.load_id = load.id) then
    insert into public.staff_sync_runs (hotel_id, status, skip_reason, note_en, note_es)
    values (
      p_hotel,
      'skipped',
      'roster_missing',
      'Staff sync skipped. The Hotel Effectiveness employee list is missing or stale, so nobody was deactivated or added.',
      'Se omitió la sincronización. Falta la lista de empleados de Hotel Effectiveness o está vencida, así que no se desactivó ni se agregó a nadie.'
    )
    returning id into run_id;
    return run_id;
  end if;

  window_start := today - (settings.absence_weeks * 7);

  insert into public.staff_sync_runs (hotel_id, status, note_en, note_es)
  values (p_hotel, 'ok', 'Staff sync.', 'Sincronización de personal.')
  returning id into run_id;

  for emp in
    select * from public.he_employees where hotel_id = p_hotel and load_id = load.id
  loop
    select count(*) into match_count
    from public.profiles p
    where p.hotel_id = p_hotel
      and (
        (p.he_employee_id is not null and p.he_employee_id = emp.he_employee_id and emp.he_employee_id not like 'n:%')
        or private.fold_staff_name(emp.display_name) = any (private.profile_name_keys(p))
      );

    if match_count > 1 then
      insert into public.staff_sync_flags (run_id, hotel_id, kind, display_name, detail)
      values (run_id, p_hotel, 'ambiguous', emp.display_name, 'More than one HotelHQ profile matches this Hotel Effectiveness name.');
      flagged := flagged || emp.display_name;
      continue;
    end if;

    if match_count = 1 then
      select * into profile
      from public.profiles p
      where p.hotel_id = p_hotel
        and (
          (p.he_employee_id is not null and p.he_employee_id = emp.he_employee_id and emp.he_employee_id not like 'n:%')
          or private.fold_staff_name(emp.display_name) = any (private.profile_name_keys(p))
        )
      limit 1;

      select count(*) into roster_matches
      from public.he_employees other
      where other.hotel_id = p_hotel
        and other.load_id = load.id
        and (
          (profile.he_employee_id is not null and profile.he_employee_id = other.he_employee_id and other.he_employee_id not like 'n:%')
          or private.fold_staff_name(other.display_name) = any (private.profile_name_keys(profile))
        );
      if roster_matches > 1 then
        insert into public.staff_sync_flags (run_id, hotel_id, kind, display_name, detail, user_id)
        values (run_id, p_hotel, 'ambiguous', profile.name, 'This HotelHQ name matches more than one Hotel Effectiveness employee.', profile.user_id);
        flagged := flagged || profile.name;
        continue;
      end if;

      if profile.active is false then
        insert into public.staff_sync_flags (run_id, hotel_id, kind, display_name, detail, user_id)
        values (run_id, p_hotel, 'returned', profile.name, 'This person is back on the Hotel Effectiveness list and is still inactive. JR Corporate can reactivate the account.', profile.user_id);
        flagged := flagged || profile.name;
        continue;
      end if;

      if (profile.he_employee_id is null or profile.he_employee_id = '')
         and emp.he_employee_id not like 'n:%' then
        update public.profiles
        set he_employee_id = emp.he_employee_id
        where user_id = profile.user_id
          and hotel_id = p_hotel;
      end if;

      keys := private.profile_name_keys(profile);
      if private.activity_covers(p_hotel, window_start, today)
         and not private.staff_seen(p_hotel, profile.user_id, nullif(profile.he_employee_id, ''), keys, window_start, today) then
        insert into public.staff_sync_flags (run_id, hotel_id, kind, display_name, detail, user_id)
        values (
          run_id, p_hotel, 'absence', profile.name,
          'Still on the Hotel Effectiveness list, but not on the schedule or punches for ' || settings.absence_weeks || ' weeks. Confirm before treating this as a departure.',
          profile.user_id
        );
        flagged := flagged || profile.name;
      end if;
      continue;
    end if;

    role_name := private.role_from_he_position(emp.position_label);
    if role_name is null or role_name in ('gm'::public.app_role, 'agm'::public.app_role, 'above_property'::public.app_role) then
      insert into public.staff_sync_flags (run_id, hotel_id, kind, display_name, detail)
      values (run_id, p_hotel, 'unknown_role', emp.display_name, 'Hotel Effectiveness lists this person, but the position does not map to a staff role HotelHQ can create automatically.');
      flagged := flagged || emp.display_name;
      continue;
    end if;

    begin
      perform private.create_hotel_staff(emp.display_name, p_hotel, role_name, case when emp.he_employee_id like 'n:%' then null else emp.he_employee_id end);
      added := added || emp.display_name;
    exception when others then
      insert into public.staff_sync_flags (run_id, hotel_id, kind, display_name, detail)
      values (run_id, p_hotel, 'create_failed', emp.display_name, 'HotelHQ could not create this account.');
      flagged := flagged || emp.display_name;
    end;
  end loop;

  for profile in
    select * from public.profiles
    where hotel_id = p_hotel
      and active
  loop
    select count(*) into match_count
    from public.he_employees e
    where e.hotel_id = p_hotel
      and e.load_id = load.id
      and (
        (profile.he_employee_id is not null and profile.he_employee_id = e.he_employee_id and e.he_employee_id not like 'n:%')
        or private.fold_staff_name(e.display_name) = any (private.profile_name_keys(profile))
      );
    if match_count = 0 then
      if profile.role in ('gm'::public.app_role, 'agm'::public.app_role) then
        insert into public.staff_sync_flags (run_id, hotel_id, kind, display_name, detail, user_id)
        values (run_id, p_hotel, 'leadership', profile.name, 'This manager is not on the Hotel Effectiveness list. HotelHQ did not deactivate the account.', profile.user_id);
        flagged := flagged || profile.name;
      else
        update public.profiles
        set active = false
        where user_id = profile.user_id
          and hotel_id = p_hotel
          and hotel_id is not null
          and active;
        deactivated := deactivated || profile.name;
      end if;
    elsif match_count > 1 then
      if not profile.name = any (flagged) then
        insert into public.staff_sync_flags (run_id, hotel_id, kind, display_name, detail, user_id)
        values (run_id, p_hotel, 'ambiguous', profile.name, 'This HotelHQ name matches more than one Hotel Effectiveness employee.', profile.user_id);
        flagged := flagged || profile.name;
      end if;
    end if;
  end loop;

  note_en := 'Staff sync. Deactivated: ' || coalesce(nullif(pg_catalog.array_to_string(deactivated, ', '), ''), 'nobody')
    || '. Flagged: ' || coalesce(nullif(pg_catalog.array_to_string(flagged, ', '), ''), 'nobody')
    || '. Added: ' || coalesce(nullif(pg_catalog.array_to_string(added, ', '), ''), 'nobody') || '.';
  note_es := 'Sincronización de personal. Desactivados: ' || coalesce(nullif(pg_catalog.array_to_string(deactivated, ', '), ''), 'nadie')
    || '. Para confirmar: ' || coalesce(nullif(pg_catalog.array_to_string(flagged, ', '), ''), 'nadie')
    || '. Agregados: ' || coalesce(nullif(pg_catalog.array_to_string(added, ', '), ''), 'nadie') || '.';
  if pg_catalog.cardinality(added) > 0 then
    note_en := note_en || ' Open Team and reset the PIN to give a temporary code. The code is not stored in this note.';
    note_es := note_es || ' Abre Equipo y restablece el PIN para dar un código temporal. El código no se guarda en esta nota.';
  end if;

  update public.staff_sync_runs
  set note_en = note_en,
      note_es = note_es,
      deactivated_count = pg_catalog.cardinality(deactivated),
      flagged_count = pg_catalog.cardinality(flagged),
      added_count = pg_catalog.cardinality(added)
  where id = run_id;

  return run_id;
end;
$$;

create or replace function private.run_staff_sync()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  hotel text;
  n integer := 0;
begin
  for hotel in
    select hotel_id from public.staff_sync_settings where enabled order by hotel_id
  loop
    perform private.run_staff_sync_hotel(hotel);
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function private.list_inactive_hotel_staff()
returns table (
  user_id uuid,
  name text,
  hotel_id text,
  role text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(private.is_above(), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select p.user_id, p.name, p.hotel_id, p.role::text
    from public.profiles p
    where p.active is false
      and p.hotel_id is not null
    order by p.hotel_id, p.name;
end;
$$;

create or replace function private.reactivate_staff(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(private.is_above(), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform pg_catalog.set_config('hotelhq.staff_reactivate', 'on', true);
  update public.profiles
  set active = true
  where user_id = p_user
    and hotel_id is not null
    and active is false;
  if not found then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.ingest_he_roster(p jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.ingest_he_roster(p);
$$;

create or replace function public.list_inactive_hotel_staff()
returns table (
  user_id uuid,
  name text,
  hotel_id text,
  role text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.list_inactive_hotel_staff();
$$;

create or replace function public.reactivate_staff(p_user uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.reactivate_staff(p_user);
$$;

revoke all on function private.fold_staff_name(text) from public, anon, authenticated;
revoke all on function private.role_from_he_position(text) from public, anon, authenticated;
revoke all on function private.profile_name_keys(public.profiles) from public, anon, authenticated;
revoke all on function private.protect_staff_reactivate() from public, anon, authenticated;
revoke all on function private.create_hotel_staff(text, text, public.app_role, text) from public, anon, authenticated;
revoke all on function private.ingest_he_roster(jsonb) from public, anon, authenticated;
revoke all on function private.staff_seen(text, uuid, text, text[], date, date) from public, anon, authenticated;
revoke all on function private.activity_covers(text, date, date) from public, anon, authenticated;
revoke all on function private.run_staff_sync_hotel(text) from public, anon, authenticated;
revoke all on function private.run_staff_sync() from public, anon, authenticated;
revoke all on function private.list_inactive_hotel_staff() from public, anon, authenticated;
revoke all on function private.reactivate_staff(uuid) from public, anon, authenticated;
revoke all on function public.ingest_he_roster(jsonb) from public, anon, authenticated;
revoke all on function public.list_inactive_hotel_staff() from public, anon;
revoke all on function public.reactivate_staff(uuid) from public, anon;

grant execute on function private.ingest_he_roster(jsonb) to service_role;
grant execute on function public.ingest_he_roster(jsonb) to service_role;
grant execute on function private.list_inactive_hotel_staff() to authenticated;
grant execute on function private.reactivate_staff(uuid) to authenticated;
grant execute on function public.list_inactive_hotel_staff() to authenticated;
grant execute on function public.reactivate_staff(uuid) to authenticated;

do $$
begin
  if not exists (select 1 from cron.job where jobname = 'staff-sync') then
    perform cron.schedule('staff-sync', '15 12 * * *', 'select private.run_staff_sync()');
  end if;
end;
$$;
