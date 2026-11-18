# Salida de las mejoras a producción (segundo despliegue)

El paso a paso para llevar la rama `mejoras` a producción. Va **después** de la v4 (`docs/salida-v4.md`): no se
empieza hasta que la v4 esté mergeada en `main`, con su prueba de humo hecha. Mismas reglas que la v4: lo hace el
**dev** (quien tiene la terminal y las cuentas de la agencia), con la CLI del repo (`npx supabase`, 2.120.0), las
migraciones antes del merge y siempre con `--dry-run` primero. Ninguna clave va a un chat, un PR ni un commit.

Cada paquete que cambia la base tiene su sección: qué migración trae, el prevuelo (solo lectura, en el SQL Editor de
Supabase o con la CLI), el riesgo en la ventana entre aplicar la migración y mergear, y cómo verificar.

## Permisos mínimos en la base

**Migración:** `supabase/migrations/20261118121443_permisos_minimos.sql`. Solo quita permisos; no toca datos ni
columnas, y ninguna pantalla usa lo que quita.

| Qué | Antes | Después |
|---|---|---|
| Función nueva que crea `postgres` (en `public` o `private`) | nace con EXECUTE para `anon` y `authenticated` (por PUBLIC y por los privilegios por defecto de `public`) | nace sin EXECUTE para nadie salvo su dueño: cada migración escribe su `grant execute` |
| Tabla o secuencia nueva en `public` | nace con TRUNCATE/REFERENCES/TRIGGER (tablas) y UPDATE (secuencias) para `anon` y `authenticated` | nace sin nada para ellos |
| Las 13 secuencias de `public` | `anon=w`, `authenticated=w` (setval) | nada para `anon` ni `authenticated`. Todas son de columnas identity: los INSERT siguen andando |
| `contactos` | el equipo lee, agrega, edita y borra (también en masa) | lee y agrega (el alta manual) |
| `despachos` | el equipo lee, agrega, edita y borra | solo lee (los escribe el importador) |
| `cuentas` | 2 políticas de INSERT y 2 de UPDATE (la de "solo admin corrige el usuario" no frenaba nada) | una por comando; el freno al cambio de usuario sigue siendo el trigger `cuentas_normalizar` |

Las RPC de las páginas públicas (`confirmar_lista`, `enlace_publico_estado`, `enviar_formulario`, `formulario_publico`,
`lista_publica`, `reporte_publico`, `responder_lista`) siguen abiertas a `anon` por su GRANT explícito. Borrar una
persona manual sigue llevándose su contacto en cascada y dejando sus despachos sin persona.

### Prevuelo (solo lectura)

En el SQL Editor de producción. Ninguna consulta lee filas de personas: solo catálogos.

```sql
-- 1. Las secuencias de public: todas tienen que ser de una columna identity (deptype 'i'). Si alguna sale '-' o 'a'
--    (serial), DETENTE: quitarle el permiso rompería los INSERT de esa tabla. Pide que la migración la excluya.
select c.relname, coalesce((select d.deptype::text from pg_depend d where d.objid = c.oid
         and d.classid = 'pg_class'::regclass and d.refclassid = 'pg_class'::regclass and d.deptype in ('i', 'a')), '-') as tipo
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'S' order by 1;

-- 2. Las políticas que la migración borra tienen que existir con estos nombres (si no, el db push falla y no aplica nada).
select tablename, policyname, cmd from pg_policies
 where schemaname = 'public' and tablename in ('contactos', 'despachos', 'cuentas') order by 1, 3, 2;

-- 3. Lo que anon puede ejecutar en public hoy: las 7 RPC públicas y ninguna más.
select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE') order by 1;
```

Lo que se vio el **2026-11-18** (producción con las 27 migraciones de `main`, antes de la v4):

1. 13 secuencias, **todas `i`** (identity). Con la v4 se suma `responsables_id_seq`, también identity (en local: 14, todas `i`).
2. `contactos`: leen, agregan, editan, borran. `despachos`: leen, agregan, editan, borran. `cuentas`: leen, "agregan a
   personas manuales", "agregan redes sin cifras", "editan audiencia manual y link", "solo admin corrige el usuario",
   "borran las de personas manuales". Son los nombres que espera la migración.
3. Las 7 RPC públicas, ninguna más.
4. Privilegios por defecto de `postgres` en `public`: funciones `anon=X, authenticated=X`, tablas `anon=Dxtm,
   authenticated=Dxtm`, secuencias `anon=w, authenticated=w`. Es lo que la migración quita. (Los de `storage` no se tocan.)

**Antes del push, en el repo:** que ninguna migración de `mejoras` posterior a `20261118121443` cree una función sin su
`grant execute` (desde esta migración nace cerrada). El pgTAP `19_privilegios_por_defecto` y los demás lo cubren en la
CI; si una política usa un helper nuevo de `private` sin `grant execute … to authenticated`, sus pgTAP fallan con 42501.

### Riesgo en la ventana

**Bajo.** Entre el `db push` y el merge, ni la versión publicada (la v4) ni la de `mejoras` editan o borran contactos o
despachos, ni agregan despachos (`src/datos` solo inserta contactos en el alta, `guardarAltas`), y ninguna depende de
la política "solo admin corrige el usuario". El `drop policy`/`create policy` toma un bloqueo exclusivo de un instante
sobre `contactos`, `despachos` y `cuentas`: una escritura que coincida espera milisegundos. El importador usa la clave
secreta (salta la RLS) y `enviar_formulario` es security definer: no cambian. La migración se puede aplicar antes del
merge sin avisar al equipo.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # tiene que listar 20261118121443_permisos_minimos.sql (y las otras de mejoras)
npx supabase db push --linked
```

### Verificación

1. Repite las consultas 1 a 3 del prevuelo: (1) las secuencias ya no dan nada; mírala con
   `select relname, relacl from pg_class where relkind = 'S' and relnamespace = 'public'::regnamespace;` (solo `postgres`
   y `service_role`); (2) `contactos` queda con leen y agregan, `despachos` con leen, `cuentas` con leen, agregan,
   editan audiencia manual y link, borran las de personas manuales; (3) siguen las 7.
2. Los privilegios por defecto no nombran a `anon` ni a `authenticated` (tiene que dar 0):
   ```sql
   select count(*) from pg_default_acl d, aclexplode(d.defaclacl) a
    where d.defaclrole = 'postgres'::regrole and d.defaclnamespace in (0, 'public'::regnamespace)
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole);
   ```
3. **Advisors → Performance Advisor** (o `npx supabase db advisors --linked --type performance`): ya no aparece
   `multiple_permissive_policies` en `cuentas`. El **Security Advisor** muestra los mismos avisos esperados que antes
   (`docs/runbook.md` §9): esta migración no suma ninguno.
4. En el Radar, con una cuenta `equipo`: dar de alta un creador de prueba con teléfono (se guarda), abrir su ficha (se
   ve el contacto) y agregarle una red o editar su link (se guarda). Con una cuenta admin: corregir el usuario de una
   red (se guarda). Un enlace público de lista o reporte abre. El creador de prueba lo borra después un admin desde
   Supabase (Table Editor → `personas`, la fila `man:…`): su contacto se va en cascada.

### Vuelta atrás

No hace falta volver atrás por la app: nada de lo que quita lo usa una pantalla. Si apareciera algo que sí lo necesita
(por ejemplo, una función nueva sin su GRANT, que falla con "permission denied for function", 42501), el arreglo es una
migración nueva con ese `grant execute`, no un rollback. Para reponer lo de contactos y despachos (solo si una pantalla
nueva lo necesitara), una migración con las políticas de la base (`20261014135548_esquema_base_y_rls.sql`, sección
"Tablas de trabajo con CRUD completo para miembros").

## Respaldo con rol propio

**Migración:** ninguna. Es un cambio a mano en la base y en un secreto de GitHub: crear el rol `respaldo` (solo lee,
con `bypassrls`) y poner su URI en `SUPABASE_DB_URL`. No va en una migración porque la clave no puede ir al repo. El paso
a paso, con su vuelta atrás y la checklist, está en `docs/operacion.md`, "Un rol propio para el respaldo". El workflow
`respaldo-semanal.yml` no cambia. El pgTAP `20_rol_respaldo` (sí entra con `mejoras`) prueba ese mismo rol en la CI.

**Cuándo:** después de la v4 y fuera de la ventana entre `db push` y merge de cualquier despliegue (el respaldo de antes
de migrar tiene que salir con un secreto que ya se sabe que anda). Conviene con Actions andando, para hacer la última
verificación (un **Run workflow** del respaldo) el mismo día.

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos, ninguna fila de personas.

```sql
select
  (select row(rolsuper, rolcreaterole, rolbypassrls)::text from pg_roles where rolname = current_user) as yo,
  (select string_agg(r.rolname || ' admin=' || m.admin_option, ', ') from pg_auth_members m
     join pg_roles r on r.oid = m.member where m.roleid = 'pg_read_all_data'::regrole) as miembros_pg_read_all_data,
  (select count(*) from pg_roles where rolname = 'respaldo') as existe_respaldo,
  current_setting('password_encryption') as cifrado_claves,
  (select string_agg(n.nspname, ', ') from pg_namespace n, aclexplode(n.nspacl) a
    where a.grantee = 0 and a.privilege_type = 'CREATE') as esquemas_donde_todos_crean,
  (select string_agg(n.nspname || '.' || c.relname || ' ' || a.privilege_type, ', ')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) a
    where a.grantee = 0 and a.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
      and n.nspname not in ('pg_catalog', 'information_schema')) as tablas_donde_todos_escriben;
```

Lo que se vio el **2026-11-18**:

- `yo` = `(f,t,t)`: el SQL Editor corre como `postgres`, que no es superusuario pero tiene `createrole` y `bypassrls`
  (sin `bypassrls` no podría crear un rol con `bypassrls`) y es miembro de `pg_read_all_data` con `admin=true` (sin eso
  no podría darlo). Si cambia, **detente**: el paso 1 fallaría.
- `existe_respaldo` = 0 (si sale 1, alguien ya lo creó: revisa sus atributos con la primera consulta de la
  verificación antes de seguir). `cifrado_claves` = `scram-sha-256`, lo que pide Supavisor.
- Nadie crea en ningún esquema por ser PUBLIC; la única tabla que todos pueden tocar es `cron.job_run_details DELETE`
  (de Supabase, dueño `supabase_admin`: no se cambia como `postgres`). Por eso el rol puede borrar el historial de
  `pg_cron`; está dicho en `docs/operacion.md`. Si aparece otra, anótala ahí antes de seguir.
- Ninguna función `security definer` que pueda llamar cualquiera en `public`, `private`, `auth`, `cron`, `storage` ni
  `extensions`: el rol no hereda nada que escriba por esa vía.
- Postgres 17.11; 47 tablas en `public`, `private` y `auth`, 36 con RLS (las que obligan a `bypassrls`).

### Riesgo en la ventana

**Ninguno para la app**: el Radar no usa `SUPABASE_DB_URL` ni el rol. Lo único que cambia de dueño es el respaldo
semanal. Si el secreto queda mal (usuario o clave), el respaldo termina en **rojo** con un error de conexión y no se
hace: por eso la checklist prueba la URI desde la terminal (`respaldo.sh contar`) antes de cargarla en GitHub, y la
vuelta atrás es volver a poner la URI de `postgres`. Si Supavisor no reconociera `respaldo.<ref>` (no está probado
contra producción: Supavisor busca la clave con `pgbouncer.get_auth`, que existe), el error sale en ese mismo paso.

### Verificación

La checklist de `docs/operacion.md`, "Un rol propio para el respaldo": el rol con `false, false, false, true, true` y
solo `pg_read_all_data`; los mismos conteos con `respaldo` y con `postgres`; `delete … where false` y `create table x
()` con permiso denegado; **Respaldo semanal** en verde con `auth.users: 1` y las mismas entradas que la última
corrida con `postgres`.
