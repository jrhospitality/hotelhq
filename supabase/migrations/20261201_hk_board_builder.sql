-- One active housekeeper can build the housekeeping board at their own hotel.
-- Additive: a nullable profile flag, a guard so a signed-in session cannot
-- flip it, and extra RLS policies. Existing role policies stay as they are.
-- No row is updated here. Default is false, so nobody new can build the board.
-- Does not change roles, activate accounts, or turn on another hotel.

alter table public.profiles
  add column if not exists can_build_hk_board boolean default false;

comment on column public.profiles.can_build_hk_board is
  'When true, this active housekeeper can build the housekeeping board at their own hotel. Null and false cannot. A signed-in session cannot change it.';

create or replace function private.protect_hk_board_flag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    if tg_op = 'INSERT' then
      new.can_build_hk_board := false;
    elsif new.can_build_hk_board is distinct from old.can_build_hk_board then
      new.can_build_hk_board := old.can_build_hk_board;
    end if;
  end if;
  return new;
end;
$$;

comment on function private.protect_hk_board_flag() is
  'Keeps can_build_hk_board unchanged for any signed-in session. The SQL editor, where auth.uid() is null, can set it for one user id.';

revoke all on function private.protect_hk_board_flag() from public, anon, authenticated;

drop trigger if exists profiles_protect_hk_board_flag on public.profiles;
create trigger profiles_protect_hk_board_flag
  before insert or update on public.profiles
  for each row execute function private.protect_hk_board_flag();

-- Turn the flag on for one active housekeeper. Run in the SQL editor, not
-- from the app. auth.uid() must be null or the guard puts the flag back.
-- Pass the user id as $1. Do not put a name in this statement.
--
-- select auth.uid() is null;
-- update public.profiles
--    set can_build_hk_board = true
--  where user_id = $1::uuid
--    and active is true
--    and role = 'housekeeper'::public.app_role
--    and hotel_id is not null;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'hk_board_pools'
      and policyname = 'hk_board_pools_builder_select'
  ) then
    execute $policy$
      create policy hk_board_pools_builder_select on public.hk_board_pools
        for select to authenticated
        using (
          hotel_id = (select private.my_hotel())
          and (select private.my_role()) = 'housekeeper'::public.app_role
          and coalesce((
            select p.can_build_hk_board
            from public.profiles p
            where p.user_id = (select auth.uid())
              and p.active is true
              and p.hotel_id = (select private.my_hotel())
          ), false) is true
        )
    $policy$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'hk_board_pools'
      and policyname = 'hk_board_pools_builder_insert'
  ) then
    execute $policy$
      create policy hk_board_pools_builder_insert on public.hk_board_pools
        for insert to authenticated
        with check (
          hotel_id = (select private.my_hotel())
          and (select private.my_role()) = 'housekeeper'::public.app_role
          and coalesce((
            select p.can_build_hk_board
            from public.profiles p
            where p.user_id = (select auth.uid())
              and p.active is true
              and p.hotel_id = (select private.my_hotel())
          ), false) is true
        )
    $policy$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'hk_board_pools'
      and policyname = 'hk_board_pools_builder_update'
  ) then
    execute $policy$
      create policy hk_board_pools_builder_update on public.hk_board_pools
        for update to authenticated
        using (
          hotel_id = (select private.my_hotel())
          and (select private.my_role()) = 'housekeeper'::public.app_role
          and coalesce((
            select p.can_build_hk_board
            from public.profiles p
            where p.user_id = (select auth.uid())
              and p.active is true
              and p.hotel_id = (select private.my_hotel())
          ), false) is true
        )
        with check (
          hotel_id = (select private.my_hotel())
          and (select private.my_role()) = 'housekeeper'::public.app_role
          and coalesce((
            select p.can_build_hk_board
            from public.profiles p
            where p.user_id = (select auth.uid())
              and p.active is true
              and p.hotel_id = (select private.my_hotel())
          ), false) is true
        )
    $policy$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'hk_reassignments'
      and policyname = 'hk_reassignments_builder_insert'
  ) then
    execute $policy$
      create policy hk_reassignments_builder_insert on public.hk_reassignments
        for insert to authenticated
        with check (
          hotel_id = (select private.my_hotel())
          and (select private.my_role()) = 'housekeeper'::public.app_role
          and coalesce((
            select p.can_build_hk_board
            from public.profiles p
            where p.user_id = (select auth.uid())
              and p.active is true
              and p.hotel_id = (select private.my_hotel())
          ), false) is true
        )
    $policy$;
  end if;
end $$;
