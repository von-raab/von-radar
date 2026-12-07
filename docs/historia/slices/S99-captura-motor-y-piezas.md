# S99 — Captura: el motor y las métricas de piezas

**Rama:** `s99-captura-motor` · **Base:** `v5` · **Requiere:** S98 · **Tamaño:** L · **Toca la base:** no (Edge
Function; si hace falta una RPC chica, va con pgTAP)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S99`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S59 `admin-usuarios`, S56 publicaciones), `docs/captura-automatica.md` (**entero: es la
> especificación**) y este archivo, y ejecuta el slice S99. Lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `supabase`, `release-it`, `security-review` (o sus criterios),
> `design:ux-copy`.
> **No llames a Apify ni despliegues nada:** todo se prueba con fixtures y un `fetch` de mentira.

## Por qué
Decisión U12: métricas de posts y reels de Instagram y videos de TikTok, **una vez a la semana y al cierre**, más el
botón **"Actualizar cifras"**. Este slice deja el motor que comparten S100 y S101 (Apify, topes, corridas, webhook) y
el primer uso: las piezas.

## Qué hacer

### 1. Antes de escribir código
Abrir las páginas de `apify/instagram-scraper` y `clockworks/tiktok-video-scraper` (y su pestaña Pricing): si el input,
los campos o el precio cambiaron respecto de `docs/captura-automatica.md` §2, actualizar ese doc en este PR.

### 2. Tests primero (Vitest, `supabase/functions/captura/*.test.js`)
Con los fixtures sintéticos de §10 (`instagram-posts.json`, `tiktok-videos.json`, `run-terminado.json`,
`run-fallido.json`, `run-costo-preliminar.json`):
- `mapeo.test.js`: reel con vistas, foto sin vistas (no pisa `impresiones`), likes ocultos (−1), TikTok con `isAd`,
  fecha al día de Chile, campos que faltan → `null` sin error, `extra.texto` sin el caption, `divulga`.
- `topes.test.js`: lo que queda del mes, de la campaña y de la corrida; por debajo del mínimo del actor no corre;
  prioridades (§6).
- `apify.test.js`: el token va **solo** en `Authorization: Bearer`; nunca en la URL ni en un mensaje de error; un
  reintento ante 429/5xx; `webhooks` en base64 con `headersTemplate`.
- `actores.test.js`: **ningún input lleva `sessionCookies`, `cookies` ni `sessionid`**; `scrapeRelatedVideos: false`.
- `manejador.test.js`: sin `APIFY_TOKEN` → `{configurado: false}` / `motivo: 'no_configurado'` en todo; JWT de quien
  no es miembro → 403; campaña que la RLS de esa persona no deja ver → 403; `actualizar` dos veces seguidas →
  `muy_seguido`; apagada → `apagada`; cron con secreto malo → 401; webhook con secreto malo → 401; webhook de una
  corrida desconocida → 200 sin escribir; webhook repetido → idempotente; corrida fallida → `fallida` sin tocar
  piezas; costo preliminar y luego final con `reconciliar`; corrida sin webhook después de 2 h → `reconciliar` la lee y
  la procesa.

### 3. La función (`supabase/functions/captura/`, ver §5 del diseño)
- `index.ts`, `manejador.js`, `apify.js`, `actores.js` (posts IG y videos TT), `mapeo.js`, `topes.js`, `repo.js`.
- `supabase/config.toml`: `[functions.captura] verify_jwt = false` (con el comentario de por qué, como
  `admin-usuarios`).
- **Mover** `derivadas` (de `src/calculo/piezas.js`) y `evaluar` (de `src/calculo/formulas.js`) a
  `supabase/functions/_compartido/` y reexportarlos desde `src/calculo/` (el patrón de `admin-usuarios/reglas.js`);
  todos los tests de hoy siguen verdes sin cambiarlos.
- Acciones `estado`, `actualizar`, `probar` (admin), `programada` (`posts_semanal`, `posts_cierre`, `reconciliar`,
  `limpiar` —esta solo filas viejas de `capturas` hasta que S100 agregue las imágenes—) y la ruta `/webhook`.
- Links cortos de TikTok resueltos antes (§5.4). Piezas de a 100 URLs por corrida.

### 4. El Radar (solo B)
- `src/datos/captura.js`: `estadoCaptura()` (invoca `estado`; si la función no existe, no responde o dice
  `configurado: false` → **no configurado**, sin aviso de error) y `actualizarCifras(campanaId)`.
- `src/datos/fuentes/apify.js`: el proveedor `apify` de S56 (`disponible()` = configurado y encendida;
  `traerMetricas` pide la corrida y devuelve `metricas: null`: las cifras llegan por la base), sumado a
  `PROVEEDORES`. Test en `fuentes/fuente.test.js`.
- Vista de campaña, sección Publicaciones (`vistas/publicaciones.js`): **"Actualizar cifras"** solo si está configurada
  y encendida (**sin token, el botón no existe**). Al apretar: "Pidiendo cifras… (tarda unos minutos)"; escucha su fila
  de `capturas` en vivo y, al terminar, relee las piezas de la campaña (`leerPiezas`) y dice "Cifras actualizadas ·
  US$0,04". Con `muy_seguido`: "Ya se pidieron hace menos de 6 h; vuelve a las 16:40". Cada pieza dice de dónde y de
  cuándo es su cifra ("Apify, hoy" / "a mano, 3 nov" / "export, 12 nov"; con `calculo/frescura.js` de S94 si ya está).
- Manual cap. 8 (el botón, solo si está encendida).

## Criterios de aceptación
- [ ] Vitest de la función en verde con todos los casos de §2; `npm run lint`, `npx vitest run`, `npm run build` y
  `node scripts/chequeo-datos.js` en verde (el detector de claves no encuentra nada en los fixtures).
- [ ] Sin `APIFY_TOKEN`, el Radar se ve exactamente como antes (E2E con la función simulada respondiendo
  `configurado: false`) y con `configurado: true` aparece "Actualizar cifras".
- [ ] La evidencia de HECHO es `supabase/functions/captura/index.ts` en `origin/v5`.

## Notas de ejecución

**2026-11-19.** Hecho en `v5` (push directo, CI en pausa). Sin migración: la base de S98 alcanzó (las RPC
`estado_captura` y `gasto_campana` dan lo gastado). TDD: cada módulo con su test primero en rojo.

- **§1 (mirar las páginas de los actores): no se hizo.** La consigna fue no llamar a Apify ni a ninguna API externa;
  los inputs y precios quedaron los de §2 (2026-11-17) y el runbook (§11, paso 3) ahora revisa también Input y Output
  de los dos actores de posts antes de encender.
- **La función** (`supabase/functions/captura/`): `manejador.js`, `apify.js`, `actores.js`, `mapeo.js`, `topes.js`,
  `repo.js`, `resolver.js` (links cortos de TikTok, solo esos hosts por https), `index.ts` y `fixtures/` sintéticos
  (`instagram-posts`, `tiktok-videos`, `run-terminado`, `run-fallido`, `run-costo-preliminar`, `limites`,
  `usuario-yo`). 109 tests de Vitest: el manejador con un repo en memoria y un Apify de mentira, `repo.js` contra un
  supabase-js falso y lo puro de cada módulo.
- **Decisiones:** "Actualizar cifras" tiene prioridad 2 (como los posts al cierre) y pide todas las piezas
  capturables de la campaña (sin el límite de 60 días); las programadas juntan todas las campañas que tocan en **una
  corrida por actor** (de a 100) con reparto por campaña, para no pasar de las 5 corridas simultáneas del plan Free;
  una campaña que ya gastó su tope queda fuera. Lo que "no se corre" responde 200 con `motivo`; `no_disponible` se sumó
  a la lista para `historias` y `perfiles` (S100 y S101). El webhook "reclama" la corrida en la base (marca
  `terminada`, que vence a la media hora) para ser idempotente también junto a `reconciliar`, y siempre lee la corrida
  de la API, nunca el cuerpo del aviso. `reconciliar` da por `perdida` lo que sigue abierto después de 24 h o nunca
  se inició. `capturas.detalle.piezas` guarda `{id de la pieza: 'ig:<shortcode>' | 'tt:<id>'}` (ids, nunca links).
  La campaña visible se pregunta con un cliente con la sesión de quien llama (su RLS), no con la clave secreta.
- **`_compartido/`:** `derivadas` y `evaluar` (con `FORMULAS`) se mudaron; `src/calculo/piezas.js` y `formulas.js` los
  reexportan y sus tests siguieron verdes sin cambios. El EMV usa `config_equipo.formulas.emv` y `cfg.emv_imp` (en el
  rango del Radar; si no, `bench.emv_imp`), con la de siempre si la fórmula no se entiende (como `formCalc`).
- **En B:** `datos/captura.js` (cualquier falla de `estado` = no configurado, sin aviso), el proveedor `apify`
  (`fuente.test.js` ahora espera `['manual', 'apify']`), `calculo/captura.js` y el botón en `vistas/publicaciones.js`.
  El botón no repite el texto mientras espera (queda deshabilitado; el estado dice "Pidiendo cifras… (tarda unos
  minutos)"). **Deshacer** es una sola entrada y vuelve solo las piezas que escribió una corrida de ese pedido
  (`extra.captura.captura_id`) y que nadie tocó después. **El origen de la cifra** ("Apify, hoy" / "a mano, 3 nov" /
  "export, 12 nov") se muestra solo con la captura configurada: sin `APIFY_TOKEN` la tabla queda exactamente como
  antes. No estaba `calculo/frescura.js` (S94): la fecha de "a mano" y "export" es `piezas.updated_at`, que ahora lee
  `COLUMNAS_PIEZA`.
- **Revisado en local** con el build de test, `vite preview` y una base de mentira (`page.route`): 1280 y 390 px, claro
  y oscuro, sin token y encendida; sin errores en la Consola. A 390 px la tabla de piezas tiene su propio scroll (de
  S56); el E2E mide que el botón y su texto quepan.
- **Prevuelo (solo lectura, 2026-11-19):** en producción están las columnas que usa la función salvo
  `config_equipo.exigir_codigo_admins` (llega con la v4; sin ella `probar` exige el código siempre); `service_role` lee
  y escribe `piezas`, `campanas` y `config_equipo`. Detalle en `docs/salida-v5.md`, "La función `captura`, apagada".
- **Pendiente para otros slices:** el importador todavía puede pisar `extra.captura` y las cifras que trajo Apify al
  reimportar (S94 suma `captura` a `extraDelEquipo`); la pantalla de Ajustes (topes, encender, "Probar conexión") es
  S102.
- **No verificado aquí:** el E2E `pruebas/s99-captura-motor.spec.mjs` (corre en la CI), `index.ts` en Deno (no hay
  Deno: no se pudo `deno check` ni servir la función), `repo.js` contra un Supabase de verdad, Realtime con el filtro
  `id=in.(…)` y nada contra Apify.
