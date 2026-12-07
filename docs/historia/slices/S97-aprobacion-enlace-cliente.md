# S97 — Aprobación de contenido: el enlace del cliente

**Rama:** `s97-revision-cliente` · **Base:** `v5` · **Requiere:** S96 · **Tamaño:** M · **Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S97`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S53 páginas públicas, S54 listas, S77 páginas acotadas, enlaces públicos),
> `docs/PRD-v5-trabajo-diario.md`, `docs/historia/slices/S96-aprobacion-equipo.md` y este archivo, y ejecuta el slice S97.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `security-review` (o
> sus criterios), `design:ux-copy`, `ux-heuristics`, `design:accessibility-review`.

## Por qué
Decisión U11: el cliente revisa y aprueba **sin crear cuenta** (Later), con el mismo cuidado que la lista del cliente
(S54): solo lo de su enlace, nunca contactos, tarifas ni comentarios internos.

## Qué hacer

### 1. La base (pgTAP primero), migración `revision_publica`
- `enlaces_publicos`: el check de `tipo` suma **`revision`** (recurso: una campaña). `crear_enlace_publico` y
  `renovar_enlace` lo aceptan (piden `ve_campana`); vence a los 14 días por defecto, renovable (S77).
- RPC públicas (`security definer`, `search_path = ''`, `execute` solo `anon` y `authenticated`, validan con
  `private.validar_enlace(token, 'revision')` y suman con `private.usar_enlace`):
  - **`revision_publica(p_token)`** → `{disponible, campana: {nombre, cliente}, piezas: [{id, creador (usuario, red),
    formato, fecha, estado, borrador_link, comentarios: [{texto, origen, creado}]}]}`: solo piezas en Por revisar,
    Cambios pedidos o Aprobada; **solo comentarios `interno = false`**; el equipo aparece como "Von Raab", nunca un
    nombre ni un correo. Campaña archivada → `{disponible: false}`.
  - **`revisar_pieza(p_token, p_pieza bigint, p_decision text, p_comentario text)`**: la pieza tiene que ser de la
    campaña del enlace y estar en Por revisar; `cambios` exige comentario (≤ 1.000); deja el comentario `origen =
    'cliente'`, `interno = false`; 60 decisiones por enlace por minuto (como `responder_lista`, lanza
    `demasiadas_respuestas`).
- Avisos (S92): tipo nuevo **`cliente_reviso`** `{decision}`, agrupado por campaña, a los responsables (sin el
  comentario en el `detalle`). Historial (S85): "el cliente aprobó / pidió cambios".
- pgTAP `NN_revision_publica.test.sql`: token ajeno, vencido, revocado; pieza de otra campaña; internos nunca salen;
  sin contactos ni tarifas en la respuesta (revisa las claves del JSON); tope por minuto.

### 2. La página pública (`src/publico/revision.js` + `src/estilos/publico-revision.css`; tests primero)
- En `PAGINAS` de `src/publico/main.js` (`/p/revision/<token>`; `leerRutaPublica` lo reconoce). Mobile-first, estética
  de B, `noindex`, la CSP de siempre.
- Por pieza: creador, formato, fecha, **"Ver el borrador"** (abre en otra pestaña con `rel="noopener noreferrer"`;
  solo http/https), los comentarios anteriores, y **Aprobar** / **Pedir cambios** (el campo de comentario aparece y
  es obligatorio). Estado por tarjeta como la lista (guardando, guardado, error con "Reintentar", "Vas muy rápido").
  Arriba: "3 por revisar · 2 aprobadas".
- Estados del enlace de S53 (venció, no válido, no disponible).

### 3. El Radar (solo B)
- En "Piezas comprometidas", **"Compartir revisión con el cliente"** con el componente "Copiar enlace"
  (`montarEnlacePublico` con `tipo: 'revision'`, 7/14/30/90 días, "Vence pronto" y "Renovar").
- Lo que decide el cliente llega en vivo (comentario y estado) y a la bandeja de los responsables.
- Manual cap. 8 y 10 (enlaces públicos).

## Criterios de aceptación
- [ ] El cliente, sin cuenta, abre el enlace en el celular, aprueba una pieza y pide cambios en otra con comentario;
  el equipo lo ve en la campaña al instante y con un aviso.
- [ ] La respuesta de `revision_publica` no trae comentarios internos, contactos, tarifas ni nombres del equipo
  (pgTAP + test de la página).
- [ ] Unitarios, pgTAP y Vitest de la página en verde; E2E `pruebas/s97-*.spec.mjs` escrito.
- [ ] La evidencia de HECHO es `pruebas/s97-*.spec.mjs` en `origin/v5`.

## Notas de ejecución

**2026-11-19.** Empujado directo a `v5` (CI en pausa; PRD §8), con lint, typecheck, Vitest, los dos builds,
`puente-libres`, `chequeo-datos` y `scripts/base-local.sh todo` en verde. Migración
`20261119152808_revision_publica.sql` (sección en `docs/salida-v5.md`), pgTAP `36_revision_publica.test.sql`, E2E
`pruebas/s97-revision-cliente.spec.mjs` (escrito para la CI; no corrió acá).

Decisiones:

- **Sin tocar el trigger de S96:** `revisar_pieza` (definer) deja la misma marca `radar.estado_pieza` que
  `cambiar_estado_pieza`, así `private.estado_plan` acepta la transición; como no hay sesión, `revisado_por` queda null
  y `revisado_en` con la hora. `radar.cambio_del_cliente` (la de S54) hace que el historial lo anote con origen
  `cliente` y sin actor ("El cliente aprobó una pieza").
- **El tope de 60 por minuto** usa las mismas columnas de S77 que `responder_lista` (`respuestas_desde`,
  `respuestas_en_minuto`); un error de validación deshace también el +1.
- **Errores** como los de la lista: P0001 con el código como mensaje (`enlace_no_valido`, `demasiadas_respuestas`,
  `revision_no_disponible`, `decision_no_valida`, `falta_comentario`, `comentario_largo`, `pieza_ajena`,
  `pieza_no_por_revisar`), que `codigoError` reconoce. Un token inválido en `revision_publica` lanza
  `enlace_no_valido` (como `lista_publica`); la campaña archivada da `{disponible: false}`.
- **`revision_publica` no trae `accion` ni autor** de los comentarios: solo `{texto, origen, creado}` (el pgTAP revisa
  las llaves a cualquier profundidad). La página firma `equipo` como "Von Raab" y `cliente` como "Tú".
- **El aviso `cliente_reviso`** lo deja un trigger de `piezas_plan` (`private.avisos_revision`), solo cuando está
  puesta la marca del cliente: así el equipo moviendo piezas no avisa. Va a `private.a_cargo` de la campaña más el
  responsable del creador en esa campaña (S84; es quien sigue los cambios pedidos en Mi día). Agrupado por campaña:
  `detalle` `{decision (la última), aprobadas, con_cambios, n}`, que `private.avisar` suma como `aceptan`. Para eso se
  reemplazaron el check de `avisos`, el índice `avisos_agrupados_key`, `private.avisar` y `private.marcar_aviso` (el
  mismo cuerpo de S92 con el tipo nuevo). En la bandeja lleva a Piezas comprometidas (ancla `plan`).
- **En vivo:** `piezas_plan` ya estaba en Realtime; un UPDATE sin `updated_by` ni `revisado_por` a aprobada o cambios
  es del cliente (`quienCambio` → "El cliente", `textoAviso` → "El cliente aprobó / pidió cambios en una pieza de…").
  `pieza_comentarios` no se escucha: el panel de la pieza (S96) relee sus comentarios cuando la pieza abierta cambia
  (`hayQueReleer`), y el comentario del cliente siempre llega con un cambio de estado.
- **"Compartir revisión con el cliente"** va en la cabecera de Piezas comprometidas solo si la campaña pide
  aprobación y tiene creadores. El panel (`#plRevision`, con `montarEnlacePublico` tipo `revision`) se arma una vez
  por campaña y se vuelve a poner tras cada repintada (`trasPintarPlan`, también desde `pintarCampana`): no pierde el
  link recién creado ni vuelve a pedir la lista de enlaces.
- **La página** (`src/publico/revision.js`) ordena por revisar → cambios → aprobadas al cargar y no reordena después
  (que la tarjeta no salte al decidir); tras guardar, el foco va al nombre del creador de esa tarjeta. Si la base dice
  que la pieza ya no está por revisar o salió de la campaña, relee `revision_publica` y lo dice en la tarjeta.
- Revisado en local con Chromium (build de test, `vite preview` y base de mentira con `page.route`), a 1280 y 390 px,
  claro y oscuro: la página del cliente (aprobar; pedir cambios sin y con comentario) y el panel de la sección.

