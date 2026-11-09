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

## Notas de ejecución

- **Solo CSS de B**: un bloque nuevo al final de `src/estilos/b/base.css` y la regla de las barras de lote de
  `src/estilos/b/creadores.css` (decía "sobre el selector A | B", que S60 sacó; ahora sube sobre la barra del celular).
  No hizo falta tocar `index.html` ni el JS: "Más" ya tenía `aria-expanded`, y con `:has` el CSS muestra la fila de
  Clientes, Audiencia, Estadística y Reportes mientras el menú está abierto. Elegir una sección cierra el menú (el
  clic fuera de `#menuMas` ya lo hacía) y la barra vuelve a sus 5 botones.
- **La barra** (bajo 700 px): grilla de 20 columnas, los 5 botones de abajo ocupan 4 cada uno y los 4 que despliega
  "Más", 5 cada uno; ícono sobre la etiqueta, 52 px de alto. Si la vista abierta es una de las que guarda "Más",
  "Más" se marca con el tinte de la sección activa. El menú Más sube desde la barra abierta, a lo ancho, y si no cabe
  se desliza por dentro.
- **Tablet** (700–1100 px): la fila de siempre con `scroll-snap-type: x proximity` y un degradado de 48 px en el
  borde derecho (`mask-image`, marcado `taste-skill-ignore`: el slice lo pide). El relleno derecho de la fila es más
  ancho que el degradado, así que al llegar al final "Más" queda entero; sin JS no se sabe si se deslizó, por eso no
  hay degradado a la izquierda.
- **44 px táctiles**: `@media (pointer: coarse)` sube a 44 px los botones de la barra, los atajos de la barra lateral,
  los ítems del menú Más y la lupa, a cualquier ancho. Sobre 1100 px con ratón nada cambia; en una pantalla táctil
  ancha (un iPad apaisado) la barra lateral también sube a 44 px, que es lo que pide el punto 2.
- **`pruebas/diseno-ab.spec.mjs`**: a 390 px Audiencia, Estadística y Reportes ya no se ven sin abrir "Más"; el test
  aprieta `#navMas` antes cuando el botón no se ve. Sigue revisando que ninguna vista desborde.
- Sin Docker los E2E corren en la CI. Antes de pushear, las medidas (barra fija al pie, 44 px, menú sobre la barra, A
  idéntica antes y después, 1440 px igual) se revisaron con un HTML de prueba no versionado que carga el CSS real.
