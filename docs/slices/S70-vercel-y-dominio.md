# S70 — Vercel listo para un dominio propio

**Rama:** `s70-vercel-y-dominio` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S70`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S22), `docs/despliegue.md`, `docs/PRD-v4-entrega.md` y este archivo, y ejecuta S70. Skill
> `vercel:deployments-cicd`. No tienes acceso a Vercel ni a Supabase: todo es `vercel.json`, scripts, tests y docs.

## Hallazgos que cierra
- **H-seg 5 (Medio).** `vercel.json`: la CSP va en enforce solo con `has host = von-radar.vercel.app`; con un dominio
  propio quedaría en Report-Only. **Arreglo:** invertir la regla: enforce siempre, Report-Only solo en hosts de preview
  (`has host` con el patrón `von-radar-.*-vonraab\.vercel\.app`). `scripts/cabeceras-vercel.js` y su test cubren los
  tres casos: producción, dominio propio, preview.
- **H-seg 3 (Medio).** El Redirect URL documentado `https://von-radar-*-vonraab.vercel.app/**` deja que cualquiera
  registre un proyecto `von-radar-x-vonraab` y reciba links de recuperación. Como S65 retira la recuperación por correo,
  en `docs/despliegue.md` y `docs/supabase.md` el Redirect URL queda solo `https://von-radar.vercel.app/**` (y el
  dominio propio), sin comodín; unifica `von-raab`/`vonraab` donde aparezca.
- **P13 (Medio).** Checklist "Agregar un dominio propio" en `docs/despliegue.md`, en un solo lugar: Vercel → Domains;
  la CSP (ya no hace falta tocarla tras este slice); `RADAR_ORIGENES` en la Edge Function (secreto de Supabase, hoy en
  `reglas.js`: deja que se lea de `Deno.env` y documenta); Site URL y Redirect URLs de Auth; `RADAR_PROD_URL` de la
  vigía.
- **P19 (Bajo).** `ignoreCommand` compara `HEAD^` con `HEAD`: con varios commits directos a `main` y el último solo
  docs, Vercel se salta el deploy. Usa `VERCEL_GIT_PREVIOUS_SHA` con respaldo a `HEAD^`.
- **P20 (Bajo).** Sin `Cache-Control` para `/assets/*` (llevan hash). Regla `public, max-age=31536000, immutable`;
  `index.html` y `publico.html` con `no-cache`. Test en `cabeceras-vercel.test.js`.

## Criterios de aceptación
- [ ] `scripts/cabeceras-vercel.test.js` cubre producción, dominio propio y preview; `pruebas/s22-csp.spec.mjs` sigue
  en verde con `vite preview` (que sirve las cabeceras de producción).
- [ ] `docs/despliegue.md` con la checklist de dominio y los Redirect URLs sin comodín.
- [ ] La evidencia de HECHO es que `vercel.json` contiene `immutable`. CI en verde. `CLAUDE.md` al día.

## Notas de ejecución

- **H-seg 5:** las dos reglas de la CSP en `vercel.json` se separan por `has`/`missing` con el host
  `von-radar-.*-vonraab\.vercel\.app` (constante `PREVIEWS` en `scripts/cabeceras-vercel.js`). Enforce para producción
  y cualquier dominio propio; Report-Only para los previews y la URL propia de cada despliegue. El test cubre los tres
  casos, más hosts de otro equipo o que solo contienen el patrón (van en enforce: el patrón se compara entero).
- **P20:** `cabecerasPara` acepta una ruta opcional y entiende `source` con texto y `(.*)` (falla con `:param` u otra
  sintaxis). Sin ruta devuelve solo las reglas `/(.*)`, que es lo que sirve `vite preview` (headers globales): por eso
  `pruebas/s22-csp.spec.mjs` y `s22a-cabeceras.spec.mjs` no cambian. `no-cache` va en `/`, `/index.html`,
  `/publico.html` y `/p/(.*)` (Vercel compara las cabeceras con la ruta pedida, no con el archivo servido). El resto
  de `public/` (robots.txt) queda con lo que ponga Vercel.
- **P19:** `git diff --quiet "${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}" HEAD -- …`. Si el commit anterior no está en el clon
  (Vercel clona poco historial) `git diff` sale con 128 y Vercel arma: preferible a saltarse un deploy. El test corre
  el comando de verdad en un repo git temporal.
- **P13:** `RADAR_ORIGENES` ya se leía de `Deno.env` desde S59; ahora pasa por `origenesDeEntorno` (reglas.js, con
  test), que normaliza a origen (sin `/` ni ruta) e ignora lo que no es URL. La checklist "Agregar un dominio propio"
  está en `docs/despliegue.md`.
- **H-seg 3:** Redirect URLs sin comodín en `docs/despliegue.md` y `docs/supabase.md`; `von-raab` → `vonraab` en el
  fixture de `reglas.test.js` y en `docs/supabase.md`.
- **Fuera:** el regex de previews de CORS en `reglas.js` (`von-radar-[a-z0-9-]+\.vercel\.app`) sigue aceptando
  cualquier equipo; no se tocó porque la función exige además el JWT de un admin, y S65 también toca esa función.
  Lo del dashboard (Redirect URLs, Domains, secretos) lo hace quien administra las cuentas: no hay acceso desde acá.
