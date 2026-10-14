# S22 — Despliegue en Vercel, cabeceras de seguridad y protección de `main`

**Ola C · P0 · Rama:** `s22-vercel` · **Requiere:** S18 (no hay despliegue antes de tener login) · **Paralelo con:** S19–S21

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S22`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/PRD-fase2-solido-seguro-supabase.md` (§5, §7 y §9) y `docs/slices/S22-vercel-seguridad.md`, y ejecuta el slice S22. Lo que requiera acceso a cuentas (Vercel, dominio, ajustes de GitHub) se deja documentado paso a paso para que lo haga el usuario. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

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
   producción, porque desde ahí la protege el login con Google. Los previews siguen protegidos.
8. **Test E2E de cabeceras** contra `vite preview` con la misma CSP: 0 violaciones en las 8 vistas.

## Criterios de aceptación
- [ ] Un preview de un PR exige autenticación. Producción exige el login de la app.
- [ ] La CSP en modo enforce no rompe ninguna vista (E2E en verde, 0 violaciones reportadas).
- [ ] `docs/despliegue.md` con los pasos exactos para el usuario. La checklist de GitHub está aplicada o pendiente,
      con dueño.
- [ ] Ninguna clave secreta en Vercel ni en el repo.

## Riesgo de conflicto
Bajo: configuración nueva.
