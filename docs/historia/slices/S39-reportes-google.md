# S39 — Reportes a Google Slides y Google Sheets

**Ola 2 · P2 · Rama:** `s39-reportes-google` · **Requiere:** S30

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S39`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-opcion-b.md` y `docs/historia/slices/S39-*.md`, y ejecuta el slice S39. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
Los reportes se entregan en Slides y Sheets.

## Qué hacer
1. Dos botones en cada reporte (B): **Google Slides** y **Google Sheets**.
2. **Primera entrega, sin configuración:** descargan un `.pptx` y un `.xlsx` con el reporte (Google los abre tal cual). `write-excel-file` ya está; para el `.pptx`, evaluar una librería liviana compatible con la CSP.
3. **Segunda entrega (requiere al usuario):** con un proyecto de Google Cloud y un cliente OAuth de la agencia, crear el archivo directo en Drive (APIs de Slides y Sheets, scope `drive.file`), con la CSP ampliada solo a los dominios de Google necesarios y su test. Hasta tener el cliente, el botón usa la descarga.

## Criterios de aceptación
- [x] Unit tests del armado de filas del `.xlsx` y de las láminas (`src/calculo/exportar-reporte.test.js`) y de los
      archivos de verdad armados en Node con las mismas librerías (`src/ui/exportar-google.test.js`).
- [x] E2E (B): los dos botones descargan archivos válidos con el nombre de la campaña
      (`pruebas/s39-reportes-google.spec.mjs`, que además los descarga bajo la CSP de producción).
- [x] En A nada cambia: los E2E existentes siguen en verde.

## Cómo quedó la primera entrega
- **Dónde:** los botones los pinta `docBtns()` de `src/vistas/reportes.js` con `esB()`; al cambiar A ↔ B,
  `irA('rep')` llama a `repintarReporte()`, que vuelve a pintar el último reporte generado con o sin ellos.
- **Qué se exporta:** el reporte ya pintado (`#repSalida .doc`) se lee como datos (`leerDoc`, en
  `src/ui/exportar-google.js`: título, bajada, cifras, y por sección la tabla y los párrafos; los logos de red se
  vuelven el nombre de la red). Vale para los tres reportes y para lo que se les agregue después, sin tocar la
  exportación. Lo puro está en `src/calculo/exportar-reporte.js`: `filasSheet` (las cifras y las celdas numéricas
  quedan como número con formato: `$#,##0`, `0%`…), `laminas` (portada, "En cifras", una lámina por sección; una
  tabla larga se parte de a 12 filas) y `nombreArchivo` (el título del reporte, sin caracteres inválidos).
- **Librerías:** `write-excel-file` 4.1.1 (`/browser`, ya estaba) y `pptxgenjs` 4.0.1 (nueva, versión fija).
  Se evaluó contra la CSP de S22: sin `eval`, sin recursos externos (su `new Function` e `importScripts` son
  ramas muertas de un polyfill de `setImmediate` de JSZip); la descarga es un `<a download>` a un `blob:` URL.
  Las dos se importan con `import()` al apretar el botón: `pptxgen.es-*.js` pesa ~537 KB sin minificar
  (~150 KB gzip) y `browser-*.js` (write-excel-file + fflate) ~142 KB; el bundle principal no cambia.
  `jszip` 3.10.2 (que `pptxgenjs` ya traía) queda como devDependency fija para abrir el `.pptx` en los tests.
- **El .pptx:** 16:9, tipografía Barlow Condensed en títulos y cifras y Archivo en el cuerpo (Google Slides las
  tiene; PowerPoint sin ellas sustituye), la paleta de B. Google Slides y Sheets los abren con Archivo → Abrir o
  arrastrándolos a Drive.

## Segunda entrega (pendiente, requiere al usuario)
Crear el archivo directo en el Drive de la agencia, sin descarga:
1. Un proyecto de Google Cloud de la agencia con las APIs de **Google Slides**, **Google Sheets** y **Google
   Drive** habilitadas, y un **cliente OAuth** (tipo "aplicación web") con `https://von-radar.vercel.app` y los
   previews como orígenes autorizados. Scope `https://www.googleapis.com/auth/drive.file` (solo los archivos que
   crea la app).
2. El `client_id` en `VITE_GOOGLE_CLIENT_ID` (Vercel y `.env`); sin él, los botones siguen descargando.
3. La CSP (`vercel.json` y `scripts/cabeceras-vercel.js` + test): `script-src` con `https://accounts.google.com/gsi/client`,
   `connect-src` con `https://www.googleapis.com` y `https://oauth2.googleapis.com`, `frame-src` con
   `https://accounts.google.com`. Es la única excepción prevista a "nada de scripts externos": la librería de
   identidad de Google no se distribuye por npm.
4. Subir el `.pptx` / `.xlsx` ya armados con la API de Drive (`files.create` multipart, `mimeType` de Slides /
   Sheets para que convierta) y abrir el `webViewLink`. Así se reusa todo lo de la primera entrega.
5. Un E2E que simule las respuestas de Google (`page.route`) y `pruebas/s22-csp.spec.mjs` con los dominios nuevos.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/historia/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s39-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Bajo.
