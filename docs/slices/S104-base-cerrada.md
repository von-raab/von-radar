# S104 — Base y funciones: cerrar lo que la app no usa

**Rama:** `s104-base-cerrada` · **Base:** `v5` · **Requiere:** la v5 (S97 y S102) · **Tamaño:** M ·
**Toca la base:** sí (y la Edge Function `admin-usuarios`)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S104`. Si no dice `LISTO`, detente y reporta el
> mensaje.
> Lee `CLAUDE.md` (Datos personales, Producción solo lectura), `docs/PRD-v5-1-arreglos.md` (§2.2, §5.5–§5.7 y §6),
> `docs/slices/S81-responsables.md`, `docs/arquitectura/permisos-y-roles.md` y este archivo, y ejecuta el slice S104.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`,
> `engineering:documentation`.

## Por qué
La RLS es la que decide quién ve qué, no lo que baja la app. La revisión encontró permisos más anchos que lo que la
app usa: cualquier `equipo` puede borrar todas las campañas importadas con su historia en cascada (SB-01), leer RUT,
teléfono y comuna de todos los despachos (SB-05) y cambiar el `origen` de una campaña para esconderla (SB-08). Y
`admin-usuarios` deja pasar a un admin que tiene código y entra sin él cuando "Exigir código" está apagado, al revés
de la base y del manual (SB-04). Ningún arreglo cambia lo que se ve en la app. Además, como no existe ningún respaldo
de producción (SB-02) y sacarlo es una acción del dueño, este slice deja el paso a paso escrito.

## Qué hacer

### 0. Antes de escribir la migración: qué usa la app
`grep` de cada lectura y escritura de `campanas`, `despachos` y `respuestas_formulario` en `src/`, `importador/`,
`pruebas/vigia/`, las RPC `security invoker` y los triggers (las RPC definer no cuentan). Anota en las notas la lista
de columnas de `campanas` que se escriben como `authenticated` (la revisión vio `nombre, cliente, desde, hasta, redes,
extra, archivada_en`; confirma `version`, `responsables` y lo de S102) y las de `despachos` que lee `cargaDespachos`.
Prevuelo de solo lectura en producción con `mcp__supabase-von-radar__execute_sql`: solo catálogos (`pg_policies`,
`information_schema.column_privileges`) y conteos.

### 1. La base (pgTAP primero), migración `solo_admin_borra_y_lee`
- **SB-01:** borrar la política "campanas: admin, creador, responsable o importada (borrar)" y crear "campanas: solo
  admin borra" con `(select private.es_miembro()) and (select private.rol_actual()) = 'admin'`. En
  `respuestas_formulario`: `revoke delete … from authenticated` y borrar su política de borrar. Esto **revierte S81 en
  ese punto** (dilo en `permisos-y-roles.md`).
- **SB-05:** borrar "despachos: miembros leen" y crear "despachos: solo admin lee" (mismo predicado). `revoke select
  on public.despachos from authenticated` y `grant select (<columnas de cargaDespachos>)`, **sin `telefono`**.
- **SB-08:** `revoke update on public.campanas from authenticated` y `grant update (<columnas del paso 0>)`. En la
  política de crear, `origen = 'radar'` en el `with check` (el importador usa la clave secreta).
- Una política por comando (modelo S81).

### 2. `admin-usuarios` (SB-04, Vitest primero)
- En `supabase/functions/admin-usuarios/manejador.js`, después de `miembroPorUserId`: si `usuario.aal !== 'aal2'` y
  (`exigirCodigo()` **o** el usuario tiene un factor verificado), 403 con el mensaje de siempre. `repo.tieneCodigo(id)`
  en `admin-usuarios/repo.js` con `auth.admin.mfa.listFactors` (como `datosDeCuentas`).
- El test "con Exigir código apagado, aal1 basta" (`manejador.test.js`) se parte en dos: un admin **sin** factor sigue
  pasando con aal1; uno **con** factor recibe 403.
- `captura/manejador.js` tiene el mismo patrón: lo arregla **S109** (no lo toques aquí).

### 3. Docs
- `docs/arquitectura/permisos-y-roles.md`: las políticas nuevas, por qué solo admin borra y lee despachos.
- **SB-02:** en `docs/runbook.md` §6, una sección "Respaldo sin GitHub Actions" con el paso a paso desde el Mac
  (`scripts/respaldo.sh volcar` y `verificar`, con `pg_dump` 17 y `gpg` ya instalados; dónde guardar el archivo,
  fuera del repo, y la frase en el gestor de contraseñas). Sin cadenas de conexión ni claves: solo los nombres de las
  variables.
- Manual: solo si alguna frase promete algo distinto (por ejemplo, "con el código activado, la contraseña sola no
  sirve": ahora es cierto también con la exigencia apagada).

## Test primero
- pgTAP `NN_solo_admin_borra_y_lee.test.sql`: como `equipo`, `delete from campanas where origen = 'import'` borra 0;
  como admin, sí. `equipo` lee 0 despachos; admin los lee; nadie tiene `select` de `despachos.telefono`. `equipo`
  responsable no cambia `origen` ni `created_at` (error de permiso) y sí `nombre` y `extra`. Crear con
  `origen = 'import'` como `equipo`: rechazado. Nadie borra `respuestas_formulario` por la API.
- Ajustar `03_acceso.test.sql` (la línea de `despachos: miembros leen`) y los pgTAP que fijaban lo de antes.
- Vitest de `admin-usuarios` (SB-04).

## Cómo verificar
- `bash scripts/base-local.sh todo` en verde (todos los pgTAP, no solo el nuevo: otros pueden escribir `campanas`).
- La lista de "Antes de empujar" de `CLAUDE.md` con `npx vitest run --testTimeout=120000`.
- La app no cambia: `npm run revision-visual -- origin/v5 --detalle` sin diferencias (si hay alguna, explícala).

## Qué toca la base
Una migración de políticas y permisos (sin datos). Sección en `docs/salida-v5.md`: prevuelo (catálogos y conteos),
riesgo (una escritura de la app que no esté en la lista de columnas fallaría: por eso el paso 0), aplicar,
verificación (las consultas del pgTAP sobre los catálogos) y vuelta atrás (las políticas y grants de antes). La cuenta
de migraciones al día. La función `admin-usuarios` cambia: anótalo en "Datos fijos" (paso 6, Edge Functions).

## Criterios de aceptación
- [ ] `equipo` no borra campañas ni respuestas del formulario, no lee despachos y no cambia `origen`.
- [ ] Lo que la app hace con esas tablas sigue pasando (pgTAP de lo permitido).
- [ ] Un admin con código y sesión sin código recibe 403 en `admin-usuarios` con la exigencia apagada.
- [ ] Runbook con "Respaldo sin GitHub Actions".
- [ ] La evidencia de HECHO es `supabase/tests/database/*solo_admin*.test.sql` en `origin/v5`.

## Notas de ejecución
