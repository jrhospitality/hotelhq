-- One acknowledgement when a GM or AGM reviews a work order that was closed.
-- Either leader's acknowledgement counts for both, same as a missed checklist.
-- Additive only. Does not alter work_orders or any existing table.
-- Not applied by this change. Review and run it when you are ready.
-- Demo mode does not call this database.
-- The app hides Acknowledge until list_work_order_close_acks exists.

create table if not exists public.work_order_close_acks (
  work_order_id bigint primary key,
  hotel_id text not null check (hotel_id in ('MSPWE', 'MSPAM', 'MSPMS')),
  acked_by uuid references public.profiles (user_id),
  acked_at timestamptz not null default pg_catalog.now(),
  acked_name text not null default '' check (char_length(acked_name) <= 80)
);

comment on table public.work_order_close_acks is
  'One GM or AGM acknowledgement per closed work order. work_order_id matches work_orders.id. The first acknowledgement stands for both leaders.';

comment on column public.work_order_close_acks.acked_by is
  'The GM, AGM, or Above Property user who acknowledged the closed work order.';

comment on column public.work_order_close_acks.acked_at is
  'When that acknowledgement was recorded. Set by the database clock.';

create index if not exists work_order_close_acks_hotel_idx
  on public.work_order_close_acks (hotel_id, acked_at desc);

alter table public.work_order_close_acks enable row level security;

revoke all on table public.work_order_close_acks from public, anon, authenticated;

create or replace function public.list_work_order_close_acks(p_hotel text)
returns table (
  work_order_id bigint,
  hotel_id text,
  acked_at timestamptz,
  acked_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $list$
begin
  if (select auth.uid()) is null or p_hotel is null or not (select private.is_mgr_of(p_hotel)) then
    raise exception 'not allowed';
  end if;
  return query
  select a.work_order_id, a.hotel_id, a.acked_at, a.acked_name
  from public.work_order_close_acks a
  where a.hotel_id = p_hotel
  order by a.acked_at desc, a.work_order_id;
end
$list$;

comment on function public.list_work_order_close_acks(text) is
  'Acknowledgements for closed work orders at one hotel. GM, AGM, or Above Property only.';

revoke all on function public.list_work_order_close_acks(text) from public, anon;
grant execute on function public.list_work_order_close_acks(text) to authenticated;

create or replace function public.acknowledge_work_order_close(p_work_order_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $ack$
declare
  v_hotel text;
  v_name text;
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
  select p.name into v_name
  from public.profiles p
  where p.user_id = (select auth.uid());
  insert into public.work_order_close_acks (
    work_order_id, hotel_id, acked_by, acked_at, acked_name
  ) values (
    p_work_order_id,
    v_hotel,
    (select auth.uid()),
    pg_catalog.now(),
    pg_catalog.left(pg_catalog.btrim(coalesce(v_name, '')), 80)
  )
  on conflict (work_order_id) do nothing;
end
$ack$;

comment on function public.acknowledge_work_order_close(bigint) is
  'GM, AGM, or Above Property acknowledges one closed work order for its hotel. The first acknowledgement counts for both leaders.';

revoke all on function public.acknowledge_work_order_close(bigint) from public, anon;
grant execute on function public.acknowledge_work_order_close(bigint) to authenticated;
