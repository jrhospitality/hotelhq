-- Do not apply this file from the pull request.
-- Run it by hand after review. It is not a migration.
--
-- Golden Valley (MSPWE) front desk templates 8, 9, and 10.
-- Adds through = 2026-12-31 on the cash checklist lines that are already
-- there: drawer counts, the "drawer is not $300" step, and cash drops,
-- in English and Spanish.
--
-- A checklist dated on or before 2026-12-31 still shows the line.
-- A checklist dated 2027-01-01 or later does not.
-- The line stays in the template. checklist_runs and cash_counts are
-- not changed, so completed answers and counts stay.
--
-- Hampton has no cash checklist lines. SpringHill's bartender list is
-- left as it is. This statement does not enable either hotel.

update public.checklist_templates t
set items = (
  select coalesce(jsonb_agg(
    case
      when jsonb_typeof(e.item) = 'object'
       and (
         (
           coalesce(e.item->>'type', '') = 'amount'
           and coalesce(e.item->>'count', '') in ('start', 'end', 'drop')
         )
         or coalesce(e.item->>'en', '') ~* 'drawer is not \$300'
         or coalesce(e.item->>'es', '') ~* 'caja no tiene \$300'
       )
       and coalesce(e.item->>'en', '') !~* 'count the bank|staff portal'
       and coalesce(e.item->>'es', '') !~* 'cuente la caja \(fondo\)|haga el dep[oó]sito'
      then e.item || jsonb_build_object('through', '2026-12-31')
      else e.item
    end
    order by e.ord
  ), t.items)
  from jsonb_array_elements(coalesce(t.items, '[]'::jsonb)) with ordinality as e(item, ord)
)
where t.hotel_id = 'MSPWE'
  and t.department = 'front_desk'
  and t.id in (8, 9, 10);
