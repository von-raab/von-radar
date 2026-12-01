# `src/estilos/`

El CSS de la app y de las páginas sin sesión, y las fuentes propias.

## Qué hay aquí

- **La entrada de la app:** `app.css`, la lista de hojas en el orden en que se pisan. `index.html` carga solo esa y
  `fuentes.css`.
- **La base:** `radar/`, lo que viene del Radar de antes, sin prefijo.
- **Por pantalla:** `pantallas/`, bajo `:root[data-diseno="b"]` (el prefijo se queda: le gana a la base) y con los
  tokens `--app-*`.
- **Las otras entradas:** `publico*.css`, `formulario-publico.css`, `crear-clave.css`, `manual.css`, y el reporte
  final: `reporte-final.css` (compartido con la página pública) y `pantallas/reporte-final-radar.css` (carga aparte).
- **Las fuentes:** `fuentes.css` y `fuentes/` (servidas desde el propio dominio, por la CSP).
- **Los tests de estilos** y su apoyo (`hojas.js`, `contraste-css.js`): contraste, tokens, desbordes en el celular.

## Qué NO va aquí

- Un `<style>` o un `style="…"` en una vista para algo que se queda: va a su hoja de `pantallas/`.
- Una hoja nueva fuera de la lista de `app.css`: va en su lugar de esa lista. Moverla cambia qué gana.
- Fuentes o CSS de otro dominio: la CSP de producción lo prohíbe.

## Más

- [estilos-y-ui.md](../../docs/arquitectura/estilos-y-ui.md), "CSS" y "Las fuentes".
- Un cambio de CSS se mira con `npm run revision-visual` ([pruebas.md](../../docs/arquitectura/pruebas.md),
  "Revisión visual"): 0 pares distintos si no debería verse.
