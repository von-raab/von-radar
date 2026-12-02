# S101 — Captura: perfiles y seguidores

**Rama:** `s101-captura-perfiles` · **Base:** `v5` · **Requiere:** S99 · **Tamaño:** M · **Toca la base:** sí (chico)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S101`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (Importador S17 y S61), `docs/captura-automatica.md` (§1, §2, §5.4, §9) y este archivo, y ejecuta el
> slice S101. Usa la cadencia que haya confirmado el usuario (pregunta 1 del PRD); si no respondió, la propuesta.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design:ux-copy`.

## Por qué
Decisión U12: datos de perfil y seguidores de los creadores, con fecha. **Cadencia propuesta (a confirmar):**
semanal para los creadores de campañas activas y propuestas abiertas; la base completa cada 90 días (un treceavo por
semana), **apagada** hasta que un admin la encienda. Que la cifra más nueva gane y diga de cuándo es (la queja de "datos
viejos sin explicación").

## Qué hacer

### 1. Antes de escribir código
Revisar `apify/instagram-profile-scraper` y `clockworks/tiktok-profile-scraper` (input, campos, precio: el de TikTok
publica dos precios distintos) y actualizar `docs/captura-automatica.md` §2.

### 2. Tests primero
- Fixtures `instagram-perfiles.json` y `tiktok-perfiles.json` (uno privado, uno sin videos, uno `NOT_FOUND`).
- `mapeo.test.js`: §9 del diseño (seguidores, siguiendo, publicaciones, verificada, privada); no se guarda biografía,
  foto, enlaces ni posts.
- `elegirPerfiles({activos, base, ultimas, cupo, hoy})` (puro): primero los activos (sin repetir cuentas), después la
  rotación de la base por la lectura más vieja, hasta el cupo de la semana y el tope.
- `manejador.test.js`: `programada: perfiles` con la base apagada y encendida; topes y prioridades 4 y 5; el webhook
  escribe `perfiles_metricas` (una por cuenta y día) y actualiza `cuentas.seg` solo si es más nuevo.

### 3. La base (pgTAP primero), migración `captura_perfiles`
- `private.recalcular_seg_persona(p_persona text)`: `personas.seg` = la suma de sus cuentas y su `tramo` (con los
  cortes de `tramoDe`), llamada por la función después de escribir.
- `cuentas.extra.seg_fuente` / `seg_fecha`: los pone la función (`apify`, la fecha de la lectura).

### 4. El importador (tests primero en `importador/`)
`cuentas.seg` y `er` **no se pisan** con el export si la cuenta trae `extra.seg_fuente = 'apify'` con `seg_fecha`
posterior a la fecha de los datos del archivo (la de `meta`; si no hay, la de la carga); `extraDelEquipo` de `cuentas`
suma `seg_fuente` y `seg_fecha`. El resumen de la importación dice cuántas cuentas se respetaron.

### 5. El Radar (solo B)
- Ficha del creador: "12.340 seguidores · al 17 nov (Apify)" (o "(export)") y, si hay más de una lectura, la
  evolución de las últimas 8 (una línea chica con su texto alternativo: "subió 3 % en 2 meses").
- Creadores: el orden y los filtros por seguidores usan el número nuevo (es el mismo `seg`).
- Manual cap. 4.

## Criterios de aceptación
- [ ] Vitest (función e importador) y pgTAP en verde.
- [ ] Una importación con datos más viejos no pisa lo que trajo Apify (test del importador).
- [ ] La evidencia de HECHO es `supabase/functions/captura/fixtures/*perfiles*.json` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)
