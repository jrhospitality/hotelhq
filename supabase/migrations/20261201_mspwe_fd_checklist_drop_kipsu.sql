-- Drop Kipsu from future Golden Valley front desk checklists.
-- Rewrites public.checklist_templates.items on templates 8, 9, and 10.
-- Template rows stay. Completed checklist history stays.
-- Other steps keep their n, so a saved answer stays on the same step.
-- The night-audit login step stays. Only the Kipsu name is removed from it.
-- Apply this in the live project after review. This pull request does not run it.

update public.checklist_templates t
set items = (
  select coalesce(
    jsonb_agg(
      case
        when e.item->>'en' = 'Log into systems: HotelKey, FD Email, Kipsu, and Concerto' then
          jsonb_set(
            jsonb_set(
              e.item,
              '{en}',
              to_jsonb('Log into systems: HotelKey, FD Email, and Concerto'::text),
              true
            ),
            '{es}',
            to_jsonb('Inicia sesión en los sistemas: HotelKey, correo de recepción y Concerto'::text),
            true
          )
        else e.item
      end
      order by e.ord
    ),
    '[]'::jsonb
  )
  from jsonb_array_elements(coalesce(t.items, '[]'::jsonb)) with ordinality as e(item, ord)
  where e.item->>'en' = 'Log into systems: HotelKey, FD Email, Kipsu, and Concerto'
     or (
       coalesce(e.item->>'en', '') not ilike '%kipsu%'
       and coalesce(e.item->>'es', '') not ilike '%kipsu%'
       and not (jsonb_typeof(e.item) = 'string' and (e.item #>> '{}') ilike '%kipsu%')
     )
)
where t.id in (8, 9, 10)
  and t.hotel_id = 'MSPWE'
  and t.department = 'front_desk'
  and coalesce(t.items::text, '') ilike '%kipsu%';
