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
(Las escribe quien ejecuta el slice.)
