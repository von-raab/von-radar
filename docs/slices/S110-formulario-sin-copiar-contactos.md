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
