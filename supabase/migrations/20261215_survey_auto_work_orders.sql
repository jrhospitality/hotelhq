-- HotelHQ: automatic work orders from guest surveys (Golden Valley first)
-- Status: DRAFT, NOT APPLIED. Prepared Dec 15, 2026.
-- Non-destructive: new nullable columns on work_orders, new tables, new functions, one new trigger.
-- Switched OFF (private.survey_issue_settings.enabled = false); nothing happens until it is set true.
-- No staff names, UUIDs, keys or guest text in this file (public repo).

begin;

-- 1. Tag work orders that came from a guest survey --------------------------------------------
alter table public.work_orders
  add column if not exists source text,
  add column if not exists survey_issue_id bigint;
comment on column public.work_orders.source is 'null = created in app or Quore import; guest_survey = auto-created from a guest survey';

-- 1b. On/off switch per hotel (separate table so the hotel_features check constraint is untouched)
create table if not exists private.survey_issue_settings (
  hotel_id      text primary key references public.hotels(id),
  enabled       boolean not null default false,
  max_age_days  integer not null default 14,     -- ignore surveys older than this (no backlog tickets)
  updated_at    timestamptz not null default now()
);
alter table private.survey_issue_settings enable row level security;

-- 2. Classifier rules (editable without a code change) ------------------------------------------
create table if not exists private.survey_issue_rules (
  code        text primary key,
  department  text not null references public.departments(code),
  category    text not null,
  priority    text not null check (priority in ('Low','Medium','High','Urgent')),
  obj_re      text not null,           -- thing that is broken (Postgres ARE, case-insensitive)
  defect_re   text,                    -- what is wrong with it (same clause); null = object alone is enough
  exclude_re  text,                    -- clause veto
  summary_en  text not null,           -- neutral, no guest words
  summary_es  text not null,
  sort        integer not null,
  active      boolean not null default true
);
alter table private.survey_issue_rules enable row level security;

insert into private.survey_issue_rules (code, department, category, priority, obj_re, defect_re, exclude_re, summary_en, summary_es, sort) values
('sprinkler','maintenance','Sprinkler','Urgent','\ysprinklers?\y','cover|block|obstruct|damag|paint|tape',NULL,'Life safety: in-room sprinkler head reported covered/obstructed - inspect today','Seguridad: el rociador de la habitación está cubierto u obstruido - revisar hoy',10),
('smoke_detector','maintenance','Smoke Detector','Urgent','smoke (detector|alarm)','beep|chirp|cover|missing|not work|broken',NULL,'Life safety: smoke detector reported chirping/covered/not working','Seguridad: detector de humo con pitido, cubierto o sin funcionar',20),
('hvac_noise','maintenance','Guestroom HVAC','High','\y(heaters?|heating( system)?|air and heating|a/?c|hvac|ptac|thermostat|air condition\w*)\y','nois|loud|rattl|awake|bang',NULL,'Guest survey: heater/AC unit noisy - inspect and service','Encuesta: unidad de calefacción/AC ruidosa - revisar y dar servicio',30),
('hvac_fail','maintenance','Guestroom HVAC','High','\y(heaters?|heating|a/?c|hvac|ptac|thermostat|air condition\w*)\y','(not|n.t|wasn.t|didn.t) (work|regulat|heat|cool)|not regulating|broken|malfunction|not user friendly|too (hot|cold)|no heat|won.t (turn|heat|cool)',NULL,'Guest survey: heater/thermostat not working or regulating properly - test and repair','Encuesta: calefacción/termostato no funciona o no regula bien - probar y reparar',40),
('fridge_freeze','maintenance','Refrigerator','Medium','\y(fridge|refrigerator|mini ?fridge)\y','froze|freez',NULL,'Guest survey: refrigerator freezing contents - check thermostat/replace','Encuesta: el refrigerador congela todo - revisar termostato o reemplazar',50),
('fridge_fail','maintenance','Refrigerator','Medium','\y(fridge|refrigerator|mini ?fridge)\y','not work|n.t work|working order|broken|warm|leak|not cold|malfunction','froze|freez','Guest survey: refrigerator not working - test and repair/replace','Encuesta: el refrigerador no funciona - probar y reparar o reemplazar',60),
('tv','maintenance','TV','Medium','\y(tv|television|cable|remote)\y','not work|n.t work|signal|no channel|broken|resolved|no picture|connect|malfunction','curtain|drape|blind','Guest survey: TV/signal not working - check TV, cable and remote','Encuesta: TV o señal no funciona - revisar TV, cable y control',70),
('sink_drain','maintenance','Sink','Medium','\y(sink|drain)\y','clog|slow|plug|not drain|backed|that works|stopp|did not drain|n.t drain','shower|tub','Guest survey: bathroom sink drain slow/clogged - clear drain','Encuesta: desagüe del lavabo lento o tapado - destapar',80),
('toilet','maintenance','Toilet','High','\ytoilets?\y','plug|clog|running|leak|flush|overflow|broken','toilet paper','Guest survey: toilet clogged/not flushing properly - check and repair','Encuesta: inodoro tapado o no descarga bien - revisar y reparar',90),
('shower_noise','maintenance','Shower/Tub','Medium','\y(shower|tub|faucet|valve)\y','whistl|squeal|nois',NULL,'Guest survey: shower valve whistles/noisy on hot side - service valve/cartridge','Encuesta: la llave de la ducha silba con el agua caliente - revisar cartucho',100),
('shower_fail','maintenance','Shower/Tub','Medium','\y(shower|tub)\y','no hot water|pressure|functioning|not drain|n.t drain|leak|broken|not work|rust|malfunction','whistl|too high','Guest survey: shower/tub not functioning properly (pressure, drain, leak or rusted fixture) - inspect','Encuesta: ducha/tina no funciona bien (presión, desagüe, fuga u óxido) - revisar',110),
('bath_vent','maintenance','Fan','Medium','\y(condens\w*|steam\w*|exhaust|vent(ilation)?)\y',NULL,NULL,'Guest survey: bathroom not venting moisture (condensation on ceiling) - check exhaust fan','Encuesta: el baño no saca la humedad (condensación en el techo) - revisar extractor',120),
('bath_door','maintenance','Door','Medium','bathroom door','latch|close|stick|lock',NULL,'Guest survey: bathroom door does not latch - adjust latch/strike','Encuesta: la puerta del baño no cierra - ajustar pestillo',130),
('entry_door','maintenance','Entry Door','High','\y(door jamb|jamb|entry door|room door|door lock|deadbolt)\y|door (did not|didn.t|does not|doesn.t|won.t|would not) (close|lock|latch|feel secure)','repair|secure|broken|damag|lock|latch|stick','bathroom door|elevator','Guest survey: entry door/jamb worn from repeated repairs, door does not feel secure - inspect frame and lock','Encuesta: marco de la puerta de entrada desgastado, no se siente segura - revisar marco y cerradura',140),
('curtains','maintenance','Curtains','Low','\y(curtains?|drapes?|blinds?|shades?)\y','not work|n.t work|broken|stuck|torn|malfunction|fall','light-proof|blackout (was|were) (good|great)','Guest survey: curtains/blinds not working properly - check track and motor/remote','Encuesta: cortinas o persianas no funcionan bien - revisar riel y control',150),
('furniture','maintenance','Furniture','Low','\y(drawers?|cabinets?|dresser|nightstand|chair|desk|sofa|couch|headboard|bed frame)\y','broken|stay (shut|closed)|wobbl|loose|n.t stay|would not stay|kept opening|sag|torn|ripped',NULL,'Guest survey: furniture damaged or not closing (drawer/cabinet/chair) - repair','Encuesta: mueble dañado o no cierra (cajón/gabinete/silla) - reparar',160),
('flooring','maintenance','Flooring','Low','\y(tiles?|carpet|floor(ing)?|grout|caulk)\y','chipped|cracked|torn|loose|ripped|lifting|broken|moldy caulk',NULL,'Guest survey: flooring/tile/caulk damaged - repair','Encuesta: piso, azulejo o silicón dañado - reparar',170),
('appliance','maintenance','Appliance','Low','\y(hair ?dryer|microwave|coffee maker|iron|ice machine)\y','not work|n.t work|broken|malfunction|dead',NULL,'Guest survey: in-room appliance not working (hair dryer/microwave/coffee maker) - test and replace','Encuesta: aparato de la habitación no funciona (secadora, microondas, cafetera) - probar y reemplazar',180),
('wall','maintenance','Wall','Low','\y(walls?|thermostat)\y','stain|wash|paint|damag|hole|scuff','heater|nois|smell','Guest survey: wall staining/damage (needs washing or paint) - touch up','Encuesta: pared manchada o dañada (lavar o pintar) - retocar',190),
('lighting_power','maintenance','Electrical Outlet','Medium','\y(lights?|lamps?|bulbs?|outlets?|plugs? in|power|charging port|usb( port)?)\y','not work|n.t work|out\y|burn|broken|flicker|dead|malfunction',NULL,'Guest survey: light/outlet not working - check bulb, outlet and breaker','Encuesta: luz o enchufe no funciona - revisar foco, enchufe y breaker',200),
('wifi','maintenance','Wi-Fi','Medium','\y(wi-?fi|internet)\y','not work|n.t work|slow|drop|down|connect','charging|usb|port','Guest survey: Wi-Fi not working/slow - check access point','Encuesta: Wi-Fi no funciona o lento - revisar punto de acceso',210),
('pests','maintenance','Pest','High','\y(ants?|spiders?|bugs?|roach\w*|cockroach\w*|bed ?bugs?|mice|mouse|insects?|pests?)\y',NULL,'\y(no|not|zero|without|any) (\w+ )?(ants?|spiders?|bugs?|roach\w*|insects?|pests?)','Guest survey: insects/pests reported in room - inspect, treat, and have housekeeping deep clean','Encuesta: insectos o plagas en la habitación - inspeccionar, tratar y limpieza profunda',220),
('smoke_odor','housekeeping','Odor','High','\y(cigarette\w*|smok(e|ed|ing|ey|y)|tobacco)\y','smell|odor|odour|stink|smok','smoke (detector|alarm)','Guest survey: smoke/tobacco odor in room - odor treatment and check for smoking; GM to review','Encuesta: olor a humo/tabaco en la habitación - tratar olor y revisar si fumaron; revisión del GM',230),
('odor','housekeeping','Odor','Medium','\y(smell\w*|odor|odour|musty|stink\w*)\y',NULL,'cigarette|smok|tobacco|smell(ed|s)? (good|great|nice|fresh|clean)','Guest survey: unpleasant odor in room - deodorize and find source','Encuesta: mal olor en la habitación - desodorizar y buscar el origen',240),
('cleanliness','housekeeping','Cleanliness','Medium','\y(dirty|filthy|stains?|stained|hairs?|dust\w*|not clean|unclean|cleaner rooms?|grime|grimy|mold|mildew|crumbs|food on)\y',NULL,'\y(no|not|zero|without) (\w+ )?(stains?|hairs?|dust)|wall|thermostat|staining under|hair ?dryer','Guest survey: room cleanliness issue (stains/debris) - re-clean and inspect','Encuesta: problema de limpieza (manchas o suciedad) - volver a limpiar e inspeccionar',250),
('amenity_missing','housekeeping','Amenities','Low','\y(no|missing|out of|without) (hand |bar |any )?(soap|towels?|toilet paper|shampoo|tissues?)\y',NULL,NULL,'Guest survey: room not fully stocked (soap/towels/paper) - restock and check room-ready checklist','Encuesta: habitación sin surtir (jabón, toallas o papel) - surtir y revisar lista',260)
on conflict (code) do nothing;

-- 3. One row per survey issue (idempotency key: review_id + issue_key) -------------------------
create table if not exists public.survey_issue_items (
  id                  bigint generated always as identity primary key,
  hotel_id            text not null references public.hotels(id),
  review_id           bigint not null references public.guest_reviews(id),
  issue_key           text not null,               -- category slug, e.g. guestroom_hvac
  rule_codes          text[] not null,
  department          text not null references public.departments(code),
  category            text not null,
  priority            text not null,
  summary_en          text not null,
  summary_es          text not null,
  review_date         date,
  room_number         text,
  public_area         text,
  room_hint           text,                        -- real room number written in the comment; shown as "confirm", never auto-used
  maybe_resolved      boolean not null default false,
  status              text not null default 'pending'
                      check (status in ('pending','ticketed','linked_existing','needs_room','dismissed')),
  work_order_id       bigint references public.work_orders(id),
  prior_work_order_id bigint references public.work_orders(id),
  resolved_by         uuid,
  resolved_name       text,
  resolved_at         timestamptz,
  dismiss_reason      text,
  created_at          timestamptz not null default now(),
  unique (review_id, issue_key)
);
create index if not exists survey_issue_items_open_idx on public.survey_issue_items (hotel_id, status) where status = 'needs_room';
alter table public.survey_issue_items enable row level security;
drop policy if exists survey_issue_items_read on public.survey_issue_items;
create policy survey_issue_items_read on public.survey_issue_items
  for select to authenticated using ((select private.is_mgr_of(hotel_id)));
-- no insert/update/delete policies: writes only through the functions below

-- 4. Text -> clauses (drops the "What did you like" / POSITIVE / Recognize-a-colleague sections) --
create or replace function private.survey_issue_clauses(p_text text)
returns table (n bigint, clause text)
language sql immutable set search_path = '' as $fn$
  with sec as (
    select s, o from pg_catalog.regexp_split_to_table(
      pg_catalog.regexp_replace(coalesce(p_text, ''),
        '(What did you like about your stay\??:?|What do you think would make your next stay better\??:?|What could have been done to improve your stay\??:?|Briefly describe the problem\(s\) you encountered during your stay\.?|Recognize a colleague|POSITIVE:|NEGATIVE:|Next stay:)',
        E'\x1e\\1\x1f', 'gi'),
      E'\x1e') with ordinality as t(s, o)
  ), keep as (
    select o,
      case when pg_catalog.strpos(s, E'\x1f') > 0 then pg_catalog.split_part(s, E'\x1f', 1) else '' end as hdr,
      case when pg_catalog.strpos(s, E'\x1f') > 0 then pg_catalog.split_part(s, E'\x1f', 2) else s end as body
    from sec
  )
  select pg_catalog.row_number() over (order by k.o, c.o2), pg_catalog.btrim(c.c)
  from keep k, pg_catalog.regexp_split_to_table(k.body, '[.!?;\n]+') with ordinality as c(c, o2)
  where k.hdr !~* '^(What did you like|POSITIVE|Recognize)' and pg_catalog.btrim(c.c) <> ''
$fn$;

-- 5. Clauses x rules -> matched issues (first matching clause per rule) --------------------------
create or replace function private.survey_issue_match(p_text text)
returns table (code text, department text, category text, priority text, summary_en text, summary_es text, sort integer, clause text)
language sql stable security definer set search_path = '' as $fn$
  select distinct on (r.code) r.code, r.department, r.category, r.priority, r.summary_en, r.summary_es, r.sort, c.clause
  from private.survey_issue_clauses(p_text) c
  join private.survey_issue_rules r
    on r.active
   and c.clause ~* r.obj_re
   and (r.defect_re is null or c.clause ~* r.defect_re)
   and (r.exclude_re is null or c.clause !~* r.exclude_re)
   and not (r.code like '%noise%' and c.clause ~* '\y(parties|party|altercation|kids|children|teenagers|interstate|highway|traffic|construction|leaf blower|neighbors?)\y')
  order by r.code, c.n
$fn$;

-- 6. Create (or link) the work order for one issue ------------------------------------------------
create or replace function private.survey_issue_ticket(p_item bigint, p_room text, p_location text, p_actor uuid default null)
returns bigint
language plpgsql security definer set search_path = '' as $fn$
declare
  it public.survey_issue_items;
  v_loc text;
  v_wo bigint;
  v_prior bigint;
  v_desc text;
begin
  select * into it from public.survey_issue_items where id = p_item for update;
  if not found then raise exception 'survey issue not found'; end if;
  if it.work_order_id is not null then return it.work_order_id; end if;
  v_loc := coalesce(nullif(pg_catalog.btrim(p_room), ''), nullif(pg_catalog.btrim(p_location), ''));
  if v_loc is null then raise exception 'room or location required'; end if;

  -- already an open ticket for the same room + category (app, Quore sync, or another survey): link, don't duplicate
  select wo.id into v_wo from public.work_orders wo
   where wo.hotel_id = it.hotel_id and wo.category = it.category
     and pg_catalog.lower(pg_catalog.btrim(coalesce(wo.room_number, wo.location, ''))) = pg_catalog.lower(v_loc)
     and coalesce(wo.status, 'Open') not in ('Done', 'Closed', 'Completed', 'Duplicate', 'Rejected')
   order by wo.created_at desc limit 1;
  if v_wo is not null then
    update public.survey_issue_items
       set status = 'linked_existing', work_order_id = v_wo, room_number = coalesce(p_room, room_number),
           resolved_by = coalesce(p_actor, resolved_by), resolved_at = case when p_actor is not null then pg_catalog.now() else resolved_at end
     where id = p_item;
    return v_wo;
  end if;

  -- same room + category closed in the last 90 days: flag as a repeat
  select wo.id into v_prior from public.work_orders wo
   where wo.hotel_id = it.hotel_id and wo.category = it.category
     and pg_catalog.lower(pg_catalog.btrim(coalesce(wo.room_number, wo.location, ''))) = pg_catalog.lower(v_loc)
     and wo.created_at > pg_catalog.now() - interval '90 days'
   order by wo.created_at desc limit 1;

  v_desc := it.summary_en || '. From a guest survey dated ' || coalesce(pg_catalog.to_char(it.review_date, 'Mon DD, YYYY'), 'unknown') || '.'
    || case when v_prior is not null then ' Repeat: work order #' || v_prior || ' for the same item was closed recently.' else '' end
    || case when it.maybe_resolved then ' The survey suggests it may have been handled during the stay - verify and close if fixed.' else '' end;

  insert into public.work_orders (hotel_id, department, location, room_number, title, description, priority, category, status, source, survey_issue_id, created_by)
  values (it.hotel_id, it.department, v_loc, nullif(pg_catalog.btrim(p_room), ''),
          pg_catalog.split_part(it.summary_en, ' - ', 1), v_desc, it.priority, it.category, 'Open', 'guest_survey', it.id, p_actor)
  returning id into v_wo;
  -- AFTER INSERT triggers on work_orders fire as usual: work_order_created -> queue_notification('work_order.created'), translate_text.

  update public.survey_issue_items
     set status = 'ticketed', work_order_id = v_wo, prior_work_order_id = v_prior, room_number = coalesce(p_room, room_number),
         resolved_by = coalesce(p_actor, resolved_by), resolved_at = case when p_actor is not null then pg_catalog.now() else resolved_at end
   where id = p_item;
  return v_wo;
end
$fn$;

-- 7. Scan one review --------------------------------------------------------------------------
create or replace function private.survey_issue_scan(p_review_id bigint)
returns integer
language plpgsql security definer set search_path = '' as $fn$
declare
  r public.guest_reviews;
  m record;
  v_item bigint;
  v_room text;
  v_room_ok boolean;
  v_area text;
  v_hint text;
  v_n integer := 0;
  v_max_age integer;
begin
  select * into r from public.guest_reviews where id = p_review_id;
  if not found or coalesce(pg_catalog.btrim(r.review_text), '') = '' then return 0; end if;
  select s.max_age_days into v_max_age from private.survey_issue_settings s where s.hotel_id = r.hotel_id and s.enabled;
  if v_max_age is null then return 0; end if;
  -- no backlog: only surveys from the last max_age_days (Chicago)
  if coalesce(r.review_date, (r.created_at at time zone 'America/Chicago')::date)
     < (pg_catalog.now() at time zone 'America/Chicago')::date - v_max_age then
    return 0;
  end if;

  v_room := nullif(pg_catalog.btrim(coalesce(r.room_number, '')), '');
  v_room_ok := v_room is not null and exists (select 1 from public.rooms x where x.hotel_id = r.hotel_id and x.room_number = v_room);
  if not v_room_ok then
    select x.room_number into v_hint from public.rooms x
     where x.hotel_id = r.hotel_id and x.room_number ~ '^[0-9]{3,4}$' and r.review_text ~ ('\y' || x.room_number || '\y')
     limit 1;
  end if;

  for m in
    select g.category,
           pg_catalog.array_agg(g.code order by g.sort) as codes,
           (pg_catalog.array_agg(g.department order by g.sort))[1] as department,
           (pg_catalog.array_agg(g.priority order by g.sort))[1] as priority,
           (pg_catalog.array_agg(g.summary_en order by g.sort))[1] as summary_en,
           (pg_catalog.array_agg(g.summary_es order by g.sort))[1] as summary_es,
           (pg_catalog.array_agg(g.clause order by g.sort))[1] as clause
      from private.survey_issue_match(r.review_text) g
     group by g.category
  loop
    v_area := case when m.clause !~* '(in (our|the|my) room|our room|my room)'
                   then (pg_catalog.regexp_match(pg_catalog.lower(m.clause), '(pool( room| area)?|lobby|elevators?|hallway|parking lot|fitness|gym|breakfast area|stairwell)'))[1] end;
    insert into public.survey_issue_items (hotel_id, review_id, issue_key, rule_codes, department, category, priority,
                                           summary_en, summary_es, review_date, room_number, public_area, room_hint, maybe_resolved, status)
    values (r.hotel_id, r.id, pg_catalog.lower(pg_catalog.regexp_replace(m.category, '[^A-Za-z0-9]+', '_', 'g')), m.codes,
            m.department, m.category, m.priority, m.summary_en, m.summary_es, r.review_date,
            case when v_room_ok then v_room end, v_area, v_hint,
            r.review_text ~* '\y(repaired the issues?|fixed (it|the (issue|problem))|was fixed|got fixed|resolved it|moved (us|me) to (a|another) room)\y',
            case when v_room_ok and v_area is null then 'pending' else 'needs_room' end)
    on conflict (review_id, issue_key) do nothing
    returning id into v_item;
    continue when v_item is null;          -- idempotent: this survey issue was already handled
    v_n := v_n + 1;
    if v_room_ok and v_area is null then
      perform private.survey_issue_ticket(v_item, v_room, null, null);
    end if;
  end loop;

  -- room filled in on a later import: turn waiting items into tickets
  if v_room_ok then
    for v_item in select i.id from public.survey_issue_items i where i.review_id = r.id and i.status = 'needs_room' and i.public_area is null loop
      perform private.survey_issue_ticket(v_item, v_room, null, null);
    end loop;
  end if;
  return v_n;
end
$fn$;

-- 8. Trigger on the Medallia import (guest_reviews). Never blocks the import. ----------------------
create or replace function private.trg_guest_review_survey_issues()
returns trigger
language plpgsql security definer set search_path = '' as $fn$
begin
  begin
    perform private.survey_issue_scan(new.id);
  exception when others then
    raise warning 'survey_issue_scan failed for review %: %', new.id, sqlerrm;
  end;
  return null;
end
$fn$;
drop trigger if exists survey_issues on public.guest_reviews;
create trigger survey_issues
  after insert or update of review_text, room_number on public.guest_reviews
  for each row execute function private.trg_guest_review_survey_issues();

-- 9. GM/AGM functions for the Daily Briefing card ----------------------------------------------
create or replace function private.survey_issue_can_act(p_hotel text)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select (select auth.uid()) is not null
     and ( ((select private.my_role())::text in ('gm', 'agm') and p_hotel = any ((select private.my_hotels())::text[]))
           or (select private.is_above()) )
$fn$;

create or replace function public.list_survey_issues(p_hotel text)
returns table (id bigint, review_date date, department text, category text, priority text, summary_en text, summary_es text,
               public_area text, room_hint text, maybe_resolved boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  if not private.survey_issue_can_act(p_hotel) then raise exception 'not allowed'; end if;
  return query
    select i.id, i.review_date, i.department, i.category, i.priority, i.summary_en, i.summary_es, i.public_area, i.room_hint, i.maybe_resolved, i.created_at
      from public.survey_issue_items i
     where i.hotel_id = p_hotel and i.status = 'needs_room'
     order by i.created_at;
end
$fn$;

create or replace function public.survey_issue_set_room(p_item bigint, p_room text)
returns bigint
language plpgsql security definer set search_path = '' as $fn$
declare it public.survey_issue_items; v_room text := pg_catalog.btrim(coalesce(p_room, ''));
begin
  select * into it from public.survey_issue_items where id = p_item;
  if not found or not private.survey_issue_can_act(it.hotel_id) then raise exception 'not allowed'; end if;
  if it.status <> 'needs_room' then return it.work_order_id; end if;
  if not exists (select 1 from public.rooms x where x.hotel_id = it.hotel_id and x.room_number = v_room) then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  return private.survey_issue_ticket(p_item, v_room, null, (select auth.uid()));
end
$fn$;

-- public-area items (pool, lobby, elevator...): GM confirms the location instead of a room
create or replace function public.survey_issue_ticket_area(p_item bigint)
returns bigint
language plpgsql security definer set search_path = '' as $fn$
declare it public.survey_issue_items;
begin
  select * into it from public.survey_issue_items where id = p_item;
  if not found or not private.survey_issue_can_act(it.hotel_id) then raise exception 'not allowed'; end if;
  if it.status <> 'needs_room' or it.public_area is null then raise exception 'not a public-area item'; end if;
  return private.survey_issue_ticket(p_item, null, pg_catalog.initcap(it.public_area), (select auth.uid()));
end
$fn$;

create or replace function public.survey_issue_dismiss(p_item bigint, p_reason text default null)
returns void
language plpgsql security definer set search_path = '' as $fn$
declare it public.survey_issue_items; v_name text;
begin
  select * into it from public.survey_issue_items where id = p_item;
  if not found or not private.survey_issue_can_act(it.hotel_id) then raise exception 'not allowed'; end if;
  select p.name into v_name from public.profiles p where p.user_id = (select auth.uid());
  update public.survey_issue_items
     set status = 'dismissed', dismiss_reason = pg_catalog.left(pg_catalog.btrim(coalesce(p_reason, '')), 200),
         resolved_by = (select auth.uid()), resolved_name = pg_catalog.left(pg_catalog.btrim(coalesce(v_name, '')), 80), resolved_at = pg_catalog.now()
   where id = p_item and status = 'needs_room';
end
$fn$;

-- 10. Read-only preview (service role / SQL editor): what the scan WOULD do, inserts nothing -----
create or replace function private.survey_issue_preview(p_hotel text, p_from date)
returns table (review_id bigint, review_date date, room_number text, room_ok boolean, category text, department text, priority text,
               codes text[], summary_en text, public_area text, would text)
language sql stable security definer set search_path = '' as $fn$
  with g as (
    select r.id, r.review_date, nullif(pg_catalog.btrim(coalesce(r.room_number, '')), '') as room, m.category,
           pg_catalog.array_agg(m.code order by m.sort) as codes,
           (pg_catalog.array_agg(m.department order by m.sort))[1] as department,
           (pg_catalog.array_agg(m.priority order by m.sort))[1] as priority,
           (pg_catalog.array_agg(m.summary_en order by m.sort))[1] as summary_en,
           (pg_catalog.array_agg(m.clause order by m.sort))[1] as clause
      from public.guest_reviews r, private.survey_issue_match(r.review_text) m
     where r.hotel_id = p_hotel and r.review_date >= p_from and coalesce(r.review_text, '') <> ''
     group by r.id, r.review_date, r.room_number, m.category
  )
  select g.id, g.review_date, g.room,
         exists (select 1 from public.rooms x where x.hotel_id = p_hotel and x.room_number = g.room),
         g.category, g.department, g.priority, g.codes, g.summary_en,
         case when g.clause !~* '(in (our|the|my) room|our room|my room)'
              then (pg_catalog.regexp_match(pg_catalog.lower(g.clause), '(pool( room| area)?|lobby|elevators?|hallway|parking lot|fitness|gym|breakfast area|stairwell)'))[1] end,
         case when exists (select 1 from public.rooms x where x.hotel_id = p_hotel and x.room_number = g.room)
              then 'create work order' else 'GM look up room' end
    from g order by g.review_date, g.id
$fn$;

-- 11. Grants --------------------------------------------------------------------------------
revoke all on function private.survey_issue_clauses(text), private.survey_issue_match(text),
  private.survey_issue_ticket(bigint, text, text, uuid), private.survey_issue_scan(bigint),
  private.trg_guest_review_survey_issues(), private.survey_issue_can_act(text),
  private.survey_issue_preview(text, date) from public, anon, authenticated;
revoke all on function public.list_survey_issues(text), public.survey_issue_set_room(bigint, text),
  public.survey_issue_ticket_area(bigint), public.survey_issue_dismiss(bigint, text) from public, anon;
grant execute on function public.list_survey_issues(text), public.survey_issue_set_room(bigint, text),
  public.survey_issue_ticket_area(bigint), public.survey_issue_dismiss(bigint, text) to authenticated;
-- private.survey_issue_can_act is called inside the SECURITY DEFINER functions above, so authenticated does not need it.

-- 12. Switch: OFF until Jay says go ------------------------------------------------------------
insert into private.survey_issue_settings (hotel_id, enabled, max_age_days) values ('MSPWE', false, 14)
on conflict (hotel_id) do nothing;

commit;

-- GO-LIVE (separate step, after the app UI and send-push change ship):
--   update private.survey_issue_settings set enabled = true, updated_at = now() where hotel_id = 'MSPWE';
-- TURN OFF (keeps all data):
--   update private.survey_issue_settings set enabled = false, updated_at = now() where hotel_id = 'MSPWE';
