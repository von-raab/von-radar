# S114 — Orden para el que llega

**Rama:** `s114-orden-para-el-que-llega` · **Base:** `orden-archivos` · **Requiere:** que `v5` con este doc ya esté
en `orden-archivos` · **Tamaño:** M · **Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** en el worktree, desde `origin/orden-archivos`:
> ```bash
> git fetch origin && git merge-base --is-ancestor origin/orden-archivos HEAD && echo "rama al día"
> git ls-tree -r --name-only origin/orden-archivos docs/slices | grep -q '^docs/slices/S114-' && echo "doc en la rama"
> git ls-tree -r --name-only origin/orden-archivos docs | grep -q '^docs/EMPEZAR-AQUI\.md$' && echo "YA HECHO"
> ```
> Si falta "rama al día" o "doc en la rama" (todavía no se juntó `v5` con `orden-archivos`), o sale "YA HECHO",
> detente y reporta.
> Lee `CLAUDE.md`, `README.md`, `docs/ESTADO.md`, `docs/PRD-v5-2.md` (§2.9, §5.10 y §6), `docs/arquitectura/README.md`,
> `docs/arquitectura/reglas-del-codigo.md`, `docs/historia/README.md` y este archivo, y ejecuta el slice S114.
> Skills: `engineering:documentation`, `superpowers:test-driven-development`.

## Por qué
El dueño deja el repo a otra persona y pidió "ordenar el proyecto con carpetas, .md y notas para los siguientes
programadores". Hoy ninguna carpeta de código dice qué va en ella, los tres flujos que más se repiten (una migración,
un slice, una salida) están repartidos en cinco documentos, nadie sabe dónde buscar "¿esto fue a propósito?" y hay docs
que describen código que ya no está (PRD v5.2 §2.9). La meta: **orientarse en 10 minutos**.

## Qué hacer

### Los README de carpeta (17)
`src/`, `src/app/`, `src/datos/`, `src/calculo/`, `src/vistas/`, `src/ui/`, `src/publico/`, `src/sesion/`,
`src/estilos/`, `src/revisiones/`, `supabase/`, `supabase/migrations/`, `supabase/functions/`, `pruebas/`, `scripts/`,
`importador/` y `docs/`. Cada uno:
- **30 líneas o menos**, líneas de 120 caracteres o menos, en el tono de `CLAUDE.md`.
- Tres partes fijas: `## Qué hay aquí` (los grupos de archivos y el de entrada; **sin listar archivos**, que envejece),
  `## Qué NO va aquí` (y adónde va: "lo que toca el DOM va en `ui/` o `vistas/`, no aquí") y `## Más` (el archivo de
  `docs/arquitectura/` del área y el test que vigila la regla, p. ej. `src/revisiones/vistas-partidas.test.js`).
- **Enlazan, no repiten:** una regla de `CLAUDE.md` o de `reglas-del-codigo.md` se nombra en una línea con su enlace.
- Excepciones a "sin listas": `scripts/README.md` (una línea por script: qué hace y cuándo se corre) y
  `supabase/functions/README.md` (una línea por función y `_compartido/`), porque son cosas que alguien corre o
  despliega. `docs/README.md` es el índice de `docs/`: para qué sirve cada documento de arriba y cuáles se mudan a
  `historia/` con su salida.
- Sin README propio (los cubre la carpeta madre): las subcarpetas de vistas partidas, `src/crear-clave/`,
  `pruebas/vigia/`, `supabase/tests/`, `supabase/templates/`, `importador/fixtures/` y `scripts/revision-visual/`.

### `docs/EMPEZAR-AQUI.md`
Para una persona (el mapa para agentes sigue siendo `CLAUDE.md`). Secciones, cada una corta y con enlaces:
1. **Los primeros 10 minutos:** qué leer y en qué orden (`ESTADO.md`, las "Reglas que no se pueden romper" de
   `CLAUDE.md`, el README de la carpeta que vas a tocar, su área en `docs/arquitectura/`).
2. **Instalar, correr y probar:** `npm ci`, `.env`, el aviso de que `npm run dev` sin Supabase local apunta a
   producción, `base-local.sh`, `revision-visual`, los E2E (Docker o la CI). Los comandos se enlazan a "Comandos" y
   "Antes de empujar" de `CLAUDE.md`, no se copian.
3. **El flujo de una migración**, **de un slice** y **de una salida**: listas numeradas de pasos de una línea, cada uno
   con el enlace al detalle (`CLAUDE.md` "La base", `docs/supabase.md`, `scripts/tipos-de-la-base.mjs`, el runbook §9,
   `docs/historia/slices/` como ejemplo de slice, un `salida-*.md` como ejemplo de salida).
4. **Dónde está cada decisión:** una tabla: las del dueño (`ESTADO.md` y el §5 de cada PRD), las de diseño del código
   (`docs/arquitectura/<área>.md`), el porqué de algo (las "Notas de ejecución" del slice, en `docs/slices/` o
   `docs/historia/slices/`), lo que se decidió **no** hacer (§6 de cada PRD; PT-3 y PT-4 en el PRD v5.2) y lo pendiente
   (la auditoría del 2026-12-01).
5. **Lo que sabemos que falta:** dos líneas y los enlaces (PRD v5.2 §6 y la auditoría).

### La puerta de entrada
- `README.md` raíz: qué es, `docs/ESTADO.md` primero (el test lo exige), `docs/EMPEZAR-AQUI.md` segundo, los tres
  documentos de la agencia y "Si algo falla". "Para desarrollar" y "Un arreglo suelto" pasan a `EMPEZAR-AQUI.md` (el
  README deja una línea con el enlace).
- `CLAUDE.md`, "Por dónde empezar": una línea que nombra `EMPEZAR-AQUI.md` (para personas) y los README de carpeta.
  Sin otra cosa repetida.
- **El estado vive solo en `ESTADO.md`:** `README.md`, `CLAUDE.md` y `EMPEZAR-AQUI.md` no dicen "mientras la CI esté
  en pausa" ni qué rama sale cuándo; dicen "cómo se empuja hoy: `ESTADO.md`".

### COD-1 y COD-13, docs que mienten
- **COD-1:** borrar `ACCIONES_DESHACER` y `admiteDeshacer` (`src/calculo/avisos.js`) y su test; "Lo que no se deshace"
  pasa a `docs/arquitectura/vivo-y-guardado.md`; al día `docs/arquitectura/README.md` y `historial-avisos-mi-dia.md`.
  Antes, `grep -rn "ACCIONES_DESHACER\|admiteDeshacer" src pruebas` para confirmar que nadie los usa.
- **COD-13:** `diseno.js` en `reglas-del-codigo.md`, "ya no dicen en B" en `estilos-y-ui.md`, el ciclo entre vistas
  (COD-3, que no se arregla ahora) nombrado en `capas-y-arranque.md`, y los tres pgTAP con prefijo `09_` repetido
  renombrados a números libres (confirma antes que `base-local.sh` y `supabase.yml` los toman por patrón).

## Test primero
En `scripts/docs-enlaces.test.js`, antes de escribir los README:
- Cada una de las 17 carpetas tiene `README.md` de ≤ 30 líneas con `## Qué hay aquí` y `## Qué NO va aquí`, y sus
  enlaces relativos llegan.
- Cada archivo de `scripts/` (salvo tests y `fixtures/`) aparece en la tabla de `scripts/README.md`, y cada carpeta de
  `supabase/functions/` en la suya.
- `README.md` enlaza `docs/ESTADO.md` y después `docs/EMPEZAR-AQUI.md`.
- `EMPEZAR-AQUI.md` existe y nombra los tres flujos.

## Cómo verificar
- `npx vitest run scripts/docs-enlaces.test.js src/revisiones` y la lista de "Antes de empujar" de `CLAUDE.md`.
- `npm run revision-visual -- origin/orden-archivos --detalle`: 0 pares distintos (no cambia nada que se vea).
- **La prueba de los 10 minutos:** un agente nuevo, con solo `README.md` y lo que enlaza, responde en las notas: dónde
  va una función pura nueva, dónde una pantalla nueva, cómo se hace una migración y dónde está por qué la captura sigue
  apagada. Si duda en alguna, el README de esa carpeta se arregla.

## Para no pisarse
S115, S116 y S117 corren en paralelo y pueden cambiar `docs/arquitectura/` en las secciones de lo que tocan; los README
no listan archivos, así que no chocan con sus renombres. Si un README tiene que nombrar algo que otro slice renombra
(p. ej. `ui/fechas.js` de S116), nómbralo por su rol.

## Criterios de aceptación
- [ ] Las 17 carpetas tienen su README corto con qué va y qué no va, y el test lo vigila.
- [ ] `docs/EMPEZAR-AQUI.md` trae los primeros 10 minutos, los tres flujos y dónde está cada decisión.
- [ ] `README.md` apunta a `ESTADO.md` y a `EMPEZAR-AQUI.md`; el estado vive solo en `ESTADO.md`.
- [ ] `ACCIONES_DESHACER` y `admiteDeshacer` no existen y ningún doc los nombra como vivos; COD-13 al día.
- [ ] La evidencia de HECHO es `docs/EMPEZAR-AQUI.md` en `origin/orden-archivos`.

## Notas de ejecución
