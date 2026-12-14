-- Work-order close photos. Additive only. Not applied by this change.
-- Review and run it when you are ready. Demo mode does not call this database.
--
-- Replaces private.trg_photo_gate(), the before-update photo gate.
-- No table, policy, trigger, or row is dropped, deleted, or rewritten.
-- The existing photo_gate triggers keep calling this function.
--
-- The app stores a finished work order as status Done. The previous gate
-- listed only lowercase closed/done/completed, so a Done update never asked
-- for a photo. This matches Done and those lowercase values.
-- GM and Above Property skip the work-order close check. The role comes from
-- private.my_role(), the same lookup row-level security uses. JR Corporate
-- is above_property. Every other role still needs the after photo when the
-- hotel requires one and photo_paths is empty.
-- PM tasks, room turns, checklists, cash drops, purchase orders, lost and
-- found, and incidents keep the previous checks.

create or replace function private.trg_photo_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  it record;
  closing boolean;
  role_name text;
begin
  case tg_table_name
  when 'work_orders' then
    closing := lower(btrim(coalesce(new.status, ''))) in ('closed', 'done', 'completed')
      and lower(btrim(coalesce(old.status, ''))) not in ('closed', 'done', 'completed');
    if closing then
      role_name := (select private.my_role())::text;
      if role_name is distinct from 'gm' and role_name is distinct from 'above_property' then
        if coalesce(array_length(new.photo_paths, 1), 0) = 0 then
          perform private.require_photos(new.hotel_id, 'work_order', 'after', new.id::text);
        end if;
      end if;
    end if;
  when 'pm_tasks' then
    if new.done and not coalesce(old.done, false) then
      perform private.require_photos(new.hotel_id, 'pm_task', 'after', new.id::text);
    end if;
  when 'room_turns' then
    if new.cleaned_at is not null and old.cleaned_at is null then
      if lower(coalesce(new.clean_type, '')) like 'deep%' then
        perform private.require_photos(new.hotel_id, 'room_turn', 'deep_before', new.id::text);
        perform private.require_photos(new.hotel_id, 'room_turn', 'deep_after', new.id::text);
      else
        perform private.require_photos(new.hotel_id, 'room_turn', 'after', new.id::text);
      end if;
    end if;
  when 'checklist_runs' then
    if new.completed and not coalesce(old.completed, false) then
      for it in
        select r.step, r.min_photos
        from photo_requirements r
        join checklist_templates t on t.id = new.template_id
        where r.hotel_id = new.hotel_id
          and r.entity_type = 'checklist'
          and r.mode = 'required'
          and r.active
          and (t.name ilike '%' || substr(r.step, 6) || '%' or t.items::text ilike '%' || substr(r.step, 6) || '%')
      loop
        if private.photo_count('checklist', it.step, new.id::text) < it.min_photos then
          raise exception 'PHOTO_REQUIRED:checklist:%:% / Se requiere foto', it.step, new.id;
        end if;
      end loop;
    end if;
  when 'bar_cash_drops' then
    if new.verified_by is not null and old.verified_by is null then
      perform private.require_photos(new.hotel_id, 'bar_cash_drop', 'bag', new.id::text);
    end if;
  when 'purchase_orders' then
    if new.status ilike 'receiv%' and coalesce(old.status, '') not ilike 'receiv%' then
      perform private.require_photos(new.hotel_id, 'purchase_order', 'received', new.id::text);
    end if;
  when 'lost_found_items' then
    if new.status <> 'draft' and old.status = 'draft' then
      perform private.require_photos(new.hotel_id, 'lost_found', '*', new.id::text);
    end if;
  when 'incident_reports' then
    if new.status <> 'draft' and old.status = 'draft' then
      perform private.require_photos(new.hotel_id, 'incident', '*', new.id::text);
    end if;
  end case;
  return new;
end;
$$;

comment on function private.trg_photo_gate() is
  'Requires a photo before a gated completion. A work order moving to Done is exempt when private.my_role() is gm or above_property.';
