# Radar Von-Raab

Plataforma interna de Von Raab para buscar creadores (influencers), compararlos, armar campañas y
propuestas de scouting, y leer estadística de rendimiento. La usa solo el equipo interno.

- Publicado como artifact: https://claude.ai/artifact/NG6iAnCoWBfz1AeBpbzgzN
- Repo: github.com/von-raab/von-radar — **PRIVADO. Debe seguir privado** (ver "Datos personales").

## Estructura

Desde S12 el Radar se arma con **Vite**. Desde S13 el núcleo vive en módulos: la lógica pura en `src/calculo/` y los
helpers compartidos en `src/ui/`. Las vistas siguen en `main.js` hasta S14–S15:

| Archivo | Qué es |
|---|---|
| `index.html` | Solo el esqueleto: `<head>` (fuentes de Google y `src/estilos/radar.css`) y el HTML de las vistas: home, creadores, scouting, campañas, audiencia, estadística, reportes, más |
| `src/main.js` | Las vistas y el arranque (~5.200 líneas) como **un módulo ES**: ~25 secciones separadas por comentarios `/* ===== NOMBRE ===== */`. Importa de `calculo/` y `ui/` |
| `src/calculo/` | **Lógica pura**, sin DOM, sin red y sin globales: lo que necesita (personas, `CFG`, fórmulas) lo recibe por parámetro. `personas.js` (`fundirPersonas`, `normU0`, `tramoDe`, `TRAMO_ORDEN`, `TRAMO_LBL`, `TIER`, `EDADES`), `engagement.js` (`erOkDe`, `erDesdePct`, `percentilEmp`, `erBin`, `ER_BINS`), `estadistica.js` (`logStats`, `mediana`, `erf`, `Phi`, `ajusteLineal`, `fitER`), `scouting.js` (`seleccionar`, `costoDe`, `SC_TOPE`, `SC_TOPE_CANJE`), `proyeccion.js` (`proyectar`, `alcanceEsperado`, `segFactor`), `formulas.js` (`FORMULAS`, `evaluar`) y `rut.js` (`rutValido`). Con tipos JSDoc y `checkJs` (`jsconfig.json`) |
| `src/ui/` | Helpers compartidos: `formato.js` (`esc`, `urlSegura`, `sinAc`, `nf`, `kf`, `pf`, `p0`, `clp`, `clpk`), `fechas.js` (`hoyISO`, `diaMas`, `isoMas`), `store.js` (`store`: todo `localStorage`), `copiar.js` (`copiarBtn`), `modal.js` (`cabeceraModal`) y `kal.js` |
| `src/estilos/radar.css` | El CSS: tokens en `:root`, tema oscuro con `@media` + `[data-theme="dark"]`. Arriba, la base que antes ponía el esqueleto del artifact |
| `src/datos/datos.json` | **Una sola línea de ~3 MB**: `{meta, personas[6513]}`. `main.js` lo importa como `D`; al cargar, `fundirPersonas` junta las cuentas de una misma persona y `P` queda con 6.504 |
| `src/ui/kal.js` | `KAL`: las 15 poses de Kal.AI en base64 (~870 KB), una por línea |
| `src/**/*.test.js` | Tests unitarios de Vitest, al lado de cada módulo, más `src/humo.test.js` |
| `public/robots.txt` | `Disallow: /`; Vite lo copia a `dist/` |
| `vite.config.js` | Build de un solo archivo (`vite-plugin-singlefile`), sin minificar, con los `const` de primer nivel intactos (`topLevelVar: false`) y el script al final del `<body>`; config de Vitest |
| `eslint.config.js` | Recomendadas + `no-undef` (error) + `no-unused-vars` (aviso). En `src/calculo/`, `no-restricted-imports` (nada de `ui/`, `vistas/`, `datos/` ni `main.js`) y `no-restricted-globals` (`document`, `window`, `localStorage`…) |
| `pruebas/` | E2E de Playwright (`radar.mjs` tiene los helpers). `formulas-viejo.mjs` es el evaluador de fórmulas de antes de S13, solo como referencia para `src/calculo/formulas.test.js` |
| `dist/`, `dist-test/` | Salida de `npm run build` y `npm run build:test`. **No se versionan** |

Los números de línea se mueven con cada cambio. **Ubica el código por nombre de función o por el
comentario de sección**, nunca solo por número de línea.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo de Vite, en http://localhost:5173 (en Conductor, el run script lo levanta en `$CONDUCTOR_PORT`) |
| `npm run build` | `dist/index.html`: un solo archivo, lo que se publica (Vercel y el artifact) |
| `npm run build:test` | `dist-test/index.html`: igual, con el puente de pruebas |
| `npm test` | Arma los dos builds y corre los E2E de Playwright contra el de test |
| `npm run lint` | ESLint. Tiene que quedar en 0 errores; los avisos los atacan S13–S15 |
| `npx vitest run` | Tests unitarios (`src/**/*.test.js`: `calculo/`, `ui/` y el de humo). También `npm run test:unit` |

## Reglas para trabajar el código

- **Nunca leas con Read `src/datos/datos.json`, `src/ui/kal.js`, `dist/index.html` ni `dist-test/index.html`**: traen
  la línea del JSON de datos o las líneas base64 y rompen el contexto. Para leer código usa `Read` con
  `offset/limit` o `grep -n` + `sed -n 'A,Bp'`. Para inspeccionar datos usa Python sobre `src/datos/datos.json`.
- **No modifiques los datos** salvo que el slice lo pida explícitamente.
- Mantén el estilo existente: JS vanilla, funciones flecha `const x = () => …`, estado en variables del módulo,
  HTML armado con template strings. Comentarios y textos de la UI **en español**, en el mismo tono
  conversacional que ya tienen.
- Usa los helpers que ya existen antes de crear otros: `$` (getElementById), `esc` (escapar HTML),
  `urlSegura` (todo `href` armado con datos va como `esc(urlSegura(link))`: solo deja pasar http,
  https y mailto), `nf` / `kf` / `pf` / `clp` (formato número / miles / % / pesos), `sinAc` (quitar
  acentos), `hoyISO` (fecha local), `sfx` (sonido), `tramoDe`, `TIER`, `TRAMO_LBL`, `recalcER`,
  `copiarBtn` (botones de "Copiar") y `cabeceraModal` (la cabecera `.nfotop` con su ✕).
- Todo acceso a `localStorage` pasa por `store` (`src/ui/store.js`): `store.get(clave, porDefecto)` y
  `store.set(clave, valor)` guardan JSON; `store.getTexto` y `store.setTexto`, el texto tal cual. Ya traen el
  `try/catch` (puede fallar en modo privado, con los datos del sitio bloqueados o con la cuota llena).
- `src/calculo/` es lógica pura: no importa de `ui/`, `vistas/`, `datos/` ni `main.js`, no toca el DOM ni el
  navegador y recibe por parámetro lo que necesite (por ejemplo `erOkDe(p, CFG)`). ESLint lo revisa. Cada
  función pública lleva su tipo JSDoc y su test en el `.test.js` de al lado. `checkJs` lo usa el editor; para
  revisarlo a mano: `npx -p typescript tsc -p src/calculo/jsconfig.json`.
- Lo que los E2E usan por `enRadar` y vive en `calculo/` o `ui/` se importa en `main.js` **con su mismo nombre**
  (sin `as`): ver "Puente de pruebas". Cuando `main.js` necesita otra versión con el mismo nombre (por ejemplo
  `fitER()` con caché o `proyectar()` que lee la pantalla), la de `calculo/` se importa con `as` y la de
  `main.js` conserva el nombre.
- Variables clave (de primer nivel en `src/main.js`, **no** son globales de `window`): `D` (JSON crudo), `M = D.meta`,
  `B = M.bench`, `P` (personas ya fusionadas), `CFG` (configuración editable), `USO` (contadores de
  uso), `F` (filtros de búsqueda).
- No exportes variables a `window` para facilitar los tests: los tests tienen su propio acceso (ver "Cómo probar").

## Datos personales

`personas[].contacto` y `meta.despachos` traen RUT, teléfono, dirección y email reales. Por eso:

- No copies esos valores a commits, PRs, issues, logs, tests ni mensajes. En los tests usa conteos o
  ids, no datos de contacto.
- No cambies la visibilidad del repo.
- Sacar estos datos del repo es un trabajo aparte (pendiente: "opción B").

## Importador (S17)

`importador/` carga los datos a Supabase (pasos para el usuario en `docs/supabase.md`, "Cargar los datos"). Corre en la
máquina de quien lo usa, con la clave secreta del `.env`: nunca en el navegador y nunca en un PR.

| Comando | Qué hace |
|---|---|
| `npm run importar -- --dry-run` | Cuenta qué crearía, actualizaría y dejaría igual por tabla. No escribe nada |
| `npm run importar` | Carga `src/datos/datos.json` (o el archivo de `IMPORTADOR_ARCHIVO`) y verifica la base contra el JSON |
| `node importador/prueba-ci.mjs …` | Solo para el job `importador` de `.github/workflows/supabase.yml`, contra el Supabase local |

- Reutiliza `fundirPersonas` y `normU0` de `src/calculo/personas.js`: no dupliques esa lógica. Es idempotente y no toca
  lo que crea el equipo (ver el mapeo y las claves naturales en `docs/supabase.md`).
- Lo único que imprime son **conteos**. No agregues logs con filas. Sus tests y la CI usan el fixture sintético
  (`importador/fixtures/sintetico.js`), con la misma forma que el JSON real.
- La CI nunca carga datos reales: si la variable `CI` está puesta, el importador solo acepta el fixture sintético y solo
  contra el Supabase local.

## Cómo probar

- Abrir localmente: `npm run dev`. Para mirar el build tal como se publica: `npm run build && npm run preview`.
- Para saltarte la intro de ~5 s: en la consola del navegador, `localStorage.setItem('radar_intro_modo','nunca')`.
- Tests automáticos: `npm test`, con Playwright sobre Chromium headless. Primero arma `dist/` y `dist-test/`;
  después Playwright levanta `vite preview --mode test` (que sirve `dist-test/`) en `$CONDUCTOR_PORT+1`, o en un
  puerto libre fuera de Conductor. `testDir` es `pruebas/` y los helpers compartidos viven en `pruebas/radar.mjs`.
  Si `dist-test/` falta o es más viejo que `src/` o `index.html`, Playwright se niega a correr: usa `npm test`.
- Sin trazas, capturas ni videos (`trace`, `screenshot` y `video` en `'off'`): pueden mostrar datos personales.
- **Selector de "Home pintado":** `#hKpis .hk` — son las tarjetas de KPI que `pintarHome()` llena en
  `$('hKpis').innerHTML`. `abrirRadar(page)` espera ese selector antes de devolver el control, así que
  cualquier test que empiece con `await abrirRadar(page)` ya tiene el Home cargado y pintado.
- **Puente de pruebas:** `P`, `tramoDe`, etc. son variables del módulo `main.js` y no se ven desde
  `page.evaluate`. La última línea de `main.js` es
  `if (import.meta.env.MODE === 'test') window.__radar = src => eval(src);`. Solo existe en el build de
  test (`vite build --mode test`): en producción la condición es falsa al armar y la línea desaparece, y un
  test revisa que `dist/index.html` no traiga `__radar` ni `eval(`. Como es un eval directo dentro del mismo
  módulo, ve todas sus variables. Para que lleguen con su nombre el build no minifica, y como el bundler
  reescribe los nombres de los imports, `main.js` copia el JSON a su propia `const D`.
- **Las funciones de `calculo/` y `ui/` también se ven** (`tramoDe`, `mediana`, `logStats`, `esc`, `hoyISO`…):
  el bundler junta todos los módulos en uno y deja cada función con el nombre con que se declaró. Si un nombre
  choca, Rolldown conserva el de `main.js` (el módulo con el eval) y renombra el del otro módulo (`fitER$1`). Por
  eso un import con `as` no llega al puente con el nombre nuevo: el eval solo ve el nombre original.
- En los tests usa siempre el helper `enRadar(page, fn, ...args)`: serializa `fn` y la ejecuta dentro
  del módulo del Radar. Por ejemplo, `await enRadar(page, () => P.length)` o
  `await enRadar(page, (v) => erPercentil(v), 0.05)`. `fn` no puede usar variables del test por
  cierre: pásalas como `args`, que deben ser serializables a JSON.
- Si la página no trae el puente (por ejemplo, el build de producción), `abrirRadar` falla con un error
  explícito. Nunca debe fallar en silencio.
- **Tests sin internet:** `abrirRadar` corta con `page.route` toda petición fuera de `localhost`/`127.0.0.1`.
  Las fuentes de Google se responden vacías (la página usa las de respaldo); cualquier otro dominio externo se
  bloquea y se anota en los errores que devuelve, así que el test que exige `errores == []` falla.
- Los datos crudos ya no están en un `<script id="datos">` de la página: el objeto `D` es el mismo que el código
  modifica. Si un test necesita el valor original, léelo de `src/datos/datos.json` desde Node y compáralo
  adentro de la página sin sacarlo (ver la huella SHA-256 del test 3.4 en `s3-alta-y-editor.spec.mjs`).
- **`abrirRadar` no borra `localStorage`:** cada test arranca con un contexto nuevo, así que ya está
  vacío, y lo que el test guarde sobrevive a `page.reload()` (lo necesitan los tests de alta manual y
  de configuración). Lo único que fija es `radar_intro_modo = 'nunca'`, y solo si el test no le dio
  otro valor antes.
- **Ejemplo de test nuevo**, combinando `abrirRadar` y `enRadar` (así escriben sus tests S1–S12):

  ```js
  import { test, expect } from '@playwright/test';
  import { abrirRadar, enRadar } from './radar.mjs';

  test('tramoDe clasifica por seguidores', async ({ page }) => {
    const errores = await abrirRadar(page);
    const tramo = await enRadar(page, (seg) => tramoDe(seg), 50000);
    expect(tramo).toBe('Micro');
    expect(errores).toEqual([]);
  });
  ```

## Flujo de trabajo

- **Antes de lanzar o empezar un slice:** `bash scripts/prerrequisitos.sh` muestra qué slices están HECHOS, LISTOS o
  BLOQUEADOS, siempre contra `origin/main`. Con un slice, por ejemplo `bash scripts/prerrequisitos.sh S12`, es el
  **paso 0 obligatorio** de cada agente. Si no dice `LISTO`, el agente se detiene y lo reporta: no implementa, no
  inventa la base de otro slice y no crea docs.
- Cada workspace de Conductor se crea desde `origin/main` actualizado, un slice por workspace. Los docs deben estar
  en `main` **antes** de lanzar el slice.
- Ningún slice crea ni edita el PRD ni docs de otros slices. Solo puede agregar "Notas de ejecución" al final de su
  propio doc.
- Una rama y un PR por slice (`docs/slices/`). Nada directo a `main`, salvo los docs del plan.
- Commits de un solo propósito: un arreglo de bug no se mezcla con reordenar código.
- Por cada bug: primero un test que falle mostrando el bug, después el arreglo, y el test pasa.
- Antes de abrir el PR: `npm test`, `npm run lint` y `npx vitest run` en verde, y la consola del navegador sin
  errores al recorrer las 8 vistas. La CI (`.github/workflows/ci.yml`) corre lo mismo en cada PR y en `main`, y
  tiene que quedar en verde para mergear.
- **Plan vigente:** `docs/PRD-fase2-solido-seguro-supabase.md`, con los slices S9–S23. La fase 1
  (`docs/PRD-correccion-bugs.md`, S0–S8) está cerrada.
- Desde S12 la estructura cambia (Vite, `src/`). Cada slice de la ola B actualiza este archivo.
- Los commits van como `von-raab <digital@vonraab.com>`, que es la configuración global de git.
- Los fixtures de tests son **sintéticos**: nunca copies datos reales a `pruebas/`, `supabase/seed.sql` ni al importador.

## Publicar

El repo es la fuente. Hay dos destinos:

- **Vercel** despliega solo desde `main` (y un preview por PR): corre `npm run build` y sirve `dist/`
  (`buildCommand` y `outputDirectory` en `vercel.json`). Un commit que solo toca `docs/` o `*.md` no despliega.
- **El artifact**, lo que ve el equipo: después de mergear a `main`, `npm run build` y se publica
  **`dist/index.html`** (no el `index.html` de la raíz, que es solo el esqueleto) en la misma URL del artifact,
  desde Claude Code, con la herramienta Artifact y esa URL. El servicio de artifacts le agrega su propio
  esqueleto; las reglas base de ese esqueleto ya vienen en `radar.css`, así que se ve igual en los dos lados.
  Quien publica revisa antes que la versión del artifact no tenga cambios que falten en el repo.
