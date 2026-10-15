# Despliegue en Vercel: checklist para el equipo

El Radar se despliega en Vercel desde `main`. Mientras el bundle siga llevando datos personales
(hasta S18), la protección de acceso es lo más importante. Esto lo configura una persona con acceso
al proyecto en Vercel; no se puede hacer desde el repo.

## Qué hace ya el repo (S22a)

- `vercel.json`: cabeceras en todas las rutas (`X-Robots-Tag: noindex, nofollow, noarchive`,
  `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy: no-referrer`,
  `X-Frame-Options: DENY`, `Permissions-Policy` mínima). Sin CSP todavía: va en S22.
- `ignoreCommand`: no se despliega si el commit solo cambia `docs/` o archivos `*.md`.
- `public/robots.txt` con `Disallow: /`. Vite lo copia a `dist/` en el build (desde S12).

## Checklist para el usuario

1. **Protección de despliegue**
   - [ ] Activar la protección de Vercel para **todos** los despliegues, incluido producción, según lo que
     permita el plan (Vercel Authentication o contraseña).
   - [ ] Si el plan no lo permite, quitar el dominio de producción o pausar el proyecto hasta S18.
2. **Logs**
   - [ ] Revisar los logs de Vercel de producción desde las 13:09 UTC del 2026-10-14, para saber si hubo
     accesos que no sean del equipo.
3. **Variables de entorno**
   - [ ] Desde S18: `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en Production y Preview (pasos en
     `docs/supabase.md`, "Variables en Vercel"). Nunca una clave secreta: lo que empieza con `VITE_` va al navegador.
4. **GitHub**
   - [ ] Cada PR genera un preview; los previews deben seguir protegidos.

## Verificación tras mergear

En el preview y en producción:

```
curl -sI <url>
```

Deben aparecer las 6 cabeceras. Y `curl -s <url>/robots.txt` debe devolver `Disallow: /`.
