-- Team banners that require acknowledgement. Additive only: two new tables,
-- helpers, RLS, grants, and Realtime. Nothing existing is changed or deleted.

create or replace function private.staff_banner_keys(p_role public.app_role)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_role
    when 'front_desk' then array['front_desk']
    when 'hk_lead' then array['hk_lead', 'housekeeping']
    when 'housekeeper' then array['housekeeper', 'housekeeping']
    when 'maintenance' then array['maintenance']
    when 'shuttle_driver' then array['shuttle_driver', 'shuttle']
    when 'house_person' then array['house_person']
    when 'laundry' then array['laundry']
    when 'breakfast' then array['breakfast']
    when 'bartender' then array['bartender', 'bar']
    when 'sales_manager' then array['sales_manager', 'sales']
    when 'gm' then array['gm', 'management']
    when 'agm' then array['agm', 'management']
    when 'above_property' then array['above_property']
    else array[p_role::text]
  end
$$;

comment on function private.staff_banner_keys(public.app_role) is
  'Role and department keys used to match a staff banner audience.';

revoke all on function private.staff_banner_keys(public.app_role) from public, anon, authenticated;
grant execute on function private.staff_banner_keys(public.app_role) to authenticated;

create table if not exists public.staff_banners (
  id bigint generated always as identity primary key,
  hotel text not null references public.hotels (id),
  message_en text not null,
  message_es text,
  audience_all boolean not null default false,
  audience_roles text[] not null default '{}'::text[],
  audience_user_ids uuid[] not null default '{}'::uuid[],
  priority text not null default 'normal',
  expires_on date,
  created_by uuid references public.profiles (user_id),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  ended_at timestamptz,
  archived_at timestamptz,
  constraint staff_banners_priority_check
    check (priority in ('normal', 'urgent')),
  constraint staff_banners_message_en_check
    check (length(btrim(message_en)) between 1 and 500),
  constraint staff_banners_message_es_check
    check (message_es is null or length(btrim(message_es)) between 1 and 500),
  constraint staff_banners_audience_check
    check (
      audience_all
      or cardinality(audience_roles) > 0
      or cardinality(audience_user_ids) > 0
    ),
  constraint staff_banners_roles_check
    check (
      audience_roles <@ array[
        'front_desk', 'housekeeping', 'maintenance', 'breakfast', 'laundry',
        'shuttle', 'house_person', 'bar', 'management', 'sales',
        'hk_lead', 'housekeeper', 'shuttle_driver', 'bartender', 'sales_manager',
        'gm', 'agm', 'front_desk_na', 'night_audit'
      ]::text[]
    )
);

comment on table public.staff_banners is
  'GM, AGM, and above-property banners that targeted staff must acknowledge. Soft-ended or archived, never deleted. Audience is the union of all staff, chosen roles or departments, and chosen people.';

create index if not exists staff_banners_hotel_active_idx
  on public.staff_banners (hotel)
  where ended_at is null and archived_at is null;

create index if not exists staff_banners_created_by_idx
  on public.staff_banners (created_by);

create or replace function private.staff_banner_is_active(b public.staff_banners)
returns boolean
language sql
stable
set search_path = ''
as $$
  select b.ended_at is null
    and b.archived_at is null
    and (
      b.expires_on is null
      or b.expires_on >= ((pg_catalog.now() at time zone 'America/Chicago')::date)
    )
$$;

comment on function private.staff_banner_is_active(public.staff_banners) is
  'True when a banner has not been ended or archived and has not passed its inclusive Chicago expiry date.';

revoke all on function private.staff_banner_is_active(public.staff_banners) from public, anon, authenticated;
grant execute on function private.staff_banner_is_active(public.staff_banners) to authenticated;

create or replace function private.staff_banner_targets_user(b public.staff_banners, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.profiles p
     where p.user_id = p_user
       and p.active is true
       and p.hotel_id is not distinct from b.hotel
       and (
         b.audience_all
         or p.user_id = any (b.audience_user_ids)
         or private.staff_banner_keys(p.role) && b.audience_roles
       )
  )
$$;

comment on function private.staff_banner_targets_user(public.staff_banners, uuid) is
  'True when an active profile at the banner hotel is in the union of all-staff, chosen roles or departments, and chosen people.';

revoke all on function private.staff_banner_targets_user(public.staff_banners, uuid) from public, anon, authenticated;
grant execute on function private.staff_banner_targets_user(public.staff_banners, uuid) to authenticated;

create or replace function private.staff_banners_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'staff banners cannot be deleted';
  end if;
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.hotel := old.hotel;
    new.message_en := old.message_en;
    new.message_es := old.message_es;
    new.audience_all := old.audience_all;
    new.audience_roles := old.audience_roles;
    new.audience_user_ids := old.audience_user_ids;
    new.priority := old.priority;
    new.expires_on := old.expires_on;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    if old.ended_at is not null then
      new.ended_at := old.ended_at;
    end if;
    if old.archived_at is not null then
      new.archived_at := old.archived_at;
    end if;
    new.updated_at := pg_catalog.now();
  end if;
  if tg_op = 'INSERT' then
    if new.created_by is null then
      new.created_by := (select auth.uid());
    end if;
    new.message_en := btrim(new.message_en);
    if new.message_es is not null then
      new.message_es := nullif(btrim(new.message_es), '');
    end if;
    if new.audience_roles is null then
      new.audience_roles := '{}'::text[];
    end if;
    if new.audience_user_ids is null then
      new.audience_user_ids := '{}'::uuid[];
    end if;
    if cardinality(new.audience_user_ids) > 0 and exists (
      select 1
        from unnest(new.audience_user_ids) as uid
       where not exists (
         select 1
           from public.profiles p
          where p.user_id = uid
            and p.hotel_id is not distinct from new.hotel
            and p.active is true
       )
    ) then
      raise exception 'not allowed';
    end if;
    new.updated_at := pg_catalog.now();
  end if;
  return new;
end;
$$;

revoke all on function private.staff_banners_guard() from public, anon, authenticated;

drop trigger if exists staff_banners_guard on public.staff_banners;
create trigger staff_banners_guard
  before insert or update or delete on public.staff_banners
  for each row execute function private.staff_banners_guard();

alter table public.staff_banners enable row level security;
alter table public.staff_banners replica identity full;

create policy staff_banners_select on public.staff_banners
  for select to authenticated
  using (
    (
      (select private.is_above())
      or hotel = any ((select private.my_hotels())::text[])
    )
    and (
      (select private.is_above())
      or (select private.my_role()) in ('gm'::public.app_role, 'agm'::public.app_role)
      or (
        private.staff_banner_is_active(staff_banners)
        and private.staff_banner_targets_user(staff_banners, (select auth.uid()))
      )
    )
  );

create policy staff_banners_insert on public.staff_banners
  for insert to authenticated
  with check (
    (
      (select private.is_above())
      or (select private.is_mgr_of(hotel))
    )
    and (created_by is null or created_by = (select auth.uid()))
  );

create policy staff_banners_update on public.staff_banners
  for update to authenticated
  using (
    (select private.is_above())
    or (select private.is_mgr_of(hotel))
  )
  with check (
    (select private.is_above())
    or (select private.is_mgr_of(hotel))
  );

revoke all on table public.staff_banners from public, anon, authenticated;
grant select, insert, update on table public.staff_banners to authenticated;
grant usage, select on sequence public.staff_banners_id_seq to authenticated;

create table if not exists public.staff_banner_acks (
  banner_id bigint not null references public.staff_banners (id),
  user_id uuid not null references public.profiles (user_id),
  hotel text not null references public.hotels (id),
  acknowledged_at timestamptz not null default pg_catalog.now(),
  primary key (banner_id, user_id)
);

comment on table public.staff_banner_acks is
  'One acknowledgement per targeted staff member for a team banner. Insert-only. Rows are never updated or deleted.';

create index if not exists staff_banner_acks_hotel_idx
  on public.staff_banner_acks (hotel, banner_id);

create index if not exists staff_banner_acks_user_idx
  on public.staff_banner_acks (user_id);

create or replace function private.staff_banner_acks_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'staff banner acknowledgements cannot be deleted';
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'staff banner acknowledgements cannot be updated';
  end if;
  return new;
end;
$$;

revoke all on function private.staff_banner_acks_guard() from public, anon, authenticated;

drop trigger if exists staff_banner_acks_guard on public.staff_banner_acks;
create trigger staff_banner_acks_guard
  before update or delete on public.staff_banner_acks
  for each row execute function private.staff_banner_acks_guard();

alter table public.staff_banner_acks enable row level security;
alter table public.staff_banner_acks replica identity full;

create policy staff_banner_acks_select on public.staff_banner_acks
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_above())
    or (select private.is_mgr_of(hotel))
  );

create policy staff_banner_acks_insert on public.staff_banner_acks
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
        from public.staff_banners b
       where b.id = banner_id
         and b.hotel = staff_banner_acks.hotel
         and private.staff_banner_is_active(b)
         and private.staff_banner_targets_user(b, (select auth.uid()))
    )
  );

revoke all on table public.staff_banner_acks from public, anon, authenticated;
grant select, insert on table public.staff_banner_acks to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'staff_banners'
    ) then
      execute 'alter publication supabase_realtime add table public.staff_banners';
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'staff_banner_acks'
    ) then
      execute 'alter publication supabase_realtime add table public.staff_banner_acks';
    end if;
  end if;
end $$;
