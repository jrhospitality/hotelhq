-- Last real change on a work order. Additive only.
-- Existing rows are not updated, deleted, or rewritten.
-- updated_at stays null until a later change is stored.
-- A new row starts with updated_at equal to created_at, which is creation,
-- not a later update. Status, title, description, and photo_paths changes
-- set updated_at to the database clock. A persisted work-order photo does
-- the same. Comments are not stored on work_orders, so they do not.

alter table public.work_orders
  add column if not exists updated_at timestamptz;

comment on column public.work_orders.updated_at is
  'Last time status, title, description, or photos changed after the row was created. Null when no later change is stored. Equal to created_at on insert.';

revoke update (updated_at) on table public.work_orders from public, anon, authenticated;

create or replace function private.trg_work_order_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.updated_at := coalesce(new.created_at, pg_catalog.now());
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if btrim(coalesce(new.status, '')) is distinct from btrim(coalesce(old.status, ''))
       or btrim(coalesce(new.title, '')) is distinct from btrim(coalesce(old.title, ''))
       or btrim(coalesce(new.description, '')) is distinct from btrim(coalesce(old.description, ''))
       or coalesce(new.photo_paths, '{}'::text[]) is distinct from coalesce(old.photo_paths, '{}'::text[])
    then
      new.updated_at := pg_catalog.now();
    elsif pg_catalog.current_setting('hhq.work_order_touch', true) = '1' then
      if new.updated_at is null
         or new.updated_at > pg_catalog.now() + interval '2 minutes' then
        new.updated_at := pg_catalog.now();
      end if;
    else
      new.updated_at := old.updated_at;
    end if;
    return new;
  end if;

  return new;
end;
$$;

comment on function private.trg_work_order_updated_at() is
  'Sets updated_at from the database clock when status, title, description, or photo paths change. Other writes keep the previous value.';

revoke all on function private.trg_work_order_updated_at() from public, anon, authenticated;

drop trigger if exists work_order_updated_at on public.work_orders;
create trigger work_order_updated_at
  before insert or update on public.work_orders
  for each row execute function private.trg_work_order_updated_at();

create or replace function private.trg_work_order_photo_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  wo_id bigint;
  stamp timestamptz;
begin
  if tg_op <> 'INSERT' then
    return new;
  end if;
  if new.entity_type is distinct from 'work_order' then
    return new;
  end if;
  if coalesce(new.stale, false) then
    return new;
  end if;
  if new.entity_id is null or new.entity_id !~ '^[0-9]+$' then
    return new;
  end if;
  wo_id := new.entity_id::bigint;
  stamp := coalesce(new.uploaded_at, pg_catalog.now());
  if stamp > pg_catalog.now() + interval '2 minutes' then
    stamp := pg_catalog.now();
  end if;
  perform pg_catalog.set_config('hhq.work_order_touch', '1', true);
  update public.work_orders
     set updated_at = stamp
   where id = wo_id
     and hotel_id = new.hotel_id
     and (updated_at is null or updated_at < stamp);
  return new;
end;
$$;

comment on function private.trg_work_order_photo_touch() is
  'A stored work-order photo sets that work order updated_at to the photo upload time. Stale photos do not.';

revoke all on function private.trg_work_order_photo_touch() from public, anon, authenticated;

drop trigger if exists work_order_photo_touch on public.photos;
create trigger work_order_photo_touch
  after insert on public.photos
  for each row execute function private.trg_work_order_photo_touch();
