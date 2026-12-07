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

**2026-12-01 · hecho en `v5`** (sin PR, CI en pausa). Migración `20261201144956_contactos_fuera_de_ediciones.sql`,
pgTAP `44_ediciones_sin_contacto` (52 aserciones). **Sin E2E corrido** (sin Docker): el E2E que tocaba esto
(`s62-vivo-sin-pisar`) queda al día y pasa `--list`.

- **SEG-1, la base.** Una sola lista: `private.campos_sensibles()`; `private.campo_sensible` la lee (misma respuesta).
  `ediciones` la rechaza con el check `ediciones_sin_contacto` (para todos, también la clave secreta). Las dos funciones
  con EXECUTE para `authenticated` y `service_role`: el check corre con el rol de quien inserta (sin el grant, 42501).
  **La foto vieja (`foto`) entra en la lista y en el check:** es parte de `campo_sensible` desde S85, "Importar mis
  datos" ya la sube a Storage y producción tiene 0 filas de `ediciones` (prevuelo del 2026-12-01: 0 en total).
- **SEG-1, el camino de escritura:** RPC `guardar_contacto(persona, campos, esperado)`, security definer en `private` con
  el chequeo de miembro adentro y un `public.` que la llama (el patrón de `restaurar_piezas_plan`), en vez de una
  política de UPDATE: así el equipo sigue sin poder editar `contactos` por la API (permisos mínimos), solo esas cuatro
  columnas pasan, devuelve lo de antes (Deshacer aunque la fila no se haya leído) y `esperado` evita pisar lo que otro
  cambió (`{conflicto}`, sin un VR nuevo). Anota en el historial con `private.anotar` + `detalle_edicion` (solo
  `{campo}`): `contactos` no tenía historial; el pgTAP lo confirma.
- **Lo que el slice no decía y salió al hacerlo:** escribir en `contactos` deja la corrección expuesta al importador,
  que es dueño de esas columnas (antes, `ediciones` quedaba encima). La RPC marca `extra.corregido` y el importador
  (`tablas.js` `corregidas`/`columnasCorregibles`, `plan.js` `corregidasDe`) deja esas columnas como en la base;
  `corregido` va por `extraDelEquipo` y `contactoDe` no lo pone en `p.contacto`. Un Deshacer no saca el campo de
  `corregido` (queda protegido con el valor de antes: menor, anotado).
- **El editor:** `separarContacto` (`calculo/ediciones.js`) parte lo escrito; lo de contacto que cambió contra la base
  va a `guardarContacto` (`datos/trabajo.js`, no `datos/contactos.js`, para no cruzar importaciones con `pedir`),
  **esperado** con `guardando()` como las redes y la foto (si falla, el editor sigue abierto: "No se pudieron guardar
  los datos de contacto."). Deshacer (`volverContacto`) vuelve primero el contacto y después la plantilla. En el editor
  esos campos quedan vacíos con "en la base: …" (ya no son "dato del equipo"): el manual lo dice.
- **"Importar mis datos"** (`importarTrabajo`): lo de contacto de un paquete viejo va a `guardarContacto` dentro del
  mismo paso `ediciones` (el E2E S21 espera esa lista de pasos); los demás sensibles se descartan.
- **La carga:** `campo=not.in.(CAMPOS_PERSONALES)`. `CAMPOS_PERSONALES` crece a la lista de la base (13); el Vitest de
  `cache.test.js` lee la última definición de `private.campos_sensibles()` en las migraciones y compara.
- **Queda sin uso** `editadosCon` de `calculo/contacto.js` y el `fuera`/`suman` de `contarConDato` (ya no hay ediciones
  de contacto que sumar): no se tocaron, para no mover más archivos antes de `orden-archivos`.
- **SEG-2:** `supabase/templates/enlace-magico.html` (solo `{{ .Email }}`, sin `<a>`), `[auth.email.template.magic_link]`
  en `config.toml`, y `correo-produccion.js` la suma a `CAMPOS`; una copia de antes (la de la v4, sin esos dos campos)
  se sigue pudiendo restaurar. No se corrió contra producción. `otp_expiry` no cambia.
- **BUG-9:** `lanzarPosts` envuelve lo de después del candado (`lanzarConCandado`) y, si algo lanza antes de que la
  fila pase a una corrida (`candadoListo`), la deja `fallida` con costo 0 y relanza (500). **BUG-10:** `eraAdmin` se
  toma antes de bajar el rol (el repositorio de mentira devuelve el mismo objeto, y así lo encontró el test).
- **Revisión visual** (`origin/v5` contra `HEAD`, `--detalle`): 80 pares, 80 iguales; sin desbordes; la consola, 6
  avisos antes y 6 después (los mismos). El editor no se ve distinto: cambia qué queda en los campos después de
  guardar, no la pantalla. (Con el Chromium de Playwright que ya había en el Mac, sin instalar nada.)
- **`security-review`:** la skill no corrió (busca `origin/HEAD`, que este repo no tiene); se revisó a mano: la RPC es
  definer con `search_path = ''`, chequeo de miembro, solo cuatro columnas y largo máximo; la pública solo para
  `authenticated`; las dos funciones puras con EXECUTE no exponen datos; la plantilla no trae ninguna variable con
  enlace o código.

### Para orden-archivos

- `src/vistas/alta-editor.js`: el guardado del editor (`$('edGuardar').onclick`, con `separarContacto`, `guardarContacto`
  y el `deshacer` combinado) y la función nueva `volverContacto` (junto a `volverEdicion`) → allá en
  `src/vistas/alta-editor/editor.js`. `ED_DE_CONTACTOS` no cambió.
- `src/datos/trabajo.js`: `guardarContacto` (nueva, junto a `guardarEdiciones`) e `importarTrabajo` → allá en
  `trabajo-creadores.js` (o donde quede `guardarEdiciones`) y el import de `CAMPOS_DE_CONTACTO`/`CAMPOS_PERSONALES`.
- `src/datos/cargar.js`: la fila `ediciones` de `TABLAS` (el filtro) y el import de `CAMPOS_PERSONALES`.
- `src/datos/adaptador.js` `contactoDe`; `src/calculo/cache.js` `CAMPOS_PERSONALES`; `src/calculo/ediciones.js`
  `CAMPOS_DE_CONTACTO` y `separarContacto`; `importador/tablas.js` y `plan.js`; `scripts/revision-visual/base-falsa.mjs`
  (`guardar_contacto` en `RPC`).
- **Al juntar: `node scripts/tipos-de-la-base.mjs`** (la migración agrega la RPC `guardar_contacto`).

**Cumplido en `orden-archivos`** (merge de `v5`, 2026-12-01):
- el guardado del editor (`separarContacto`, `guardarContacto`, el `deshacer` combinado) en
  `src/vistas/alta-editor/editor.js`; `volverContacto` en `src/vistas/alta-editor/ediciones.js`, junto a
  `volverEdicion`, y `editor.js` la importa de ahí;
- `guardarContacto` en `src/datos/trabajo-creadores.js`, junto a `guardarEdiciones` (`trabajo.js` la reexporta y
  `trabajo.test.js` la suma a la lista de lo que exporta); `importarTrabajo` sigue en `src/datos/trabajo.js`;
- la fila `ediciones` de `src/datos/cargar.js` con su filtro, escrita con `tabla(…)` como las demás;
- `src/datos/tipos-de-la-base.js` regenerado (`guardar_contacto`).
