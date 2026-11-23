# PRD — Radar v5 "Trabajo diario": menos clics, nada se pierde, cifras solas

**Fecha:** 2026-11-17 · **Estado:** plan aprobado en sus decisiones por el usuario (2026-11-17); se implementa en
la rama `v5`, que sale de `mejoras` (§8, ajuste del 2026-11-18) · **Slices:** S83–S102 · **Base:** la v4 (S60–S82,
"No aceptó", "Quitar" y "Deshacer siempre a la vista") más los paquetes de `mejoras` (`docs/salida-mejoras.md`) · **Diseño de Apify:**
`docs/captura-automatica.md`.

> **Prompt para Conductor (en cada slice):** el paso 0 es `bash scripts/prerrequisitos.sh SXX`. Si no dice
> `LISTO`, detente y reporta el mensaje. La v5 se evalúa contra `origin/v5`, no contra `origin/main`.

## 1. Intención y por qué

La v4 dejó el Radar correcto y seguro para entregarlo. La v5 es para **el día a día del equipo**: hoy cada persona
tiene que recorrer campaña por campaña para saber qué le toca, repetir la misma acción creador por creador, recordar
de memoria a quién seguir, y copiar a mano las cifras de cada publicación. La v5 ataca eso en el orden que eligió el
usuario y deja la captura automática con Apify **construida y apagada**.

**La evidencia** (investigación del 2026-11-17, dos frentes: plataformas tipo Lefty con reseñas de G2 y Capterra, y
herramientas de trabajo diario como Linear, Notion, HubSpot, Asana, Superhuman, Slack y Figma, más NN/g):

| Lo que más ahorra tiempo | Quién lo hace así | Slice |
|---|---|---|
| Selección múltiple con barra contextual, "elegir todo lo filtrado" y Deshacer | Linear (X, Shift, ⌘A), NN/g Bulk Actions 2025, Modash ("ocultar los ya guardados"), Lefty (etiquetas en lote) | S83, S84 |
| Una línea de tiempo por registro, con notas, cambios agrupados y los del sistema ocultos | HubSpot, Airtable, monday | S85, S86 |
| "Mi trabajo": vencido / hoy / próximo / recordatorios | Asana My Tasks, ClickUp My Work, Aspire "Asignados a mí", Pipedrive (rojo, verde, amarillo) | S88 |
| Recordatorios sobre un registro, a la vista y sin esconder lo pospuesto | Linear (H, "remind"), Notion (@remind) | S89 |
| Atajos visibles en tooltips y en ⌘K, `?` con la hoja | Grossman et al., CHI 2007 (mostrar el atajo duplica con creces su uso); NN/g Accelerators | S90 |
| Favoritos y recientes primero | Linear | S91 |
| Bandeja mínima, sin correo, solo lo que te toca y nunca por lo tuyo | Slack, Linear, Asana; costo de interrumpir: Mark et al. CHI 2008, Iqbal y Horvitz CSCW 2010 | S92 |
| Tablero por campaña con mover en lote | Heepsy | S93 |
| Cruce al importar: publicada sola, vencida sin post, sin #ad, fecha de los datos | Modash (alertas) | S94 |
| Formulario: "no publico sin aprobación", talla, dirección validada | Quejas de Aspire; HypeAuditor (la respuesta cambia el estado sola) | S95 |
| Aprobación por pieza con enlace para el cliente sin cuenta y comentarios internos aparte | Later, Aspire | S96, S97 |

**Las quejas que no hay que copiar** (G2 y Capterra): lentitud (GRIN, Traackr, Aspire), interfaz sobrecargada y
demasiados clics (CreatorIQ, Upfluence, HypeAuditor), **datos viejos sin explicación** (Traackr, Klear, Influencity),
correo o CRM a medias que obliga a volver a Gmail (Upfluence, Modash) y reportes rígidos. Por eso: nada de bandeja de
correo, cada cifra dice de qué fecha es, y las vistas nuevas cargan con lo que ya está en memoria.

**Confirmar o deshacer** (NN/g 2018): confirmación solo para lo grave o lo que sale de la app (mandar al cliente,
quitar con publicaciones); todo lo demás con **Deshacer** (el historial de la sesión de "Deshacer siempre a la vista"
de la v4). Los botones nombran el resultado ("Agregar 12 a la propuesta", no "Aceptar").

## 2. Objetivos y lo que no se hace

### Objetivos (medibles con `actividad`, la tabla de Auditoría/Eficiencia)

1. **Una acción sobre N creadores es una acción:** agregar, etiquetar, cambiar estado o asignar a 20 creadores toma
   menos de 15 s y 4 clics (hoy, 20 veces la misma). Medida: eventos `lote_*` con su cantidad.
2. **Cada persona sabe qué le toca sin recorrer campañas:** el 80 % del equipo abre "Mi día" al menos 4 días de cada
   5 hábiles a las 4 semanas. Los pasos vencidos de más de 3 días bajan a la mitad en 6 semanas.
3. **Nada queda en la memoria de alguien:** cada ficha cuenta su historia (quién cambió qué y cuándo, y las notas del
   equipo) y lo pospuesto se ve. Medida: notas y recordatorios creados; recordatorios pospuestos 3 o más veces.
4. **Cifras sin copiar a mano y con su fecha:** al encender Apify, el 90 % de las piezas con link de una campaña activa
   tiene cifras de menos de 8 días, sin pasar del tope de gasto del mes.
5. **Rápido como hoy:** abrir el Radar, Creadores y una campaña no empeora (la carga de S45/S46 sigue igual: las
   tablas nuevas grandes se leen por ficha, no al entrar).

### Lo que NO se hace (y por qué)

- **Bandeja de correo dentro del Radar:** es lo que peor sale en las reseñas (Upfluence, Modash) y duplica Gmail. Los
  avisos de S92 son internos y mínimos.
- **Creadores similares (lookalikes):** requieren datos pagados de audiencia que el Radar no tiene.
- **Pagos a creadores:** fuera del negocio del Radar (contabilidad y facturación van por otro lado).
- **Botón "Negociar":** el usuario lo descartó; en su lugar, las notas internas del Historial (S85–S86).
- **Correo o push de los avisos, aprobación automática a los N días, columnas editables del tablero, historias de
  TikTok, API oficial de Instagram/TikTok:** quedan para después (§11).

## 3. Decisiones del usuario (2026-11-17) que este PRD asume

| # | Decisión | Dónde cae |
|---|---|---|
| U1 | Orden: **primero** lote, Historial, Mi día, recordatorios, atajos y favoritos; **después** avisos, tablero y cruce al importar; **al final** formulario más completo y aprobación de contenido | §6 |
| U2 | Selección múltiple en Creadores/Scouting y en la campaña: sumar a propuesta o campaña, etiquetar, cambiar estado y asignar responsable, con Deshacer y "ocultar los que ya están en esta propuesta/campaña" | S83, S84 |
| U3 | Historial por ficha (creador, campaña, propuesta): quién cambió qué y cuándo. **El Historial es también el lugar de las notas internas**: una sola línea de tiempo con las notas del equipo (autor y fecha) y los cambios automáticos (agrupados; los del sistema ocultos por defecto) | S85, S86 |
| U4 | "Mi día" por persona, con Responsabilidades (S81): pasos vencidos, piezas cuya fecha pasó sin publicar, propuestas enviadas sin respuesta del cliente, despachos entregados sin publicación y recordatorios | S87, S88 |
| U5 | Recordatorios sobre un creador, una campaña o una propuesta; en "Mi día" y en la ficha; se ve cuántos hay pospuestos | S89 |
| U6 | Atajos visibles (tooltips, ⌘K y `?`) y favoritos/recientes | S90, S91 |
| U7 | Avisos dentro del Radar, sin correo: el cliente responde o confirma una lista, el creador acepta o rechaza en el formulario, te asignan algo, te @mencionan en una nota. **Nunca por tus propias acciones** | S92 |
| U8 | Tablero por campaña: Invitado / Aceptó / Publicó / No aceptó (`rechazo`); arrastrar y mover en lote; la tarjeta con tarifa, fecha y responsable | S93 |
| U9 | Cruce al importar el export: publicada cuando aparece su post, aviso si una pieza venció sin post, captions sin #ad, sin hashtag o sin mención, y de qué fecha son los datos | S94 |
| U10 | Formulario del creador: aceptar "no publico sin aprobación", talla o variante, dirección validada. **Sin botón "Negociar"** | S95 |
| U11 | Aprobación por pieza: Pendiente → Por revisar → Cambios pedidos (comentario obligatorio) → Aprobado → Publicado; enlace para el cliente sin cuenta; comentarios internos aparte | S96, S97 |
| U12 | **Apify: todo construido y apagado** (métricas de posts, reels y videos de TikTok; historias de campañas activas; perfil y seguidores) + botón "Actualizar cifras". Historias **todos los días**; posts **una vez a la semana y al cierre**; perfiles: **cadencia y tope propuestos acá, a confirmar** | S98–S102 |

## 4. Decisiones de diseño tomadas en este plan (supuestos)

Las que cambian lo que se construye están además en "Preguntas para el usuario" (§13).

1. **Piezas comprometidas con fecha (S87) es un slice habilitante.** "Piezas cuya fecha pasó sin publicar" (U4), la
   fecha de la tarjeta (U8), "publicada cuando aparece su post" (U9) y la aprobación por pieza (U11) necesitan que una
   pieza exista **antes** de publicarse, con fecha. Hoy solo existen las publicadas (`piezas`, con link) y un conteo
   por creador (`campana_creadores.extra.piezas_por_formato`). S87 agrega `piezas_plan` (una fila por pieza
   comprometida, generada desde lo que ya se pide al invitar) y la vincula sola con su publicación.
2. **"Asignar responsable" en lote = el responsable de cada creador dentro de una campaña** (columna
   `campana_creadores.responsable`), además de los responsables de la campaña de S81. Es lo que muestran la tarjeta del
   tablero y "Mi día". En Creadores y Scouting el lote es sumar a propuesta o campaña y etiquetar (§13, pregunta 3).
3. **"Despacho entregado"** no existe hoy en los datos (Despacho son las planillas del courier, sin estado ni fecha de
   entrega). "Mi día" lo estima: un despacho de un creador de la campaña, fechado entre 15 días antes del inicio y el
   fin, se da por **entregado a los 5 días** (Ajustes) y aparece si a los **7 días** de entregado no hay pieza
   publicada (§13, pregunta 4).
4. **Las notas de un creador las ve todo el equipo** (como hoy la "Nota del equipo"); las de una campaña o propuesta,
   solo quien ve esa campaña o propuesta (modelo de S81). La @mención solo ofrece a quien puede ver la ficha.
5. **Lo que hay hoy y se migra al Historial** (S85): la "Nota del equipo" escrita en el editor (filas `ediciones` con
   campo `nota`) pasa a ser la primera nota de su creador, con su autor y fecha; las ediciones de la plantilla, las
   tareas marcadas, los responsables, las respuestas del cliente y del formulario y las publicaciones registradas se
   recuperan como eventos del Historial (marcados "recuperado"). La "Nota del equipo" que trae la planilla importada
   (`contactos.extra.nota_equipo`) **se queda en Contacto → Más datos** como "Nota de la planilla" (la escribe el
   importador en cada carga; moverla la duplicaría). **Auditoría no se migra:** es uso de la plataforma por persona
   (solo ids y tipos, sin qué cambió); sigue en Más → Auditoría para admins.
6. **Los recordatorios son personales** (cada uno ve los suyos); los favoritos también (en la base, siguen a la persona
   entre aparatos); los recientes son del aparato (`store`, como las preferencias).
7. **Avisos agrupados:** un cliente que responde 30 creadores deja **un** aviso no leído por propuesta que va
   sumando ("respondió 30"), no 30.
8. **Historias capturadas:** solo se guardan las que coinciden con una campaña activa del creador (mención de la marca,
   hashtag, enlace o colaboración pagada), con la imagen en un bucket privado y retención de 180 días después del fin.
   Nunca con cookies (`docs/captura-automatica.md` §3).
9. **El export de Lefty:** la fuente `lefty` del importador sigue sin implementar (PRD v4 §4.3, S73). El cruce de S94
   corre sobre lo que importa el importador hoy (el JSON con `top_posts`, que trae hashtags y menciones) y queda
   enchufado al final de la carga: si S73 se hace, el cruce corre igual.

## 5. Slices

Tamaño: **S** ≈ 1 día de agente, **M** ≈ 2, **L** ≈ 3. "Base": si tiene migración (con pgTAP).

| Slice | Qué | Tamaño | Base | Requiere | Evidencia de HECHO (en `origin/v5`) |
|---|---|---|---|---|---|
| S83 | Selección múltiple y acciones en lote en Creadores y Scouting | M | Sí (RPC `cambiar_personalidad_lote`) | v4 en main, rama v5 | `pruebas/s83-*.spec.mjs` |
| S84 | Acciones en lote en la campaña y responsable por creador | M | Sí (`campana_creadores.responsable`, 2 RPC) | S83 | `pruebas/s84-*.spec.mjs` |
| S85 | Historial: la base (cambios, notas y migración) | L | Sí (`historial`, `notas`, triggers) | v4 en main, rama v5 | `supabase/tests/database/*historial*.test.sql` |
| S86 | Historial: la línea de tiempo y las notas en cada ficha | M | No | S85 | `pruebas/s86-*.spec.mjs` |
| S87 | Piezas comprometidas con fecha | M | Sí (`piezas_plan`, vínculo) | v4 en main, rama v5 | `pruebas/s87-*.spec.mjs` |
| S88 | Mi día | M | Sí (RPC `esperando_cliente`) | S84 S87 | `pruebas/s88-*.spec.mjs` |
| S89 | Recordatorios | M | Sí (`recordatorios`) | S88 S86 | `pruebas/s89-*.spec.mjs` |
| S90 | Atajos a la vista y hoja de atajos | S | No | S89 | `pruebas/s90-*.spec.mjs` |
| S91 | Favoritos y recientes | S | Sí (`favoritos`) | S90 | `pruebas/s91-*.spec.mjs` |
| S92 | Avisos: la bandeja | L | Sí (`avisos` + triggers) | S91 | `pruebas/s92-*.spec.mjs` |
| S93 | Tablero de la campaña | M | No | S91 | `pruebas/s93-*.spec.mjs` |
| S94 | Cruce con el export al importar | M | Sí (`cruzar_publicaciones`) | S91 | `pruebas/s94-*.spec.mjs` |
| S95 | Formulario del creador más completo | M | Sí (`enviar_formulario` v2, `comunas_cl`) | S92 S93 S94 | `pruebas/s95-*.spec.mjs` |
| S96 | Aprobación de contenido: el flujo del equipo | M | Sí (estados de `piezas_plan`, `pieza_comentarios`) | S92 S93 S94 | `pruebas/s96-*.spec.mjs` |
| S97 | Aprobación de contenido: el enlace del cliente | M | Sí (enlace `revision`, 2 RPC públicas) | S96 | `pruebas/s97-*.spec.mjs` |
| S98 | Captura automática: la base, apagada | M | Sí (5 tablas, bucket, cron, `disparar_captura`) | v4 en main, rama v5 | `supabase/tests/database/*captura*.test.sql` |
| S99 | Captura: el motor y las métricas de piezas | L | No (función `captura`) | S98 | `supabase/functions/captura/index.ts` |
| S100 | Captura: historias | M | Sí (vínculo con `piezas_plan`) | S99 S87 | `supabase/functions/captura/fixtures/historias-*.json` |
| S101 | Captura: perfiles y seguidores | M | Sí (`recalcular_seg_persona`) | S99 | `supabase/functions/captura/fixtures/*perfiles*.json` |
| S102 | Captura: Ajustes, topes y costo | M | No | S100 S101 | `pruebas/s102-*.spec.mjs` |

## 6. Orden

El orden de producto es el del usuario (U1). Los `requiere` de `scripts/prerrequisitos.sh` lo hacen cumplir: lo de
"después" no arranca hasta que esté todo lo de "primero", y lo de "al final" espera a lo de "después".

- **Ola 1 (primero, en paralelo):** S83, S85, S87 (y S98, pista Apify). Archivos distintos.
- **Ola 2:** S84 (tras S83), S86 (tras S85) → S88 (tras S84 y S87) → S89 → S90 → S91.
- **Ola 3 (después):** S92, S93, S94 en paralelo.
- **Ola 4 (al final):** S95 y S96 en paralelo → S97.
- **Pista Apify, en paralelo a las olas:** S98 → S99 → S100 (necesita S87) y S101 → S102. Toca sobre todo
  `supabase/functions/captura/` y tablas nuevas; si hay que elegir agentes, la ola 1 va antes.

## 7. Dependencias

- **Técnicas:** v4 en `main` (S79–S82 y `no_acepto_y_quitar`): todo el modelo de permisos de la v5 es el de S81
  (`campanas_visibles()`, `propuestas_visibles()`, `es_del_equipo()`), y los avisos y el Deshacer son los de la v4.
  `piezas_plan` (S87) la usan S88, S93, S94, S96, S97 y S100. Las notas (S85) las usan los avisos de mención (S92). El
  responsable por creador (S84) lo usan S88, S92 y S93.
- **Externas:** GitHub Actions con cuota (para la CI y los E2E; mientras no haya, cada slice deja verificado todo lo
  local, §9). Una cuenta de Apify y su plan, solo para **activar** (runbook de `docs/captura-automatica.md` §11).
  Las preguntas de §13 tocan S84 (pregunta 3), S88 (pregunta 4), S100 (pregunta 2) y S102 (pregunta 1); mientras el
  usuario no responda, se construye con lo propuesto (§13).

## 8. Qué va en la rama

**Ajuste del 2026-11-18.** GitHub Actions está en pausa (sin minutos) y la v4 todavía no entra a `main`. Para no
esperar, la v5 se construye sobre `mejoras` en vez de `main`. El orden de salida a producción queda: v4
(`docs/salida-v4.md`) → `mejoras` (`docs/salida-mejoras.md`) → v5 (`docs/salida-v5.md`).

1. La rama **`v5`** sale de `mejoras` (que ya contiene toda la v4). `prerrequisitos.sh` evalúa la v5 contra
   `origin/v5` y da por cumplida la v4 si está en `origin/main` o en `origin/v5`.
2. **Mientras la CI esté en pausa:** cada slice se construye en su worktree desde `origin/v5`, se verifica en local (lint,
   typecheck, vitest, los dos builds, `chequeo-datos`, `puente-libres` y, si toca la base, `scripts/base-local.sh
   todo`) y se empuja directo a `v5`. Los E2E se escriben para la CI y corren la primera vez que vuelva Actions.
   **Con la CI andando**, vuelve lo de siempre: rama `sNN-…` desde `origin/v5` y PR **contra `v5`**
   (`gh pr create --base v5`).
3. Si `mejoras` cambia después (por ejemplo, arreglos de su primera CI), se mergea `mejoras` en `v5` (merge, no
   rebase: `v5` ya está en GitHub).
4. La v5 (o una ola) entra a `main` en un solo PR con merge commit, **después** de `mejoras` y con la CI completa en
   verde. Antes, respaldo y las migraciones aplicadas en orden (runbook §9) y la función `captura` desplegada (apagada:
   sin `APIFY_TOKEN` no hace nada); después, prueba de humo. `docs/salida-v5.md` tiene el paso a paso (cada slice con
   migración agrega su sección; la revisión final de la ola lo completa).
5. Los docs del plan (este PRD, slices) se corrigen directo en `v5`; cada slice solo agrega "Notas de ejecución" al
   suyo. CLAUDE.md describe el presente (un mapa); el detalle va al archivo de su área en
   `docs/arquitectura/` (índice en `docs/arquitectura/README.md`).

## 9. Límites

- **Plan gratis** de Supabase (500 MB de base, 1 GB de Storage, 500.000 invocaciones de Edge Functions al mes, 150 s
  por invocación) y de Vercel. Nada de la v5 exige un plan pago de Supabase. Apify: ver el costo abajo.
- **Sin instalar nada** en el Mac del usuario (ni brew, ni npm -g, ni Docker); `npm ci` en el worktree sí. Sin
  dependencias npm nuevas salvo que el slice lo diga (ninguno lo necesita: arrastrar y soltar, fechas y menciones van
  con el DOM y lo que ya hay).
- **E2E sin Docker:** no corren en esta máquina. Cada slice los escribe siguiendo `pruebas/radar.mjs` y los specs del
  área, y deja verificado en local: Vitest, lint, build, `node scripts/chequeo-datos.js` y pgTAP con
  `bash scripts/base-local.sh todo`. Los E2E corren en la CI cuando vuelva Actions.
- **No se toca producción:** ni `db push`, ni `functions deploy`, ni secretos, ni Apify real. Las Edge Functions se
  prueban con Vitest y fixtures; Apify nunca se llama desde un test.
- **Datos personales:** fixtures sintéticos; el Historial nunca guarda el valor de RUT, teléfono, dirección ni correo
  (solo "cambió la dirección"); los avisos no llevan lo que respondió el creador; las historias, sin textos ni otras
  cuentas.

### Costo mensual estimado de Apify (con el volumen real que hay)

**De dónde sale:** la base tiene **6.504 creadores y 6.551 cuentas (4.451 de Instagram, 2.097 de TikTok)** (conteo de
la base de producción del 2026-11-17, solo agregados). El historial de campañas en la base es muy corto (una importada
de 41 creadores con 28 piezas —8 de Instagram y 20 de TikTok— en 10 días, y una del Radar de 5 creadores en 30 días),
así que el resto es supuesto, explicado: **escenario base** = 4 campañas activas a la vez, 30 creadores que aceptan
por campaña, 30 días, 1,5 piezas por creador (45 por campaña), 70 % TikTok / 30 % Instagram (lo medido), 80 % de los
creadores con Instagram, 4 lecturas por pieza (2 semanales + cierre + 1 manual), 60 creadores en propuestas abiertas.
Precios del plan Free (los más caros) de `docs/captura-automatica.md` §2.

| Concepto | Cálculo (escenario base) | US$/mes |
|---|---|---|
| Posts y videos | 4 × 45 × 4 = 720 lecturas: 216 IG × 0,0027 + 504 TT × 0,0030 | 2,1 |
| Historias (diario) | 4 × 30 × 80 % = 96 usuarios/día × 30 = 2.880 × 0,0028 + 30 corridas × 0,099 | 11,0 |
| Perfiles semanales (campañas y propuestas) | ~190 cuentas × 4,33 = 823: 535 IG × 0,0026 + 288 TT × 0,005 | 2,8 |
| **Subtotal (lo pedido + perfiles activos)** | | **≈ 16** |
| Rotación de toda la base cada 90 días (apagada por defecto) | 6.551 / 3 = 2.184 cuentas/mes: 1.484 IG × 0,0026 + 699 TT × 0,005 | +7,4 |

- **Escenario bajo** (2 campañas de 15 creadores, 1 pieza cada uno, sin rotación): **≈ US$6/mes**.
- **Escenario alto** (8 campañas de 40, 2 piezas, con rotación): **≈ US$46/mes**.
- **Supabase:** sin costo extra (~150 invocaciones al mes; las imágenes de historias que coinciden con una campaña,
  ~50 MB al mes, ~350 MB en régimen con 180 días de retención: cabe en el 1 GB del plan gratis, y el panel de S102
  lo muestra).
- **Recomendación:** Apify **Starter (US$19 al mes, incluye US$19 de uso)**: el escenario base cabe entero (≈ US$16),
  las historias funcionan (en Free no) y Apify deja fijar un límite de sobreuso. Topes por defecto: **US$20 al mes,
  US$6 por campaña, US$2 por corrida**, y el límite de la cuenta de Apify en US$25. Con el plan Free (US$5) alcanzan
  solo posts y perfiles de campañas activas en el escenario base, sin historias.

## 10. Riesgos

| Riesgo | Qué tan probable | Qué se hace |
|---|---|---|
| Los actores de historias dejan de funcionar o Instagram los bloquea | Alta, a ratos | Actor de respaldo elegible en Ajustes; la historia capturada es ayuda, no prueba; alternativa oficial (captura del creador) en S95/S97 |
| Recolección automatizada contra los términos de Instagram/TikTok | Media (riesgo legal bajo con datos públicos, sin cuenta propia) | Nunca cookies; solo lo necesario; el usuario decide encender (§13, pregunta 2) |
| Gasto de Apify que se escapa | Baja con los topes | `maxTotalChargeUsd` por corrida, topes de mes y campaña, límite de la cuenta de Apify, corte del plan Free |
| El Historial crece sin control (el importador toca miles de filas) | Media | Triggers solo sobre columnas que importan, sin valores sensibles; los del sistema se borran a los 180 días; se lee por ficha y paginado |
| Demasiados avisos (ruido) | Media | Solo 4 motivos (U7), nunca por lo propio, agrupados por propuesta o campaña |
| Muchas tablas nuevas en la carga inicial ponen lento el Radar | Media | Solo `piezas_plan`, `recordatorios` (los míos), `favoritos` (los míos) y `avisos` (los míos no leídos) van en la carga; Historial, notas, historias y corridas se leen al abrir la ficha |
| Sin CI no se verifican los E2E | Alta mientras siga la pausa | Todo lo local verificado; los PR esperan la CI antes de entrar a `main` |
| Precios o campos de los actores cambian | Media | Ids, inputs y mapeos en un solo archivo con fixtures; revisión de precios al activar |
| Conflictos entre slices en archivos grandes (`campana.js`, `creadores.js`, `index.html`) | Media | Olas con pocos slices en paralelo por archivo; componentes nuevos en módulos propios (`ui/seleccion.js`, `vistas/historial.js`, `vistas/midia.js`, `vistas/tablero.js`) |

## 11. Para después (no en la v5)

Avisos por correo o push y "de qué me entero" por tipo; columnas editables del tablero; aprobación automática a los N
días hábiles; historias de TikTok; API oficial de Instagram/TikTok con autorización del creador; marcar "Entregado" en
Despacho con número de seguimiento (si el usuario no lo pide en §13); recordatorios para otra persona.

## 12. Criterios generales (todos los slices)

- ~~Lo del equipo va **solo en B** (`esB()`); A no se toca y sus E2E siguen en verde.~~ 2026-11-19: el diseño clásico (A)
  se retiró; hay un solo diseño y ya no existe `esB()`.
- **Tests primero** (`superpowers:test-driven-development`): lo puro en `src/calculo/` con Vitest; la base con pgTAP
  (`bash scripts/base-local.sh todo`); el flujo con E2E `pruebas/sNN-*.spec.mjs`.
- **Base (S81 manda):** toda tabla nueva tiene RLS; las que cuelgan de una campaña o propuesta usan
  `(select private.es_miembro())` y `campana_id in (select private.campanas_visibles())` /
  `propuesta_id in (select private.propuestas_visibles())`; lo personal (recordatorios, favoritos, avisos) por
  `(select auth.uid())`. `grant` por columna, sin `select *` hacia afuera, funciones `security definer` solo en
  `private` con `search_path = ''`, índices para cada FK y cada filtro de RLS. Un pgTAP que cree campañas o propuestas
  como postgres deja a su equipo en `responsables`. Firmas que la base repone respetan `private.cuenta_borrada`.
  Migraciones con `npx supabase migration new <nombre> < /dev/null`.
- **Carga y copia local:** una tabla nueva en la carga va en `T`, en `TABLAS_VIVO` si cambia en vivo, y sube
  `ESQUEMA_COPIA` si cambia lo que guarda la copia de S45.
- **Deshacer:** toda acción en lote o de un clic que se revierte limpio entra con `avisar(texto, {deshacer, que})` y
  queda en el historial de la sesión ("Deshacer siempre a la vista"); se suma a `ACCIONES_DESHACER`.
- **Pantalla:** skills `design-taste-frontend` (`lint.mjs --app` sin FAIL), `ux-heuristics`, `design:ux-copy` y
  `microinteractions`; a 1440 y a 390 px; teclado completo y lector de pantalla (`role`, `aria-*`, foco que vuelve).
  Sin `localStorage` fuera de `store`.
- **Manual y runbook** al día en el mismo PR (regla de CLAUDE.md: un botón o pantalla nueva de B actualiza el manual).
  `CLAUDE.md` describe el presente (solo lo que dejó de ser cierto); la historia va a "Notas de ejecución" del slice.
- Sin datos personales en tests, logs, commits ni PR. Ninguna clave en el repo ni en el chat.

## 13. Preguntas para el usuario

Solo las que cambian lo que se construye. Mientras no respondas, cada slice usa lo propuesto (en negrita).

> **Respuesta del usuario (2026-11-19): confirmado lo propuesto.** (1) Perfiles **semanales** para los creadores de
> campañas activas y de propuestas abiertas, con la base completa cada 90 días construida y apagada; (2) historias de
> Instagram **construidas y apagadas** (S100); (3) el responsable **por creador dentro de cada campaña** (S84); (4) el
> despacho **entregado estimado a los 5 días**, sin botón. Lo que se construyó con lo propuesto queda como está.
> **Para más adelante, por decisión del usuario:** Apify (contratar el plan y encender la captura: el runbook de
> `docs/captura-automatica.md` §11) y el export de Lefty. Hasta entonces la captura sale a producción apagada y el
> tope propuesto (US$20 al mes, US$6 por campaña, US$2 por corrida) queda como valor de fábrica, sin uso.
>
> **Al 2026-11-18 no había respuesta**, y el usuario pidió seguir con todo lo pendiente. Se construye con lo propuesto
> (decisión de Claude, reversible): (1) perfiles **semanal** para campañas activas y propuestas abiertas, la base
> completa construida y apagada, con el tope propuesto; (2) historias **construidas y apagadas** (S100), además de la
> alternativa del creador cuando llegue S95/S97; (3) responsable **por creador dentro de cada campaña**; (4) despacho
> **entregado estimado** a los 5 días, sin botón. Cambiar cualquiera después es un slice chico.

1. **Perfiles de creadores con Apify (cadencia y gasto).** Propuesta: **semanal para los creadores de campañas activas
   y de propuestas abiertas (≈ US$3 al mes)**; la **base completa cada 90 días** (≈ US$7,4 más al mes) **construida
   pero apagada** hasta que la enciendas. **Tope: US$20 al mes, US$6 por campaña, US$2 por corrida**, con el plan
   **Starter de Apify (US$19/mes)**. ¿Confirmas la cadencia y el tope, o prefieres otro?
2. **Historias de Instagram.** Los actores que las traen sin login son frágiles y están en la zona gris de los
   términos de Instagram (nunca usaremos cookies). ¿Las construimos para encenderlas (S100), o prefieres solo la
   alternativa oficial: que el creador suba la captura de la historia y sus estadísticas en su enlace?
3. **"Asignar responsable" en lote.** Lo diseñamos como **el responsable de cada creador dentro de una campaña** (quién
   le escribe y lo sigue en esa campaña). ¿O querías un responsable del creador en toda la base (su "dueño" en la
   agencia)?
4. **Despachos "entregados".** Hoy el Radar no sabe cuándo llegó un envío. Propuesta: **estimarlo (fecha del
   despacho + 5 días)** y avisar si a los 7 días no hay publicación. ¿Basta, o quieres un botón "Entregado" en el
   despacho (y, si lo tienen, el número de seguimiento)?
