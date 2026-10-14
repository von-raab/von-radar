# Radar Von-Raab

Plataforma interna de Von Raab para buscar creadores (influencers), compararlos, armar campañas y
propuestas de scouting, y leer estadística de rendimiento. La usa solo el equipo interno.

- Publicado como artifact: https://claude.ai/artifact/NG6iAnCoWBfz1AeBpbzgzN
- Repo: github.com/von-raab/von-radar — **PRIVADO. Debe seguir privado** (ver "Datos personales").

## Estructura

Todo vive en un solo archivo: `index.html` (~4,3 MB, ~6.900 líneas). No hay build, framework ni backend.

| Bloque | Dónde | Qué es |
|---|---|---|
| Esqueleto del artifact | línea 1 | Lo agrega el servicio de artifacts al publicar. No es código del Radar: no editarlo. |
| CSS | `<style>` ~8–1354 | Tokens en `:root`, tema oscuro con `@media` + `[data-theme="dark"]` |
| HTML | ~1355–1889 | Las vistas: home, creadores, scouting, campañas, audiencia, estadística, reportes, más |
| **Datos** | `<script id="datos" type="application/json">`, **una sola línea de ~3 MB** | `{meta, personas[6513]}`. Al cargar, `fundirPersonas` junta las cuentas de una misma persona y `P` queda con 6.504 |
| JS | `<script>` ~1891–6922 | ~25 módulos separados por comentarios `/* ===== NOMBRE ===== */`, **todo dentro de un IIFE** `(() => { … })();` |
| Poses de Kal.AI | `const KAL = {…}` ~5958–5974 | 15 imágenes en base64 (~870 KB), una por línea |

Los números de línea se mueven con cada cambio. **Ubica el código por nombre de función o por el
comentario de sección**, nunca solo por número de línea.

## Reglas para trabajar el archivo

- **Nunca leas la línea del JSON de datos ni las líneas base64 de `KAL`** con Read: rompen el contexto.
  Para leer código usa `Read` con `offset/limit` o `grep -n` + `sed -n 'A,Bp'`. Para inspeccionar datos usa
  Python sobre el contenido del `<script id="datos">`.
- **No modifiques los datos embebidos** salvo que el slice lo pida explícitamente.
- Mantén el estilo existente: JS vanilla, funciones flecha `const x = () => …`, estado en variables del IIFE,
  HTML armado con template strings. Comentarios y textos de la UI **en español**, en el mismo tono
  conversacional que ya tienen.
- Usa los helpers que ya existen antes de crear otros: `$` (getElementById), `esc` (escapar HTML),
  `urlSegura` (todo `href` armado con datos va como `esc(urlSegura(link))`: solo deja pasar http,
  https y mailto), `nf` / `kf` / `pf` / `clp` (formato número / miles / % / pesos), `sinAc` (quitar
  acentos), `hoyISO` (fecha local), `sfx` (sonido), `tramoDe`, `TIER`, `TRAMO_LBL`, `recalcER`.
- Todo acceso a `localStorage` va dentro de `try/catch` (puede fallar en modo privado o con la cuota llena).
- Variables clave (locales al IIFE, **no** son globales de `window`): `D` (JSON crudo), `M = D.meta`,
  `B = M.bench`, `P` (personas ya fusionadas), `CFG` (configuración editable), `USO` (contadores de
  uso), `F` (filtros de búsqueda).
- No quites el IIFE ni exportes variables a `window` para facilitar los tests: los tests tienen su
  propio acceso (ver "Cómo probar").

## Datos personales

`personas[].contacto` y `meta.despachos` traen RUT, teléfono, dirección y email reales. Por eso:

- No copies esos valores a commits, PRs, issues, logs, tests ni mensajes. En los tests usa conteos o
  ids, no datos de contacto.
- No cambies la visibilidad del repo.
- Sacar estos datos del repo es un trabajo aparte (pendiente: "opción B").

## Cómo probar

- Abrir localmente: `python3 -m http.server 8000` y entrar a http://localhost:8000.
- Para saltarte la intro de ~5 s: en la consola del navegador, `localStorage.setItem('radar_intro_modo','nunca')`.
- Tests automáticos: `npm test`, con Playwright sobre Chromium headless. `testDir` es `pruebas/` y
  los helpers compartidos viven en `pruebas/radar.mjs`.
- **Selector de "Home pintado":** `#hKpis .hk` — son las tarjetas de KPI que `pintarHome()` llena en
  `$('hKpis').innerHTML`. `abrirRadar(page)` espera ese selector antes de devolver el control, así que
  cualquier test que empiece con `await abrirRadar(page)` ya tiene el Home cargado y pintado.
- **Acceso al interior del Radar desde los tests:** todo el JS está dentro de un IIFE, así que `P`,
  `tramoDe`, etc. no se ven desde `page.evaluate`. Solo durante los tests, `abrirRadar(page)`
  intercepta la carga de `index.html` (`page.route`) y le inyecta, justo antes del `})();` que cierra
  el IIFE principal, la línea `window.__radar = src => eval(src);`. Como ese `eval` vive dentro del
  IIFE, ve todas sus variables. El archivo del repo no cambia.
- En los tests usa siempre el helper `enRadar(page, fn, ...args)`: serializa `fn` y la ejecuta dentro
  del IIFE. Por ejemplo, `await enRadar(page, () => P.length)` o
  `await enRadar(page, (v) => erPercentil(v), 0.05)`. `fn` no puede usar variables del test por
  cierre: pásalas como `args`, que deben ser serializables a JSON.
- Si la inyección no encuentra el cierre del IIFE, `abrirRadar` falla con un error explícito. Nunca
  debe fallar en silencio.
- **`abrirRadar` no borra `localStorage`:** cada test arranca con un contexto nuevo, así que ya está
  vacío, y lo que el test guarde sobrevive a `page.reload()` (lo necesitan los tests de alta manual y
  de configuración). Lo único que fija es `radar_intro_modo = 'nunca'`, y solo si el test no le dio
  otro valor antes.
- **Ejemplo de test nuevo**, combinando `abrirRadar` y `enRadar` (así escriben sus tests S1–S8):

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
- Antes de abrir el PR: `npm test` en verde y la consola del navegador sin errores al recorrer las 8 vistas.
- **Plan vigente:** `docs/PRD-fase2-solido-seguro-supabase.md`, con los slices S9–S23. La fase 1
  (`docs/PRD-correccion-bugs.md`, S0–S8) está cerrada.
- Desde S12 la estructura cambia (Vite, `src/`). Cada slice de la ola B actualiza este archivo.
- Los commits van como `von-raab <digital@vonraab.com>`, que es la configuración global de git.
- Los fixtures de tests son **sintéticos**: nunca copies datos reales a `pruebas/`, `supabase/seed.sql` ni al importador.

## Publicar

El repo es la fuente; el artifact es lo que ve el equipo. Después de mergear a `main`, se vuelve a
publicar `index.html` en la misma URL del artifact (desde Claude Code, con la herramienta Artifact y
esa URL). Quien publica revisa antes que la versión del artifact no tenga cambios que falten en el repo.
