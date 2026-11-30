# S22 — Despliegue en Vercel, cabeceras de seguridad y protección de `main`

**Ola C · P0 · Rama:** `s22-vercel` · **Requiere:** S18 (no hay despliegue antes de tener login) · **Paralelo con:** S19–S21

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S22`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§5, §7 y §9) y `docs/historia/slices/S22-vercel-seguridad.md`, y ejecuta el slice S22. Lo que requiera acceso a cuentas (Vercel, dominio, ajustes de GitHub) se deja documentado paso a paso para que lo haga el usuario. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Qué hacer
1. **`vercel.json`:** build de Vite, salida `dist/`, rewrites de SPA si hacen falta.
2. **Cabeceras de seguridad:**
   - **CSP:**
     - `default-src 'self'`;
     - `script-src 'self'` (sin `unsafe-eval`, posible tras S13; sin `onclick` en línea, tras S14);
     - `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`;
     - `font-src https://fonts.gstatic.com`;
     - `img-src 'self' data: blob: https://<ref>.supabase.co`;
     - `connect-src 'self' https://<ref>.supabase.co wss://<ref>.supabase.co`;
     - `frame-ancestors 'none'`.
     - Primero `Content-Security-Policy-Report-Only` en previews; enforce cuando los E2E pasen sin violaciones.
   - **Otras cabeceras:**
     - `Strict-Transport-Security`;
     - `X-Content-Type-Options: nosniff`;
     - `Referrer-Policy: strict-origin-when-cross-origin`;
     - `Permissions-Policy` mínima.
3. **Variables de entorno:** en Vercel, solo `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`, por ambiente
   (preview / producción). Documenta en `docs/despliegue.md` cómo configurarlas.
4. **Protección de despliegue:** los previews con autenticación de Vercel. En Supabase Auth, las URL de redirección
   permitidas son solo el dominio de producción y el patrón de previews del proyecto.
5. **GitHub:** protección de `main` (PR obligatorio, CI en verde, sin force-push salvo admin), Dependabot para npm y
   Actions, y secret scanning activo. Lo que requiera permisos de admin queda como checklist en el PR.
6. **El artifact de claude.ai:** en espera (§9.5). No se toca.
7. **Abrir producción:** cuando S18 esté desplegado y verificado, se desactiva la protección de Vercel para
   producción, porque desde ahí la protege el login interno. Los previews siguen protegidos.
8. **Test E2E de cabeceras** contra `vite preview` con la misma CSP: 0 violaciones en las 8 vistas.

## Criterios de aceptación
- [ ] Un preview de un PR exige autenticación. Producción exige el login de la app.
- [ ] La CSP en modo enforce no rompe ninguna vista (E2E en verde, 0 violaciones reportadas).
- [ ] `docs/despliegue.md` con los pasos exactos para el usuario. La checklist de GitHub está aplicada o pendiente,
      con dueño.
- [ ] Ninguna clave secreta en Vercel ni en el repo.

## Riesgo de conflicto
Bajo: configuración nueva.

## Notas de ejecución

- **Enforce y Report-Only por host:** `vercel.json` manda la CSP como `Content-Security-Policy` solo a
  `von-radar.vercel.app` (`has` de host) y la misma política como `Content-Security-Policy-Report-Only` al resto
  (`missing`): los previews y la URL propia de cada despliegue, que son lo que protege Vercel. Así la barra de Vercel
  de los previews no se rompe. El enforce queda puesto ya, porque los E2E de la CSP pasan sin violaciones.
- **Además de las directivas del slice:** `base-uri 'none'`, `form-action 'none'` (los tres formularios de la
  pantalla de entrar se manejan con JS y nunca navegan) y `object-src 'none'`. Solo restringen.
- **`Referrer-Policy` se queda en `no-referrer`** (S22a), más estricta que la `strict-origin-when-cross-origin` de
  este doc: nada de la app necesita el referer, y el PRD (§0) dejó a S22 solo la CSP y la apertura de producción.
- **Sin rewrites de SPA:** el Radar es una sola página en `/`.
- **El E2E (`pruebas/s22-csp.spec.mjs`)** levanta `vite preview` del build de producción con la API de Vite;
  `vite.config.js` le pone las cabeceras de producción con la CSP apuntando al Supabase del build
  (`scripts/cabeceras-vercel.js`). El build de test sigue sin cabeceras: su puente de pruebas es un `eval`. Un `eval`
  escrito dentro de `page.evaluate` no sirve para probar la CSP (DevTools no pasa por ella): se prueba con un script
  del mismo origen. La foto de prueba es de `sintetica_48`, y el test la borra al terminar.
- **Lo de las cuentas quedó en `docs/despliegue.md`**, con dueño. GitHub: el repo es privado y de una cuenta personal
  en GitHub Free. La protección de ramas y los rulesets piden GitHub Pro, y el secret scanning en repos privados es
  para organizaciones con Team o Enterprise. `.github/dependabot.yml` sí quedó en el repo.
