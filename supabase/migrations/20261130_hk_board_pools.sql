-- Housekeepers-today picker on the Rooms board. Additive only: one new
-- table, a guard, RLS, grants, Realtime, and an insert policy so existing
-- assignment moves can be logged on hk_reassignments. Nothing is deleted.

create table if not exists public.hk_board_pools (
  id bigint generated always as identity primary key,
  hotel_id text not null references public.hotels (id),
  work_date date not null,
  user_ids uuid[] not null default '{}'::uuid[],
  names text[] not null default '{}'::text[],
  updated_by uuid references public.profiles (user_id),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint hk_board_pools_hotel_date unique (hotel_id, work_date)
);

comment on table public.hk_board_pools is
  'Housekeepers selected for room assignment at one hotel on one Chicago date. Shared by leads. Rows are updated, never deleted.';

comment on column public.hk_board_pools.user_ids is
  'Selected staff profile ids at this hotel. Empty when only example or local names are stored.';

comment on column public.hk_board_pools.names is
  'Selected display names for the same people, used when a profile id is not available.';

create index if not exists hk_board_pools_hotel_date_idx
  on public.hk_board_pools (hotel_id, work_date);

create or replace function private.hk_board_pools_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'housekeeper boards cannot be deleted';
  end if;
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.hotel_id := old.hotel_id;
    new.work_date := old.work_date;
  end if;
  if new.user_ids is null then
    new.user_ids := '{}'::uuid[];
  end if;
  if new.names is null then
    new.names := '{}'::text[];
  end if;
  if cardinality(new.user_ids) > 0 and exists (
    select 1
      from unnest(new.user_ids) as uid
     where not exists (
       select 1
         from public.profiles p
        where p.user_id = uid
          and p.hotel_id is not distinct from new.hotel_id
          and p.active is true
     )
  ) then
    raise exception 'not allowed';
  end if;
  if new.updated_by is null then
    new.updated_by := (select auth.uid());
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

comment on function private.hk_board_pools_guard() is
  'Blocks deletes, keeps hotel and date fixed, and checks selected people belong to the hotel.';

revoke all on function private.hk_board_pools_guard() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'hk_board_pools_guard'
      and tgrelid = 'public.hk_board_pools'::regclass
  ) then
    create trigger hk_board_pools_guard
      before insert or update or delete on public.hk_board_pools
      for each row execute function private.hk_board_pools_guard();
  end if;
end $$;

alter table public.hk_board_pools enable row level security;
alter table public.hk_board_pools replica identity full;

create policy hk_board_pools_select on public.hk_board_pools
  for select to authenticated
  using (
    (select private.is_above())
    or (select private.is_mgr_of(hotel_id))
    or (
      hotel_id = (select private.my_hotel())
      and (select private.my_role()) = 'hk_lead'::public.app_role
    )
  );

create policy hk_board_pools_insert on public.hk_board_pools
  for insert to authenticated
  with check (
    (select private.is_above())
    or (select private.is_mgr_of(hotel_id))
    or (
      hotel_id = (select private.my_hotel())
      and (select private.my_role()) = 'hk_lead'::public.app_role
    )
  );

create policy hk_board_pools_update on public.hk_board_pools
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

revoke all on table public.hk_board_pools from public, anon, authenticated;
grant select, insert, update on table public.hk_board_pools to authenticated;
grant usage, select on sequence public.hk_board_pools_id_seq to authenticated;

-- Existing move log: leads can insert a row when a room changes hands.
-- Policies are created only when missing. No delete grant is added.

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'hk_reassignments'
      and policyname = 'hk_reassignments_insert'
  ) then
    execute $policy$
      create policy hk_reassignments_insert on public.hk_reassignments
        for insert to authenticated
        with check (
          (select private.is_above())
          or (select private.is_mgr_of(hotel_id))
          or (
            hotel_id = (select private.my_hotel())
            and (select private.my_role()) = 'hk_lead'::public.app_role
          )
        )
    $policy$;
  end if;
end $$;

grant select, insert on table public.hk_reassignments to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'hk_board_pools'
    ) then
      execute 'alter publication supabase_realtime add table public.hk_board_pools';
    end if;
  end if;
end $$;
