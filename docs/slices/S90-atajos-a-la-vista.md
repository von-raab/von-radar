# S90 — Atajos a la vista y hoja de atajos

**Rama:** `s90-atajos` · **Base:** `v5` · **Requiere:** S89 · **Tamaño:** S · **Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S90`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S41 ⌘K, S66 "?", "Deshacer siempre a la vista"), `docs/PRD-v5-trabajo-diario.md` y este archivo, y
> ejecuta el slice S90. Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `ux-heuristics`, `design:ux-copy`, `design:accessibility-review`.

## Por qué
Decisión U6 (parte 1). Mostrarle el atajo a la persona en el momento en que hace la acción duplica con creces su uso
(Grossman et al., CHI 2007). NN/g: atajos solo para lo frecuente, a la vista en el tooltip y en ⌘K, `?` con la hoja,
sin secuestrar los atajos nativos dentro de un campo de texto. Hoy los atajos están repartidos (`diseno.js`,
`ui/ayuda.js`, `ui/deshacer.js`, S83, S86, S89) y la tabla del "?" está escrita a mano en `index.html`.

## Qué hacer

### 1. Un registro único (`src/calculo/atajos.js`, tests primero)
- `ATAJOS`: `[{id, teclas, texto, ambito: 'global' | 'lista' | 'ficha', unaTecla: boolean}]`. Los que hay hoy:
  Ctrl/⌘ K (buscar), `/` (buscador de Creadores), Ctrl/⌘ \ (menú), Ctrl/⌘ Z (deshacer), `?` (atajos), Esc (cerrar).
  Los de la v5: **X** (elegir), **Shift + clic** (rango), **Ctrl/⌘ A** (todo lo filtrado), **Esc** (quitar selección)
  en listas (S83); **N** (nota nueva, S86) y **H** (recordarme, S89) en una ficha; **G luego D** Mi día, **G luego H**
  Home, **G luego C** Campañas, **G luego S** Scouting (secuencias de 1,5 s, como Linear).
- `coincide(evento, atajo, {esMac})`, `textoAtajo(atajo, esMac)` ("⌘ K" / "Ctrl K"), `secuencia()` (estado de
  "G luego…"), `escribiendo(destino)` (el criterio único: `input`, `textarea`, `select`, `[contenteditable]`). Test: sin
  ids ni teclas repetidas en el mismo ámbito; ningún atajo de una tecla dentro de un campo; nada sobre Ctrl/⌘ S, P, R,
  W, T, L, N del navegador.

### 2. El Radar (solo B)
- `src/ui/atajos.js`: `montarAtajos(acciones)` (un solo `keydown` para todo; los módulos registran su acción por `id`)
  y `conAtajo(boton, id)` (pone `title` = "Buscar (⌘ K)" y `aria-keyshortcuts`). Los atajos sueltos de `diseno.js`,
  `ayuda.js`, S83, S86 y S89 pasan a este registro (el de deshacer de `ui/deshacer.js` sigue igual, solo se registra
  su texto).
- **Tooltips:** todo botón con atajo lo muestra (buscar, menú, deshacer, Recordarme, nota, elegir…).
- **⌘K:** cada comando muestra su atajo a la derecha (`<kbd>`), y entra el comando **"Atajos de teclado"**.
- **La hoja de `?`** (`ui/ayuda.js`) se arma desde `ATAJOS`, agrupada por "En todo el Radar", "En una lista", "En una
  ficha"; la tabla fija de `index.html` sale.
- **WCAG 2.1.4 (atajos de una tecla):** en la hoja, el interruptor **"Atajos de una sola tecla"** (encendido por
  defecto; preferencia del aparato con `store`): apagado, X, N, H, G… y `/` no hacen nada; Ctrl/⌘ y Esc siguen.
- Manual cap. 3: la tabla de atajos al día y el interruptor.

## Criterios de aceptación
- [ ] `?` abre la hoja con todos los atajos del registro; el tooltip de "Buscar…" dice el atajo según el sistema.
- [ ] "G luego D" abre Mi día; escribir "gd" en un campo no navega.
- [ ] Con "Atajos de una sola tecla" apagado, X no elige y `?` igual abre la hoja desde el menú.
- [ ] Unitarios en verde; E2E `pruebas/s90-*.spec.mjs` escrito (y los de S41, S66 y Deshacer siguen pasando).
- [ ] La evidencia de HECHO es `pruebas/s90-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)
