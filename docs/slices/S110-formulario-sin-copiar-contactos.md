# S110 — El formulario no copia a contactos

**Rama:** `s110-formulario-sin-copiar-contactos` · **Base:** `v5` · **Requiere:** nada (la v5 completa) · **Tamaño:** M
· **Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** en el worktree, desde `origin/v5`:
> ```bash
> git fetch origin && git merge-base --is-ancestor origin/v5 HEAD && echo "rama al día"
> git ls-tree -r --name-only origin/v5 docs/slices | grep -q '^docs/slices/S110-' && echo "doc en v5"
> git ls-tree -r --name-only origin/v5 supabase/tests/database | grep -q 'formulario_sin_contactos' && echo "YA HECHO"
> ```
> Si falta "rama al día" o "doc en v5", o sale "YA HECHO", detente y reporta. (`scripts/prerrequisitos.sh` no conoce
> este slice: PRD v5.2 §6.)
> Lee `CLAUDE.md`, `docs/PRD-v5-2.md` (§2.1, §5.1 y §8), `docs/arquitectura/paginas-publicas-y-formulario.md`,
> `docs/arquitectura/importador.md`, `docs/historia/slices/S95-formulario-mas-completo.md` y este archivo, y ejecuta el
> slice S110.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design:ux-copy`.

## Por qué
El dueño decidió el 2026-12-01 la opción A de SB-06: el formulario público deja de copiar el teléfono y la dirección
del creador a `contactos`, que lee todo el equipo y no se borra, porque lo que el creador acepta dice "solo para
enviarme el producto de esta campaña". Lo que el equipo necesita para despachar a esa campaña se lee de
`respuestas_formulario` de esa campaña. **Lo ya copiado no se toca** y **las respuestas no se borran nunca**. La Ley
21.719 rige desde hoy: va antes de la salida de la v5. De paso, el importador: BUG-3 dejaría en null justo lo que "no se
toca", y BUG-8 vive en el mismo archivo.

## Qué hacer

### SB-06, el formulario
- **La base:** una migración con `create or replace function public.enviar_formulario(text, boolean, jsonb)`, misma
  firma, mismos permisos, **sin** el bloque "contactos: completa solo lo vacío". Parte del cuerpo de la última
  migración que la define (hoy `20261119161348_formulario_v2.sql`; confírmalo con
  `grep -l "function public.enviar_formulario" supabase/migrations/*.sql`). Al día el `comment on function` y el de la
  tabla `respuestas_formulario` ("no se borran: decisión del dueño del 2026-12-01").
- **Retención:** `respuestas_formulario` sigue sin política de borrar para nadie (S104 la quitó) y sin job de pg_cron:
  no agregues ninguno.
- **El despacho lee la respuesta:** `grep -rn "telefono\|direccion" src/` y revisa cada lectura que sirva para
  despachar a una campaña. "Descargar envíos" (`vistas/envios.js`, `datos/formularios.js`, `calculo/formulario.js`
  `filasEnvios`) ya lee `respuestas_formulario`: confírmalo con un test. Lo que lea `contactos` para despachar a una
  campaña pasa a la última respuesta del creador en esa campaña. Lo que cuenta datos de la ficha ("Con teléfono" de
  Más, `CAMPOS_DESPACHO` de Kal.AI) sigue con `contactos`: es la ficha, no el envío.
- **El texto del consentimiento no cambia** (`src/publico/formulario.js`, `CONSENTIMIENTO` y `PRIVACIDAD`): con A dice
  la verdad. Si encuentras algo que lo contradiga, no lo cambies: anótalo y avisa.

### BUG-3 y BUG-8, el importador
- `importador/mapeo.js` `filaContacto` e `importador/tablas.js`: una columna que la fuente trae vacía no se manda (o
  se compara campo por campo): reimportar no deja en null un teléfono o una dirección que ya está en la base.
- `importador/mapeo.js` `fecha`: una fecha imposible (`2026-02-30`) se rechaza antes de escribir, con la validación de
  `fechaRara` (`importador/revision.js`), y el resumen lo cuenta (sin el dato).

## Test primero
- pgTAP `supabase/tests/database/42_formulario_sin_contactos.test.sql` (evidencia de HECHO), con datos sintéticos: un
  enlace de formulario, `enviar_formulario` con "Sí", teléfono y dirección → `contactos` con las mismas filas y los
  mismos valores antes y después (conteo y la fila del creador); la respuesta sí queda en `respuestas_formulario`;
  `authenticated` no tiene `delete` sobre `respuestas_formulario` y ningún job de `cron.job` la nombra.
- Vitest del importador (`importador/mapeo.test.js` o `tablas.test.js`): la fila de contacto de una persona sin
  teléfono en la fuente no trae `telefono: null` (BUG-3); `2026-02-30` no llega a la base (BUG-8).
- Vitest de "Descargar envíos": con `contactos` vacío y la respuesta del formulario, la fila del Excel trae el
  teléfono y la dirección de la respuesta (valores inventados).
- Un test que fija el texto del consentimiento ("solo para enviarme el producto de esta campaña").

## Cómo verificar
- `bash scripts/base-local.sh todo` en verde y la lista de "Antes de empujar" de `CLAUDE.md`.
- `npm run revision-visual -- origin/v5 --detalle`: no debería cambiar nada; si cambia, explícalo.

## Qué toca la base
Una migración (`enviar_formulario` sin la copia; comentarios). Sección en `docs/salida-v5.md`: prevuelo de solo lectura
(cuántas filas tiene `contactos`, solo el conteo; que `enviar_formulario` existe con esa firma), riesgo (ninguno para
lo ya copiado), aplicar, verificación (el pgTAP y un envío de prueba en la prueba de humo) y vuelta atrás (la versión
anterior del cuerpo). La cuenta de migraciones de "Datos fijos" al día. Firma igual: `tipos-de-la-base.js` no cambia.

## Para orden-archivos
`importador/` y `src/publico/` están en el mismo lugar; `vistas/campana.js` allá está partido en `vistas/campana/`.
Anota aquí las funciones que cambiaste y dónde viven allá.

## Docs
`docs/arquitectura/paginas-publicas-y-formulario.md` (qué guarda el formulario y qué no), `importador.md` (BUG-3 y
BUG-8), el runbook (las respuestas del formulario no se borran: decisión del 2026-12-01), el manual si cambia lo que ve
el equipo (la ficha ya no recibe lo del formulario) y `docs/ESTADO.md` (SB-06 resuelto).

## Criterios de aceptación
- [ ] Responder "Sí" en el formulario no crea ni cambia filas de `contactos`; lo ya copiado sigue igual.
- [ ] Lo que el equipo usa para despachar a una campaña trae el teléfono y la dirección de la respuesta de esa campaña.
- [ ] `respuestas_formulario` no se borra: sin política de borrar y sin job.
- [ ] Reimportar no deja en null un contacto que la fuente trae vacío; una fecha imposible no llega a la base.
- [ ] La evidencia de HECHO es `supabase/tests/database/*formulario_sin_contactos*.test.sql` en `origin/v5`.

## Notas de ejecución

**2026-12-01 (agente, rama `s110` desde `origin/v5`, empujado directo a `v5`).**

- **Paso 0:** "rama al día" y "doc en v5"; sin "YA HECHO".
- **SB-06, la base.** Migración `20261201144308_formulario_sin_contactos.sql`: `enviar_formulario` con el cuerpo de
  `20261119161348_formulario_v2.sql` sin el bloque "contactos: completa solo lo vacío"; misma firma, `revoke`/`grant`
  iguales, `comment on function` y `comment on table respuestas_formulario` ("no se borran: decisión del dueño del
  2026-12-01"). Sin política de borrar ni job nuevos. `tipos-de-la-base.js` no cambia (misma firma).
- **Test primero.** `42_formulario_sin_contactos.test.sql` falló 5 de 22 con la base de antes (contactos con 1 fila
  más, la dirección vacía completada, los dos comentarios) y pasó con la migración. `09_formulario_creadores` y
  `37_formulario_v2` probaban la copia: ahora prueban que no copia (`is_empty` y la dirección vacía sigue vacía).
- **Dónde lee el despacho.** `grep -rn "telefono\|direccion" src/`: lo que despacha a una campaña ya leía
  `respuestas_formulario` ("Descargar envíos", `vistas/envios.js` → `filasEnvios`; "Ver respuesta",
  `vistas/formulario-creador.js` → `datosEnvio`). No hubo que mover ninguna lectura. Lo que lee `contactos`
  (`fichaContacto` y la "Ficha de envío", `ficha_envio`, "Con teléfono" de Más, `CAMPOS_DESPACHO` de Kal.AI, el
  editor) es la ficha, no el envío de una campaña: se queda. El Vitest nuevo de `envios.test.js` lo fija con
  `contactos` vacío en una persona y con otros valores en la otra; pasó de entrada (confirma lo que ya había, como pide
  el slice).
- **Consentimiento:** el texto no cambia y `formulario.test.js` fija `CONSENTIMIENTO` y `PRIVACIDAD`. Nada lo
  contradice: "Los ve solo el equipo de Von Raab que coordina el envío" calza con la RLS de `respuestas_formulario`
  (quien ve la campaña). Anotado, sin cambio: la cascada al borrar una campaña o una persona (solo admin) sí se lleva
  las respuestas; "no se borran nunca" se lee como "nadie las borra por la API ni hay job".
- **E2E:** `s55-formulario-creadores.spec.mjs` (55.1) comprueba que el "Sí" deja el contacto igual (`fotoContacto`).
  `restaurarContacto` se queda en las tres specs como red de seguridad; sus comentarios, al día. No corrieron (sin
  Docker ni CI); `npx playwright test --list` sin errores.
- **BUG-3.** `filaContacto` manda `rut`, `telefono`, `direccion`, `email` y `tarifa` solo si la fuente los trae (texto
  vacío o solo espacios = no los trae). `TABLAS.contactos.siLasTrae` lista esas cinco: `planear` no compara la que la
  fila no trae y `escribir` ya agrupaba el upsert por columnas, así que la base se queda con la suya y la verificación
  cuadra. Elegí "no mandar" en vez de "copiar la de la base" para no escribir lo que no cambió. Costo (anotado en
  `importador.md`): borrar un dato en la planilla ya no lo borra en la base. Tests: `mapeo.test.js`, `plan.test.js` y
  una carga completa en `cargar.test.js` (la 2.ª corrida no escribe); fallaron antes del arreglo.
- **BUG-8.** `fechaRara` se exporta de `revision.js` y la usan `fecha` de `mapeo.js` (campañas y piezas) y
  `fechaDeDatos` de `seguidores.js` (`meta.generado` iba a `extra.seg_fecha`: el `Date` de JS aceptaba `2026-02-30` como
  2 de marzo). La revisión ya contaba esas fechas en `fechas_raras`; ahora además se cargan vacías, como decía el doc.
- **Producción (solo lectura, 2026-12-01):** `contactos` 6.504 filas, `enviar_formulario(text, boolean, jsonb)` existe,
  0 jobs con `respuestas_formulario`, 27 migraciones. Sección en `docs/salida-v5.md`; la cuenta pasa a 24 migraciones
  de la v5 y 65 en producción después (también en `ESTADO.md`).
- **Revisión visual:** `npm run revision-visual -- origin/v5 HEAD --detalle`: 80 pares, 80 iguales; la consola, 6
  errores o avisos antes y 6 después (los mismos, de la base de mentira). Nada visible cambia: el manual solo suma el
  párrafo de para qué sirve lo que deja el creador. Para correrla sin instalar el navegador que pide Playwright 1.64.1
  (1248), `PLAYWRIGHT_BROWSERS_PATH` apuntó a una carpeta temporal con enlaces al 1254 que ya estaba en el Mac.
- **Docs:** `paginas-publicas-y-formulario.md`, `importador.md`, `formato-json.md`, el runbook (§8, las respuestas no
  se borran), el manual (lo del formulario es para esa campaña), `ESTADO.md` (SB-06 resuelto), SB-06 en el PRD v5.1 y
  BUG-3/BUG-8 en la auditoría.

### Para orden-archivos

Nada de esto vive en `vistas/campana.js`. Lo que cambió, con la misma ruta allá:

- `importador/mapeo.js`: `fecha`, `lleno` (nueva) y `filaContacto`.
- `importador/plan.js`: `planear` (la condición de `igual`, con `siLasTrae`).
- `importador/tablas.js`: `TABLAS.contactos.siLasTrae` y el typedef.
- `importador/revision.js`: `fechaRara` pasa a `export`.
- `importador/seguidores.js`: `fechaDeDatos`.
- Tests: `importador/{mapeo,plan,cargar,seguidores}.test.js`, `src/vistas/envios.test.js`,
  `src/publico/formulario.test.js` y `pruebas/s55-formulario-creadores.spec.mjs` (más comentarios en s95 y s105).

**Cumplido en `orden-archivos`** (merge de `v5`, 2026-12-01): todo esto está en la misma ruta allá y entró sin
conflictos ni cambios a mano.
