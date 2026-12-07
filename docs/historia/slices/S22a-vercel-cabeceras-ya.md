# S22a — Vercel ya: cabeceras básicas, `noindex` y checklist de protección

**Ola A (urgente) · P0 · Rama:** `s22a-vercel-ya` · **Requiere:** nada · **Paralelo con:** S9

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S22a`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§0 y §7) y `docs/historia/slices/S22a-vercel-cabeceras-ya.md`, y ejecuta el slice S22a. No cambies `index.html`. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Por qué
El Radar se despliega en Vercel desde `main`, y el bundle todavía lleva datos personales. Este slice reduce la
exposición con lo que se puede hacer **sin tocar la app**. La protección real (que nadie sin permiso pueda abrir
producción) es una configuración de Vercel que hace el usuario, y queda documentada aquí.

## Qué hacer
1. **`vercel.json`**, sin build todavía: se sirve `index.html` tal cual.
2. **Cabeceras en todas las rutas:**
   - `X-Robots-Tag: noindex, nofollow, noarchive`;
   - `Strict-Transport-Security: max-age=63072000; includeSubDomains`;
   - `X-Content-Type-Options: nosniff`;
   - `Referrer-Policy: no-referrer`;
   - `X-Frame-Options: DENY`;
   - `Permissions-Policy` mínima (cámara, micrófono y geolocalización desactivados).
   - **Sin CSP todavía:** todo el JS es un script en línea y una CSP estricta rompería la app. Va en S22, después
     de S12–S14.
3. **Sin despliegues por commits de documentación:** `ignoreCommand` en `vercel.json` que salte el build cuando el
   commit solo cambia `docs/` o `*.md`. Así no se crean más copias del bundle con datos.
4. **`public/robots.txt`** (o en la raíz, según cómo sirva Vercel este proyecto) con `Disallow: /`.
5. **`docs/despliegue.md`**, con la checklist para el usuario:
   - **Protección de despliegue:**
     - activar la protección de Vercel para **todos** los despliegues, incluido producción, según lo que permita el
       plan (Vercel Authentication o contraseña);
     - si el plan no lo permite, quitar el dominio de producción o pausar el proyecto hasta S18.
   - **Revisar los logs de Vercel** de producción desde las 13:09 UTC del 2026-10-14, para saber si hubo accesos que
     no sean del equipo.
   - **Variables de entorno:** todavía ninguna; en S18 se agregarán solo URL y publishable key de Supabase.
   - **GitHub:** cada PR genera un preview; los previews deben seguir protegidos.
6. **Test E2E** contra un servidor local que aplique las mismas cabeceras (lee `vercel.json` y reprodúcelas en el
   servidor de pruebas): verifica que las 6 cabeceras están y que la app sigue sin errores de consola.

## Criterios de aceptación
- [ ] Tras mergear, en el preview y en producción, `curl -sI <url>` muestra las 6 cabeceras. Anótalo en el PR.
- [ ] `robots.txt` responde con `Disallow: /`.
- [ ] `docs/despliegue.md` existe con la checklist. `npm test` en verde.

## Riesgo de conflicto
Ninguno: archivos nuevos.
