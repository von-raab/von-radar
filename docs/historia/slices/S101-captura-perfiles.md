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

**2026-11-19 (Claude, sobre `v5`; CI en pausa: todo verificado en local y empujado directo a `v5`).**

- **Cadencia:** la que confirmó el usuario: perfiles **semanales** (lunes, job `captura-perfiles` de S98). La rotación
  de la base (toda cada ~90 días, un treceavo por semana) queda construida y **apagada** (`perfiles_base`, propuesta
  del PRD §13).
- **Actores (paso 1):** no se volvió a mirar la Apify Store (regla de la pista: nada de llamar a Apify ni a APIs
  externas). Se usan input, campos y precios de `docs/captura-automatica.md` §2 (TikTok presupuestado al peor publicado,
  US$5 por 1.000) y el runbook (§11, paso 3) quedó con lo exacto que hay que confirmar en Input, Output y Pricing de los
  dos actores antes de encender. §2 lo dice.
- **Tests primero**, en archivos aparte para no chocar con S100, que trabaja a la vez en `supabase/functions/captura/`:
  `perfiles-mapeo.test.js` (el §9 de los perfiles; nunca biografía, foto, enlaces, nombre ni posts), `perfiles.test.js`
  (`elegirPerfiles`) y `manejador-perfiles.test.js` (programada `perfiles` con la base apagada y encendida, topes y
  prioridades 4 y 5, el webhook). Fixtures `instagram-perfiles.json` y `tiktok-perfiles.json` (privada, sin videos,
  `NOT_FOUND`, `PROFILE_PRIVATE`), todo `sintetica_…` y `example.com`.
- **Decisiones de la función:** `elegirPerfiles` recibe además `tope` (cuentas por red y semana, 500 = `LOTE_PERFILES`).
  Un activo leído hace menos de 7 días no se repite (si el job corre dos veces la misma semana no se paga dos veces); la
  base vuelve a leer una cuenta cuando cumple 84 días (la semana en que vence su vuelta de 13). "La última lectura" sale
  de `cuentas.extra.seg_fecha` (no hace falta leer todo `perfiles_metricas`), así un export de esta semana también
  cuenta. Una corrida por red y por grupo (activos, base): la base después, para que los activos se lleven el
  presupuesto. Lo que el tope de la corrida no paga a precio de referencia queda fuera (`detalle.fuera_de_tope`).
  `detalle.cuentas` son ids, nunca usuarios (§5.1: nada de usuarios en `capturas.detalle`). La fecha de la lectura es el
  día (Chile) en que terminó la corrida (`run.finishedAt`). Una cuenta de TikTok privada o sin videos no deja fila (no
  hay `authorMeta`): "sin dato". `capturas.motivo` es `semanal` (activos) o `base`; a `decidir` va `perfiles` (4) o
  `base` (5).
- **La base:** `private.recalcular_seg_persona` devuelve si cambió y no escribe si ya está al día (no sube la versión).
  Como `private` no está en la Data API, la función llama a `public.recalcular_seg_personas(text[])`, que solo puede
  ejecutar `service_role`. Ninguna es security definer. Prevuelo: hoy `personas.seg` ya es la suma de sus cuentas y su
  tramo el de `tramoDe` en las 6.504 personas: recalcular no cambia nada de lo que hay.
- **Importador, una desviación del slice:** `seg_fuente`/`seg_fecha` **no** van en `extraDelEquipo` de `cuentas`.
  `mezclarExtra` deja siempre el valor de la base en esas llaves, y cuando el export es más nuevo que la lectura la
  cuenta quedaría con la cifra del export diciendo "Apify". Se resuelve como `alias.js`, con un paso previo
  (`importador/seguidores.js`, `respetarSeguidores`): Apify posterior → conserva `seg`, `er` y su marca, y su persona
  suma la diferencia (si no, `personas.seg` del export dejaría de ser la suma de sus cuentas); Apify igual o anterior →
  gana el archivo y la cuenta pasa a `seg_fuente: 'export'` con la fecha del archivo; una que ya dice `export` conserva
  su fecha mientras los seguidores no cambien (reimportar sigue sin escribir nada). Fecha de los datos: `meta.generado`
  o, si no viene, el día de la carga en Chile. "Posterior" es estricto: el mismo día gana el export (y la función, al
  revés, no pisa un export del mismo día).
- **El Radar (solo B):** S94 llegó a `v5` mientras se construía este slice con su línea de frescura bajo el nombre de
  la ficha ("Seguidores y ER al 2 nov (export)"), que esperaba una fecha de captura de S101. Para no tener dos líneas
  que dicen lo mismo, esa es **la** línea de "de cuándo": su fecha de captura es la lectura de Apify más nueva de las
  cuentas (`fechaApify`), y dice "Seguidores y ER al 17 nov (Apify)" en vez del "12.340 seguidores · al 17 nov (Apify)"
  del slice (el número ya está en la grilla). Entre las dos grillas de cifras (`#fseg`) va lo que esa línea no dice: el
  origen por red cuando las cuentas difieren ("Instagram al 17 nov (Apify) · TikTok (export)"; "hoy"/"ayer" como en
  S99) y, con dos lecturas o más, una línea chica por cuenta (SVG `role="img"` con su `aria-label`; el texto visible va
  con `aria-hidden`). `#fseg` solo aparece si alguna cuenta
  ya tiene una lectura de Apify o la captura está configurada (igual que el origen de las cifras de S99): con la captura
  sin token la ficha no cambia y no se pide `perfiles_metricas`. Creadores no cambió: ordena y filtra por `seg`, que es
  el mismo número que actualizan la función y `recalcular_seg_personas`. Revisado en Chromium contra una base de mentira
  (`page.route`) a 1280 y 390 px, claro y oscuro.
- **No hay acción nueva que cambie datos desde el navegador** (todo lo escribe la función): no hay Deshacer ni
  `guardando` nuevos.
- **Verificación local:** lint, typecheck, `npx vitest run` completo, `npm run build`, `npm run build:test` +
  `puente-libres`, `chequeo-datos` y `bash scripts/base-local.sh todo` (pgTAP `34_captura_perfiles`). El E2E
  `pruebas/s101-seguidores.spec.mjs` está escrito para la CI y no corrió acá (sin Docker).
