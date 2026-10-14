-- Bucket privado `fotos`: las fotos de los creadores.
-- Privado quiere decir que hasta para mirarlas hay que pasar por la RLS de
-- `storage.objects`; no hay URL pública que se pueda pegar en un chat.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public            = excluded.public,
      file_size_limit   = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Mirar: cualquiera del equipo.
create policy "fotos: mira el equipo" on storage.objects
  for select to authenticated
  using (bucket_id = 'fotos' and (select private.es_miembro()));

-- Subir y reemplazar: editor/admin. El upsert de Storage necesita las tres
-- (INSERT para la primera vez, SELECT + UPDATE para pisarla).
create policy "fotos: sube editor" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'fotos'
    and (select private.rol_actual()) in ('admin', 'editor')
  );

create policy "fotos: reemplaza editor" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'fotos'
    and (select private.rol_actual()) in ('admin', 'editor')
  )
  with check (
    bucket_id = 'fotos'
    and (select private.rol_actual()) in ('admin', 'editor')
  );

-- A propósito sin política de DELETE: una foto equivocada se reemplaza (upsert),
-- no se borra. Si alguna vez hace falta borrarlas, se agrega acá con su prueba.
