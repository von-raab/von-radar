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
