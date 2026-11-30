# S12 — Vite, ESLint, Vitest y CI (sin dividir el código todavía)

**Ola B · P0 · Rama:** `s12-vite-ci` · **Requiere:** S9, S10 y S11 mergeados · **Paralelo con:** nada

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S12`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§4 y §7) y `docs/historia/slices/S12-vite-lint-ci.md`, y ejecuta el slice S12. **Cero cambios de comportamiento**: los E2E existentes deben pasar contra el build. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Qué hacer
1. **Vite** con versiones fijadas y lockfile.
   - `index.html` queda solo con el esqueleto HTML.
   - El CSS pasa a `src/estilos/radar.css`.
   - El JS pasa a `src/main.js` como módulo ES. Se quita el envoltorio IIFE, porque el módulo ya aísla.
   - Los datos pasan a `src/datos/datos.json`, importados.
   - Las poses de Kal.AI pasan a `src/ui/kal.js`.
   - La línea 1, el esqueleto del artifact, no es código del Radar: no se migra.
2. **Build de un solo archivo** con `vite-plugin-singlefile`. `npm run build` → `dist/index.html`, publicable en el
   artifact mientras no exista hosting con login.
3. **Puente de pruebas sin inyección.**
   - Hoy `abrirRadar` inyecta `window.__radar = src => eval(src)` con `page.route`.
   - Reemplázalo por un puente que exista **solo en el build de pruebas** (`vite build --mode test`): al final de
     `main.js`, `if (import.meta.env.MODE === 'test') window.__radar = src => eval(src);`.
   - Con `minify: false` en modo test, el bundler no renombra las variables de un ámbito con eval directo.
   - **Verifica** que `enRadar` siga viendo `P`, `tramoDe`, etc. Si no las ve, elige otra técnica y documéntala.
   - El build de producción **no** debe contener `__radar` ni `eval`: agrega un test que lo compruebe.
4. **Playwright** apunta a `vite preview` del build de test. Conserva el puerto `CONDUCTOR_PORT+1` y el fallback a un
   puerto libre.
5. **ESLint** (flat config): reglas recomendadas + `no-undef` (error) + `no-unused-vars` (warn).
   - `npm run lint` sin errores.
   - Reporta en el PR cuántos warnings quedan; los atacan S13–S15.
6. **Vitest** configurado, con un test de humo (por ejemplo `tramoDe` importado de `main.js` si se puede, o un helper
   trivial).
7. **CI** en `.github/workflows/ci.yml`, en cada PR y en `main`:
   - Node fijado (`.nvmrc`), `npm ci`, `lint`, `vitest run`, `playwright install --with-deps chromium`, build de test
     y E2E.
   - **Sin subir trazas, capturas ni reportes de Playwright como artifacts**: pueden contener datos personales.
     Configura `trace: 'off'` y `screenshot: 'off'` en CI.
8. **Vercel:** el proyecto ya despliega desde `main`.
   - Actualiza `vercel.json` (creado en S22a) con `buildCommand: "npm run build"` y `outputDirectory: "dist"`,
     conservando las cabeceras.
   - Verifica en el preview del PR que la app carga igual que antes. Si el preview no compila, el PR no se mergea.
9. **Tests sin internet:** hoy la página carga Google Fonts desde la red, y un corte (`ERR_NETWORK_CHANGED`) hizo
   fallar un E2E que exige 0 errores de consola.
   - En `abrirRadar`, bloquea con `page.route` toda petición fuera de `localhost` y devuelve una respuesta vacía para
     las fuentes, para que no cuente como error.
   - Agrega un test que falle si la página intenta otro dominio externo no previsto.
10. **Actualiza `CLAUDE.md`:** estructura, comandos (`dev`, `build`, `test`, `lint`), puente de pruebas y cómo publicar
   el artifact desde `dist/index.html`.

## Criterios de aceptación
- [ ] `npm run build` → `dist/index.html` de un solo archivo. Abierto, se ve y funciona igual que el `index.html` de `main`.
- [ ] Los 110+ E2E pasan contra el build de test, sin cambiar ninguna aserción.
- [ ] El build de producción no contiene `__radar` ni `eval(`, y hay un test que lo comprueba.
- [ ] `npm run lint` y `npx vitest run` en verde. La CI corre en el PR y queda en verde.
- [ ] `CLAUDE.md` refleja la nueva estructura.

## Riesgo de conflicto
Alto con cualquier rama abierta que toque `index.html`. Se lanza solo, con la ola A mergeada.

## Notas de ejecución
- **Versiones:** Vite 8.3.1 (Rolldown), vite-plugin-singlefile 2.3.3, ESLint 10.11.0, Vitest 5.0.2; Node 24 en `.nvmrc`.
- **Puente de pruebas:** se usó la técnica del doc (eval directo al final de `main.js`, solo con `--mode test`) y
  `enRadar` ve `P`, `tramoDe`, `D`, `M`, etc. Hicieron falta tres ajustes: `minify: false`; `topLevelVar: false`,
  porque Vite 8 convierte por defecto los `const`/`let` de primer nivel en `var` y eso cambiaba la semántica (TDZ);
  y `const D = datos`, porque el bundler reescribe el nombre de los imports.
- **Producción sin minificar:** los E2E corren contra el build de test, así que el de producción no pasa por un
  minificador que ellos no ven. Lo único que cambia entre los dos es el puente, más el código muerto que el
  bundler quita en producción (variables y funciones sin usar: las mismas que marca `no-unused-vars`).
- **Línea 1:** el esqueleto del artifact no se migró como tal, pero sus reglas base (`img{max-width:100%}`,
  márgenes de safe-area, `[hidden]`) están arriba de `radar.css` y el `viewport` en `index.html`: fuera del
  artifact (Vercel, tests) nadie las agrega. El script inline queda al final del `<body>`, como antes.
- **Verificación:** capturas de las 8 vistas a 1280 y 390 px, `index.html` de `main` contra `dist/index.html`:
  idénticas píxel a píxel.
- **Tests existentes tocados (sin cambiar aserciones):** `radar.mjs` (puente y red), `humo` (los dos tests de la
  inyección pasan a mirar el build), `s9` (abre sin inyección), `s22a` (sirve `dist/`), `seguridad-enlaces` 8.1
  (busca en `src/`) y `s3` 3.4 (el original sale de `src/datos/datos.json`, comparado por huella SHA-256).
- **Lint:** 0 errores con `no-empty` permitiendo catch vacío (el patrón de `localStorage`) y tres arreglos sin
  efecto (`[,k]`, `let ver = ''`, `\-` en una clase). Quedan 68 avisos de `no-unused-vars`: 53 son el parámetro
  de un catch vacío, 14 variables o funciones sin usar en `main.js` y 1 en `pruebas/`.
- **Vitest:** `tramoDe` no se puede importar sin arrancar el Radar entero; el test de humo usa `datos.json` y `kal.js`.
