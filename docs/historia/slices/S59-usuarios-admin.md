# S59 — Gestión de usuarios para el admin

**Rama:** `s59-usuarios-admin` · **Requiere:** S30

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S59`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/historia/PRD-v3-tipo-lefty.md` y este archivo, y ejecuta el slice S59. Lo del equipo va solo en la versión B.

## Qué hacer
Lo que describe `docs/historia/PRD-v3-tipo-lefty.md`, §2 fila 6, con las reglas de §3: la sección "Usuarios" en Ajustes (B,
solo admin) y la Edge Function `admin-usuarios` que crea usuarios, cambia su clave o su rol y los elimina. La clave
es básica por decisión del equipo: 6 caracteres o más, sin caracteres obligatorios (`config.toml`, dashboard y
`src/datos/sesion.js`).

## Criterios de aceptación
- [ ] Lo descrito funciona en B a 1440 px (y no se rompe a 390); A no cambia.
- [ ] Tests unitarios de la lógica pura (reglas y manejador de la función, validación de la pantalla) y E2E del flujo.
- [ ] La evidencia de HECHO es `pruebas/s59-*.spec.mjs` en `main`.
- [ ] La función no se despliega desde el slice: la despliega quien administra Supabase
  (`npx supabase functions deploy admin-usuarios --project-ref <ref>`).
- [ ] Sin datos personales en tests, logs ni commits; ninguna clave en logs. CI en verde.
