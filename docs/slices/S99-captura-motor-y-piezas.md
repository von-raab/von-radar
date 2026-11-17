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
(Las escribe quien ejecuta el slice.)
