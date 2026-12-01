# `src/calculo/`

La lógica pura del Radar: cuentas, reglas y textos que se prueban sin navegador ni base.

## Qué hay aquí

- Un módulo por tema (personas y ER, campañas, piezas, proyección, fórmulas, permisos, avisos, Deshacer…), cada
  uno con su test al lado y cada función pública con su tipo JSDoc.
- Lo que necesita (personas, `CFG`, fórmulas, la hora) lo recibe por parámetro: no lee globales.
- `jsconfig.json`: el typecheck de esta carpeta, sin los tipos del DOM.
- Lo que también cuenta una Edge Function vive en `supabase/functions/_compartido/` y aquí se reexporta.
- **Las fechas de Chile, solo en `fechas.js`** (`hoyChile`, `diaDeChile`, `sumarDias`, `partesChile`,
  `instanteChile`): nadie más suma días ni pregunta por `America/Santiago`
  (`src/revisiones/una-sola-hora-de-chile.test.js`).
- Un módulo nuevo se suma al "Mapa de `src/calculo/`" (en "Más").

## Qué NO va aquí

- Nada que toque el DOM, el navegador (`window`, `localStorage`) o la red: el DOM va en [`ui/`](../ui/README.md) o
  [`vistas/`](../vistas/README.md); pedir a la base, en [`datos/`](../datos/README.md).
- Nada que importe de `ui/`, `vistas/`, `datos/` ni `main.js`: las otras capas importan de aquí, no al revés.
- Lo que lee la pantalla: se queda en su vista; aquí va la parte que se puede probar sola.

## Más

- La regla y su porqué: [reglas-del-codigo.md](../../docs/arquitectura/reglas-del-codigo.md), "`src/calculo/` es
  lógica pura". El mapa por tema: [capas-y-arranque.md](../../docs/arquitectura/capas-y-arranque.md), "Mapa de
  `src/calculo/`".
- La vigilan ESLint (`no-restricted-imports` y `no-restricted-globals` en `src/calculo/**`, `eslint.config.js`) y
  `npm run typecheck`.
