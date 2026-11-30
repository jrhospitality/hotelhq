-- Show today's acknowledged Golden Valley missed checklists in the Daily
-- Briefing as compact rows. Additive only: no table drops, no deletes, and
-- no changes to how notices are recorded. Drops the list function only so
-- its return type can add acknowledged_at, acknowledged_by, and
-- acknowledged_name.

create index if not exists checklist_overdue_acked_day_idx
  on public.checklist_overdue_notices (hotel_id, acknowledged_at)
  where acknowledged_at is not null;

drop function if exists public.list_mspwe_missed_checklists();

create function public.list_mspwe_missed_checklists()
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
    coalesce(t.name, 'Checklist'),
    coalesce(t.name_es, t.name, 'Lista'),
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
  'Missed Golden Valley checklists for the MSPWE GM, AGM, or JR Corporate, including notices acknowledged today in America/Chicago.';

revoke all on function public.list_mspwe_missed_checklists() from public, anon;
grant execute on function public.list_mspwe_missed_checklists() to authenticated;
