# S113 — El error a la vista, Recordarme con teclado y la carga que no se rinde

**Rama:** `s113-errores-a-la-vista` · **Base:** `v5` · **Requiere:** nada (la v5 completa) · **Tamaño:** M ·
**Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** en el worktree, desde `origin/v5`:
> ```bash
> git fetch origin && git merge-base --is-ancestor origin/v5 HEAD && echo "rama al día"
> git ls-tree -r --name-only origin/v5 docs/slices | grep -q '^docs/slices/S113-' && echo "doc en v5"
> git ls-tree -r --name-only origin/v5 pruebas | grep -q '^pruebas/s113-' && echo "YA HECHO"
> ```
> Si falta "rama al día" o "doc en v5", o sale "YA HECHO", detente y reporta.
> Lee `CLAUDE.md`, `docs/PRD-v5-2.md` (§2.4, §5.7 y §8), `docs/arquitectura/vivo-y-guardado.md`,
> `docs/arquitectura/datos-y-carga.md`, `docs/arquitectura/estilos-y-ui.md`,
> `docs/historia/slices/S106-red-pausa-y-deploys.md`, `docs/historia/slices/S107-teclado-y-contraste.md` y este
> archivo, y ejecuta el slice S113.
> Skills: `superpowers:test-driven-development`, `ux-heuristics`, `design:accessibility-review`, `design:ux-copy`.

## Por qué
La promesa de la v5 es que nada se pierde sin aviso, pero desde 1100 px el aviso "No se guardó · Reintentar" queda al
fondo de la barra lateral, fuera de la pantalla, y en el celular lo tapa la ficha abierta (UX-1): quien no lo ve cierra
la pestaña y pierde el cambio. "Recordarme" desde la ficha no se puede usar con teclado (UX-2). Y la carga se rinde a
los 15 s aunque los datos vengan llegando (CAR-4a): con mala señal, el Radar dice "no está respondiendo" con la carga
casi lista. Las tres dejan a alguien sin poder trabajar: van antes de la salida de la v5.

## Qué hacer

### UX-1, el error a la vista
- `src/ui/guardado.js` y el bloque `.hcta` (`src/estilos/radar.css` y `src/estilos/pantallas/base.css`): cuando un
  guardado falla, el aviso con **Reintentar** se muestra **también** en una franja fija arriba del contenido, visible
  a 1280×860, 1440×900 y en el celular con la ficha abierta. Sigue en la barra lateral como hoy. Se va al reintentar
  bien o al cerrarlo. `role="status"` / `role="alert"` como ya decidió S107 (P13): no lo cambies de rol.
- "Toca" → "Aprieta" en el texto de escritorio (en el celular, "Toca" está bien).
- Usa los tokens y el prefijo de `src/estilos/pantallas/` (`:root[data-diseno="b"]`), borde y contraste ≥ 3:1 / 4,5:1.

### UX-2, Recordarme con teclado
- `src/ui/capa.js` `tecla`: si hay un `dialog[open]`, no se queda con Tab ni con Enter (sale y deja que el diálogo los
  maneje).
- `#recDlg` (`src/vistas/recordatorios.js`): el contenido va dentro de un `<form method="dialog">` (o equivalente) para
  que Enter guarde; el foco entra al primer campo y vuelve a quien lo abrió al cerrar.

### CAR-4a, la carga no se rinde mientras avanza
- `src/datos/cargar.js` (`CARGA_TIMEOUT_MS`, `cargarFilas`): el tope pasa a **"15 s sin avanzar"**: se reinicia cada vez
  que termina un pedido de la carga (el `alProgreso` que ya existe). Sin tope total nuevo: cada pedido ya tiene el suyo
  de 20/60 s (S106, R10). El mensaje de error no cambia.

## Test primero
- E2E `pruebas/s113-errores-a-la-vista.spec.mjs` (evidencia de HECHO; lo corre la CI): con la red cortada para un
  guardado, a 1280×860, 1440×900 y 390×844 con la ficha abierta, "Reintentar" está dentro del viewport
  (`boundingBox`) y funciona; "Recordarme" desde la ficha se llena con Tab y se guarda con Enter, sin mouse.
- Vitest `src/datos/cargar.test.js` con reloj falso: una carga cuyos pedidos terminan cada 5 s durante 30 s no da
  error; una que no termina ninguno en 15 s, sí.
- Vitest de `ui/capa.js`: con un `dialog[open]`, `tecla` no se traga Tab ni Enter.

## Cómo verificar
- La lista de "Antes de empujar" de `CLAUDE.md`; `npx playwright test --list` sin errores.
- `npm run revision-visual -- origin/v5 --detalle --anchos 390,1280,1440`: lo único distinto tiene que ser la franja
  cuando hay un error (que en la base de mentira no aparece: si algo más cambia, explícalo). Sin desbordes a 390 px,
  claro y oscuro.

## Para orden-archivos
`src/ui/guardado.js`, `src/ui/capa.js` (cambió allá) y `src/vistas/recordatorios.js` están en el mismo lugar;
`src/datos/cargar.js` cambió por el typecheck. **El CSS de `.hcta`** allá vive en
`src/estilos/radar/base-home-y-barra.css` y `src/estilos/pantallas/base-*.css`, con tokens `--app-*` en vez de
`--b-*`; un archivo nuevo va en su lugar de `src/estilos/app.css`. S117 (UX-3) toca el mismo bloque después. Anota
aquí las reglas y funciones que cambiaste.

## Docs
`docs/arquitectura/vivo-y-guardado.md` (dónde se ve el error), `datos-y-carga.md` (el tope), `estilos-y-ui.md` y el
manual (el aviso de "No se guardó", si cambia lo que se ve).

## Criterios de aceptación
- [x] "No se guardó · Reintentar" se ve sin desplazarse a 1280×860, 1440×900 y en el celular con la ficha abierta.
- [x] "Recordarme" se usa entero con teclado.
- [x] La carga solo se rinde tras 15 s sin avanzar.
- [x] La evidencia de HECHO es `pruebas/s113-*.spec.mjs` en `origin/v5`.

## Notas de ejecución

**2026-12-01 (agente, rama `s113` desde `origin/v5`, empujado directo a `v5`).**

- **Paso 0:** "rama al día" y "doc en v5"; sin "YA HECHO". Un commit por hallazgo (CAR-4a, UX-2, UX-1) y uno de docs.
- **CAR-4a.** `cargarFilas` arma el reloj con `armar()` al empezar y de nuevo en `avisar` (el `alAvanzar` de cada página
  que llega, el mismo momento que `alProgreso`): `CARGA_TIMEOUT_MS` (15 s) es ahora "sin avanzar". Sin tope total
  (cada pedido trae sus 20 s, `TOPE_CORTO_MS`). El mensaje no cambia ("La base tardó más de 15 segundos…"); el manual
  explica que es sin recibir nada. Test primero con reloj falso (`vi.useFakeTimers` + la base de mentira de
  `cargar.test.js`, pedidos de 5–15 s cada uno): la carga que termina pedidos cada 5 s durante 30 s daba error a los
  15 s (falló antes) y ya no; la que no termina ninguno en 15 s se rinde; la que se queda quieta se rinde 15 s después
  del último pedido (a los 20 s, falló antes: se rendía a los 15).
- **UX-2.** La causa: con `#recDlg` (un `<dialog>` con `showModal`) sobre la ficha, `tecla` de `ui/capa.js` veía el foco
  fuera de la capa, lo daba por perdido y mandaba Tab al primer control de la ficha, `inert` detrás del diálogo: el
  foco no se movía. Ahora `tecla` sale de entrada si hay un `dialog[open]` (Escape, Tab y Enter son del diálogo).
  `#recDlg` ya era un `<form>` con `submit` (Enter en fecha u hora guarda), el foco entraba al primer campo y volvía a
  quien lo abrió: no se tocó. Enter en "¿Qué tienes que hacer?" sigue llevando a las opciones (S89: "no elige por
  ti"); Enter en una opción la guarda. Comprobado en Chromium contra la base de mentira: H, escribir, Tab (a "Esta
  tarde"), Tab ("Mañana"), Enter → `POST recordatorios`, el diálogo se cierra, la ficha sigue abierta y el foco vuelve
  a "Recordarme"; "Elegir fecha y hora" + Enter en la fecha también guarda; Escape cierra solo el diálogo.
- **UX-1.** `#guardadoFranja` (hijo del `body` justo después de `</header>`): `#guardadoFranjaTxt`, `#guardadoFranjaAcc`
  (`.guardado-acc .gfr-acc`, llama a `alClic`) y `#guardadoFranjaX` (solo con Reintentar). `ui/guardado.js`:
  `pintarFranja` la muestra con todo error que tenga botón (`boton` no vacío) y la oculta si no; `cerrarFranja` (la ✕)
  guarda `fallas().n` y la franja vuelve recién con una falla nueva; el error sigue en la barra y en `haySinGuardar()`.
  Si se oculta con el foco adentro, el foco pasa a `#guardado` (como el botón de la barra). No es un `role="status"`:
  el de la barra no cambia de rol (S107, P13) y dos lo dirían dos veces. `capa.js`: `#guardadoFranja` en `LIBRES`.
  CSS (`pantallas/base.css`, tokens y prefijo de B): desde 1100 px `sticky;top:0` en el flujo (empuja el contenido y
  `scroll-padding-top`); bajo 1100 px la barra de arriba ya es sticky con su franja, así que esta sale solo con una
  capa abierta, `fixed;top:0`. `z-index:71` (sobre la ficha, su fondo, `#cmpw` y el «?»), la ficha abierta baja a
  `top:var(--b-franja)` y `.nfow` suma ese alto a su `padding-top`. Colores de "No se guardó" o de "Sin conexión";
  texto ≥ 4,5:1 y borde ≥ 3:1 en claro, oscuro y oscuro del sistema (test). "Toca" → "Aprieta": `crearIndicador` recibe
  `verbo`; el de la página es "Toca" con `pointer:coarse`, si no "Aprieta".
- **Medido en Chromium** (build de test y la base de mentira, el favorito de la ficha con la red cortada): Reintentar
  de la franja dentro de la pantalla y apretable con la ficha abierta a 1280×860, 1440×900, 1024×768, 768×1024,
  390×844 y 320×640, claro y oscuro; la ✕ de la ficha queda abajo de la franja; reintentado, la franja se va y la
  estrella queda marcada; sin la ficha, a 1280 y 1440 la franja arriba del contenido y bajo 1100 px solo la de la
  barra. Antes, a 1280×860 el Reintentar de la barra estaba en y = 994. Con el dedo (390, `hasTouch`) dice "Toca" y
  los dos botones son de 44 px. Sin desbordes (el ancho de la página igual al de la pantalla en todos).
- **E2E** `pruebas/s113-errores-a-la-vista.spec.mjs`: 113.1 a 1280×860, 1440×900 y 390×844 (personas sintéticas 40–42,
  favoritos borrados antes y después) y 113.2 (persona 43, el recordatorio se borra). No corrieron (sin Docker ni CI);
  `npx playwright test --list` sin errores, y sus pasos, uno por uno, contra la base de mentira en Chromium (arriba).
  `guardados-que-no-se-pierden.spec.mjs` pasa a esperar "Aprieta Reintentar" (los E2E son de escritorio).
- **Revisión visual** (`PLAYWRIGHT_BROWSERS_PATH` a una carpeta temporal con enlaces al Chromium 1254 que ya estaba en
  el Mac, como S110: Playwright 1.64.1 pide el 1248 y no se instaló nada). `origin/v5 HEAD --detalle`: 80 pares, 76
  iguales. El barrido `--anchos 320,390,768,1024,1280,1440 --temas claro,oscuro`: 240 pares, 228 iguales. Los 12
  distintos son todos `guardado-error` (la única vista con un error a la vista): a 1280 y 1440 la franja nueva arriba
  del contenido (48 px: la página crece de 4766 a 4814 y todo baja 48 px, por eso ~1,3 M pixeles); a 320, 390, 768 y
  1024 solo "Toca" → "Aprieta" en la franja de la barra de arriba (la base de mentira no tiene la ficha abierta en esa
  captura, así que la franja nueva no sale bajo 1100 px). Ni desbordes ni montados, antes ni después; la consola, 12
  errores o avisos antes y 12 después (los mismos, de la base de mentira). Las capturas, miradas una por una.
- **Docs:** `vivo-y-guardado.md` (dónde se ve el error), `datos-y-carga.md` (el tope), `estilos-y-ui.md` (la franja y
  `capa.js`), el manual (el indicador de guardado, dos lugares, y "La base tardó más de 15 segundos") y la auditoría
  (UX-1, UX-2 y CAR-4a resueltos).
- **No confirmado:** los E2E en el Supabase de verdad; un lector de pantalla real. Con una capa abierta la barra queda
  `inert` y su `role="status"` tampoco se anuncia (ya pasaba antes de S113; la franja no es región viva para no
  duplicar): queda para S117 o una revisión de accesibilidad. Con `#propw` (la propuesta a pantalla completa, z 120)
  la franja queda debajo.

### Para orden-archivos

`src/ui/guardado.js`, `src/ui/capa.js` y `src/datos/cargar.js` están en el mismo lugar allá; `index.html` también.
- `src/datos/cargar.js`: en `cargarFilas`, `let reloj` + `armar()` (al empezar y en `avisar`); comentario de cabecera y
  JSDoc de `CARGA_TIMEOUT_MS` y de `timeoutMs`. Allá cambió por el typecheck: mover solo esas líneas.
- `src/ui/capa.js`: `LIBRES` suma `#guardadoFranja`; `tecla` empieza con
  `if (doc.querySelector('dialog[open]')) return;` (y el `if` de Escape queda solo con `e.defaultPrevented`);
  comentario de cabecera.
- `src/ui/guardado.js`: `comoReintentar`, `hacer(clic, verbo)` y `textoFalla(e, que, clic, verbo)` (antes
  `COMO_REINTENTAR`); `crearIndicador({pintar, verbo})`; nuevas `pintarBoton`, `pintarFranja`, `cerrarFranja`, `verbo`,
  `franjaCerradaEn` y `ultimo`; el `pintar` de la página llama a `pintarBoton` y `pintarFranja`; `montarGuardado`
  engancha `#guardadoFranjaAcc` y `#guardadoFranjaX`.
- `index.html`: el bloque `#guardadoFranja` después de `</header>`.
- **CSS:** las reglas nuevas están en `src/estilos/pantallas/base.css`, después de `.guardado-acc:hover`
  (`--b-franja`, `.guardado-franja` y su `[hidden]`, `::before`, `[data-estado="sin-conexion"]`, `.gfr-txt`, `.gfr-acc`,
  `.gfr-x`, el `:focus-visible`, `:has(#guardadoFranja:not([hidden])) .ficha` y `.nfow`, y los `@media` de 1100 px,
  699.98 px, `pointer:coarse` y `print`). Allá van con el resto del guardado en `src/estilos/pantallas/base-*.css`
  (junto a `.guardado-acc`), con `--app-*` en vez de `--b-*`; `src/estilos/guardado-franja.test.js` lee `base.css`:
  apuntarlo al archivo nuevo. S117 (UX-3) toca `.hcta` después: esta franja no está dentro de `.hcta`.
- Tests: `src/datos/cargar.test.js`, `src/ui/capa.test.js`, `src/ui/guardado.test.js` (los "Toca" pasan a "Aprieta"),
  `src/estilos/guardado-franja.test.js` (nuevo), `pruebas/s113-errores-a-la-vista.spec.mjs` (nuevo) y
  `pruebas/guardados-que-no-se-pierden.spec.mjs`.

**Cumplido en `orden-archivos`** (merge de `v5`, 2026-12-01): las reglas de la franja en
`src/estilos/pantallas/base-tokens-y-barra.css`, después de `.guardado-acc:hover` (el mismo lugar del orden de carga
que tenían en `base.css`), con `--app-franja`, `--app-neg-bg`… en vez de `--b-*`; `guardado-franja.test.js` lee ese
archivo. En `src/datos/cargar.js`, `reloj` lleva su tipo (`ReturnType<typeof setTimeout> | undefined`) para el
typecheck. `capa.js`, `guardado.js` e `index.html` entraron en su misma ruta.
