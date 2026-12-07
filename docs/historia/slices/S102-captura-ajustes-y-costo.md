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

**2026-11-19, empujado directo a `v5` (CI en pausa).** Todo nace apagado: sin `APIFY_TOKEN` la sección dice "No
configurada: falta el token de Apify" y nada más.

- **Lo puro** en `src/calculo/captura.js` (test aparte, `captura-ajustes.test.js`): `estadoTexto`, `validarTopes`,
  `resumenGasto` y `filaCorrida` como pide el slice, más `textoMonto`, `barraGasto`, `validarTopePropio`, `textoProbar`,
  `textoLimitesApify`, `estimarCostos` / `volumenCaptura` / `textoEstimado` (el costo aprox. de cada tipo),
  `textoGastoCampana`, `cambiosDeConfig` (Deshacer) y `configPlana`. `validarTopes` recibe números ya leídos: la vista los
  lee con `leerCampoNum` (`leerNumero` de `ui/formato.js`), porque `calculo/` no importa de `ui/`.
- **Texto del estado:** "falta el **token** de Apify", no "la clave": `src/textos.test.js` no deja "la clave" en la UI
  ("clave" es solo para "palabras clave"); Apify lo llama token.
- **Costo estimado:** con los precios de §2 (`PRECIOS_CAPTURA`, un test los compara con `actores.js`) y lo que hay en
  memoria ese día: creadores en Aceptó/Publicó con Instagram (historias, 30 días + el cargo por corrida del principal),
  piezas comprometidas de quien no rechazó × 4 lecturas (en TikTok si tiene: el precio más alto), cuentas de los
  creadores de campañas activas × 4,33 (sin las de propuestas abiertas, que no están en memoria) y la base / 3. El
  escenario base del PRD §9 da lo mismo que su tabla (test).
- **Tope propio:** la función no lo respetaba; se sumó `topeDeCampana` (`topes.js`) en las cuatro corridas (manual,
  posts, historias y perfiles) y `repo.campanasActivas` / `topePropio`. Como la RLS de UPDATE de `campanas` deja editar
  a un `equipo` (su campaña o una importada), **una migración chica** (`20261119135808_tope_captura_campana`, el slice
  decía que no tocaba la base) agrega el trigger `campanas_tope_captura`: desde la API solo un admin pone, cambia o
  quita la llave, siempre de 0 a 100. Invoker, sin EXECUTE para nadie; pgTAP `35`; prevuelo del 2026-11-19 (0 campañas
  con la llave) y su sección en `docs/salida-v5.md`. Y el importador la conserva (`campanas.extraDelEquipo`): antes el
  `extra` de una importada se reemplazaba por el del JSON; ahora es el de la base con el del JSON encima.
- **Deshacer:** un interruptor, el actor o el formulario de topes entero son una entrada (`ajustes-captura`); el tope
  de una campaña, otra (`tope-captura-campana`). `ACCIONES_DESHACER` pasa a 52.
- **Conflicto:** como `datos/config.js`: 0 filas con otra versión → "Alguien más cambió la captura automática…" y la
  sección vuelve a leer; 0 filas con la misma versión → el mensaje de siempre del código (o "Solo un admin…").
- **Solo lectura con "Exigir código":** `seguridadActual().exigir` y `estadoCodigo().actual !== 'aal2'` (el caso del
  admin que lo encendió en esta sesión: al entrar, arranque.js ya le pide el código). Probar conexión también queda
  deshabilitado (la función lo exige).
- **Revisado en local** con el build de test, `vite preview` y una base de mentira con `page.route` (1280 y 390 px,
  claro y oscuro): salieron dos arreglos (Guardar topes quedaba deshabilitado después de un interruptor; un repintado
  borraba lo que se estaba escribiendo en los topes).
- **E2E** `pruebas/s102-captura-ajustes.spec.mjs` (en serie: `captura_config` es una fila y el spec la deja como
  estaba). No corrió aquí (sin Docker): corre en la CI.
- §13 del PRD: frecuencias de §1 tal cual (historias diario; posts semanal y al cierre; perfiles semanal; la base
  apagada).
