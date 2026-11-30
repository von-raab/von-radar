# S53 — Base de páginas públicas y enlaces

**Rama:** `s53-base-publica` · **Requiere:** S30

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S53`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/historia/PRD-v3-tipo-lefty.md` y este archivo, y ejecuta el slice S53. Lo del equipo va solo en la versión B.

## Qué hacer
Lo que describe `docs/historia/PRD-v3-tipo-lefty.md`, §2 fila 0, con las reglas de §3.

## Criterios de aceptación
- [ ] Lo descrito funciona en B a 1440 px (y no se rompe a 390); A no cambia. Las páginas públicas, a 390 y 1440 px.
- [ ] Tests unitarios de la lógica pura, pgTAP si hay migración y E2E del flujo.
- [ ] La evidencia de HECHO es `pruebas/s53-*.spec.mjs` en `main`.
- [ ] Sin datos personales en tests, logs ni commits. CI en verde.

## Notas de ejecución

- Migración `20261105161158_enlaces_publicos.sql`: tabla, RLS, `crear_enlace_publico` (invoker), `private.hash_token`,
  `private.validar_enlace`, `private.usar_enlace` (para el máximo de envíos de S55) y la RPC pública de ejemplo
  `enlace_publico_estado(token, tipo)`, que además de `{tipo, valido, vence}` devuelve `motivo` (vencido, revocado,
  agotado, no_existe) para que la página diga qué pasó. Un token de otro tipo responde `no_existe` sin decir el tipo.
- `01_estructura.test.sql`: la regla "no hay security definer en public" pasa a "las security definer de public fijan
  `search_path` vacío y no las ejecuta PUBLIC" (las RPC públicas de S54, S55 y S57 entran sin tocarla).
- supabase-js queda en su propio archivo del build (`supabase-*.js`), compartido por el Radar y `publico.html`.
- Limitantes del PRD §4 siguen: Vercel SSO tapa `/p/...` hasta pasar a "Standard Protection", y la migración se
  aplica a la base real con `npx supabase db push` después de mergear.
