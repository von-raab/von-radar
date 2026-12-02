# Despliegue en Vercel: checklist para el equipo

El Radar se despliega en Vercel desde `main` (producción: `https://von-radar.vercel.app`), y cada rama o PR genera un
preview. Desde S18 pide login y lee los datos de Supabase después de entrar: el bundle ya no trae datos personales.
Lo que necesita acceso a las cuentas (Vercel, Supabase y GitHub) lo hace quien las administra; desde el repo no se
puede. Esa persona es la **dueña de toda la checklist de abajo**.

## Qué hace ya el repo (S22a y S22)

- **`vercel.json`:** arma con `npm run build` y publica `dist/`. El Radar es una sola página en `/`; el único rewrite
  manda `/p/…` a `publico.html` (las páginas públicas, S53). `ignoreCommand` (S70): no despliega si desde el último
  despliegue (`VERCEL_GIT_PREVIOUS_SHA`; si no lo hay, `HEAD^`) solo cambiaron `docs/` o archivos `*.md`. Si ese commit
  no está en el clon de Vercel (es poco profundo), sale con 1 y Vercel arma: nunca se salta un deploy a ciegas (antes
  `git diff` salía con 128 y Vercel daba el deploy por fallido: el preview de la v5 del 2026-12-01).
- **Caché (S70):** `/assets/*` (nombres con hash) va con `Cache-Control: public, max-age=31536000, immutable`;
  `/`, `/index.html`, `/publico.html` y `/p/…` con `no-cache`, para que un deploy nuevo se vea al recargar.
- **Cabeceras en todas las rutas (S22a):** `X-Robots-Tag: noindex, nofollow, noarchive`, `Strict-Transport-Security`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` y `Permissions-Policy`
  mínima.
- **CSP (S22):**

  ```
  default-src 'self'; script-src 'self' https://challenges.cloudflare.com;
  style-src 'self' 'unsafe-inline';
  font-src 'self'; img-src 'self' data: blob: https://fxnohhtyhchxvjhpedzd.supabase.co;
  connect-src 'self' https://fxnohhtyhchxvjhpedzd.supabase.co wss://fxnohhtyhchxvjhpedzd.supabase.co;
  frame-src https://challenges.cloudflare.com;
  frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'
  ```

  - **2026-11-18:** las fuentes (Archivo y Barlow Condensed) se sirven desde el propio sitio (`src/estilos/fuentes.css`
    y sus woff2 en `/assets`): sin `https://fonts.googleapis.com` en `style-src` y con `font-src 'self'`. Ninguna
    página manda la IP de quien la abre a Google.

  - **S71:** `https://challenges.cloudflare.com` en `script-src` y `frame-src` es Cloudflare Turnstile, el CAPTCHA del
    login (lo que pide su doc; `connect-src` no hace falta). `vercel.json` no puede depender de una variable de
    build, así que en Vercel ese permiso está siempre; el script solo se pide si el build trae
    `VITE_TURNSTILE_SITE_KEY` (paso 6). `npm run preview` y los E2E lo sacan de la CSP cuando el build no la trae.

  - En **`von-radar.vercel.app` y en cualquier dominio propio** va como `Content-Security-Policy` (enforce): lo que no
    esté permitido, no se carga. Desde S70 es la regla por defecto: un dominio nuevo no necesita tocar `vercel.json`.
  - En **los previews y en la URL propia de cada despliegue** (los hosts `von-radar-…-vonraab.vercel.app`, la
    condición `has` de `vercel.json`; todo lo que protege Vercel) va la misma política como
    `Content-Security-Policy-Report-Only`: no bloquea, solo avisa en la consola.
    Así la barra de Vercel de los previews (que se carga de `vercel.live`) sigue funcionando. En un preview, los
    avisos `[Report Only]` de `vercel.live` se ignoran; **cualquier otro aviso es algo que en producción se
    rompería**: se revisa antes de mergear.
  - `script-src 'self'` sin `unsafe-eval` ni `unsafe-inline`: no hay JS en línea desde S14 ni `eval` desde S13 (el
    puente de pruebas solo existe en el build de test). Los estilos en línea sí se permiten.
  - Fotos: la URL firmada se pide a Supabase (`connect-src`) y la imagen viene de Storage, en el mismo host
    (`img-src`).
- **Si cambia el proyecto de Supabase:** hay que cambiar `vercel.json` (las dos reglas de la CSP) y la constante
  `SUPABASE` de `scripts/cabeceras-vercel.js`. **Si cambia el equipo de Vercel** (hoy `vonraab`, sin guion): el patrón
  de preview de las dos reglas y la constante `PREVIEWS`; si no, los previews recibirían la CSP en enforce. Un dominio
  propio no cambia nada del repo: ver "Agregar un dominio propio" abajo.
- **Cómo se prueba:** `scripts/cabeceras-vercel.test.js` (Vitest) revisa las reglas de `vercel.json` y
  `pruebas/s22-csp.spec.mjs` (E2E, en la CI) sirve el build de producción con `vite preview` y la misma CSP (con el
  Supabase local en lugar del real): la CSP bloquea scripts en línea, `onclick`, `eval` y otros dominios, y la
  pantalla de entrar, el login, las 8 vistas y una foto firmada de Storage no dejan ninguna violación. Para mirarlo
  a mano: `npm run build && npm run preview` sirve `dist/` con las cabeceras de producción.
- **`.github/dependabot.yml`:** PRs mensuales (el día 1) con versiones nuevas de npm y de GitHub Actions, 7 días
  después de publicadas: un PR con los menores y parches de npm, uno por cada versión mayor y uno con las actions.
- **`public/robots.txt`** con `Disallow: /`.

## Checklist para el usuario

| # | Qué | Dueño | Estado (S74, 2026-11-09) |
|---|---|---|---|
| 1 | Variables de entorno en Vercel | quien administra Vercel | **[confirmar]**: producción carga con datos, así que `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` existen; falta confirmar que no haya otras (secretas) |
| 2 | URLs de Auth en Supabase | quien administra Supabase | **pendiente**: borrar la Redirect URL con comodín de previews **[confirmar]** |
| 3 | Abrir producción (protección de Vercel) | quien administra Vercel | **hecho** (2026-11-12): `curl -sI https://von-radar.vercel.app` responde `200` con Standard Protection activo (los previews siguen pidiendo sesión de Vercel) |
| 4a | Protección de `main` | quien administra GitHub (cuenta `von-raab`) | **pendiente**: la API responde "Upgrade to GitHub Pro" (cuenta personal en plan gratis) |
| 4b | Dependabot (alertas y arreglos) | quien administra GitHub | **pendiente**: alertas y arreglos automáticos apagados (la API de `vulnerability-alerts` responde 404) |
| 4c | Secret scanning | quien administra GitHub | **pendiente**: no disponible en el plan actual |
| 5 | Secretos de operación (respaldo, vigía) | quien administra GitHub | **hecho**: `SUPABASE_DB_URL` cargado el 2026-11-10; `VERCEL_BYPASS` ya no hace falta (3 hecho). Pendiente aparte: GitHub Actions en pausa por cuota desde el 2026-11-10 (tarde), así que el respaldo y la vigía no han corrido (`docs/operacion.md`) |
| 6 | Activar el CAPTCHA del login (S71) | quien administra Cloudflare, Vercel y Supabase | **apagado**: el repo lo deja listo; con él la vigía revisa sin sesión (paso 6) |
| 7 | Migraciones y Edge Function al día en producción | quien administra Supabase | **pendiente**: las 27 migraciones de `main` ya están (prevuelo del 2026-11-16); faltan las 11 de la v4 y desplegar `admin-usuarios`: `docs/salida-v4.md`, pasos 8 y 9 |
| 8 | Supabase Pro, plan de Vercel comercial, dominio propio | quien paga | **[confirmar]**: `docs/runbook.md`, §11 |
| 9 | Correo de bienvenida (S80): SMTP de Auth, plantillas, duración del enlace, desplegar `admin-usuarios` | quien administra Supabase y el buzón de la agencia | **pendiente**: paso 7 (o `docs/salida-v4.md`, paso 11) |

Cómo se comprobó (S74): con `curl` a producción y con `gh` (nombres de secretos y variables, rulesets, Dependabot,
colaboradores), sin leer ningún valor. Lo de los paneles de Vercel y Supabase no se puede ver desde el repo y queda
**[confirmar]**. El orden recomendado para cerrarlo todo está en el anexo "Día 1 de la entrega" de
`docs/runbook.md`.

### 1. Vercel → variables de entorno

En Vercel → el proyecto `von-radar` → **Settings → Environment Variables**:

- [ ] `VITE_SUPABASE_URL` = `https://fxnohhtyhchxvjhpedzd.supabase.co`, marcada para **Production** y **Preview**.
- [ ] `VITE_SUPABASE_PUBLISHABLE_KEY` = la publishable key del proyecto (Supabase → **Settings → API Keys →
  Publishable key**, empieza con `sb_publishable_`), para **Production** y **Preview**.
- [ ] `VITE_TURNSTILE_SITE_KEY`: **solo al activar el CAPTCHA** (paso 6). Es la clave *del sitio* de Turnstile
  (pública por diseño); la *secreta* va en Supabase, nunca acá.
- [ ] **Ninguna otra variable.** Borra cualquier `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
  `SUPABASE_JWT_SECRET`, `POSTGRES_*` o parecida: todo lo que llega al build puede terminar en el navegador. Si en
  **Settings → Integrations** está la integración de Supabase del Marketplace, desconéctala: carga esas claves sola.
- [ ] Si cambiaste algo: **Deployments** → el último de producción → **⋯ → Redeploy** (Vite lee las variables al
  armar).

### 2. Supabase → Auth → URL Configuration

En el dashboard del proyecto `von-radar` → **Authentication → URL Configuration**:

- [ ] **Site URL:** `https://von-radar.vercel.app`
- [ ] **Redirect URLs:** solo `https://von-radar.vercel.app/**` (y, si lo hay, el dominio propio: ver abajo). **Sin
  comodines**: `https://von-radar-*-vonraab.vercel.app/**` se borra (S70). Cualquiera puede crear en Vercel un proyecto
  cuyo host calce con el comodín y recibir ahí los enlaces de Auth. Los correos de S80 (la invitación y **Enviar
  enlace**) arman su enlace con el **Site URL**, no con las Redirect URLs, así que los previews no lo necesitan.
  **SEG-2 (auditoría 2026-12-01):** con el comodín, alguien pide un Magic Link para un correo del equipo con
  `redirect_to` a su dominio y se queda con la sesión si la persona hace clic. Confírmalo en el panel: la lista tiene
  que quedar sin ningún `*` salvo el `/**` final del Radar. La plantilla propia del Magic Link (paso 7) no trae enlace,
  pero el comodín se borra igual.
- [ ] Borra las demás, incluida `http://localhost:5173/**` si la agregaste: en local se usa el Supabase local.
- [ ] **S80: el Site URL sin barra al final** y con la dirección real del Radar (el dominio propio, si lo hay). Los
  correos para crear la contraseña arman su enlace con él (`<Site URL>/crear-clave?…`): si está mal, el enlace del
  correo no abre. Ese enlace no usa las Redirect URLs.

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
  `x-content-type-options`, `referrer-policy`, `x-frame-options` y `permissions-policy`; además
  `cache-control: no-cache` (S70). Un `/assets/….js` (sale en el HTML) responde
  `cache-control: public, max-age=31536000, immutable`.
- [ ] En la ventana privada, producción muestra solo la pantalla de entrar.
- [ ] `curl -sI <url de un preview>` y `curl -sI <url propia del último despliegue de producción>` (la de
  **Deployments**, `von-radar-<id>-vonraab.vercel.app`) responden `302` hacia `vercel.com/sso-api`: siguen protegidas.
- [ ] `curl -s https://von-radar.vercel.app/robots.txt` devuelve `Disallow: /`.

**Si algo falla:** vuelve **Vercel Authentication** a **All Deployments** (o a la protección que tenías) y avisa.

### Agregar un dominio propio (S70)

Todo en un solo lugar. Ejemplo: `radar.example.com` (cámbialo por el real). El dueño es quien administra Vercel y
Supabase; del repo no hay que tocar nada.

- [ ] **Vercel → el proyecto → Settings → Domains → Add:** el dominio, asignado a **Production** (rama `main`). Crea
  en el DNS el registro que pide Vercel (`CNAME` o `A`) y espera **Valid Configuration** y el certificado.
- [ ] **CSP:** nada. Desde S70 todo host que no sea un preview (`von-radar-…-vonraab.vercel.app`) recibe la CSP en
  enforce. Verifica con `curl -sI https://radar.example.com`: debe estar `content-security-policy` (sin
  `-report-only`).
- [ ] **CORS de la Edge Function `admin-usuarios`** (la pantalla Usuarios): Supabase → **Edge Functions → Secrets**
  (o `npx supabase secrets set RADAR_ORIGENES=https://radar.example.com --project-ref <ref>`): el secreto
  `RADAR_ORIGENES` con el origen del dominio, `https://` y sin `/` al final (si son varios, separados por coma). La
  función lo lee de `Deno.env` en cada arranque (`origenesDeEntorno`, `supabase/functions/admin-usuarios/reglas.js`):
  no hay que volver a desplegarla. `von-radar.vercel.app`, sus previews y `localhost` ya están permitidos.
- [ ] **Supabase → Authentication → URL Configuration:** **Site URL** = `https://radar.example.com`; en **Redirect
  URLs** agrega `https://radar.example.com/**` (y deja `https://von-radar.vercel.app/**` mientras se siga usando). Sin
  comodines.
- [ ] **Vigilancia de producción:** GitHub → **Settings → Secrets and variables → Actions** → `RADAR_PROD_URL` =
  `https://radar.example.com` (sin `/` al final). Ver `docs/operacion.md`.
- [ ] **Probar:** entra en `https://radar.example.com`, recorre las vistas con la consola abierta (ningún `Refused to
  …`), y como admin abre **Ajustes → Usuarios**: si la lista carga, el CORS está bien.
- [ ] Opcional: en **Domains**, redirige `von-radar.vercel.app` al dominio nuevo (**Edit → Redirect to**), y entonces
  sácalo de las Redirect URLs.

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
- `.github/dependabot.yml` (S22) abre los PRs de versiones nuevas una vez al mes, agrupados (cada PR gasta minutos
  de Actions en la CI y en `supabase.yml`). Se revisan como cualquier PR: CI en verde antes de mergear. Las alertas y
  los arreglos de seguridad de arriba no esperan a ese calendario.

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

### 6. Activar el CAPTCHA (S71)

El login solo tiene el límite de intentos por IP de Supabase (30 cada 5 min); el CAPTCHA (Cloudflare Turnstile) frena
los intentos masivos. **No cambia la política de claves** (6 o más, sin reglas). Mientras el build no traiga
`VITE_TURNSTILE_SITE_KEY`, el Radar no carga nada de Cloudflare y el login es el de siempre. Con la clave, la pantalla
de entrar y "Cambiar mi contraseña" (que verifica la actual volviendo a entrar) muestran el widget y mandan su token
a Supabase Auth.

**El orden importa:** primero la clave del sitio en Vercel (el widget aparece y el token viaja, aunque Supabase
todavía no lo pida); recién después el CAPTCHA en Supabase. Al revés, nadie puede entrar hasta el próximo deploy.

1. [ ] **Cloudflare** → Turnstile → **Add widget**: nombre `Radar Von-Raab`, hostnames `von-radar.vercel.app` (y el
   dominio propio, si lo hay), modo **Managed**. Copia la **Site Key** y la **Secret Key**.
2. [ ] **Vercel** → Settings → Environment Variables: `VITE_TURNSTILE_SITE_KEY` = la Site Key, para **Production**
   (y **Preview** solo si el hostname de los previews está en el widget; si no, el widget de los previews falla con
   el error 110200). **Redeploy** de producción.
3. [ ] Abre producción en una ventana privada: debajo de la contraseña aparece la verificación, y se entra igual que
   antes. Si dice "No se pudo cargar la verificación. Recarga la página.", revisa la consola (CSP, hostname del
   widget) antes de seguir.
4. [ ] **Supabase** → Authentication → **Attack Protection** (Bot and Abuse Protection) → **Enable CAPTCHA
   protection**: proveedor **Turnstile by Cloudflare**, la **Secret Key** del paso 1. Save.
5. [ ] Prueba otra vez en una ventana privada: entrar, y Más → "Cambiar mi contraseña" con una actual equivocada (debe
   decir "La contraseña actual no es esa.", no un error de verificación).

**Lo que deja de andar con el CAPTCHA encendido:** todo login que no pase por el widget. Supabase no tiene una forma
de eximir a un usuario del CAPTCHA, así que la **vigilancia de producción** (`vigilancia-produccion.yml`) ya no entra
con sesión. Desde S75 no queda en rojo por eso: si la pantalla de entrar muestra el CAPTCHA, la vigía no intenta
entrar, comprueba que la página carga sin errores ni violaciones de la CSP y que la API responde (la misma consulta de
`supabase-sin-pausas`), y deja una `::notice` "CAPTCHA activo: la vigía no entra con sesión" en la corrida;
`scripts/vigia.js errores` se salta igual, en verde. Lo que deja de revisar: las vistas con sesión y el conteo de
errores de la app (míralos a mano en Eficiencia de vez en cuando). Sigue en rojo si la página o la API fallan. La
recuperación de claves no cambia (**Enviar enlace** en Usuarios, con la función `admin-usuarios`, que no pasa por el
CAPTCHA), ni el refresco de sesiones.

**Para apagarlo:** primero Supabase (paso 4, desactivar), después borrar la variable de Vercel y redeploy.

### 7. Correo de bienvenida para crear la contraseña (S80)

Desde S80, al crear un usuario el Radar ya no pide escribirle una clave: **Supabase Auth** le manda a la persona un
correo con un enlace de un solo uso para que la cree en `/crear-clave`, y **Enviar enlace** (Usuarios) manda otro
cuando alguien la olvida. Los correos salen por el **SMTP del proyecto**, desde el buzón de la agencia en Google
Workspace. El repo no llama a ninguna API de correo ni guarda ninguna credencial: todo lo de acá se hace en los
paneles. Sin este paso, crear por correo responde "El correo no está configurado en Supabase (falta el SMTP)" y queda
la alternativa **Sin correo: definir una contraseña ahora**.

**a. En la cuenta de Google del buzón remitente** (el buzón compartido de la agencia):

- [ ] Verificación en dos pasos activada (sin ella Google no deja crear contraseñas de aplicación).
- [ ] **Cuenta de Google → Seguridad → Contraseñas de aplicaciones** → crea una llamada "Radar Supabase" y copia las
  16 letras. Va solo al panel de Supabase y al gestor de contraseñas: nunca al repo, a un chat ni a un correo. Si el
  administrador de Workspace desactivó las contraseñas de aplicación, tiene que permitirlas para ese buzón
  **[confirmar]**.
- [ ] En la consola de administración de Workspace, que el dominio tenga **SPF y DKIM** (Aplicaciones → Google
  Workspace → Gmail → Autenticar el correo). Sin eso los correos pueden caer en spam.

**b, c y d se pueden hacer con un script** en vez de a mano (desde la salida de la v4): `bash
scripts/configurar-correo-produccion.sh --remitente <casilla>` muestra lo que cambiaría, y con `--aplicar` lo aplica
por la Management API, guarda una copia sin secretos para volver atrás (`--restaurar`) y verifica campo por campo. Pide
un token de Supabase con Auth Config y Project Settings en lectura y escritura, y la contraseña de aplicación sin
mostrarla. Paso a paso: `docs/salida-v4.md`, paso 11; desde la v5 sube también la plantilla del Magic Link
(`docs/salida-v5.md`).

**b. Supabase → Authentication → Emails → SMTP Settings:**

- [ ] **Enable custom SMTP**: activado.
- [ ] **Sender email address:** la dirección del buzón remitente. **Sender name:** `Radar Von Raab`.
- [ ] **Host:** `smtp.gmail.com` · **Port:** `465` (o `587`) · **Username:** la dirección del buzón · **Password:** la
  contraseña de aplicación.
- [ ] **Minimum interval per user:** 60 segundos (el valor por defecto).

**c. Supabase → Authentication → Emails → Templates.** Las plantillas de marca están en el repo
(`supabase/templates/`); `supabase/config.toml` las usa solo en local y en la CI, así que en el proyecto real se pegan a
mano:

| Plantilla del panel | Subject | Contenido (pegar el archivo entero en "Source") |
|---|---|---|
| **Invite user** | `Crea tu contraseña del Radar Von Raab` | `supabase/templates/invitacion.html` |
| **Reset password** | `Tu enlace para crear una contraseña nueva del Radar Von Raab` | `supabase/templates/recuperacion.html` |
| **Magic Link** (SEG-2) | `Para entrar al Radar Von Raab, pídele un enlace a un admin` | `supabase/templates/enlace-magico.html` |

- [ ] **Magic Link (SEG-2):** el Radar no entra con enlaces por correo. Su plantilla propia **no trae enlace ni
  código** (solo `{{ .Email }}`): dice "Para entrar al Radar, pídele a un admin que te mande un enlace". Con la de
  Supabase (`{{ .ConfirmationURL }}`), alguien que pide uno para un correo del equipo con un `redirect_to` que Auth
  acepte se quedaría con la sesión. El script de b, c y d la sube desde `docs/salida-v5.md`.
- [ ] Pegadas las dos de crear contraseña, sin tocar las llaves dobles (`{{ .SiteURL }}`, `{{ .TokenHash }}`, `{{ .Email }}`): son
  variables de Auth. El enlace tiene que quedar `{{ .SiteURL }}/crear-clave?token_hash={{ .TokenHash }}&type=invite`
  (o `recovery`), **no** `{{ .ConfirmationURL }}`: así abre la página del Radar, que verifica el enlace recién cuando la
  persona aprieta el botón (un antivirus o el visor del correo que lo abre no lo gasta).
- Cada vez que cambie una plantilla en el repo hay que volver a pegarla. `npx supabase config push` también las
  sube, pero **no lo uses contra producción tal como está el repo**: empuja todo `config.toml`, que trae valores del
  Supabase local (Site URL `127.0.0.1`, sin SMTP, sin CAPTCHA) y los pisaría.

**d. Supabase → Authentication → Sign In / Providers → Email:**

- [ ] **Email OTP Expiration:** `86400` segundos (24 horas, el máximo). Es lo que dicen los correos; con el valor por
  defecto (3600) el enlace vencería en una hora.

**e. Supabase → Authentication → URL Configuration:** el Site URL, como en el paso 2 (sin barra final).

**f. Desplegar la función** (trae `enviar_enlace` y el alta por invitación; no necesita secretos nuevos ni
migraciones):

```bash
npx supabase functions deploy admin-usuarios --project-ref <ref>
```

**g. Probar** (con un usuario de prueba cuyo buzón puedas abrir): **Ajustes → Usuarios → Crear y enviar correo**; que
llegue el correo con la marca, que **Crear mi contraseña** abra `/crear-clave` en la dirección del Radar, crear la
contraseña y entrar. Después **Enviar enlace** en esa fila y repetir. Si el CAPTCHA está activo (paso 6), prueba
**Enviar enlace** igual: la función lo pide con la clave secreta, y Auth no exige CAPTCHA a esos pedidos; si
respondiera "No se pudo enviar el correo", mira **Authentication → Logs** **[confirmar el día del despliegue]**.

**Límites de envío:**

| Dónde | Límite | Cómo se cambia |
|---|---|---|
| Radar (función `admin-usuarios`) | 5 correos por usuario por hora | `ENLACES_POR_HORA` en `reglas.js` |
| Supabase Auth, sin SMTP propio | 2 correos por hora en todo el proyecto, y solo a miembros de la organización de Supabase | No sirve para el equipo: configura el SMTP |
| Supabase Auth, con SMTP propio | 30 correos por hora en todo el proyecto (valor por defecto); 60 segundos entre dos correos a la misma persona | **Authentication → Rate Limits → Rate limit for sending emails**, y el intervalo en SMTP Settings |
| Gmail (el buzón remitente) | Tope diario de envíos por buzón (del orden de 2.000 en Workspace **[confirmar el vigente]**) | No se cambia; sobra para el equipo |

### Pendiente de S22a

- [ ] Si no se hizo: revisar los logs de Vercel de producción desde las 13:09 UTC del 2026-10-14, para saber si hubo
  accesos que no sean del equipo.
