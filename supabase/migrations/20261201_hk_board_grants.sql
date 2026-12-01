-- Let a listed person make the housekeeping board at one hotel.
-- Additive: one new table, two helpers, and in-place policy replacements.
-- The previous checks stay: above-property, a GM or AGM at the hotel, and an
-- active housekeeping lead at that hotel. A grant row is the only new path.
-- It does not change a profile role or a hotel feature switch.
-- Not applied by this change. Review and run it when you are ready.

create table if not exists public.hk_board_grants (
  user_id uuid not null references public.profiles (user_id),
  hotel_id text not null references public.hotels (id),
  active boolean not null default true,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (user_id, hotel_id)
);

comment on table public.hk_board_grants is
  'One active row lets that profile make the housekeeping board at that hotel. It does not change their role.';

create index if not exists hk_board_grants_user_active_idx
  on public.hk_board_grants (user_id)
  where active;

alter table public.hk_board_grants enable row level security;

create or replace function private.hk_board_granted(h text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.hk_board_grants g
      join public.profiles p on p.user_id = g.user_id
     where g.user_id = (select auth.uid())
       and g.hotel_id = h
       and g.active
       and p.active
       and p.hotel_id = h
  );
$$;

comment on function private.hk_board_granted(text) is
  'True when the signed-in profile has an active housekeeping-board grant at this hotel.';

revoke all on function private.hk_board_granted(text) from public, anon, authenticated;
grant execute on function private.hk_board_granted(text) to authenticated;

create or replace function private.can_make_hk_board(h text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (select private.is_above())
    or (select private.is_mgr_of(h))
    or (
      h is not null
      and h = (select private.my_hotel())
      and (select private.my_role()) = 'hk_lead'::public.app_role
    )
    or (select private.hk_board_granted(h));
$$;

comment on function private.can_make_hk_board(text) is
  'Above-property, GM or AGM at the hotel, the active housekeeping lead at that hotel, or an active grant at that hotel.';

revoke all on function private.can_make_hk_board(text) from public, anon, authenticated;
grant execute on function private.can_make_hk_board(text) to authenticated;

drop policy if exists hk_board_grants_select on public.hk_board_grants;
create policy hk_board_grants_select on public.hk_board_grants
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and active
  );

revoke all on table public.hk_board_grants from public, anon, authenticated;
grant select on table public.hk_board_grants to authenticated;

-- Same writers as before, plus a grant at this hotel. No delete policy is added.

drop policy if exists hk_board_pools_select on public.hk_board_pools;
create policy hk_board_pools_select on public.hk_board_pools
  for select to authenticated
  using ((select private.can_make_hk_board(hotel_id)));

drop policy if exists hk_board_pools_insert on public.hk_board_pools;
create policy hk_board_pools_insert on public.hk_board_pools
  for insert to authenticated
  with check ((select private.can_make_hk_board(hotel_id)));

drop policy if exists hk_board_pools_update on public.hk_board_pools;
create policy hk_board_pools_update on public.hk_board_pools
  for update to authenticated
  using ((select private.can_make_hk_board(hotel_id)))
  with check ((select private.can_make_hk_board(hotel_id)));

drop policy if exists hk_reassignments_insert on public.hk_reassignments;
create policy hk_reassignments_insert on public.hk_reassignments
  for insert to authenticated
  with check ((select private.can_make_hk_board(hotel_id)));

-- One active housekeeper at Golden Valley. The role and hotel checks refuse
-- the row when that profile is not an active housekeeper there.
insert into public.hk_board_grants (user_id, hotel_id)
select p.user_id, p.hotel_id
from public.profiles p
where p.user_id = '13e7faac-ef95-40f0-8761-dd8c4f1dfeb2'::uuid
  and p.hotel_id = 'MSPWE'
  and p.role = 'housekeeper'::public.app_role
  and p.active is true
on conflict (user_id, hotel_id) do nothing;
