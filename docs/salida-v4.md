# Salida de la v4 a producción

El paso a paso para llevar la rama `integracion-v4` a producción el día que GitHub Actions vuelva a funcionar. Está
escrito para alguien que **no estuvo en el proyecto**: cada paso dice quién lo hace, qué comando correr o dónde hacer
clic, cómo saber que salió bien y qué hacer si falla. Se hace **en orden**; no te saltes ninguno. Si un paso falla y su
"Si falla" no lo resuelve, **detente**: el Radar sigue funcionando con la versión de antes mientras no hayas mergeado.

- **Dev:** quien tiene la terminal y las cuentas de GitHub, Supabase y Vercel de la agencia.
- **Admin del Radar:** una persona con rol admin dentro del Radar (entra a https://von-radar.vercel.app).
- **Dueño:** quien decide por la agencia (confirma el paso 16).
- Ninguna clave va a un chat, un correo, un issue, un PR ni un commit: viven en el gestor de claves de la agencia.
- Lo marcado **[confirmar]** no se pudo comprobar desde el repositorio.
- Cuánto toma: unas 2 horas en total. El equipo deja de trabajar solo durante la **ventana** (pasos 8 a 11, unos 15
  minutos).

## Datos fijos

| Qué | Valor |
|---|---|
| Repositorio | `von-raab/von-radar` (privado) |
| Rama que se lleva a producción | `integracion-v4` (= `main` + PR #95, #93, #94, #92 + S79, S80, S81, S82 + los arreglos de bugs del 2026-11-16 + "No aceptó" y "Quitar de la campaña" del 2026-11-17) |
| Etiqueta de vuelta atrás | `antes-de-v4` → commit `308f418` (el `main` de antes de la v4) |
| Proyecto de Supabase | `fxnohhtyhchxvjhpedzd` (Site URL `https://von-radar.vercel.app`) |
| Proyecto de Vercel | `von-radar` (producción: https://von-radar.vercel.app) |
| Migraciones nuevas | 11 (lista en el paso 8) |
| Edge Function que cambia | `admin-usuarios` |
| CLI de Supabase | la del repo, **2.120.0**, siempre con `npx supabase` (nunca una instalada aparte) |
| Issue que se cierra | #89 (lo abrió la vigía del 2026-11-09: producción mandaba a vercel.com por la protección de Vercel; resuelto el 2026-11-12 con Standard Protection. Sigue abierto porque desde el 2026-11-10 Actions está en pausa y la vigía no ha vuelto a correr) |

> **Ojo con la CLI de Supabase 3.0 (PR #98 de Dependabot).** Todos los comandos de este documento son para la CLI 2.x que fija
> el repo (`db push --linked`, `functions deploy … --project-ref <ref>`), igual que `salida-mejoras.md` y `salida-v5.md`.
> **No mergees #98 antes de terminar las tres salidas** (`docs/ESTADO.md`, "Mañana: paso a paso"). Si alguien
> ya lo mergeó: con la CLI 3, `db push` sin `--remote` apunta al Supabase **local**, no a producción; `--project-ref`
> pasa a ser `--remote=<ref>` (con `=`); y los cambios a producción piden confirmación `[y/N]`. Revisa
> `npx supabase --version`: tiene que decir `2.120.0`. Si dice 3.x, detente y vuelve a `integracion-v4` con `npm ci`.

## Resumen

| # | Paso | Quién | Cuándo |
|---|---|---|---|
| 0 | Requisitos, chequeo de la base y revisión del panel (solo lectura) | dev | antes del día y el mismo día |
| 1 | GitHub Actions funciona | dev | antes |
| 2 | Avisar al equipo la ventana | admin del Radar | el día antes y el mismo día |
| 3 | Preparar la prueba de humo (enlace público viejo y casilla de prueba) | admin del Radar | antes |
| 4 | El PR `integracion-v4` → `main` | dev | antes |
| 5 | La CI del PR, toda en verde (también los E2E) | dev | antes |
| 6 | Respaldo de la base **antes** de migrar | dev | antes, el mismo día |
| 7 | Riesgos por migración (prevuelo) | dev | antes |
| 8 | **Ventana:** aplicar las 11 migraciones y verificar | dev | ventana |
| 9 | **Ventana:** desplegar `admin-usuarios` (**nunca antes del 8**) | dev | ventana |
| 10 | **Ventana:** mergear **de inmediato y a mano** (merge commit) y esperar a Vercel | dev | ventana |
| 11 | **Ventana:** configurar el correo de Auth | dev | ventana |
| 12 | Fin de la ventana | admin del Radar | después |
| 13 | Prueba de humo | admin del Radar + dev | después |
| 14 | Código de verificación de cada admin y "Exigir código" | cada admin | después, el mismo día |
| 15 | Vigía y respaldo en verde; cerrar el #89 | dev | después |
| 16 | Borrar los usuarios de prueba con clave débil | admin del Radar, con el dueño | después |
| 17 | PR de Dependabot (#108, #109, #110 y #98) | dev | **después** de la v5 y de `orden-archivos`, nunca antes |
| 18 | Cierre | dev | al final |
| — | [Vuelta atrás general](#vuelta-atrás-general) y [cuándo volver atrás](#cuándo-volver-atrás) | dev | si hace falta |

---

## Antes del día

### 0. Requisitos y chequeo previo

**Quién:** dev.

1. **Un computador con** git, bash, curl y **Node 24** (`node --version`; el repo lo fija en `.nvmrc`). No hace falta
   Docker. No instales nada sin el permiso del dueño del equipo.
2. **El repo, en la rama de la v4** (en una carpeta nueva, para no mezclar con otro trabajo):

   ```bash
   git clone https://github.com/von-raab/von-radar.git radar-salida
   cd radar-salida
   git switch integracion-v4
   npm ci
   npx supabase --version        # tiene que decir 2.120.0 (ver la advertencia de arriba)
   ```

   Todos los comandos de este documento se corren **desde esa carpeta**.
3. **GitHub:** `gh auth login` con una cuenta con permiso de escritura en el repo.
   - Verificar: `gh repo view von-raab/von-radar --json viewerPermission --jq .viewerPermission` dice `ADMIN`,
     `MAINTAIN` o `WRITE`.
4. **Supabase CLI:** `npx supabase login` (abre el navegador; entra con la cuenta de la agencia que administra el
   proyecto) y después:

   ```bash
   npx supabase link --project-ref fxnohhtyhchxvjhpedzd
   ```

   Pide la **contraseña de la base de datos**: está en el gestor de claves de la agencia. Pégala cuando la pida (no la
   pongas en la línea de comandos con `-p`: queda en el historial). Si alguna vez la pide de nuevo, es la misma.
   - Verificar: `npx supabase migration list --linked` muestra una tabla con columnas Local y Remote; las 11
     migraciones del paso 8 tienen la columna Remote vacía y todas las demás tienen las dos.
   - Si falla: "Invalid access token" → `npx supabase login` de nuevo; "password authentication failed" → la clave del
     gestor no es la vigente (la cambió alguien: **Project Settings → Database → Reset database password**, y entonces
     también hay que actualizar el secreto `SUPABASE_DB_URL` de GitHub, o el respaldo del paso 6 falla).
5. **Un token de acceso de Supabase para el script del correo (paso 11):** supabase.com → tu cuenta → **Access
   Tokens → Generate new token**, limitado al proyecto `von-radar`, con los permisos **Auth Config: Read-write** y
   **Project Settings: Read-write** (así lo pide la guía de tokens de Supabase para cambiar la config de Auth) y que
   venza pronto (1 día). Cópialo al gestor de claves; se borra en el paso 18.
6. **La casilla remitente y su contraseña de aplicación** (la casilla de Google Workspace de la agencia que manda los
   correos del Radar, `docs/despliegue.md`, paso 7a):
   - Esa cuenta tiene la verificación en dos pasos activada.
   - **Cuenta de Google → Seguridad → Contraseñas de aplicaciones** → crea una llamada "Radar Supabase" y guarda las
     16 letras en el gestor. Si la opción no aparece, el administrador de Workspace tiene que permitirlas para esa
     casilla **[confirmar]**.
   - El dominio tiene SPF y DKIM en la consola de Workspace (si no, los correos pueden caer en spam).
7. **Accesos de panel:** Supabase (para el **SQL Editor**) y Vercel (proyecto `von-radar`, para volver atrás).
8. **Personas para el día:** un admin del Radar durante todo el proceso; **todos los admins con su teléfono** para el
   paso 14; el dueño disponible para el paso 16.
9. **Chequeo previo de la base (solo lectura).** Supabase → **SQL Editor**, esta consulta tal cual. Córrela antes del
   día y **de nuevo el mismo día, justo antes del paso 6**:

   ```sql
   select
     (select count(*) from supabase_migrations.schema_migrations) migraciones,
     (select max(version) from supabase_migrations.schema_migrations) ultima,
     (select count(*) from auth.mfa_factors where status = 'verified') codigos_activos,
     (select count(*) from public.campanas c where c.created_by is not null and not exists (select 1 from auth.users u where u.id = c.created_by))
     + (select count(*) from public.propuestas p where p.owner is not null and not exists (select 1 from auth.users u where u.id = p.owner)) huerfanos_backfill,
     (select count(*) from cron.job where jobname = 'limpiar-sesiones-viejas') cron_repetido,
     (select count(*) from public.config_equipo) filas_config,
     (select count(*) from public.miembros where rol = 'admin' and user_id is not null) admins_con_cuenta,
     (select count(*) from public.enlaces_publicos where revocado_en is null and expira_en > now()) enlaces_activos,
     has_table_privilege('postgres', 'auth.mfa_factors', 'SELECT') lee_factores,
     (select string_agg(x.n, ' | ') from unnest(array[
       'actividad: cada miembro registra lo suyo', 'campanas: miembros leen', 'campanas: miembros editan',
       'campanas: miembros borran', 'propuestas: miembros leen', 'propuestas: miembros editan',
       'propuestas: miembros borran', 'campana_creadores: miembros leen',
       'campana_creadores: miembros agregan', 'campana_creadores: miembros editan',
       'campana_creadores: miembros borran', 'campana_pasos: miembros leen',
       'campana_pasos: miembros agregan', 'campana_pasos: miembros editan',
       'campana_pasos: miembros borran', 'piezas: miembros leen', 'piezas: miembros agregan',
       'piezas: miembros editan', 'piezas: miembros borran', 'respuestas_formulario: miembros leen',
       'respuestas_formulario: miembros borran', 'enlaces_publicos: miembros leen',
       'enlaces_publicos: revoca quien lo creó o un admin', 'respuestas_cliente: miembros leen',
       'confirmaciones_cliente: miembros leen'
       ]) x(n) where not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.policyname = x.n)) politicas_que_faltan;
   ```

   | Columna | Tiene que dar | Si no |
   |---|---|---|
   | `migraciones` | 27 | Detente: la base no es la que se ensayó en el prevuelo (paso 7) |
   | `ultima` | `20261110140035` | Ídem |
   | `codigos_activos` | 0 | Detente: desde la migración de S76, quien tiene un código activo no ve datos sin confirmarlo, y el Radar viejo no tiene pantalla de código. Averigua de quién es antes de seguir |
   | `huerfanos_backfill` | 0 | **Detente:** el relleno de `responsables` falla por la FK con campañas o propuestas cuyo autor ya no existe. Hay que limpiarlas antes (con quien sepa de la base) |
   | `cron_repetido` | 0 | Detente y revisa **Integrations → Cron**: el job de S82 ya existe |
   | `filas_config` | 1 | Detente |
   | `admins_con_cuenta` | 1 o más | Detente: crea o repara un admin (`docs/runbook.md` §2) |
   | `enlaces_activos` | hoy da 0 | Si da más, lee "Enlaces públicos ya enviados" en el paso 7 |
   | `lee_factores` | `true` | **Detente:** desde S76, `private.es_miembro()` (todas las políticas) lee `auth.mfa_factors`; sin ese permiso nadie vería nada, ni los admins |
   | `politicas_que_faltan` | vacío (`null`) | **Detente:** las migraciones borran esas políticas por nombre, sin `if exists`, y el push se cortaría a mitad de camino (42704). Alguien las cambió en el panel: averigua qué antes de seguir |

10. **Revisión manual del panel (solo lectura; el prevuelo no lo pudo comprobar).** Anota lo que veas:
    - **La versión publicada de `admin-usuarios`:** `npx supabase functions list --project-ref fxnohhtyhchxvjhpedzd`
      (columna VERSION). En el paso 9 tiene que subir.
    - **Authentication → Multi-Factor** (o **Sign In / Providers → Multi-Factor**): **TOTP (App Authenticator)**
      habilitado para inscribir y para verificar. Si no, el paso 14 no funciona: actívalo antes.
    - **Authentication → URL Configuration:** **Site URL** `https://von-radar.vercel.app` (sin barra final) y en
      **Redirect URLs** `https://von-radar.vercel.app/**` (cubre `/crear-clave`).
    - **Authentication → Rate Limits:** el tope de correos (con SMTP propio, unos 30 por hora).
    - **El correo de hoy** (SMTP, plantillas y vencimiento del enlace): `bash scripts/configurar-correo-produccion.sh
      --remitente <casilla remitente>` solo lee y muestra lo que hay y lo que cambiaría (el paso 11 dice cómo darle el
      token); anótalo. **Sin el SMTP, "Crear y enviar correo" responde 503 y deshace el alta:** no rompe nada, pero no
      sirve hasta el paso 11.

### 1. GitHub Actions funciona

**Quién:** dev. Corre un workflow que no cambia nada (solo le pregunta algo a la base para que no se pause):

```bash
gh workflow run supabase-sin-pausas.yml -R von-raab/von-radar --ref main
gh run list -R von-raab/von-radar --workflow supabase-sin-pausas.yml -L 1     # anota el número (databaseId / ID)
gh run watch <id> -R von-raab/von-radar --exit-status
```

- **Verificar:** termina en verde (`completed success`) después de unos segundos de trabajo de verdad.
- **Si falla:** si queda en rojo en segundos con *"The job was not started because recent account payments have
  failed or your spending limit needs to be increased"*, Actions sigue en pausa: GitHub → **Settings → Billing and
  plans** (pago o límite de gasto). No sigas hasta que esto pase. Si falla por otra cosa, mira
  `gh run view <id> -R von-raab/von-radar --log-failed`: Actions ya funciona, y ese problema es aparte
  (`docs/operacion.md`).

### 2. Avisar al equipo la ventana

**Quién:** admin del Radar. Dos mensajes por el canal de siempre del equipo.

**El día antes (o en la mañana), con la hora:**

> Hoy a las HH:MM actualizamos el Radar. Durante unos 15 minutos **no creen usuarios, no creen enlaces para clientes
> ni editen nada** (campañas, propuestas, creadores): lo que se guarde en ese rato puede fallar o chocar. Avisamos
> cuando termine; después **recarguen la página**.
>
> **Importante: cambia lo que ve cada uno.** Desde la actualización, cada persona del equipo ve **solo las campañas y
> propuestas que creó, las que le asignen y las importadas de Lefty**; los admins ven todo. Si trabajas en una campaña
> que creó otra persona, pídele a un admin que te agregue como responsable (vista **Equipo** o el bloque
> **Responsables** de la campaña). También: Estadística, Reportes y el menú Más quedan solo para admins (el equipo
> tiene "Mi cuenta", con el tema claro u oscuro; la audiencia de un creador la abre desde su plantilla, con "Analizar
> audiencia"); en la pantalla de entrar aparece "Mantener mi sesión iniciada en este aparato"; el "Diseño clásico" deja
> de existir (si un navegador lo tenía encendido, abre solo la versión de todos); y los aparatos que entraron hace más
> de 30 días tendrán que volver a iniciar sesión (cada noche, a las 03:40 UTC, se borran las sesiones sin uso).

**Justo antes del paso 8:** "Empezamos: no editen nada hasta el próximo aviso." **En el paso 12:** "Listo, recarguen."

- **Por qué importa Responsabilidades:** la migración `responsables` (paso 8) cambia **al instante** lo que la base
  le muestra a cada usuario `equipo`, incluso con el Radar viejo todavía publicado (que no tiene dónde asignar a
  nadie): quien tenga abierta una campaña que deja de ver recibe un error de permiso al guardar. Por eso se avisa y se
  mergea de inmediato (paso 10). Ver el paso 7 y `docs/runbook.md` §9, "S81".
- **Por qué no crear enlaces:** durante la ventana el Radar viejo dice "Vence a los 30 días" al crear una lista o un
  reporte, pero la base nueva le pone 14 (paso 7).
- **Verificar:** el equipo confirmó que leyó.

### 3. Preparar la prueba de humo

**Quién:** admin del Radar, **antes** de la ventana (con el Radar de siempre).

1. **Un enlace público viejo:** en el Radar, una propuesta de Scouting → **Compartir con el cliente → Crear enlace**
   (o un reporte de campaña con su enlace) → copia el enlace (`https://von-radar.vercel.app/p/lista/…`). Ábrelo en
   una ventana privada: tiene que abrir. Guárdalo en el gestor (es un enlace con acceso: no lo mandes por chat). En el
   paso 13 se comprueba que **sigue abriendo** después de la v4.
2. **Una casilla de prueba:** una dirección `@vonraab.com` **real**, que puedas abrir, que no sea de nadie del equipo
   y que todavía no sea usuario del Radar (por ejemplo, un alias o grupo de Workspace creado para la prueba). El
   usuario del Radar solo acepta letras sin tilde, números, puntos, guiones y guion bajo (sin `+`).

### 4. El PR `integracion-v4` → `main`

**Quién:** dev.

```bash
git fetch origin
git rev-parse origin/main antes-de-v4^{commit}       # las dos líneas tienen que ser iguales (308f418…)
gh pr list -R von-raab/von-radar --head integracion-v4 --base main --state open
```

- Si **no hay** PR, créalo:

  ```bash
  gh pr create -R von-raab/von-radar --base main --head integracion-v4 \
    --title "v4: entrega a la agencia (S76–S82, #92–#95 y arreglos)" --body-file - <<'EOF'
  Lleva integracion-v4 a main: los PR #95, #93, #94 y #92, S79–S82, los arreglos del 2026-11-16 y "No aceptó" / "Quitar" (2026-11-17).
  Trae 11 migraciones y cambios en admin-usuarios: se aplican a producción ANTES del merge.
  Paso a paso, verificación y vuelta atrás: docs/salida-v4.md.
  EOF
  ```

- **Verificar:** `gh pr view <n> -R von-raab/von-radar --json mergeable,baseRefName,headRefName` dice
  `MERGEABLE`, base `main`, head `integracion-v4`. Anota el número del PR (`<n>`) y su último commit:

  ```bash
  HEAD=$(gh pr view <n> -R von-raab/von-radar --json headRefOid --jq .headRefOid); echo "$HEAD"
  ```

- **Si falla:** si `origin/main` ya no es `antes-de-v4` (alguien mergeó algo a `main`, por ejemplo un PR de
  Dependabot), detente: hay que traer ese cambio a `integracion-v4` (`git merge origin/main` en una rama, PR hacia
  `integracion-v4`) y volver al paso 5, y la vuelta atrás del final apunta a otro commit. Si `#98` (CLI 3.0) fue el
  que entró, lee la advertencia de arriba.

### 5. La CI del PR, toda en verde

**Quién:** dev. Mientras Actions estuvo en pausa, las corridas de esta rama quedaron en rojo sin haber partido. Hay que
correrlas de nuevo **completas** (no solo los jobs fallidos) sobre el último commit del PR (si el PR se creó en el
paso 4 con Actions ya funcionando, su CI parte sola: espérala y revisa igual que la de supabase haya corrido):

```bash
gh run list -R von-raab/von-radar --commit "$HEAD" --json databaseId,workflowName,event,conclusion
```

- Para cada corrida de **CI** y de **supabase** de ese commit: `gh run rerun <id> -R von-raab/von-radar` (sin
  `--failed`: así corre el run completo).
- Si **no hay** corrida de CI para ese commit: `gh workflow run ci.yml -R von-raab/von-radar --ref integracion-v4`.
- Si **no hay** corrida de supabase para ese commit (solo corre sola cuando un push toca la base): `gh workflow run
  supabase.yml -R von-raab/von-radar --ref integracion-v4`. Tiene que correr igual: prueba las migraciones, la RLS
  (pgTAP), el importador y el respaldo con restauración.
- Espera cada una: `gh run watch <id> -R von-raab/von-radar --exit-status` (la CI tarda unos 10 minutos).

**Verificar:** `gh pr checks <n> -R von-raab/von-radar` muestra en **pass**: `datos-personales`, `secretos`, `ci` (lint,
unitarios, build y **los E2E de Playwright**, que corren dentro de este job), `Migraciones, seed y RLS`, `Importador
(fixture sintético)` y `Respaldo y restauración`. Nada en rojo ni pendiente.

**Si falla:** `gh run view <id> -R von-raab/von-radar --log-failed`. Los E2E de S76–S82 se escribieron sin poder
correrlos (no había Docker ni Actions): es esperable que alguno falle la primera vez. Se arregla en una rama desde
`integracion-v4` con PR hacia `integracion-v4` y se vuelve a este paso. Un E2E que falla una vez y pasa al repetirlo
puede ser inestable; si falla dos veces, es real. **No se mergea con nada en rojo.**

### 6. Respaldo de la base antes de migrar

**Quién:** dev. **Hoy no existe ningún respaldo de producción**: el respaldo semanal nunca corrió porque Actions estaba
en pausa. Sin respaldo no se toca la base.

```bash
gh workflow run respaldo-semanal.yml -R von-raab/von-radar --ref main
gh run list -R von-raab/von-radar --workflow respaldo-semanal.yml -L 1      # anota el id
gh run watch <id> -R von-raab/von-radar --exit-status
gh api repos/von-raab/von-radar/actions/runs/<id>/artifacts --jq '.artifacts[] | "\(.name) \(.size_in_bytes) bytes"'
```

- **Verificar:** la corrida termina en verde; el paso "Verificar que se descifra (solo conteos)" muestra conteos de
  tablas (incluido `auth.users`); y hay un artefacto `respaldo-<id>` con tamaño distinto de 0. Anota el id: es el
  respaldo de antes de la v4 y se guarda 90 días.
- **Opcional (recomendado):** una copia en el computador, fuera del repo (va cifrada; sin `RESPALDO_CLAVE` no se lee):
  `gh run download <id> -R von-raab/von-radar -n respaldo-<id> -D "$HOME/radar-respaldos"`.
- **Si falla: no sigas.** Faltan secretos → `docs/operacion.md`, "Secretos del respaldo"; la contraseña de la base
  cambió → actualiza `SUPABASE_DB_URL` con `gh secret set SUPABASE_DB_URL -R von-raab/von-radar` (lo pide sin
  mostrarlo; la del Session pooler, `docs/operacion.md`); Supabase pausado → `docs/runbook.md` §4. La frase
  `RESPALDO_CLAVE` tiene que estar en el gestor: sin ella el respaldo no sirve.

### 7. Riesgos por migración (prevuelo)

**Quién:** dev, leerlo entero antes del paso 8. Es el resultado del prevuelo de las 10 primeras migraciones (2026-11-16)
y del de la 11.ª, `no_acepto_y_quitar` (2026-11-17, más abajo).

**Resultado: las 10 primeras aplican sin errores sobre el esquema real y los datos actuales de producción.** Cómo se comprobó:

- **Deriva:** el catálogo de producción contra `main`, unos 640 objetos: idéntico, salvo diferencias inocuas de
  comentarios y espacios, y `rls_auto_enable` de Supabase.
- **Ensayo:** las 10, una por una, sobre datos parecidos a los de producción creados con las funciones viejas.
- **pgTAP** de `integracion-v4` en verde con la base local (`bash scripts/base-local.sh todo`: Postgres 17 con pgTAP y
  la imitación mínima de Supabase de `supabase/tests/imitacion.sql`; ver `docs/supabase.md`, "Probar la base"). Las 2
  aserciones de `pg_cron` instalada quedan ahí en skip porque ese Postgres no trae `pg_cron`; en la CI se comprueban.
- Producción tiene `pg_cron` 1.6.4. Las 11 tienen versión posterior a `20261110140035` (la última aplicada): `db push`
  **no** necesita `--include-all`.

**Prevuelo de `no_acepto_y_quitar` (2026-11-17, solo lectura contra producción, solo conteos):**

- `campana_creadores` hoy: **32 filas, todas de campañas del export (`origen = 'import'`) y todas sin `extra.estado`**
  (27 con `activado`); **0 con `extra.formulario`**. Ninguna queda en "No aceptó" al aplicarla: la migración no toca
  datos, solo funciones y una política.
- `respuestas_formulario`: **0** (ninguna con "no"); enlaces de formulario: **0**; de reporte: **1**; campañas: **3**
  (1 armada en el Radar, sin creadores); piezas con campaña: **0**.
- Lo que la migración reemplaza existe tal cual en producción: el cuerpo de `guardar_estado_creador` es el de
  `20261109165449` (md5 igual), el de `reporte_publico` el de `20261109172821` y el de `enviar_formulario` el de S55
  (`20261105183001`; antes de esta va `formulario_todos_los_ids`, de la misma lista). La política de borrar que cambia
  la crea `responsables` en el mismo `db push` (hoy está la de antes, "miembros borran", que `responsables` saca por
  nombre). `quitar_creador` y `private.campanas_propias` no existen todavía (sin choque de nombres).
- Ensayo (2026-11-17): las 11 en orden con `bash scripts/base-local.sh todo`: 36 archivos de pgTAP, 1245 aserciones,
  0 fallan (2 skip de `pg_cron`), incluido el nuevo `18_no_acepto_y_quitar`. Sin la migración, ese archivo y una
  aserción de `09_formulario_creadores` fallan (lo que confirma que miden el cambio).

**Orden obligatorio:** (1) respaldo, paso 6; (2) `db push`, primero en seco (exactamente las 11) y después de verdad;
(3) verificar; (4) `functions deploy admin-usuarios`, **nunca antes del `db push`**: si la función va primero, no
encuentra la columna nueva de `config_equipo`, se cierra por seguridad y todo admin recibe 403 en Usuarios; (5) mergear
`integracion-v4` a `main` **de inmediato y a mano** (`gh pr merge <n> --merge`), sin esperar el merge automático; (6) lo
demás (correo de Auth, prueba de humo, códigos…).

**Riesgos en la ventana (el Radar viejo contra la base nueva):**

| Migración | Riesgo |
|---|---|
| `responsables` | Apenas se aplica, los miembros `equipo` dejan de ver las campañas y propuestas que no crearon ni tienen asignadas. Hoy eso es 1 campaña, creada por un admin y vacía. El Radar viejo no permite asignar, y si alguien la tiene abierta, guardar falla con "permiso". Por eso se avisa (paso 2) y se mergea de inmediato. Después del deploy, un admin asigna responsables desde **Equipo** |
| `paginas_publicas_acotadas` | El Radar viejo dice "Vence a los 30 días" antes de crear una lista o un reporte, pero la base pone 14. Riesgo bajo: no crear enlaces durante la ventana |
| `segundo_factor_admins` | Sin riesgo: nadie tiene código y la exigencia queda apagada |
| `renovar_enlace`, `formulario_todos_los_ids`, `admin_con_cuenta` (3 admins con cuenta), `mantener_sesion`, `firmas_de_cuentas_borradas` (0 huérfanas), `lista_publica_fundidos`, `cambiar_personalidad` | Sin riesgo |
| `no_acepto_y_quitar` | Sin riesgo. El Radar viejo nunca manda "No aceptó" y no borra filas de `campana_creadores`; si en la ventana un creador responde "no" en un formulario (hoy hay 0 enlaces de formulario), queda en "No aceptó" y el Radar viejo lo muestra como "Invitado", como hasta hoy. Un `equipo` ya no puede borrar creadores de una campaña del export que no tiene a cargo (nadie lo hace desde la app). El reporte público deja de listar a quien no aceptó y no tiene nada medido (hoy hay 0) |

La función nueva contra el Radar viejo es compatible, siempre que vaya después del push.

**Enlaces públicos ya enviados:** siguen abriendo y conservan su vencimiento. Lo que cambia:

- **Reporte:** las recargas dentro de 30 segundos no cuentan como uso; solo los reportes **nuevos** nacen con un tope de
  200 usos.
- **Lista:** más de 60 respuestas por minuto dan error. Si una selección tiene 2 ids de una persona fundida, se ve una
  sola tarjeta.
- Un enlace creado por un miembro `equipo` sobre algo que deja de ver sigue abriendo para el cliente, pero solo un admin
  puede revocarlo o renovarlo.
- Hoy hay 0 casos de todo esto.

**S82 (no es un error):** desde el despliegue, los aparatos que entraron hace más de 30 días tienen que volver a iniciar
sesión, y el job diario de las 03:40 UTC borra las sesiones sin uso. Va en el aviso al equipo (paso 2).

**Vuelta atrás:** un rollback de Vercel **no** deshace `responsables` ni las demás migraciones; para eso hace falta una
migración inversa o el respaldo ([vuelta atrás general](#vuelta-atrás-general)).

**No comprobado por el prevuelo** (por eso está la revisión manual del paso 0.10): la versión publicada hoy de
`admin-usuarios`, y la configuración de Auth (MFA TOTP encendido para inscribir y verificar, SMTP y plantillas,
vencimiento del enlace 86400, tope de correos de unos 30 por hora, Site URL y una Redirect URL que cubra
`/crear-clave`).

---

## La ventana (unos 15 minutos)

Manda el mensaje "Empezamos" del paso 2. Desde el paso 8 hasta el 10, el Radar publicado es el **viejo** sobre la base
**nueva**: está pensado para que funcione (por eso la base va antes que el merge, `docs/runbook.md` §9), pero no se
crean usuarios ni se edita, y el merge se hace apenas termine el paso 9.

### 8. Aplicar las 11 migraciones

**Quién:** dev.

```bash
npx supabase db push --linked --dry-run
```

**Tiene que listar exactamente estas 11, en este orden** (y ninguna otra):

```
20261110154349_segundo_factor_admins.sql
20261112145825_paginas_publicas_acotadas.sql
20261112150107_renovar_enlace.sql
20261112180005_formulario_todos_los_ids.sql
20261112180006_admin_con_cuenta.sql
20261116124433_responsables.sql
20261116125605_mantener_sesion.sql
20261116170054_firmas_de_cuentas_borradas.sql
20261116170103_lista_publica_fundidos.sql
20261116170452_cambiar_personalidad.sql
20261117130347_no_acepto_y_quitar.sql
```

- Si lista **alguna más**, si lista **menos**, o si la CLI dice *"Found local migration files to be inserted before
  the last migration on remote database"*: **detente**. La base no es la que se ensayó (el chequeo del paso 0.9 tenía
  que dar 27 migraciones, la última `20261110140035`). Compara con `npx supabase migration list --linked`. No uses
  `--include-all` ni `npx supabase migration repair`: el prevuelo comprobó que no hacen falta.

Si la lista es exacta:

```bash
npx supabase db push --linked          # confirma si lo pregunta; si pide la clave de la base, la del gestor
```

**Verificar:**

1. `npx supabase migration list --linked`: las 11 tienen Local y Remote.
2. Supabase → **SQL Editor**, una por una:

   | Consulta | Tiene que dar |
   |---|---|
   | `select count(*) from supabase_migrations.schema_migrations;` | `38` |
   | `select count(*) from public.responsables;` | `1` hoy (el relleno: una fila por campaña o propuesta creada en el Radar con autor; hoy hay una) |
   | `select jobname, schedule from cron.job order by 1;` | 2 jobs: `limpiar-errores-cliente` (`30 3 * * *`) y `limpiar-sesiones-viejas` (`40 3 * * *`) |
   | `select exigir_codigo_admins, inactividad_horas, sesion_dias from public.config_equipo;` | `false`, `12` y `30` (S76 deja la exigencia apagada a propósito) |
   | `select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'responsables';` | una fila |
   | `select tablename, policyname from pg_policies where tablename in ('campanas','propuestas') order by 1, 2;` | las políticas de S81 (`responsables`), sin las de "miembros leen/editan" de antes |
   | `select proname, prosecdef from pg_proc where proname = 'cambiar_personalidad';` | una fila, `prosecdef` = `false` |
   | `select proname, prosecdef from pg_proc where proname = 'quitar_creador';` | una fila, `prosecdef` = `false` |
   | `select policyname from pg_policies where tablename = 'campana_creadores' and cmd = 'DELETE';` | una fila: `campana_creadores: quien la creó o la tiene a cargo (borrar)` |
   | `select count(*) from public.campana_creadores where extra ->> 'estado' = 'rechazo';` | `0` (la migración no cambia datos) |

   Si después el Radar muestra un error con **PGRST202** (no encuentra una función de la base), en el SQL Editor:
   `notify pgrst, 'reload schema';` y recarga.

**Si falla:** la salida dice en qué migración se detuvo; `npx supabase migration list --linked` dice cuáles quedaron
aplicadas (columna Remote). No la vuelvas a correr a ciegas ni edites el historial. **No sigas al paso 9 ni mergees**:
el Radar viejo sigue funcionando. Revisa el paso 7 y decide entre corregir con una migración nueva (PR hacia
`integracion-v4`, CI, y volver a este paso) o la [vuelta atrás general](#vuelta-atrás-general). Si el problema es que el
equipo ve menos campañas que antes, eso es lo esperado (S81, paso 2).

### 9. Desplegar la función `admin-usuarios`

**Quién:** dev. **Solo después del paso 8 verificado.** Si la función nueva llega antes que las migraciones, no
encuentra la columna nueva de `config_equipo`, se cierra por seguridad y todo admin recibe 403 en **Usuarios**.

```bash
npx supabase functions deploy admin-usuarios --project-ref fxnohhtyhchxvjhpedzd
```

Si se queja de que no hay Docker, agrega `--use-api` (arma la función en Supabase, sin Docker).

- **Verificar:** `npx supabase functions list --project-ref fxnohhtyhchxvjhpedzd` muestra `admin-usuarios` en
  `ACTIVE`, con la versión una más alta que antes y la fecha de recién.
- **Si falla:** si el deploy no terminó, la versión anterior sigue activa: corrígelo y repítelo. Si se desplegó pero
  **Ajustes y fórmulas → Usuarios** deja de cargar en el Radar, vuelve a la función de antes (desde la carpeta del
  repo, sin cambiar de rama):

  ```bash
  git worktree add ../radar-antes antes-de-v4
  npx supabase functions deploy admin-usuarios --project-ref fxnohhtyhchxvjhpedzd --workdir ../radar-antes
  ```

### 10. Mergear y esperar a Vercel

**Quién:** dev, **de inmediato** después del paso 9 y **a mano**: no esperes al merge automático (cada minuto con el
Radar viejo sobre la base nueva es un minuto en que el equipo no puede asignar responsables). **Merge commit, nunca
squash ni rebase:** así los PR #92 a #95 quedan marcados como mergeados solos (sus commits ya están en
`integracion-v4`) y se conserva la historia de cada slice.

Antes de mergear, en Vercel → `von-radar` → **Deployments**, anota cuál es el despliegue de **Production** de ahora
(su commit): es al que se vuelve si hace falta. Después:

```bash
gh pr edit <n> -R von-raab/von-radar --add-label migraciones-aplicadas     # deja constancia de que la base ya está
gh pr merge <n> -R von-raab/von-radar --merge --match-head-commit "$HEAD"
```

No le pongas `automerge` y no borres la rama `integracion-v4`.

**Verificar:**

1. `gh pr view <n> -R von-raab/von-radar --json state,mergeCommit --jq '.state + " " + .mergeCommit.oid'` → `MERGED` y
   el commit del merge (anótalo: es el que se revierte si hay que volver atrás).
2. `for n in 92 93 94 95; do gh pr view $n -R von-raab/von-radar --json number,state --jq '"#\(.number) \(.state)"'; done`
   → los cuatro `MERGED`.
3. Vercel → proyecto `von-radar` → **Deployments**: el despliegue de **Production** de ese commit en **Ready** (unos
   2 o 3 minutos).
4. Desde la terminal:

   ```bash
   curl -sI https://von-radar.vercel.app | head -1                                   # HTTP/2 200
   curl -s https://von-radar.vercel.app/crear-clave | grep -c 'Crea tu contraseña'    # 1 o más: ya está la v4
   ```

5. La CI de `main`: `gh run list -R von-raab/von-radar --branch main -L 4` → `CI` y `supabase` en verde (pueden tardar
   unos minutos más; no bloquean el paso 11).

**Si falla:** el merge rechazado por `--match-head-commit` → llegó un commit nuevo al PR: vuelve al paso 5 con ese
commit (la ventana se alarga: avísale al equipo; la base ya está migrada y el Radar viejo sigue andando). El build de
Vercel en rojo → producción sigue con el despliegue anterior (el Radar viejo sobre la base nueva, como entre los pasos
8 y 10); mira el log del build en Vercel y corrige con un PR. Si no se puede corregir pronto, sigue la
[vuelta atrás general](#vuelta-atrás-general).

### 11. Configurar el correo de Auth

**Quién:** dev. **Recién ahora**, con la v4 publicada: la plantilla de recuperación (y la de invitación) apunta a
`/crear-clave`, que no existía en el Radar viejo. El script hace por la Management API lo mismo que
`docs/despliegue.md`, paso 7 b–d: SMTP de Gmail con la casilla remitente, las plantillas y asuntos del repo y el enlace de
24 horas (86400 s). No toca nada más de Auth.

```bash
read -rs SUPABASE_ACCESS_TOKEN; export SUPABASE_ACCESS_TOKEN      # pega el token del paso 0.5 (no se ve) y Enter
bash scripts/configurar-correo-produccion.sh --remitente <casilla remitente>
```

Eso **solo simula**: lee la config, comprueba que `site_url` sea `https://von-radar.vercel.app` (si no, se detiene y
dice qué corregir) y muestra cada cambio (las plantillas por largo y huella) sin ningún secreto. Si se ve bien:

```bash
bash scripts/configurar-correo-produccion.sh --remitente <casilla remitente> --aplicar
```

Pide escribir `APLICAR`, guarda una copia de la config de correo de antes **sin secretos** en `~/radar-respaldos/`
(imprime la ruta: anótala), pide la contraseña de aplicación (16 letras, se pueden pegar con espacios; no se ve),
aplica y vuelve a leer.

- **Verificar:** la salida termina con `ok` en los 10 campos y "Listo". En Supabase → **Authentication → Emails**:
  **SMTP Settings** activado con `smtp.gmail.com`, y en **Templates**, "Invite user" y "Reset password" con los asuntos
  del Radar.
- **Si falla:** 401 → el token venció o está mal copiado; 403 → al token le faltan los permisos del paso 0.5; un
  `DISTINTO` → vuelve atrás con `bash scripts/configurar-correo-produccion.sh --restaurar <ruta de la copia>` (no toca
  la contraseña SMTP) y revisa en el panel. Si el script no se puede usar, se hace a mano en el panel
  (`docs/despliegue.md`, paso 7 b–d). Mientras tanto, crear usuarios funciona con **Sin correo: definir una
  contraseña ahora**.

### 12. Fin de la ventana

**Quién:** admin del Radar. Manda "Listo, recarguen" (paso 2). El equipo puede volver a trabajar.

---

## Después de la ventana

### 13. Prueba de humo

**Quién:** admin del Radar, con el dev al lado. En una **ventana privada** del navegador:

1. **La pantalla de entrar** muestra la casilla **Mantener mi sesión iniciada en este aparato**, marcada.
2. **Admin:** entra. La barra tiene **Estadística** y **Reportes**, y el menú se llama **Más** (Ajustes, Auditoría,
   Eficiencia…). En **Ajustes y fórmulas → Seguridad**: "Exigir código a los admins" apagado y "Pedir la contraseña de
   nuevo después de estos días" en 30. **Ajustes y fórmulas** ya no trae el interruptor **Diseño clásico**.
3. **Crear el usuario de prueba:** **Ajustes y fórmulas → Usuarios** → usuario = la casilla del paso 3, un nombre, rol
   **equipo** → **Crear y enviar correo**. Llega "Crea tu contraseña del Radar Von Raab" de **Radar Von Raab** (revisa
   spam). **Crear mi contraseña** abre `https://von-radar.vercel.app/crear-clave?…`; crea una contraseña (6 o más) →
   **Entrar al Radar** → entra.
4. **El equipo no ve lo de admin:** con el usuario de prueba (en otra ventana privada), la barra **no** tiene
   Estadística, Reportes ni Audiencia, y el menú se llama **Mi cuenta** (trae **Tema**, sin Efectos de sonido ni
   Entrada al abrir). En **Creadores**, la plantilla de cualquier creador sí trae **Analizar audiencia** y abre su
   informe.
5. **Responsabilidades:** el admin abre una campaña → bloque **Responsables** → agrega al usuario de prueba. Al usuario
   de prueba le aparece "Te asignaron a «…»" y la campaña en "Tus campañas". El admin lo quita → "Ya no eres
   responsable de «…»". Pídele también a una persona real del equipo que recargue y confirme que ve sus campañas.
6. **El enlace para una contraseña nueva:** el admin, en la fila del usuario de prueba → **Enviar enlace**. Llega "Tu
   enlace para crear una contraseña nueva del Radar Von Raab"; crear la contraseña y entrar de nuevo.
7. **Mantener la sesión:** con la casilla marcada, cierra el navegador entero y ábrelo: sigue adentro. Con la casilla
   desmarcada, al cerrar la ventana vuelve a pedir la clave.
8. **Un enlace público viejo:** abre en una ventana privada el enlace guardado en el paso 3: tiene que abrir igual que
   antes.
9. **Auditoría → Acciones de admin** muestra la creación, el envío del enlace y los cambios de responsables.
10. **Borrar el usuario de prueba:** **Usuarios → Eliminar → Sí, eliminar**. Ya no aparece en la lista.

- **Si falla:** el correo no llega → spam; "El correo no está configurado en Supabase (falta el SMTP)" → el paso 11 no
  quedó; "No se pudo enviar el correo" → Supabase → **Authentication → Logs** (busca `smtp`) y la contraseña de
  aplicación (`docs/runbook.md` §2, "El correo de bienvenida"). El enlace abre en otra dirección → el Site URL
  (`docs/despliegue.md`, paso 2). Lo demás: [cuándo volver atrás](#cuándo-volver-atrás).

### 14. Código de verificación de cada admin y "Exigir código"

**Quién:** cada admin, con su teléfono, **el mismo día**. Hasta que cada uno active el suyo, cualquiera con su
contraseña podría activar uno en su lugar (`docs/runbook.md` §2).

1. Cada admin: **Más → Código y sesiones → Activar código** → escanea el QR con una app de códigos (Google Authenticator,
   1Password, Authy…) → escribe el código de 6 números.
   - Verificar: en **Usuarios**, su fila dice **Con código**.
2. Cuando **todos** los admins lo tengan: un admin → **Ajustes y fórmulas → Seguridad → Exigir código a los admins** →
   encendido → guardar.
   - Verificar: un admin sale y vuelve a entrar: después de la clave le pide el código. En el SQL Editor,
     `select exigir_codigo_admins from public.config_equipo;` → `true`.
3. **No** le actives código al usuario de la vigía (`VIGIA_USUARIO`): tiene que seguir siendo `equipo` y sin código.

- **Si falla:** un admin quedó afuera → otro admin, en su fila, **Quitar código**; si no queda ningún admin que pueda
  entrar, el SQL de `docs/runbook.md` §2, "El único admin perdió el teléfono con su código" (incluye cómo apagar la
  exigencia).

### 15. Vigía y respaldo en verde; cerrar el #89

**Quién:** dev.

```bash
gh workflow run vigilancia-produccion.yml -R von-raab/von-radar --ref main
gh workflow run respaldo-semanal.yml -R von-raab/von-radar --ref main          # el respaldo de después de la v4
gh run list -R von-raab/von-radar -L 3                                         # anota los dos id
gh run watch <id de la vigía> -R von-raab/von-radar --exit-status
gh run watch <id del respaldo> -R von-raab/von-radar --exit-status
```

- **Verificar:** los dos en verde. La vigía de la v4 recorre lo que ve el equipo (Creadores, Campañas, Clientes,
  Scouting y Home): desde S79 Estadística y Reportes son solo de admin. Entonces:

  ```bash
  gh issue close 89 -R von-raab/von-radar -c "La vigía corrió en verde después de desplegar la v4 (corrida <id>)."
  ```

- **Si falla:** la vigía abre o comenta un issue `vigia` con la pantalla y el error (`docs/runbook.md` §7). Si dice
  "no se pudo abrir desde el menú" en Estadística o Reportes, la vigía publicada es la de antes de la v4: revisa que
  el merge del paso 10 esté en `main`. El respaldo: como en el paso 6.

### 16. Borrar los usuarios de prueba con clave débil

**Quién:** admin del Radar, **con la confirmación del dueño**. Hay usuarios de prueba creados durante el desarrollo con
claves débiles. El dueño dice cuáles (sus nombres no se escriben en el repo ni en issues).

- **Ajustes y fórmulas → Usuarios** → en cada uno, **Eliminar → Sí, eliminar**.
- **Nunca** el usuario de la vigía (`VIGIA_USUARIO`, `docs/runbook.md` §7) ni el último admin (la base no lo deja).
- **Verificar:** ya no aparecen en la lista; **Auditoría → Acciones de admin** registra cada eliminación.

### 17. PR de Dependabot (#108, #109, #110 y #98)

**Quién:** dev. **No es parte de esta salida:** van después de la v5 y de `orden-archivos` (`docs/ESTADO.md`, "Mañana:
paso a paso", paso 5), para que `main` siga contenida en `mejoras` y en `v5` hasta sus salidas. Con `main` ya al día,
Dependabot rehace sus PR solo; si no, comenta `@dependabot rebase` en el PR. Ninguno trae migraciones: de a uno, con la
CI en verde, etiqueta `automerge` (o `gh pr merge <n> --merge`). #96 y #97 se cerraron: los reemplazaron #108 y #109.

| PR | Qué | Qué hacer |
|---|---|---|
| #108 | Playwright 1.65.1, ESLint 10.15, Vite 8.3.8 y Vitest 5.1 (grupo de desarrollo) | Mergear con su propio `package-lock.json`, con la CI en verde |
| #109 | supabase-js 2.119.2 | Mergear. Cambia el orden de `signOut` (avisa `SIGNED_OUT` antes de llamar a `/logout`); en `integracion-v4` se ajusta con una bandera `saliendo` en `src/arranque.js` para que la recarga no corte el `/logout`. Que la CI pase con ese ajuste ya en `main` |
| #110 | read-excel-file 9.3.20 (lo usa el importador desde el Radar) | Mergear, con la CI en verde |
| #98 | CLI de Supabase 3.0.0 (versión mayor) | **En espera.** Antes, leer sus notas de versión. Se mergea solo junto con un PR de adaptación, que se evalúa aparte: `--remote` en `docs/runbook.md`, `docs/supabase.md`, `docs/operacion.md`, `docs/despliegue.md` y `merge-automatico.yml`; `--local` fuera en `supabase.yml` (líneas 71 y 74); `enable_signup` → `enabled` en `supabase/config.toml` (líneas 235 y 283). Antes, correr la CI con Docker. Ver también la advertencia del principio |

Todos tocan `package.json` y el lock (y `mejoras` agregó `typescript`): al mergear uno, Dependabot rehace los otros
solo.

### 18. Cierre

**Quién:** dev.

1. **Tokens:** borra el token del paso 0.5 (supabase.com → **Access Tokens**) y, si el computador no es tuyo,
   `npx supabase logout` y `gh auth logout`. Cierra la terminal donde exportaste `SUPABASE_ACCESS_TOKEN`.
2. **La copia del correo** (`~/radar-respaldos/auth-correo-…json`) y el respaldo descargado: guárdalos unas semanas,
   hasta que la v4 lleve un tiempo andando sin problemas; después se pueden borrar.
3. **Documentos al día** (anótalo para el PR de docs del final, después de la v5: `docs/ESTADO.md`, paso a paso; un PR
   de docs a `main` entre salidas obliga a traerlo a `mejoras` y a `v5`): `docs/despliegue.md` checklist, filas 7 y 9 → hecho, con la fecha;
   `docs/runbook.md` §6 (ya hay respaldo), §7 (#89 cerrado) y anexo A, pasos 1 y 2 (las migraciones y la función ya
   están al día); `docs/PRD-v4-entrega.md` §7 y `docs/ESTADO.md`: la v4 está en producción.
4. Avísale al equipo y al dueño que terminó.

---

## Cuándo volver atrás

Decídelo antes de empezar, no durante. Vuelve atrás (o detente) si:

| Señal | Qué hacer |
|---|---|
| El paso 5 o el 6 no quedan en verde | No empieces la ventana. No hay nada que deshacer |
| El paso 8 falla a mitad | No mergees. El Radar viejo sigue andando. Paso 7 y "La base", abajo |
| Después del paso 10, el Radar no carga para nadie (pantalla en blanco, "El Radar no está respondiendo") y no se arregla en 10 minutos | "El frontend", abajo |
| Nadie puede entrar o **Usuarios** no carga después del paso 10 | `docs/runbook.md` §3; si es la v4, "El frontend" y "La función" |
| El equipo ve campañas ajenas o no ve las suyas (no por asignar) | "La base": es la RLS de `responsables` |
| Los correos no salen o salen mal | No es motivo para volver atrás el Radar: `--restaurar` del paso 11 o arreglarlo en el panel; mientras, "Sin correo: definir una contraseña ahora" |
| Un admin quedó afuera por el código | Paso 14, "Si falla" |

## Vuelta atrás general

**El punto de partida es la etiqueta `antes-de-v4`** (commit `308f418`, el `main` de antes de la v4). Ojo: **la base no
tiene "down"**. Volver atrás el Radar no deshace las migraciones.

**El frontend (Vercel).** Antes, si algún admin o alguien del equipo ya activó su código (paso 14), en el SQL Editor:
`update public.config_equipo set exigir_codigo_admins = false where id;` y borra sus códigos
(`delete from auth.mfa_factors where user_id in (select user_id from public.miembros);`). El Radar de antes no tiene
pantalla de código, y la base no le muestra datos a quien tiene un código sin confirmarlo: esas personas quedarían sin
ver nada. Lo vuelven a activar cuando la v4 vuelva a estar publicada. Después:

1. Vercel → `von-radar` → **Deployments** → el despliegue de Production que anotaste en el paso 10 (el que estaba
   publicado antes del merge) → **⋯ → Instant Rollback** → **Confirm Rollback**. En el plan Hobby solo se puede volver
   al despliegue de producción inmediatamente anterior; con Pro, a cualquiera que haya estado en producción.
2. Verificar en una ventana privada: `curl -s https://von-radar.vercel.app/crear-clave | grep -c 'Crea tu contraseña'`
   da `0` y el Radar abre.
3. Mientras dure, **Vercel no publica los merges nuevos de `main`**. Arregla de fondo con un PR (por ejemplo,
   `git revert -m 1 <commit del merge>` en una rama nueva) y, cuando esté en `main`, en Vercel → la tarjeta de
   Production → **Manage** → elige el despliegue nuevo → **Confirm** (eso deshace la vuelta atrás).

**La función.** Desde la carpeta del repo: `git worktree add ../radar-antes antes-de-v4` y
`npx supabase functions deploy admin-usuarios --project-ref fxnohhtyhchxvjhpedzd --workdir ../radar-antes`.

**El correo de Auth.** `bash scripts/configurar-correo-produccion.sh --restaurar <copia del paso 11>` vuelve las
plantillas, los asuntos, el SMTP y el vencimiento a lo de antes (la contraseña SMTP no se guarda: si hay que apagar el
SMTP propio, **Authentication → Emails → SMTP Settings → Enable custom SMTP** apagado). Volver a las plantillas de
antes con el Radar de la v4 publicado deja los correos apuntando a Supabase en vez de a `/crear-clave`.

**La base.** Las migraciones ya aplicadas no se deshacen solas. Dos caminos, en este orden de preferencia:

1. **Corregir hacia adelante:** una migración nueva (`npx supabase migration new <nombre>`) que deshaga lo que molesta,
   por PR, con CI, y aplicada como en el paso 8. Por ejemplo, para que el equipo vuelva a ver todo hace falta reponer
   las políticas "miembros leen / editan" de antes, que están en las migraciones de S16, S32, S53, S54 y S55
   (`docs/runbook.md` §9, "S81").
2. **Restaurar el respaldo del paso 6**, siempre en un proyecto de Supabase **nuevo**, nunca encima del que está en uso
   (`docs/runbook.md` §6 y `docs/operacion.md`, "Restaurar un respaldo"). Se pierde todo lo escrito después del
   respaldo, y hay que cambiar las variables de Vercel y de GitHub, las URLs de Auth y desplegar la función en el
   proyecto nuevo. Es el último recurso.

Nunca: `npx supabase db reset --linked`, `db push --include-seed`, `npx supabase config push` (pisaría la config de Auth
de producción con la del Supabase local) ni editar a mano el historial de migraciones.
