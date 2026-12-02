# S94 — Cruce con el export al importar

**Rama:** `s94-cruce-importar` · **Base:** `v5` · **Requiere:** S91 (fin de "primero"; usa S87) · **Tamaño:** M ·
**Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S94`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (Importador S17, S61, S56 publicaciones), `docs/PRD-v5-trabajo-diario.md` (§4.9),
> `docs/slices/S87-piezas-comprometidas.md` y este archivo, y ejecuta el slice S94. Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design:ux-copy`.

## Por qué
Decisión U9: al importar, que el Radar haga solo lo que hoy se revisa a mano: marcar **publicada** la pieza cuando
aparece su post, avisar si una pieza **venció sin post**, señalar captions **sin #ad, sin hashtag o sin mención**
(alertas de Modash) y decir **de qué fecha son los datos** (la queja de "datos viejos sin explicación" de Traackr,
Klear e Influencity). **Ojo:** la fuente `lefty` del importador sigue sin implementar (PRD v4 §4.3); esto corre sobre
lo que importa hoy (el JSON con `top_posts`) y sirve igual si S73 se hace.

## Qué hacer

### 1. Brief y Ajustes
- Brief de la campaña (S36, `calculo/brief.js`): campo **"Cuentas de la marca"** (`campanas.extra.cuentas_marca`,
  hasta 5 `@usuario`, normalizadas con `normU0`). Los **hashtags de la campaña** son las `keywords` que ya existen.
- Ajustes (admin): **"Cómo se declara la publicidad"** (`cfg.divulgacion`, por defecto `ad`, `publicidad`, `publi`,
  `colaboracion`, `colab`, `patrocinado`, `sponsored`) y **"Días de gracia para publicar"** (`cfg.dias_gracia_post`,
  1).

### 2. El importador (tests primero en `importador/`)
- `importador/mapeo.js`: de cada `top_posts`, `extra.texto = {hashtags (≤ 30, sin #, minúsculas), menciones (≤ 20,
  normU0), divulga}` (`divulga` = hashtag de divulgación o "publicidad"/"colaboración pagada" en `caption`). **El
  caption no se guarda.** El fixture sintético ya trae `hashtags`, `menciones` y `caption`.
- `importador/tablas.js`: en `piezas.extraDelEquipo` suma `captura` y `chequeo` (no los pisa una importación).
- Al final de `importar.js` (después de verificar), llama a la RPC `cruzar_publicaciones()` y guarda su resumen en
  `importaciones.detalle.cruce`. Con `--dry-run`, no.

### 3. La base (pgTAP primero), migración `cruzar_publicaciones`
`public.cruzar_publicaciones(p_campana text default null) returns jsonb` (security invoker: con la sesión de un
miembro, la RLS limita; el importador la llama como `service_role`):
1. **Asigna campaña** a una pieza sin campaña cuando su creador está en una campaña (Aceptó o Publicó) y la pieza es
   de su período (`desde` a `hasta + dias_gracia_post`) **y** su `extra.texto` usa un hashtag de la campaña o menciona
   una cuenta de la marca, y eso pasa con **una sola** campaña (si calza con dos, no asigna y lo cuenta como
   "dudosa"). El trigger de S87 la vincula con su pieza comprometida → **publicada**.
2. **Revisa** las piezas de campaña: `extra.chequeo = {divulga, hashtag, mencion, revisado}` (null cuando no hay texto
   para saberlo; nunca falso por falta de datos).
3. Devuelve por campaña `{asignadas, publicadas, dudosas, vencidas_sin_post, sin_divulgacion, sin_hashtag,
   sin_mencion}`; vencidas = piezas comprometidas pendientes con `fecha < hoy − dias_gracia_post`.
pgTAP `NN_cruzar_publicaciones.test.sql`: asigna con hashtag, no asigna sin texto, dudosa con dos campañas, RLS de un
`equipo` (solo lo que ve), idempotente (correrla dos veces da lo mismo).

### 4. El Radar (solo B)
- `src/calculo/cruce.js` (puro, con test): `chequeoDe(pieza, campana, cfg)` y `resumenCruce(...)` para pintar sin ir a
  la base. `src/calculo/frescura.js`: `frescuraDatos({importaciones, campana, captura, hoy})` → "Datos del export al
  12 nov (hace 5 días)"; con más de 30 días, en ámbar con texto "Datos de hace 45 días".
- **Vista de campaña:** debajo de las cifras, "Cifras del export al 12 nov · a mano el 15 nov · Apify hoy" (la que
  aplique); si la última importación cruzó algo, el resumen "El export del 12 nov marcó 6 piezas como publicadas; 3
  vencieron sin post; 2 sin #ad" con enlace a cada grupo. Cada pieza con su chip **Sin #ad**, **Sin hashtag**,
  **Sin mención** (texto, no solo color).
- **Creadores y la ficha:** "Seguidores y ER al 2 nov (export)".
- Botón **"Revisar publicaciones"** en la campaña (llama la RPC para esa campaña; con Deshacer de lo que asignó).
- **Mi día** (S88): "Pieza sin #ad" y "Sin mención" para el responsable del creador o de la campaña.
- Manual cap. 8 y 12; runbook (importar por terminal: qué hace el cruce).

## Criterios de aceptación
- [ ] Con el fixture sintético: importar marca publicada una pieza comprometida por su hashtag, deja "vencida sin post"
  a otra y "Sin #ad" a una tercera; importar otra vez no cambia nada.
- [ ] Cada cifra de la campaña y de la ficha dice de qué fecha es.
- [ ] Tests del importador, unitarios y pgTAP en verde; E2E `pruebas/s94-*.spec.mjs` escrito.
- [ ] La evidencia de HECHO es `pruebas/s94-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)
