# S46 — Cargar el código por vista

**Rama:** `s46-cargar-por-vista` · **Requiere:** S40 S41 S42 S43 S44 S45 S47 S48

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S46`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-1-opcion-b.md` y este archivo, y ejecuta el slice S46. Todo lo visible va solo en la versión B.

## Qué hacer
Lo que describe `docs/historia/PRD-v2-1-opcion-b.md`, Fila 9.

## Criterios de aceptación
- [ ] Lo descrito funciona en B a 1440 px (y no se rompe a 390); A no cambia.
- [ ] Tests unitarios de la lógica pura y E2E del flujo (o, en los workflows, una corrida manual con `workflow_dispatch`).
- [ ] La evidencia de HECHO es `pruebas/s46-*.spec.mjs` en `main`.
- [ ] Sin datos personales en tests, logs, artefactos sin cifrar ni commits. CI en verde.

## Notas de ejecución

**Línea base (antes, `npx vite build`, análisis por `//#region` de `dist/assets`):** `index-*.js` 809,8 KB (179,7 KB gzip:
supabase-js, el login y la carga) y `main-*.js` 1.338,9 KB (758,0 KB gzip). De `main`, `ui/kal.js` (las poses en
base64) eran 764 KB y casi no se comprimen; después `vistas/campanas.js` 44, `mas.js` 39, `estadistica.js` 38,
`creadores.js` 38, `kalai.js` 30, `alta-editor.js` 26, `scouting.js` 23, `ficha.js` 22, `home.js` 21, `audiencia.js` 19,
`reportes.js` 13, `eficiencia.js` 12, `graficos.js` 9 y `exportar-google.js` 8 KB. pptxgenjs (537 KB) y
write-excel-file (142 KB) ya iban aparte.

**Qué se hizo:** Kal.AI (con las poses; la carita del botón quedó en `ui/kal-cara.js`, 16 KB), Estadística (+ `graficos.js`),
Audiencia, Reportes (+ `exportar-google.js`), Más (Ajustes, Despacho, Auditoría) y Eficiencia van cada una en su archivo
y se piden con `import()` la primera vez (`vistas/perezosas.js`, `cargadores.js`). Estadística, Audiencia y Más se
precargan con `requestIdleCallback` después de pintar el Home; Kal.AI y Reportes, solo al abrirlas. Para cortar las
dependencias desde lo que carga al entrar: `vistas/formulas.js` (las fórmulas, que usa Crear campaña), `ui/descargar.js`
(Exportar a Excel de Creadores), el "?" del Home y el botón de Kal.AI en `main.js`. En el build de test todo sigue en
`main` (`cargadores-test.js` por alias) y se monta al arrancar: el puente ve los mismos nombres y los `$1` del bundle
de test son idénticos a los de antes. `codeSplitting.groups` (solo producción) saca a pptxgenjs y a los ayudantes de
Vite a sus archivos: sin eso, `main` importaba el archivo de pptxgenjs (540 KB) solo por el ayudante de `import()`.

**Quedaron en `main`** el duelo, la vista de campaña y Scouting: el Home y Creadores usan su estado al entrar (el chip
⇄ de cada carta y `CMP`, "Tus campañas" y las alertas abren la campaña con `abrirSiTieneVista`, la última propuesta del
Home, la paleta y los cambios en vivo leen `scPropuestas`/`campanaVista`). Separarlos es partir estado y pintura, por
~50 KB (≈13 KB gzip): no vale el riesgo en este slice.

| JS (producción) | Antes | Después |
|---|---|---|
| Hasta ver el Home (`index` + lo que pide `main`) | 2.148,6 KB · 937,7 KB gzip | 1.231,4 KB · 322,0 KB gzip (−43 % · −66 %) |
| Lo del Radar después del login (`main` + sus archivos) | 1.338,9 KB · 758,0 KB gzip | 421,3 KB · 142,0 KB gzip (−69 % · −81 %) |
| Kal.AI (al abrirlo) | en `main` | 777,7 KB · 575,0 KB gzip |
| Reportes / Estadística / Más / Audiencia / Eficiencia | en `main` | 26,2 / 48,4 / 38,0 / 19,2 / 20,5 KB |

**Tiempo hasta el Home** (Playwright contra `vite preview` del build de producción y el Supabase real, usuario de
prueba, toda escritura cortada en el navegador; 3–4 corridas): sin limitar la red no hay diferencia medible (1,8–3,9 s en
los dos: manda la carga de Supabase). Con red "Slow 4G" (1,6 Mbps, 150 ms) y CPU 4×: del clic en Entrar al Home,
9,0–9,9 s → 5,5–6,9 s; desde que se pide `main` hasta el Home pintado, 4,3–4,5 s → 1,2–1,4 s.

E2E: `pruebas/s46-cargar-por-vista.spec.mjs`, contra `dist/` como la CSP (en A y en B: al entrar no se piden `kalai` ni
`reportes` ni `pptxgen`; al abrirlas se piden una vez y funcionan; el "?" del Home, Estadística y Audiencia aunque su
código llegue después). Unitario: `src/vistas/perezosas.test.js`.
