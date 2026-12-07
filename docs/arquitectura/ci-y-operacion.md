# CI y operación

Los workflows de GitHub Actions, el merge automático, el detector de claves, la operación (respaldo, vigía, Supabase sin
pausas) y los scripts de producción. Lo que hace quien administra está en `docs/operacion.md` y `docs/runbook.md`; el
estado de hoy (Actions en pausa) en `docs/ESTADO.md`.

## Los workflows

- `ci.yml` (cada PR, push a `main` y `workflow_dispatch`): los jobs `ci` (lint, typecheck, unitarios, builds, puente,
  tipos de la base, E2E) y `chequeos` (datos personales, detector de claves y `npm audit --omit=dev --audit-level=high`:
  las dependencias de producción sin vulnerabilidades altas ni críticas). **Tipos de la base** (S116, PT-2): tras
  "Levantar Supabase local", `node scripts/tipos-de-la-base.mjs --revisar --url <DB_URL de supabase status>` lee el
  catálogo de ese Postgres con el psql del runner y falla si `src/datos/tipos-de-la-base.js` no está al día (dice qué
  líneas cambian; la URL no se imprime). Lo que solo trae Supabase en `public` se filtra en el script
  (`LO_DE_SUPABASE`).
- `supabase.yml` (cambios de la base): un solo job, `Migraciones, seed y RLS`.
- `merge-automatico.yml` (al terminar los checks): mergea los PR con `automerge`.
- `supabase-sin-pausas.yml` (lunes y jueves): que el proyecto de Supabase no se pause.
- `respaldo-semanal.yml` (domingo): el respaldo cifrado.
- `vigilancia-produccion.yml` (diaria): la vigía; abre un issue `vigia` si producción falla.
- `claves-historia.yml` (lunes y a mano): gitleaks sobre todas las ramas y toda la historia (~8 min), con el mismo
  binario que `ci.yml`. Ve lo que se empujó directo a una rama sin PR. Seguridad en capas: [hooks.md](../hooks.md).

- Todas las actions van por SHA. Antes de tocar un workflow, `actionlint`. `scripts/workflows.test.js` fija lo de abajo.

## `supabase.yml`

- Un solo job con un solo `supabase start` y tres fases:
  - A: seed comprobado, pgTAP, advisors y API sobre lo que deja start, sin `db reset`;
  - B: importador desde `db reset --no-seed` (con `node importador/prueba-ci.mjs cruce`, S94);
  - C: respaldo y restauración desde `db reset` + fixture.
- B y C corren aunque falle otra fase (`!cancelled()`) y dentro de cada fase cada paso espera al anterior
  (`steps.<id>.outcome == 'success'`).
- `scripts/workflows.test.js` fija eso y que cada check exigido por el merge automático exista como check de un job.

## Merge automático (S52)

- Un PR con la etiqueta `automerge` (`gh pr edit <n> --add-label automerge`) se mergea solo a `main`
  (`.github/workflows/merge-automatico.yml`) cuando no es draft, no tiene conflictos y en su último commit `ci`,
  `chequeos` y, si corrió, `Migraciones, seed y RLS` (el único job de `supabase.yml`) están en verde, sin otro check
  pendiente ni en rojo.
- El filtro va en el `if` del job (un job saltado no se cobra): `workflow_run` solo en verde, fuera de `main` y desde
  `pull_request` o `push`; `check_suite` solo en verde, fuera de `main`, con un PR y que no sea de Dependabot.
- Dependabot propone una vez al mes y agrupado.
- Un agente le pone la etiqueta solo si el usuario se lo pide. Para frenarlo: sacar la etiqueta o pasar a draft.
- **S75:** un PR que toca `supabase/migrations/` o `supabase/functions/` además necesita la etiqueta
  `migraciones-aplicadas` (la pone quien aplicó `db push` y desplegó la función; sin ella el workflow comenta una vez
  qué hacer). Después de mergear, el workflow pide `CI` y `supabase` en `main` con `gh workflow run` (`ci.yml` tiene
  `workflow_dispatch`; `actions: write` solo en ese job). Detalle en `docs/operacion.md`.

## Operación (S49–S51, S69)

- Los secretos que necesitan los workflows y cómo correrlos a mano: `docs/operacion.md`.
- **Sin mentiras (S69):** sin un secreto o variable, esos workflows terminan en **rojo** (`::error`, exit 1), nunca en
  verde con un aviso.
- **Respaldo:** `scripts/respaldo.sh` (`volcar` con `--schema=auth`, `verificar`, `contar`); se restaura con
  `scripts/restaurar-respaldo.sh`. La fase C de `supabase.yml` ("Respaldo y restauración") prueba los dos contra el
  Supabase local en cada cambio.
- **Respaldo con rol propio:** `SUPABASE_DB_URL` debe usar el rol `respaldo`
  (`create role respaldo with login bypassrls; grant pg_read_all_data to respaldo;`, usuario `respaldo.<ref>` en el
  Session pooler), no `postgres`.
  - Lo crea el usuario a mano (no hay migración: la clave no va al repo; se pone con `\password respaldo`).
  - Solo lee, pero lee todo (datos personales y sesiones): no baja la exposición de lectura. Restaurar sigue con
    `postgres`.
  - El pgTAP `20_rol_respaldo` prueba ese mismo rol (sin `bypassrls`, pg_dump falla con 42501) y `workflows.test.js` que
    `docs/operacion.md` ("Un rol propio para el respaldo") y el anexo B del runbook digan lo mismo.
- **Errores de la app:** la vigía cuenta `errores_cliente` de 24 h con la RPC `errores_recientes()` (solo un número,
  para miembros) y avisa con más de 20; `pg_cron` borra los de más de 90 días.

## La vigía

- `pruebas/vigia/` con su propio config: `playwright.config.mjs` la ignora y no la corre `npm test`. Su lógica está en
  `scripts/vigia.js`.
- Recorre `VISTAS_VIGIA` (Creadores, Campañas, Clientes, Scouting y Home): el usuario vigía es `equipo` y no ve
  Estadística ni Reportes (S79). `scripts/vigia.test.js` revisa con `calculo/permisos.js` que el equipo vea cada una.
- **Con el CAPTCHA activo (S75):** si la pantalla de entrar muestra el CAPTCHA (`#accCaptcha`), no entra: revisa la
  página sin sesión y la API (`comprobarApi`), deja `captcha: true` y la `::notice` "CAPTCHA activo: la vigía no entra
  con sesión" (`vigia.js aviso`); `vigia.js errores` ante `captcha_failed` se salta en verde.
- **Antes de entrar, sin sesión** (también con el CAPTCHA), abre `PAGINAS_SIN_SESION`:
  - `/p/lista/<TOKEN_INVENTADO>` tiene que decir "Enlace no válido" (`#pub[data-estado="no_valido"]`; `esEscritura` deja
    pasar el POST a la RPC `enlace_publico_estado`, que solo lee);
  - `/manual.html` tiene que mostrar `#manual h2`.
  - `vigia.test.js` ata el título a `src/publico/estados.js` y el selector a `scripts/manual.js`.
- El issue dice "encontró problemas en producción".
- Runbook §7: la vigía aún no tuvo una corrida verde real (la primera va a mano).
- No hay monitor externo (decisión del usuario, 2026-11-24): si producción se cae, avisa la vigía, cuando la CI tenga
  minutos.

## Detector de claves (S78)

- El job `chequeos` de `ci.yml`, después de `chequeo-datos.js`, corre gitleaks (binario oficial fijado por versión y
  SHA-256, no `gitleaks-action`) con `.gitleaks.toml`: reglas por defecto + seis propias:
  - `sb_secret_`, `sb_publishable_` (20+ caracteres), el token `sbp_` de la cuenta, URLs de Postgres con contraseña;
  - los secretos propios del Radar con su valor (`RESPALDO_CLAVE`, `VIGIA_CLAVE`, `VERCEL_BYPASS`,
    `x-vercel-protection-bypass`; la regla genérica no los ve porque no son nombres en inglés);
  - un JWT pegado en una URL.
- Revisa el árbol y los commits del PR (o del push a `main`), con `--redact -v` (regla, archivo, línea y commit en el
  log, sin el valor) y sin artefactos; si el rango de commits no se resuelve, falla.
- Un valor inventado en un test lleva `gitleaks:allow` en esa línea: el escaneo de commits ignora un hallazgo viejo cuya
  línea sigue igual en el árbol final con ese comentario (si la línea cambió, hay que meter el comentario en el commit
  original).
- Las claves de prueba cortas (`sb_secret_FALSA_01`) no las marcan las reglas propias. En tests que necesiten una clave
  con el formato real, ármala por partes (`'sb_' + 'secret_' + …`), como `scripts/workflows.test.js`, que también prueba
  cada regla con su entropía y sus excepciones.
- Un PR cuya CI corrió con un `ci.yml` anterior no tiene el check `chequeos` y un Re-run no lo agrega: necesita un push
  nuevo.
- El escaneo completo de la historia (`gitleaks git . --config .gitleaks.toml`, ~10 min) da 0 (el 2026-12-02: 1.380
  commits): las cinco claves de prueba viejas van en `.gitleaksignore` por huella exacta (commit:archivo:regla:línea),
  nunca por regex. Desde la seguridad en capas lo corre `claves-historia.yml` cada lunes.
- La capa local: el hook de Claude Code (`scripts/hooks/guardia.mjs`, [hooks.md](../hooks.md)) revisa lo que va en
  un `git commit` o `git push` con las mismas reglas antes de que salga del Mac.
- Si salta: `docs/operacion.md`, "Detector de claves".
- **Logins fallidos:** no hay alerta (Supabase no los anota en `auth.audit_log_entries`); se miran a mano, runbook §7.

## Scripts de producción

- `scripts/configurar-correo-produccion.sh` y `scripts/correo-produccion.js` (salida v4): configuran el correo de
  Supabase Auth de producción por la Management API (`PATCH /v1/projects/{ref}/config/auth`).
  - SMTP de Gmail (`smtp.gmail.com`, 465 o 587) con la casilla remitente que se pasa con `--remitente` (no está en el
    repo), las plantillas de `supabase/templates/` con los asuntos de `config.toml` y `mailer_otp_exp` 86400.
  - Por defecto simula (GET, exige `site_url` = `https://von-radar.vercel.app`, muestra los cambios sin secretos).
  - `--aplicar` pide `APLICAR`, guarda una copia sin secretos fuera del repo (`RADAR_RESPALDO_DIR`,
    `~/radar-respaldos`), pide la contraseña de aplicación con `read -s`, aplica y verifica campo por campo.
    `--restaurar <copia>` vuelve atrás.
  - Bash 3.2, solo curl y node; el token va a curl por `-H @<(printf …)` y nada imprime ni guarda un secreto.
  - Lo armado y lo que se muestra es `correo-produccion.js` (sin dependencias); los tests (`correo-produccion.test.js`)
    corren el bash contra una Management API de mentira en 127.0.0.1 (`SUPABASE_API_URL`, que solo acepta
    `api.supabase.com` o localhost) y pasan `shellcheck`. Nombres de campos: OpenAPI de la Management API
    (`UpdateAuthConfigBody`).
- `scripts/chequeo-datos.js`: falla si se versiona un xlsx, un `datos.json`, un RUT o un correo real (job `chequeos`).
- `scripts/prerrequisitos.sh S<NN>`: el paso 0 de cada slice.
