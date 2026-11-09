# S60 — B por defecto y selector fuera de la vista

**Rama:** `s60-b-por-defecto` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S60`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v4-entrega.md` y este archivo, y ejecuta el slice S60.

## Qué hacer
Decisión P1 del PRD. Hoy `disenoGuardado()` (`src/diseno.js`) devuelve `'a'` salvo que alguien haya elegido B: una
persona nueva ve el Radar viejo sin campañas, publicaciones, Clientes, listas, formularios, reporte final ni Usuarios
(U1). El selector "A | B" (`.abtest` en `index.html`, `#abMenu`) lo ven todos con el rótulo "prueba A/B" (U2).

1. **B por defecto:** `disenoGuardado()` devuelve `'b'` salvo que `localStorage.radar_diseno === 'a'`. Sin nada
   guardado, abre B.
2. **El selector sale de la barra y del menú Más.** Queda una sola opción, solo para admin, en Ajustes (B): "Diseño
   clásico (la versión anterior)" con un interruptor, que llama a `aplicarDiseno` y guarda como hoy. En A, para volver,
   el mismo interruptor sigue visible (si no, nadie puede regresar). Quita el `aria-label` "prueba A/B" y el tooltip
   "el rediseño en prueba"; `ubicarSelectorDiseno` deja de hacer falta o queda inerte.
3. **Los E2E existentes siguen corriendo en A:** en `abrirRadar` (`pruebas/radar.mjs`), si el test no fijó
   `radar_diseno`, fíjalo en `'a'` (igual que hace con `radar_intro_modo`). Los tests de B siguen poniendo `'b'`.
4. Un E2E nuevo abre el Radar **sin** `radar_diseno` por la vía de `ponerSesion` + `page.goto` (no `abrirRadar`) y
   comprueba `document.documentElement.dataset.diseno === 'b'`; otro comprueba que `equipo` no ve el interruptor y
   `admin` sí, y que al pasar a A y recargar sigue en A.
5. U21 queda cubierto por abrir B; no toques el CSS de A.
6. `pruebas/diseno-ab.spec.mjs` y `pruebas/s30-cimientos-v2.spec.mjs` se adaptan al interruptor nuevo.

## Criterios de aceptación
- [ ] Una visita nueva abre B; con `radar_diseno = 'a'` abre A. A no cambia de aspecto ni de comportamiento.
- [ ] El selector no está en la barra ni en Más; el interruptor está solo en Ajustes y solo para admin.
- [ ] Todos los E2E que corren en A siguen en verde sin tocarlos (salvo los dos del selector).
- [ ] La evidencia de HECHO es `pruebas/s60-*.spec.mjs` en `main`. CI en verde. `CLAUDE.md` actualizado (sección de
  la prueba A/B: "B es la versión por defecto desde S60").
