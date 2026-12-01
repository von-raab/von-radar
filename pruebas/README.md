# `pruebas/`

Los E2E de Playwright: abren el build de test contra un Supabase local y recorren el Radar como una persona.

## Qué hay aquí

- **Los specs** (`*.spec.mjs`): los de un slice llevan su número (`s84-…`); los demás, el tema que recorren.
- **Los helpers:** `radar.mjs` (`abrirRadar`, `enRadar`…), `sesiones.mjs` (una sesión por rol), `codigo.mjs` (el
  2FA), `correo.mjs`, `captura-falsa.mjs` y `grafo-build.mjs` (qué baja cada página del build).
- **La configuración:** `global-setup.mjs` (entra una vez por rol) y `proyectos-e2e.mjs` (workers y el proyecto
  `tiempos`, el de los umbrales).
- `vigia/`: la vigía, que recorre producción cada día con su propio config. No corre con `npm test`.

## Qué NO va aquí

- Un test que no abre el navegador: va con Vitest al lado de su módulo o en
  [`src/revisiones/`](../src/revisiones/README.md).
- Datos reales, trazas, capturas o videos: los fixtures son sintéticos y las capturas pueden mostrar datos personales.
- Un nombre fijo para lo que se crea: la base es compartida entre workers; usa un nombre único por corrida.
- Relajar un umbral de tiempo: nunca.
- `window.algo` para leer el estado: se lee por el puente (`enRadar`), importado en `main.js` con su mismo nombre.

## Más

- [pruebas.md](../docs/arquitectura/pruebas.md): los helpers, las sesiones, la base compartida y el puente.
- Corren con `npm test` (necesita Docker y `npx supabase start`) o en la CI. Sin Docker:
  `npx playwright test --list` y `node scripts/puente-libres.mjs`, que revisa los nombres del puente.
