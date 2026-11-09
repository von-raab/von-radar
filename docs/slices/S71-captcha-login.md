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

## Notas de ejecución

- **Apagado por defecto, de verdad.** Sin `VITE_TURNSTILE_SITE_KEY`, `src/captcha.js` (el widget y la URL del script)
  ni entra al build: arranque.js y vistas/mi-clave.js lo piden con
  `import.meta.env.VITE_TURNSTILE_SITE_KEY ? () => import('…/captcha.js') : null`, que Vite vuelve `null` al armar.
  Con la condición en una función (`captchaActivo(SITIO)`) Rolldown igual emitía el chunk; así no. 71.1 lo revisa
  sobre `dist/` (ningún archivo nombra `challenges.cloudflare.com` ni `turnstile/v0`; sí quedan comentarios con la
  palabra "Turnstile", porque el build no minifica).
- **CSP.** `script-src` y `frame-src` suman `https://challenges.cloudflare.com` (doc de Cloudflare: con allowlist,
  esos dos; `connect-src` solo en modo pre-clearance, que no se usa). `frame-src` no existía: ahora los iframes solo
  pueden ser de Turnstile (el Radar no usa otros). `vercel.json` no puede depender de una variable de build, así que
  **en Vercel el permiso está siempre**, con o sin la clave; lo que cambia es si el script se pide. `vite preview` y
  los E2E sí siguen a la variable (`cspConCaptcha`): sin ella la CSP del preview es la de antes de S71.
- **"Cambiar mi contraseña" (aviso de S65).** Sigue verificando la actual con `signInWithPassword`, ahora con el
  token del widget del diálogo (`#mcCaptcha`, que se dibuja la primera vez que se abre). Descarté
  `updateUser({ password, currentPassword })` (supabase-js ≥ 2.102 lo trae): según la doc y el código de Auth
  (`internal/api/user.go`), el `current_password` solo se revisa si el proyecto tiene encendido "Require current
  password when changing password"; si no, se ignora en silencio y cualquiera con la sesión abierta cambiaría la clave
  sin saber la actual. Depender de un interruptor del dashboard que la CI no puede probar era peor. Un
  `captcha_failed` no marca el campo "actual" (no es que la clave esté mal).
- **Script solo donde hace falta.** Se pide al mostrar la pantalla de entrar y al abrir "Cambiar mi contraseña"; con
  sesión abierta, el Radar no le pide nada a Cloudflare hasta abrir ese diálogo (71.4 lo revisa).
- **E2E y su límite.** Los E2E no salen a internet y el Supabase local de la CI no tiene el CAPTCHA encendido
  (encenderlo obligaría a mandar token en cada login de `global-setup` y a que GoTrue llame a Cloudflare desde la CI).
  Por eso `pruebas/s71-captcha-login.spec.mjs` arma un build de producción propio con la clave de prueba
  `1x00000000000000000000AA` y sirve el script de Turnstile con un falso (`simularTurnstile`, que dibuja un iframe de
  `challenges.cloudflare.com` y entrega `XXXX.DUMMY.TOKEN.XXXX`, el token de las claves de prueba). Prueba: el widget
  aparece en el formulario, la CSP enforce no reclama, el token viaja en `gotrue_meta_security.captcha_token` y se
  entra; si el script no carga, "No se pudo cargar la verificación. Recarga la página." y no se intenta el login; el
  diálogo de la clave manda su token y reinicia el widget. Que Auth **rechace** un login sin token solo se ve en el
  proyecto real, al activarlo (docs/despliegue.md, paso 6, puntos 3 y 5). `s22-csp.spec.mjs` pasa en los dos modos
  (lee la clave como vite.config.js y, con ella, usa el Turnstile falso en 22.3).
- **Fuera: la vigía.** El slice pedía la variable de GitHub `VITE_TURNSTILE_SITE_KEY` "para el build de la vigía",
  pero la vigía no arma nada: recorre producción tal como está. Con el CAPTCHA encendido en Supabase, la vigía
  (un robot que entra por la pantalla, y `scripts/vigia.js errores`, que entra por la API sin token) **no va a poder
  entrar** y quedará en rojo; Supabase no permite eximir a un usuario. No lo cambié (no está en lo que toca el slice
  y cualquier "salida" sería un agujero en el CAPTCHA): quedó escrito en el paso 6 de `docs/despliegue.md` para que el
  usuario decida antes de activarlo.
- **No cambió la política de claves** (6 o más, sin reglas).
