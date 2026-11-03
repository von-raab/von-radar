# Despliegue en Vercel: checklist para el equipo

El Radar se despliega en Vercel desde `main` (producción: `https://von-radar.vercel.app`), y cada rama o PR genera un
preview. Desde S18 pide login y lee los datos de Supabase después de entrar: el bundle ya no trae datos personales.
Lo que necesita acceso a las cuentas (Vercel, Supabase y GitHub) lo hace quien las administra; desde el repo no se
puede. Esa persona es la **dueña de toda la checklist de abajo**.

## Qué hace ya el repo (S22a y S22)

- **`vercel.json`:** arma con `npm run build` y publica `dist/`. Sin rewrites: el Radar es una sola página en `/` y el
  enlace de "¿Olvidaste tu contraseña?" vuelve a `/`. `ignoreCommand`: no despliega si el commit solo cambia `docs/` o
  archivos `*.md`.
- **Cabeceras en todas las rutas (S22a):** `X-Robots-Tag: noindex, nofollow, noarchive`, `Strict-Transport-Security`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` y `Permissions-Policy`
  mínima.
- **CSP (S22):**

  ```
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://fxnohhtyhchxvjhpedzd.supabase.co;
  connect-src 'self' https://fxnohhtyhchxvjhpedzd.supabase.co wss://fxnohhtyhchxvjhpedzd.supabase.co;
  frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'
  ```

  - En **`von-radar.vercel.app`** va como `Content-Security-Policy` (enforce): lo que no esté permitido, no se carga.
  - En **los previews y en la URL propia de cada despliegue** (`von-radar-…-vonraab.vercel.app`, todo lo que protege
    Vercel) va la misma política como `Content-Security-Policy-Report-Only`: no bloquea, solo avisa en la consola.
    Así la barra de Vercel de los previews (que se carga de `vercel.live`) sigue funcionando. En un preview, los
    avisos `[Report Only]` de `vercel.live` se ignoran; **cualquier otro aviso es algo que en producción se
    rompería**: se revisa antes de mergear.
  - `script-src 'self'` sin `unsafe-eval` ni `unsafe-inline`: no hay JS en línea desde S14 ni `eval` desde S13 (el
    puente de pruebas solo existe en el build de test). Los estilos en línea sí se permiten.
  - Fotos: la URL firmada se pide a Supabase (`connect-src`) y la imagen viene de Storage, en el mismo host
    (`img-src`).
- **Si cambia el proyecto de Supabase o se agrega un dominio propio:** hay que cambiar `vercel.json` (las dos reglas
  de la CSP; con un dominio propio, la condición `has` de la regla enforce) y las constantes `SUPABASE` y
  `PRODUCCION` de `scripts/cabeceras-vercel.js`. Si no, un dominio propio recibiría la CSP solo en Report-Only.
- **Cómo se prueba:** `scripts/cabeceras-vercel.test.js` (Vitest) revisa las reglas de `vercel.json` y
  `pruebas/s22-csp.spec.mjs` (E2E, en la CI) sirve el build de producción con `vite preview` y la misma CSP (con el
  Supabase local en lugar del real): la CSP bloquea scripts en línea, `onclick`, `eval` y otros dominios, y la
  pantalla de entrar, el login, las 8 vistas y una foto firmada de Storage no dejan ninguna violación. Para mirarlo
  a mano: `npm run build && npm run preview` sirve `dist/` con las cabeceras de producción.
- **`.github/dependabot.yml`:** PRs semanales (lunes) con versiones nuevas de npm y de GitHub Actions, 7 días después
  de publicadas.
- **`public/robots.txt`** con `Disallow: /`.

## Checklist para el usuario

| # | Qué | Dueño | Estado |
|---|---|---|---|
| 1 | Variables de entorno en Vercel | quien administra Vercel | pendiente |
| 2 | URLs de Auth en Supabase | quien administra Supabase | pendiente |
| 3 | Abrir producción (protección de Vercel) | quien administra Vercel | pendiente, después de 1, 2 y 3a |
| 4a | Protección de `main` | quien administra GitHub (cuenta `von-raab`) | pendiente: necesita GitHub Pro |
| 4b | Dependabot (alertas y arreglos) | quien administra GitHub | pendiente |
| 4c | Secret scanning | quien administra GitHub | pendiente: no disponible en el plan actual |

### 1. Vercel → variables de entorno

En Vercel → el proyecto `von-radar` → **Settings → Environment Variables**:

- [ ] `VITE_SUPABASE_URL` = `https://fxnohhtyhchxvjhpedzd.supabase.co`, marcada para **Production** y **Preview**.
- [ ] `VITE_SUPABASE_PUBLISHABLE_KEY` = la publishable key del proyecto (Supabase → **Settings → API Keys →
  Publishable key**, empieza con `sb_publishable_`), para **Production** y **Preview**.
- [ ] **Ninguna otra variable.** Borra cualquier `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
  `SUPABASE_JWT_SECRET`, `POSTGRES_*` o parecida: todo lo que llega al build puede terminar en el navegador. Si en
  **Settings → Integrations** está la integración de Supabase del Marketplace, desconéctala: carga esas claves sola.
- [ ] Si cambiaste algo: **Deployments** → el último de producción → **⋯ → Redeploy** (Vite lee las variables al
  armar).

### 2. Supabase → Auth → URL Configuration

En el dashboard del proyecto `von-radar` → **Authentication → URL Configuration**:

- [ ] **Site URL:** `https://von-radar.vercel.app`
- [ ] **Redirect URLs:** exactamente estas dos, y ninguna más:
  - `https://von-radar.vercel.app/**`
  - `https://von-radar-*-vonraab.vercel.app/**` (los previews: `von-radar-<id>-vonraab.vercel.app` y
    `von-radar-git-<rama>-vonraab.vercel.app`; el equipo de Vercel es `vonraab`, sin guion)
- [ ] Borra las demás, incluida `http://localhost:5173/**` si la agregaste: en local se usa el Supabase local. Lo
  único que deja de andar es "¿Olvidaste tu contraseña?" desde `npm run dev` contra el proyecto real.

### 3. Abrir producción

Hoy todo (producción y previews) está detrás del inicio de sesión de Vercel. Se abre producción porque desde S18 la
protege el login del Radar; los previews siguen protegidos.

**3a. Antes de abrir**, con la protección todavía puesta y tu sesión de Vercel en el navegador:

- [ ] Mergea el PR de S22 y espera el despliegue de producción.
- [ ] Abre `https://von-radar.vercel.app` → herramientas de desarrollo → **Network** → el documento → **Response
  Headers**: debe estar `content-security-policy` (sin `-report-only`) y las 6 cabeceras de S22a.
- [ ] **Console:** entra y recorre las 8 vistas (Home, Creadores, Campañas, Scouting, Audiencia, Estadística,
  Reportes y Más) y abre una ficha con foto. No debe aparecer ningún error `Refused to …`.
- [ ] En el preview de cualquier PR: debe estar `content-security-policy-report-only`, y en la consola solo avisos
  `[Report Only]` de `vercel.live`.

**3b. Abrir:**

- [ ] Vercel → el proyecto → **Settings → Deployment Protection → Vercel Authentication**: déjala **activada** y
  elige **Standard Protection** (protege todo menos el dominio de producción). Si hoy dice **All Deployments**,
  cámbialo. Si hay **Password Protection** para producción, desactívala solo para producción. **Save**.
- [ ] En la misma página: que no haya **Shareable Links** ni **Protection Bypass for Automation**. Si hay, revócalos.

**3c. Verificar** (desde una terminal y una ventana privada, sin sesión de Vercel):

```
curl -sI https://von-radar.vercel.app
```

- [ ] `HTTP/2 200` y las 7 cabeceras: `content-security-policy`, `x-robots-tag`, `strict-transport-security`,
  `x-content-type-options`, `referrer-policy`, `x-frame-options` y `permissions-policy`.
- [ ] En la ventana privada, producción muestra solo la pantalla de entrar.
- [ ] `curl -sI <url de un preview>` y `curl -sI <url propia del último despliegue de producción>` (la de
  **Deployments**, `von-radar-<id>-vonraab.vercel.app`) responden `302` hacia `vercel.com/sso-api`: siguen protegidas.
- [ ] `curl -s https://von-radar.vercel.app/robots.txt` devuelve `Disallow: /`.

**Si algo falla:** vuelve **Vercel Authentication** a **All Deployments** (o a la protección que tenías) y avisa.

### 4. GitHub

El repo es **privado** y de una **cuenta personal en GitHub Free**. Para protección de ramas y rulesets GitHub
responde *"Upgrade to GitHub Pro or make this repository public"*. **No lo hagas público** (ver "Datos personales"
en `CLAUDE.md`).

**4a. Protección de `main`**

- [ ] Pasa la cuenta `von-raab` a **GitHub Pro** (github.com → **Settings → Billing and plans**), o mueve el repo a
  una organización con **GitHub Team**.
- [ ] En el repo → **Settings → Rules → Rulesets → New ruleset → New branch ruleset**:
  - **Ruleset name:** `main`. **Enforcement status:** Active.
  - **Target branches → Add target → Include default branch.**
  - **Rules:**
    - [x] Restrict deletions
    - [x] Require a pull request before merging, con **Required approvals: 0** (con una sola cuenta no te puedes
      aprobar a ti mismo)
    - [x] Require status checks to pass → **Add checks** → `ci` (GitHub Actions), y [x] Require branches to be up to
      date before merging
    - [x] Block force pushes
  - **Bypass list:** vacía. **Create.**
- Con la lista vacía, nadie empuja directo a `main` ni mergea con la CI en rojo, tampoco los agentes, que usan tu
  cuenta. Los docs del plan también van por PR (la CI tarda unos 6 minutos y Vercel no despliega docs).
- **La excepción de admin** (por ejemplo, el force-push de la purga de S23): quien administra pone el ruleset en
  **Disabled**, hace el force-push y lo vuelve a **Active**. Si prefieres seguir subiendo los docs del plan directo
  a `main`, agrega **Repository admin** a la **Bypass list** con **Always allow**. Ojo: entonces cualquier push con tu
  cuenta, incluidos los de los agentes, se puede saltar las reglas.

**4b. Dependabot**

- [ ] En el repo → **Settings → Advanced Security** (en algunas cuentas se llama **Code security**): activa
  **Dependency graph**, **Dependabot alerts** y **Dependabot security updates**. Están en el plan gratis también para
  repos privados.
- `.github/dependabot.yml` (S22) abre los PRs de versiones nuevas cada lunes. Se revisan como cualquier PR: CI en
  verde antes de mergear.

**4c. Secret scanning**

- [ ] En **Settings → Advanced Security**: si aparece **Secret Protection**, activa **Secret scanning** y **Push
  protection**.
- Lo esperable es que no aparezca: en repos privados de una cuenta personal GitHub no lo ofrece. Es para
  organizaciones con GitHub Team o Enterprise y Secret Protection. Hay dos caminos: mover el repo a una organización
  con Team y activarlo, o agregar en un slice aparte un escáner de secretos a la CI (por ejemplo gitleaks).
- Mientras tanto: `.env` está en `.gitignore`, `.env.example` no trae valores, y la CI revisa que `src/` y el build no
  traigan claves secretas (`pruebas/s18-login-datos.spec.mjs`).

### 5. Operación (S49–S52)

Los workflows programados (Supabase sin pausas, respaldo cifrado, vigilancia de producción) y el merge automático
por etiqueta, con los secretos que hay que crear y cómo correrlos a mano: `docs/operacion.md`. Ojo con el paso 3b:
mientras producción siga detrás de la protección de Vercel, la vigilancia necesita un **Protection Bypass for
Automation** (`VERCEL_BYPASS`); al abrir producción, revócalo y borra ese secreto.

### Pendiente de S22a

- [ ] Si no se hizo: revisar los logs de Vercel de producción desde las 13:09 UTC del 2026-10-14, para saber si hubo
  accesos que no sean del equipo.
