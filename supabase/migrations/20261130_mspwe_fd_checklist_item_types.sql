-- Additive input types on Golden Valley front desk checklist items
-- (templates 8, 9, 10). Merges type fields onto existing JSON items by n.
-- Does not change item text, delete rows, or drop columns.

with typed(template_id, n, extra) as (
  values
    (8,  2, '{"type":"amount","count":"start","expected":300,"required":true}'::jsonb),
    (8,  4, '{"type":"number","unit":"reservations","unit_en":"reservations entered","unit_es":"reservaciones ingresadas","required":true}'::jsonb),
    (8,  8, '{"type":"number","unit":"rooms","unit_en":"OOS/OOO rooms","unit_es":"habitaciones OOS/OOO","required":true}'::jsonb),
    (8,  9, '{"type":"number","unit":"arrivals","unit_en":"arrivals assigned","unit_es":"llegadas asignadas","required":true}'::jsonb),
    (8, 11, '{"type":"number","unit":"upgrades","unit_en":"upgrades given","unit_es":"mejoras hechas","required":true}'::jsonb),
    (8, 13, '{"type":"number","unit":"reservations","unit_en":"low-fund or decline-risk reservations","unit_es":"reservaciones con fondos bajos o riesgo de rechazo","required":true}'::jsonb),
    (8, 25, '{"type":"number","unit":"due_outs","unit_en":"due-outs on the report","unit_es":"salidas en el reporte","required":true}'::jsonb),
    (8, 30, '{"type":"number","unit":"due_outs","unit_en":"remaining due-outs","unit_es":"salidas pendientes","required":true}'::jsonb),
    (8, 34, '{"type":"number","unit":"packets","unit_en":"key packets restocked","unit_es":"sobres de llaves reabastecidos","required":true}'::jsonb),
    (8, 36, '{"type":"number","unit":"bags","unit_en":"welcome bags prepared","unit_es":"bolsas de bienvenida preparadas","required":true}'::jsonb),
    (8, 38, '{"type":"amount","count":"end","expected":300,"required":true}'::jsonb),
    (8, 43, '{"type":"text","hint_en":"Pass-on for the next shift (write None if all clear)","hint_es":"Pass-On para el siguiente turno (escribe Ninguno si no hay novedades)","required":true}'::jsonb),
    (9,  2, '{"type":"amount","count":"start","expected":300,"required":true}'::jsonb),
    (9,  9, '{"type":"number","unit":"members","unit_en":"Green Stay submissions","unit_es":"envíos de Green Stay","required":true}'::jsonb),
    (9, 10, '{"type":"number","unit":"work_orders","unit_en":"work orders entered","unit_es":"órdenes de trabajo ingresadas","required":true}'::jsonb),
    (9, 16, '{"type":"number","unit":"due_outs","unit_en":"due-outs completed","unit_es":"salidas completadas","required":true}'::jsonb),
    (9, 17, '{"type":"number","unit":"oversold","unit_en":"room types oversold","unit_es":"tipos de habitación sobrevendidos","required":true}'::jsonb),
    (9, 18, '{"type":"number","unit":"due_outs","unit_en":"incomplete due-outs","unit_es":"salidas incompletas","required":true}'::jsonb),
    (9, 19, '{"type":"number","unit":"rooms","unit_en":"rooms still dirty after 3:00 PM","unit_es":"habitaciones sucias después de las 3:00 PM","required":true}'::jsonb),
    (9, 22, '{"type":"amount","count":"end","expected":300,"required":true}'::jsonb),
    (9, 23, '{"type":"amount","count":"drop","photo":"if_positive","required":true}'::jsonb),
    (9, 27, '{"type":"number","unit":"wallets","unit_en":"key card wallets created","unit_es":"sobres de tarjetas llave preparados","required":true}'::jsonb),
    (9, 28, '{"type":"number","unit":"passes","unit_en":"parking passes printed","unit_es":"pases de estacionamiento impresos","required":true}'::jsonb),
    (9, 30, '{"type":"text","hint_en":"End-of-shift notes (write None if all clear)","hint_es":"Notas de fin de turno (escribe Ninguno si no hay novedades)","required":true}'::jsonb),
    (10,  2, '{"type":"amount","count":"start","expected":300,"required":true}'::jsonb),
    (10,  3, '{"type":"amount","count":"drop","photo":"if_positive","required":true}'::jsonb),
    (10,  8, '{"type":"number","unit":"arrivals","unit_en":"arrivals reviewed","unit_es":"llegadas revisadas","required":true}'::jsonb),
    (10,  9, '{"type":"number","unit":"rooms","unit_en":"rooms assigned","unit_es":"habitaciones asignadas","required":true}'::jsonb),
    (10, 15, '{"type":"number","unit":"arrivals","unit_en":"remaining arrivals checked in","unit_es":"llegadas restantes con check-in","required":true}'::jsonb),
    (10, 19, '{"type":"number","unit":"no_shows","unit_en":"no-shows logged","unit_es":"no-shows registrados","required":true}'::jsonb),
    (10, 23, '{"type":"number","unit":"arrivals","unit_en":"next-day arrivals assigned","unit_es":"llegadas del día siguiente asignadas","required":true}'::jsonb),
    (10, 33, '{"type":"amount","count":"end","expected":300,"required":true}'::jsonb),
    (10, 34, '{"type":"text","hint_en":"Issues from the shift (write None if all clear)","hint_es":"Problemas del turno (escribe Ninguno si no hay novedades)","required":true}'::jsonb)
)
update public.checklist_templates t
set items = (
  select coalesce(jsonb_agg(coalesce(e.item, '{}'::jsonb) || coalesce(x.extra, '{}'::jsonb) order by e.ord), t.items)
  from jsonb_array_elements(coalesce(t.items, '[]'::jsonb)) with ordinality as e(item, ord)
  left join typed x
    on x.template_id = t.id
   and x.n = nullif(e.item->>'n', '')::integer
)
where t.id in (8, 9, 10)
  and t.hotel_id = 'MSPWE'
  and t.department = 'front_desk';

comment on column public.checklist_templates.items is
  'JSON steps. Optional keys: type (checkbox, number, text, amount, photo), required, expected, count, photo, unit, unit_en, unit_es, hint_en, hint_es. Live front desk UI still uses checkbox and amount only until the interactive entry release is approved.';
