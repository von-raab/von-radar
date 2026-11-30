# S104 — Base y funciones: cerrar lo que la app no usa

**Rama:** `s104-base-cerrada` · **Base:** `v5` · **Requiere:** la v5 (S97 y S102) · **Tamaño:** M ·
**Toca la base:** sí (y la Edge Function `admin-usuarios`)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S104`. Si no dice `LISTO`, detente y reporta el
> mensaje.
> Lee `CLAUDE.md` (Datos personales, Producción solo lectura), `docs/PRD-v5-1-arreglos.md` (§2.2, §5.5–§5.7 y §6),
> `docs/historia/slices/S81-responsables.md`, `docs/arquitectura/permisos-y-roles.md` y este archivo, y ejecuta el slice S104.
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

**2026-11-30 · rama `s104`, empujada directo a `v5` (CI en pausa).**

### Paso 0: qué usa la app
- **`campanas`, escrituras como `authenticated`:** `crearCampanas` (insert con `filaCampana` + `origen: 'radar'`) y
  `editarCampana` (`src/datos/trabajo.js`), llamada desde Crear/editar campaña (`nombre, cliente, desde, hasta, redes,
  extra`), cerrar (`extra.cerrada`), el tope propio de la captura de S102 (`extra.tope_captura_usd`) y archivar o
  desarchivar (`archivada_en`). `version`, `updated_at` y `updated_by` los ponen triggers (`tocar_version`, firmas):
  no piden permiso de columna. `responsables` es otra tabla. Ninguna RPC invoker ni trigger hace `update
  public.campanas`; la función `captura` lee `campanas` con la sesión (solo `id`) o con la clave secreta. El
  importador y `importador/prueba-ci.mjs` usan la clave secreta. `pruebas/vigia/` no toca estas tablas.
  `mejoras` (lo publicado en la ventana) edita las mismas columnas.
- **`despachos`, lectura:** `cargarFilas` solo con `cargaDespachos` (admin): `id, persona_id, archivo, hoja, lote,
  nombre, rut, comuna, producto, bultos, fecha, extra`. Ninguna RPC invoker los lee. `mejoras` pide un subconjunto (sin
  `fecha`): no se rompe en la ventana.
- **Borrados:** la app nunca borra `campanas` ni `respuestas_formulario` (solo `datos/piezas.js` borra piezas).
- **Prevuelo de solo lectura en producción (2026-11-30):** políticas de S16 (`… miembros leen/agregan/editan/borran`
  en `campanas` y `despachos`, `respuestas_formulario: miembros leen/borran`), `authenticated` con 23 columnas de
  UPDATE en `campanas` y 15 de SELECT en `despachos`, 3 campañas (2 importadas), 267 despachos, 27 migraciones.

### Qué se hizo
- **Migración `20261130135510_solo_admin_borra_y_lee.sql`** (solo políticas y permisos): `campanas: solo admin borra`
  (SB-01, revierte S81 en ese punto); sin DELETE ni política de borrar en `respuestas_formulario`; `despachos: solo
  admin lee` + `revoke select` y `grant select (…)` sin `telefono` (SB-05); `revoke update` + `grant update (nombre,
  cliente, desde, hasta, redes, extra, archivada_en)` y `campanas: miembros crean del Radar` con `origen = 'radar'`
  (SB-08). Una política por comando.
- **pgTAP `38_solo_admin_borra_y_lee.test.sql`** (primero en rojo: 25 de 30 fallaban por el catálogo): lo cerrado y lo
  que la app sigue haciendo (editar el brief como responsable, cerrar y archivar con la versión leída, crear con
  `origen` radar, un admin lee las columnas de la carga y borra una campaña). Ajustados: `03_acceso` (despachos y
  "borrar campañas" del equipo), `16_responsables` (borrar respuestas da 42501) y `17_eliminar_usuario` (cambiar
  `created_by`/`updated_by` de una campaña ahora es 42501 de columna; quién la guardó se prueba con una edición real).
- **SB-04 en `admin-usuarios`:** `repo.tieneCodigo(id)` con `auth.admin.mfa.listFactors` (lanza si Auth no responde:
  500, nunca se abre por un error) y, después de `miembroPorUserId`, 403 si `aal !== 'aal2'` y (`exigirCodigo()` o
  `tieneCodigo`). `exigirCodigo` va primero: con la exigencia encendida no se pregunta a Auth. El test "aal1 basta" se
  partió: sin factor pasa; con factor, 403 (también al intentar crear un admin). `captura/manejador.js` no se tocó
  (S109).
- **E2E (para la CI):** `pruebas/s104-base-cerrada.spec.mjs` (por la Data API: equipo no borra una importada, lee 0
  despachos, nadie pide el teléfono, no cambia `origen` ni crea una importada) y un paso nuevo en
  `s76-segundo-factor-compartida` (apagada la exigencia, el admin con código y sesión aal1 recibe 403). Ajustados los
  que limpiaban campañas como equipo: `borrarCampana` ahora borra como `admin` por defecto, y `s63`, `s77`, `s83`
  pasan `rol: 'admin'`; `s18` pide `despachos?select=id,nombre,rut` (con `select=*` la base da 42501 por el teléfono).
- **Vitest `src/datos/permisos-base.test.js`:** amarra `COLUMNAS_CARGA.despachos` y las columnas de `editarCampana`
  con el último `grant` por columna de las migraciones (falla si se saca la migración; comprobado).
- **Docs:** `permisos-y-roles.md` (sección "Lo que la app no usa (S104)", la reversión de S81 y la regla de SB-04),
  `supabase.md` (tabla de acceso), `pruebas.md` (`borrarCampana`), runbook §6 "Respaldo sin GitHub Actions (desde el
  Mac)" (SB-02, solo nombres de variables, `read -rs` para que nada quede en el historial) y §2 (código), `salida-v5.md`
  (sección S104, 20 migraciones → 61 en producción, paso 6 con `admin-usuarios`, vuelta atrás) y `ESTADO.md` (cuenta
  y la decisión del respaldo). El manual no cambia: "con el código activado, la contraseña sola no sirve para nada"
  ahora es cierto también con la exigencia apagada.

### Decisiones
- **`despachos`: solo se revoca SELECT** (como pide el slice). INSERT/UPDATE/DELETE siguen con GRANT y sin política
  (0 filas), como dejó `permisos_minimos`.
- **El permiso de leer `despachos` es exactamente lo que pide `cargaDespachos`** (sin `created_at`/`updated_at`).
- **`with check (origen = 'radar')` vale también para un admin**: las importadas son solo del importador.
- **La ventana:** quien del equipo tenga abierto el diseño clásico de `mejoras` ve Despacho vacío hasta que entre la v5
  (anotado en "Riesgo en la ventana").

### Verificación
- `bash scripts/base-local.sh todo`: 59 archivos, 59 pasan (2511 aserciones). La lista de "Antes de empujar" en verde
  (Vitest 4223 tests con `--testTimeout=120000`); `npx playwright test --list` sin errores (545 tests, los 3 nuevos).
- `npm run revision-visual -- origin/v5 --detalle`: **72 pares, 72 iguales**, 0 errores de consola, sin desbordes ni
  montados (miré Despacho a 390 px: igual que antes; la base de mentira no aplica la RLS).
- **Rebase:** S108 empujó antes `20261130134321_historial_familia.sql`, así que la migración se renombró con `git mv`
  a `20261130135510_solo_admin_borra_y_lee.sql` (después de la de S108) y `salida-v5.md` quedó con las dos: 20
  migraciones, 61 en producción y 21 pgTAP nuevos. Con el rebase se repitió la lista completa y `base-local` (60
  archivos).
