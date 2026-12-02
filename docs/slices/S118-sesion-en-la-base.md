# S118 — La sesión vive en la base: cerrada o vieja, no lee

**Rama:** `s118-sesion-en-la-base` · **Base:** `v5` · **Requiere:** nada (la v5 con S110–S113) · **Tamaño:** M ·
**Toca la base:** sí (una función y el ayudante de los pgTAP; ninguna tabla nueva)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** en el worktree, desde `origin/v5`:
> ```bash
> git fetch origin && git merge-base --is-ancestor origin/v5 HEAD && echo "rama al día"
> git ls-tree -r --name-only origin/v5 docs/slices | grep -q '^docs/slices/S118-' && echo "doc en v5"
> git ls-tree -r --name-only origin/v5 supabase/tests/database | grep -q 'sesion_en_la_base' && echo "YA HECHO"
> ```
> Si falta "rama al día" o "doc en v5", o sale "YA HECHO", detente y reporta.
> Lee `CLAUDE.md`, `docs/PRD-seguridad.md` (§2, puntos 5 y 8; §9, R5 y R6), `docs/arquitectura/acceso-y-sesion.md`,
> `docs/arquitectura/permisos-y-roles.md`, `supabase/migrations/20261110154349_segundo_factor_admins.sql`
> (`private.es_miembro`), `supabase/migrations/20261116125605_mantener_sesion.sql` (`sesion_dias`,
> `limpiar_sesiones_viejas`), `supabase/tests/database/_como.psql` y este archivo, y ejecuta el slice S118.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `security-review`.

## Por qué
Dos huecos con la misma causa: la base no mira la sesión, solo el JWT.
1. **Cerrar una sesión no corta al tiro.** Eliminar a alguien, cambiarle la clave (`private.cerrar_sesiones`, S65) o
   la limpieza diaria (`private.limpiar_sesiones_viejas`, S82) borran su fila de `auth.sessions`, pero su JWT sigue
   sirviendo hasta que vence: hasta 1 h (`docs/operacion.md`, "Valores esperados del panel de Auth").
2. **Una sesión robada no vence.** La sesión de supabase-js vive en `localStorage`; si un XSS (u otro acceso al
   aparato) copia el refresh token, quien lo tiene lo renueva cada hora para siempre: `inactividad_horas` y
   `sesion_dias` los mide el navegador de la víctima, pg_cron solo borra las sesiones que **nadie** usa, y el Time-box
   de Auth es del plan Pro. La CSP y el escape son la primera capa contra el XSS; esta es la segunda.

## Qué hacer
- **Migración** (`npx supabase migration new sesion_en_la_base < /dev/null`): `create or replace function
  private.es_miembro()` con lo de hoy (fila en `miembros` y aal2 si tiene código) **y además** que exista la sesión
  del JWT:
  ```sql
  and exists (
    select 1 from auth.sessions s
    where s.id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
      and s.user_id = (select auth.uid())
      and (s.not_after is null or s.not_after > now())
      and s.created_at > now() - make_interval(days =>
        coalesce((select c.sesion_dias from public.config_equipo c where c.id), 30))
  )
  ```
  Mismo `security definer`, `search_path = ''`, mismos `revoke`/`grant` (`create or replace` los conserva; escríbelos
  igual). Un `session_id` que no es uuid no debe tirar error: envuelve el cast (o compara como texto) y pruébalo.
- El tope es el **mismo `sesion_dias`** de Ajustes → Seguridad (30; 1 a 90), contado desde `created_at`: lo que el
  navegador ya promete ("Pasaron 30 días: vuelve a entrar"), ahora también en la base. Sin columna nueva, sin UI
  nueva (si el dueño responde distinto a la pregunta 2 del PRD, se ajusta aquí).
- **`supabase/tests/database/_como.psql`:** `pruebas.como_sub` crea (o reutiliza) una fila en `auth.sessions` para ese
  usuario y pone su `session_id` en los claims. Los pgTAP que arman claims a mano: búscalos
  (`grep -ln "request.jwt.claims" supabase/tests/database`) y pásalos al ayudante o agrégales la sesión.
- **`scripts/base-local.sh`:** si su imitación de `auth.sessions` no tiene `created_at` o `not_after`, agrégalos
  (mira las columnas reales con `\d auth.sessions` en `supabase start` o en la doc).
- **`private.rol_actual()`** y cualquier otra función que decida acceso sin pasar por `es_miembro()`: revísalas
  (`grep -n "from public.miembros" supabase/migrations/*.sql`) y que todas pasen por el mismo chequeo.
- `node scripts/tipos-de-la-base.mjs` (no debería cambiar nada: es la misma firma).

## Test primero
- `supabase/tests/database/47_sesion_en_la_base.test.sql` (evidencia de HECHO; 45 y 46 ya están en `orden-archivos`):
  - con su sesión, un miembro lee `personas` (> 0 filas) y `es_miembro()` es true;
  - borrada su fila de `auth.sessions` (como hace `cerrar_sesiones`): 0 filas, al tiro, con el mismo JWT;
  - sesión con `created_at` de hace `sesion_dias` + 1 días: 0 filas; con `sesion_dias = 90`, la misma lee;
  - `not_after` vencido: 0 filas; JWT sin `session_id` o con uno que no es uuid: 0 filas y sin error;
  - el `session_id` de otro usuario: 0 filas;
  - un admin con código sigue necesitando aal2 (lo de S76 no se pierde).
- Los pgTAP existentes siguen en verde con el ayudante nuevo (`bash scripts/base-local.sh todo`).

## Cómo verificar
- La lista de "Antes de empujar" de `CLAUDE.md`, más `bash scripts/base-local.sh todo` y
  `BASE_LOCAL=1 npx vitest run`. Los E2E (sesiones reales de Auth) en la CI de la rama.
- `EXPLAIN` de un `select` de `personas` como miembro: la sesión se busca una vez (initplan), no por fila.

## Qué toca la base
- Solo `private.es_miembro()`. **Sección en `docs/salida-v5.md`:** prevuelo de solo lectura (`select count(*) from
  auth.sessions where created_at < now() - interval '30 days'`: cuántas sesiones se cortan el día de la salida, sin
  datos de personas), riesgo (R5 del PRD: quien tenga una sesión de más de 30 días vuelve a entrar), aplicar,
  verificación (`select private.es_miembro()` con una sesión real da true; tras "Salir", false) y vuelta atrás (la
  definición anterior, de `20261110154349_segundo_factor_admins.sql`).

## Docs
- `docs/arquitectura/acceso-y-sesion.md` (la sesión se valida en la base), `docs/operacion.md` (la fila "JWT expiry":
  ya no "a más tardar en una hora", sino al tiro), `docs/runbook.md` ("Qué rotar cuando alguien se va": eliminarlo ya
  corta su acceso), `docs/PRD-seguridad.md` §2 (puntos 5 y 8: "Hecho (S118)").

## Criterios de aceptación
- [ ] Borrar la sesión corta la lectura con el mismo JWT, sin esperar que venza.
- [ ] Una sesión de más de `sesion_dias` días no lee, aunque se siga renovando.
- [ ] Ningún pgTAP, Vitest ni E2E existente cambia de resultado.
- [ ] La evidencia de HECHO es `supabase/tests/database/47_sesion_en_la_base.test.sql` en `origin/v5`.

## Notas de ejecución
