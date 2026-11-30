# S69 — Workflows de operación que no mienten

**Rama:** `s69-workflows-que-no-mienten` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S69`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/operacion.md`, `docs/PRD-v4-entrega.md` y este archivo, y ejecuta S69. Skills
> `engineering:deploy-checklist`, `release-it`. No tienes secretos de producción: todo se prueba en la CI contra el
> Supabase local (`supabase.yml`) o con `act`-style dry runs; no toques la base real.

## Hallazgos que cierra
- **P2 (Crítico) y P5 (Alto).** `respaldo-semanal.yml` y `vigilancia-produccion.yml` terminan en **verde** con un
  warning cuando faltan secretos; el respaldo nunca se ha hecho y la vigía nunca vigiló. **Arreglo:** falta de secretos
  → `::error` y salida 1 (rojo). Mantén `workflow_dispatch`.
- **P3 (Alto) y H-seg 15.** El respaldo vuelca solo `public` y `private`: sin `auth` (19 FK a `auth.users`) ni Storage.
  **Arreglo:** agregar `--schema=auth` al `pg_dump` (sin `storage`: las fotos se recuperan con `lefty-fotos`), y un
  **script de restauración** `scripts/restaurar-respaldo.sh <archivo.gpg> <url>` que se prueba en la CI: un job nuevo en
  `supabase.yml` hace un respaldo del Supabase local con el mismo comando del workflow, lo cifra con una clave de
  prueba, lo restaura en una base limpia (`supabase db reset` + restore) y verifica conteos con el mismo chequeo del
  workflow. Documenta en `docs/operacion.md` "Restaurar un respaldo" con ese script y los pasos para Supabase.
- **P4 (Alto).** `supabase-sin-pausas.yml` nunca ha corrido y es semanal; GitHub atrasa los cron hasta 7 h y a veces
  los salta; la pausa es a los 7 días. **Arreglo:** cron lunes y jueves; y que la vigía diaria cuente como actividad
  real (ya hace login) una vez que producción esté abierta.
- **P10 (Medio).** `errores_cliente` crece sin fin y nadie la mira. **Arreglo:** en la vigía diaria, con la sesión del
  usuario vigía (es `equipo`: si la RLS solo deja a admin, agrega una RPC `errores_recientes()` security invoker que
  devuelva solo conteos para miembros), si hay más de 20 errores nuevos en 24 h, comenta en el issue `vigia` o abre uno
  `errores`. Y una migración con `pg_cron` (si la extensión está disponible en local y en el plan; si no, un paso en
  el workflow semanal) que borre los de más de 90 días.
- **P17 / H-seg 13 (Bajo).** `ci.yml` usa `actions/checkout@v7` y `setup-node@v7.1.0` por tag; los demás por SHA.
  Fija por SHA (Dependabot los mantiene). **P18:** `supabase.yml` tiene `node-version: 22` a mano; usa
  `node-version-file: .nvmrc`.
- **H-seg 16 (Bajo).** `npm audit`: 2 altas por `image-size` (vía `pptxgenjs`). Agrega `overrides` en `package.json`
  a una versión parchada y comprueba que el export a .pptx sigue funcionando (unitario de `exportar-reporte` y el E2E
  de S39).

## Criterios de aceptación
- [ ] Cada workflow cambiado pasa `actionlint` (instálalo en la CI o córrelo local) y la CI entera en verde, incluido
  el job nuevo de respaldo+restauración contra el Supabase local.
- [ ] `docs/operacion.md` al día: qué pasa si falta un secreto (rojo), cómo restaurar con el script, el aviso de errores.
- [ ] La evidencia de HECHO es que `.github/workflows/respaldo-semanal.yml` contiene `schema=auth`. Sin secretos ni
  datos en logs.

## Notas de ejecución

- **Rojo sin secretos:** `respaldo-semanal.yml`, `vigilancia-produccion.yml` y también `supabase-sin-pausas.yml` (que
  mentía igual con las variables) terminan con `::error` y `exit 1`; se quitaron los `if: listo == 'si'`. Hasta que el
  usuario cargue `SUPABASE_DB_URL` y `RESPALDO_CLAVE`, el respaldo queda en rojo cada domingo: es lo correcto (PRD §4.1).
- **Respaldo:** el comando vive en `scripts/respaldo.sh` (`volcar` con `--schema=public --schema=private
  --schema=auth`, `verificar`, `contar`) para que la CI pruebe exactamente lo que corre en producción. `verificar`
  además exige los datos de `auth.users`. `pg_restore --list` cierra la tubería antes que gpg: con `pipefail` eso
  tumbaba la verificación con archivos grandes (lo mostró la CI); ahora el error de gpg no cuenta y uno que no se
  descifra falla en `pg_restore`, con un mensaje que apunta a la frase.
- **Restauración:** `scripts/restaurar-respaldo.sh` carga **solo datos** sobre un proyecto con las migraciones ya
  aplicadas (no el esquema del volcado: el de `auth` lo maneja el Auth del destino), en una transacción, con
  `session_replication_role = replica` (sin triggers de firma/versión/tope; Supabase lo permite al rol `postgres`) y
  sin `auth.schema_migrations`. Vacía las tablas que carga (en una base nueva solo está la fila inicial de
  `config_equipo`) y se niega si el destino tiene usuarios o creadores. El job "Respaldo y restauración" de
  `supabase.yml` (seed + fixture del importador: 4 usuarios, 1.293 creadores, 47 tablas) lo prueba entero: mismos
  conteos en las 47 tablas, un usuario del seed entra y ve lo mismo por la Data API, y una segunda restauración encima
  se rechaza. Probado también en local con Postgres 17.
- **errores_cliente:** la RLS solo deja leer a admin, así que `errores_recientes()` es `security definer` (no invoker
  como sugería el slice: invoker devolvería 0 a `equipo`), valida la membresía y devuelve solo un `integer`. La
  limpieza es `pg_cron` (está en el Supabase local y en todos los planes), job `limpiar-errores-cliente` a las 03:30
  UTC; pgTAP en `10_errores_recientes.test.sql`. La vigía cuenta con `node scripts/vigia.js errores` después del
  recorrido (aunque este falle) y necesita además las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`.
- **P4:** cron lunes y jueves. La vigía diaria ya entra a la base por la API de Auth y la RPC (no depende de que
  Vercel esté abierto), así que también cuenta como actividad.
- **image-size:** `overrides` a 2.0.4 (2.1.0 tenía 3 días; Dependabot espera 7). pptxgenjs no lo importa en ningún
  build. `npm audit` queda sin altas; las 4 moderadas de `minimatch` vienen de ESLint 10 y quedan fuera.
- **actionlint** 1.7.12 local (con shellcheck): todos los workflows cambiados pasan. Queda un aviso SC2034 en
  `merge-automatico.yml`, que este slice no toca. No se agregó actionlint a la CI: `scripts/workflows.test.js` fija lo
  que importa y no hace falta otra descarga en cada PR.
- **Lo que hace el usuario:** cargar `SUPABASE_DB_URL`/`RESPALDO_CLAVE` y los de la vigía, y verificar que las
  variables `VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY` existan (la vigía ahora las necesita). La migración
  (`pg_cron` y la RPC) llega al proyecto real con el `db push` de siempre.
