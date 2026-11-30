# S109 — Captura: topes y corridas que no se escapan

**Rama:** `s109-captura-topes` · **Base:** `v5` · **Requiere:** la v5 (S97 y S102) · **Tamaño:** M ·
**Toca la base:** sí (y la Edge Function `captura`)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S109`. Si no dice `LISTO`, detente y reporta el
> mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-1-arreglos.md` (§2.4, §2.2 SB-04 y §5.9), `docs/captura-automatica.md` (§3, §6 y
> §8), `docs/arquitectura/captura-apify.md` y este archivo, y ejecuta el slice S109. **Apify nunca se llama desde un
> test**: todo con su doble.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `release-it`.

## Por qué
La captura está apagada, así que hoy no cuesta nada. Pero el día que se encienda no habrá un slice de por medio, y la
revisión encontró que los topes de gasto se pueden pasar: lo comprometido en corridas en vuelo no cuenta entre
pedidos (R4), un reintento tras el corte de 60 s lanza una segunda corrida pagada (R5), y tres caminos dejan una
corrida cobrada sin fila o con costo 0 (R6). Además, `captura` pide el código solo con "Exigir código" encendido,
como `admin-usuarios` (SB-04; la parte de `admin-usuarios` es de S104).

## Qué hacer

### 1. La base (pgTAP primero), migración `captura_gasto_en_vuelo`
- **R4:** `private.gasto_mes` y `private.gasto_campana` suman
  `coalesce(k.costo_usd, case when k.estado in ('pendiente', 'corriendo') then k.tope_usd end, 0)`.
- **R5:** índice único parcial sobre `capturas (campana_id) where motivo = 'manual' and estado in ('pendiente',
  'corriendo')`: el insert es el candado (un segundo pedido choca y responde "muy seguido").
- Si conviene, una RPC en `private` con `pg_advisory_xact_lock(hashtext('captura'))` que relea lo gastado y cree la
  fila 'pendiente' en la misma transacción (decide con el test; anótalo).

### 2. La función `captura` (Vitest primero)
- **R5 (`manejador.js`, `lanzarPosts`):** crear la fila 'pendiente' (sin `run_id`) **antes** de resolver los links
  cortos, para que `enfriado` y el índice la vean. Resolver los cortos en paralelo de a 8 con un plazo total de 20 s
  (`resolver.js`).
- **R6 (`apify.js`, `manejador.js`):** `pedir` no reintenta `POST /runs` (solo los GET). Cada pedido a Apify con
  `AbortSignal.timeout(20_000)`. En `crearLanzarCorrida`, separar las dos fallas: si `iniciarCorrida` salió bien y
  falló guardar el `run_id`, reintentar el update 2–3 veces y, si no se puede, dejar la fila 'corriendo' con el
  `run_id` en un log estructurado; **nunca** 'fallida' con costo 0.
- **SB-04 (`manejador.js`, la revisión de acceso de `estado` y `probar`):** si `usuario.aal !== 'aal2'` y
  (`exigirCodigo()` **o** el admin tiene un factor verificado), 403. `repo.tieneCodigo(id)` en `captura/repo.js` con
  `auth.admin.mfa.listFactors`.
- **El Radar (`src/vistas/publicaciones.js`, `pedirCifras`):** ante el corte de 60 s de "Actualizar cifras", no
  ofrecer reintentar ese pedido: "Las cifras pueden estar en camino" y releer las capturas de la campaña. Solo
  `pedirCifras` y su aviso: el `import()` de Importar cifras es de S106.
- `docs/arquitectura/captura-apify.md` y `docs/captura-automatica.md` (§8) al día.

## Test primero
- pgTAP `NN_captura_gasto_en_vuelo.test.sql` (evidencia de HECHO): dos capturas 'pendiente' con `tope_usd` cuentan en
  `gasto_mes` y `gasto_campana`; una 'terminada' cuenta su `costo_usd`; un segundo insert manual en vuelo de la misma
  campaña choca con el índice.
- Vitest en `supabase/functions/captura/`: dos pedidos simultáneos con saldo para uno → una sola corrida (R4/R5);
  un `POST /runs` con 502 → no se reintenta; `iniciarCorrida` bien y `actualizarCaptura` falla dos veces → la fila
  queda con el `run_id`, nunca 'fallida' con costo 0 (R6); un fetch a Apify que no responde se corta a los 20 s; admin
  con factor y aal1 con la exigencia apagada → 403 (SB-04).
- Vitest de `publicaciones` (el corte de 60 s no ofrece Reintentar).

## Cómo verificar
- `bash scripts/base-local.sh todo` en verde; la lista de "Antes de empujar" de `CLAUDE.md` con
  `npx vitest run --testTimeout=120000`; `npx playwright test --list` sin errores (si tocas
  `pruebas/captura-falsa.mjs`).
- `npm run revision-visual -- origin/v5 --vistas publicaciones --detalle`: solo cambia el texto tras el corte, si
  aparece.

## Qué toca la base
Una migración: nuevas versiones de `private.gasto_mes` y `private.gasto_campana` y el índice único parcial (más la
RPC con candado, si la usas). Sección en `docs/salida-v5.md` (prevuelo: conteo de capturas por estado, que hoy debería
ser 0; vuelta atrás: las versiones anteriores y `drop index`) y la cuenta de migraciones al día. La función `captura`
cambia: sigue desplegándose apagada en el paso 6.

## Criterios de aceptación
- [ ] Dos pedidos simultáneos no comprometen más que el saldo del mes ni el de la campaña.
- [ ] Un reintento tras el corte no lanza una segunda corrida.
- [ ] Ninguna corrida que Apify cobra queda sin fila o con costo 0; ningún pedido a Apify sin tope de tiempo.
- [ ] `captura` exige el código a un admin que lo tiene, con la exigencia apagada.
- [ ] La evidencia de HECHO es `supabase/tests/database/*captura_gasto_en_vuelo*.test.sql` en `origin/v5`.

## Notas de ejecución
