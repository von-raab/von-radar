-- S16 · Storage: bucket privado `fotos` para las fotos de los creadores (las sube S21).
--
-- Privado: no hay URL pública; la app pide URLs firmadas. El bucket valida tamaño y tipo, además
-- de lo que valide el cliente. Las fotos van en `personas/<id>.webp`.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Subir con upsert necesita INSERT + SELECT + UPDATE: con menos, reemplazar una foto falla en
-- silencio. DELETE es para "Borrar foto" (S21). Todo solo para miembros y solo en `personas/`.
create policy "fotos: miembros ven"
  on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (select private.es_miembro()));

create policy "fotos: miembros suben"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'fotos'
    and (storage.foldername(name))[1] = 'personas'
    and (select private.es_miembro())
  );

create policy "fotos: miembros reemplazan"
  on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (select private.es_miembro()))
  with check (
    bucket_id = 'fotos'
    and (storage.foldername(name))[1] = 'personas'
    and (select private.es_miembro())
  );

create policy "fotos: miembros borran"
  on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (select private.es_miembro()));
