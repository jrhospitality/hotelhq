-- NOT APPLIED. Do not run this against live until someone applies it on purpose.
-- Golden Valley front desk templates only (MSPWE, ids 8, 9, 10).
-- Drops AM n=12, the Authorized Payment Report, and does not renumber any other n.
-- Appends one checkbox, Print emergency reports, on templates 8, 9, and 10.
-- Does not update checklist_runs, so saved result keys stay aligned.

update public.checklist_templates t
set items = (
  select coalesce(jsonb_agg(e.item order by e.ord), '[]'::jsonb)
  from jsonb_array_elements(coalesce(t.items, '[]'::jsonb)) with ordinality as e(item, ord)
  where not (
    t.id = 8
    and coalesce(e.item->>'n', '') = '12'
    and e.item->>'en' = 'Run the Authorized Payment Report: Reports → HotelKey → Authorized Payment'
  )
)
where t.id = 8
  and t.hotel_id = 'MSPWE'
  and t.department = 'front_desk'
  and exists (
    select 1
    from jsonb_array_elements(coalesce(t.items, '[]'::jsonb)) item
    where coalesce(item->>'n', '') = '12'
      and item->>'en' = 'Run the Authorized Payment Report: Reports → HotelKey → Authorized Payment'
  );

update public.checklist_templates t
set items = coalesce(t.items, '[]'::jsonb) || jsonb_build_array(
  jsonb_build_object(
    'n', (
      select coalesce(max((item->>'n')::int), 0) + 1
      from jsonb_array_elements(coalesce(t.items, '[]'::jsonb)) item
      where (item->>'n') ~ '^[0-9]+$'
    ),
    'en', 'Print emergency reports',
    'es', 'Imprimir reportes de emergencia'
  )
)
where t.id in (8, 9, 10)
  and t.hotel_id = 'MSPWE'
  and t.department = 'front_desk'
  and not exists (
    select 1
    from jsonb_array_elements(coalesce(t.items, '[]'::jsonb)) item
    where item->>'en' = 'Print emergency reports'
  );
