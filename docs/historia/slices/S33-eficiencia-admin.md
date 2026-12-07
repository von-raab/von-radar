# S33 — Pestaña Eficiencia para el administrador

**Ola 2 · P2 · Rama:** `s33-eficiencia-admin` · **Requiere:** S30

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S33`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-opcion-b.md` y `docs/historia/slices/S33-*.md`, y ejecuta el slice S33. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
El administrador quiere ver la eficiencia del equipo y cuánto se ha cargado o scrapeado y con qué recursos.

## Qué hacer
1. Migración `importaciones` (id, fuente, inicio, fin, filas, cuentas, ok, detalle jsonb). El importador (`importador/`) escribe una fila por corrida. Lectura solo admin (RLS) + pgTAP.
2. En B, pestaña **Eficiencia** (solo admin, junto a Auditoría): uso por persona (de `actividad`: sesiones, vistas, campañas y propuestas creadas, por semana), cargas hechas (fecha, fuente, filas, cuentas, duración, ok) y un total del período.
3. Un lugar marcado para el costo de scraping de la fase 4 (Apify), sin cifras inventadas.

## Criterios de aceptación
- [ ] pgTAP: equipo no lee `importaciones`; admin sí.
- [ ] Test del importador: una corrida con el fixture sintético deja una fila en `importaciones`.
- [ ] E2E (B): admin ve Eficiencia con cifras que suman lo que hay en la base de prueba; equipo no ve la pestaña.
- [ ] En A nada cambia: los E2E existentes siguen en verde.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/historia/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s33-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Bajo.

## Notas de ejecución

- **Base:** migración `20261029155358_importaciones_v2.sql` (`importaciones`: id, fuente, inicio, fin, filas, cuentas,
  ok, detalle jsonb con checks). `authenticated` solo tiene SELECT y la política lo deja solo a `admin`
  (`private.rol_actual()`); escribe solo `service_role`. pgTAP: `05_importaciones.test.sql` (anon, sin membresía,
  equipo, admin, service_role y las restricciones) y `01_estructura` pasa a 13 tablas. La migración no se aplicó a la
  base real: `db push` lo hace el usuario; la CI (`supabase.yml`) la prueba en local.
- **Importador:** `importador/bitacora.js` (`registrarCorrida`, `detalleDeCarga`); `cargar.js` registra la corrida del
  JSON (también si se corta a mitad, con `ok = false`), `importar.js` la de `lefty-fotos`. Un `--dry-run` y un choque no
  dejan fila. `prueba-ci.mjs contar vacio|esperado` comprueba la bitácora en la CI. En `memoria.js` las corridas van en
  `base.corridas`, no en `tablas`, así "la segunda corrida no escribe nada" sigue siendo verdad.
- **Pestaña:** `src/vistas/eficiencia.js` (vista nueva `efic`, `#vEfic` en `index.html` con `data-solo-admin`, botón
  `[data-ir-b="efic"]` en `#bSecciones`, que solo existe en B). `esB()` se decide en `pintarEficiencia`: en A la vista
  solo avisa que es de B. Datos en `src/datos/eficiencia.js`, lógica pura en `src/calculo/eficiencia.js` (semanas de
  lunes a domingo, hasta 26 cuando el período es "desde el principio"). "Campañas creadas" y "propuestas creadas" salen
  de `campanas.created_by/created_at` y `propuestas.owner/created_at` (no de `actividad`, que no registra propuestas).
  El costo de Apify queda como una cifra "—" marcada "pendiente de la fase 4".
- **E2E:** `pruebas/s33-eficiencia-admin.spec.mjs` (admin en B con cifras contra la base; equipo sin pestaña ni lectura;
  A sin cambios y el cambio A ↔ B sin recargar). Corren en la CI (sin Docker en el Mac).
