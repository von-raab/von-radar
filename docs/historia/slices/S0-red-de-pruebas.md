# S0 — Red de pruebas

**Ola 0 (corre solo, antes que todo) · P0 · Rama:** `s0-red-de-pruebas`

> **Prompt para Conductor:**
> Lee `CLAUDE.md` y `docs/historia/slices/S0-red-de-pruebas.md`, y ejecuta el slice S0 completo. No modifiques `index.html`.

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
3. **`pruebas/radar.mjs`**, con dos helpers:

   **`abrirRadar(page)`**:
   - antes de cargar la página, fija `localStorage.radar_intro_modo = 'nunca'` y limpia las demás claves
     `radar_*`, usando `page.addInitScript`;
   - **inyecta el acceso al IIFE** (ver más abajo) con `page.route` sobre la petición de la página;
   - abre `/`;
   - espera a que el Home esté pintado (elige un selector estable del Home y documéntalo);
   - junta en un arreglo los errores de consola (`console` de tipo error) y los `pageerror`, y los
     devuelve para que cada test pueda verificar que no hubo ninguno.

   **`enRadar(page, fn, ...args)`**: ejecuta `fn` **dentro** del IIFE y devuelve su resultado.
   Implementación de referencia (validada contra el `index.html` real con Playwright 1.64 y Chromium headless):
   ```js
   export const enRadar = (page, fn, ...args) =>
     page.evaluate(([src, a]) => window.__radar('(' + src + ')')(...a), [fn.toString(), args]);
   ```

   **Inyección del acceso al IIFE.** Todo el JS del Radar está dentro de `(() => { … })();`, así que
   `P`, `tramoDe`, etc. no son globales y `page.evaluate(() => P)` da `ReferenceError`. `index.html`
   **no se modifica**. En su lugar, solo durante los tests:
   - Intercepta la respuesta de `/` (o `/index.html`) con `page.route`, lee el HTML original y busca el
     cierre del IIFE principal: la **última** aparición de `\n})();` antes del `</script>` que sigue al
     `<script id="datos">`. Ojo: justo antes hay otro `})();` que cierra el arranque `async`; no es
     ese.
   - Inserta antes de ese cierre: `window.__radar = src => eval(src);`. Como el `eval` directo vive
     dentro del IIFE, ve todas sus variables.
   - Si no encuentra el patrón exactamente una vez, lanza un error explícito ("no encontré el cierre
     del IIFE del Radar") en lugar de seguir.
   - Entrega el HTML modificado con `route.fulfill`.
4. **`pruebas/humo.spec.mjs`** con estos tests:
   - El Radar carga, `await enRadar(page, () => D.personas.length)` es `6513` (personas crudas del
     JSON) y `P.length` es `6504` (después de que `fundirPersonas` junta las cuentas de una misma persona).
   - Se navega por cada una de las 8 vistas del menú sin errores de consola.
   - Las funciones internas que usarán los otros slices existen: con `enRadar`, `typeof tramoDe`,
     `logStats`, `manAPersona`, `aplicarEdit`, `erPercentil` y `fitER` dan `'function'`.
   - La inyección es solo de prueba: un `fetch` del `index.html` del disco no contiene `__radar`.
5. **`conductor.json`** en la raíz, con un `setup` que instale dependencias (`npm ci` o `npm install`)
   y un `run` que sirva la página (`python3 -m http.server ${CONDUCTOR_PORT:-8000}`). Antes de escribirlo,
   confirma el formato vigente en la documentación de Conductor.
6. **`.gitignore`** con `node_modules/`, `test-results/` y `playwright-report/`.
7. En `CLAUDE.md`, sección "Cómo probar", documenta el selector del Home y agrega un ejemplo
   completo de test nuevo con `abrirRadar` + `enRadar`.

## Criterios de aceptación

- [ ] `npm install && npm test` corre en verde desde un clon limpio.
- [ ] La prueba de humo falla si se introduce un error de JS a propósito. Verifícalo una vez a mano y no lo commitees.
- [ ] Si se cambia a propósito el cierre del IIFE en una copia, `abrirRadar` falla con el error explícito y no con un `ReferenceError` confuso.
- [ ] `index.html` no cambia (`git diff --stat` no lo muestra).
- [ ] Ningún test lee ni imprime datos de contacto (RUT, teléfono, dirección, email).

## Riesgo de conflicto

Ninguno: solo crea archivos nuevos.
