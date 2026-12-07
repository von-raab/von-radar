# S98 — Captura automática: la base, apagada

**Rama:** `s98-captura-base` · **Base:** `v5` · **Requiere:** la v4 en `main` y la rama `v5` · **Tamaño:** M ·
**Toca la base:** sí (solo base)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S98`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/captura-automatica.md` (§1, §6, §7, §8 y §10: **es la especificación**),
> `docs/PRD-v5-trabajo-diario.md` y este archivo, y ejecuta el slice S98.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`.

## Por qué
Decisión U12: Apify queda **construido y apagado**. Este slice deja todo lo de la base: configuración, corridas con su
costo, historias, métricas de perfil, el bucket, los jobs de pg_cron y la función que los dispara sin gastar minutos de
GitHub Actions. Nada llama a Apify todavía (S99).

## Qué hacer (pgTAP primero, `bash scripts/base-local.sh todo`)

### 1. Migración `captura_base`
- Tablas **`captura_config`** (fila única, con la fila creada en la migración y todo apagado), **`capturas`**,
  **`capturas_reparto`**, **`historias_capturadas`** y **`perfiles_metricas`**, exactamente con las columnas, checks y
  valores por defecto de `docs/captura-automatica.md` §8. Índices para cada FK, `capturas (creada desc)`,
  `capturas (estado) where estado in ('pendiente', 'corriendo')`, `capturas (campana_id, creada)`.
- RLS (modelo S81): `captura_config` la leen los miembros y la cambia solo un admin (la misma condición que
  `config_equipo`, también con "Exigir código" de S76), con `version` para el conflicto como `datos/config.js`;
  `capturas`, `capturas_reparto` e `historias_capturadas` por `campanas_visibles()` (las corridas sin campaña, todos
  los miembros); `perfiles_metricas`, todos los miembros. **Nadie escribe desde la API** salvo `captura_config`
  (admin): escribe la función con la clave secreta.
- Realtime: `capturas` (la vista espera su corrida).
- **Storage:** bucket privado `historias` (límite 2 MB por archivo, solo `image/jpeg`, `image/webp`, `image/png`);
  `select` en `storage.objects` para quien ve la campaña (`(storage.foldername(name))[1] in (select
  private.campanas_visibles())`); insertar y borrar, solo `service_role`.
- Funciones:
  - `private.disparar_captura(p_tipo text)` (security definer, `search_path = ''`, sin `execute` para `public`,
    `anon`, `authenticated`): la lógica de §7 (apagada o tipo apagado → nada, salvo `limpiar`; sin Vault → nada y
    `ultimo_aviso = 'falta_vault'`; si no, `net.http_post` con `x-radar-cron` y `timeout_milliseconds := 10000`).
  - `private.gasto_mes(p_mes date)` y `private.gasto_campana(p_campana text)` (mes calendario de
    `America/Santiago`; por campaña, la suma de `capturas_reparto` + las corridas de esa campaña).
  - `public.estado_captura()` (security invoker, para el Radar): encendida, tipos, topes, gastado del mes, última
    corrida por tipo y `ultimo_aviso`. Sin secretos.
  - `public.gasto_campana(p_campana text)` (invoker; la RLS decide).
- `create extension if not exists pg_net` (en Supabase ya está disponible; Vault viene de serie). Los **6 jobs** de
  §7 con `cron.schedule` con nombre (repetible). **Ningún secreto en la migración**: Vault se llena a mano (runbook).

### 2. La base local sin Docker
- `supabase/tests/imitacion.sql`: si el Postgres no trae `pg_net`, un esquema `net` de mentira con
  `net.http_post(url, body, params, headers, timeout_milliseconds)` que **anota** el pedido en `net.pedidos_imitados`;
  si no trae Vault, un esquema `vault` con la tabla `vault.secrets_imitados` y la vista `vault.decrypted_secrets`
  (`name`, `decrypted_secret`), solo para los tests. Igual que hoy con `pg_cron`.
- `scripts/base-local.sh`: salta `create extension if not exists pg_net` como salta el de `pg_cron`.

### 3. pgTAP `NN_captura_base.test.sql`
RLS de las cinco tablas con `admin`, `equipo`, `equipo2`, ajeno y `anon`; checks de los topes (negativo, sobre el
máximo); un `equipo` no cambia la config y un admin sí; `disparar_captura`: apagada → 0 pedidos; encendida sin Vault →
0 pedidos y `ultimo_aviso`; encendida con Vault → 1 pedido con el header `x-radar-cron` **y sin `apikey` ni la clave
secreta**; `limpiar` corre apagada; `gasto_mes` y `gasto_campana` con corridas de prueba; los 6 jobs existen con su
horario; el bucket es privado.

### 4. Docs
`docs/supabase.md` (las tablas y los jobs), `CLAUDE.md` (tabla de la base) y `docs/runbook.md` (§ restaurar: "si se
restaura en otro proyecto, volver a crear los dos secretos de Vault de la captura").

## Criterios de aceptación
- [ ] `bash scripts/base-local.sh todo` en verde con el pgTAP nuevo y todos los anteriores.
- [ ] Con la migración aplicada y sin hacer nada más, **ningún job llama a nada** (apagada) y el Radar no cambia.
- [ ] La evidencia de HECHO es `supabase/tests/database/*captura*.test.sql` en `origin/v5`.

## Notas de ejecución

**2026-11-19.** Hecho en `v5` (push directo, CI en pausa). Migración `20261119122547_captura_base.sql`, pgTAP
`29_captura_base.test.sql` (≈ 190 aserciones, primero en rojo), `bash scripts/base-local.sh todo` en verde (49 archivos).

- **Tablas tal cual §8.** Decisiones chicas: `capturas.campana_id` es `on delete set null` (si se borra una campaña su
  costo sigue contando en el mes; la corrida pasa a "sin campaña" y la ven todos los miembros: solo conteos y costos);
  `capturas_reparto` con PK `(captura_id, campana_id)` (cubre el índice de la FK); `historias_capturadas.imagen` tiene
  que empezar con `<campana_id>/` (lo que mira la política del bucket); `captura_config.ultimo_aviso` es un código
  `^[a-z_]{1,40}$`, nunca un texto libre.
- **Versión de `captura_config`:** un trigger propio (`private.cambio_captura_config`) sube versión y firma en cada
  cambio real, pero **no** cuando solo cambia `ultimo_aviso`: si no, un job que deja `falta_vault` haría fallar por
  "versión vieja" el guardado de un admin en Ajustes (S102).
- **`falta_vault` solo con la captura encendida.** Apagada, `captura-limpiar` sin Vault no deja aviso: así se cumple
  "con la migración aplicada y nada más, el Radar no cambia". La primera llamada que sale bien borra un `falta_vault`.
- **El admin ve todo** en `capturas`, reparto, historias y el bucket (modelo S81, `rol_actual() = 'admin'`), además de
  `campanas_visibles()`.
- **`gasto_mes` / `gasto_campana`** son security invoker (no se pidió definer): la función `captura` (service_role) suma
  todo; un miembro, lo que ve. `estado_captura()` devuelve `gastado_mes` con esa regla (el panel de S102 es de admin, que
  ve todo). `gasto_campana(campana)` es el mes de hoy en Chile; para no contar dos veces, el reparto suma solo corridas de
  otra campaña o de varias. `gasto_mes(p_mes date default null)`: null = el mes de hoy en Chile.
- **`disparar_captura`:** tipo desconocido → error 22023 (un job mal escrito se ve en `cron.job_run_details`);
  `perfiles` corre si está encendido `perfiles_activos` o `perfiles_base`; `reconciliar` corre con la captura encendida;
  sin EXECUTE tampoco para `service_role`.
- **Base local:** `imitacion.sql` suma pg_net de mentira (`net.http_post` anota en `net.pedidos_imitados`) y Vault de
  mentira (`vault.secrets_imitados`, `vault.decrypted_secrets`, `vault.create_secret`); `base-local.sh` generaliza el
  salto de `create extension` (pg_cron y pg_net) en `sin_extensiones`, con un subcomando `_sin_extensiones` para su test.
  El pgTAP lee los pedidos de `net.pedidos_imitados` o, con pg_net de verdad (la CI), de `net.http_request_queue`, y crea
  los secretos con `vault.create_secret` (todo dentro del `rollback`).
- **Prevuelo de producción (solo catálogos, 2026-11-19):** nada choca; pg_net disponible (0.20.4) y sin instalar,
  `supabase_vault` 0.3.1 y `pg_cron` 1.6.4 instalados, 0 jobs y 0 secretos `captura_*`. Está el event trigger
  `issue_pg_net_access` de Supabase (da `net.http_post` a sus roles); `net` no está en la Data API. Detalle en
  `docs/salida-v5.md`, "Captura automática: la base, apagada (S98)".
- **Docs:** `docs/supabase.md` (tabla de permisos, la regla de la captura y la base local), `docs/arquitectura/captura-apify.md`,
  `CLAUDE.md` (una mención), `docs/runbook.md` §6 (restaurar: volver a crear los dos secretos de Vault),
  `docs/captura-automatica.md` §11 (qué deja S98, la consulta de comprobación, `falta_vault`, `net._http_response` y
  cómo pausar los jobs con `cron.alter_job`). Sin pantalla: el manual no cambia.
- **No verificado aquí:** el pgTAP contra el Supabase de verdad (CI en pausa): pg_net y Vault reales, el `delete` de
  Storage no se prueba (Storage de verdad no deja borrar por SQL).
