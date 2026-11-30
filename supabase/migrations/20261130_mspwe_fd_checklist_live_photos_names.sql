-- Additive follow-up for Golden Valley front desk checklists:
-- require a photo on start and end drawer counts, and replace first names
-- in item text with "a manager" / "maintenance". No deletes.

with typed(template_id, n, extra) as (
  values
    (8,  2, '{"photo":"required"}'::jsonb),
    (8, 38, '{"photo":"required"}'::jsonb),
    (9,  2, '{"photo":"required"}'::jsonb),
    (9, 22, '{"photo":"required"}'::jsonb),
    (10,  2, '{"photo":"required"}'::jsonb),
    (10, 33, '{"photo":"required"}'::jsonb)
)
update public.checklist_templates t
set items = (
  select coalesce(jsonb_agg(
    (
      jsonb_set(
        jsonb_set(coalesce(e.item, '{}'::jsonb), '{en}', to_jsonb(
          replace(replace(coalesce(e.item->>'en', ''), 'Efran', 'maintenance'), 'Larry or Management', 'a manager')
        ), true),
        '{es}', to_jsonb(
          replace(replace(coalesce(e.item->>'es', ''), 'Efran', 'mantenimiento'), 'Larry o a la gerencia', 'un gerente')
        ), true
      ) || coalesce(x.extra, '{}'::jsonb)
    )
    order by e.ord
  ), t.items)
  from jsonb_array_elements(coalesce(t.items, '[]'::jsonb)) with ordinality as e(item, ord)
  left join typed x
    on x.template_id = t.id
   and x.n = nullif(e.item->>'n', '')::integer
)
where t.id in (8, 9, 10)
  and t.hotel_id = 'MSPWE'
  and t.department = 'front_desk';
