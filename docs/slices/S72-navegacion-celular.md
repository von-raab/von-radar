# S72 — Navegación en celular

**Rama:** `s72-navegacion-celular` · **Requiere:** S60

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S72`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v4-entrega.md` y este archivo, y ejecuta S72. Solo CSS de B (`src/estilos/b/`) y, si hace
> falta, HTML con `hidden` en A. Skills `design-taste-frontend` (`lint.mjs --app`), `ios-hig-design` (tamaños táctiles).

## Qué hacer (U15, Medio)
En B bajo 1100 px (`src/estilos/b/base.css`, la barra de navegación): es una fila con scroll horizontal y barra oculta,
"Reportes", "Clientes" y "Más" quedan fuera sin ninguna pista; los botones miden 34 px (mínimo táctil 44).

1. Una barra inferior fija en celular (< 700 px) con 4 secciones (Home, Creadores, Campañas, Scouting) y "Más" que
   despliega el resto (Clientes, Reportes, Estadística, Audiencia, Ajustes…). Entre 700 y 1100 px, la fila de hoy pero
   con un degradado en el borde que indica que sigue, y `scroll-snap`.
2. `min-height: 44px` y área táctil de 44 en todo botón de navegación en pantallas táctiles (`@media (pointer: coarse)`).
3. El contenido no queda tapado por la barra inferior (padding al final de `main`); los `<dialog>` y `#avisos` siguen
   visibles por encima.
4. Nada cambia en A ni sobre 1100 px.

## Criterios de aceptación
- [ ] E2E a 390 px en B: las 8 vistas se alcanzan en 2 toques como máximo; ningún botón de navegación mide menos de 44 px;
  `pruebas/diseno-ab.spec.mjs` (sin desbordes) en verde. A 1440 px nada cambia (captura comparativa no versionada).
- [ ] La evidencia de HECHO es `pruebas/s72-*.spec.mjs` en `main`. CI en verde. `CLAUDE.md` al día.
