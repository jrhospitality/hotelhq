-- A missed Golden Valley property walk uses the same Daily Briefing notice
-- as a missed checklist. The walk is one shared job: when either assigned
-- GM or AGM finishes it, both assignment rows get completed_at, so neither
-- is recorded here. Additive only. Does not update or delete property_walks,
-- checklist_runs, or existing notices. Does not turn on another hotel.

create or replace function private.notify_mspwe_overdue_checklists()
returns integer
language plpgsql
security definer
set search_path = ''
as $overdue$
declare
  v_count integer := 0;
begin
  insert into public.checklist_overdue_notices (assignment_id, hotel_id)
  select d.id, d.hotel_id
  from public.daily_assignments d
  where d.hotel_id = 'MSPWE'
    and d.kind in ('checklist', 'walk')
    and d.completed_at is null
    and d.due_at is not null
    and d.due_at <= pg_catalog.now()
  on conflict (assignment_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end
$overdue$;

comment on function private.notify_mspwe_overdue_checklists() is
  'Inserts one checklist_overdue_notices row per unfinished Golden Valley checklist or property walk after due_at. Does not notify, push, or rewrite property_walks.';

revoke all on function private.notify_mspwe_overdue_checklists() from public, anon, authenticated;

create or replace function public.list_mspwe_missed_checklists()
returns table (
  assignment_id bigint,
  person_name text,
  checklist_en text,
  checklist_es text,
  due_at timestamptz,
  acknowledged_at timestamptz,
  acknowledged_by uuid,
  acknowledged_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $list$
declare
  v_day_start timestamptz;
begin
  if (select auth.uid()) is null or not (select private.is_mgr_of('MSPWE')) then
    raise exception 'not allowed';
  end if;
  v_day_start := (
    date_trunc('day', pg_catalog.timezone('America/Chicago', pg_catalog.now()))
    at time zone 'America/Chicago'
  );
  return query
  select
    n.assignment_id,
    pr.name,
    case when d.kind = 'walk' then 'Property walk' else coalesce(t.name, 'Checklist') end,
    case when d.kind = 'walk' then 'Recorrido de la propiedad' else coalesce(t.name_es, t.name, 'Lista') end,
    d.due_at,
    n.acknowledged_at,
    n.acknowledged_by,
    ackpr.name
  from public.checklist_overdue_notices n
  join public.daily_assignments d on d.id = n.assignment_id
  left join public.profiles pr on pr.user_id = d.employee
  left join public.checklist_templates t on t.id = d.template_id
  left join public.profiles ackpr on ackpr.user_id = n.acknowledged_by
  where n.hotel_id = 'MSPWE'
    and (n.acknowledged_at is null or n.acknowledged_at >= v_day_start)
  order by (n.acknowledged_at is not null), d.due_at, n.assignment_id;
end
$list$;

comment on function public.list_mspwe_missed_checklists() is
  'Missed Golden Valley checklists and property walks for the MSPWE GM, AGM, or JR Corporate, including notices acknowledged today in America/Chicago.';

revoke all on function public.list_mspwe_missed_checklists() from public, anon;
grant execute on function public.list_mspwe_missed_checklists() to authenticated;
