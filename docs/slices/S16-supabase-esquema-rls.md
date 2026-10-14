# S16 — Supabase: esquema, RLS, Storage y pruebas de acceso

**Ola C · P0 · Rama:** `s16-supabase-esquema` · **Requiere:** §9 del PRD respondida (proyecto y roles) · **Paralelo con:** S12–S15

> **Prompt para Conductor:**
> Lee `CLAUDE.md`, `docs/PRD-fase2-solido-seguro-supabase.md` (§4, §5, §7 y §9) y `docs/slices/S16-supabase-esquema-rls.md`, y ejecuta el slice S16. Antes de escribir SQL, revisa `https://supabase.com/changelog.md` y la documentación vigente de RLS, Auth Hooks y Storage. El plan ya está aprobado; no hace falta diseño previo.

## Qué hacer
1. **Base:** `supabase init` en la raíz y `supabase link` al proyecto de la §9. Si la §9 no está respondida, trabaja solo
   en local con `supabase start` y anótalo. Cada migración se crea con `supabase migration new <nombre>`; nunca inventes
   el nombre del archivo.
2. **Tablas** (modelo de la §4 del PRD). Claves y tipos:
   - **`personas`:** `id text pk` (el mismo id de hoy), `usuario_norm`, nombre, tramo, `origen` (`import`|`manual`),
     `version int`, `updated_at`.
   - **`cuentas`:** `persona_id fk`, `red`, `usuario`, `link`, `seg int`, `er numeric` (fracción, no %), `audiencia
     jsonb` (edades, países y ciudades). `unique(red, usuario_norm)`.
   - **`contactos`:** `persona_id pk/fk`, rut, telefono, direccion, email, tarifa. Tabla aparte porque son datos
     personales.
   - **El resto:** `campanas`, `campana_creadores`, `piezas`, `propuestas` (`owner uuid`, `estado`, `brief jsonb`,
     `seleccion jsonb`, `version int`), `ediciones` (`persona_id`, `campo`, `valor`, `autor`, `creado`), `despachos`,
     `config_equipo` (fila única), `actividad`, `miembros` (`user_id pk → auth.users`, `email`, `rol` ∈
     admin|editor|lector).
   - **Índices:** en todas las FK y en `usuario_norm`.
3. **Autorización:**
   - **Helpers:** `private.rol_actual()` y `private.es_miembro()`, en un esquema **no expuesto**, con
     `set search_path = ''` y la consulta a `miembros` con `auth.uid()`. Si necesitan `security definer` para leer
     `miembros` sin recursión de RLS, que queden en `private`, nunca en `public`.
   - **Políticas:** todas `TO authenticated` + predicado de rol:
     - **Lectura:** cualquier miembro, salvo `contactos` y `despachos` (solo admin/editor).
     - **Escritura:** editor/admin.
     - **`config_equipo` y `miembros`:** solo admin.
     - **`actividad`:** cada uno inserta solo lo suyo; solo admin lee.
     - **UPDATE:** con `USING` + `WITH CHECK`, y cada tabla editable con su política de SELECT.
   - **Registro público desactivado.** Si se mantiene el magic link, solo deben poder entrar los correos que estén en
     `miembros`. Usa el mecanismo vigente, por ejemplo el Auth Hook "before user created", verificándolo en la
     documentación.
4. **Storage:** bucket privado `fotos`.
   - Límite de tamaño (por ejemplo 512 KB) y tipos `image/webp`/`image/jpeg`.
   - Políticas: lectura para miembros; INSERT + SELECT + UPDATE para editor/admin (el upsert necesita las tres).
5. **Exposición en la Data API:** `GRANT` explícitos solo a `authenticated`, nunca a `anon`, con RLS activa en todas.
6. **Pruebas de RLS** con pgTAP en `supabase/tests/`, corriendo con `supabase test db`.
   - Por cada tabla y cada rol (anónimo, lector, editor, admin, autenticado sin membresía): qué puede leer y escribir.
   - Debe probar que un UPDATE de otro rol no cambia filas, y que un lector **no** ve `contactos` ni `despachos`.
7. **`seed.sql` sintético:** ~50 personas inventadas con cuentas, 2 campañas, propuestas y 3 usuarios (uno por rol).
   **Cero datos reales.**
8. **Advisors** (`supabase db advisors` o el MCP `get_advisors`) sin alertas de seguridad.
9. **Secretos:** `.env.example` con los nombres, sin valores. `.env` en `.gitignore`. La CI ejecuta `supabase start` +
   `supabase test db`.

## Criterios de aceptación
- [ ] `supabase db reset` aplica migraciones + seed sin errores.
- [ ] `supabase test db`: todas las pruebas de RLS en verde, cubriendo las 5 identidades × todas las tablas.
- [ ] Advisors sin alertas de seguridad. En `public` no hay ninguna función `security definer`.
- [ ] Ninguna clave ni dato real en el repo. La CI corre las pruebas de RLS.

## Riesgo de conflicto
Ninguno con el frontend: solo crea `supabase/` y la CI.
