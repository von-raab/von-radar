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
- [ ] "No se guardó · Reintentar" se ve sin desplazarse a 1280×860, 1440×900 y en el celular con la ficha abierta.
- [ ] "Recordarme" se usa entero con teclado.
- [ ] La carga solo se rinde tras 15 s sin avanzar.
- [ ] La evidencia de HECHO es `pruebas/s113-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
