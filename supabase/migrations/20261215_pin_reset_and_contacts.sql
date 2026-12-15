-- PIN reset requests, a reset audit log, and optional staff contact.
-- Additive. Existing tables and rows stay in place.
-- Not applied by this change. Review and run it when you are ready.
-- Demo mode does not call this database.
-- Hampton (MSPAM) and SpringHill (MSPMS) are not switched on.
-- This file does not change module switches, parking, or the hotel list.
-- The PIN value is never written here. Forgot PIN does not send mail.
-- staff_contacts.email is the later hook for a reset link. No mailbox secret is added.

create schema if not exists private;

-- Optional phone and email. The table already exists in production with
-- user_id, email, phone, delivery_pref, and updated_at. Create it only when
-- a fresh database does not have it yet. New columns track the one-time prompt.

create table if not exists public.staff_contacts (
  user_id uuid primary key references public.profiles (user_id) on delete cascade,
  email text,
  phone text,
  delivery_pref text,
  updated_at timestamptz not null default pg_catalog.now()
);

alter table public.staff_contacts add column if not exists email text;
alter table public.staff_contacts add column if not exists phone text;
alter table public.staff_contacts add column if not exists delivery_pref text;
alter table public.staff_contacts add column if not exists updated_at timestamptz default pg_catalog.now();
alter table public.staff_contacts add column if not exists remind_after timestamptz;
alter table public.staff_contacts add column if not exists prompt_done_at timestamptz;
alter table public.staff_contacts alter column email drop not null;
alter table public.staff_contacts alter column phone drop not null;

comment on table public.staff_contacts is
  'Optional phone and email for a staff member. delivery_pref is left as it was. The PIN is not stored here.';

comment on column public.staff_contacts.email is
  'Optional email the person typed. Forgot PIN does not send mail. A later sender may read this column. No mailbox secret is stored here.';

comment on column public.staff_contacts.phone is
  'Optional mobile phone, digits only, with a leading plus when they typed one.';

comment on column public.staff_contacts.prompt_done_at is
  'When the person saved or skipped the one-time contact prompt. Null while it should still appear.';

comment on column public.staff_contacts.remind_after is
  'Ask again after this time when the prompt is not done. Null when they have not chosen remind me later.';

alter table public.staff_contacts enable row level security;
alter table public.staff_contacts force row level security;

revoke all on table public.staff_contacts from public, anon, authenticated;

do $$
declare
  r record;
begin
  for r in
    select policyname
    from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'staff_contacts'
  loop
    execute format('drop policy if exists %I on public.staff_contacts', r.policyname);
  end loop;
end
$$;

create policy staff_contacts_select on public.staff_contacts
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_above())
    or (
      (select private.my_role()) in ('gm'::public.app_role, 'agm'::public.app_role)
      and exists (
        select 1
        from public.profiles t
        where t.user_id = staff_contacts.user_id
          and t.hotel_id = any ((select private.my_hotels())::text[])
      )
    )
  );

grant select on table public.staff_contacts to authenticated;

create or replace function private.can_edit_contact(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when (select auth.uid()) is null then false
      when (select auth.uid()) = p_user then true
      when private.is_above() then true
      when private.my_role() in ('gm'::public.app_role, 'agm'::public.app_role)
        and exists (
          select 1
          from public.profiles t
          where t.user_id = p_user
            and t.hotel_id = any ((select private.my_hotels())::text[])
        )
      then true
      else false
    end
  ), false);
$$;

create or replace function private.save_staff_contact(
  p_user uuid,
  p_email text,
  p_phone text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := coalesce(p_user, (select auth.uid()));
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
  v_phone text := pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_phone, '')), '[\s().-]', '', 'g');
begin
  if uid is null or not private.can_edit_contact(uid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.user_id = uid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_email = '' then
    v_email := null;
  elsif pg_catalog.char_length(v_email) > 120
     or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     or pg_catalog.right(v_email, pg_catalog.length('@staff.jrhospitality.local'))
        = '@staff.jrhospitality.local' then
    raise exception 'invalid contact';
  end if;
  if v_phone = '' then
    v_phone := null;
  elsif v_phone !~ '^\+?[0-9]{10,15}$' then
    raise exception 'invalid contact';
  end if;
  insert into public.staff_contacts (
    user_id, email, phone, updated_at, prompt_done_at, remind_after
  ) values (
    uid, v_email, v_phone, pg_catalog.now(), pg_catalog.now(), null
  )
  on conflict (user_id) do update
  set email = excluded.email,
      phone = excluded.phone,
      updated_at = excluded.updated_at,
      prompt_done_at = excluded.prompt_done_at,
      remind_after = null;
end;
$$;

create or replace function private.skip_staff_contact_prompt()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.staff_contacts (user_id, updated_at, prompt_done_at, remind_after)
  values (uid, pg_catalog.now(), pg_catalog.now(), null)
  on conflict (user_id) do update
  set updated_at = excluded.updated_at,
      prompt_done_at = excluded.prompt_done_at,
      remind_after = null;
end;
$$;

create or replace function private.remind_staff_contact_later()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.staff_contacts (user_id, updated_at, remind_after)
  values (uid, pg_catalog.now(), pg_catalog.now() + interval '1 day')
  on conflict (user_id) do update
  set updated_at = excluded.updated_at,
      remind_after = excluded.remind_after
  where public.staff_contacts.prompt_done_at is null;
end;
$$;

create or replace function public.save_staff_contact(p_user uuid, p_email text, p_phone text)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.save_staff_contact(p_user, p_email, p_phone);
$$;

create or replace function public.skip_staff_contact_prompt()
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.skip_staff_contact_prompt();
$$;

create or replace function public.remind_staff_contact_later()
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.remind_staff_contact_later();
$$;

revoke all on function private.can_edit_contact(uuid) from public, anon, authenticated;
revoke all on function private.save_staff_contact(uuid, text, text) from public, anon, authenticated;
revoke all on function private.skip_staff_contact_prompt() from public, anon, authenticated;
revoke all on function private.remind_staff_contact_later() from public, anon, authenticated;
revoke all on function public.save_staff_contact(uuid, text, text) from public, anon, authenticated;
revoke all on function public.skip_staff_contact_prompt() from public, anon, authenticated;
revoke all on function public.remind_staff_contact_later() from public, anon, authenticated;

grant execute on function private.can_edit_contact(uuid) to authenticated;
grant execute on function private.save_staff_contact(uuid, text, text) to authenticated;
grant execute on function private.skip_staff_contact_prompt() to authenticated;
grant execute on function private.remind_staff_contact_later() to authenticated;
grant execute on function public.save_staff_contact(uuid, text, text) to authenticated;
grant execute on function public.skip_staff_contact_prompt() to authenticated;
grant execute on function public.remind_staff_contact_later() to authenticated;

-- One open request per person. The PIN is not a column.
-- A request does not change a PIN. A manager reset does, through reset_staff_pin.

create table if not exists public.pin_reset_requests (
  id bigint generated always as identity primary key,
  hotel_id text not null check (hotel_id in ('MSPWE', 'MSPAM', 'MSPMS', 'CORP')),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  staff_name text not null default '' check (char_length(staff_name) <= 80),
  staff_role text not null default '' check (char_length(staff_role) <= 40),
  created_at timestamptz not null default pg_catalog.now(),
  acknowledged_at timestamptz,
  acknowledged_by uuid references public.profiles (user_id),
  acknowledged_name text not null default '' check (char_length(acknowledged_name) <= 80)
);

comment on table public.pin_reset_requests is
  'A staff member asked the hotel GM and AGM to reset a PIN. The row does not contain a PIN. One acknowledgement, written by reset_staff_pin, covers the GM and the AGM.';

comment on column public.pin_reset_requests.acknowledged_at is
  'When a manager reset the PIN. Null while the request is still open.';

create index if not exists pin_reset_requests_hotel_created_idx
  on public.pin_reset_requests (hotel_id, created_at desc);

create unique index if not exists pin_reset_requests_one_open_idx
  on public.pin_reset_requests (user_id)
  where acknowledged_at is null;

alter table public.pin_reset_requests enable row level security;
alter table public.pin_reset_requests force row level security;

revoke all on table public.pin_reset_requests from public, anon, authenticated;

create policy pin_reset_requests_select on public.pin_reset_requests
  for select to authenticated
  using (
    (select private.is_above())
    or (
      (select private.my_role()) in ('gm'::public.app_role, 'agm'::public.app_role)
      and hotel_id = any ((select private.my_hotels())::text[])
    )
  );

grant select on table public.pin_reset_requests to authenticated;

create table if not exists private.pin_reset_log (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  target_id uuid not null,
  hotel_id text,
  created_at timestamptz not null default pg_catalog.now()
);

comment on table private.pin_reset_log is
  'Who reset which staff PIN, and when. The PIN value is not a column and is not written here.';

create index if not exists pin_reset_log_target_idx
  on private.pin_reset_log (target_id, created_at desc);

alter table private.pin_reset_log enable row level security;
alter table private.pin_reset_log force row level security;
revoke all on table private.pin_reset_log from public, anon, authenticated;

-- Same answer whether or not the person exists, already asked, or is rate limited.
-- At most one open request, 3 requests per person per 24 hours, 30 per hotel per hour.
-- A corporate profile is stored as CORP so a property GM is not asked to reset it.

create or replace function private.request_pin_reset(p_user uuid, p_hotel text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_role text;
  v_home text;
  v_store text;
  v_open bigint;
  v_day bigint;
  v_hour bigint;
begin
  if p_user is null or p_hotel is null or p_hotel not in ('MSPWE', 'MSPAM', 'MSPMS', 'CORP') then
    return pg_catalog.jsonb_build_object('ok', true);
  end if;
  select p.name, p.role::text, p.hotel_id
    into v_name, v_role, v_home
  from public.profiles p
  where p.user_id = p_user
    and p.active
    and (
      (p_hotel = 'CORP' and p.hotel_id is null)
      or (
        p_hotel <> 'CORP'
        and (
          p.hotel_id = p_hotel
          or p.hotel_id is null
          or exists (
            select 1
            from public.profile_hotels ph
            where ph.user_id = p.user_id
              and ph.hotel_id = p_hotel
          )
        )
      )
    );
  if v_name is null then
    return pg_catalog.jsonb_build_object('ok', true);
  end if;
  if v_home is null or v_role = 'above_property' then
    v_store := 'CORP';
  else
    v_store := p_hotel;
  end if;
  select count(*) into v_open
  from public.pin_reset_requests r
  where r.user_id = p_user
    and r.acknowledged_at is null;
  if v_open > 0 then
    return pg_catalog.jsonb_build_object('ok', true);
  end if;
  select count(*) into v_day
  from public.pin_reset_requests r
  where r.user_id = p_user
    and r.created_at > pg_catalog.now() - interval '24 hours';
  if v_day >= 3 then
    return pg_catalog.jsonb_build_object('ok', true);
  end if;
  select count(*) into v_hour
  from public.pin_reset_requests r
  where r.hotel_id = v_store
    and r.created_at > pg_catalog.now() - interval '1 hour';
  if v_hour >= 30 then
    return pg_catalog.jsonb_build_object('ok', true);
  end if;
  begin
    insert into public.pin_reset_requests (hotel_id, user_id, staff_name, staff_role)
    values (
      v_store,
      p_user,
      pg_catalog.left(coalesce(v_name, ''), 80),
      pg_catalog.left(coalesce(v_role, ''), 40)
    );
  exception
    when unique_violation then
      null;
  end;
  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;

comment on function private.request_pin_reset(uuid, text) is
  'Files a PIN reset request. Always returns ok true. Does not change a PIN, does not return a name, and does not send mail.';

create or replace function public.request_pin_reset(p_user uuid, p_hotel text)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.request_pin_reset(p_user, p_hotel);
$$;

revoke all on function private.request_pin_reset(uuid, text) from public, anon, authenticated;
revoke all on function public.request_pin_reset(uuid, text) from public, anon, authenticated;
grant execute on function private.request_pin_reset(uuid, text) to service_role;
grant execute on function public.request_pin_reset(uuid, text) to service_role;

-- Same signature as the October PIN migration. Adds the audit row and
-- closes open requests. Still returns the temporary PIN to the manager once.
-- Still calls private.clear_pin_lock. The PIN is not inserted anywhere.

create or replace function private.reset_staff_pin(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  temp_pin text;
  actor uuid := (select auth.uid());
  hotel text;
  actor_name text;
begin
  if actor is null or not private.can_reset_pin(p_user) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select p.hotel_id into hotel from public.profiles p where p.user_id = p_user;
  if not found then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  temp_pin := private.random_pin();
  perform private.set_pin_hash(p_user, temp_pin);
  perform pg_catalog.set_config('hotelhq.pin_write', 'on', true);
  update public.profiles set pin_reset_required = true where user_id = p_user;
  perform private.clear_pin_lock(p_user);
  insert into private.pin_reset_log (actor_id, target_id, hotel_id)
  values (actor, p_user, hotel);
  select pg_catalog.left(coalesce(p.name, ''), 80)
    into actor_name
  from public.profiles p
  where p.user_id = actor;
  update public.pin_reset_requests r
  set acknowledged_at = pg_catalog.now(),
      acknowledged_by = actor,
      acknowledged_name = coalesce(actor_name, '')
  where r.user_id = p_user
    and r.acknowledged_at is null;
  return temp_pin;
end;
$$;

comment on function private.reset_staff_pin(uuid) is
  'Manager reset. Returns the temporary PIN once. Writes who and when to private.pin_reset_log and does not write the PIN there. Clears the lockout and closes open requests.';
