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
**2026-11-18 (agente, directo a `v5` con la CI en pausa).**

- **Registro único** `src/calculo/atajos.js` (35 tests): `ATAJOS` con `teclas` como pasos (`'Mod+K'`, `['G', 'D']`,
  `'Shift+clic'`), más `corto` (el nombre del tooltip) y `propio` (Deshacer y Esc tienen su oyente). `coincide` acepta
  Ctrl **o** ⌘ en cualquier sistema, como hacía el Radar (los E2E usan `Control+k` en Linux): `esMac` solo cambia cómo
  se lee (`textoAtajo`). `resolverTecla` es el criterio de todo el Radar y de una ficha; los de una lista los resuelve
  `teclaSeleccion` (`calculo/seleccion.js`), ahora con las teclas del registro y el interruptor.
- **Un solo keydown** (`ui/atajos.js`, solo en B). Salieron los de `diseno.js` (Ctrl/⌘ \\ y /: `montarBarraB` devuelve
  `alternar` y ya no recibe `irA`), `ui/ayuda.js` (?), `ui/paleta.js` (Ctrl/⌘ K, salvo dentro de su campo, que la
  cierra como antes) y `vistas/recordatorios.js` (H; `esTeclaRecordar` se fue con su test). Ctrl/⌘ Z sigue en
  `ui/avisos.js`.
- **N (nota nueva):** S86 no la tenía. Con una ficha abierta (la misma que usa H) lleva el foco a la nota del Historial
  (`enfocarNota`), abriendo la sección en la ficha del creador; el `preventDefault` evita que la N se escriba.
- **G luego H** gana sobre H: la G deja la secuencia esperando y la H se la lleva. "/" ahora cierra la ficha antes de
  ir a Creadores (antes quedaba encima).
- **Tooltips:** Buscar, Ocultar el menú, Home, Mi día, Campañas, Scouting, Atajos y ayuda, Recordarme, la nota del
  Historial y las casillas de elegir. Con el interruptor apagado, los de una tecla no se nombran ni van en
  `aria-keyshortcuts` (los botones fijos se ponen al día al tiro; las casillas y Recordarme, al repintarse).
- **La hoja de "?"** se arma al abrir desde `ATAJOS` (`hojaAtajos`), en tres grupos con una línea de dónde valen; con
  el interruptor apagado, esas filas dicen **Apagado**. El interruptor es un checkbox nativo con `role="switch"`.
  Además, "?" con el interruptor apagado no abre nada, pero el botón **?**, ⌘K → **Atajos de teclado** y el menú sí.
- **Verificado en local:** lint, typecheck, `vitest` (todo verde; cuatro tests de tiempo fallaron una vez con la
  máquina cargada por otros agentes y pasaron al repetirlos), los dos builds, `puente-libres`, `chequeo-datos`. En
  Chromium con una base de mentira (build de test + `vite preview` + `page.route`), a 1280 y 390 px: la hoja, el
  interruptor, ⌘K con los atajos, G luego D/C, "gd" en el buscador sin navegar, N y H con una propuesta abierta, sin
  errores en la consola. El E2E `pruebas/s90-atajos-a-la-vista.spec.mjs` corre en la CI.
