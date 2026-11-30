# S32 — Alertas y calendario de campañas

**Ola 4 · P1 · Rama:** `s32-alertas` · **Requiere:** S31 y S36

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S32`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-opcion-b.md` y `docs/historia/slices/S32-*.md`, y ejecuta el slice S32. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
El equipo necesita enterarse de lo que vence y de lo manual que quedó sin hacer, sin revisar campaña por campaña.

## Qué hacer
1. Migración `campana_pasos` (campana_id, paso text, responsable uuid, vence date, hecho_at timestamptz, hecho_por uuid) con RLS para miembros y pruebas pgTAP. Los pasos "a mano" del flujo de una campaña (S38) se guardan aquí con su fecha.
2. `src/calculo/alertas.js` (puro, con unit tests): dadas campañas y pasos, devuelve alertas: campaña que empieza o termina en ≤ 3 días, campaña vencida sin cerrar, paso manual vencido y sin marcar.
3. **Banner horizontal chico** arriba del Home (B): una línea con la alerta más urgente y "N alertas"; al hacer clic se despliega la lista, cada una con enlace a su campaña y "Marcar como hecho" para los pasos manuales.
4. **Calendario** mensual de campañas (pestaña en Campañas, B): barras de inicio a término, hoy marcado, alertas en rojo.

## Criterios de aceptación
- [ ] Unit tests de `alertas.js` (fechas límite, días hábiles no; zona horaria de Chile).
- [ ] pgTAP de `campana_pasos`.
- [ ] E2E (B): con una campaña sintética que termina mañana y un paso manual vencido, el banner muestra 2 alertas; marcar el paso como hecho deja 1.
- [ ] En A nada cambia: los E2E existentes siguen en verde.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/historia/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s32-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Medio: toca el Home (después de S31) y lee lo que crea S38.

## Notas de ejecución

- Base: `s31-home-v2` con `s36-campana-brief-v2` encima (los PR de S30, S31 y S36 aún no estaban en `main`); el PR
  apunta a `s31-home-v2`. La migración (`20261029161436_campana_pasos_v2.sql`) no se aplicó a la base real: los
  pgTAP corren en la CI. Mientras la tabla no exista, el Home de B muestra las alertas de fechas y ninguna de pasos
  (la lectura falla en silencio, con un `console.warn`).
- `campana_pasos` lleva `id` propio, `created_at/updated_at` y la firma de "hecho" la pone la base: el cliente manda
  cualquier `hecho_at` (o `null` para desmarcar) y un trigger deja `now()` y `auth.uid()`; un paso ya hecho no cambia
  de firma. RLS y GRANT como `campana_creadores`. `01_estructura` y `03_acceso` suman la tabla a sus listas.
- Lo puro quedó en dos módulos: `calculo/alertas.js` (las reglas y el orden: pasos vencidos, vencidas sin cerrar,
  termina, empieza) y `calculo/calendario.js` (los días del mes y las barras recortadas al mes). "Cerrada" es una
  campaña con resultados cargados (`piezas`) o con `cerrada: true` (S38 puede ponerlo en `extra`).
- La vista nueva es `vistas/alertas.js`; `home.js` y `campanas.js` solo la llaman (una línea al principio de
  `pintarHome`, una al final de `pintarCamps`). Las clases de tipo de alerta van con prefijo (`al-paso`…): `.paso`
  ya es la sección de un paso del asistente.
- Para S38: `crearPasos(campanaId, [{paso, vence, responsable}])` en `datos/trabajo.js` crea los pasos manuales
  al poner en marcha la campaña; nacen pendientes y aparecen en el banner cuando vencen sin marcarse.
- Las campañas de otros tests comparten la base: el E2E cuenta las alertas de su propia campaña, no el total.

