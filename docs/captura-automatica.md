# Captura automática con Apify — diseño final (v5)

**Estado (2026-11-17):** diseño listo para construir en la v5 (`docs/PRD-v5-trabajo-diario.md`, slices **S98–S102**).
Todo queda **construido y apagado**: el día que se active basta seguir el **Runbook de activación** (§11), cargar la
clave y encender en Ajustes. Hasta entonces el proveedor de cifras sigue siendo `manual` (S56) y nada llama a Apify.

La investigación de actores, precios y API es del 2026-11-17 contra la Apify Store, docs.apify.com y la doc de
Supabase. Los precios de la Store cambian: **S99–S101 vuelven a mirarlos** antes de fijar los actores, y el runbook
los revisa el día de activar (§11, paso 3).

## 1. Qué trae, cuándo y de quién

| Qué | De quién | Cuándo | Decidido por |
|---|---|---|---|
| **Métricas de piezas**: posts y reels de Instagram, videos de TikTok (por el link de `piezas.link`) | Las piezas con link de las campañas activas (no archivadas; de `desde` a `hasta` + `cierre_dias`) publicadas hace 60 días o menos | **Una vez a la semana** (lunes) **y al cierre** de cada campaña (`hasta` + `cierre_dias`, 2 por defecto, para que una pieza del último día tenga 48 h de cifras). Además, el botón **"Actualizar cifras"** de la campaña | Usuario (2026-11-17); `cierre_dias` es propuesta |
| **Historias de Instagram** (se borran a las 24 h) | Los creadores en estado **Aceptó** o **Publicó** de campañas activas, con cuenta de Instagram | **Todos los días** (23:00 UTC = 20:00 en verano / 19:00 en invierno de Chile) | Usuario |
| **Perfil y seguidores** (Instagram y TikTok) | (a) los creadores de campañas activas y de propuestas abiertas; (b) opcional, el resto de la base en rotación | (a) **semanal** (lunes); (b) **toda la base cada 90 días**, un treceavo por semana, **apagada** hasta que un admin la encienda | Usuario: perfiles semanales (2026-11-19); la rotación de la base, propuesta (S101 la deja construida y apagada) |

Lo que **no** trae, a propósito: comentarios, seguidores de nadie, textos completos de los posts (solo hashtags,
menciones y si declara publicidad), historias de cuentas privadas, historias de TikTok, y nada con la sesión o las
cookies de una cuenta.

## 2. Actores elegidos (verificados el 2026-11-17)

Precio "Free" = el del plan gratis de Apify según el README del actor; "desde" = el más bajo que muestra la Store (plan
Business). El presupuesto (§9 del PRD) usa siempre el precio del plan gratis o el peor publicado.

| Para qué | Actor | Input que manda la función | Precio por 1.000 | Por qué este |
|---|---|---|---|---|
| Posts y reels de Instagram por URL | **`apify/instagram-scraper`** | `{"directUrls": ["https://www.instagram.com/p/<shortcode>/", "https://www.instagram.com/reel/<shortcode>/"], "resultsType": "posts", "resultsLimit": 1, "addParentData": false}` | Free US$2,70 · Starter 2,30 · Scale 1,90 · Business 1,50 (pago por resultado) | Mantenido por Apify; acepta `/p/` y `/reel/` directo. **Ojo:** la URL va con shortcode, no con el id numérico |
| Videos de TikTok por URL | **`clockworks/tiktok-video-scraper`** | `{"postURLs": [...], "scrapeRelatedVideos": false, "shouldDownloadVideos": false, "shouldDownloadCovers": false}` | Free US$3,00 ("incluye relacionados": por eso `scrapeRelatedVideos: false`) · desde 1,00 | Es el de URL puntual de clockworks (2.976 usuarios al mes). Los links cortos `vm.tiktok.com` no están documentados: la función los resuelve antes (§5.4) |
| Perfiles de Instagram | **`apify/instagram-profile-scraper`** | `{"usernames": [...]}` (sin `includeAboutSection`, que es pagado y no hace falta) | Free US$2,60 · Starter 2,30 · desde 1,60 | Mantenido por Apify; trae los conteos sin pedir posts |
| Perfiles de TikTok | **`clockworks/tiktok-profile-scraper`** | `{"profiles": [...], "resultsPerPage": 1, "profileScrapeSections": ["videos"], "shouldDownloadVideos": false, "shouldDownloadCovers": false, "shouldDownloadAvatars": false}` | La Store dice "desde US$1,00" y su FAQ "US$5 por 1.000": **presupuestamos 5,00** | Los conteos del perfil vienen en `authorMeta` del último video; con `resultsPerPage: 1` es un resultado por perfil. Un perfil sin videos no trae `authorMeta`: queda "sin dato" |
| Historias de Instagram | **`datavoyantlab/advanced-instagram-stories-scraper`** (principal) | `{"usernames": [...]}` | US$0,099 por corrida + US$2,80 por 1.000 usuarios revisados | Sin login ni cookies; 4,72/5, 386 usuarios al mes, 100 % de corridas bien; trae menciones, hashtags, enlaces y si es colaboración pagada. **En el plan Free de Apify hay que pedirle acceso por correo** al autor; con plan pago, directo |
| Historias (respaldo) | `dami_studio/instagram-stories-scraper` | `{"profiles": [...], "mode": "storiesOnly", "includeHighlights": false, "maxStoriesPerProfile": 25}` (sin `sessionCookies`) | US$2,50 por 1.000 filas (Free) · desde 2,44 | Mismos campos útiles (`mentions`, `hashtags`, `linkUrls`, `isSponsored`). **En Free lee solo el primer perfil**: necesita plan pago. 53 usuarios al mes, sin calificación todavía |

**Descartados:** `louisdeconinck/instagram-stories-scraper` (US$0,02 por perfil con historias + 0,10 por corrida =
US$20 por 1.000; calificación 1,3/5); `parsebird/instagram-story-scraper` (US$14,99 por 1.000 cuentas y sin menciones
ni hashtags); `shareze001/scrape-instagram-story-by-cookies` y cualquier otro que pida la cookie de una sesión (ver
§3). Alternativa a los de posts: `apify/instagram-post-scraper` (mismo precio en Free y Starter; dice traer "sponsored"
y "paid partnership", pero el nombre del campo no está confirmado).

Los ids, los inputs y los mapeos viven en **un solo archivo** (`supabase/functions/captura/actores.js`): cambiar de
actor es cambiar una entrada y su fixture, no la función.

**S99 (2026-11-19):** los dos actores de posts (`apify/instagram-scraper` y `clockworks/tiktok-video-scraper`) quedaron
en `actores.js` con el input y los precios de esta tabla. **No se volvieron a mirar en la Store** (el slice se construyó
sin llamar a Apify ni abrir sus páginas): el paso 3 del runbook (§11) es el que confirma input, campos y precio antes de
encender.

**S100 (2026-11-19):** los dos de historias quedaron en `actores.js` (`historias`: `datavoyantlab/…`, US$2,80 por 1.000
usuarios + US$0,099 por corrida, mínimo de la corrida US$0,15; `historias_respaldo`: `dami_studio/…`, US$2,50 por
1.000) con el input de esta tabla y los campos de §2.1, **sin volver a mirar sus páginas** (mismo motivo: nada sale a la
red mientras se construye). Los confirma el paso 3 del runbook. `actores.test.js` revisa que ninguno lleve cookies.

**S101 (2026-11-19):** los dos actores de perfiles (`apify/instagram-profile-scraper` y
`clockworks/tiktok-profile-scraper`) quedaron en `actores.js` con el input y los precios de esta tabla (Instagram
US$2,60 por 1.000; TikTok presupuestado al peor publicado, US$5 por 1.000). **Tampoco se volvieron a mirar en la Store**
(sin llamar a Apify ni abrir sus páginas): el paso 3 del runbook (§11) confirma input, campos y los dos precios de
TikTok antes de encender. Fixtures: `instagram-perfiles.json` (una pública, una privada con sus conteos, un conteo raro,
un `not_found`) y `tiktok-perfiles.json` (una con `authorMeta`, una sin videos, una `PROFILE_PRIVATE`, una `NOT_FOUND`).

### 2.1 Campos de salida que se usan

| Actor | Campos |
|---|---|
| `apify/instagram-scraper` (por post) | `url`, `shortCode`, `type`, `productType`, `timestamp`, `likesCount` (−1 = likes ocultos), `commentsCount`, `videoViewCount`, `videoPlayCount`, `hashtags[]`, `mentions[]`, `caption` (solo para buscar la palabra "publicidad"; **no se guarda**), `ownerUsername`; `isSponsored`/`paidPartnership` si viene (no confirmado) |
| `clockworks/tiktok-video-scraper` | `webVideoUrl`, `createTimeISO`, `playCount`, `diggCount`, `commentCount`, `shareCount`, `collectCount`, `isAd`, `text` (no se guarda), `hashtags[].name`, `mentions[]`, `authorMeta.name`, `authorMeta.fans` |
| `apify/instagram-profile-scraper` | `username`, `followersCount`, `followsCount`, `postsCount`, `verified`, `private`, `isBusinessAccount` (`latestPosts`, `biography`, `externalUrl`, `profilePicUrl` **no se guardan**) |
| `clockworks/tiktok-profile-scraper` | `authorMeta.{name, fans, following, heart, video, verified, privateAccount}`; los errores traen `errorCode` (`PROFILE_PRIVATE`, `NOT_FOUND`) |
| `datavoyantlab/advanced-instagram-stories-scraper` | por historia: `pk`/`id`, `taken_at`, `expiring_at`, `media_type`, `image_versions2` (se elige la imagen más chica de al menos 480 px), `video_versions` (no se baja), `reel_mentions`, `story_hashtags`, `story_link_stickers`, `is_paid_partnership`, usuario |
| `dami_studio/instagram-stories-scraper` | `storyId`, `takenAt`, `expiresAt`, `mediaType`, `imageUrl`, `mentions`, `hashtags`, `linkUrls`, `isSponsored`, `username` |

Los nombres de campo cambian con las versiones del actor: cada uno tiene su **fixture sintético** (§10) y el mapeo
tolera que falte cualquier campo (queda `null`, nunca un error).

## 3. Historias: riesgos y alternativa (léelo antes de encender)

- **Términos de las redes.** Instagram prohíbe recolectar información de forma automatizada sin su permiso (Términos
  de uso; https://help.instagram.com/740480200552298) y TikTok tiene una regla parecida. Todo lo de Apify (posts,
  perfiles e historias) está en esa zona. Con datos públicos y sin una cuenta de la agencia de por medio, el riesgo
  para Von Raab es bajo, pero no es cero, y las historias son lo más sensible: son contenido efímero, con la cara y la
  voz del creador.
- **Nunca con cookies ni con la sesión de una cuenta**, ni de la agencia ni de un creador: Instagram puede bloquear o
  borrar esa cuenta, y ahí sí se rompen los términos de forma directa. **El diseño no tiene dónde cargar una cookie**
  (el input de los actores se arma en `actores.js` sin ese campo) y un test lo revisa.
- **Son frágiles.** Los actores sin login dependen de servicios intermedios: pueden fallar días enteros sin aviso, y
  una historia que no se capturó en sus 24 h no vuelve. Por eso la historia capturada es **una ayuda**, no la prueba
  oficial: el Radar dice "capturada automáticamente" y nunca da por incumplida una historia porque no apareció.
- **No se ven:** cuentas privadas, cuentas con restricción de edad y, a veces, historias de "Mejores amigos".
- **Alternativa oficial, sin scraping:** (a) que el creador suba la **captura de pantalla de la historia y de sus
  estadísticas** (lo que hace hoy la industria): cabe como campo del enlace de aprobación (S97) o del formulario (S95);
  (b) a futuro, la **API de Instagram (Graph)** con autorización del creador (cuenta profesional): trae sus historias y
  el alcance real, pero exige una app aprobada por Meta y un token por creador que vence (§12).

## 4. La API de Apify, como la usa el Radar

- **Autenticación:** `Authorization: Bearer <APIFY_TOKEN>` en el header (docs.apify.com/api/v2/getting-started).
  Nunca `?token=` en la URL: quedaría en los logs.
- **Ejecutar en asíncrono, con webhook.** `POST https://api.apify.com/v2/acts/<usuario>~<actor>/runs` (la doc nueva lo
  escribe `/v2/actors/:actorId/runs`; la base de la URL es una constante en `apify.js` y "Probar conexión" la valida)
  con estos parámetros:
  - `maxTotalChargeUsd`: el tope de gasto de esa corrida (§6); Apify no cobra más que eso, sea cual sea el modelo de
    precio del actor.
  - `maxItems`: la cantidad de URLs o usuarios + 10 % (limita lo que se cobra en los de pago por resultado).
  - `timeout`: 900 s (historias y perfiles) o 600 s (posts); `memory`: lo que pida el actor por defecto.
  - `webhooks`: base64 de `[{"eventTypes": ["ACTOR.RUN.SUCCEEDED", "ACTOR.RUN.FAILED", "ACTOR.RUN.TIMED_OUT",
    "ACTOR.RUN.ABORTED"], "requestUrl": "<SUPABASE_URL>/functions/v1/captura/webhook", "headersTemplate":
    "{\"x-radar-webhook\": \"<CAPTURA_WEBHOOK_SECRET>\"}"}]`. Responde 201 con el run (`id`, `status`,
    `defaultDatasetId`).
- **Por qué no `run-sync-get-dataset-items`:** espera hasta 300 s (después responde 408 y la corrida sigue cobrando),
  pero una Edge Function del plan gratis de Supabase corta a los **150 s** de reloj y `pg_net` espera por defecto
  **2 s**: con la llamada síncrona se perderían corridas pagadas. Asíncrono + webhook sirve igual para 1 link y para
  500.
- **El webhook.** Apify llama a `captura/webhook` al terminar; reintenta lo que no sea 2xx con espera creciente (11
  veces, hasta ~32 h) y corta cada llamada a los 2 min; puede llegar repetido. La función responde rápido, es
  idempotente por `run_id` (una corrida ya procesada se ignora con 200) y valida `x-radar-webhook` en tiempo
  constante. Un `run_id` que no está en `capturas` → 200 sin hacer nada (no provoca reintentos).
- **Leer resultados:** `GET /v2/datasets/<defaultDatasetId>/items?clean=true&format=json&limit=<n>`.
- **Leer el costo:** `GET /v2/actor-runs/<runId>` → `usageTotalUsd` (costo total de la corrida; con el token del dueño
  incluye uso de plataforma y eventos), `chargedEventCounts`, `pricingInfo.minimalMaxTotalChargeUsd` y
  `options.maxTotalChargeUsd`. La doc avisa que la primera lectura al terminar puede ser preliminar: el webhook guarda
  ese costo con `costo_final = false` y el job diario `captura-reconciliar` lo vuelve a leer (§7).
- **Reintentos y tiempo (S109, R6).** Solo los `GET` (leer una corrida o sus ítems) se reintentan una vez ante 429,
  5xx o una falla de red: un `POST …/runs` **nunca** se repite, porque si Apify alcanzó a aceptarlo el segundo lanzaría
  otra corrida pagada que ninguna fila cuenta. Cada pedido a Apify se corta a los **20 s** (`PLAZO_MS` de `apify.js`).
- **Topes de la cuenta.** Además de `maxTotalChargeUsd`, la cuenta de Apify tiene su límite mensual
  (`GET`/`PUT /v2/users/me/limits`, `limits.maxMonthlyUsageUsd`, y `current.monthlyUsageUsd`). Se fija a mano al
  activar (runbook, paso 4) un 25 % por sobre el tope del Radar: es la segunda barrera. En el plan Free, Apify **corta
  solo** al llegar a los US$5 del mes.
- **Límites:** plan Free, 5 corridas a la vez (el Radar usa como mucho 4: una por actor). Token con permisos
  limitados ("Limit token permissions"): permiso **Run** sobre los 6 actores y acceso al almacenamiento por defecto
  de las corridas que lanza; si un actor de la Store falla por permisos con el token limitado, se usa uno sin límite
  (sigue solo en los secretos de Supabase). `GET /v2/users/me/limits` puede no responder con un token limitado: el
  panel de Ajustes muestra entonces solo el gasto que registró el Radar.

## 5. Las Edge Functions

### 5.1 Una función, `captura`, con dos entradas

`supabase/functions/captura/` (`verify_jwt = false` en `supabase/config.toml`, como `admin-usuarios`: valida cada
llamada ella misma).

| Entrada | Quién la llama | Cómo se autentica | Qué hace |
|---|---|---|---|
| `POST /captura` `{accion: 'estado'}` | El Radar (B), cualquier miembro | JWT de la sesión → `miembros` | `{configurado, encendida, tipos, mes: {gastado, tope}}`. **Sin `APIFY_TOKEN` responde `{configurado: false}`** y nada más |
| `POST /captura` `{accion: 'actualizar', campana_id}` | Botón "Actualizar cifras" | JWT + que **la RLS de esa persona** le deje ver la campaña (consulta con su token) | Corrida de posts de las piezas con link de esa campaña. Máximo una cada `enfriar_horas` (6) por campaña |
| `POST /captura` `{accion: 'probar'}` | Ajustes, solo admin | JWT + rol admin | `GET /v2/users/me` (solo el nombre del plan) y, si el token deja, `GET /v2/users/me/limits` |
| `POST /captura` `{accion: 'programada', tipo}` | pg_cron (vía `private.disparar_captura`) | header `x-radar-cron` = `CAPTURA_CRON_SECRET` | `historias`, `posts_semanal`, `posts_cierre`, `perfiles`, `reconciliar`, `limpiar` |
| `POST /captura/webhook` | Apify | header `x-radar-webhook` = `CAPTURA_WEBHOOK_SECRET` | Lee la corrida, sus ítems y su costo; escribe; cierra la corrida |

Respuestas: siempre JSON con `ok`; lo que no se hizo, con `motivo` de una lista cerrada (`no_configurado`, `apagada`,
`sin_presupuesto`, `muy_seguido`, `sin_piezas`, `no_autorizado` y `apify_fallo`; desde S101 ya no hay
`no_disponible`) y sin datos de Apify ni del token. Lo que "no se corre" (apagada, sin presupuesto, muy
seguido, sin piezas, no configurado) responde **200**; la sesión, el JWT de quien no es miembro, una campaña que su RLS
no deja ver o un secreto que no calza, **401/403** (`no_autorizado`); Apify que no acepta o no responde, **502**
(`apify_fallo`; el webhook se reintenta solo); un pedido mal formado, 400 sin motivo. `muy_seguido` trae `vuelve` (ISO).

**Cómo quedó (S99):**

- **"Actualizar cifras"** (`actualizar`): las piezas con link capturable de esa campaña (todas, sin el límite de 60
  días: alguien lo pidió), una corrida por red (de a 100), prioridad 2 (como los posts al cierre), con el tope de la
  campaña. "Una cada `enfriar_horas`" cuenta las corridas manuales `pendiente`, `corriendo` o `terminada`: una que
  Apify no aceptó (`fallida`) no traba el siguiente intento.
- **Programadas de posts** (`posts_semanal`, `posts_cierre`): las piezas de **todas** las campañas que tocan, juntas,
  **una corrida por actor** (de a 100 URLs), para no pasar de las corridas simultáneas de Apify. Una campaña que ya
  gastó su tope del mes queda fuera; las piezas con fecha de hace más de 60 días, también. Si la corrida es de una sola
  campaña va con su `campana_id`; si es de varias, `campana_id` null y una fila de `capturas_reparto` por campaña con
  sus ítems (al terminar, el costo se reparte por ítems; `reconciliar` lo vuelve a repartir con el definitivo).
- **`capturas.detalle`** guarda, por pieza pedida, su id y la clave del post (`ig:<shortcode>` / `tt:<id del video>`;
  así un link corto de TikTok resuelto llega a su pieza) y conteos (`sin_resolver`, `pedidas`, `sin_datos`,
  `no_guardadas`). Nunca links, textos ni usuarios.
- **Webhook idempotente:** antes de procesar, la función "reclama" la corrida (`terminada = now()` solo si sigue
  `pendiente`/`corriendo` y nadie la tomó en la última media hora). Un aviso repetido o junto con `reconciliar`
  responde `{ok: true, ya: true}` sin leer ni escribir. Si Apify todavía no la termina o no se puede leer, la suelta.
  Siempre se lee la corrida de la API (con el token), nunca se confía en lo que trae el aviso.
- **`reconciliar`:** las abiertas de hace más de 2 h se leen de Apify y se procesan (con el costo como definitivo); las
  que siguen sin terminar después de 24 h, o que nunca alcanzaron a iniciarse (sin `run_id`), pasan a `perdida`; las
  cerradas con `costo_final = false` toman el costo definitivo.
- **`limpiar`:** borra `capturas` de más de 400 días (su reparto se va en cascada). Las imágenes de historias, S100.

**Cómo quedó (S100):**

- **`programada` `historias`** (todos los días, 23:00 UTC): las campañas activas (como `posts_semanal`: de `desde` a
  `hasta` + `cierre_dias`) que no gastaron su tope del mes; de ellas, los creadores en **Aceptó** o **Publicó** (el estado
  del equipo, `extra.estado`; sin él, "publicó" si el export dice `activado`) con cuenta de Instagram, **una vez cada
  uno** aunque estén en dos campañas. Una corrida con todos (de a 500), `motivo = 'diaria'` (prioridad 1: corre aunque
  quede menos del 20 % del mes), `maxItems` = usuarios × 25, `timeout` 900 s, el actor que diga
  `captura_config.actor_historias`. Con una sola campaña va con su `campana_id`; si no, `capturas_reparto` por campaña
  (ítems = sus creadores en la corrida). Apagada, con `historias = false` o sin nadie a quien pedirle, no corre.
- **`capturas.detalle`** de una corrida de historias: `{cuentas: {<cuenta_id>: [<campana_id>…]}}` (ids, nunca usuarios)
  y, al terminar, los conteos `coinciden`, `no_coinciden`, `ya`, `sin_cuenta` y `sin_imagen`.
- **El webhook** (`historias-corrida.js`): mapea los ítems con el actor de la corrida (los dos dan la misma forma,
  `historias.js`), descarta las cuentas que no se pidieron y las ya guardadas (`cuenta_id`, `story_id`), y elige **una**
  campaña por historia con `coincideCampana`: menciona una cuenta de la marca (`extra.cuentas_marca` de S94; sin eso, el
  nombre del cliente sin espacios), usa un hashtag de la campaña (sus `keywords`, sin espacios ni tildes), enlaza a su
  dominio (`extra.dominios` si existe, o un dominio con el nombre de la marca, de 4 letras o más) o viene marcada como
  colaboración pagada. La de más señales gana; con empate, la campaña más reciente. Las que no coinciden **no dejan
  fila ni archivo**. De las que coinciden: la imagen (si `guardar_imagen_historias`) se baja en esa misma corrida (solo
  https, jpeg/webp/png, ≤ 2 MB, sin cookies), de a 5 con 100 s de plazo, y se sube a
  `historias/<campana_id>/<persona_id>/<story_id>.jpg`; la `piezas` (`tipo = 'story'`, red INSTA, link
  `/stories/<usuario>/<id>/`, fecha = el día en Chile en que se publicó o el de la captura, `extra.captura = {fecha,
  captura_id, actor, historia: true}`) y la fila de `historias_capturadas` (upsert sin pisar). La que no alcanzó imagen
  se guarda igual.
- **`limpiar`**, además: las imágenes de campañas que terminaron hace más de `dias_imagen` (o, sin fin, capturadas antes
  de eso) se borran **por la API de Storage** de a 100 y su fila queda con `imagen = null`; si Storage no deja, la fila
  no cambia y se intenta la semana siguiente. Responde `{ok, borradas, imagenes}`.
- **Sin migración:** la pieza `story` que crea `service_role` la vincula el trigger de S87 con la Story comprometida
  pendiente (pgTAP `33_captura_historias`).
- **En el Radar (B):** la sección **Historias capturadas** de la campaña (`vistas/historias-capturadas.js`), solo con la
  captura configurada y encendida y alguna historia; la pieza comprometida que cumplió una historia capturada dice
  "Publicada · capturada automáticamente".

**Cómo quedó (S101), perfiles:**

- **`programada` `perfiles`** (job `captura-perfiles`, lunes 12:00 UTC): con `perfiles_activos` y `perfiles_base`
  apagados responde `apagada`. Si no, junta (a) las cuentas de Instagram y TikTok de los creadores de las campañas
  activas (la misma regla que `posts_semanal`, sin las que ya gastaron su tope del mes) y de las **propuestas abiertas**
  (`borrador` o `enviada`, por `seleccion`) y (b) si está encendida, la base completa. `elegirPerfiles` (`perfiles.js`,
  puro) elige: los activos sin repetir cuentas y sin los leídos en los últimos 7 días; después la base, la lectura más
  vieja primero (las nunca leídas antes), solo las que ya cumplen 84 días (la vuelta de 13 semanas) y hasta el cupo de
  la semana (un treceavo de las cuentas de esa red); tope de 500 cuentas por red y semana (activos y base juntos). "La
  última lectura" de una cuenta es su `extra.seg_fecha` (de Apify o del export que la reemplazó): un export de esta
  semana también cuenta como leída.
- Una corrida **por red y por grupo** (como mucho 4): primero las de activos (prioridad 4) y después las de la base
  (prioridad 5), así los activos se llevan el presupuesto antes. Cada una con `decidir` (sin tope de campaña: es de
  varias); lo que `maxTotalChargeUsd` no alcanza a pagar al precio de referencia queda fuera (`detalle.fuera_de_tope`)
  y se lee la semana siguiente. `capturas.tipo = 'perfiles'`, `motivo` `semanal` (activos) o `base`; `campana_id` la
  única campaña de todas sus cuentas o null con su `capturas_reparto` por ítems (una cuenta solo de una propuesta no
  reparte); `detalle.cuentas` son **ids** de cuentas, nunca usuarios. El input son los `usuario_norm` (solo
  `^[a-z0-9._]{1,30}$`).
- **Webhook:** cruza cada resultado con su cuenta por red y usuario; una fila en `perfiles_metricas` por cuenta y día
  (el día en Chile en que terminó la corrida; un upsert por `(cuenta_id, fecha)`); `cuentas.seg` con
  `extra.seg_fuente = 'apify'` y `seg_fecha` **solo si la lectura es más nueva** (`cambiosDeCuenta`: una lectura de
  Apify anterior o del mismo día se reemplaza; un export con fecha igual o posterior, no; sin fecha, gana la lectura);
  después `recalcular_seg_personas` (RPC solo para `service_role`) deja `personas.seg` como la suma de sus cuentas y su
  `tramo` con los cortes de `tramoDe`. `detalle` suma `pedidas`, `sin_datos` (sin videos, privada en TikTok, no existe)
  y `seg_actualizados`.
- **Importador:** un export con fecha (`meta.generado`, o el día de la carga) **anterior** a `seg_fecha` de Apify no
  pisa `seg` ni `er` de esa cuenta y su persona suma la diferencia; si el export es igual o más nuevo, gana y la cuenta
  pasa a `seg_fuente: 'export'` con la fecha del archivo. El resumen dice "Seguidores: N cuentas quedaron con la cifra
  de Apify…". Va como `alias.js` (paso previo), no por `extraDelEquipo` (ver las notas de S101).
- **El Radar (B):** de cuándo son los seguidores lo dice la línea de frescura de S94 bajo el nombre ("Seguidores y ER
  al 17 nov (Apify)", con la lectura de Apify más nueva de sus cuentas; si no, la del export). Debajo de las cifras, si
  sus redes tienen orígenes distintos, cada una ("Instagram al 17 nov (Apify) · TikTok (export)") y, con dos lecturas o
  más, una línea chica por cuenta con su texto ("subió 3 % en 2 meses"); eso solo si alguna cuenta tiene una lectura de
  Apify o la captura está configurada. Creadores ordena y filtra por `seg`, que es el mismo número.

**Cómo quedó (S102), Ajustes, topes y costo:**

- **Ajustes → Captura automática** (`src/vistas/captura-ajustes.js`, solo B y solo admin; la carga con Ajustes, en el
  archivo de `mas`): sin token, solo "No configurada: falta el token de Apify" y el enlace al manual (§11). Configurada:
  el **Estado** ("Apagada", "Encendida" o "Encendida, sin presupuesto este mes") con **Probar conexión** ("Conectado ·
  plan Starter", o el motivo); el **Gasto del mes** (barra con su texto, "US$12,40 de US$20 · 62 %", y, si el token
  deja leerlo, "Apify dice: US$13,10 de US$25 este mes"); el interruptor **Captura automática** y uno por tipo
  (**Historias de Instagram**, **Posts y videos**, **Perfiles de campañas activas**, **Toda la base**), cada uno con
  su costo aproximado del mes (los precios de §2 con lo que hay ese día en el Radar: `estimarCostos` y
  `volumenCaptura` de `calculo/captura.js`); **Actor de historias** (Principal / Respaldo) y **Guardar la imagen de las
  historias**; **Topes y días** (tope del mes, por campaña y por corrida en US$, la lectura de cierre y los días que se
  guardan las imágenes, con los rangos de §8) con **Guardar topes**; y **Últimas corridas** (las 20 más nuevas: tipo,
  motivo, campaña, estado, ítems, costo y cuándo; "Sin presupuesto" en ámbar, "Falló" y "Perdida" en rojo).
- Todo se guarda en `captura_config` con la versión leída (`guardarCapturaConfig`, `datos/captura.js`): si otro admin
  guardó antes, no se pisa ("Alguien más cambió la captura automática…") y la sección vuelve a leer. Cada cambio es una
  entrada de Deshacer (un interruptor, el actor o el formulario de topes entero). Con "Exigir código" (S76) y sin su
  código, el admin la ve en solo lectura con el mensaje de siempre (la base tampoco lo deja: `private.rol_actual()`).
- **Vista de la campaña** (`src/vistas/captura-campana.js`, admin, con la captura configurada): "Captura: US$1,20 de
  US$6 este mes" (`gasto_campana()`) y **Tope propio para esta campaña** (vacío = el general). Guarda
  `campanas.extra.tope_captura_usd` con `editarCampana` (Deshacer lo deja como estaba). La función lo respeta en las
  cuatro corridas (`topeDeCampana` de `topes.js`; `repo.campanasActivas` trae esa llave y `topePropio` la lee para
  "Actualizar cifras"). La migración `tope_captura_campana` deja cambiarla solo a un admin desde la API (trigger
  `campanas_tope_captura`, de 0 a 100) y el importador ya no la borra al reimportar (`extraDelEquipo` de `campanas`).

### 5.2 Archivos

| Archivo | Qué |
|---|---|
| `index.ts` | Lee el entorno (`APIFY_TOKEN`, `CAPTURA_CRON_SECRET`, `CAPTURA_WEBHOOK_SECRET`, `SUPABASE_URL`, la clave secreta que inyecta Supabase) y arma `crearManejador({repo, apify, reloj})`. Como `admin-usuarios/index.ts` |
| `manejador.js` | Rutas, autenticación, decisiones. Todo lo externo llega por parámetro (probado con Vitest) |
| `apify.js` | Cliente HTTP mínimo con `fetch` inyectable: `iniciarCorrida`, `leerCorrida`, `leerItems`, `probar`. Un reintento ante 429/5xx; mensajes de error limpios |
| `actores.js` | `ACTORES`: por tipo, el id del actor, `armarInput(lista)`, `mapear(items)` y su precio de referencia. **Ningún input lleva cookies ni sesión** (test) |
| `mapeo.js` | Puro: ítems de cada actor → filas de `piezas`, `historias_capturadas`, `perfiles_metricas`; `coincideCampana(historia, campaña)`; fechas al día de Chile |
| `perfiles.js` | Puro (S101): `elegirPerfiles({activos, base, ultimas, cupo, tope, hoy})` y `cupoBase(total)` |
| `topes.js` | Puro: `presupuesto({topeMes, gastadoMes, topeCampana, gastadoCampana, topeCorrida})`, `decidir(...)` → `{correr, maxTotalChargeUsd}` o `{correr: false, motivo}` |
| `repo.js` | Lo que lee y escribe en la base con la clave secreta (solo después de validar). Si una campaña es visible lo pregunta con un cliente con la sesión de quien llama (`comoUsuario`), así decide su RLS |
| `historias.js` | S100, puro: `mapearHistoriaPrincipal` / `mapearHistoriaRespaldo` (la misma forma), `coincideCampana`, `elegirCampana`, `elegirImagen` (la más chica de ≥ 480 px), `pedidoHistorias` (a quién), `rutaImagen` y `linkHistoria` |
| `historias-corrida.js` | S100: `crearHistorias({repo, apify, almacen, descargar, …})` → `lanzar`, `escribir` (el webhook) y `limpiarImagenes`; `crearDescargar` (bajar una imagen) y `crearAlmacen` (el bucket `historias` con la clave secreta) |
| `repo-historias.js` | S100: lo que las historias leen y escriben (creadores, cuentas, campañas, `historias_capturadas`, la pieza `story`); `index.ts` lo junta con `repo.js` |
| `consultas.js` | Lo que comparten `repo.js` y `repo-historias.js`: `leer` (lanza "lectura de …" sin el mensaje de la base), `todas` (de a 1.000), `trozos` (de a 200 ids) y `porTrozos` |
| `resolver.js` | Links cortos de TikTok → largos (`fetch` con `redirect: 'manual'`, 5 s), solo para `vm.`/`vt.tiktok.com` y `tiktok.com/t/` por https |
| `fixtures/*.json` | Respuestas sintéticas de cada actor y de la API (§10) |
| `fixtures/falsos.js` | Solo para los tests del manejador (no se despliega): `fixture`, los secretos de mentira, `capturasEnMemoria` (la parte de las capturas del repo en memoria) y `apifyFalso` |
| `../_compartido/derivadas.js`, `../_compartido/formulas.js` | `derivadas` (ER y EMV de una pieza) y `evaluar` (las fórmulas del equipo) se mudan acá y `src/calculo/piezas.js` / `formulas.js` los reexportan: la función calcula ER y EMV con la misma regla que el Radar (el patrón de `admin-usuarios/reglas.js`, que ya importa `src/calculo/usuarios.js`) |

### 5.3 Secretos (solo en Supabase, nunca en el repo, `.env`, `VITE_*` ni Vercel)

| Secreto de Edge Functions | Qué |
|---|---|
| `APIFY_TOKEN` | El token de Apify. **Sin él, todo responde "no configurado"** |
| `CAPTURA_CRON_SECRET` | Valor largo al azar; el mismo va en Vault (`captura_cron_secret`) para pg_cron |
| `CAPTURA_WEBHOOK_SECRET` | Valor largo al azar; viaja a Apify en `headersTemplate` de cada corrida |

### 5.4 Detalles que importan

- **Links cortos de TikTok** (`vm.`/`vt.tiktok.com`, `/t/`): `fetch(link, {redirect: 'manual'})` y se toma
  `Location`; si no resuelve, la pieza queda en `detalle.sin_resolver` de la corrida y no se cobra. Desde S109 se
  resuelven de a 8 a la vez, con 5 s cada uno y **20 s en total** (`resolverTodos` de `resolver.js`): lo que no alcanzó
  queda sin resolver.
- **"Actualizar cifras" crea su fila antes de resolver los links (S109, R5).** Así el "una cada `enfriar_horas`" la ve,
  y el índice único `capturas_manual_en_vuelo_uidx` (una manual en vuelo por campaña) hace de candado: un segundo pedido
  de la misma campaña (el reintento tras el corte de 60 s del Radar, o dos personas a la vez) choca y responde "muy
  seguido". Esa fila es la primera corrida del pedido; las siguientes (otra red, o más de 100 links) llevan
  `detalle.lote = 1, 2…`. Si ningún link se pudo leer, la fila queda `fallida` ("Ningún link se pudo leer."), sin costo.
  El Radar, ante el corte, no ofrece reintentar: dice "Las cifras pueden estar en camino" y busca esa fila.
- **El run_id que no se pudo guardar (S109, R6).** Si Apify aceptó la corrida y lo que falla es guardar su `run_id`, se
  reintenta 3 veces; si no se puede, la fila sigue pendiente con su tope (cuenta en lo gastado) y el `run_id` va a un
  log estructurado (`{"evento": "run_sin_guardar", "captura_id", "run_id"}`). Nunca queda `fallida` con costo 0.
  `reconciliar` pasa a `perdida` la que no tiene `run_id` y le deja como costo su tope (lo más que Apify pudo cobrar).
- **Quién llama (S109, SB-04).** Además de ser miembro, quien tiene un código (factor) verificado debe entrar con él
  (`aal2`), con o sin "Exigir código", como `private.es_miembro()`. `probar` exige además ser admin y, con "Exigir
  código", `aal2`.
- **Qué piezas entran:** solo con link de Instagram (`/p/`, `/reel/`, `/tv/`) o TikTok (`/video/`) según
  `reconocerLink` de `src/calculo/links.js` (se reusa la lógica, con test de que coinciden).
- **Escritura:** métricas en las columnas de siempre de `piezas`; `extra.captura = {fecha, captura_id, actor,
  likes_ocultos?, guardados?}` y `extra.texto = {hashtags[≤30], menciones[≤20], divulga}` (el mismo formato que deja el
  importador desde S94). Una cifra que el actor no trae **no pisa** la que había (a mano o del export). ER y EMV se
  recalculan con `derivadas` y la fórmula `emv` de `config_equipo.formulas`.
- **Historias:** se guardan solo las que **coinciden con una campaña activa** del creador (menciona una cuenta de la
  marca, usa un hashtag de la campaña, tiene un enlace a su dominio o viene marcada como colaboración pagada); las
  demás solo se cuentan en `capturas.detalle`. De la que coincide se guarda la imagen (si `guardar_imagen_historias`)
  en el bucket privado `historias`, se crea su `piezas` (tipo `story`, link `https://www.instagram.com/stories/<usuario>/<id>/`,
  sin cifras) y el trigger de S87 la vincula a una pieza comprometida `story` pendiente.
- **Perfiles:** una fila en `perfiles_metricas` por cuenta y día; `cuentas.seg` se actualiza solo si la lectura es más
  nueva que la del export (`cuentas.extra.seg_fuente`/`seg_fecha`), y el importador ya no la pisa con un dato más viejo
  (S101).
- **Todo es por lotes:** posts de a 100 URLs por corrida; historias y perfiles, una corrida por actor con todos los
  usuarios (≤ 500; si son más, varias).

## 6. Topes de gasto

- En **Ajustes → Captura automática** (solo admin, S102), en la fila única `captura_config`: **tope del mes**
  (US$20 por defecto), **tope por campaña** (US$6 por defecto, al mes; un admin puede darle a una campaña uno propio en
  su vista: **Tope propio para esta campaña**, `campanas.extra.tope_captura_usd`, de 0 a 100; S102) y **tope por
  corrida** (US$2). La propuesta de valores está en el PRD (§9) y se confirma con el usuario.
- Antes de cada corrida, `topes.js` calcula lo que queda: `min(tope_corrida, tope_mes − gastado_mes, tope_campaña −
  gastado_campaña)`. Si es menor que `pricingInfo.minimalMaxTotalChargeUsd` del actor (o que US$0,10), **no corre**:
  queda una fila en `capturas` con `estado = 'sin_presupuesto'` y el panel lo dice. Lo que queda va como
  `maxTotalChargeUsd`.
- **S109 (R4): lo comprometido en vuelo cuenta y la reserva tiene candado.** La fila nace `pendiente` con tope 0 y la
  RPC `reservar_captura` (solo `service_role`), con `pg_advisory_xact_lock(hashtext('captura'))`, relee lo gastado y le
  deja lo que de verdad queda de lo que `topes.js` pidió (o la pasa a `sin_presupuesto`). Dos pedidos a la vez, o el
  job y un pedido, se ordenan ahí: el segundo ve lo que tomó el primero, así que entre los dos no pasan el tope del mes
  ni el de la campaña.
- Una corrida que cubre varias campañas (historias, perfiles) reparte su costo por ítems en `capturas_reparto`; el
  gasto de una campaña es la suma de su reparto.
- Prioridad cuando el mes se acaba: 1) historias (se pierden si no se capturan), 2) posts al cierre, 3) posts
  semanales, 4) perfiles de campañas activas, 5) rotación de la base. Las de prioridad 3 a 5 corren solo si queda más
  del 20 % del tope del mes.
- "Gastado" = de cada corrida del mes calendario de Chile, su `costo_usd` o, si sigue pendiente o corriendo y todavía
  no lo tiene, su `tope_usd` (S109: lo que Apify puede llegar a cobrar; en el reparto de una de varias campañas, la
  parte del tope por ítems). Es lo que registró el Radar; lo que diga la cuenta de Apify se muestra al lado si el token deja
  leerlo.

## 7. Programar sin GitHub Actions: pg_cron + pg_net + Vault

Verificado contra la doc de Supabase (2026-11-17): "Scheduling Edge Functions"
(`supabase.com/docs/guides/functions/schedule-functions`), `pg_net` y Vault. Nada usa minutos de GitHub Actions.

- **Los jobs se crean en la migración de S98 y quedan siempre programados**; están "apagados" porque la función SQL que
  llaman revisa `captura_config` y Vault antes de hacer nada:

  | Job (pg_cron, UTC) | Cuándo | Llama a |
  |---|---|---|
  | `captura-historias` | `0 23 * * *` | `private.disparar_captura('historias')` |
  | `captura-posts-semanal` | `0 10 * * 1` | `private.disparar_captura('posts_semanal')` |
  | `captura-posts-cierre` | `0 11 * * *` | `private.disparar_captura('posts_cierre')` |
  | `captura-perfiles` | `0 12 * * 1` | `private.disparar_captura('perfiles')` |
  | `captura-reconciliar` | `30 12 * * *` | `private.disparar_captura('reconciliar')` (costos definitivos; corridas sin webhook después de 2 h: se leen de Apify y se procesan) |
  | `captura-limpiar` | `0 4 * * 0` | `private.disparar_captura('limpiar')` (retención, §10: corre aunque la captura esté apagada, si Vault está configurado; no necesita `APIFY_TOKEN`) |

- `private.disparar_captura(tipo)` (security definer, `search_path = ''`, sin `execute` para `public`, `anon` ni
  `authenticated`): si `captura_config.encendida` es false o el tipo está apagado → no hace nada (salvo `limpiar`, que
  corre siempre que Vault esté configurado: lo ya guardado se borra a tiempo aunque se apague la captura). Si faltan en Vault
  `captura_url` o `captura_cron_secret` → no hace nada y deja `captura_config.ultimo_aviso = 'falta_vault'`. Si está
  todo:

  ```sql
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'captura_url'),
    body := jsonb_build_object('accion', 'programada', 'tipo', p_tipo),
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-radar-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'captura_cron_secret')),
    timeout_milliseconds := 10000);
  ```

- **Por qué un secreto propio y no la clave secreta del proyecto:** la doc de Supabase usa la clave secreta en el
  header `apikey`, pero advierte que mientras la llamada espera, el header queda en `net.http_request_queue` y lo puede
  leer cualquier rol que entre a la base. Con `CAPTURA_CRON_SECRET` lo peor que se puede hacer con lo filtrado es
  pedir una captura (que igual respeta los topes).
- `timeout_milliseconds := 10000`: el valor por defecto de `pg_net` es 2 s; la función responde en menos (solo crea la
  corrida en Apify y contesta 202), pero así no se corta por una latencia.
- **Vault:** los dos valores se crean a mano en el SQL Editor (runbook, paso 7), **nunca en una migración** (quedarían
  en git). Si alguna vez se restaura la base en **otro** proyecto con `pg_dump`, Vault no se puede descifrar allá: hay
  que volver a crear los dos secretos (anotarlo en el runbook general).
- En la base local sin Docker (`scripts/base-local.sh`) no hay `pg_net` ni Vault: `supabase/tests/imitacion.sql` suma
  un `net.http_post` de mentira (anota los pedidos en una tabla) y una vista `vault.decrypted_secrets` de mentira,
  como ya hace con `pg_cron`; `base-local.sh` salta su `create extension`.

## 8. Tablas (S98) y RLS

Modelo de S81: toda tabla que cuelga de una campaña usa `(select private.es_miembro())` y
`campana_id in (select private.campanas_visibles())`. Nadie escribe desde el navegador: escribe la función con la clave
secreta, después de validar.

| Tabla | Columnas | Quién lee |
|---|---|---|
| `captura_config` (fila única) | `encendida` (false), `historias` (true), `posts` (true), `perfiles_activos` (true), `perfiles_base` (false), `actor_historias` ('principal' \| 'respaldo'), `tope_mes_usd` (20; 0–500), `tope_campana_usd` (6; 0–100), `tope_corrida_usd` (2; 0–50), `cierre_dias` (2; 0–14), `enfriar_horas` (6; 1–48), `guardar_imagen_historias` (true), `dias_imagen` (180; 30–730), `ultimo_aviso`, `version`, `updated_by`, `updated_at` | Miembros leen; **solo admin** cambia (con la regla de `config_equipo`: con "Exigir código", un admin sin `aal2` no) |
| `capturas` (corridas) | `tipo` (posts \| historias \| perfiles), `motivo` (semanal \| cierre \| manual \| diaria \| base \| prueba), `campana_id` (null si es de varias), `pedida_por`, `actor`, `run_id` (único), `estado` (pendiente \| corriendo \| terminada \| fallida \| sin_presupuesto \| apagada \| perdida), `items_pedidos`, `items_recibidos`, `filas_escritas`, `tope_usd`, `costo_usd`, `costo_final`, `error` (limpio), `creada`, `terminada`, `detalle` (conteos) | Miembros: las sin campaña y las de campañas que ven. En Realtime (la vista espera su corrida) |
| `capturas_reparto` | `captura_id`, `campana_id`, `items`, `costo_usd` | Como `capturas`, por campaña |
| `historias_capturadas` | `captura_id`, `campana_id`, `persona_id`, `cuenta_id`, `story_id`, `publicada_en`, `vence_en`, `tipo` (imagen \| video), `menciona_marca`, `hashtag_campana`, `enlace_campana`, `pagada`, `imagen` (ruta en Storage o null), `pieza_id`; único (`cuenta_id`, `story_id`) | Quien ve la campaña. **Sin textos, sin las otras cuentas mencionadas, sin datos de quien la vio** |
| `perfiles_metricas` | `cuenta_id`, `fecha`, `seguidores`, `siguiendo`, `publicaciones`, `verificada`, `privada`, `fuente` ('apify'), `captura_id`; único (`cuenta_id`, `fecha`) | Miembros (como `cuentas`) |
| Storage `historias` (privado) | `<campana_id>/<persona_id>/<story_id>.jpg` | `select` para quien ve la campaña (primer segmento de la ruta en `campanas_visibles()`); escribe y borra solo `service_role` |

RPC para el Radar: `public.estado_captura()` (security invoker; gastado del mes, topes y última corrida por tipo, sin
secretos) y `public.gasto_campana(campana_id)`.

S109 (migración `captura_gasto_en_vuelo`): `private.gasto_mes` y `private.gasto_campana` cuentan el tope de lo que está
en vuelo (§6); el índice único parcial `capturas_manual_en_vuelo_uidx` sobre `(campana_id, coalesce(detalle->>'lote',
'0')) where motivo = 'manual' and estado in ('pendiente', 'corriendo')` deja una sola "Actualizar cifras" en vuelo por
campaña (§5.4); y `public.reservar_captura(id, pedido, minimo, tope_campana)` (solo `service_role`, sobre
`private.reservar_captura`) reserva lo que queda con el candado (§6).

## 9. Mapeo a `piezas` y a los perfiles

| `piezas` | Instagram (`apify/instagram-scraper`) | TikTok (`clockworks/tiktok-video-scraper`) |
|---|---|---|
| `impresiones` | `videoPlayCount ?? videoViewCount` (reels y videos); foto y carrusel no traen vistas públicas: no se toca | `playCount` |
| `alcance` | no es público: no se toca | no es público: no se toca |
| `likes` | `likesCount` (−1 → no se toca y `extra.captura.likes_ocultos = true`) | `diggCount` |
| `comentarios` | `commentsCount` | `commentCount` |
| `compartidos` | no es público: no se toca | `shareCount` |
| `fecha` | `timestamp` → día en `America/Santiago` (solo si estaba vacía) | `createTimeISO` → día (igual) |
| `er`, `emv` | `derivadas` (interacciones / seguidores de la cuenta; EMV con la fórmula del equipo) | igual |
| `extra.captura` | `{fecha, captura_id, actor, likes_ocultos?}` | `{fecha, captura_id, actor, guardados: collectCount}` |
| `extra.texto` | `{hashtags, menciones, divulga}`: `divulga` = `isSponsored`/`paidPartnership` si viene, o un hashtag de divulgación de Ajustes, o "publicidad"/"colaboración pagada" en `caption` | igual con `isAd` y `text` |

| Perfil | Instagram (`apify/instagram-profile-scraper`) | TikTok (`clockworks/tiktok-profile-scraper`) |
|---|---|---|
| `perfiles_metricas.seguidores` | `followersCount` | `authorMeta.fans` |
| `siguiendo` | `followsCount` | `authorMeta.following` |
| `publicaciones` | `postsCount` | `authorMeta.video` |
| `verificada` / `privada` | `verified` / `private` | `authorMeta.verified` / `authorMeta.privateAccount` |
| `cuentas.seg` (si es más nuevo) | `followersCount` | `authorMeta.fans` |
| `personas.seg` | se recalcula como la suma de sus cuentas (`private.recalcular_seg_persona`) | igual |

## 10. Pruebas, datos personales y retención

- **Fixtures sintéticos** en `supabase/functions/captura/fixtures/`: `instagram-posts.json` (reel con vistas, foto,
  carrusel, likes ocultos con −1, un ítem con error), `tiktok-videos.json` (con `isAd`, sin `shareCount`, uno privado),
  `instagram-perfiles.json`, `tiktok-perfiles.json` (uno sin videos, uno `PROFILE_PRIVATE`),
  `historias-principal.json` y `historias-respaldo.json` (una que menciona la marca, una con hashtag, una con enlace,
  una que no coincide, una de video), `run-terminado.json`, `run-fallido.json`, `run-costo-preliminar.json`,
  `limites.json`. Usuarios `sintetica_01`…, dominios `example.com`, URLs de imágenes `https://example.com/…`: **ningún
  dato real**.
- Vitest (`supabase/functions/**/*.test.js` ya está en `vite.config.js`): mapeo por actor, topes, rutas y
  autenticación, sin token → `no_configurado`, webhook repetido, costo preliminar → final, ningún input con cookies, el
  token nunca en una URL ni en un log.
- pgTAP (`bash scripts/base-local.sh todo`): RLS de las tablas, `disparar_captura` (apagada, sin Vault, encendida),
  checks de los topes, bucket.
- E2E (corren en la CI): con la función simulada por `page.route` (sin Apify), "Actualizar cifras" visible solo con
  `configurado: true`; Ajustes → Captura automática.
- **Retención** (job `captura-limpiar`, semanal, por la función: Supabase no deja borrar archivos de Storage con SQL,
  hay que usar su API): imágenes de historias de campañas terminadas hace más de `dias_imagen` (180), y su
  `historias_capturadas.imagen` queda en null; `capturas` de más de 400 días; `perfiles_metricas` se queda (es chica y
  es el historial de seguidores).

## 11. Runbook de activación (paso a paso)

**Cuándo:** cuando el usuario decida contratar Apify y encender la captura. El 2026-11-19 confirmó lo propuesto
(perfiles semanales, historias construidas y apagadas, topes US$20/6/2) y dejó **para más adelante** el plan de Apify y
el encendido (`docs/PRD-v5-trabajo-diario.md` §13). Hasta ese día la v5 está en producción con la captura **apagada**:
la base (S98), la función `captura` desplegada sin secretos (S99–S101) y Ajustes diciendo "No configurada" (S102).

**Quién:** un admin del Radar (con su código de verificación) junto al dev, que tiene la terminal con el repo, la CLI de
Supabase enlazada (`docs/salida-v5.md`, paso 0) y acceso al proyecto. **Tiempo:** ~40 min, más una revisión al día
siguiente y otra el lunes. **Nunca** se pega el token ni un secreto en un chat, un correo, un PR ni el repo.

| # | Paso | Quién | Si falla |
|---|---|---|---|
| 0 | Comprobar que la base, la función, las historias y Ajustes están y **apagados** | dev + admin | no sigas: falta algo de la v5 (`docs/salida-v5.md`) |
| 1–3 | Cuenta de Apify, plan, actores y precios | admin | un precio subió > 30 % o un actor cambió: PR antes de seguir |
| 4 | Límite mensual de la cuenta (segunda barrera) | admin | — |
| 5 | Token limitado | admin | — |
| 6–7 | Los tres secretos de la función y los dos de Vault | dev | `secrets list` o Vault no muestran los nombres: repetir |
| 8 | Desplegar `captura` (solo si no estaba) | dev | `estado` sigue en `configurado: false` al minuto: volver a desplegar |
| 9 | Probar conexión, topes y encender en Ajustes | admin | "Apify no respondió": paso 6 |
| 10 | Verificar ese día, al día siguiente y el lunes | admin + dev | ver cada punto; si no se arregla, paso 11 |
| 11 | Apagar (y volver atrás) | admin o dev | — |
| 12 | Cierre: anotar en el runbook y limpiar la terminal | dev | — |

**Paso 0. Comprobar que está todo y apagado.**

**0.1 · La base (S98, migración `captura_base`, `docs/salida-v5.md`).** En Supabase → SQL Editor (solo lectura):

```sql
select (select encendida from public.captura_config) encendida,                                  -- false
       (select count(*) from cron.job where jobname like 'captura-%') jobs,                       -- 6
       (select count(*) from pg_extension where extname = 'pg_net') pg_net,                        -- 1
       (select public from storage.buckets where id = 'historias') bucket_publico,                 -- false
       (select count(*) from vault.decrypted_secrets where name like 'captura_%') secretos;        -- 0 (se crean en el paso 7)
```

Si `jobs` no es 6 o falta pg_net, la migración no está aplicada: no sigas (runbook general §9). Mientras la captura esté
apagada, los jobs corren a su hora y no hacen nada (`private.disparar_captura` mira `captura_config` y Vault primero).

**0.2 · La función (S99, `docs/salida-v5.md`, "La función `captura`, apagada").** Comprobar que está desplegada y
responde "no configurado":

```bash
npx supabase functions list --project-ref <ref>        # captura en ACTIVE
npx supabase secrets list --project-ref <ref>          # todavía sin APIFY_TOKEN ni CAPTURA_*
```

En el Radar (B), en una campaña con publicaciones, no aparece **Actualizar cifras** (y en la pestaña Red del navegador,
`functions/v1/captura` responde `{"configurado":false}`). Si la función no está, despliégala (paso 8) antes de cargar
los secretos.

**0.3 · Las historias (S100, sin migración; `docs/salida-v5.md`, "Las historias de Instagram, apagadas").** Vienen en
la misma función: comprobar (solo lectura) que no hay nada guardado y que el Radar no muestra la sección:

```sql
select (select count(*) from public.historias_capturadas) historias,                       -- 0
       (select count(*) from storage.objects where bucket_id = 'historias') imagenes,       -- 0
       (select historias, actor_historias, guardar_imagen_historias, dias_imagen
          from public.captura_config) config;                                              -- (t,principal,t,180)
```

En una campaña activa (B) no aparece **Historias capturadas**.

**0.4 · Ajustes (S102, migración `tope_captura_campana`; `docs/salida-v5.md`, "Captura: Ajustes, topes y costo").**
Con la captura sin token, en el Radar (B, como admin): **Ajustes y fórmulas → Captura automática** dice **"No
configurada: falta el token de Apify"** y el enlace al manual, y nada más; en una campaña no aparece "Captura: … este
mes". En la base (solo lectura):

```sql
select (select count(*) from pg_trigger where tgname = 'campanas_tope_captura') trigger_tope,             -- 1
       (select count(*) from public.campanas where extra ? 'tope_captura_usd') con_tope_propio;          -- 0
```

1. **Crear la cuenta de Apify** en https://console.apify.com con el correo de la agencia (no uno personal), con 2FA.
   **Plan:** con el plan Free (US$5 al mes, corta solo al llegar) alcanzan las cifras de piezas y los perfiles de las
   campañas activas, **no las historias** (el actor principal pide acceso por correo en Free y el de respaldo lee un
   solo perfil). Para todo lo pedido: **Starter (US$19 al mes, incluye US$19 de uso)**: es lo propuesto y confirmado
   por el usuario el 2026-11-19 (`docs/PRD-v5-trabajo-diario.md` §13); el día de contratarlo, que lo vuelva a
   confirmar.
2. **Historias, si se van a usar:** en Free, escribirle al autor de `datavoyantlab/advanced-instagram-stories-scraper`
   para pedir acceso (lo dice su página); en Starter no hace falta. Abrir la página de cada actor (§2) y apretar
   "Try for free" una vez para aceptar sus términos.
3. **Revisar los precios** de los 6 actores (§2) en su pestaña Pricing. Si alguno subió más de un 30 %, avisar antes de
   seguir: cambia el presupuesto. Para los dos de posts (S99), revisar también en su pestaña **Input** que sigan
   aceptando lo que manda `supabase/functions/captura/actores.js` (`directUrls`, `resultsType`, `resultsLimit`,
   `addParentData`; `postURLs`, `scrapeRelatedVideos`, `shouldDownloadVideos`, `shouldDownloadCovers`) y, en
   **Output**, los campos de §2.1. Si cambió algo, se corrige `actores.js` y su fixture en un PR antes de encender.
   **Historias (S100):** en `datavoyantlab/advanced-instagram-stories-scraper`, que el **Input** siga aceptando
   `usernames` (una lista de usuarios, sin login) y que el **Output** traiga `pk`, `taken_at`, `expiring_at`,
   `media_type`, `image_versions2.candidates[].{width, url}`, `reel_mentions[].user.username`,
   `story_hashtags[].hashtag.name`, `story_link_stickers[].story_link.url`, `is_paid_partnership` y `user.username`;
   en `dami_studio/instagram-stories-scraper`, `profiles`, `mode: "storiesOnly"`, `includeHighlights`,
   `maxStoriesPerProfile` (y que **no** haga falta `sessionCookies`) y, en Output, `storyId`, `username`, `takenAt`,
   `expiresAt`, `mediaType`, `imageUrl`, `mentions`, `hashtags`, `linkUrls`, `isSponsored`. Un nombre distinto se
   corrige en `supabase/functions/captura/historias.js` y en `fixtures/historias-principal.json` /
   `historias-respaldo.json` (en un PR, con `npx vitest run supabase/functions/captura` en verde) antes de encender.
   **Perfiles (S101):** en **Input**, `usernames` (Instagram; sin `includeAboutSection`) y `profiles`,
   `resultsPerPage`, `profileScrapeSections`, `shouldDownloadVideos`, `shouldDownloadCovers`, `shouldDownloadAvatars`
   (TikTok); en **Output**, `username`, `followersCount`, `followsCount`, `postsCount`, `verified`, `private`
   (Instagram) y `authorMeta.{name, fans, following, video, verified, privateAccount}` (TikTok). En **Pricing** de
   `clockworks/tiktok-profile-scraper`, cuál de sus dos precios corre de verdad (el Radar presupuesta US$5 por 1.000;
   si es más, sube `precioPorMilUsd` de `perfiles_tiktok` en `actores.js`).
4. **Límite de la cuenta:** Apify → Settings → Limits (o Billing): "Monthly usage limit" = tope del mes del Radar +
   25 % (US$25 con el tope por defecto). Es la segunda barrera.
5. **El token:** Apify → Settings → API & Integrations → crear un token nombrado "Radar Von Raab", con **Limit token
   permissions**: permiso **Run** en los 6 actores y acceso al almacenamiento de las corridas que lanza. Copiarlo una
   sola vez; no pegarlo en el chat, en un correo ni en el repo.
6. **Los secretos de la función** (desde la carpeta del repo, con la CLI fijada en `package.json`, que es v2):

   ```bash
   S=$(openssl rand -hex 32)          # el secreto del cron: va aquí y en Vault (paso 7)
   npx supabase secrets set APIFY_TOKEN='<el token>' --project-ref <ref>
   npx supabase secrets set CAPTURA_CRON_SECRET="$S" --project-ref <ref>
   npx supabase secrets set CAPTURA_WEBHOOK_SECRET="$(openssl rand -hex 32)" --project-ref <ref>
   npx supabase secrets list --project-ref <ref>     # deben aparecer los tres (solo el nombre y un hash)
   ```

   Con la CLI v3 (desde 2026-11-04) cada comando que cambia el proyecto pide confirmación (o `--yes`).
7. **Vault** (Supabase → SQL Editor, como `postgres`; pega el valor de `$S` con `echo "$S"` y después `unset S`):

   ```sql
   select vault.create_secret('https://<ref>.supabase.co/functions/v1/captura', 'captura_url');
   select vault.create_secret('<el mismo CAPTURA_CRON_SECRET>', 'captura_cron_secret');
   select name from vault.decrypted_secrets where name like 'captura_%';   -- deben salir los dos nombres
   ```

   Los nombres son exactos (`captura_url`, `captura_cron_secret`): `private.disparar_captura` busca esos dos. Si falta
   alguno, con la captura encendida los jobs no llaman a nada y dejan `captura_config.ultimo_aviso = 'falta_vault'`
   (se borra solo en la primera llamada que sale bien). Para revisarlo: `select ultimo_aviso from public.captura_config;`.

8. **Desplegar** (si no se hizo con el resto): `npx supabase functions deploy captura --project-ref <ref>`. Los
   secretos nuevos se leen al arrancar la función: si se cargaron con la función ya desplegada, no hace falta volver a
   desplegar (Supabase la reinicia), pero si `estado` sigue diciendo `configurado: false` después de 1 minuto, vuelve a
   desplegarla.
9. **Encender en el Radar** (S102; un admin que entró con su código: sin él, la sección se ve en solo lectura):
   **Ajustes y fórmulas → Captura automática**. Con el token cargado, el estado pasa a **Apagada** y aparece todo lo
   demás (si sigue en "No configurada", vuelve al paso 8).
   1. **Probar conexión** → "Conectado · plan Starter" (o el plan que contrataste). Si dice "Apify no respondió: revisa
      el token…", revisa el paso 6; al lado del gasto aparece "Apify dice: US$… de US$25 este mes" si el token deja
      leer los límites (con un token limitado puede no salir: no es un error).
   2. **Topes y días:** **Tope del mes** (US$20), **Tope por campaña** (US$6 al mes), **Tope por corrida** (US$2),
      **Lectura de cierre** (2 días después del fin) e **Imágenes de historias** (180 días que se guardan). Cambia lo que
      la agencia decidió y aprieta **Guardar topes** (fuera de rango, el campo lo dice y no se guarda).
   3. Mira el costo **aprox.** de cada tipo (con lo que hay hoy en el Radar) y decide cuáles encender. Por defecto
      vienen encendidos **Historias de Instagram**, **Posts y videos** y **Perfiles de campañas activas**, y apagado
      **Toda la base** (enciéndelo recién después de un lunes con los perfiles bien, paso 10).
   4. Enciende **Captura automática** (el aviso dice "Captura automática: encendida", con **Deshacer**). El estado dice
      **Encendida**.
   5. Si una campaña necesita otro tope: en su vista, **Tope propio para esta campaña** → el monto → **Guardar** (la
      línea dice "Captura: US$0 de US$3 este mes (tope propio)"; vacío vuelve al general).
   **Historias (S100):** dejar el actor en **principal** (el respaldo solo si el principal falla varios días seguidos:
   en Free lee un solo perfil) y **Guardar imagen** encendido (sin imagen, la sección muestra solo la fecha). Para
   probar el actor sin esperar a las 20:00, desde la terminal se puede disparar la corrida del día una vez (con el
   `$S` del paso 6: hazlo antes del `unset S` del paso 7, o vuelve a copiarlo de Vault con
   `select decrypted_secret from vault.decrypted_secrets where name = 'captura_cron_secret';`):
   `curl -s -X POST https://<ref>.supabase.co/functions/v1/captura -H 'Content-Type: application/json' -H "x-radar-cron: $S" -d '{"accion":"programada","tipo":"historias"}'`
   → `{"ok":true,"capturas":[…],"usuarios":N}` (con `N` = los creadores en Aceptó o Publicó con Instagram). Cuesta lo
   mismo que la del día (≈ US$0,10 + US$0,003 por usuario).
10. **Verificar:**
    - En una campaña activa con piezas con link de Instagram o TikTok, **Actualizar cifras** (S99): dice "Pidiendo
      cifras… (tarda unos minutos)" y, en unos minutos, "Cifras actualizadas · US$0,04" (el costo de esa vez); las
      cifras cambian y la pieza dice "Apify, hoy". Apretarlo de nuevo dice "Ya se pidieron hace menos de 6 h; vuelve a
      las …". En la base: `select estado, items_pedidos, items_recibidos, filas_escritas, costo_usd, costo_final from
      public.capturas order by id desc limit 3;` → `terminada`, con su costo (`costo_final` en false hasta el
      `captura-reconciliar` del día siguiente).
    - Si la corrida queda en `corriendo` más de 10 minutos: Apify → Runs (¿terminó?) y Supabase → Edge Functions →
      `captura` → Logs (un `webhook → 401` es que `CAPTURA_WEBHOOK_SECRET` cambió después de lanzarla; la recoge
      `captura-reconciliar` a las 2 h).
    - Ajustes → Captura automática → **Últimas corridas** (botón **Actualizar**): la manual, con ítems y costo
      ("· preliminar" hasta el `captura-reconciliar` del día siguiente), y el **Gasto del mes** sube. En la campaña, la
      línea "Captura: US$… de US$6 este mes" suma lo de esa corrida. Una fila **Sin presupuesto** (ámbar) es que el
      tope no alcanzaba: revisa **Topes y días**.
    - Al día siguiente (después de las 20:00 de Chile): una corrida de historias (puede no traer ninguna si nadie
      subió una de la campaña) y, el lunes, las semanales de posts y perfiles.
    - **Historias (S100):** `select estado, items_pedidos, items_recibidos, filas_escritas, costo_usd, detalle - 'cuentas'
      from public.capturas where tipo = 'historias' order by id desc limit 3;` → `terminada`, con `detalle` en
      `{coinciden, no_coinciden, ya, sin_cuenta, sin_imagen}`. Muchas en `sin_cuenta` = el actor cambió el nombre del
      usuario (paso 3); muchas en `sin_imagen` = las URLs de Instagram no se pudieron bajar en los 100 s. En una campaña
      con alguna que coincidió aparece **Historias capturadas**, y la Story comprometida de ese creador dice
      "Publicada · capturada automáticamente". Si una corrida termina `fallida` varios días seguidos, cambiar a
      **respaldo** en Ajustes.
    - **Perfiles (S101), el lunes después de las 9:00 de Chile:** `select actor, motivo, estado, items_pedidos,
      items_recibidos, filas_escritas, detalle->'sin_datos' sin_datos, detalle->'seg_actualizados' seg, costo_usd from
      public.capturas where tipo = 'perfiles' order by id desc limit 4;` → una o dos `semanal` (Instagram y TikTok)
      `terminada`. Después `select count(*), max(fecha) from public.perfiles_metricas;` (las cuentas leídas, con la fecha
      de hoy) y `select count(*) from public.cuentas where extra->>'seg_fuente' = 'apify';`. En el Radar (B), la ficha de
      un creador de una campaña activa dice "… seguidores · hoy (Apify)" (o "al <día>"). Para probar sin esperar al
      lunes, en el SQL Editor: `select private.disparar_captura('perfiles');` (con la captura y **Perfiles de campañas
      activas** encendidos). Si todo `sin_datos`: el actor cambió sus campos (paso 3).
    - **Rotación de la base (S101), opcional:** encenderla (`perfiles_base`) recién después de un lunes con los perfiles
      de las activas bien. Agrega una corrida `base` por red cada lunes (con los ~6.500 de hoy, unas 343 + 162 cuentas,
      ≈ US$1,70 a la semana) que corre solo si queda más del 20 % del tope del mes.
    - **Limpieza de imágenes:** el domingo, `captura-limpiar` responde `{ok, borradas, imagenes}` (en Edge Functions →
      `captura` → Logs; las imágenes de campañas terminadas hace más de `dias_imagen`).
    - En la base: `select jobname, schedule, active from cron.job where jobname like 'captura-%';` (6 jobs) y
      `select status, return_message from cron.job_run_details where command like '%captura%' order by start_time desc limit 5;`.
    - Que el llamado de pg_cron llegó a la función: `select status_code, error_msg from net._http_response order by
      created desc limit 5;` (200 o 202; un 401 es que `captura_cron_secret` de Vault no es igual a `CAPTURA_CRON_SECRET`).
11. **Apagar** (si algo se ve mal): Ajustes → Captura automática → el interruptor **Captura automática** (el estado
    dice **Apagada**). Para cortar en seco:
    `npx supabase secrets unset APIFY_TOKEN --project-ref <ref>` (todo vuelve a "no configurado") y, si hace falta,
    revocar el token en Apify. Los jobs pueden quedar programados: apagada, `disparar_captura` no llama a nada (solo
    `captura-limpiar`, que borra lo vencido). Si igual se quieren detener todos, en el SQL Editor:
    `select cron.alter_job(jobid, active := false) from cron.job where jobname like 'captura-%';` (con `true`
    para volver).

    **Volver atrás del todo** (dejarla como el día del despliegue de la v5): apagar en Ajustes, `npx supabase secrets
    unset APIFY_TOKEN CAPTURA_CRON_SECRET CAPTURA_WEBHOOK_SECRET --project-ref <ref>`, borrar los dos secretos de Vault
    (`delete from vault.secrets where name in ('captura_url', 'captura_cron_secret');`) y revocar el token en Apify. Lo
    ya capturado (cifras de piezas, historias, perfiles y corridas) queda; las imágenes de historias las borra
    `captura-limpiar` al vencer. Después, el paso 0 vuelve a dar todo apagado (salvo los conteos de lo capturado).
12. **Cierre:** en la terminal, `unset S` (si quedó) y cierra la sesión de la CLI si el computador no es tuyo
    (`npx supabase logout`). Anota en `docs/runbook.md` (anexo C) la fecha de activación, el plan contratado y los topes
    con que quedó, y avísale al equipo con el capítulo del manual de la captura. El primer mes, mira **Gasto del mes** en
    Ajustes cada lunes.

**Rotar el token o los secretos:** repetir los pasos 5–7 con valores nuevos (`vault.update_secret` para el de cron) y
revocar el viejo en Apify. Al terminar, **Probar conexión** en Ajustes tiene que decir el plan. Va al anexo "Qué rotar cuando alguien se va" del runbook general.

## 12. Otras opciones (descartadas por ahora)

- **API de Instagram (Graph):** cifras completas (alcance e impresiones reales, historias con sus métricas) pero exige
  que **cada creador** autorice la app (cuenta profesional + inicio de sesión con Facebook), guardar sus tokens (que
  vencen) y una app revisada por Meta. El token de la app iría como secreto de Supabase. Es el camino "oficial" si un
  día las historias pasan a ser contractuales.
- **API de TikTok (Display / Research):** requiere aprobación de la app y autorización del creador; la de
  investigación no es para uso comercial.
- **Otros proveedores pagados** (Phyllo, Modash, HypeAuditor, la API de Lefty si se contrata): misma forma, una
  entrada en `actores.js` con su clave como secreto de Supabase.

## Fuentes (consultadas el 2026-11-17)

- Actores: https://apify.com/apify/instagram-scraper, https://apify.com/apify/instagram-post-scraper,
  https://apify.com/apify/instagram-profile-scraper, https://apify.com/clockworks/tiktok-video-scraper,
  https://apify.com/clockworks/tiktok-scraper, https://apify.com/clockworks/tiktok-profile-scraper,
  https://apify.com/datavoyantlab/advanced-instagram-stories-scraper, https://apify.com/dami_studio/instagram-stories-scraper,
  https://apify.com/louisdeconinck/instagram-stories-scraper, https://apify.com/parsebird/instagram-story-scraper.
- Planes: https://apify.com/pricing.md (Free US$0 con US$5 de uso y corte al llegar; Starter US$19 con US$19 de uso).
- API: https://docs.apify.com/api/v2/act-run-sync-get-dataset-items-post (300 s, 408, `maxTotalChargeUsd`),
  https://docs.apify.com/api/v2/act-runs-post, https://docs.apify.com/api/v2/actor-run-get (`usageTotalUsd`,
  costo preliminar), https://docs.apify.com/api/v2/users-me-limits-get,
  https://docs.apify.com/platform/integrations/webhooks/ad-hoc-webhooks y
  https://docs.apify.com/platform/integrations/webhooks/actions (`headersTemplate`, reintentos, 2 min),
  https://docs.apify.com/platform/integrations/api (tokens con permisos limitados).
- Supabase: https://supabase.com/docs/guides/functions/schedule-functions (pg_cron + pg_net + Vault; advertencia de
  `net.http_request_queue`), https://supabase.com/docs/guides/database/extensions/pg_net (timeout 2 s por defecto),
  https://supabase.com/docs/guides/database/vault, https://supabase.com/docs/guides/functions/limits (150 s de reloj en
  Free, 400 s en pago, 2 s de CPU), https://supabase.com/docs/guides/platform/billing-on-supabase (Free: 500.000
  invocaciones, 1 GB de Storage), https://supabase.com/changelog/supabase-cli-v3 (confirmación en cambios al proyecto).
- Términos: https://help.instagram.com/740480200552298 (recolección automatizada).
