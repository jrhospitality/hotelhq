-- NOT APPLIED. Review only. Do not run this against the live database from the app.
-- Golden Valley labor-plan overrides for the Lighthouse rooms sold on
-- public.daily_occupancy. The original forecast row is not updated.
-- Hampton (MSPAM) and SpringHill (MSPMS) are not included.
-- Does not change labor_standards, labor_standard_bands, or daily_occupancy.

create table if not exists public.labor_forecast_overrides (
  hotel_id text not null references public.hotels (id),
  stay_date date not null,
  occupied_rooms integer not null,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (hotel_id, stay_date),
  constraint labor_forecast_overrides_hotel_chk check (hotel_id = 'MSPWE'),
  constraint labor_forecast_overrides_rooms_chk check (occupied_rooms >= 0 and occupied_rooms <= 5000)
);

comment on table public.labor_forecast_overrides is
  'Rooms sold the Golden Valley labor plan uses instead of the Lighthouse forecast. The daily_occupancy forecast row stays as the original.';

create table if not exists public.labor_forecast_override_audit (
  id bigint generated always as identity primary key,
  hotel_id text not null,
  stay_date date not null,
  lighthouse_rooms integer,
  from_rooms integer,
  to_rooms integer,
  actor_role text not null,
  changed_by uuid default auth.uid(),
  changed_at timestamptz not null default pg_catalog.now(),
  constraint labor_forecast_override_audit_hotel_chk check (hotel_id = 'MSPWE'),
  constraint labor_forecast_override_audit_role_chk check (actor_role in ('gm', 'agm', 'above_property')),
  constraint labor_forecast_override_audit_rooms_chk check (
    (lighthouse_rooms is null or (lighthouse_rooms >= 0 and lighthouse_rooms <= 5000))
    and (from_rooms is null or (from_rooms >= 0 and from_rooms <= 5000))
    and (to_rooms is null or (to_rooms >= 0 and to_rooms <= 5000))
  )
);

comment on table public.labor_forecast_override_audit is
  'Who changed a Golden Valley labor forecast override, from which rooms sold to which, and when. changed_by is the signed-in account. No staff name is stored.';

create index if not exists labor_forecast_override_audit_when_idx
  on public.labor_forecast_override_audit (hotel_id, changed_at desc);

alter table public.labor_forecast_overrides enable row level security;
alter table public.labor_forecast_override_audit enable row level security;

create or replace function private.stamp_labor_forecast_override()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (
    coalesce((select private.is_above()), false)
    or (
      private.my_role() in ('gm', 'agm')
      and new.hotel_id = any ((select private.my_hotels())::text[])
    )
  ) then
    raise exception 'not allowed';
  end if;
  if new.hotel_id <> 'MSPWE' then
    raise exception 'not allowed';
  end if;
  new.updated_by := auth.uid();
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create or replace function private.stamp_labor_forecast_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (
    coalesce((select private.is_above()), false)
    or (
      private.my_role() in ('gm', 'agm')
      and new.hotel_id = any ((select private.my_hotels())::text[])
    )
  ) then
    raise exception 'not allowed';
  end if;
  if coalesce((select private.is_above()), false) then
    new.actor_role := 'above_property';
  elsif private.my_role() = 'gm' then
    new.actor_role := 'gm';
  else
    new.actor_role := 'agm';
  end if;
  new.changed_by := auth.uid();
  new.changed_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function private.stamp_labor_forecast_override() from public, anon, authenticated;
revoke all on function private.stamp_labor_forecast_audit() from public, anon, authenticated;

drop trigger if exists labor_forecast_overrides_stamp on public.labor_forecast_overrides;
create trigger labor_forecast_overrides_stamp
  before insert or update on public.labor_forecast_overrides
  for each row execute function private.stamp_labor_forecast_override();

drop trigger if exists labor_forecast_override_audit_stamp on public.labor_forecast_override_audit;
create trigger labor_forecast_override_audit_stamp
  before insert on public.labor_forecast_override_audit
  for each row execute function private.stamp_labor_forecast_audit();

drop policy if exists labor_forecast_overrides_select on public.labor_forecast_overrides;
create policy labor_forecast_overrides_select on public.labor_forecast_overrides
  for select to authenticated
  using (
    coalesce((select private.is_above()), false)
    or (
      private.my_role() in ('gm', 'agm')
      and hotel_id = any ((select private.my_hotels())::text[])
    )
  );

drop policy if exists labor_forecast_overrides_write on public.labor_forecast_overrides;
create policy labor_forecast_overrides_write on public.labor_forecast_overrides
  for all to authenticated
  using (
    coalesce((select private.is_above()), false)
    or (
      private.my_role() in ('gm', 'agm')
      and hotel_id = any ((select private.my_hotels())::text[])
    )
  )
  with check (
    coalesce((select private.is_above()), false)
    or (
      private.my_role() in ('gm', 'agm')
      and hotel_id = any ((select private.my_hotels())::text[])
    )
  );

drop policy if exists labor_forecast_override_audit_select on public.labor_forecast_override_audit;
create policy labor_forecast_override_audit_select on public.labor_forecast_override_audit
  for select to authenticated
  using (
    coalesce((select private.is_above()), false)
    or (
      private.my_role() in ('gm', 'agm')
      and hotel_id = any ((select private.my_hotels())::text[])
    )
  );

drop policy if exists labor_forecast_override_audit_insert on public.labor_forecast_override_audit;
create policy labor_forecast_override_audit_insert on public.labor_forecast_override_audit
  for insert to authenticated
  with check (
    coalesce((select private.is_above()), false)
    or (
      private.my_role() in ('gm', 'agm')
      and hotel_id = any ((select private.my_hotels())::text[])
    )
  );

revoke all on public.labor_forecast_overrides from public, anon;
revoke all on public.labor_forecast_override_audit from public, anon;
grant select, insert, update, delete on public.labor_forecast_overrides to authenticated;
grant select, insert on public.labor_forecast_override_audit to authenticated;
grant usage, select on sequence public.labor_forecast_override_audit_id_seq to authenticated;
