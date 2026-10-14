-- Storage: el bucket privado `fotos`.
-- Lo miran los miembros; lo suben y lo reemplazan editor y admin. El upsert de
-- Storage necesita INSERT + SELECT + UPDATE, y por eso están las tres.

begin;
select plan(16);

create function pg_temp.corre(sql text) returns integer
language plpgsql as $$
declare n integer;
begin
  execute sql;
  get diagnostics n = row_count;
  return n;
exception when insufficient_privilege then
  return -1;
end;
$$;

-- ===== Cómo quedó el bucket =====

select is((select public from storage.buckets where id = 'fotos'), false,
  'El bucket `fotos` es privado');
select is((select file_size_limit from storage.buckets where id = 'fotos'), 524288::bigint,
  'Con tope de 512 KB por archivo');
select is((select allowed_mime_types from storage.buckets where id = 'fotos'),
  array['image/webp', 'image/jpeg'],
  'Y solo acepta webp y jpeg');

select ok(
  (select bool_and(qual like '%fotos%' or with_check like '%fotos%')
     from pg_policies
    where schemaname = 'storage' and tablename = 'objects'),
  'Todas las políticas de storage.objects están acotadas al bucket `fotos`'
);

-- ===== El editor sube y reemplaza =====

select set_config('request.jwt.claims', json_build_object(
  'sub', '00000000-0000-4000-a000-000000000002',
  'role', 'authenticated', 'email', 'editor@ejemplo.test')::text, true);
set local role authenticated;

select is(
  pg_temp.corre($$insert into storage.objects (bucket_id, name, metadata)
                  values ('fotos', 'per-001.webp', '{"mimetype": "image/webp"}'::jsonb)$$),
  1, 'El editor puede subir una foto');

select is(
  pg_temp.corre($$select 1 from storage.objects where bucket_id = 'fotos'$$),
  1, 'Y la ve (el upsert necesita poder leerla)');

select is(
  pg_temp.corre($$update storage.objects set metadata = '{"mimetype": "image/jpeg"}'::jsonb
                   where bucket_id = 'fotos' and name = 'per-001.webp'$$),
  1, 'Y la puede reemplazar');

-- No hay política de DELETE: una foto equivocada se reemplaza, no se borra.
select is(
  pg_temp.corre($$delete from storage.objects where bucket_id = 'fotos'$$),
  0, 'Pero no la puede borrar: las fotos se reemplazan, no se borran');

-- ===== El lector mira, no toca =====

reset role;
select set_config('request.jwt.claims', json_build_object(
  'sub', '00000000-0000-4000-a000-000000000003',
  'role', 'authenticated', 'email', 'lector@ejemplo.test')::text, true);
set local role authenticated;

select is(
  pg_temp.corre($$select 1 from storage.objects where bucket_id = 'fotos'$$),
  1, 'El lector ve las fotos');

select is(
  pg_temp.corre($$insert into storage.objects (bucket_id, name)
                  values ('fotos', 'colada.webp')$$),
  -1, 'Pero no puede subir ninguna');

select is(
  pg_temp.corre($$update storage.objects set name = 'otra.webp' where bucket_id = 'fotos'$$),
  0, 'Ni reemplazarla');

select is(
  pg_temp.corre($$delete from storage.objects where bucket_id = 'fotos'$$),
  0, 'Ni borrarla');

-- ===== Alguien con sesión pero sin ser del equipo =====

reset role;
select set_config('request.jwt.claims', json_build_object(
  'sub', '00000000-0000-4000-a000-000000000004',
  'role', 'authenticated', 'email', 'fuera@ejemplo.test')::text, true);
set local role authenticated;

select is(
  pg_temp.corre($$select 1 from storage.objects where bucket_id = 'fotos'$$),
  0, 'Quien no es del equipo no ve ninguna foto');

select is(
  pg_temp.corre($$insert into storage.objects (bucket_id, name)
                  values ('fotos', 'colada.webp')$$),
  -1, 'Ni puede subir');

-- ===== Anónimo =====

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select is(
  pg_temp.corre($$select 1 from storage.objects where bucket_id = 'fotos'$$),
  0, 'Un anónimo no ve ninguna foto');

select is(
  pg_temp.corre($$insert into storage.objects (bucket_id, name)
                  values ('fotos', 'colada.webp')$$),
  -1, 'Ni puede subir');

select * from finish();
rollback;
