# S112 — Contacto fuera de `ediciones`, el enlace mágico y las funciones

**Rama:** `s112-contactos-y-enlaces` · **Base:** `v5` · **Requiere:** nada (la v5 completa) · **Tamaño:** M ·
**Toca la base:** sí (y las Edge Functions `captura` y `admin-usuarios`)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** en el worktree, desde `origin/v5`:
> ```bash
> git fetch origin && git merge-base --is-ancestor origin/v5 HEAD && echo "rama al día"
> git ls-tree -r --name-only origin/v5 docs/slices | grep -q '^docs/slices/S112-' && echo "doc en v5"
> git ls-tree -r --name-only origin/v5 supabase/tests/database | grep -q 'ediciones_sin_contacto' && echo "YA HECHO"
> ```
> Si falta "rama al día" o "doc en v5", o sale "YA HECHO", detente y reporta.
> Lee `CLAUDE.md`, `docs/PRD-v5-2.md` (§2.3, §5.5, §5.6 y §8), `docs/arquitectura/datos-y-carga.md`,
> `docs/arquitectura/acceso-y-sesion.md`, `docs/arquitectura/permisos-y-roles.md`, `docs/despliegue.md` (pasos 2 y 7)
> y este archivo, y ejecuta el slice S112.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `security-review`.

## Por qué
Corregir el RUT, el teléfono, el correo o la dirección de un creador en el editor deja el valor viejo y el nuevo como
filas de `ediciones`, que la carga baja entera a cada miembro (y a su copia local) y que nunca se borran (SEG-1). Hoy
hay 0 filas así en producción: hay que cerrarlo antes de la primera corrección. Al lado, el Magic Link de Auth usa la
plantilla de Supabase, con el enlace que un comodín en las Redirect URLs puede desviar a otro dominio (SEG-2; el
comodín se borra en el panel, esto es la parte de código). Y dos fallas chicas de las Edge Functions que la salida de
la v5 ya despliega (BUG-9, BUG-10): van aquí para no sumar otro despliegue de funciones después.

## Qué hacer

### SEG-1, los datos de contacto no van a `ediciones`
- **El editor** (`src/vistas/alta-editor.js`, `ED_DE_CONTACTOS` y su guardado): `telefono`, `email`, `rut` y `direccion`
  se guardan en `contactos` (una RPC o una política acotada de `contactos`; hoy `src/datos/contactos.js` solo lee),
  pasando por `guardando()` y con Deshacer, como el resto del editor. Nunca como fila de `ediciones`.
- **La base:** un check (o trigger) en `ediciones` que rechace una fila cuyo `campo` sea sensible según
  `private.campo_sensible` (`20261118191946_historial.sql`). El historial de `contactos` ya enmascara los sensibles:
  confírmalo con un test.
- **La carga** (`src/datos/cargar.js`, la tabla `ediciones`): no pide filas de campos sensibles (defensa por si quedara
  alguna vieja).
- **Una sola lista:** `CAMPOS_PERSONALES` (`src/calculo/cache.js`) y `private.campo_sensible` traen los mismos campos;
  un test lo compara (lee la migración o pregunta a la base local).

### SEG-2, el enlace mágico (la parte de código)
- `supabase/templates/enlace-magico.html` nueva, en el estilo de `invitacion.html` y `recuperacion.html`, **sin**
  `{{ .ConfirmationURL }}` ni otro enlace: "Para entrar al Radar, pídele a un admin que te mande un enlace". En
  `supabase/config.toml`, `[auth.email.template.magic_link]` con su asunto y `content_path`.
- `scripts/correo-produccion.js` y `scripts/configurar-correo-produccion.sh` (que ya suben invitación y recuperación)
  suben también la de Magic Link (`mailer_subjects_magic_link`, `mailer_templates_magic_link_content`), con su test en
  `scripts/correo-produccion.test.js`. **No lo corras contra producción**: lo corre el dueño en la salida.
- `docs/despliegue.md` paso 2 (el comodín, que ya está) y paso 7 (la plantilla nueva); `docs/salida-v5.md`, el paso en
  que se corre el script.

### BUG-9 y BUG-10, las funciones
- `supabase/functions/captura/manejador.js` `lanzarPosts`: try/finally que deja la fila `fallida` con costo 0 si algo
  falla antes de llamar a Apify, para que "Actualizar cifras" no quede trabado hasta el `reconciliar` diario.
- `supabase/functions/admin-usuarios/manejador.js` `eliminar`: si `borrarCuenta` falla, le devuelve el rol que tenía.

## Test primero
- pgTAP `supabase/tests/database/44_ediciones_sin_contacto.test.sql` (evidencia de HECHO): insertar en `ediciones` un
  campo sensible falla; uno que no lo es, pasa; el editor puede escribir esos campos en `contactos` por el camino
  nuevo y el `equipo` no puede escribir donde no debe (lo que diga `permisos-y-roles.md`).
- Vitest: el guardado del editor manda los campos de contacto a `contactos` y nada sensible a `ediciones`; la carga no
  pide sensibles; `CAMPOS_PERSONALES` = `private.campo_sensible`.
- `scripts/` (Vitest): `config.toml` trae la plantilla de Magic Link y su HTML no tiene `ConfirmationURL`;
  `correo-produccion.js` la incluye.
- `supabase/functions/*` (Vitest con Apify y Auth de mentira): BUG-9 deja la fila `fallida` con costo 0; BUG-10
  devuelve el rol.

## Cómo verificar
- `bash scripts/base-local.sh todo` y la lista de "Antes de empujar" de `CLAUDE.md`.
- `npm run revision-visual -- origin/v5 --detalle`: el editor no debería verse distinto; si cambia, explícalo.

## Qué toca la base
Una migración (el check de `ediciones` y el camino de escritura de `contactos`). Sección en `docs/salida-v5.md`:
prevuelo de solo lectura (**cuántas filas de `ediciones` tienen un campo sensible: tiene que ser 0**, solo el conteo;
si no es 0, la migración no se aplica y se avisa al dueño), riesgo, aplicar, verificación y vuelta atrás. En "Datos
fijos": la cuenta de migraciones y la fila de Edge Functions (`captura` y `admin-usuarios` cambian otra vez).

## Para orden-archivos
`ED_DE_CONTACTOS` y el guardado del editor allá viven en `src/vistas/alta-editor/editor.js`; `src/datos/cargar.js`
cambió por el typecheck; `calculo/cache.js`, `supabase/` y `scripts/` están igual. **Al juntar, `node
scripts/tipos-de-la-base.mjs`** si la migración agrega una RPC. Anota aquí las funciones que cambiaste.

## Docs
`docs/arquitectura/datos-y-carga.md` (qué baja de `ediciones`), `permisos-y-roles.md` (quién escribe `contactos`),
`acceso-y-sesion.md` (la plantilla), `captura-apify.md` (BUG-9), el runbook si cambia algo de usuarios (BUG-10).

## Criterios de aceptación
- [ ] Ninguna fila de `ediciones` puede tener un campo sensible; el editor los guarda en `contactos` con Deshacer.
- [ ] La carga no trae datos de contacto en `ediciones`; `CAMPOS_PERSONALES` y la base dicen lo mismo.
- [ ] La plantilla de Magic Link del repo no trae enlace y el script de correo la sube.
- [ ] Una falla antes de Apify no traba "Actualizar cifras"; eliminar un admin con Auth caído no le cambia el rol.
- [ ] La evidencia de HECHO es `supabase/tests/database/*ediciones_sin_contacto*.test.sql` en `origin/v5`.

## Notas de ejecución
