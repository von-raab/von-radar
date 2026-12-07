# S100 — Captura: historias de Instagram

**Rama:** `s100-captura-historias` · **Base:** `v5` · **Requiere:** S99 y S87 · **Tamaño:** M · **Toca la base:** sí
(chico)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S100`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/captura-automatica.md` (§1, §2, §3 **riesgos**, §5.4, §8, §10) y este archivo, y ejecuta el
> slice S100. Si el usuario respondió la pregunta 2 del PRD pidiendo **solo la alternativa oficial**, detente y
> reporta: este slice cambia.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design:ux-copy`.

## Por qué
Decisión U12: las historias de los creadores en campañas activas se borran a las 24 h; se capturan **todos los días**
como **prueba de apoyo**, sin datos personales innecesarios y **nunca con cookies**.

## Qué hacer

### 1. Antes de escribir código
Revisar las páginas de `datavoyantlab/advanced-instagram-stories-scraper` y `dami_studio/instagram-stories-scraper`
(input, campos, precio, restricciones del plan Free) y actualizar `docs/captura-automatica.md` §2 si cambió algo.

### 2. Tests primero
- Fixtures `historias-principal.json` y `historias-respaldo.json` (§10: menciona la marca, hashtag de la campaña,
  enlace al dominio de la marca, colaboración pagada, una que no coincide, una de video, una sin `taken_at`).
- `mapeo.test.js`: los dos actores dan la misma forma interna; `coincideCampana(historia, campana)` (cuentas de la
  marca de S94 si ya está —`extra.cuentas_marca`—, `keywords` como hashtags, dominio de los enlaces); **no** se guarda
  ninguna otra cuenta mencionada ni texto; se elige la imagen más chica de al menos 480 px.
- `manejador.test.js`: `programada: historias` arma la lista (creadores en Aceptó o Publicó de campañas activas, con
  Instagram, sin repetir si están en dos campañas), respeta topes y prioridad 1, reparte el costo por campaña en
  `capturas_reparto`; el webhook guarda solo las que coinciden, sube la imagen (cliente de Storage de mentira) y crea su
  `piezas` tipo `story` (que el trigger de S87 vincula); una historia ya guardada (`cuenta_id`, `story_id`) no se
  duplica; `limpiar` borra imágenes viejas **por la API de Storage** (Supabase no deja borrarlas con SQL) y pone
  `imagen = null`.

### 3. La función
- `actores.js`: `historias` (principal) e `historias_respaldo`, elegidos por `captura_config.actor_historias`.
- Sin cookies en ningún input (el test de S99 cubre los dos actores nuevos).
- Imágenes: se bajan en la misma corrida del webhook (las URLs de Instagram vencen en horas), de a 5 en paralelo, con
  un presupuesto de 100 s; las que no alcanzan quedan con `detalle.sin_imagen` y la historia se guarda igual.

### 4. La base (si hace falta)
Si la vinculación de una historia con su pieza comprometida `story` necesita algo más que el trigger de S87 (por
ejemplo, `formato_de('story')`), una migración chica `captura_historias` con su pgTAP.

### 5. El Radar (solo B)
- Vista de campaña, **"Historias capturadas"** (solo si la captura está configurada y hay alguna): miniaturas (URL
  firmada de Storage, 1 h) con creador, fecha y hora, y qué coincidió ("Menciona @marca", "#hashtag", "Enlace",
  "Colaboración pagada"); arriba, "Capturadas automáticamente: pueden faltar historias (cuentas privadas, días en que
  el servicio falló)". Sin imagen: el recuadro con la fecha.
- Las piezas comprometidas `story` que se publicaron así dicen "Publicada · capturada automáticamente".
- Manual cap. 8 (lo que es y lo que no es).

## Criterios de aceptación
- [ ] Vitest en verde con los dos fixtures; ninguna fila ni archivo de una historia que no coincide.
- [ ] Sin token o apagada, la sección no existe.
- [ ] La evidencia de HECHO es `supabase/functions/captura/fixtures/historias-*.json` en `origin/v5`.

## Notas de ejecución

**2026-11-19 · ejecutado sobre `v5` (sin PR: CI en pausa; empujado directo).**

- **Paso 1 (las páginas de los actores): no se miraron.** La regla de esta ola es no salir a la red mientras se
  construye (ni Apify ni sus páginas). Los dos actores quedaron con el input y los campos de `docs/captura-automatica.md`
  §2 y §2.1; el paso 3 del runbook de activación (§11) dice exactamente qué revisar en Input y Output de cada uno y qué
  archivos cambiar si algo no calza.
- **Archivos propios, para no chocar con S101** (que trabaja en paralelo sobre la misma función): lo puro va en
  `historias.js` (con `coincideCampana`, que el slice ubicaba en `mapeo.js`, y su test en `historias.test.js`), la corrida
  en `historias-corrida.js` (que `manejador.js` usa en tres líneas), la base en `repo-historias.js` (`index.ts` lo junta
  con `repo.js`) y los tests de la corrida en `historias-corrida.test.js`, con su propio repositorio en memoria.
- **Forma interna común:** `{storyId, usuario, publicadaEn, venceEn, tipo, imagenUrl, menciones, hashtags, dominios,
  pagada}`; un test compara los dos fixtures historia por historia. Menciones, hashtags y dominios viven solo en memoria.
- **Coincidencia (decisiones):** sin S94 (`extra.cuentas_marca`), la marca sale del nombre del cliente sin espacios
  (sirve para menciones y dominios). El "dominio de la marca" no existía en ningún lado: se usa `extra.dominios` si un
  día existe y, si no, un dominio que tenga una parte igual al nombre de la marca (4 letras o más, para no calzar con
  cualquier cosa). "Colaboración pagada" sola coincide con cualquier campaña del creador: se queda con **una** (la de más
  señales; empate, la más reciente), porque `historias_capturadas` es única por cuenta e historia.
- **Imágenes:** de un video se guarda la portada (el video no se baja). Solo https, jpeg/webp/png, ≤ 2 MB (el tope del
  bucket), sin cookies ni credenciales, 15 s por imagen, de a 5 y con 100 s en total; lo que termina de bajar después
  del plazo no se sube (no quedan archivos sin fila). La historia se guarda igual y se cuenta en `sin_imagen`.
- **El prevuelo cambió el código:** en producción **todos** los ids de personas llevan `:` (y 806 también `.`); con la
  primera regla de la ruta (`[A-Za-z0-9_-]`) ninguna imagen se habría guardado. Ahora los segmentos aceptan
  `[A-Za-z0-9_.:-]` sin `..` ni punto inicial (Storage los acepta; el pgTAP usa ids con `:`).
- **Sin migración:** el pgTAP `33_captura_historias` muestra que la pieza `story` que crea `service_role` cumple la Story
  comprometida con el trigger de S87 (y no un Reel), que la historia no se duplica ni se pisa y quién la ve.
  `33_` porque `31_` ya era de S92.
- **La fecha de la pieza** es el día en Chile en que se publicó; sin `taken_at`, el de la captura (la historia tiene
  menos de 24 h).
- **En B:** la sección va después de Publicaciones, `hidden` mientras no haya nada; no lee la base ni Storage si la
  captura no está configurada y encendida (una campaña la vuelve a preguntar al abrirse de nuevo). "Menciona @marca" y
  "#hashtag" nombran la cuenta o la keyword solo si la campaña tiene una; si no, "Menciona a la marca" / "Hashtag de la
  campaña" (la base guarda solo si coincidió). No tiene acciones que cambien datos (no hay Deshacer que sumar).
- **Revisado en local** con el build de test, `vite preview` y una base de mentira (`page.route`): 1280 y 390 px, claro y
  oscuro, y sin token (sin sección). A 390 px la sección va en 3 columnas y "Publicada · capturada automáticamente" baja
  de línea en el plan.
- **Docs:** `docs/captura-automatica.md` (§2, §5.1 "Cómo quedó (S100)", §5.2 y §11: lo que deja S100, el paso 3 con
  los campos de cada actor, el 9 con el disparo de prueba y el 10 con la verificación), `docs/salida-v5.md` ("Las
  historias de Instagram, apagadas", sin migración: siguen 13), `docs/arquitectura/captura-apify.md`, `docs/runbook.md`
  (restaurar en otro proyecto) y el manual (cap. 8).
- **No verificado aquí:** los E2E (`pruebas/s100-captura-historias.spec.mjs`, para la CI), el pgTAP contra el Supabase de
  verdad (solo con la imitación local), Storage real (subir, URLs firmadas, borrar) y los actores reales.
