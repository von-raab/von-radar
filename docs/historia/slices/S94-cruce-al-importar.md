# S94 — Cruce con el export al importar

**Rama:** `s94-cruce-importar` · **Base:** `v5` · **Requiere:** S91 (fin de "primero"; usa S87) · **Tamaño:** M ·
**Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S94`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (Importador S17, S61, S56 publicaciones), `docs/PRD-v5-trabajo-diario.md` (§4.9),
> `docs/historia/slices/S87-piezas-comprometidas.md` y este archivo, y ejecuta el slice S94. Todo lo visible va solo en B.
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

**2026-11-19 · empujado directo a `v5` (la CI sigue en pausa).** Migración
`20261119125815_cruzar_publicaciones.sql`, pgTAP `32_cruzar_publicaciones.test.sql` (36 aserciones: asigna con hashtag
y con mención dentro de la gracia, no asigna sin texto, fuera de período ni a un Invitado, dudosa con dos campañas,
RLS de un `equipo`, idempotente, una sola campaña, Ajustes y 42501 a un no miembro). E2E
`pruebas/s94-cruce-al-importar.spec.mjs` (escrito para la CI, no corrió aquí) y `node importador/prueba-ci.mjs cruce`
en la fase B de `supabase.yml` (el criterio "con el fixture sintético": publicada por su hashtag, vencida sin post, Sin
#ad e importar otra vez no cambia nada).

Decisiones:

- **El caption sigue en `piezas.extra`** como hasta hoy (lo muestra la ficha, y las 28 publicaciones de producción lo
  tienen): "el caption no se guarda" se leyó como que `extra.texto` no lo copia. Quitarlo de verdad es una línea en
  `mapeo.js` (sacarlo de `resto`) más una llave en `mezclarExtra` para borrarlo de lo que ya está.
- **`texto.divulga` solo dice si el caption trae "publicidad", "colaboración pagada", "paid partnership" o
  "patrocinado"** (null sin caption). Los hashtags de divulgación se comparan al cruzar, con las palabras de Ajustes de
  ese momento: cambiar la lista en Ajustes corre en la próxima carga o con "Revisar publicaciones", sin reimportar.
- Hashtags y keywords se comparan sin #, tildes, mayúsculas ni espacios (`private.etiqueta` = `etiquetas` de
  `calculo/cruce.js`): la keyword "skin care" calza con #skincare. Las menciones, con `normU0`.
- Un creador "Aceptó o Publicó": `extra.estado` válido, o sin estado y `activado` (la regla de `estadoDe`).
- La familia de la persona se busca con `private.familia` (el pulido v5), no con `misma_persona` por fila.
- `chequeo.revisado` es el día en que la revisión **cambió**: la base solo escribe si cambió (por eso una segunda corrida
  no toca nada y el importador sigue con "0 cambios"). Una pieza sin texto no lleva chequeo.
- Un `equipo` solo ve sus campañas: una publicación que calza con una suya y con otra que no ve se le asigna a la suya
  (el importador, `service_role`, ve todas). Queda dicho en la migración.
- **El resumen de la campaña se arma en memoria** (`resumenCruce`): "marcó N como publicadas" = piezas comprometidas
  publicadas con una publicación que no se registró a mano (`extra.origen !== 'radar'`). Así lo ve todo el que ve la
  campaña, sin abrir `importaciones` (solo admin, S33). En `importaciones.detalle.cruce` quedan los totales y
  `por_campana` (sin ids) para Eficiencia.
- **Los chips salen del texto con el brief y los Ajustes de ahora** (`revisionDe`); sin texto, de `extra.chequeo`. Si
  alguien agrega una keyword, el chip cambia al tiro; la base lo alcanza en la próxima corrida.
- **La fecha del export** es la carga más nueva de las campañas que no se crearon en el Radar (`fechaExport`): `M.generado`
  incluye la carga de las campañas del Radar (el día en que se crearon). Las campañas del Radar dicen "del export"
  solo si tienen publicaciones del export; "a mano" es la fecha de la última registrada en el Radar (`filaNueva` pone
  la de ese día) y "Apify" la de `extra.captura.fecha` (S99, todavía sin datos).
- **Mi día:** los ítems `revisar` ("Pieza sin #ad de @…", "Sin mención de la marca: @…") van en **Hoy**, para el
  responsable del creador o, sin responsable, de la campaña. Cuentan en "N para hoy" del Home.
- **Deshacer de "Revisar publicaciones"** (`revisar-publicaciones`, una entrada) vuelve a dejar sin campaña lo que asignó
  (`soltarAsignadas`, solo las que siguen en esa campaña); la pieza comprometida vuelve sola a pendiente. La próxima
  carga la volvería a asignar si sigue calzando: para que no, hay que cambiar el brief.
- "Revisar publicaciones" está para todos los que ven la campaña (también las importadas); "Cuentas de la marca" se
  escribe en el brief, así que solo en las campañas del Radar.

Revisado en local con el build de test, `vite preview` y una base de mentira (page.route) a 1280 y 390 px, claro y
oscuro: la línea de la fecha, el resumen con sus enlaces, los chips, "Revisar publicaciones" con su aviso y Deshacer,
la ficha (también con datos de más de 30 días, en ámbar), Ajustes y Mi día.

- **Auditoría de la v5 (2026-11-19):** `frescuraDatos` se borró: ninguna vista la usaba (la línea de las cifras es
  `lineaCifras` y la ficha usa `frescuraPerfil`). `diaDe` acepta solo strings.
