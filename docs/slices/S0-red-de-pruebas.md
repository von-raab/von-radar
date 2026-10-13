# S0 — Red de pruebas

**Ola 0 (corre solo, antes que todo) · P0 · Rama:** `s0-red-de-pruebas`

> **Prompt para Conductor:**
> Lee `CLAUDE.md` y `docs/slices/S0-red-de-pruebas.md`, y ejecuta el slice S0 completo. No modifiques `index.html`.

## Objetivo

Que exista `npm test` para que los slices S1–S8 escriban sus tests contra el Radar real. Hoy no hay
ninguna prueba.

## Qué construir

1. **`package.json`** con `"type": "module"`, el script `"test": "playwright test"` y `@playwright/test`
   como devDependency. En esta máquina ya hay Chromium de Playwright en caché
   (`~/Library/Caches/ms-playwright/chromium-1234`). Usa una versión de `@playwright/test` compatible
   con ese navegador o deja documentado `npx playwright install chromium`.
2. **`playwright.config.mjs`:**
   - Solo Chromium headless y `testDir: 'pruebas'`.
   - Un `webServer` que sirva la raíz con `python3 -m http.server` en un puerto libre.
   - `baseURL` apuntando a ese servidor.
3. **`pruebas/radar.mjs`**, con un helper `abrirRadar(page)` que:
   - antes de cargar la página fije `localStorage.radar_intro_modo = 'nunca'` y limpie las demás claves
     `radar_*`, usando `page.addInitScript`;
   - abra `/`;
   - espere a que el Home esté pintado (elige un selector estable del Home y documéntalo);
   - junte en un arreglo los errores de consola (`console` de tipo error) y los `pageerror`, y los
     devuelva para que cada test pueda verificar que no hubo ninguno.
4. **`pruebas/humo.spec.mjs`** con estos tests:
   - El Radar carga y `P.length === 6513` (con `page.evaluate(() => P.length)`).
   - Se navega por cada una de las 8 vistas del menú sin errores de consola.
   - Las funciones globales que usarán los otros slices existen: `typeof tramoDe`, `logStats`,
     `manAPersona`, `aplicarEdit`, `erPercentil` y `fitER` dan `'function'`.
5. **`conductor.json`** en la raíz, con un `setup` que instale dependencias (`npm ci` o `npm install`)
   y un `run` que sirva la página (`python3 -m http.server ${CONDUCTOR_PORT:-8000}`). Antes de escribirlo,
   confirma el formato vigente en la documentación de Conductor.
6. **`.gitignore`** con `node_modules/`, `test-results/` y `playwright-report/`.
7. En `CLAUDE.md`, sección "Cómo probar", documenta el selector del Home y cómo escribir un test nuevo
   con `abrirRadar`.

## Criterios de aceptación

- [ ] `npm install && npm test` corre en verde desde un clon limpio.
- [ ] La prueba de humo falla si se introduce un error de JS a propósito. Verifícalo una vez a mano y no lo commitees.
- [ ] `index.html` no cambia (`git diff --stat` no lo muestra).
- [ ] Ningún test lee ni imprime datos de contacto (RUT, teléfono, dirección, email).

## Riesgo de conflicto

Ninguno: solo crea archivos nuevos.
