# S71 — CAPTCHA en el login

**Rama:** `s71-captcha-login` · **Requiere:** S65

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S71`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S18, S22), `docs/PRD-v4-entrega.md` y este archivo, y ejecuta S71. Skill `supabase` (busca en
> `search_docs` "captcha turnstile signInWithPassword"). **No cambies la política de claves.**

## Qué hacer (decisión P3 del PRD; H-seg 2)
Solo hay límite de intentos por IP (30 cada 5 min); los usuarios son predecibles y la clave puede ser corta. El freno es
Cloudflare Turnstile en Supabase Auth.

1. Variable de build `VITE_TURNSTILE_SITE_KEY`. **Si está vacía, nada cambia**: el login funciona como hoy (así la CI y
   el Supabase local no necesitan Turnstile, y producción sigue igual hasta que el usuario active el CAPTCHA en
   Supabase → Auth → Attack protection y cargue la variable en Vercel).
2. Con la variable: el script de Turnstile se carga desde `https://challenges.cloudflare.com/turnstile/v0/api.js`
   solo en la pantalla de acceso (`src/arranque.js`), el widget va dentro del formulario, y `entrar` pasa
   `captchaToken` en `signInWithPassword` (`src/datos/sesion.js`). Si el widget falla en cargar, el botón "Entrar"
   explica "No se pudo cargar la verificación. Recarga la página".
3. CSP (`vercel.json` + `scripts/cabeceras-vercel.js` + test): `script-src` y `frame-src` suman
   `https://challenges.cloudflare.com`; `connect-src` si hace falta según la doc actual de Turnstile. Nada más.
4. `docs/despliegue.md`: paso "Activar el CAPTCHA" (crear el sitio en Cloudflare, la clave secreta va en Supabase, la
   clave del sitio en Vercel y en la variable de GitHub `VITE_TURNSTILE_SITE_KEY` para el build de la vigía).
5. Test unitario de la lógica pura (cuándo exigir el token, mensajes). E2E: sin la variable, el login es el de siempre;
   con una clave de prueba de Turnstile (Cloudflare publica claves "always passes" para tests: `1x00000000000000000000AA`)
   el widget aparece y se entra.

## Criterios de aceptación
- [ ] Sin `VITE_TURNSTILE_SITE_KEY`, el build no trae ninguna referencia a Cloudflare en la CSP ni carga el script.
- [ ] `pruebas/s22-csp.spec.mjs` en verde en los dos modos.
- [ ] La evidencia de HECHO es `pruebas/s71-*.spec.mjs` en `main`. CI en verde. `CLAUDE.md` y `docs/despliegue.md` al día.
