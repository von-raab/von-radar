# S16 — Supabase: esquema, RLS, Storage y pruebas de acceso

**Ola C · P0 · Rama:** `s16-supabase-esquema` · **Requiere:** §9 del PRD respondida (proyecto y roles) · **Paralelo con:** S12–S15

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S16`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§4, §5, §7 y §9), `docs/historia/slices/S16-supabase-esquema-rls.md` y `docs/historia/slices/S19-modelo-del-trabajo-del-equipo.md`, y ejecuta el slice S16. Antes de escribir SQL, revisa `https://supabase.com/changelog.md` y la documentación vigente de RLS, Auth Hooks y Storage. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Qué hacer
1. **Base:**
   - CLI de Supabase como devDependency, con versión fijada (`npx supabase …`).
   - `supabase init` en la raíz.
   - **Modo sin Docker** (decisión del 2026-10-14): este Mac no tiene Docker. Las migraciones, el seed y las pruebas de
     RLS se verifican en un workflow **aparte**, `.github/workflows/supabase.yml`, con `supabase start`,
     `supabase db reset` y `supabase test db`. GitHub Actions trae Docker. Itera haciendo push a tu rama y mirando ese
     workflow (`gh run watch`).
   - No toques `.github/workflows/ci.yml` (es de S12).
   - No hace falta `supabase link`: el proyecto real lo conecta el usuario después, siguiendo `docs/supabase.md`. Cada migración se crea con `supabase migration new <nombre>`; nunca inventes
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
     `config_equipo` (fila única), `actividad`, `miembros` (`email pk`, `user_id` → `auth.users` cuando la persona entra, `rol` ∈
     equipo|admin).
   - **Índices:** en todas las FK y en `usuario_norm`.
   - **Trabajo del equipo:** lee `docs/historia/slices/S19-modelo-del-trabajo-del-equipo.md` y aplica su modelo.
     - `cuentas.audiencia_manual jsonb` va en una columna **aparte** de `cuentas.audiencia`, porque el importador (S17)
       hace upsert sobre `audiencia` y borraría el análisis del equipo.
     - La personalidad y la clasificación de las claves de `localStorage` siguen ese documento.
3. **Autorización:**
   - **Helpers:** `private.rol_actual()` y `private.es_miembro()`, en un esquema **no expuesto**, con
     `set search_path = ''` y la consulta a `miembros` con `auth.uid()`. Si necesitan `security definer` para leer
     `miembros` sin recursión de RLS, que queden en `private`, nunca en `public`.
   - **Políticas:** todas `TO authenticated` + predicado de rol:
     - **Lectura:** cualquier miembro, incluidos `contactos` y `despachos`.
     - **Escritura del trabajo:** cualquier miembro.
     - **`config_equipo` y `miembros`:** solo admin.
     - **`actividad`:** cada uno inserta solo lo suyo; solo admin lee.
     - **UPDATE:** con `USING` + `WITH CHECK`, y cada tabla editable con su política de SELECT.
   - **Login con Google:**
     - Proveedor Google activado.
     - Solo pueden crearse cuentas cuyo email termine en `@vonraab.com` **y** esté en `miembros`. Hazlo con el
       mecanismo vigente, por ejemplo el Auth Hook "before user created", y verifícalo en la documentación.
     - El parámetro `hd` del botón es solo una ayuda de UI, no una barrera de seguridad.
   - **Pasos para el usuario en `docs/supabase.md`** (archivo nuevo; no edites `docs/despliegue.md`, que es de S22a): crear el cliente OAuth en Google Cloud, la URL de callback de
     Supabase y dónde pegar el Client ID y el secreto en el dashboard de Supabase.
4. **Storage:** bucket privado `fotos`.
   - Límite de tamaño (por ejemplo 512 KB) y tipos `image/webp`/`image/jpeg`.
   - Políticas: lectura para miembros; INSERT + SELECT + UPDATE para miembros (el upsert necesita las tres).
5. **Exposición en la Data API:** `GRANT` explícitos solo a `authenticated`, nunca a `anon`, con RLS activa en todas.
6. **Pruebas de RLS** con pgTAP en `supabase/tests/`, corriendo con `supabase test db`.
   - Por cada tabla y cada identidad (anónimo, autenticado sin membresía, `equipo`, `admin`): qué puede leer y escribir.
   - Debe probar que alguien sin membresía no ve **nada** (sobre todo `contactos` y `despachos`), y que `equipo` no
     puede cambiar `miembros` ni `config_equipo`.
7. **`seed.sql` sintético:** ~50 personas inventadas con cuentas, 2 campañas, propuestas y 3 usuarios: uno `equipo`, uno `admin` y uno sin membresía.
   **Cero datos reales.**
8. **Advisors** (`supabase db advisors` o el MCP `get_advisors`) sin alertas de seguridad.
9. **Secretos:** `.env.example` con los nombres, sin valores. `.env` en `.gitignore`.
10. **`docs/supabase.md`**, con los pasos del usuario:
    - crear los proyectos `von-radar` (producción) y, opcional, `von-radar-dev`, región São Paulo;
    - crear la variable de repo `VITE_SUPABASE_URL` en GitHub (Settings → Secrets and variables → Variables);
    - crear un token acotado para la CLI y aplicar las migraciones con `npx supabase db push`;
    - configurar el cliente OAuth de Google.

## Criterios de aceptación
- [ ] El workflow `supabase.yml` en verde en el PR: `supabase db reset` aplica migraciones + seed sin errores.
- [ ] `supabase test db`: todas las pruebas de RLS en verde, cubriendo las 4 identidades × todas las tablas.
- [ ] Advisors sin alertas de seguridad. En `public` no hay ninguna función `security definer`. **Superado desde S53:**
  las RPC públicas son `security definer` a propósito; los avisos esperados están en `docs/runbook.md` §9.
- [ ] Ninguna clave ni dato real en el repo. La CI corre las pruebas de RLS.

## Riesgo de conflicto
Ninguno: crea `supabase/`, `docs/supabase.md` y su propio workflow.

## Notas de ejecución

**2026-10-14 · rama `s16-supabase-esquema`.** Verificado en GitHub Actions (`supabase.yml`): `db reset` aplica las 3
migraciones y el seed; `test db` pasa 251 pruebas pgTAP (estructura, login y 4 identidades × 12 tablas + `fotos`, más
`service_role`); advisors de seguridad sin alertas; 27 pruebas de punta a punta por la API
(`scripts/supabase-acceso-api.mjs`). Una mutación de prueba (lectura de `contactos` con `using (true)`) hizo fallar
justo las 2 pruebas que debían fallar.

Decisiones que toman los slices siguientes como dadas:

- **Hook de registro** `private.antes_de_crear_usuario` (Postgres, `security invoker`): `supabase_auth_admin` recibe
  USAGE en `private`, EXECUTE y SELECT en `miembros` con una política propia. `miembros.user_id` lo llenan dos
  triggers `security definer` en `private` (al crearse el usuario, o al agregar un correo que ya tiene usuario).
- **UPDATE por columna** donde el equipo no debe tocar lo del importador: `personas` (`personalidad`, `foto`),
  `cuentas` (`audiencia_manual`), `propuestas` (sin `owner`), `miembros` (sin `user_id`), `config_equipo` (contenido;
  `updated_by` lo firma la base). El resto de los cambios a una persona va por `ediciones`.
- **`ediciones` es solo de agregar**: el equipo agrega a su nombre; solo un admin borra. `miembros`: cada uno ve su
  fila y el admin todas (PRD §4).
- **Storage:** además de INSERT + SELECT + UPDATE, DELETE para miembros (lo pide "Borrar foto" de S21). Las escrituras
  quedan limitadas a la carpeta `personas/`.
- **Columnas extra** respecto del slice: `extra jsonb` en las tablas que llena el importador, `personas.foto/seg/er/
  comuna/nicho`, `campanas.origen`. `propuestas.estado` ∈ `borrador|enviada|aprobada|descartada`.
- **`version`** solo sube si la fila cambió de verdad: un upsert idempotente de S17 no la mueve.
- **GRANT:** `auto_expose_new_tables = false` en `config.toml` y default privileges revocados en `public`;
  `service_role` recibe GRANT explícito para el importador.
- **Local vs. producción:** en local el proveedor Email queda activo (las pruebas de API se registran por ahí y pasan
  por el hook); en producción `docs/supabase.md` pide desactivarlo. Los usuarios del seed no tienen contraseña.
- La §9 del PRD menciona `docs/despliegue.md` para los pasos de Google; siguiendo este slice, van en `docs/supabase.md`.
