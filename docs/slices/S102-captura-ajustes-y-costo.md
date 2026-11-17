# S102 — Captura: Ajustes, topes y costo

**Rama:** `s102-captura-ajustes` · **Base:** `v5` · **Requiere:** S100 y S101 · **Tamaño:** M · **Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S102`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (Ajustes S20, S76 Seguridad, S79 permisos), `docs/captura-automatica.md` (§1, §6, §11) y este
> archivo, y ejecuta el slice S102. Todo lo visible va solo en B y solo para admin.
> Skills: `superpowers:test-driven-development`, `design-taste-frontend`, `ux-heuristics`, `design:ux-copy`,
> `engineering:documentation`.

## Por qué
Decisión U12: que el día de activar baste cargar la clave y **encender en Ajustes**, con **topes de gasto por campaña
y por mes configurables por un admin**, y que se vea cuánto se gastó. Cierra la pista de Apify.

## Qué hacer

### 1. Lo puro (`src/calculo/captura.js`, tests primero)
`estadoTexto(estado)` ("No configurada: falta la clave de Apify" / "Apagada" / "Encendida" / "Encendida, sin
presupuesto este mes"), `validarTopes(cambios)` (rangos de §8, con `leerNumero` de `ui/formato.js`),
`resumenGasto({gastado, tope})` ("US$12,40 de US$20 · 62 %"), `filaCorrida(c)` (tipo, motivo, campaña, estado, ítems,
costo, cuándo).

### 2. El Radar (solo B, solo admin)
- **Ajustes → Captura automática** (`src/vistas/captura-ajustes.js`, carga con Ajustes; `data-solo-admin`):
  - Estado, con **Probar conexión** (acción `probar`: "Conectado · plan Starter" o el motivo).
  - **Captura automática** (interruptor maestro) y uno por tipo: Historias (diario), Posts y videos (semanal y al
    cierre), Perfiles de campañas activas (semanal), Toda la base (cada 90 días). Cada uno dice su costo estimado del
    mes con los precios de §2 (texto "aprox.").
  - Topes: **del mes**, **por campaña** y **por corrida** (campos `data-num` tipo `monto`), "Días después del fin para
    la lectura de cierre", "Guardar la imagen de las historias" y "Días que se guardan" — en `captura_config`, con la
    versión leída (conflicto como `datos/config.js`).
  - Actor de historias: principal / respaldo.
  - **Gasto del mes:** barra con texto (no solo color) y, si el token deja, lo que dice Apify al lado.
  - **Últimas corridas** (20): tabla con tipo, motivo, campaña, estado, ítems, costo; "Sin presupuesto" en ámbar.
  - Sin token: solo el estado "No configurada" con el enlace a `docs/captura-automatica.md` §11 (o el capítulo del
    manual) y nada más (**la UI oculta lo automático**).
- **Vista de campaña** (admin): "Captura: US$1,20 de US$6 este mes" y "Tope propio para esta campaña" (guarda
  `campanas.extra.tope_captura_usd`; la función ya lo respeta si existe —si no, sumarlo en `topes.js` con su test—).
- Con "Exigir código" (S76) un admin sin `aal2` ve la sección en solo lectura, con el mensaje de siempre.

### 3. Docs
- `docs/captura-automatica.md` §11 al día con lo que quedó (nombres de botones reales) y **probado contra la UI**.
- Manual cap. 12 (Ajustes → Captura automática) y runbook: anexo "Activar la captura automática" (que remite a §11),
  "Qué rotar cuando alguien se va" (token de Apify y los dos secretos) y costos (§ costos del runbook con el
  presupuesto del PRD §9).

## Criterios de aceptación
- [ ] E2E `pruebas/s102-*.spec.mjs` con la función simulada: sin configurar (solo el estado), configurada (encender,
  cambiar topes, conflicto de versión, corrida sin presupuesto en la tabla), `equipo` no ve la sección.
- [ ] Unitarios en verde; a 390 px se usa.
- [ ] La evidencia de HECHO es `pruebas/s102-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)
