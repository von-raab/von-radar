# S93 — Tablero de la campaña (kanban)

**Rama:** `s93-tablero` · **Base:** `v5` · **Requiere:** S91 (fin de "primero"; usa S84 y S87) · **Tamaño:** M ·
**Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S93`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S38 campaña, "No aceptó" y "Quitar"), `docs/PRD-v5-trabajo-diario.md`, `docs/slices/S84-lote-en-la-campana.md`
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
(Las escribe quien ejecuta el slice.)
