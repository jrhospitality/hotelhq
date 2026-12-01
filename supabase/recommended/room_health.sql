-- Recommended only. This file is not a migration and this change does not apply it.
-- Room Health already aggregates the same rows in the browser.
-- Additive views. They do not delete or rewrite stored rows.
-- Guest comment text, guest names, and staff names stay off these views.
-- Freshness (36 hours for Quore and Medallia, 30 minutes for HotelKey)
-- stays in the app, because a view cannot decide "now".

create or replace view public.room_health_quore
with (security_invoker = true) as
select
  w.hotel_id,
  btrim(w.room_number) as room_number,
  w.id,
  nullif(btrim(w.category), '') as category,
  w.status,
  w.created_at,
  w.closed_at
from public.work_orders w
where btrim(coalesce(w.room_number, '')) <> ''
  and exists (
    select 1
    from public.rooms r
    where r.hotel_id = w.hotel_id
      and r.room_number = btrim(w.room_number)
  );

create or replace view public.room_health_medallia
with (security_invoker = true) as
select
  g.hotel_id,
  btrim(g.room_number) as room_number,
  g.review_date,
  g.cleanliness_score,
  g.cleanliness_scale,
  g.created_at
from public.guest_reviews g
where lower(btrim(g.source)) = 'medallia'
  and btrim(coalesce(g.room_number, '')) <> ''
  and exists (
    select 1
    from public.rooms r
    where r.hotel_id = g.hotel_id
      and r.room_number = btrim(g.room_number)
  );

revoke all on table public.room_health_quore from public, anon;
revoke all on table public.room_health_medallia from public, anon;
grant select on table public.room_health_quore to authenticated;
grant select on table public.room_health_medallia to authenticated;
