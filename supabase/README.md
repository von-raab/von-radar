# `supabase/`

La base del Radar como código: el esquema, sus reglas y sus pruebas, las Edge Functions y los correos de Auth.
Lo aplica a producción la CLI de Supabase, nunca la app.

## Qué hay aquí

- [`migrations/`](migrations/README.md): el esquema, la RLS, las RPC y los triggers, en orden.
- [`functions/`](functions/README.md): las Edge Functions (`admin-usuarios` y `captura`, apagada).
- `tests/`: los pgTAP (`tests/database/*.test.sql`, uno por tema con su número) y `imitacion.sql`, lo mínimo de
  Supabase para probarlos en un Postgres local sin Docker.
- `templates/`: los correos de Auth (invitación, recuperación y el Magic Link sin enlace).
- `seed.sql`: datos **sintéticos** para el Supabase local y los E2E. `config.toml`: el proyecto local y Auth.

## Qué NO va aquí

- Datos reales: ni en `seed.sql` ni en un pgTAP. Los datos se cargan con el [`importador/`](../importador/README.md).
- Código del navegador: lo que habla con la base desde la app va en [`src/datos/`](../src/datos/README.md).
- Claves: los secretos de las funciones viven en Supabase, nunca en el repo ni en `config.toml`.

## Más

- La carpeta y los permisos: [permisos-y-roles.md](../docs/arquitectura/permisos-y-roles.md); el modelo, el proyecto
  real y el importador: [docs/supabase.md](../docs/supabase.md).
- Probar sin Docker: `bash scripts/base-local.sh todo` ([pruebas.md](../docs/arquitectura/pruebas.md), "La base, en
  local"). En la CI: `.github/workflows/supabase.yml`.
- Producción, solo lectura desde el MCP: [CLAUDE.md](../CLAUDE.md), "Producción, solo lectura".
