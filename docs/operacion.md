# Operación del Radar: workflows programados, merge automático y valores esperados (S49–S52, S69, S74, S78)

Cuatro workflows de GitHub Actions que cuidan el Radar solos. Ninguno sube datos personales sin cifrar, ni trazas, ni
capturas. **Si falta un secreto o una variable, el workflow termina en ROJO** (S69) con un `::error` que dice cuáles
faltan, y no hace nada más. Antes terminaba en verde con un aviso: un respaldo que no existe o una vigía que no vigila
no pueden verse como un día sin problemas. Una corrida programada en rojo le llega por correo a quien tenga activadas
las notificaciones de Actions en GitHub.

| Workflow | Cuándo | Qué hace | Qué necesita |
|---|---|---|---|
| `supabase-sin-pausas.yml` (S49) | lunes y jueves 12:00 UTC (S69) | Una consulta liviana a la base con la clave pública, para que Supabase no pause el proyecto por inactividad | variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` |
| `respaldo-semanal.yml` (S50) | domingo 06:00 UTC | `pg_dump` (Postgres 17) de los esquemas `public`, `private` y `auth` (S69: los usuarios, con sus sesiones), cifrado con AES256, como artefacto privado de 90 días. **No incluye Storage** (las fotos; ver "Restaurar un respaldo"). El comando es `scripts/respaldo.sh`, el mismo que la CI respalda y restaura en cada cambio | secretos `SUPABASE_DB_URL` y `RESPALDO_CLAVE` |
| `vigilancia-produccion.yml` (S51) | todos los días 11:00 UTC | Entra a producción con un usuario de prueba, en la versión B, recorre las 5 vistas que ve el equipo (Creadores, Campañas, Clientes, Scouting y Home: `VISTAS_VIGIA` de `scripts/vigia.js`) sin escribir nada y abre un issue `vigia` si algo falla. S69: además cuenta los errores de la app de las últimas 24 h y avisa si pasan de 20 | secretos `RADAR_PROD_URL`, `VIGIA_USUARIO`, `VIGIA_CLAVE`; variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`. `VERCEL_BYPASS` es opcional: solo mientras producción esté protegida por Vercel (hoy no lo está) |
| `merge-automatico.yml` (S52) | al terminar la CI, o al poner la etiqueta | Mergea a `main` los PR con la etiqueta `automerge` cuando toda la CI está en verde | nada (usa `GITHUB_TOKEN`) |

## Lo que tiene que crear el usuario

**Estado al 2026-11-12** (comprobado con `gh secret list` y `gh variable list`, que muestran solo los nombres):
secretos `RADAR_PROD_URL`, `RESPALDO_CLAVE`, `VIGIA_USUARIO`, `VIGIA_CLAVE` y `SUPABASE_DB_URL` (cargado el
2026-11-10) listos; `VERCEL_BYPASS` no está y no hace falta (producción ya responde `200` sin sesión de Vercel:
Standard Protection); variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` cargadas. **Ojo:** desde el
2026-11-10 GitHub Actions está en pausa (cuota del mes agotada: "The job was not started because recent account
payments have failed or your spending limit needs to be increased"), así que el respaldo y la vigía terminan en
rojo sin correr; vuelven solos cuando se renueve la cuota o se suba el límite (GitHub → **Settings → Billing**).
Al volver, corre a mano **Respaldo semanal** y **Vigilancia de producción** y cierra el issue `vigia` abierto
(`docs/runbook.md`, §7).

Todo en GitHub → el repo → **Settings → Secrets and variables → Actions**. Las **variables** (pestaña *Variables*) se
pueden leer; los **secretos** (pestaña *Secrets*) no se ven nunca más después de guardarlos.

### Variables (S49; S69: también las usa la vigía)

- [ ] `VITE_SUPABASE_URL`: ya existe.
- [ ] `VITE_SUPABASE_PUBLISHABLE_KEY` → **New repository variable**. Es la clave pública (`sb_publishable_…`), la
  misma que tiene Vercel: Supabase → el proyecto → **Project Settings → API Keys → Publishable key**. No es secreta
  (va dentro del build), por eso va como variable. Si prefieres guardarla como secreto con el mismo nombre, también
  funciona.

### Secretos del respaldo (S50)

- [ ] `SUPABASE_DB_URL`: Supabase → el proyecto → botón **Connect** (arriba) → **Connection String** → tipo **URI**,
  método **Session pooler** (no "Direct connection": los runners de GitHub no tienen IPv6 y la conexión directa sí lo
  necesita). Se ve así: `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-0-<región>.pooler.supabase.com:5432/postgres`.
  Cambia `[YOUR-PASSWORD]` por la contraseña de la base (si no la tienes: **Project Settings → Database → Reset
  database password**; ojo, cambia la de todo lo que la use). Si la contraseña tiene `@`, `:` o `/`, ponla
  codificada (`%40`, `%3A`, `%2F`). **Mejor con el rol `respaldo`** (siguiente sección): la misma URI, con el
  usuario `respaldo.<ref>` y su clave en vez de los de `postgres`.
- [ ] `RESPALDO_CLAVE`: una frase larga que inventes tú (por ejemplo 6 palabras al azar). **Guárdala también en tu
  gestor de contraseñas**: sin ella los respaldos no se pueden abrir, y GitHub no te la vuelve a mostrar.

### Un rol propio para el respaldo

**Por qué.** Con la URI de `postgres` en `SUPABASE_DB_URL`, el secreto da control total de la base: borrar tablas,
crearse admin, tocar Auth. En un repo privado de GitHub Free cualquier workflow de cualquier rama empujada lo puede
leer (no hay *environments*), así que basta un token de GitHub o una dependencia comprometida. El respaldo solo
necesita **leer**: con un rol `respaldo` que solo lee, ese secreto ya no sirve para borrar ni para crear nada. El
workflow no cambia: sigue leyendo `SUPABASE_DB_URL`. Lo corre quien administra Supabase y GitHub, una sola vez; no va
atado a ningún despliegue (cualquier día, mejor con Actions andando para verificarlo al tiro). Detalle y prevuelo:
`docs/salida-mejoras.md`, "Respaldo con rol propio".

**No reduce la exposición de lectura**: el rol lee todo lo que vuelca el respaldo, o sea todos los datos personales
(contactos con RUT y teléfono, despachos) y el esquema `auth` entero, con las sesiones abiertas (`auth.refresh_tokens`):
quien tenga el secreto todavía puede entrar como alguien que tenga una sesión abierta, admin incluido, hasta que esa
sesión se cierre. El secreto se sigue cuidando igual que hoy. También queda lo que Supabase abre a todos los roles y
no se cambia como `postgres` (prevuelo del 2026-11-18): el rol puede borrar el historial de corridas de `pg_cron`
(`cron.job_run_details`) y llamar a `cron.schedule`; un trabajo suyo correría con sus mismos permisos (solo leer).

**1. Crear el rol** (Supabase → **SQL Editor**, que corre como `postgres`). Sin contraseña todavía: lo que se escribe en
el SQL Editor queda en su historial.

```sql
create role respaldo with login bypassrls;
grant pg_read_all_data to respaldo;
```

Nada más: ni `create`, ni otros grants, ni `createrole`. `pg_read_all_data` lee todas las tablas, vistas y secuencias de
todos los esquemas; `bypassrls` hace falta porque `pg_dump` se niega a volcar una tabla si la RLS le filtraría filas
(el pgTAP `20_rol_respaldo` lo muestra: sin él, falla con 42501 en `campanas` y `contactos`).

**2. Ponerle la clave**, desde tu terminal con el cliente de Postgres 17 (el mismo de "Restaurar un respaldo"),
conectado como `postgres` por el Session pooler. `\password` pide la clave dos veces y manda a la base solo su hash:
la clave no queda en el historial del SQL Editor ni en los logs.

```
psql 'postgresql://postgres.<ref>@aws-0-<región>.pooler.supabase.com:5432/postgres?sslmode=require'
\password respaldo
\q
```

La clave: larga (32 o más caracteres), generada por el gestor de contraseñas, **solo letras y números** (así no hay que
codificarla en la URI). Guárdala en el gestor como "Radar · rol respaldo".

**3. Cambiar el secreto.** GitHub → **Settings → Secrets and variables → Actions** → `SUPABASE_DB_URL` → **Update**, o
`gh secret set SUPABASE_DB_URL -R von-raab/von-radar` (lo pide sin mostrarlo). Es la misma URI del Session pooler, con
el usuario `respaldo.<ref>` en vez de `postgres.<ref>` (Supavisor reconoce los roles propios con el sufijo del proyecto):
`postgresql://respaldo.<ref>:<clave de respaldo>@aws-0-<región>.pooler.supabase.com:5432/postgres`.

**Rotar** (anexo B del runbook): desde ahora, la clave que se rota para el respaldo es la de `respaldo` (paso 2 otra vez y
paso 3 con la nueva), no la de `postgres`. **Restaurar sigue necesitando la URI de `postgres`** del proyecto de destino
("Restaurar un respaldo", paso 4): el rol `respaldo` no escribe. Cambiar la clave de `postgres` ya no rompe el respaldo.

**Vuelta atrás:** vuelve a poner en `SUPABASE_DB_URL` la URI de `postgres` y, en el SQL Editor,
`revoke pg_read_all_data from respaldo; drop role respaldo;`.

**Verificación** (marca cada una):

- [ ] En el SQL Editor, el rol quedó como debe: `select rolsuper, rolcreaterole, rolcreatedb, rolbypassrls, rolcanlogin
  from pg_roles where rolname = 'respaldo';` da `false, false, false, true, true`, y
  `select roleid::regrole from pg_auth_members where member = 'respaldo'::regrole;` da solo `pg_read_all_data`.
- [ ] Desde tu terminal, los conteos son los mismos con los dos roles (solo conteos, nunca filas). Con la clave en
  `PGPASSWORD` (`read -rs PGPASSWORD; export PGPASSWORD`), primero la de `respaldo` y después la de `postgres`:
  `bash scripts/respaldo.sh contar '<URI de respaldo sin clave>' > /tmp/c-respaldo.txt`, lo mismo con la de `postgres`
  a `/tmp/c-postgres.txt`, y `diff /tmp/c-respaldo.txt /tmp/c-postgres.txt` no muestra nada. Al final,
  `unset PGPASSWORD` y borra los dos archivos.
- [ ] Con la URI de `respaldo`, escribir y crear dan permiso denegado (las dos órdenes no harían nada aunque pasaran:
  `where false` y `rollback`):
  `psql '<URI de respaldo sin clave>' -c 'delete from public.campanas where false'` → `ERROR:  permission denied for
  table campanas`, y `psql '<URI de respaldo sin clave>' -c 'begin' -c 'create table x ()' -c 'rollback'` →
  `ERROR:  permission denied for schema public`.
- [ ] GitHub → **Actions → Respaldo semanal → Run workflow** (o `gh workflow run respaldo-semanal.yml`): termina en
  verde y el paso "Verificar que se descifra" dice `El respaldo trae N entradas, M con datos de tablas (auth.users: 1)`,
  con los mismos N y M que la última corrida con `postgres` (si no hubo ninguna, los de un `verificar` local con la URI
  de `postgres`).
- [ ] El job **Respaldo y restauración** de `supabase.yml` sigue en verde en el próximo PR que toque la base (no usa
  este secreto; trae el pgTAP `20_rol_respaldo`).
- [ ] Si quieres que la URI vieja deje de servir para todo, resetea la clave de `postgres` (**Project Settings →
  Database → Reset database password**): ya no hay que tocar `SUPABASE_DB_URL`.

### Secretos de la vigilancia (S51)

- [ ] `RADAR_PROD_URL`: `https://von-radar.vercel.app` (la URL de producción, sin `/` al final).
- [ ] `VERCEL_BYPASS` (**opcional**, hoy no hace falta: producción está abierta con Standard Protection y responde
  `200`). Solo si un día producción vuelve a quedar detrás de la protección de Vercel (redirige a `vercel.com/sso-api`):
  Vercel → el proyecto → **Settings → Deployment Protection → Protection Bypass for Automation → Add Secret** → copia
  el valor. Va como cabecera `x-vercel-protection-bypass` solo en los pedidos a producción, nunca a Supabase. El
  workflow lo trata como opcional: sin él solo avisa y sigue. Cuando producción esté abierta, borra el secreto y
  revoca el bypass en Vercel.
- [ ] `VIGIA_USUARIO` y `VIGIA_CLAVE`: un usuario **de rol `equipo`** creado por el admin **solo para esto** (por
  ejemplo `vigia@vonraab.com`), con una contraseña larga que no se use en otro lado. Créalo como cualquier cuenta del
  equipo (ver `docs/supabase.md`). La vigía no escribe nada: todo lo que no sea leer (la actividad, guardados) se
  contesta en el navegador de prueba y nunca llega a la base.

### Etiquetas

`automerge`, `migraciones-aplicadas` (S75) y `vigia` ya están creadas en el repo. Si se borran, el workflow de la
vigía vuelve a crear la suya; la etiqueta `errores` (S69) la crea la vigía la primera vez que avisa.

## Correr cada workflow a mano

GitHub → **Actions** → el workflow en la lista de la izquierda → **Run workflow** → rama `main` → **Run workflow**. O
desde la terminal:

```
gh workflow run supabase-sin-pausas.yml
gh workflow run respaldo-semanal.yml
gh workflow run vigilancia-produccion.yml
gh workflow run claves-historia.yml
gh run watch
```

(`merge-automatico.yml` no se corre a mano: se dispara solo.) Los programados y los manuales solo existen una vez que
el workflow está en `main`.

## Restaurar un respaldo (S50, S69)

El respaldo trae las tablas del Radar (`public` y `private`) y el esquema `auth` entero (cuentas, contraseñas
cifradas, y también `sessions` y `refresh_tokens`: al restaurar, las sesiones abiertas viajan al proyecto nuevo; si
no las quieres, cámbiale la clave a cada cuenta después, que las cierra). **No trae Storage:** el bucket `fotos`
(las fotos de perfil) no está en el respaldo y hoy no hay otra copia. Al restaurar, `personas.foto` vuelve con la
ruta de siempre (`personas/<id>.webp`) pero el archivo no existe en el proyecto nuevo: el Radar muestra las
iniciales, sin error. Para recuperarlas (paso 7): las que vinieron de Lefty se vuelven a subir desde un export
nuevo con `npm run importar -- --fuente lefty-fotos --reemplazar` (**con `--reemplazar`**: sin él el importador se
salta a toda persona que ya tiene una ruta en `foto`, o sea a todas, y no sube ninguna); las que el equipo subió a
mano desde el editor del creador no están en ningún export y **se pierden**: hay que volver a subirlas una por una.
Se restaura con **`scripts/restaurar-respaldo.sh`**, el mismo script que la CI prueba en cada
cambio de la base (`supabase.yml`, fase C "Respaldo y restauración" del job `Migraciones, seed y RLS`: respalda el Supabase local, lo restaura en una base
limpia y compara los conteos de todas las tablas).

Necesitas: el cliente de Postgres 17 (`brew install postgresql@17` en Mac; en Ubuntu, `postgresql-client-17`), `gpg`,
la Supabase CLI del repo (`npm ci`) y la frase `RESPALDO_CLAVE` de tu gestor de contraseñas.

1. **Baja el respaldo.** GitHub → **Actions → Respaldo semanal** → la corrida → **Artifacts** → `respaldo-<n>` (un
   `.zip` con el `.gpg`). O `gh run download <id> -n respaldo-<id>`. Déjalo **fuera del repo**.
2. **Un proyecto nuevo y vacío.** Supabase → **New project** (Postgres 17, misma región). No restaures encima del
   proyecto en uso: el script se niega si el destino ya tiene usuarios o creadores.
3. **El esquema del Radar en el proyecto nuevo**, desde el repo (en `main`, la misma versión que el respaldo):
   `npx supabase link --project-ref <ref del nuevo>` y `npx supabase db push`. Sin seed. Esto crea las tablas, la RLS,
   las funciones y el job de `pg_cron`.
4. **La URL del destino:** el proyecto nuevo → **Connect → Connection String → URI, Session pooler** (como
   `SUPABASE_DB_URL`, ver arriba).
5. **Restaura** (el `.gpg` se descifra por una tubería: nunca queda un `.dump` sin cifrar en el disco):

   ```
   export RESPALDO_CLAVE='…'          # la frase; mejor pegarla con read -s RESPALDO_CLAVE
   PG_BIN=/opt/homebrew/opt/postgresql@17/bin \
     bash scripts/restaurar-respaldo.sh ~/respaldos/radar-AAAA-MM-DD.dump.gpg '<url del destino>'
   unset RESPALDO_CLAVE
   ```

   Carga solo los datos, en una sola transacción y sin disparar los triggers (las firmas, versiones y fechas quedan
   como en el respaldo), y al final imprime las filas por tabla. Si algo falla, no queda nada a medias.
6. **Revisa:** los conteos que imprime contra el log del respaldo (el paso "Verificar" dice cuántas entradas traía);
   entra al Radar apuntando al proyecto nuevo con tu usuario de siempre (la contraseña viajó en `auth`).
7. **Apunta todo al proyecto nuevo:** Vercel (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), las variables y
   secretos de GitHub de este documento, Auth → URL Configuration y el hook de registro como en `docs/supabase.md`.
   Las Edge Functions se despliegan de nuevo (`docs/supabase.md`). **Las fotos:** exporta de Lefty las cuentas con su
   foto (las URLs vencen en horas), pon la ruta en `LEFTY_EXPORT=` del `.env` apuntando al proyecto nuevo y corre
   `npm run importar -- --fuente lefty-fotos --reemplazar --dry-run` y después sin `--dry-run` (`--reemplazar` es
   obligatorio acá: las personas ya traen la ruta vieja en `foto`). Las fotos subidas a mano desde el editor no
   vuelven: se suben de nuevo desde la ficha de cada creador.

Solo para mirar qué trae un respaldo, sin restaurar: `RESPALDO_CLAVE=… bash scripts/respaldo.sh verificar <archivo>`
(solo conteos).

## La vigilancia (S51)

- **Páginas públicas y manual (mejoras, operacion-4).** Antes de entrar, y sin sesión, la vigía abre
  `PAGINAS_SIN_SESION` de `scripts/vigia.js`: `/p/lista/<TOKEN_INVENTADO>` (un enlace que no existe; tiene que terminar
  en `#pub[data-estado="no_valido"]` con el título "Enlace no válido", así que prueba el `rewrites` de Vercel, el JS de
  `publico.html` y la RPC `enlace_publico_estado` como anon) y `/manual.html` (tiene que mostrar un capítulo en
  `#manual`). Sin errores de consola ni de la CSP. La RPC es `stable` (solo lee) y es el único POST a `/rest/v1/rpc/`
  que `esEscritura` deja pasar. Se revisan también con el CAPTCHA activo. No hay monitor externo (decisión del
  usuario, 2026-11-24): si Actions está en pausa, nadie revisa estas páginas.
- **Errores de la app (S69).** Después del recorrido, `node scripts/vigia.js errores` entra a Supabase con el usuario
  vigía y llama a la RPC `errores_recientes()`, que devuelve **solo un número**: cuántos errores mandó el navegador
  del equipo en las últimas 24 h (`errores_cliente`). Con **más de 20**, comenta el issue `vigia` abierto o, si no
  hay, abre uno con la etiqueta `errores`. El detalle (agrupado por mensaje) lo ve un admin en **Eficiencia**. Si el
  usuario vigía no puede entrar o la RPC falla, la corrida queda en rojo. Entrar y consultar la base cada día también
  es actividad real para Supabase (además de `supabase-sin-pausas.yml`).
- **Limpieza (S69).** `errores_cliente` ya no crece sin fin: `pg_cron` corre `private.limpiar_errores_cliente()` todos
  los días a las 03:30 UTC y borra los de más de 90 días (migración `errores_recientes_y_limpieza`). Se ve en Supabase
  → **Integrations → Cron** (job `limpiar-errores-cliente`).
- **Sesiones viejas (S82).** A las 03:40 UTC, `pg_cron` corre `private.limpiar_sesiones_viejas()` (job
  `limpiar-sesiones-viejas`, migración `mantener_sesion`): borra de `auth.sessions` las sesiones sin uso hace más de 30
  días (o de `config_equipo.sesion_dias`, si es mayor). Detalle en el runbook §2, "Sesiones e inactividad".
- **Historial (S85).** Los domingos a las 04:15 UTC, `pg_cron` corre `private.limpiar_historial()` (job
  `limpiar-historial`, migración `historial`): borra de `historial` lo del sistema (importador, cron) de más de 180 días
  y de `notas` las borradas hace más de 30. Lo del equipo, el cliente y el creador se queda. A mano, en el SQL Editor:
  `select private.limpiar_historial();` (devuelve cuántas filas borró).
- El test es `pruebas/vigia/vigia.spec.mjs`, con su propio config (`pruebas/vigia/playwright.vigia.config.mjs`); la CI
  normal no lo corre (`playwright.config.mjs` lo ignora). La lógica (qué es una escritura, cómo se limpia un mensaje,
  el texto del issue) está en `scripts/vigia.js`, con sus tests en `scripts/vigia.test.js`.
- Falla ante: un error de consola o de página, una violación de la CSP, una vista que no se muestra en 30 s, el login
  o el Home que no cargan, o producción que redirige a otro dominio.
- Si falla, abre un issue con la etiqueta `vigia` o, si ya hay uno abierto, le agrega un comentario. El issue trae solo
  la vista, el tipo de fallo y el mensaje sin correos, RUT, números largos, claves ni la consulta de las URLs. Cierra
  el issue cuando lo arregles: la próxima falla abre otro.
- Para correrla en tu máquina: `RADAR_PROD_URL=… VIGIA_USUARIO=… VIGIA_CLAVE=… VERCEL_BYPASS=… npx playwright test -c
  pruebas/vigia/playwright.vigia.config.mjs`. Usa producción de verdad: no agregues capturas ni trazas.

## Revisar los workflows antes de cambiarlos (S69)

`actionlint` (con `shellcheck`) revisa la sintaxis, las expresiones y los scripts de `.github/workflows/`:
`brew install actionlint shellcheck` y `actionlint` en la raíz del repo. Los tests de `scripts/workflows.test.js`
(corren con `npx vitest run`) fijan lo que no puede volver atrás: rojo si falta un secreto, `--schema=auth`, el job de
restauración, el cron de lunes y jueves y las actions fijadas por SHA (Dependabot las actualiza).

## Detector de claves (S78)

El job `chequeos` de `ci.yml` (hasta las mejoras de después de la v4 era su propio job, `secretos`), después de
`scripts/chequeo-datos.js`, corre [gitleaks](https://github.com/gitleaks/gitleaks) en cada PR y en `main`:

- **Qué busca:** las reglas por defecto de gitleaks (claves de AWS, GitHub, Stripe, un JWT entre comillas o solo en
  su línea, etc.; la regla "genérica" solo se activa con nombres en inglés como `key`, `secret` o `token`) más las de
  `.gitleaks.toml`: claves nuevas de Supabase (`sb_secret_` y `sb_publishable_` con el largo real), el token de acceso
  a la cuenta de Supabase (`sbp_…`, el de `supabase login`), URLs de Postgres con contraseña (como `SUPABASE_DB_URL`),
  los secretos propios del Radar escritos con su valor (`RESPALDO_CLAVE=…`, `VIGIA_CLAVE=…`, `VERCEL_BYPASS=…`, la
  cabecera `x-vercel-protection-bypass: …`, también entre comillas y con espacios) y un JWT pegado en una URL
  (`?apikey=eyJ…&`, donde la regla por defecto no llega). Los marcadores de la doc (`[YOUR-PASSWORD]`, `<clave>`,
  `$VAR`, `${{ secrets.X }}`, `…`, `***`) y la base local de `supabase start` no cuentan; una contraseña real dejada
  entre los corchetes de la plantilla, sí.
- **Dónde:** todos los archivos del commit y, en un PR, cada commit del PR. En `main`, los commits del push. Una clave
  que se subió y se borró en el commit siguiente igual lo pone en rojo: queda en la historia (ver abajo). Si el rango
  de commits no se puede resolver (por ejemplo, la rama base se reescribió), el job falla con un `::error` en vez de
  pasar en verde sin revisar. La historia vieja completa no se revisa en cada corrida (tarda ~8 minutos por los
  `index.html` de la fase 1): la revisa `claves-historia.yml` cada lunes (y a mano), sobre todas las ramas, así que
  también ve lo que se empujó directo a una rama sin PR. Antes de salir del Mac, el hook de Claude Code
  ([hooks.md](hooks.md)) revisa lo que va en cada `git commit` y `git push` de un agente.
- **Escaneo completo de la historia:** `gitleaks git . --config .gitleaks.toml --redact -v` (unos 10 minutos) termina
  en `no leaks found`. Los cinco hallazgos viejos (claves inventadas de `importador/*.test.js` y el token de
  `src/calculo/errores.test.js`) son claves de prueba ya revisadas: van en `.gitleaksignore` por su huella exacta
  (commit completo, archivo, regla y línea; el campo `Fingerprint` del reporte JSON). Cualquier aviso que salga ahí es
  nuevo y hay que mirarlo (abajo). No agregues al `.gitleaksignore` una huella sin haber visto que el valor es inventado,
  y nunca un regex ni una ruta suelta: `scripts/workflows.test.js` lo exige.
- **Cómo:** baja el binario oficial de gitleaks fijado por versión y lo verifica con su SHA-256 antes de correrlo.
  No usa `gitleaks-action`: pide una licencia si el repo pasa a una organización (runbook §1) y por defecto sube un
  reporte SARIF y comenta el PR. Este job no sube artefactos ni reportes que salgan del runner (pueden traer la
  clave) y corre con `--redact -v`: el log dice la regla, el archivo, la línea y, en los commits, el commit y el
  autor, sin el valor (`Secret: REDACTED`). El merge automático exige `chequeos` en verde.
- **Actualizarlo:** cambia `GITLEAKS_VERSION` y `GITLEAKS_SHA256` juntos, con el valor de `gitleaks_<versión>_checksums.txt`
  de la release (Dependabot no lo ve: no es una action).
- **Probarlo en local:** `brew install gitleaks` y `gitleaks dir . --config .gitleaks.toml --redact -v` (en una copia
  sin `node_modules`), o `gitleaks git . --config .gitleaks.toml --redact -v --log-opts="origin/main..HEAD"` para los
  commits de tu rama (sin `-v` solo dice cuántos hallazgos hay).

**Si el job `chequeos` sale en rojo en el paso "Buscar claves":** (si es en "Sin datos personales en el repo", es
`scripts/chequeo-datos.js`: el log dice la ruta y qué encontró)

1. Mira en el log la regla (`RuleID`), el archivo y la línea (`File`, `Line`); en el escaneo de commits, también el
   commit. El valor no aparece.
2. **Si es una clave de verdad:** date por filtrada aunque el PR no se mergee (el commit ya está en GitHub).
   **Rótala primero** (runbook, anexo B: Supabase → Settings → API Keys para `sb_secret_`; la contraseña de la base en
   Database → Settings), después sácala del código (variable de entorno o secreto de GitHub) y reescribe la rama sin
   ese commit antes de mergear (`git rebase -i` o `git commit --amend`, y `git push --force-with-lease`). No la tapes
   con `gitleaks:allow`: el job lo aceptaría, pero la clave seguiría activa y en la historia. Si ya llegó a `main`, la
   rotación es lo que importa: reescribir `main` no la borra de los clones ni de las cachés.
3. **Si es un valor inventado de un test:** agrega `gitleaks:allow` en un comentario en esa misma línea y súbelo en
   un commit más. El escaneo de commits sigue viendo el commit viejo, pero ignora un hallazgo cuya línea sigue
   **exactamente igual** en el árbol final, ya con `gitleaks:allow`; si además cambiaste la línea (otro nombre, otro
   formato), queda en rojo: entonces mete el comentario en el mismo commit que trajo la línea (`git commit --fixup`
   o `--amend`, y `git push --force-with-lease`). Si no se puede comentar (por ejemplo dentro de un bloque de shell),
   una entrada en `[[allowlists]]` de `.gitleaks.toml` acotada a esa regla y ese valor (`regexTarget = "secret"`),
   con un comentario que diga por qué: vale para el árbol y para los commits. Nunca apagues una regla entera.

## Merge automático (S52)

- Ponle la etiqueta `automerge` al PR (`gh pr edit <n> --add-label automerge`). Se mergea solo (merge commit) cuando:
  apunta a `main`, no es draft, no tiene conflictos, y en su último commit `ci` y `chequeos` (datos personales y
  detector de claves) están en verde, y
  también `Migraciones, seed y RLS` si corrió (el único job de `supabase.yml`: base, importador y respaldo), sin
  ningún otro check pendiente ni en rojo.
- Si llega un commit nuevo, espera a la CI de ese commit (`--match-head-commit`). Para que no se mergee, sácale la
  etiqueta o pásalo a draft.
- **Un PR abierto antes de que existiera un check exigido** (S78: `secretos`; con las mejoras de después de la v4:
  `chequeos`, que reemplaza a `datos-personales` y `secretos`) no se mergea solo hasta que tenga un
  **push nuevo** (lo más simple: `git merge origin/main` en la rama y `git push`; también sirve cerrar y reabrir el
  PR). Un **Re-run** de su CI no sirve: GitHub reusa el mismo commit, con el `ci.yml` de entonces, y el check no
  aparece. El log del merge automático lo dice ("faltan checks exigidos en este commit: chequeos"). **Al mergear el
  cambio de `chequeos` a `main`, a cada PR abierto con `automerge` hay que darle ese push nuevo**; si no, queda
  esperando sin mergearse. Se decidió así, y
  no que el check se exija "solo si existe en ese commit", para que un PR no pueda saltarse el detector borrando el
  job de su `ci.yml`.
- Se dispara al terminar los workflows `CI` y `supabase`, al completarse un check suite (por ejemplo el de Vercel,
  si termina después de la CI) y al poner la etiqueta. Los disparadores de "CI terminada" solo funcionan con el
  workflow que está en `main`.
- **Minutos de Actions:** GitHub cobra cada job redondeado al minuto, y un job que no pasa su `if` no arranca runner
  ni se cobra. Por eso el filtro está en el `if` del job: con `workflow_run` solo arranca si la corrida terminó en
  verde, no es de `main` y vino de un `pull_request` o de un `push` (`supabase.yml` corre con push en las ramas de los
  PR); con `check_suite`, si terminó en verde, no es de `main`, tiene un PR y no es de Dependabot; con la etiqueta,
  solo `automerge` o `migraciones-aplicadas`. En el historial de Actions, las corridas sin nada que hacer salen como
  **Skipped** y no cuestan. Antes cada evento costaba 1 minuto (en noviembre de 2026, ~255 minutos cobrados por ~25
  de trabajo). Si un PR con `automerge` y todo en verde no se mergea, mira la última corrida que **no** salió
  Skipped; para forzar una evaluación nueva, saca y vuelve a poner la etiqueta `automerge`.
- **`supabase.yml`, un solo Supabase por corrida:** antes eran tres jobs (base, importador y respaldo), cada uno con
  su `supabase start` (~90 s) y dos con un `db reset` repetido justo después: ~10 minutos cobrados por corrida. Ahora
  es un job, `Migraciones, seed y RLS`, con un solo start y tres fases que se leen en el log por el nombre del paso:
  **A ·** (comprueba que start dejó el seed, pgTAP, advisors y acceso por la API), **B ·** (importador, desde
  `db reset --no-seed`) y **C ·** (respaldo y restauración, desde `db reset` + fixture). B y C corren aunque falle
  otra fase; dentro de una fase, el primer paso en rojo corta el resto. El check `Importador (fixture sintético)` ya
  no existe: un PR que corrió con el `supabase.yml` de antes lo tiene igual, y vale si está en verde. Para comprobar
  el ahorro: `gh api repos/von-raab/von-radar/actions/runs/<id>/jobs --jq '.jobs[] | {name, started_at, completed_at}'`
  muestra un solo job (se estiman ~5 min; falta medirlo con Actions de vuelta).
- Un merge hecho por este workflow no dispara la CI del push a `main` (GitHub no encadena workflows con
  `GITHUB_TOKEN`), así que desde S75 el mismo job pide `CI` y `supabase` en `main` con `gh workflow run` (permiso
  `actions: write`, solo en ese job). Vercel despliega por su cuenta.
- **PR con migraciones (S75):** si toca `supabase/migrations/` o `supabase/functions/`, además necesita la etiqueta
  `migraciones-aplicadas`, que pone quien ya aplicó `npx supabase db push` (y desplegó la función si cambió). Sin
  ella no se mergea y el workflow comenta una vez en el PR qué hacer (runbook §9).

## Valores esperados del panel de Auth (S74)

Supabase → el proyecto → **Authentication**. Si algo no coincide, corrígelo; si no sabes por qué está distinto,
pregunta antes (puede haber una decisión que no quedó escrita). El Supabase local de la CI (`supabase/config.toml`)
tiene los mismos valores.

| Dónde | Qué | Valor esperado |
|---|---|---|
| **Sign In / Providers** | Email | Activado (es el login con contraseña) |
| **Sign In / Providers** | Allow new users to sign up | **Desactivado** (las cuentas las crea un admin) |
| **Sign In / Providers** | Anonymous sign-ins, Google y demás proveedores | Desactivados |
| **Email** o **Password security** | Minimum password length | **6** |
| **Email** o **Password security** | Password requirements | **No required characters** (decisión del equipo: 6 o más, sin reglas) |
| **Email** o **Password security** | Prevent use of leaked passwords | Activado si el plan es Pro (en Free no está) |
| **Sessions** o **JWT** | Duración del token (JWT expiry) | **3600 s (1 h)**. Una sesión cerrada (Salir, cambio de clave, eliminar a alguien) deja de leer **al tiro**, también en una pestaña que no se recarga: la base mira que la sesión del JWT siga en `auth.sessions` (S118) |
| **URL Configuration** | Site URL | `https://von-radar.vercel.app` (o el dominio propio) |
| **URL Configuration** | Redirect URLs | Solo `https://von-radar.vercel.app/**` (y el dominio propio). **Sin comodines** y sin `localhost` |
| **Hooks** | Before User Created | Postgres, esquema `private`, función `antes_de_crear_usuario` |
| **Attack Protection** | CAPTCHA | Apagado, salvo que se haya activado siguiendo `docs/despliegue.md`, paso 6 (entonces: Turnstile; la vigía revisa sin sesión y lo avisa, S75) |
| **Multi-Factor** | TOTP (App Authenticator) | **Activado** para inscribir y verificar (S76: el código de 6 números de los admins; viene activado por defecto). Phone MFA, apagado |
| **Sessions** | Inactivity timeout / Time-box | Sin tocar (son de Pro): el cierre por inactividad lo hace el Radar con **Ajustes → Seguridad** (S76), y el tope de días también la base: una sesión creada hace más de `sesion_dias` días no lee aunque se siga renovando (S118) |
| **Sign In / Providers → Email** | Email OTP Expiration | **86400 s (24 h)**: lo que dura el enlace para crear la contraseña (S80) |
| **Rate Limits** | Todo | Los valores por defecto (con SMTP propio, 30 correos por hora) |
| **Emails / SMTP Settings** | SMTP propio | **Activado** (S80): `smtp.gmail.com`, el buzón de la agencia y una contraseña de aplicación (`docs/despliegue.md`, paso 7) |
| **Emails / Templates** | Invite user y Reset password | El contenido de `supabase/templates/invitacion.html` y `recuperacion.html`, con sus asuntos (`docs/despliegue.md`, paso 7) |

Estado real del proyecto: **[confirmar]** (no hay acceso al panel desde el repo). Al 2026-11-09 queda pendiente
borrar la Redirect URL con comodín de previews (`docs/despliegue.md`, paso 2) **[confirmar]** que ya no esté.

## Si producción se rompe (S74)

1. **¿Qué se rompió?** Abre el Radar en una ventana privada. Si nadie entra: `docs/runbook.md`, §3. Si entra pero
   algo falla: como admin, **Eficiencia → Errores de la app**.
2. **¿Coincide con un despliegue?** Vercel → **Deployments**: si el problema empezó con el último despliegue de
   producción, **vuelve atrás** con Instant Rollback (`docs/runbook.md`, §9) y después arregla con calma por PR.
3. **¿Coincide con un PR que traía migraciones?** Revisa que estén aplicadas (`npx supabase migration list`). Vercel
   publica `main` al instante pero no toca la base: un frontend que pide una columna nueva falla para todos hasta
   aplicar la migración (pasó el 2026-11-09). La regla: migraciones y Edge Function **antes** del merge.
4. **¿Es Supabase?** Panel del proyecto: pausado, en mantenimiento o con un incidente (status.supabase.com).
5. **Avisa al equipo** qué pasa y qué se está haciendo; cuando se arregle, cierra el issue `vigia` si lo había.
6. Si se perdieron datos: restaurar un respaldo (arriba) en un proyecto nuevo.

## Dónde mirar los logs y cuánto duran (S74)

Los plazos dependen del plan; **[confirmar]** los vigentes en cada servicio.

| Qué | Dónde | Cuánto duran (referencia) |
|---|---|---|
| Errores de la app en el navegador del equipo | Radar → **Eficiencia → Errores de la app** (últimos 7 días); tabla `errores_cliente` | 90 días (los borra `pg_cron`) |
| Uso del Radar por persona | Radar → **Auditoría** y **Eficiencia** | Mientras exista la base |
| Auth (logins, errores de clave), base de datos, API y Edge Functions | Supabase → **Logs & Analytics** (o **Logs**), y **Edge Functions → admin-usuarios → Logs** | Free: 1 día · Pro: 7 días |
| Despliegues (build) | Vercel → **Deployments** → el despliegue → **Build Logs** | Mientras exista el despliegue |
| Pedidos a producción | Vercel → **Logs** | Hobby: ~1 hora · Pro: ~1 día |
| CI, respaldo, vigía, sin pausas | GitHub → **Actions** → la corrida | 90 días (los artefactos del respaldo también) |
| Fallas de la vigía | GitHub → **Issues** con etiqueta `vigia` o `errores` | Hasta que se cierran (y quedan cerrados) |

Si algo pasó hace más de un día y el proyecto está en Free, los logs de Supabase ya no están: por eso Pro.

## Realtime: "Private channels only" (S74, H-seg 17)

Supabase → el proyecto → **Realtime → Settings** tiene un interruptor de acceso público a los canales ("Allow public
access"; desactivarlo es lo que el PRD llama "Private channels only").

**No lo desactives todavía.** El Radar se suscribe a los cambios en vivo (S47: "Hay cambios nuevos de otra persona" y
las respuestas del cliente en Scouting, `src/datos/vivo.js` y `src/datos/respuestas.js`) con canales **públicos**
(`supabase.channel(…)` sin `private: true`) y la base no tiene políticas en `realtime.messages`. Con el interruptor
apagado esos canales dejan de funcionar y el Radar deja de actualizarse solo (lo demás anda, pero cada uno ve lo de
otros recién al recargar).

Qué tan expuesto está hoy: los cambios de las tablas (`postgres_changes`) se mandan solo a quien la RLS deja leer
esas filas, así que nadie de afuera recibe datos del equipo por Realtime. Lo que queda abierto es que cualquiera con la
clave pública podría usar un canal de broadcast o presencia para mandar mensajes propios. Para cerrarlo hace falta un
slice: canales con `private: true` y políticas en `realtime.messages` para miembros; recién después, apagar el
interruptor. **[confirmar]** el estado actual del interruptor en el panel.

**Desde S81** la RLS de lectura ya no es "todo miembro": un cambio en una campaña o propuesta (y en sus creadores,
tareas y respuestas) le llega por Realtime solo a sus responsables, a quien la creó y a los admins; y la tabla
`responsables` también se publica (así llega "Te asignaron a «X»"). Lo único que Realtime no filtra son los DELETE,
que por eso viajan solo con la clave (ninguna de estas tablas tiene `replica identity full`: no la pongas). Si alguien
dice "no me aparece la campaña que me asignaron": que recargue; si tampoco, revisa en **Database → Publications** que
`supabase_realtime` tenga `responsables` y, en el SQL Editor, que exista su fila en `public.responsables`.

## Colaboradores y 2FA (S74, H-seg 14)

- **Mínimo dos dueños** en cada servicio (GitHub, Vercel, Supabase, y Cloudflare si se usa), para que la salida de
  una persona no deje la cuenta sin acceso. Al 2026-11-09 el repositorio tiene **un solo colaborador** y es de una
  cuenta personal: `docs/runbook.md`, §1, explica cómo pasarlo a una organización. Los titulares de Vercel y Supabase
  están **[confirmar con el usuario]**; en los tres servicios falta un segundo dueño.
- **Nadie más que esos dueños** con rol de dueño o admin. Quien solo usa el Radar no necesita acceso a GitHub, Vercel
  ni Supabase: entra con su usuario del Radar.
- **2FA obligatorio:** en la organización de GitHub (**Settings → Authentication security → Require two-factor
  authentication**) y activado en las cuentas personales de Vercel, Supabase y Cloudflare de cada dueño.
- **En el Radar, al menos dos admins** (la base ya impide quedarse sin ninguno).
- Cuando alguien se va: `docs/runbook.md`, anexo B.
