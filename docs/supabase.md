# Supabase del Radar

Cómo está armada la base del Radar y qué tiene que hacer una persona (no un agente) para conectarla al proyecto real.
Lo creó S16. S17 (importador) y S18 (login y capa de datos) agregan sus pasos acá.

## Qué hay en el repo

| Dónde | Qué es |
|---|---|
| `supabase/config.toml` | Configuración del Supabase **local** (puertos, Google, hook de registro). No se aplica sola al proyecto real |
| `supabase/migrations/` | El esquema: tablas, índices, GRANT, RLS, login solo para miembros y bucket `fotos`. Se crean con `npx supabase migration new <nombre>` |
| `supabase/seed.sql` | Datos **sintéticos** para local y CI. Nunca se aplica al proyecto real |
| `supabase/tests/database/` | Pruebas pgTAP de estructura, login y acceso por identidad (`npx supabase test db`) |
| `scripts/supabase-acceso-api.mjs` | Pruebas de punta a punta contra la API local: hook de registro, Data API y Storage |
| `.github/workflows/supabase.yml` | Corre todo lo anterior en GitHub Actions en cada push que toque la base |

La CLI de Supabase es devDependency con versión fijada: siempre `npx supabase …`, nunca una CLI global.

### Probar la base

Este Mac no tiene Docker, así que la base se prueba en GitHub Actions: haz push a tu rama y mira el workflow
`supabase` (`gh run watch`). Levanta un Supabase local, aplica migraciones y seed desde cero (`db reset`), corre pgTAP,
los advisors de seguridad y las pruebas de API.

Con Docker instalado, lo mismo en local:

```bash
cp .env.example .env            # y completa las dos variables de Google (o deja valores de relleno)
npx supabase start
npx supabase db reset           # migraciones + seed
npx supabase test db            # pgTAP
npx supabase db advisors --local --type security
node scripts/supabase-acceso-api.mjs
```

## Modelo y permisos

Todas las tablas viven en `public`, con RLS activa y GRANT explícitos: `anon` no recibe nada, `authenticated` recibe
solo lo que usa la app y `service_role` (la clave secreta del importador) lee y escribe todo. El rol de cada persona
está en `miembros`, nunca en `user_metadata`. Los helpers `private.es_miembro()` y `private.rol_actual()` viven en un
esquema que no se expone en la Data API.

| Tabla | Sin membresía | `equipo` | `admin` |
|---|---|---|---|
| `personas` | nada | lee; da de alta y borra **manuales**; edita `personalidad` y `foto` | igual que equipo |
| `cuentas` | nada | lee; agrega y borra las de personas manuales; edita `audiencia_manual` | igual que equipo |
| `contactos`, `despachos` (datos personales) | nada | lee y escribe | igual que equipo |
| `campanas`, `campana_creadores`, `piezas` | nada | lee y escribe | igual que equipo |
| `propuestas` | nada | lee y escribe todas; al crear, el dueño es quien crea | igual que equipo |
| `ediciones` (historial) | nada | lee y agrega a su nombre; no edita | además borra |
| `config_equipo` (fila única) | nada | lee | lee y edita |
| `actividad` | nada | registra la suya; no lee | lee todo |
| `miembros` | nada | ve su propia fila | gestiona todo (salvo `user_id`, que lo pone la base) |
| Storage `fotos` (privado, ≤ 512 KB, webp/jpeg) | nada | ve, sube, reemplaza y borra en `personas/` | igual que equipo |

Reglas que siguen los próximos slices:

- **Importador (S17):** escribe `personas`, `cuentas`, `contactos`, `campanas`, `campana_creadores`, `piezas`,
  `despachos` y `config_equipo.bench` con la clave secreta. Lo que no tiene columna propia va en la columna `extra`
  (`jsonb`) de cada tabla. El ER va en fracción. Nunca toca `cuentas.audiencia_manual`, `personas.personalidad`,
  `personas.foto`, `ediciones` ni `propuestas`.
- **Concurrencia (S19):** `personas`, `campanas`, `propuestas` y `config_equipo` tienen `version`. Cada cambio real la
  sube sola; guardar con `… where id = X and version = <la leída>` y 0 filas afectadas = alguien guardó antes.
- **Columnas nuevas que edita el equipo:** en `personas`, `cuentas`, `propuestas`, `config_equipo` y `miembros` el
  UPDATE está dado por columna. Una columna editable nueva necesita su `grant update (columna)` en la migración.
- **Tablas nuevas:** en la misma migración, `enable row level security`, los GRANT explícitos y las políticas `to
  authenticated`. Nada se expone solo.

## Pasos para el usuario: conectar el proyecto real

Haz los pasos en este orden. Ningún valor secreto va al chat, a un commit ni a un issue.

### 1. Crear el proyecto en Supabase

1. En [supabase.com/dashboard](https://supabase.com/dashboard), **New project** en la organización de Von Raab.
2. Nombre `von-radar`, región **South America (São Paulo)**. Genera una contraseña de base de datos fuerte y guárdala
   en el gestor de contraseñas: se usa para aplicar las migraciones.
3. Si la pantalla ofrece "Automatically expose new tables", déjala **desmarcada**: las migraciones ya traen sus GRANT.
4. Opcional: un segundo proyecto `von-radar-dev`, misma región, para probar migraciones antes de producción.
5. Anota la **Project URL** (`https://<ref>.supabase.co`) y el **ref**. La URL no es secreta.

### 2. Variable del repo en GitHub

En GitHub, **Settings → Secrets and variables → Actions → Variables → New repository variable**:

- Nombre `VITE_SUPABASE_URL`, valor la Project URL del paso 1.

Es una *variable*, no un *secret*: la URL es pública por diseño. La clave secreta del proyecto **no** va a GitHub.

### 3. Token acotado para la CLI y aplicar las migraciones

1. En el dashboard, **Account → Access Tokens → Generate new token**. Elige un token **acotado** (no el clásico):
   solo el proyecto `von-radar`, con **Project Settings**, **API Keys** y **API Key Secrets** en **Read** (es lo que
   pide `supabase link`). Ponle vencimiento.
2. En tu terminal, desde la raíz del repo (los valores quedan solo en tu sesión):

   ```bash
   export SUPABASE_ACCESS_TOKEN='sbp_…'          # el token del punto 1
   export SUPABASE_DB_PASSWORD='…'               # la contraseña del paso 1
   npx supabase link --project-ref <ref>
   npx supabase db push --dry-run                # muestra qué migraciones aplicaría
   npx supabase db push
   npx supabase db advisors --linked --type security
   ```

   Los advisors deben decir `No issues found` (también se ven en el dashboard, **Advisors → Security Advisor**).
3. **Nunca** uses `db push --include-seed` ni `db reset --linked`: el primero carga los datos sintéticos en
   producción; el segundo borra la base real.

### 4. Agregar al primer admin

El hook de registro no deja entrar a nadie que no esté en `miembros`, así que la primera fila se agrega a mano antes del
primer login. En el dashboard, **SQL Editor**:

```sql
insert into public.miembros (email, rol, nombre)
values ('tu.nombre@vonraab.com', 'admin', 'Tu nombre');
```

Desde ahí, ese admin agrega al resto del equipo (rol `equipo` o `admin`). El correo tiene que ser `@vonraab.com`.

### 5. Cliente OAuth de Google

En [Google Cloud Console](https://console.cloud.google.com/), con la cuenta de Workspace de Von Raab:

1. Crea (o elige) un proyecto de Google Cloud para el Radar.
2. **Google Auth Platform → Audience:** tipo de usuario **Internal**. Así Google ya solo deja entrar a cuentas del
   Workspace `vonraab.com`.
3. **Data Access (Scopes):** `openid`, `.../auth/userinfo.email` y `.../auth/userinfo.profile`.
4. **Clients → Create client → Web application**:
   - **Authorized JavaScript origins:** la URL de producción del Radar en Vercel y, para desarrollo,
     `http://localhost:5173`.
   - **Authorized redirect URIs:** la URL de callback de Supabase, que está en el dashboard en
     **Authentication → Sign In / Providers → Google** y tiene la forma `https://<ref>.supabase.co/auth/v1/callback`.
     Para el Supabase local agrega también `http://127.0.0.1:54321/auth/v1/callback`.
5. Guarda el **Client ID** y el **Client secret**.

### 6. Activar Google y el hook en Supabase

En el dashboard del proyecto `von-radar`:

1. **Authentication → Sign In / Providers → Google:** actívalo y pega el **Client ID** y el **Client secret** del paso 5.
2. En esa misma pantalla:
   - deja activado **Allow new users to sign up** (sin eso, nadie puede entrar por primera vez con Google; la barrera
     es el hook);
   - desactiva el proveedor **Email** y deja desactivados los **anonymous sign-ins**.
3. **Authentication → Hooks → Add hook → Before User Created → Postgres:** esquema `private`, función
   `antes_de_crear_usuario`. Guarda.
4. **Authentication → URL Configuration:** **Site URL** = la URL de producción del Radar. Las URLs de los previews las
   agrega S18.
5. **Integrations → Data API → Settings:** los esquemas expuestos deben ser solo `public` y `graphql_public`. `private`
   nunca se expone.

Para el Supabase local, copia `.env.example` a `.env` y pega ahí el Client ID y el secreto
(`SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` y `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`). `.env` no se versiona.

El parámetro `hd=vonraab.com` del botón de Google (S18) solo preselecciona la cuenta: no es una barrera. Las barreras
son el tipo de usuario Internal en Google y, sobre todo, el hook, que rechaza cualquier correo que no termine en
`@vonraab.com` o que no esté en `miembros`.

### 7. Comprobar

- Con una cuenta `@vonraab.com` que **no** esté en `miembros`, el login con Google debe fallar con "Esta cuenta no tiene
  acceso al Radar".
- Con el admin del paso 4, el login funciona y en **SQL Editor** `select email, user_id from public.miembros;` muestra su
  `user_id` lleno.
