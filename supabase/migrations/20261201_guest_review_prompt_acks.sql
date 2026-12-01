-- Acknowledgements for GM/AGM guest-review suggestions on the Daily Briefing.
-- Additive only. Does not store the comment, a guest name, or a room.
-- A row means the GM or AGM of that hotel acknowledged the suggestion.
-- Above Property is not granted this list.
-- Demo mode does not call this database.
-- Not applied until the migration is run on the project.

create table if not exists public.guest_review_prompt_acks (
  survey_id bigint primary key references public.guest_surveys (id) on delete cascade,
  hotel text not null check (hotel in ('MSPWE', 'MSPAM', 'MSPMS')),
  acknowledged_at timestamptz not null default pg_catalog.now(),
  acknowledged_by uuid default auth.uid() references public.profiles (user_id),
  acknowledged_name text not null default '' check (char_length(acknowledged_name) <= 80)
);

comment on table public.guest_review_prompt_acks is
  'One acknowledgement per stored guest survey. The comment text is not copied here.';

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
  survey_id bigint,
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
  select a.survey_id, a.acknowledged_at, a.acknowledged_name
  from public.guest_review_prompt_acks a
  where a.hotel = p_hotel
  order by a.acknowledged_at desc, a.survey_id;
end
$list$;

comment on function public.list_guest_review_prompt_acks(text) is
  'Acknowledgements for guest-review suggestions at the caller''s hotel. GM and AGM only.';

revoke all on function public.list_guest_review_prompt_acks(text) from public, anon;
grant execute on function public.list_guest_review_prompt_acks(text) to authenticated;

create or replace function public.acknowledge_guest_review_prompt(p_survey_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $ack$
declare
  v_hotel text;
  v_name text;
begin
  if (select auth.uid()) is null or p_survey_id is null then
    raise exception 'not allowed';
  end if;
  select s.hotel into v_hotel
  from public.guest_surveys s
  where s.id = p_survey_id;
  if v_hotel is null or not private.guest_review_prompt_leader(v_hotel) then
    raise exception 'not allowed';
  end if;
  select p.name into v_name
  from public.profiles p
  where p.user_id = (select auth.uid());
  insert into public.guest_review_prompt_acks (
    survey_id, hotel, acknowledged_at, acknowledged_by, acknowledged_name
  ) values (
    p_survey_id,
    v_hotel,
    pg_catalog.now(),
    (select auth.uid()),
    pg_catalog.left(pg_catalog.btrim(coalesce(v_name, '')), 80)
  )
  on conflict (survey_id) do nothing;
end
$ack$;

comment on function public.acknowledge_guest_review_prompt(bigint) is
  'GM or AGM acknowledges one stored survey suggestion for their hotel. Does not create a ticket or post points.';

revoke all on function public.acknowledge_guest_review_prompt(bigint) from public, anon;
grant execute on function public.acknowledge_guest_review_prompt(bigint) to authenticated;
