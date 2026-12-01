-- Recommended only. Do not apply this file. The app reads work_orders and
-- guest_reviews itself and does not require this view.
-- Golden Valley only. No guest comment text, staff names, PINs, or codes.
-- A room is included only when room_number is already stored as digits.
-- security_invoker keeps the select policies on the base tables.

create or replace view public.room_health
with (security_invoker = true) as
with tickets as (
  select
    w.hotel_id,
    w.room_number,
    w.created_at,
    w.status in ('Open', 'In Progress') as ticket_open,
    count(*) over (
      partition by w.hotel_id, w.room_number,
        coalesce(nullif(btrim(w.category), ''), nullif(btrim(w.title), ''), w.id::text)
      order by w.created_at, w.id
    ) > 1 as repeat_ticket
  from public.work_orders w
  where w.hotel_id = 'MSPWE'
    and w.room_number ~ '^[0-9]{2,4}$'
),
reviews as (
  select g.hotel_id, g.room_number, g.review_date
  from public.guest_reviews g
  where g.hotel_id = 'MSPWE'
    and g.source = 'medallia'
    and g.room_number ~ '^[0-9]{2,4}$'
    and g.review_date is not null
)
select
  hotel_id,
  room_number,
  window_days,
  count(*) filter (where kind = 'ticket') as tickets,
  count(*) filter (where kind = 'ticket' and repeat_ticket) as repeat,
  count(*) filter (where kind = 'ticket' and ticket_open) as open,
  count(*) filter (where kind = 'review') as reviews
from (
  select hotel_id, room_number, win.days as window_days, 'ticket'::text as kind,
    ticket_open, repeat_ticket
  from tickets
  cross join (values (30), (90), (365)) as win(days)
  where created_at >= (now() at time zone 'America/Chicago') - (win.days || ' days')::interval
  union all
  select hotel_id, room_number, win.days, 'review'::text, false, false
  from reviews
  cross join (values (30), (90), (365)) as win(days)
  where review_date >= ((now() at time zone 'America/Chicago')::date - win.days)
) rows
group by hotel_id, room_number, window_days;

comment on view public.room_health is
  'Optional MSPWE count of stored Quore work orders and Medallia room reviews. Not applied. Cleanliness stays on guest_reviews and is not copied here.';
