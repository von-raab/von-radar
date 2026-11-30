# S93 — Tablero de la campaña (kanban)

**Rama:** `s93-tablero` · **Base:** `v5` · **Requiere:** S91 (fin de "primero"; usa S84 y S87) · **Tamaño:** M ·
**Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S93`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S38 campaña, "No aceptó" y "Quitar"), `docs/PRD-v5-trabajo-diario.md`, `docs/historia/slices/S84-lote-en-la-campana.md`
> y este archivo, y ejecuta el slice S93. Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `design-taste-frontend`, `ux-heuristics`, `design:ux-copy`,
> `microinteractions`, `design:accessibility-review`.

## Por qué
Decisión U8: ver la campaña como columnas **Invitado / Aceptó / Publicó / No aceptó** (`rechazo`, de la v4), arrastrar
y mover en lote; la tarjeta con **tarifa, fecha y responsable** (Heepsy). Las columnas son los estados que ya existen
(`ESTADOS` de `calculo/seguimiento.js`); editarlas queda para después.

## Qué hacer

### 1. Lo puro (`src/calculo/tablero.js`, tests primero)
- `columnasTablero(creadores, {plan, hoy})` → 4 columnas con su número y sus tarjetas `{pid, usuario, red, tarifa,
  canje, proximaFecha, vencida, responsable, formulario}`: **tarifa** = `contacto.tarifa` (o "Canje" con
  `extra.canje`), **fecha** = la próxima pieza comprometida pendiente (S87; "Vencida" si pasó) o la de la última
  publicada, **responsable** = el de S84.
- `destinoPorTecla(columna, tecla)` (← → entre columnas) y `textoMovido(n, estado)`.

### 2. El Radar (solo B), `src/vistas/tablero.js` + `src/estilos/b/tablero.css`
- En la vista de campaña, el selector **Tabla | Tablero** (`role="radiogroup"`; se recuerda por aparato con `store`).
- **Arrastrar y soltar** con eventos de puntero (sirve con mouse y con el dedo); la tarjeta se levanta y la columna de
  destino se marca. Al soltar: `guardarEstadoCreador` (o `guardar_estado_creadores` de S84 si son varias), aviso con
  **Deshacer**.
- **Con el teclado** (obligatorio, no es un extra): las tarjetas se recorren con flechas dentro de la columna (roving
  `tabindex`); **Espacio** levanta, ← → cambia de columna, **Espacio**/**Enter** suelta, **Esc** cancela; un
  `aria-live` dice "Moviste a @ana a Aceptó". Cada tarjeta tiene además el botón **"Mover a…"** (menú), que es la vía
  en el celular.
- **En lote:** la selección de S83/S84 (X, Shift, Ctrl/⌘ A) funciona en las tarjetas y la barra trae **Mover a…** y
  **Asignar a…**.
- Las reglas son las del selector de estado de hoy (lo que deja el selector, deja el tablero); "No aceptó" en gris
  como en la tabla. Las campañas importadas también (como hoy en la tabla).
- A 390 px: las columnas se recorren de lado con `scroll-snap` y el título de cada una queda fijo.
- Manual cap. 8.

## Criterios de aceptación
- [ ] Arrastrar una tarjeta de Invitado a Aceptó (mouse y puntero táctil simulado) y deshacer.
- [ ] Solo con teclado: mover una tarjeta dos columnas y soltar; el lector de pantalla oye el resultado.
- [ ] Elegir 4 tarjetas y "Mover a… No aceptó": salen de Invitados y comprometidas (cifras de la v4).
- [ ] Unitarios en verde; E2E `pruebas/s93-*.spec.mjs` escrito.
- [ ] La evidencia de HECHO es `pruebas/s93-*.spec.mjs` en `origin/v5`.

## Notas de ejecución

**2026-11-19 · hecho en `v5` (sin migración).**

- **Lo puro** (`calculo/tablero.js`, tests primero): `columnasTablero`, `idsPorColumna`, `destinoPorTecla`, `textoMovido`
  y, para el lector de pantalla, `textoLevantada` / `textoSobre` / `textoCancelado`, más `modoCampana`. La tarjeta suma a
  lo pedido `fechaTipo` (`'proxima'` | `'publicada'`) para decir "Próxima", "Vencida" o "Publicó". **Tarifa:** la de
  `contacto.tarifa` (en B la carga ya la trae); sin ella y con `extra.canje`, la tarjeta dice "Canje" (sin monto: el
  monto del canje es la tarifa de cuando se invitó); sin nada, "Sin tarifa". **Fecha:** la primera pieza comprometida
  pendiente con fecha (de cualquiera de los ids de una fundida); sin pendientes, la última publicada del plan o, sin
  plan, la última pieza de esa campaña en `top_posts`.
- **Decisión de texto:** las frases van con «» como el resto del lote ("Moviste a @ana a «Aceptó»"); el slice lo
  escribía sin comillas.
- **El guardado** es el de la tabla: una tarjeta, `estadoConAviso` → `ponerEstado` de `campana.js` (al tiro en
  memoria, `guardarEstadoCreador`, vuelve atrás si la base no acepta; con el tablero a la vista, `poner` repinta las
  columnas, también al deshacer). El aviso dice `textoMovido` y Deshacer queda como "estado de @ana a Aceptó" (la misma
  entrada `estado-creador`). Varias: si se arrastra una tarjeta elegida junto con otras, se mueven todas las elegidas
  con `moverLote` (lo que antes era `rechazoConAviso`, generalizado) → `guardar_estado_creadores`, una entrada de
  Deshacer. "Mover a…" de cada tarjeta mueve solo esa tarjeta (la barra es la vía del lote). Las reglas son las del
  selector: cualquier estado a cualquier otro, también en las campañas importadas.
- **Teclado:** el `keydown` del tablero va en captura sobre `#cvCuerpo` para ganarle a la selección (Esc con una
  levantada la cancela; sin levantada, Esc quita la selección como siempre). Roving tabindex por columna: la tarjeta con
  foco y sus controles (casilla, "Mover a…") entran con Tab; ← → sin levantar saltan a la columna de al lado con
  tarjetas, a la misma altura; Enter abre la ficha. Las teclas del tablero no van a `ATAJOS` (S90): son las de un
  control (como las flechas de un combobox), no atajos. `#tbVivo` (`aria-live="assertive"`) dice levantar, cada
  columna y cancelar; el resultado lo dice el aviso (la caja es `role="status"`).
- **Arrastrar:** eventos de puntero sin librería. Con el mouse, desde cualquier parte de la tarjeta (no desde sus
  botones ni la casilla); con el dedo, solo desde el asa ⠿ (`touch-action:none`), para que el resto de la tarjeta siga
  desplazando la pantalla. Un clon fijo sigue al puntero y la columna bajo él se marca (`elementFromPoint`); cerca del
  borde, las columnas se desplazan solas. El clic que sigue a soltar se traga. Mientras se repintan las columnas, el
  `focusout` de la tarjeta vieja no cancela nada (`PINTANDO`): sin eso, ← → con una levantada la soltaba.
- **"Mover a…"** se abre dentro de la tarjeta (no flotando): cada columna tiene su propio desplazamiento y un menú
  absoluto quedaba cortado.
- **A 390 px:** las columnas van de lado con `scroll-snap` (84 % del ancho) y cada una se desplaza por dentro
  (`max-height: 70dvh`) con su cabecera `sticky`: así "el título queda fijo" mientras bajas por sus tarjetas.
- **Revisado en local** con el build de test, `vite preview` y una base de mentira (`page.route`): arrastre con mouse
  y con puntero táctil sintético, Deshacer, teclado (levantar, dos columnas, soltar, Esc), "Mover a…", lote por la
  barra y arrastrando elegidas, Tabla | Tablero recordado tras recargar; capturas a 1280 y 390 px en claro y oscuro,
  sin errores de consola (salvo el WebSocket de Realtime, que la base de mentira no tiene). Los E2E
  (`pruebas/s93-tablero-de-la-campana.spec.mjs`) quedan escritos para la CI.
