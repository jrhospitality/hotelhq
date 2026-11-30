-- Let GM, AGM, and JR Corporate upload proof photos for a hotel they manage.
-- Staff at that hotel already could. Aligns portal-photos insert/read with
-- the photos table insert policy (my_hotel or is_mgr_of). Additive policy
-- replacement only; the PHOTO_REQUIRED gate is unchanged.

drop policy if exists portal_photos_insert on storage.objects;
create policy portal_photos_insert on storage.objects
  for insert
  with check (
    bucket_id = 'portal-photos'
    and (
      private.my_hotel() = split_part(name, '/', 1)
      or private.is_mgr_of(split_part(name, '/', 1))
    )
  );

drop policy if exists portal_photos_read on storage.objects;
create policy portal_photos_read on storage.objects
  for select
  using (
    bucket_id = 'portal-photos'
    and (
      private.my_hotel() = split_part(name, '/', 1)
      or private.is_mgr_of(split_part(name, '/', 1))
    )
  );
