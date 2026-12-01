-- Acknowledgements for GM/AGM guest-review suggestions.
-- Additive only. Does not store the comment, a guest name, or a room.
-- One row per stored guest_surveys or guest_reviews comment.
-- Above Property is not granted a portfolio inbox.
-- Demo mode does not call this database.
-- Not applied until the migration is run on the project.

create table if not exists public.guest_review_prompt_acks (
  source text not null check (source in ('guest_surveys', 'guest_reviews')),
  source_id bigint not null,
  hotel text not null check (hotel in ('MSPWE', 'MSPAM', 'MSPMS')),
  acknowledged_at timestamptz not null default pg_catalog.now(),
  acknowledged_by uuid default auth.uid() references public.profiles (user_id),
  acknowledged_name text not null default '' check (char_length(acknowledged_name) <= 80),
  primary key (source, source_id)
);

comment on table public.guest_review_prompt_acks is
  'One acknowledgement per stored guest comment. The comment text is not copied here.';

create index if not exists guest_review_prompt_acks_hotel_idx
  on public.guest_review_prompt_acks (hotel, acknowledged_at desc);

alter table public.guest_review_prompt_acks enable row level security;

revoke all on table public.guest_review_prompt_acks from public, anon, authenticated;

create or replace function private.guest_review_prompt_leader(p_hotel text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.my_role()) in ('gm', 'agm')
    and not (select private.is_above())
    and p_hotel in ('MSPWE', 'MSPAM', 'MSPMS')
    and p_hotel = any ((select private.my_hotels())::text[]);
$$;

revoke all on function private.guest_review_prompt_leader(text) from public, anon;
grant execute on function private.guest_review_prompt_leader(text) to authenticated;

create or replace function public.list_guest_review_prompt_acks(p_hotel text)
returns table (
  source text,
  source_id bigint,
  acknowledged_at timestamptz,
  acknowledged_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $list$
begin
  if (select auth.uid()) is null or not private.guest_review_prompt_leader(p_hotel) then
    raise exception 'not allowed';
  end if;
  return query
  select a.source, a.source_id, a.acknowledged_at, a.acknowledged_name
  from public.guest_review_prompt_acks a
  where a.hotel = p_hotel
  order by a.acknowledged_at desc, a.source, a.source_id;
end
$list$;

comment on function public.list_guest_review_prompt_acks(text) is
  'Acknowledgements for guest-review suggestions at the caller hotel. GM and AGM only.';

revoke all on function public.list_guest_review_prompt_acks(text) from public, anon;
grant execute on function public.list_guest_review_prompt_acks(text) to authenticated;

create or replace function public.acknowledge_guest_review_prompt(p_source text, p_source_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $ack$
declare
  v_hotel text;
  v_name text;
begin
  if (select auth.uid()) is null or p_source_id is null then
    raise exception 'not allowed';
  end if;
  if p_source = 'guest_surveys' then
    select s.hotel into v_hotel from public.guest_surveys s where s.id = p_source_id;
  elsif p_source = 'guest_reviews' then
    select r.hotel_id into v_hotel from public.guest_reviews r where r.id = p_source_id;
  else
    raise exception 'not allowed';
  end if;
  if v_hotel is null or not private.guest_review_prompt_leader(v_hotel) then
    raise exception 'not allowed';
  end if;
  select p.name into v_name
  from public.profiles p
  where p.user_id = (select auth.uid());
  insert into public.guest_review_prompt_acks (
    source, source_id, hotel, acknowledged_at, acknowledged_by, acknowledged_name
  ) values (
    p_source,
    p_source_id,
    v_hotel,
    pg_catalog.now(),
    (select auth.uid()),
    pg_catalog.left(pg_catalog.btrim(coalesce(v_name, '')), 80)
  )
  on conflict (source, source_id) do nothing;
end
$ack$;

comment on function public.acknowledge_guest_review_prompt(text, bigint) is
  'GM or AGM acknowledges one stored comment for their hotel. Does not create a ticket or post points.';

revoke all on function public.acknowledge_guest_review_prompt(text, bigint) from public, anon;
grant execute on function public.acknowledge_guest_review_prompt(text, bigint) to authenticated;
