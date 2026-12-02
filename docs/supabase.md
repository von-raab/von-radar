# Supabase del Radar

Cómo está armada la base del Radar y qué tiene que hacer una persona (no un agente) para conectarla al proyecto real.
Lo creó S16; S17 agregó el importador ("Cargar los datos", al final); S18 cambió el login a email y contraseña (pasos 4 a 7);
S19 llevó el trabajo del equipo a la base, firmado con autor y fecha ("El trabajo del equipo (S19)").

## Qué hay en el repo

| Dónde | Qué es |
|---|---|
| `supabase/config.toml` | Configuración del Supabase **local** (puertos, login con email y contraseña, registro cerrado, política de contraseñas, hook de registro). No se aplica sola al proyecto real |
| `supabase/migrations/` | El esquema: tablas, índices, GRANT, RLS, login solo para miembros y bucket `fotos`. Se crean con `npx supabase migration new <nombre>` |
| `supabase/seed.sql` | Datos **sintéticos** para local y CI, con tres usuarios de prueba (equipo, admin y sin membresía) y su contraseña sintética. Nunca se aplica al proyecto real |
| `supabase/tests/database/` | Pruebas pgTAP de estructura, login y acceso por identidad (`npx supabase test db`) |
| `scripts/base-local.sh`, `supabase/tests/imitacion.sql` | La base sin Docker ni GitHub Actions: un Postgres 17 temporal con pgTAP, la imitación mínima de Supabase, las migraciones, el seed y los pgTAP (ver "Probar la base") |
| `scripts/supabase-acceso-api.mjs` | Pruebas de punta a punta contra la API local: hook de registro, Data API y Storage |
| `importador/` | El importador de datos (S17): `npm run importar` carga el JSON actual a Supabase con la clave secreta. Ver "Cargar los datos" |
| `.github/workflows/supabase.yml` | Corre todo lo anterior en GitHub Actions en cada push que toque la base o el importador (job `base` y job `importador`) |

La CLI de Supabase es devDependency con versión fijada: siempre `npx supabase …`, nunca una CLI global.

### Probar la base

**Sin Docker ni GitHub Actions: `bash scripts/base-local.sh todo`.** Sin Docker, o con Actions en pausa, las
migraciones, la RLS y los pgTAP se prueban con el Postgres 17 de Homebrew, que trae pgTAP
(`/opt/homebrew/opt/postgresql@17/bin`; otro, con `PG_BIN=…`). El script no instala nada: si falta Postgres o pgTAP,
dice qué falta y termina. `todo` levanta una base temporal fuera del repo y sin red (ver "Cómo se conecta"), le
pone la imitación mínima de Supabase (`supabase/tests/imitacion.sql`), aplica `supabase/migrations/*.sql` en orden y
`seed.sql`, corre todos los `supabase/tests/database/*.sql` con psql y la borra, aunque algo falle (también con Ctrl-C).
Muestra cada archivo con sus aserciones, un resumen (`Resultado: <n> archivos, <n> pasan, 0 fallan · <n> aserciones, <n>
skip`) y termina con error si algo falla. Tarda unos 10 s (más si el equipo está cargado).

Por partes, por ejemplo para iterar una migración nueva:

```bash
bash scripts/base-local.sh iniciar [--puerto N]   # dice la carpeta y el puerto
bash scripts/base-local.sh migrar --seed          # imitación + migraciones en orden (+ seed.sql)
bash scripts/base-local.sh probar                 # todos los pgTAP, o solo algunos: probar supabase/tests/database/16_*.sql
bash scripts/base-local.sh psql                   # psql contra esa base, para mirar
bash scripts/base-local.sh parar                  # detiene Postgres y borra la carpeta
```

- **La imitación NO es Supabase.** Trae lo mínimo que piden las migraciones y los tests, copiado de cómo lo deja
  Supabase: los roles (`anon`, `authenticated`, `service_role`, `authenticator`, `supabase_admin`,
  `supabase_auth_admin`…), los esquemas `auth`, `storage` y `extensions` (con `pgcrypto` y `pgtap`), `auth.uid()`,
  `auth.role()` y `auth.jwt()` leyendo `request.jwt.claims`, las tablas de `auth` (`users`, `sessions`,
  `refresh_tokens`, `mfa_factors`, `identities`) y de `storage` (con RLS), la publicación `supabase_realtime` y los
  privilegios por defecto de `public` con `auto_expose_new_tables = false`. No hay Auth, Storage, Realtime ni Data API:
  el hook de registro, los advisors y las pruebas de API siguen siendo de la CI. Si una migración nueva usa algo de
  Supabase que la imitación no tiene, falla en `migrar`: se agrega a la imitación copiando la definición de Supabase,
  no se cambia la migración.
- **pg_cron** no viene con Homebrew. `migrar` salta la línea `create extension if not exists pg_cron` de esas
  migraciones (sin tocar el archivo, y lo avisa) y `cron.schedule(...)` cae en el `cron.job` de mentira de la
  imitación, así que lo programado se revisa igual. Las dos aserciones "pg_cron está instalada"
  (`10_errores_recientes` y `16_mantener_sesion`) quedan en skip solo si `pg_cron` no está en
  `pg_available_extensions`: en la CI se comprueban.
- **pg_net y Vault (S98)** tampoco vienen con Homebrew. `migrar` salta también `create extension if not exists pg_net`,
  y la imitación trae un `net.http_post` de mentira que **anota** el pedido en `net.pedidos_imitados` (no sale nada a la
  red) y un Vault de mentira (`vault.secrets_imitados`, la vista `vault.decrypted_secrets` y `vault.create_secret`, sin
  cifrar, solo para los tests). El pgTAP de la captura lee los pedidos de ahí o, en la CI, de `net.http_request_queue`.
- `npx supabase test db` corre todo `supabase/tests`, también `imitacion.sql`: en un Supabase de verdad (ya tiene
  `auth`) no toca nada y sale como archivo saltado.
- **Cómo se conecta** (2026-11-19): Postgres no escucha en la red (`listen_addresses=''`) y psql entra por un socket
  Unix dentro de la carpeta de la base (`unix_socket_directories=<carpeta>`, `psql -h <carpeta>`; la carpeta es 700,
  la clave sigue en `pgpass`). En este Mac hay filtros de red (Avast con filtro y proxy, Proton VPN con proxy
  transparente) que a ratos colgaban unos 300 s una conexión TCP a `127.0.0.1`; el socket no pasa por ellos. La ruta
  de un socket Unix tiene un límite (103 caracteres en macOS): si `<carpeta>/.s.PGSQL.<puerto>` no cabe (un
  `BASE_LOCAL_DIR` o un `TMPDIR` muy largos) o la carpeta tiene caracteres raros, vuelve a TCP solo en `127.0.0.1` y lo
  dice al iniciar. El puerto sigue existiendo (nombra el socket). El `cron.job` de mentira toma el puerto configurado
  cuando `inet_server_port()` es null (por socket).
- Cada copia del repo (cada worktree) tiene su carpeta (`<TMPDIR>/radar-base-local-<id>`, u otra con
  `BASE_LOCAL_DIR`); `todo` usa una propia, así que corre aunque haya otra base levantada.
- `npx vitest run` incluye `scripts/base-local.test.js`: revisa el script (también la conexión, con un Postgres de
  mentira: socket con una ruta corta, TCP en `127.0.0.1` con una larga) y, si encuentra Postgres con pgTAP, corre un
  `todo` entero, con su propio tope de 240 s (con la máquina cargada por el resto de vitest tarda más que solo).

La CI (workflow `supabase`) sigue siendo la que confirma: haz push a tu rama y mira el workflow (`gh run watch`).
Levanta un Supabase local de verdad, aplica migraciones y seed desde cero (`db reset`), corre pgTAP, los advisors de
seguridad y las pruebas de API.

Con Docker instalado, lo mismo que la CI en local:

```bash
npx supabase start
npx supabase db reset           # migraciones + seed
npx supabase test db            # pgTAP
npx supabase db advisors --local --type security
node scripts/supabase-acceso-api.mjs
```

### Los E2E de la app (S18)

Desde S18 la app lee de Supabase, así que los E2E (`.github/workflows/ci.yml`, en cada PR) también levantan un Supabase
local: migraciones + `seed.sql` (los tres usuarios de prueba, con la contraseña sintética `Semilla-Radar-2026`, que
solo existe en local) + el fixture sintético del importador (`npm run importar -- --archivo …`, ~1.200 personas con la
forma de los datos reales). El build se arma con la URL y la publishable key de ese stack. El `globalSetup` de
Playwright entra una vez por rol (`pruebas/sesiones.mjs`). Con Docker, en local:

```bash
npx supabase start
eval "$(npx supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY)=')"
export VITE_SUPABASE_URL="$API_URL" VITE_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY"
node importador/fixtures/generar.js /tmp/fixture.json
SUPABASE_URL="$API_URL" SUPABASE_SECRET_KEY="$SECRET_KEY" npm run importar -- --archivo /tmp/fixture.json
npm test
```

## Modelo y permisos

Todas las tablas viven en `public`, con RLS activa y GRANT explícitos: `anon` no recibe nada, `authenticated` recibe
solo lo que usa la app y `service_role` (la clave secreta del importador) lee y escribe todo. El rol de cada persona
está en `miembros`, nunca en `user_metadata`. Los helpers `private.es_miembro()` y `private.rol_actual()` viven en un
esquema que no se expone en la Data API. `es_miembro()` exige además que la sesión del JWT siga viva en `auth.sessions` y no
tenga más de `sesion_dias` días (S118).

| Tabla | Sin membresía | `equipo` | `admin` |
|---|---|---|---|
| `personas` | nada | lee; da de alta y borra **manuales**; edita `personalidad` y `foto` | igual que equipo |
| `cuentas` | nada | lee; agrega una red a cualquier persona (S35) **sin cifras** (`seg`, `er`, `tramo`, `audiencia`, `extra` en sus valores por defecto; en sus altas manuales sí las escribe) y borra las de personas manuales; edita `audiencia_manual` y `link`; **no** cambia `usuario` | además corrige `usuario` (la base guarda el anterior en `extra.alias`) |
| `contactos` (datos personales) | nada | lee y agrega (el contacto de un alta manual); no edita ni borra por la API (migración `permisos_minimos`): corrige RUT, teléfono, correo y dirección solo con la RPC `guardar_contacto` (S112). Desde S119 de la tabla lee solo `persona_id`, `tarifa` y las fechas: la fila completa, con `contacto_de` (hasta 1000 ids, con registro; sin tope en los creadores de sus campañas y para un admin; fuera de ellas, tope de 2000 personas por hora, VR016) y los conteos con `contar_con_dato`; `contactos_vistos` (Auditoría), solo admin. Al borrar una persona manual, su contacto se va en cascada | igual que equipo |
| `despachos` (datos personales) | nada | nada (S104; los escribe el importador); al borrar una persona manual, sus despachos quedan con `persona_id` en null | solo lee, sin `telefono` (permiso por columna, S104) |
| `campanas` | nada | lee; crea solo con `origen = 'radar'`; edita solo `nombre, cliente, desde, hasta, redes, extra, archivada_en`; **no borra** (S104: la app archiva). Lo que ve y edita, según los responsables (S81) | igual que equipo, en todas, y además borra |
| `campana_creadores`, `piezas` | nada | lee y escribe; el estado de un creador (`extra.estado`) va por la RPC `guardar_estado_creador` (security invoker, misma RLS) y, en lote, `guardar_estado_creadores`; el responsable de cada creador (`campana_creadores.responsable`, S84, solo alguien del equipo) por `asignar_creadores` | igual que equipo |
| `propuestas` | nada | lee y escribe todas; al crear, el dueño es quien crea | igual que equipo |
| `ediciones` (historial) | nada | lee y agrega a su nombre; no edita | además borra |
| `piezas_plan` (S87: las piezas comprometidas con fecha) | nada | lee, crea, edita (fecha, formato, red, orden) y borra las de las campañas que ve (S81); **no** escribe el estado: lo decide la base, que la deja `publicada` al registrarse su publicación (`private.vincular_pieza`) | igual, en todas |
| `historial` (S85: los cambios de cada ficha) | nada | lee lo de las fichas que ve: lo de un creador fuera de campañas y propuestas, todo; lo de una campaña o propuesta (también en la ficha del creador), solo si la ve (S81). **Nadie escribe**: solo los triggers | lee todo |
| `notas` (S85: las notas del equipo) | nada | lee las de cualquier creador y las de las campañas y propuestas que ve; agrega a su nombre en una ficha que ve; edita y borra (suave, `borrada_en`) solo las suyas; no hay DELETE | además borra (suave) o devuelve las de otros, sin cambiar su texto |
| `recordatorios` (S89: los recordatorios de cada uno) | nada | lee, edita (texto, para, pospuesto, hecho_en) y borra **solo los suyos**; crea a su nombre sobre un creador o sobre una campaña o propuesta que ve (S81). Hasta 200 sin hacer (VR012) | igual: tampoco ve los de otros (crea sobre cualquier campaña o propuesta) |
| `favoritos` (S91: la estrella de cada uno) | nada | lee, marca (tipo, ref, orden), ordena (orden) y quita **solo los suyos**. Hasta 50 (VR013) | igual: tampoco ve los de otros |
| `avisos` (S92: la bandeja de cada uno) | nada | lee, marca (`leido_en`, `archivado_en`) y borra **solo los suyos**; **no inserta**: los escriben los triggers | igual: tampoco ve los de otros |
| `config_equipo` (fila única) | nada | lee | lee y edita |
| `captura_config` (S98, fila única: la captura automática, apagada) | nada | lee | lee y edita (con "Exigir código", solo con aal2); `ultimo_aviso`, `version` y las firmas los pone la base |
| `capturas`, `capturas_reparto`, `historias_capturadas` (S98) | nada | lee las de las campañas que ve (S81) y las corridas sin campaña; **nadie escribe desde la API**: la función `captura` con la clave secreta | lee todo; tampoco escribe |
| `perfiles_metricas` (S98: seguidores por cuenta y día) | nada | lee; no escribe | igual que equipo |
| `actividad` | nada | registra la suya; no lee | lee todo |
| `importaciones` (S33: la bitácora del importador) | nada | nada (ni lee) | lee todo; no escribe |
| `filtros_guardados` (S42: los filtros de Creadores de cada uno) | nada | lee, crea, renombra y borra **solo los suyos** (`owner` lo pone la base) | igual que equipo: tampoco ve los de otros |
| `errores_cliente` (S48: errores de la app, ya limpios) | nada | registra los suyos (solo las columnas del error; `user_id` y `creado` los pone la base); no lee | registra y lee todo; nadie edita ni borra. Tope de 100 por persona y hora |
| `miembros` | nada | ve su propia fila | gestiona todo (salvo `user_id`, que lo pone la base); desde S64 la base no deja bajar ni borrar al último admin (trigger `miembros_siempre_un_admin`, SQLSTATE `VR001`) |
| Storage `fotos` (privado, ≤ 512 KB, webp/jpeg) | nada | ve, sube, reemplaza y borra en `personas/` | igual que equipo |
| Storage `historias` (S98, privado, ≤ 2 MB, jpeg/webp/png) | nada | ve las de las campañas que ve (primer segmento de la ruta); no sube ni borra (solo `service_role`) | ve todas |

Reglas que siguen los próximos slices:

- **Importador (S17):** escribe `personas`, `cuentas`, `contactos`, `campanas`, `campana_creadores`, `piezas`,
  `despachos` y `config_equipo.bench` con la clave secreta. Lo que no tiene columna propia va en la columna `extra`
  (`jsonb`) de cada tabla. El ER va en fracción. Nunca toca `cuentas.audiencia_manual`, `personas.personalidad`,
  `personas.foto`, `ediciones` ni `propuestas`.
- **Fotos (S21):** el editor achica a 256 px, exporta WebP (JPG si el navegador no sabe) y sube con upsert a
  `fotos/personas/<id>.webp`; la ruta queda en `personas.foto`. Se ven con URLs firmadas de 1 hora pedidas en lote
  (`createSignedUrls`, una petición por pantalla) y guardadas en memoria hasta 2 minutos antes de vencer. Límites:
  el cliente acepta imágenes de hasta 20 MB (antes de achicar) y el bucket, 512 KB y webp/jpeg. Los ids con caracteres
  raros (`ig:uno`) se escriben como `_3a_` en la ruta. No hubo migración: las políticas de S16 ya cubren subir,
  reemplazar y borrar. Importar mis datos sube las fotos en base64 a Storage y no pisa a quien ya tiene foto.
- **Concurrencia (S19):** `personas`, `campanas`, `propuestas` y `config_equipo` tienen `version`. Cada cambio real la
  sube sola; guardar con `… where id = X and version = <la leída>` y 0 filas afectadas = alguien guardó antes.
  Única excepción (S64): cuando el cliente confirma su lista (`confirmar_lista`), la propuesta pasa a `aprobada` sin
  subir la versión (la RPC marca `radar.cambio_del_cliente` y `tocar_version` lo respeta si solo cambió el estado), y
  solo desde `borrador` o `enviada`.
- **Autor y fecha (S19):** los pone siempre la base. `propuestas.updated_by`, y `created_by`/`updated_by` en `campanas`,
  `personas` y `cuentas`, los fija el trigger `private.firmar_cambio()` con `auth.uid()` (el cliente no puede guardar a
  nombre de otro ni cambiar quién creó algo; lo del importador queda sin autor). En `ediciones` la RLS exige
  `autor = auth.uid()` y el trigger `private.firmar_edicion()` fija `creado = now()`.
- **Usuario de una cuenta (revisión de B, migración `cuentas_del_equipo_v2`):** `cuentas.usuario_norm` lo calcula siempre
  la base (trigger `private.normalizar_cuenta`, la misma regla que `normU0`); lo que mande el cliente se sobrescribe.
  Corregir `usuario` es solo de un admin: el mismo trigger lo frena con 42501 si quien escribe es `authenticated` y no es
  admin (una política no ve la fila anterior). **Es el único freno**: desde `permisos_minimos` no hay política "solo
  admin" (se sumaba con OR a la de miembros y no frenaba nada) y `cuentas` tiene una política por comando. Al
  cambiarlo, el trigger guarda el handle anterior en `extra.alias` (lista, sin repetidos) y lo conserva aunque una
  carga reescriba `extra`. El alias lo pone solo la base: si el navegador lo manda al crear una cuenta, se descarta.
- **Columnas nuevas que edita el equipo:** en `personas`, `cuentas`, `propuestas`, `config_equipo` y `miembros` el
  UPDATE está dado por columna. Una columna editable nueva necesita su `grant update (columna)` en la migración.
- **Valores cerrados (S64):** `cuentas.red` solo acepta `INSTA`, `TIK_TOK`, `YOUTUBE` y `TWEET` (check
  `cuentas_red_valida`, las llaves de `RED` en `src/ui/redes.js`). Una red nueva se agrega en los dos lados.
- **Enlaces públicos (S53, S64):** `authenticated` no inserta en `enlaces_publicos`; se crean solo con
  `crear_enlace_publico` (security definer, `search_path = ''`): exige ser miembro, un tipo conocido y una fecha
  futura, y deja la vigencia en 90 días como máximo. `lista_publica` no entrega fotos: la página muestra iniciales.
- **Tablas nuevas:** en la misma migración, `enable row level security`, los GRANT explícitos y las políticas `to
  authenticated`. Nada se expone solo. Con columna `generated … as identity`, no `serial`: las secuencias no dan nada
  a `anon` ni a `authenticated`.
- **Funciones nuevas (migración `permisos_minimos`):** nacen sin EXECUTE para nadie salvo su dueño (revocación global a
  PUBLIC y, en `public`, a `anon` y `authenticated`). Cada una lleva su `grant execute … to …` en la misma migración; un
  helper de `private` que use una política RLS necesita `grant execute … to authenticated` o la política falla con
  42501. pgTAP `19_privilegios_por_defecto`: una función nueva no queda para anon y las 7 RPC públicas siguen.
- **Historial y notas (S85, migración `historial`):** cada cambio de una ficha (creador, campaña, propuesta) lo anota
  un trigger `after … for each row` (casi todos con `when`, así una importación que solo mueve seguidores, ER, tramo,
  `extra` o cifras no anota nada) que llama a `private.anotar` (security definer, sin EXECUTE para nadie): `actor =
  auth.uid()` (null = sistema), `origen` `equipo` / `sistema` / `cliente` (las RPC de la lista; `confirmar_lista` marca
  `radar.cambio_del_cliente`) / `creador` (el formulario), `accion` (código corto) y `detalle` (objeto ≤ 2 KB, **nunca** el
  valor de un RUT, teléfono, dirección, correo, depto, código postal ni contacto del agente: `private.campo_sensible`). Lo
  que se borra en cascada no deja fila. `notas`: exactamente una ficha, 1–4.000 caracteres, ≤ 20 menciones (el trigger
  `private.limpiar_menciones` deja solo a quien es del equipo y puede ver la ficha, `private.puede_ver`), en Realtime.
  La RPC `linea_de_tiempo(tipo, id, antes, límite, sistema)` (security invoker) las junta, más nuevas primero, sin lo
  del sistema por defecto y sin las notas borradas de otros; desde S86 (migración `linea_de_tiempo_fichas`) cada fila
  trae además su `persona_id`, `campana_id` y `propuesta_id`; desde la revisión v5 (migración
  `linea_de_tiempo_cursor`) pagina con el último evento entero (`p_antes`, `p_antes_clase`, `p_antes_id`), porque un lote
  deja muchas filas con la misma hora. `private.recuperar_historial()` (repetible: no duplica,
  por `historial.fuente`) migró la "Nota del equipo" del editor a `notas` y los eventos que ya se conocían
  (`recuperado = true`); `contactos.extra.nota_equipo` (la de la planilla) se queda donde está. pg_cron
  `limpiar-historial` (domingos 04:15 UTC): lo del sistema a los 180 días y las notas borradas a los 30. **Una tabla
  nueva que la ficha deba contar suma su trigger que llama a `private.anotar`.** pgTAP `22_historial.test.sql`.
- **Piezas comprometidas (S87, migración `piezas_plan`):** una fila por pieza que un creador se comprometió a publicar
  en una campaña (formato, red, fecha). El vínculo con la publicación vive en la base, así sirve igual para el Radar, el
  importador y la captura: al registrar una pieza con campaña (o asignársela), `private.vincular_pieza` deja `publicada`
  la pendiente de esa campaña y persona (o fundida), misma red si la tiene, formato compatible y fecha más cercana; si
  la publicación se borra o sale de la campaña, vuelve a `pendiente`. Una pieza comprometida nueva toma una publicación
  de su campaña que todavía no cumple ninguna. El historial (S85) cuenta el alta, la fecha y el estado. pgTAP
  `22_piezas_plan.test.sql`.
- **Mi día (S88, migración `esperando_cliente`):** la RPC `esperando_cliente()` (security invoker, `language sql stable`,
  EXECUTE solo `authenticated`) devuelve, por propuesta en `enviada` que se ve, `enviada_en` (el `created_at` más viejo
  de sus enlaces de lista activos: sin revocar, sin vencer, con usos), `ultima_respuesta` (la más nueva de
  `respuestas_cliente` de esos enlaces) y `confirmada`. Sin enlaces activos, `enviada_en` en null. La regla de
  "esperando" (los días de Ajustes) es de la app (`calculo/midia.js`). pgTAP `25_esperando_cliente.test.sql`.
- **Recordatorios (S89, migración `recordatorios`):** un recordatorio personal sobre exactamente una ficha
  (`persona_id`, `campana_id` o `propuesta_id`, cada una on delete cascade; el dueño también: borrar la cuenta se los
  lleva), con `texto` (≤ 280), `para` (cuándo aparece), `pospuesto` y `hecho_en`. RLS como `filtros_guardados` (S42):
  cada uno solo los suyos, ni un admin ve los de otro; crear exige ver la ficha. Tope de 200 sin hacer por persona con
  el trigger `private.tope_recordatorios` (security invoker, candado por persona, `VR012`). Sin Realtime ni Historial.
  pgTAP `26_recordatorios.test.sql`.
- **Favoritos (S91, migración `favoritos`):** la estrella de cada persona sobre un creador, una campaña o una propuesta:
  `owner` (default `auth.uid()`, FK on delete cascade), `tipo`, `ref` (el id como texto, sin FK: son tres tablas) y
  `orden`; clave primaria `(owner, tipo, ref)`. RLS como `filtros_guardados` (S42): cada uno solo los suyos. El cliente
  crea con `tipo, ref, orden` y edita solo `orden`. Tope de 50 por persona (`private.tope_favoritos`, `VR013`). Los de
  fichas que ya no existen los borra `private.limpiar_favoritos()`, que corre pg_cron (`limpiar-favoritos`, domingos
  04:30 UTC). Sin Realtime ni Historial. pgTAP `27_favoritos.test.sql`.
- **Avisos (S92, migración `avisos`):** la bandeja de cada persona: `para`, `tipo`, `de` (null: el cliente o el
  creador), la ficha, `nota_id`, `detalle` (`{n, …}`, nunca lo que escribió el cliente o el creador), `leido_en`,
  `archivado_en`, `creado`. Solo la escriben los triggers (`private.avisar`, security definer en `private`) al responder o
  confirmar el cliente, responder el formulario, asignar (campaña, propuesta, creadores, paso) o mencionar; nunca a quien
  hizo la acción. Las respuestas del cliente, las del formulario y los creadores asignados se agrupan en un aviso sin
  leer (`detalle.n`). RLS por `para`; sin INSERT por la API. En Realtime. `private.limpiar_avisos()` (pg_cron
  `limpiar-avisos`, domingos 04:45 UTC) borra los leídos de más de 90 días. pgTAP `31_avisos.test.sql`.
- **Captura automática: la base (S98, migración `captura_base`; diseño en `docs/captura-automatica.md`):** construida y
  **apagada**. `captura_config` (fila única creada por la migración: `encendida` false, topes US$20 al mes, 6 por
  campaña y 2 por corrida, `cierre_dias` 2, `enfriar_horas` 6, `dias_imagen` 180) la cambia solo un admin, con `version`
  (trigger `private.cambio_captura_config`: un cambio solo de `ultimo_aviso` no sube la versión). `capturas` (corridas:
  tipo, motivo, `run_id` único, estado, costo y si es definitivo; en Realtime), `capturas_reparto` (costo por campaña de
  una corrida de varias), `historias_capturadas` (solo las que coinciden con una campaña; sin textos ni otras cuentas;
  `imagen` empieza con su campaña) y `perfiles_metricas` (única por cuenta y día) las escribe solo la función `captura`
  (S99) con la clave secreta. `private.gasto_mes(mes)` y `private.gasto_campana(campana)` suman el mes calendario de
  Chile (invoker); `public.estado_captura()` y `public.gasto_campana(campana)` son las RPC del Radar (invoker, sin
  secretos, solo `authenticated`). **Los 6 jobs de pg_cron** (`captura-historias` `0 23 * * *`,
  `captura-posts-semanal` `0 10 * * 1`, `captura-posts-cierre` `0 11 * * *`, `captura-perfiles` `0 12 * * 1`,
  `captura-reconciliar` `30 12 * * *`, `captura-limpiar` `0 4 * * 0`, todos UTC) quedan siempre programados y llaman a
  `private.disparar_captura(tipo)` (security definer, sin EXECUTE para nadie), que no hace nada si la captura o el tipo
  están apagados (salvo `limpiar`) ni si faltan en Vault `captura_url` o `captura_cron_secret` (encendida, deja
  `ultimo_aviso = 'falta_vault'`); si está todo, un `net.http_post` con el header `x-radar-cron`, nunca la clave secreta.
  pg_net se crea en la migración; Vault se llena a mano al activar (§11 de `docs/captura-automatica.md`). pgTAP
  `29_captura_base.test.sql`.
- **Bitácora del importador (S33):** cada corrida de `npm run importar` (también `--fuente lefty-fotos`) deja una fila
  en `importaciones` (`fuente`, `inicio`, `fin`, `filas`, `cuentas`, `ok`, `detalle` jsonb) con **solo conteos**: el plan
  por tabla, lo escrito, los choques y los avisos; nunca filas ni datos de personas. La escribe únicamente el importador
  con la clave secreta (`service_role`): `authenticated` solo tiene SELECT y la política lo deja solo a un admin
  (`private.rol_actual()`), así que desde el navegador no se escribe nunca. Un `--dry-run` no deja fila; una corrida que
  se corta a mitad queda con `ok = false` y el tipo del error. Si la bitácora falla (por ejemplo, la migración de S33 no
  está aplicada), la carga igual termina y avisa con el código. La pestaña Eficiencia (solo admin, solo en B) la lee.

## El trabajo del equipo (S19)

Lo que antes vivía en el `localStorage` de cada navegador ahora está en la base y lo ve todo el equipo al recargar:

| Antes (navegador) | Ahora | Quién y cuándo |
|---|---|---|
| `radar_manuales` | `personas` (`origen='manual'`, id `man:<usuario>`) + `cuentas` + `contactos` | `created_by`, `created_at` |
| `radar_edits` | `ediciones`: una fila por campo cambiado; lo vigente es la última de cada campo y `valor: null` = volver a lo cargado | `autor`, `creado` |
| `radar_pers` | `personas.personalidad` | `updated_by`, `updated_at` |
| `radar_aud_<id>\|<red>` | `cuentas.audiencia_manual` | `updated_by`, `updated_at` |
| `radar_campanas` | `campanas` (`origen='radar'`) | `created_by`, `updated_by`, `updated_at` |
| `radar_propuestas` | `propuestas` (`brief`, `seleccion`, `version`) | `owner`, `updated_by`, `updated_at` |

- **Propuestas:** la que está abierta se guarda sola 1 s después del último cambio, con la versión leída. Si alguien la
  guardó antes, la base no cambia nada y la app avisa "Alguien más editó esta propuesta", con "Recargar".
- **Seguir donde quedé:** el Home ofrece la última propuesta o campaña con `updated_by` = quien entró.
- **Importar mis datos** (Más): sube el archivo de "Exportar mis datos" (S11). Aplica la regla `radar_er_v2` si el archivo
  no la trae, pasa los ids de personas fundidas al vigente, muestra qué entra y qué ya estaba, y lo que ya está igual no
  se vuelve a guardar: importar dos veces no duplica nada. Todo queda a nombre de quien importa y con la fecha de hoy.
- Siguen en el navegador solo las preferencias del aparato (`radar_tema`, `radar_son`, `radar_intro*`, `radar_tut`). Lo
  demás lo subió S20 (abajo).

La migración de S19 es `20261015200100_trabajo_compartido_firmas.sql`: agrega las columnas de autor y los triggers de
firma. Se aplica con el paso 3 de abajo (`npx supabase db push`); no toca filas existentes (las cargadas quedan sin autor).

## La configuración y la actividad (S20)

| Antes (navegador) | Ahora | Quién |
|---|---|---|
| `radar_cfg` | `config_equipo.cfg`: solo lo que difiere del valor medido (`bench`) | lee: miembros; guarda: admin |
| `radar_form` | `config_equipo.formulas`: solo las fórmulas cambiadas | lee: miembros; guarda: admin |
| `radar_noti` | `config_equipo.noticias` | lee: miembros; publica y borra: admin |
| `radar_equipo` | `config_equipo.equipo` (texto de quién hace qué; no da acceso) | lo edita un admin en Auditoría |
| `radar_uso` | `actividad`: una fila por evento, a nombre de quien entró (`user_id`, `creado` los pone la base) | registra: cada uno lo suyo; lee: admin |

- **Configuración:** uno para todo el equipo. Guardar exige la `version` leída (si otro admin guardó antes, la app avisa
  y no pisa nada), se aplica al tiro en esa pantalla e invalida los cachés de estadística; el resto la ve al recargar. A un
  miembro `equipo` la app le muestra los valores sin poder cambiarlos. Un valor fuera de rango se corrige en memoria al
  cargar; solo un admin guarda la corrección.
- **Actividad:** `sesion`, `vista` (`{vista}`), `ficha`, `alta` y `edicion` (`{persona_id}`), `busqueda` (sin el texto),
  `duelo` (`{personas}`), `campana` y `tiempo` (`{seg}`: el tiempo con la pestaña a la vista, de a 5 minutos o al dejarla).
  Solo ids y tipos. La app junta los eventos y los manda en lote cada 30 s y al ocultar o cerrar la pestaña. Auditoría
  (solo admin) la muestra por persona y período.
- **El `radar_uso` de un archivo de S11 no se importa:** medía un navegador, no a una persona, y no se puede atribuir a
  nadie con certeza.
- S20 no tiene migración: `config_equipo` y `actividad` ya venían con sus columnas y su RLS desde S16. El seed suma un
  cuarto usuario sintético (`ficticio.actividad@vonraab.com`, `equipo`) para el E2E de Auditoría. Desde S81 hay un quinto
  (`ficticio.equipo2@vonraab.com`, `equipo`, rol de prueba `equipo2`): la persona ajena o asignada en los E2E de responsables.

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

   Los advisors (también en el dashboard, **Advisors → Security Advisor**) **no** dicen `No issues found`: en
   producción hay avisos esperados, cada uno con su motivo. La tabla está en `docs/runbook.md` §9, "Los avisos
   esperados del Security Advisor" (17 antes de la v4, 19 con ella). Lo que hay que mirar es si aparece uno que **no**
   esté en esa tabla. En la CI (`db advisors --local`, workflow `supabase`) estos avisos no salen y se sigue exigiendo
   cero.
3. **Nunca** uses `db push --include-seed` ni `db reset --linked`: el primero carga los datos sintéticos en
   producción; el segundo borra la base real.

### 4. Login con email y contraseña (S18)

Sin Google (decisión del 2026-10-14): cada persona entra con su correo y una contraseña. **No hay registro**: las
cuentas las crea un admin. En el dashboard del proyecto `von-radar`:

1. **Authentication → Sign In / Providers:**
   - **Email:** activado (es el login con contraseña). **Confirm email** puede quedar activado: las cuentas que crea
     el admin nacen confirmadas.
   - **Allow new users to sign up:** **desactivado**. Así nadie se crea una cuenta solo, ni desde la app ni por la API.
   - **Anonymous sign-ins:** desactivados. **Google** y los demás proveedores: desactivados.
2. **Authentication → Sign In / Providers → Email** (o **Auth → Password security**, según la versión del dashboard):
   - **Minimum password length:** `6` (S59: el mínimo de Supabase; decisión del equipo, herramienta interna).
   - **Password requirements:** *No required characters* (sin mayúsculas, dígitos ni símbolos obligatorios).
   - **Prevent use of leaked passwords** (protección contra contraseñas filtradas, contra HaveIBeenPwned): actívala.
     Requiere el plan **Pro** o superior; si el proyecto está en Free, queda pendiente hasta subir de plan.
3. **Authentication → Rate Limits:** deja los valores por defecto (limitan los intentos de inicio de sesión por IP).
4. **Authentication → Hooks → Add hook → Before User Created → Postgres:** esquema `private`, función
   `antes_de_crear_usuario`. Frena cualquier registro por la API pública de alguien que no esté en `miembros` (por si
   el registro se reabriera por error). **Ojo:** la API admin (lo que usa **Add user**) no pasa por este hook; ahí la
   barrera es la RLS: una cuenta sin fila en `miembros` entra pero ve "No tienes acceso" y la base no le da filas.
5. **Authentication → URL Configuration:**
   - **Site URL:** la URL de producción del Radar en Vercel.
   - **Redirect URLs:** solo la de producción, `https://von-radar.vercel.app/**` (y el dominio propio, si lo hay), sin
     comodines (S70): un comodín de previews deja que cualquiera con un proyecto de Vercel cuyo host calce reciba los
     enlaces de Auth. Ni previews ni `localhost`: en local se usa el Supabase local. Ver `docs/despliegue.md`, paso 2 y
     "Agregar un dominio propio". Desde S80 los buzones `@vonraab.com` son reales y Auth manda
     dos correos (la invitación al crear un usuario y la recuperación de **Enviar enlace**), pero su enlace se arma con
     el **Site URL** (`<Site URL>/crear-clave?…`), no con un Redirect URL: sigue sin hacer falta ninguno más. Nadie
     puede pedir ese correo por su cuenta (la pantalla de acceso no lo ofrece): solo lo manda un admin, así que tener
     el buzón de alguien no alcanza para tomar su cuenta.
6. **Integrations → Data API → Settings:** los esquemas expuestos deben ser solo `public` y `graphql_public`. `private`
   nunca se expone.

### 5. Agregar al primer admin y crear las cuentas

Primero la fila en `miembros`, después la cuenta (si se hace al revés, la cuenta igual queda vinculada al agregar la
fila, pero mientras tanto ve "No tienes acceso").

1. **SQL Editor:**

   ```sql
   insert into public.miembros (email, rol, nombre)
   values ('tu.nombre@vonraab.com', 'admin', 'Tu nombre');
   ```

   El correo tiene que ser `@vonraab.com` (la tabla lo exige). El rol es `equipo` o `admin`.
2. **Authentication → Users → Add user → Create new user:** el mismo correo y una **contraseña temporal** (6 o más),
   con **Auto Confirm User** marcado. Pásale la contraseña por un canal
   privado (nunca por un issue, un PR ni un chat compartido).
3. La persona entra al Radar y cambia la contraseña en **Más → Cambiar mi contraseña** (S65: pide la actual y una
   nueva de 6 o más). Desde ahí el admin repite los pasos 1 y 2 para el resto del equipo.

**Desde S59** un admin hace los pasos 1 y 2 (y cambiar la clave o el rol, o eliminar a alguien) desde el Radar, en
la versión B: **Ajustes → Usuarios**. Por detrás llama a la Edge Function `admin-usuarios`
(`supabase/functions/admin-usuarios/`), que exige la sesión de un admin y usa la clave secreta que Supabase le inyecta.
Se despliega una vez con `npx supabase functions deploy admin-usuarios --project-ref <ref>` (toma `verify_jwt = false`
de `config.toml`: la función valida la sesión ella misma). **Desde S64** la función traduce el freno de la base (`VR001`, "tiene que quedar al menos un
admin") y a un admin lo baja de rol antes de eliminarlo: hay que volver a desplegarla después de mergear S64.
**Desde S65**, cambiarle la clave a alguien **cierra todas sus sesiones abiertas** (la RPC `cerrar_sesiones` de la
migración `cerrar_sesiones`, solo para la clave secreta): al recargar, tiene que volver a entrar con la nueva. Crear
un usuario cuya cuenta de Auth ya existía sin fila en `miembros` le crea la fila con el rol pedido y le pone la clave
escrita. La propia clave no se cambia en Usuarios sino en **Más → Cambiar mi contraseña** (en A y en B). Hay que
aplicar la migración y **volver a desplegar la función** después de mergear S65.

**Si alguien olvida su contraseña** (S80): un admin le manda un enlace con **Ajustes → Usuarios → Enviar enlace**
(un correo de Auth con el enlace a `/crear-clave`, que dura 24 horas). Sin SMTP configurado, el admin se la cambia en
**Cambiar contraseña** y se la pasa por un canal privado; la persona entra y la cambia en **Cambiar mi contraseña**.

Para sacar a alguien a mano: borra su fila de `miembros` (deja de ver datos al instante, con la misma sesión) y después su
usuario en **Authentication → Users**.

Desde S80 Auth manda los correos para crear la contraseña por el SMTP del proyecto (el buzón de la agencia en Google
Workspace), con las plantillas de `supabase/templates/`: `docs/despliegue.md`, paso 7. En local y en la CI caen en el
buzón de pruebas del Supabase local (Mailpit, `http://127.0.0.1:54324`): ninguno sale de la máquina.

### 6. Variables en Vercel (S18)

En Vercel → el proyecto del Radar → **Settings → Environment Variables**, para **Production** y **Preview**:

| Variable | Valor |
|---|---|
| `VITE_SUPABASE_URL` | La Project URL (`https://<ref>.supabase.co`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | La publishable key: **Settings → API Keys → Publishable key** (`sb_publishable_…`) |

Nunca la clave secreta (`sb_secret_…`) ni la `service_role`: todo lo que empieza con `VITE_` termina en el navegador.
Después de agregarlas, vuelve a desplegar (Vite las lee al armar). Sin ellas el build igual sale, pero la app muestra
"Falta la configuración".

### 7. Comprobar

- Sin sesión, la app muestra solo la pantalla de entrar.
- Con el admin del paso 5 el login funciona, carga los datos y en **SQL Editor**
  `select email, user_id from public.miembros;` muestra su `user_id` lleno.
- Una cuenta que no esté en `miembros` ve "No tienes acceso" y nada más.

## Cargar los datos: el importador (S17)

`importador/` carga a Supabase los datos del JSON de origen (desde S23 fuera del repo): las mismas **6.504 personas** que muestra
la app (las 6.513 plantillas del JSON, juntas por usuario con `fundirPersonas`) y todo lo que cuelga de ellas. Corre en
**tu máquina**, con la clave secreta del proyecto: nunca en el navegador y nunca en un PR.

**El formato del JSON** (campos obligatorios, tipos, unidades —el ER va en fracción—, redes válidas y un ejemplo
sintético mínimo) está en [docs/formato-json.md](formato-json.md). Hoy ese JSON lo produce la agencia fuera del repo:
el import directo desde el export de Lefty es **S73**, pendiente de un archivo de ejemplo (PRD v4, §4.3).

**El cruce con las campañas (S94):** al final de cada carga que verifica bien (no con `--dry-run`), el importador
llama a `public.cruzar_publicaciones()` (migración `cruzar_publicaciones`): asigna su campaña a las publicaciones sin
campaña que calzan con una sola (por período, keyword como hashtag o mención de las cuentas de la marca), lo que deja
publicadas sus piezas comprometidas, y revisa #ad, hashtag y mención de cada publicación de campaña
(`piezas.extra.chequeo`). Imprime una línea "Cruce con las campañas: …" y guarda el resumen en
`importaciones.detalle.cruce`. Si la migración no está, avisa (`cruce: no se pudo cruzar`) y la carga igual queda bien.
Del texto de cada post se guarda `piezas.extra.texto` (hashtags, menciones, si declara la publicidad), sin el caption.

### Pasos para el usuario: cargar los datos reales

Hace falta el proyecto creado y las migraciones aplicadas (pasos 1 a 3 de arriba). No necesita el login ni el hook.

1. **La clave secreta.** En el dashboard, **Settings → API Keys → Secret keys → Create new secret key** (nómbrala
   `importador`). Es la que empieza con `sb_secret_`. Salta la RLS: no la pegues en el chat, un commit, un issue ni un PR.
2. **El `.env`** de la raíz del repo (no se versiona; si no existe, `cp .env.example .env`):

   ```bash
   SUPABASE_URL=https://<ref>.supabase.co     # o deja VITE_SUPABASE_URL: es la misma URL
   SUPABASE_SECRET_KEY=sb_secret_…
   IMPORTADOR_ARCHIVO=/ruta/fuera/del/repo/datos.json   # obligatoria desde S23: el JSON ya no está en el repo
   ```

3. **Mira qué haría, sin escribir nada:**

   ```bash
   npm ci
   npm run importar -- --dry-run
   ```

   Imprime, por tabla, cuántas filas crearía, actualizaría y dejaría igual. En un proyecto recién creado todo es "crea",
   salvo `config_equipo`: su fila única ya existe (la crea la migración) y el importador la actualiza.
   Antes revisa el archivo (2026-11-18, `importador/revision.js`): **se detiene** si falta lo esencial (una persona sin
   id o sin usuario, una cuenta sin red o con una red que la base no acepta) y **avisa con conteos, sin detenerse**, de
   ER de 100 % o más, 0 seguidores, números escritos como texto (`"15.000"`) y fechas raras. Con el JSON actual salen
   avisos de ER sobre 100 % (en producción hay 72 personas así, piezas virales): son esperables. Detalle en
   [docs/formato-json.md](formato-json.md), "La revisión previa".
4. **Cárgalo:**

   ```bash
   npm run importar
   ```

   Carga en orden de claves foráneas y, al terminar, vuelve a leer la base y verifica cada tabla contra el JSON. Termina
   con `Listo: la base coincide con el JSON en las 8 tablas.`; si algo no cuadra, sale con error.
5. **Comprueba que quedó al día** (opcional): `npm run importar -- --dry-run --sin-cambios` sale con 0 si no hay nada
   que crear ni actualizar.

Conteos que deben salir con el JSON actual: `personas` 6.504 · `cuentas` 6.551 · `contactos` 6.504 · `campanas` 2 ·
`campana_creadores` 32 · `piezas` 28 · `despachos` 267 (56 cruzados con una persona) · `config_equipo` 1 (solo su `bench`).
`campana_creadores` tiene una fila por persona ya fundida; `campanas.influencers` conserva el número que traía el JSON
(41), calculado antes de fundir las plantillas.

Si se corta a mitad (la red, el computador): vuelve a correr `npm run importar`. Es idempotente.

Lo único que el importador imprime son **conteos**. Si algo falla, el error trae el código de Postgres y el nombre de la
tabla o de la restricción, nunca datos de las filas. Un error inesperado muestra solo su tipo; `--depurar` imprime el
detalle técnico (puede traer datos: no lo pegues en un PR).

### Respaldo y datos fuera del repo (S23)

`src/datos/datos.json` ya no existe en el repo. Pasos del usuario, antes de la parte 2 de S23 (reescribir el historial):

1. **Respaldo cifrado fuera del repo** del JSON de origen y de los exports (xlsx) de Lefty, en el lugar que defina el
   usuario (por ejemplo, un volumen cifrado o un gestor de contraseñas con adjuntos). Hazlo tú: ni Claude ni la CI lo hacen.
2. Deja el JSON en una carpeta **fuera del repo** y apunta `IMPORTADOR_ARCHIVO` a ella en el `.env`.
3. La CI (job `chequeos`, `scripts/chequeo-datos.js`) falla si se versiona un `*.xlsx`, un `datos.json`, un
   RUT chileno o un correo fuera de `@vonraab.com` y de los dominios de ejemplo. `.gitignore` también los excluye.

### Opciones, variables y códigos de salida

| Opción | Qué hace |
|---|---|
| `--dry-run` | Cuenta qué crearía, actualizaría y dejaría igual en cada tabla. No escribe nada |
| `--archivo <ruta>` | JSON con la forma `{meta, personas}`. Si no se pasa, `IMPORTADOR_ARCHIVO` del `.env`; sin ninguna de las dos, el importador se detiene |
| `--sin-cambios` | Sale con error si había algo que crear o actualizar: es la prueba de idempotencia |
| `--fuente <json\|lefty\|lefty-fotos>` | `json` por defecto. `lefty` todavía no está implementada (ver más abajo). `lefty-fotos` carga las fotos de perfil (S24, ver más abajo) |
| `--limite N` · `--reemplazar` | Solo con `lefty-fotos`: procesar como mucho N fotos, y sobrescribir también las que ya hay |
| `--depurar` | Imprime el detalle técnico de un error inesperado |

| Variable (`.env`) | Para qué |
|---|---|
| `SUPABASE_URL` | URL del proyecto. Si falta, se usa `VITE_SUPABASE_URL` |
| `SUPABASE_SECRET_KEY` | La clave secreta (`sb_secret_…`; también sirve la `service_role` legacy). Se rechaza una clave publicable |
| `IMPORTADOR_ARCHIVO` | Ruta del JSON de datos, fuera del repo. Obligatoria (salvo `--archivo`) |
| `LEFTY_EXPORT` | Ruta del export de Lefty (xlsx o csv) con la foto de perfil, solo para `lefty-fotos` (S24) |

Códigos de salida: `0` bien · `1` falló la carga, la verificación no cuadra o hay un choque con trabajo del equipo · `2`
uso incorrecto o una barrera de seguridad.

### Qué carga y dónde

| Del JSON | A la tabla | Cómo |
|---|---|---|
| `personas[]` (las de un mismo usuario se funden) | `personas` | `id`, `usuario`←`u`, `usuario_norm`←`normU0(u)`, `nombre`←`nom`, `tramo`, `seg`, `er` (fracción), `comuna`, `nicho`←`contacto.nicho`, `origen='import'`. **Todo lo demás del objeto va entero a `extra`**: `ini`, `redes`, `tramo_lbl`, `sc`, `er_decl`, `ficha_envio`, `fee`, `likes`, `coms`, `score`, `muj`, `edades`, `edad_top`, `paises`, `ciudades`, `posts_tot`, `n_camp`, `emv_hist`, `activado`, `invitada`, `tiene_email`, `tiene_agente`, `labels`, `d_seg`, `d_er`, `marcas`, `clientes` y, en las fundidas, `ids` (los id de todas sus plantillas), `fundida` y `er_dudoso` |
| `personas[].cuentas[]` | `cuentas` | `red`, `usuario`←`u`, `usuario_norm`, `link`, `seg`, `er`, `tramo`; `audiencia` = `{edades, paises, ciudades, muj}` (solo lo que trae); el resto (`sc`, `posts`, `likes`, `coms`, `score`) a `extra` |
| `personas[].contacto` | `contactos` (una por persona con contacto) | `rut`, `telefono`, `direccion`, `email`, `tarifa`; el resto (`origen`, `nombre_ficha`, `comentario`, `nicho`, `comuna`, `pais`, `website`, `rut_ok`, `estado`, `quiere_regalo`, `cumple_requisitos`, `filtrado`) a `extra` |
| `meta.campanas[]` | `campanas` | todas sus columnas, con `origen='import'` |
| `personas[].hist[]` | `campana_creadores` | `campana_id` por nombre (`hist.c` = `campanas.nombre`), `activado`←`act` ("publicó"), `piezas`←`pub`, `publico`←`pub > 0`, `impresiones`←`imp`, `emv`; `extra` = `{cli, tipo, desde, redes}` |
| `personas[].top_posts[]` | `piezas` | `red`←`network`, `tipo`, `fecha`, `link`, `impresiones`, `alcance`←`reach`, `likes`, `comentarios`, `compartidos`←`shares`, `er`, `emv`←`emv_clp`; `extra` = `{hashtags, menciones, likes_ocultos, caption}`. El JSON no dice de qué campaña es cada pieza: al **crear** una, `campana_id` se asigna solo si de las campañas del creador (del JSON y de la base) exactamente una tiene un período que incluye la fecha de la pieza y ninguna está sin período (2026-11-18, `importador/campana-de-pieza.js`); si no, queda en null. El resumen dice cuántas piezas nuevas quedaron con campaña y cuántas sin asignar |
| `meta.despachos.filas[]` | `despachos` | `archivo`, `hoja`, `lote`, `nombre`, `rut`, `telefono`, `comuna`, `producto`, `bultos`; `persona_id` por `metaid` (el de cualquier plantilla fundida) o, si no, por `handle`; `extra` = `{fila, rut_ok, metaid, handle}` |
| `meta.bench` | `config_equipo.bench` | la fila única (la crea la migración) |
| *(la corrida misma)* | `importaciones` | S33: una fila por corrida con sus conteos (fuente, inicio, fin, filas, cuentas, ok, detalle). No con `--dry-run` |

**No se carga** el resto de `meta`: `generado`, `capturas`, `historia`, `n_*`, `eficiencia`, `eficiencia_red`, `universo`,
`sin_publicar`, `fuentes` y los agregados de `despachos` (`n`, `bultos`, `cruzados`, `rut_malos`, `por_*`, `archivos`). Son
derivados de las tablas de arriba o metadatos del archivo, y la capa de datos (S18) los calcula de lo que lee. Un ejemplo
de control: `cruzados` es la cuenta de `despachos` con `persona_id`, y sale 56, igual que en el JSON.

### Idempotencia y trabajo del equipo

Cada tabla tiene su **clave natural**, que es la del upsert: `personas.id` · `cuentas (red, usuario_norm)` ·
`contactos.persona_id` · `campanas.id` · `campana_creadores (campana_id, persona_id)` · `piezas (persona_id, link)` ·
`config_equipo` (fila única). `despachos` no tiene `UNIQUE` en la base: su clave es `(archivo, hoja, extra.fila)`, la
posición de la fila dentro de su planilla, que el importador lleva a mano y que también marca las filas que cargó él.

- Antes de escribir, el importador lee la base y **solo escribe lo que hay que crear o actualizar**. Lo que ya está igual
  no se toca: una segunda corrida no escribe nada y reporta 0 cambios, y `version` y `updated_at` no se mueven.
- **Nunca toca** `personas.personalidad` ni `personas.foto`, `cuentas.audiencia_manual`, el `campana_id` de una pieza que ya
  está en la base (solo lo pone al crearla, si no hay duda; las 28 piezas sin campaña de producción no se corrigen solas),
  `despachos.fecha`, `config_equipo.cfg/formulas/noticias/equipo`, ni las tablas `ediciones`, `propuestas`, `actividad` y
  `miembros`. Tampoco las personas ni las campañas manuales del equipo, ni las filas de `despachos` sin `extra.fila`.
- **Las llaves del equipo en `extra` (S61):** al actualizar `campana_creadores` o `piezas`, `extra` es el de la base con
  lo del JSON encima, y las llaves que escribe el Radar quedan siempre como están (`extraDelEquipo` en
  `importador/tablas.js`: `estado`, `piezas_por_formato`, `redes_seguir`, `canje` y `formulario`; en piezas, `origen` e
  `id_red`). Una fila cuyo único cambio sería pisarlas cuenta como igual.
- **Choque:** si una fila del JSON pisaría algo del equipo (una persona o campaña manual con el mismo id, una cuenta que ya
  es de otra persona), no escribe **nada**, dice cuántas son y en qué tablas (`personas 1, cuentas 2`: solo conteos) y
  sale con error. Se revisan a mano.
- **El id de una persona fundida no cambia entre exports (2026-11-18):** `fundirPersonas` toma como base la plantilla
  con más seguidores, y su id es `personas.id`. Si en el export siguiente otra plantilla de la misma persona la supera,
  antes de repartir filas el importador mira cuáles de sus ids (`p.ids`) ya son personas con `origen='import'`
  (`idsEstables` en `importador/mapeo.js`): si es una, la persona y todas sus filas (cuentas, contacto, campañas, piezas
  y despachos) siguen con ese id; si son varias, manda la dueña de sus cuentas en la base. Si sus cuentas están
  repartidas entre varias, no elige ninguna: esas cuentas siguen contando como choque y el resumen lo avisa con un
  conteo. Una persona manual nunca se adopta.
- **No borra.** Lo que desaparezca del JSON se queda en la base (puede tener ediciones encima). Si un creador cambia de
  usuario en una exportación, `cuentas` (red + usuario) crea la cuenta nueva y la vieja queda: se arregla a mano.
- **Usuarios corregidos por un admin:** antes de planear, una fila del JSON cuyo `(red, usuario_norm)` no está en la
  base pero sí en el `extra.alias` de una cuenta de la misma red se toma como esa cuenta (con el usuario y el link que
  corrigió el admin), así la carga siguiente no la duplica ni suma dos veces sus seguidores (`importador/alias.js`).
- **Seguidores que trajo la captura automática (S101):** una cuenta con `extra.seg_fuente = 'apify'` y `seg_fecha`
  posterior a la fecha de los datos del archivo (`meta.generado`; si no viene, el día de la carga) conserva `seg` y `er`,
  y su persona suma la diferencia (`importador/seguidores.js`). Si el archivo es del mismo día o más nuevo, gana y la
  cuenta pasa a `seg_fuente: 'export'` con la fecha del archivo. El resumen dice cuántas se respetaron
  ("Seguidores: N cuentas quedaron con la cifra de Apify, más nueva que la del archivo.").
- Una pieza sin link no se puede cargar de forma idempotente (la clave es persona + link): se omite y el resumen lo
  avisa con un conteo. Una repetida se carga una vez.

### Barreras de seguridad

- La clave se lee solo del `.env` (que no se versiona) o de las variables de la CI. No se imprime, y ningún error la cita.
- Rechaza una clave publicable (`sb_publishable_…` o la `anon` legacy): no salta la RLS y no podría escribir.
- **En la CI** (variable `CI`) solo carga el fixture sintético y solo contra el Supabase local: los datos reales no se
  cargan nunca desde un PR. Un fixture sintético, por su lado, solo se carga en un Supabase local, nunca en un proyecto real.
- `--dry-run` también pasa por las barreras, y lo único que imprime son conteos.

### Cómo se verifica en la CI

El job `importador` de `.github/workflows/supabase.yml` levanta un Supabase local solo con las migraciones (sin seed) y, con
la clave secreta de ese stack (la saca de `supabase status -o env` y la enmascara), carga un **fixture sintético** con la
misma forma que el JSON real (`importador/fixtures/sintetico.js`: 1.250 plantillas que se funden en 1.235 personas,
valores inventados). Comprueba, contando la base por fuera del importador:

1. el `--dry-run` no escribe nada (los conteos de las tablas son los mismos antes y después);
2. la primera corrida carga las 8 tablas con los conteos esperados y la verificación cuadra;
3. la segunda corrida reporta 0 cambios (también con la clave `sb_secret_`, la que usas tú);
4. el trabajo del equipo (personalidad, foto, audiencia manual, ediciones, propuestas, altas manuales, campañas y
   configuración del equipo) sobrevive a una carga con novedades, también sobre las filas que esa carga sí actualiza;
5. las barreras frenan y no escriben nada.

Los tests de Vitest (`npx vitest run`) cubren el mapeo, el plan, la carga contra una base en memoria y la línea de comandos.

### Paso 2: los exports de Lefty

Todavía no está implementado: la §9.3 del PRD lo deja hasta tener archivos de ejemplo del "motor" actual, y el import
directo desde el export es S73 (PRD v4, §4.3), pendiente de ese archivo de ejemplo. Lo que sí está
es el contrato en `importador/fuentes/lefty.js` (qué tiene que devolver una fuente y qué reglas respetar), así que cuando
lleguen los archivos solo falta traducirlos a esa forma: el mapeo, el plan, la carga y la verificación son los mismos.
`npm run importar -- --fuente lefty` dice que todavía no existe.

### Fotos de perfil desde el export de Lefty (S24)

Lefty exporta la foto de perfil de cada cuenta: es la fuente oficial de la agencia y corresponde a la **cuenta exacta**
(red + usuario), no a un parecido de un buscador. La carga las baja, las deja en `fotos/personas/<id>.webp` (256 px,
webp, la misma regla de S21) y guarda la ruta en `personas.foto`. Las URLs de foto **vencen en horas o días**: por eso
se descargan al correr y nunca se guarda solo la URL. Corre en tu máquina, con la clave secreta; nunca en la CI con datos reales.

#### Pasos para el usuario

1. **Exporta desde Lefty** las cuentas con su foto, en **xlsx o csv**, con una fila por cuenta. El archivo tiene que traer
   tres columnas, que se detectan por su encabezado (en español o en inglés, mayúsculas y acentos no importan):
   - la **red**: "Red", "Plataforma", "Network", "Platform"…
   - el **usuario**: "Usuario", "Nombre de usuario", "Username", "Handle"… (con o sin `@`, o el link del perfil)
   - la **foto**: "Profile picture", "Avatar", "Picture", "Foto", "Foto de perfil"…

   Se usan solo las filas de Instagram y TikTok. Si no encuentra la columna de foto, termina con un error que lo dice.
   Corre la exportación en el momento de cargar: las URLs de foto duran poco.
2. **Guarda el archivo fuera del repo** (por ejemplo en `~/Descargas`) y pon su ruta en el `.env`:

   ```bash
   LEFTY_EXPORT=/Users/tu-usuario/Descargas/export-lefty.xlsx
   ```

   Nunca lo copies al repo ni lo pegues en un PR o en el chat.
3. **Mira qué haría, sin descargar ni subir nada:**

   ```bash
   npm run importar -- --fuente lefty-fotos --dry-run
   ```
4. **Prueba con pocas** (opcional) y luego carga todo:

   ```bash
   npm run importar -- --fuente lefty-fotos --limite 10
   npm run importar -- --fuente lefty-fotos
   ```

Imprime solo conteos: `calzadas` (filas del export que son una cuenta del Radar), `sin calce`, `subidas`, `saltadas`,
`fallidas` y cuántas personas quedan sin foto (con el motivo de las fallidas: `http`, `no_imagen`, `timeout`…, nunca
nombres ni URLs). Si hubo fallidas, sale con código 1: es lo normal cuando una URL ya venció; vuelve a exportar y corre de
nuevo, lo ya subido no se repite.

Reglas:

- **Idempotente y sin pisar al equipo:** una persona que ya tiene `personas.foto` (puesta a mano o por una corrida
  anterior) se salta y ni siquiera se descarga. `--reemplazar` las sobrescribe igual.
- Una persona con varias cuentas en el export (Instagram y TikTok) recibe la foto de la primera fila que calce.
- Cada imagen se valida (`image/*`, máximo 20 MB), se descarga con 4 en paralelo, con timeout de 15 s y hasta 3
  intentos con espera creciente ante errores pasajeros (red, 5xx, 429). Una URL vencida (403, 404) no se reintenta.
- Las barreras del entorno son las de siempre (ver arriba). Un export cuyas fotos viven en `127.0.0.1` se trata como
  sintético y solo corre contra un Supabase local: así lo usa la CI.

Cómo se prueba: Vitest cubre la detección de columnas (csv y xlsx sintéticos), el calce, la descarga con un servidor de
imágenes local y los reintentos. En la CI, el job `importador` de `supabase.yml` corre `importador/prueba-ci-fotos.mjs`
contra el Supabase local: con 3 fotos servidas por un servidor local sube las 3 (webp de 256 px en Storage y la ruta en
`personas.foto`), una segunda corrida no sube nada, una foto puesta a mano no se pisa, y `--dry-run` no descarga ni escribe.
