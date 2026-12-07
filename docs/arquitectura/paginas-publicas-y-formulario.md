# Páginas públicas y formulario

Lo que ve alguien sin cuenta: la lista para el cliente, el formulario del creador, el reporte y la revisión de
contenido, todo bajo `/p/<tipo>/<token>`. También los enlaces públicos que lo abren y lo que el Radar muestra de esas
respuestas. Crear la contraseña desde el correo (otra página sin sesión) está en
[acceso-y-sesion.md](acceso-y-sesion.md).

## La entrada `publico.html` (S53)

- **Sin la app del Radar ni la sesión del equipo.** `/p/<tipo>/<token>` (`lista`, `form`, `reporte`, `revision`) cae en
  `publico.html` (`rewrites` de `vercel.json`; en `npm run dev` y `vite preview`, el plugin `rutasPublicas` de
  `vite.config.js`, que además arma las entradas).
- `src/publico/main.js` lee la ruta (`leerRutaPublica`, `calculo/enlaces.js`), pregunta a la RPC pública
  `enlace_publico_estado` y pinta cargando / válido / venció / ya se usó / no válido (`estados.js`).
- Si el tipo tiene página en `PAGINAS` (S54 lista, S55 formulario, S57 reporte, S97 revisión) le pasa el contenedor
  `#pubContenido` y el token. Desde S115 (CAR-3) ese `import()` sale junto con la RPC del estado, no después (si no
  llega, se decide recién con el estado), y `publico.html` abre la conexión a Supabase con un
  `<link rel="preconnect">` cuyo origen pone el build (`conPreconexion` de `vite.config.js`; sin
  `VITE_SUPABASE_URL` se quita). La RPC única (estado y datos juntos) no entra (PRD v5.2 §6).
- Si ese `import()` o su `pintar` fallan (el chunk no llegó al celular), queda el estado `error` ("No pudimos abrir el
  enlace") con "Reintentar", que recarga (`publico/main.test.js`).
- Habla con Supabase solo por `rpcPublica` de `datos/cliente-publico.js` (fetch a PostgREST con la publishable key, sin
  supabase-js, tope de 15 s): con la base colgada queda "No pudimos abrir el enlace" con "Reintentar" y no "Abriendo el
  enlace…" para siempre ([datos-y-carga.md](datos-y-carga.md)).
- ESLint impide que supabase-js entre al bundle y `pruebas/s12-build.spec.mjs` revisa el build
  (`pruebas/grafo-build.mjs`).
- Estilos propios en `src/estilos/publico.css` (estética de B, mobile-first).
- **Lo que se anuncia (S105, P4):** `#pub` no es región viva (ni `aria-live` ni `aria-busy`): lo que las páginas pintan
  adentro (la lista entera, el reporte) no se lee de corrido. El cambio de estado ("Enlace abierto", "Este enlace
  venció", "No pudimos abrir el enlace") se escribe en `#pubEstado` (`<p class="pub-sr" role="status">`, fuera de
  `#pub` y vacío desde el principio; `anunciar` de `main.js`). Test: `publico/main.test.js`.
- **Bordes y opción elegida (S105, P6):** el token `--p-control-borde` de `publico.css` (#8A8A83 en claro, #6C6C66 en
  oscuro, los de `--app-control-borde`) llega a 3:1 contra fondo, superficie y lo elevado; lo usan los campos, el
  combobox, las opciones del formulario y de la lista, el comentario y los botones secundarios de lista y revisión. La
  opción elegida (Sí / No, la talla, Sí / No / Duda) suma 2 px en `--p-text` (1 px de borde + `box-shadow: inset 0 0 0
  1px`, sin mover nada) y, salvo la talla, un visto. "Reintentar" de la lista y de la revisión mide 44 px de alto con
  `@media (pointer:coarse)` (P11). Test: `src/estilos/contraste-publico.test.js`.
- E2E: `pruebas/s53-base-publica.spec.mjs` y `pruebas/publico-sin-supabase-js.spec.mjs` (sin supabase-js, 502 y base
  colgada).

## Enlaces públicos (S53)

### La tabla `enlaces_publicos`

- Migración `enlaces_publicos`: sha256 del token (32 bytes, se muestra una vez), tipo ↔ recurso con check, `revocado_en`
  (lo pone la base, sin vuelta atrás), `usos`/`max_usos`, `ultimo_uso`.
- Vigencia: `crear_enlace_publico` sin fecha da 14 días (S77); una vigencia de más de 90 días queda en 90.
- anon no la lee; los miembros leen sin el hash y crean solo por `crear_enlace_publico` (security definer con
  `search_path = ''`, sin INSERT directo: valida miembro, tipo, fecha futura y que vea el recurso, S81;
  `venceFormulario` no pide más). Revoca quien lo creó o un admin.
- pgTAP: `08_enlaces_publicos.test.sql`.

### Las RPC públicas

- Las de S54, S55, S57 y S97 son `security definer` con `search_path = ''`, `execute` solo a `anon`/`authenticated`, y
  validan con `private.validar_enlace(token, tipo)` (y suman usos con `private.usar_enlace(id)`).
- **Topes (S77, migración `paginas_publicas_acotadas`):**
  - `usar_enlace` no suma ni escribe si el último uso (`ultimo_uso`) fue hace menos de 30 s, salvo en el formulario
    (cada envío cuenta para su tope de 3);
  - `responder_lista` acepta 60 respuestas por enlace por minuto (`respuestas_desde`/`respuestas_en_minuto`) y lanza
    `demasiadas_respuestas`, que la lista pública muestra como "Vas muy rápido: espera un momento" en la tarjeta
    (`rpcPublica` deja el código en `error.codigo`, `codigoError`);
  - el reporte nace con `max_usos` 200.
  - pgTAP `14_paginas_publicas_acotadas.test.sql`; E2E `pruebas/s77-paginas-publicas-acotadas.spec.mjs`.
- `contenidoEstado(e, vence, tipo)`: el reporte agotado dice "Este reporte ya no está disponible".

### Renovar (S77)

- La RPC `renovar_enlace(id, dias)` (migración `renovar_enlace`, security definer, solo quien lo creó o un admin, solo
  lista, reporte y revisión, no un desactivado; tope de 90 días y de los 366 desde `created_at`) corre `expira_en` del
  **mismo** enlace: el token y las respuestas del cliente (que van por `enlace_id`) se conservan.
- pgTAP `15_renovar_enlace.test.sql`.

### Desde el Radar

- `datos/enlaces.js`: `crearEnlace`, `listarEnlaces`, `revocarEnlace`, `renovarEnlace`.
- El componente "Copiar enlace": `montarEnlacePublico(el, {tipo, propuestaId…})` de `ui/enlace-publico.js` (CSS en
  `pantallas/enlaces.css`).
  - El link recién creado queda en memoria por recurso (`RECIENTES`, mientras la página siga abierta) y vuelve a la
    vista si el componente se monta de nuevo (el reporte final se repinta con cada cambio en vivo); se olvida al crear
    otro, al revocarlo o si la lista dice que ya no está activo (`ui/enlace-publico.test.js`). `enlaceReciente` lo da a
    Mi día.
  - La lista y el reporte eligen 7, 14, 30 o 90 días (`[data-enlace-dias]`, `pedidoEnlace`, `DIAS_ENLACE`).
  - Un activo de lista o reporte con menos de 3 días dice "Vence pronto" (`filasEnlaces(...).pronto`, nunca el
    formulario) con "Renovar" (`enlace-renovar`). Si falla, el error se pinta sin recargar.
  - `venceTexto` cuenta días de calendario en la hora local hasta el último momento en que el enlace sirve: "Vence hoy"
    todo el día en que vence, "Vence mañana" el anterior.
  - "Renovar" y "Revocar" se pintan solo si `puedeGestionarEnlace(fila, miembroActual())` (`calculo/enlaces.js`: admin,
    o `created_by` = su id; sin id de sesión se ofrecen y decide la base; `filasEnlaces` trae `creadoPor`).
  - El responsable de una propuesta (S81) lee los enlaces pero no suele ser su creador: en vez de los botones ve
    `notaEnlaceAjeno` (`[data-enlace-otro]`, "Lo creó X: solo X o un admin puede renovarlo o desactivarlo."; "otra
    persona del equipo" si la lista de `equipo_asignable` no llegó: `equipoYaLeido()` de datos/responsables.js, sin
    pedirla). Los avisos de permiso de renovar y revocar quedan de respaldo.
  - E2E: 81.7 en `pruebas/s81-responsables.spec.mjs`.
- `src/estilos/tokens.test.js` exige que todo `var(--app-…)` exista.

## Listas para el cliente (S54)

### La base

- Migración `listas_cliente`: `respuestas_cliente` (una por enlace + creador: `decision` si/no/duda o null, `comentario`
  ≤ 500) y `confirmaciones_cliente` (una por enlace). Los miembros leen, anon nada, nadie escribe directo;
  `respuestas_cliente` va por Realtime.
- `lista_publica(token)`: por creador, usuario (sin foto: la página pinta iniciales con `inicialesDe`), red, seguidores,
  ER, tramo, resumen de audiencia, el porqué de `brief.porque[<id>]` y su respuesta; nunca contacto ni tarifa.
  - Junta a una persona fundida como `reporte_publico` (migración `lista_publica_fundidos`): usuario de la base,
    seguidores sumados, tramo de la suma, ER ponderado de las medidas y `redes` (la principal primero; `red` sigue).
    pgTAP `17_lista_publica_fundido.test.sql`.
  - `fecha` es el día de Chile, `(created_at at time zone 'America/Santiago')::date`, no el de UTC (migración
    `lista_publica_fecha_chile`): una propuesta creada de noche no sale con el día siguiente.
  - Un ER de 100 % o más sale `er: null` (la clave sigue: los enlaces ya enviados abren igual) y el ponderado de una
    fundida deja fuera las cuentas con ER imposible, como `fundirPersonas` (migración `lista_publica_er_imposible`;
    pgTAP `21_lista_publica_er_imposible.test.sql`).
- `responder_lista(token, persona, decision, comentario)`: solo personas de la selección, no después de confirmar.
- `confirmar_lista(token)`: propuesta → `aprobada`, solo desde `borrador`/`enviada` y sin subir `version`: marca
  `radar.cambio_del_cliente` y `tocar_version` lo respeta, así el autoguardado del dueño no choca.
- **Propuesta descartada** (S75, migración `propuesta_descartada_cierra_lista`, pgTAP
  `13_propuesta_descartada.test.sql`): `lista_publica` devuelve solo `{disponible: false}` (la abierta suma
  `disponible: true`) y `responder_lista`/`confirmar_lista` lanzan `lista_no_disponible`; la página dice "Esta selección
  ya no está disponible".
- pgTAP `45_listas_cliente.test.sql`.

### La página `src/publico/lista.js`

- Con `src/estilos/publico-lista.css`. Guardado al instante con estado por tarjeta; si el enlace deja de servir, se
  bloquea.
- **Lo que se anuncia (S105, P4 y P5):** `#plResumen` no es región viva (se leería entero en cada toque); el estado de
  cada tarjeta (`.pl-estado`, `aria-live`) es un nodo fijo. "Selección confirmada" se escribe en `#plVivo`
  (`role="status"`, vacío desde que se pinta). Foco: "Confirmar selección" → "Sí, confirmar"; "Volver" → "Confirmar
  selección"; confirmada → `.pl-confirmada` (`tabindex="-1"`); si no se pudo confirmar, "Confirmar selección" (o el
  primer "Reintentar" si quedó algo sin guardar).
- La respuesta de la base no pisa lo que el cliente tocó mientras viajaba (cada guardado de la fila manda lo que está en
  pantalla).
- `persona_ajena` (el equipo sacó al creador con la lista abierta) deja la tarjeta en `fuera` (`FUERA_DE_LA_SELECCION`,
  `data-fuera`, apagada), fuera del resumen y de confirmar. El pie se repinta tras cada guardado.
- Una respuesta frenada vuelve a lo guardado (`guardado.get(id).guardada`/`pendiente`), "Reintentar" la vuelve a mandar
  y con tarjetas en `rapido`/`error` no se llama a `confirmar_lista` (`SIN_GUARDAR`).
- La tarjeta muestra todas las redes (`redesDe`). `erTexto` no escribe un ER imposible si llega: «—». `cifraCorta`
  redondea antes de elegir la unidad, como `kf` (nunca "1.000 mil").
- Tests: `src/publico/lista.test.js` (DOM de mentira y `rpcPublica` simulada, de `pagina-falsa.js`); E2E
  `pruebas/correcciones-publico.spec.mjs` y `pruebas/s54-listas-cliente.spec.mjs`.

### En el Radar

- El panel `#scCliente` en Scouting (`vistas/lista-cliente.js`, CSS `pantallas/listas.css`) con "Compartir con el
  cliente". Se ve también sin propuesta guardada: "Sin guardar", el botón desactivado y `#scClienteFalta` "Guarda la
  propuesta para compartirla con el cliente." (`estadoCompartir` de `calculo/listas.js`). "Actualizar respuestas", solo
  con la propuesta guardada.
- Las respuestas por creador (`datos/respuestas.js`, en vivo). El autoguardado de Scouting conserva `brief.porque`.
- Lógica pura: `calculo/listas.js`.

## Formulario para creadores (S55 y S95)

### La base

- Migración `formulario_creadores`. RPC públicas:
  - `formulario_publico(token)`: marca, campaña, fechas, plataformas, formatos, keywords, do/don'ts de
    `campanas.extra.dos`/`donts` y el usuario; nunca contacto. Devuelve además `aprobacion` y `variantes` limpias
    (`private.variantes_campana`).
  - `enviar_formulario(token, acepta, datos)`: valida largo y forma, consentimiento si acepta, `usar_enlace` (máx. 3
    envíos); devuelve `{ok}` o `{ok:false, motivo: enlace\|datos\|consentimiento, campos}`, nunca lo enviado.
- Las respuestas van a `respuestas_formulario` (una fila por envío; solo entran por la RPC; RLS: la lee quien ve la
  campaña, S81). **Nadie la borra por la API** (S104 quitó la política y el `delete`) **y no hay job que la limpie**:
  las respuestas no se borran nunca, decisión del dueño del 2026-12-01. Solo caen en cascada si se borra la campaña o
  la persona.
- **Lo que guarda y lo que no (S110, SB-06, migración `formulario_sin_contactos`):** el formulario guarda solo en
  `respuestas_formulario`; **no copia nada a `contactos`** (hasta S110 completaba ahí el teléfono y la dirección vacíos,
  y lo que copió así se quedó). Lo que el equipo usa para despachar a una campaña lee la última respuesta del creador
  en esa campaña: "Descargar envíos" (`vistas/envios.js`, `filasEnvios`) y el diálogo "Formulario"
  (`vistas/formulario-creador.js`, `datosEnvio`). La ficha ("Ficha de envío", "Con teléfono" de Más,
  `CAMPOS_DESPACHO` de Kal.AI) sigue con `contactos`: es lo que cargó el equipo, no el envío de una campaña. El texto
  del consentimiento ("solo para enviarme el producto de esta campaña") no cambia: con esto dice la verdad
  (`formulario.test.js` lo fija).
- `campana_creadores.extra` recibe `formulario: {respuesta, en}` y el estado (sin datos personales). La última palabra
  del creador manda, en todas las filas de la persona fundida (migración `no_acepto_y_quitar`): "sí" → `acepto`, "no" →
  `rechazo`, salvo que alguna fila ya esté en `publico` (o, sin estado, `activado`): ahí no cambia ninguna.
- **Formulario completo (S95, migración `formulario_v2`, decisión U10):**
  - tabla `comunas_cl`: las 346 comunas con su región (CUT de SUBDERE/INE); RLS, `select` solo `authenticated`. La
    página pública trae la misma lista en `calculo/comunas-cl.js` (`REGIONES_CL`, `COMUNAS_CL`, `comunasDeRegion`,
    `comunaPorCut`, `nombreRegion`) y `comunas-cl.test.js` compara las dos;
  - `respuestas_formulario` suma `region`, `comuna_cut` (FK), `numero`, `depto`, `referencia`, `variantes` jsonb
    (`{Talla: 'M'}`) y `acepta_aprobacion`; `direccion` es la calle; `nota` queda para las respuestas viejas;
  - `enviar_formulario` (misma firma) valida con `private.campos_formulario_v2` la comuna de esa región, el número
    (dígitos o S/N), el celular chileno, una opción de cada variante y la casilla si la campaña la pide (campos
    `variantes`, `aprobacion`).
- pgTAP `09_formulario_creadores.test.sql`, `37_formulario_v2.test.sql` y `42_formulario_sin_contactos.test.sql`
  (S110: `contactos` igual antes y después de un "Sí", sin `delete` ni job sobre las respuestas).

### La página `src/publico/formulario.js`

- `/p/form/<token>`, estilos en `estilos/formulario-publico.css` (cargan con la página).
- Lo puro en `calculo/formulario.js`: `validarCampo`, `validarEnvio`, `venceFormulario` (la medianoche de Chile del día
  de fin, con `instanteChile`, también la noche en que vuelve la hora: BUG-11, S116), `respuestaFormulario`,
  `periodoTexto`; `validarCampo(c, v, {region})`/`validarEnvio(entrada, {variantes, aprobacion})`, `telefonoCL`,
  `numeroCalle`.
- `pantallaHTML`, `opcionesComuna`, `marcasDelServidor`; región `select` → comuna con `combobox(…, {completar: true,
  unidad: ['comuna', 'comunas']})` (`opcionAlConfirmar`: Enter elige la primera que se ve; salir —blur o Tab— solo si
  calza una; el aviso del lector dice "7 comunas" o "Ninguna comuna de esta región se llama así").
- **La calle (S105, P1):** `separarNumero(calle, {aMano})` en el `input` que trae el autocompletar (el de Chrome llena
  Calle desde otro campo sin enfocarla) y al salir de la calle, solo si Número está vacío. Lo que se
  escribió a mano no se parte nunca ("Pasaje 7", "Calle 2", "Ruta 68" son calles): `origenEscritura(inputType,
  huboTecla, escribioAntes)` (`calculo/formulario.js`) dice si lo último que entró vino del autocompletar
  (`insertReplacementText`, o un `input` sin tipo y sin `keydown` antes) o a mano (teclas, teclado del celular, dictado,
  pegar). Si algo ya entró a mano en Calle (`escritaCalle`), un reemplazo es el corrector del navegador ("Psaje 7" →
  "Pasaje 7") y cuenta como a mano (BUG-7, S116). A mano y terminando
  en número, bajo Calle aparece `#fc_calle_sug` "¿El 1520 es el número?" con "Pasarlo a Número"
  (`data-accion="fc-pasar-numero"`, lo mueve y deja el foco en Número); se va al escribir en Calle o en Número. Lo que
  dejó el autocompletar se sigue separando solo.
- **"No, gracias" (S105, P3):** antes de enviar, `#fcNo` dice "Toca Enviar respuesta para avisarle al equipo."; "Gracias
  por avisar" va solo en Recibido.
- Errores con `aria-describedby` (sin `aria-live`: se leen al llegar al campo; la pregunta Sí / No lleva el suyo en el
  `fieldset`) y `#fcResumen` (`resumenErrores`, `role="alert"`), que se escribe solo al enviar: mientras se corrige no
  se reescribe (no se vuelve a anunciar) y se esconde cuando ya no queda ningún error.
- **El primer toque (S105, arreglo suelto):** lo que se pinta al salir de un campo (su error, también el de Comuna, y
  `#fc_calle_sug`) espera a que termine el toque o el clic que sacó el foco (`trasElToque` en `enganchar`). Con el
  dedo, el foco sale en el `mousedown`, después de `pointerdown` y `pointerup`: pintado ahí, lo de abajo bajaba 27 px
  (38 la pregunta bajo Calle) antes del `mouseup` y el clic caía en la caja de al lado, no en la casilla, la talla o
  Enviar. Oyentes en captura en el `document`: `pointerdown` abre el toque; `click` lo cierra y pinta en el acto (su
  blanco ya quedó fijo en el `mouseup`; no con `setTimeout`, que Chrome atrasa tras un toque); `pointercancel`
  (desplazar) también; tras `pointerup` sin clic, a los 600 ms (`SOLTAR_MS`). Con teclado no hay toque: sale al
  salir, como antes. No se reserva el alto del error: abriría huecos vacíos bajo cada campo (un cambio de diseño) y un
  error de dos líneas a 320 px movería igual.
- Tests: `src/publico/formulario.test.js` (el HTML y, con un DOM de mentira, la calle, "No, gracias", el resumen y el
  primer toque); E2E `pruebas/s105-paginas-publicas.spec.mjs` y `pruebas/s95-formulario-completo.spec.mjs` (95.1 marca
  el consentimiento con un solo `tap` con el foco en un Celular mal escrito).

### En el Radar

- Brief: `cVar` (`validarVariantes`/`textoVariantes`/`limpiarVariantes` de `calculo/brief.js`, hasta 3 × 20 opciones de
  40) y el interruptor `cAprob` → `campanas.extra.variantes` y `.aprobacion` por `extraBrief` (`aprobacion` la lee
  también S96). La vista de la campaña los muestra (`variantesTexto`).
- La columna "Formulario" de la vista de campaña: "Respondió: acepta/no acepta" y el `<dialog>` de
  `vistas/formulario-creador.js` (enlace de 3 usos que vence con la campaña y la última respuesta, leída con
  `datos/formularios.js`; CSS `pantallas/formulario.css`). El diálogo usa `datosEnvio` y muestra "Aceptó no publicar sin
  aprobación".
- **Descargar envíos** (`#cvEnvios`, `data-accion="cv-envios"`, `vistas/envios.js`): `leerEnvios` de
  `datos/formularios.js` → `ultimasAceptadas` → `filasEnvios` → write-excel-file;
  `registrar('descarga_envios', {campana_id, n})`.
- E2E `pruebas/s55-formulario-creadores.spec.mjs` y `pruebas/s95-formulario-completo.spec.mjs`.

## Reporte público (S57)

- `src/publico/reporte.js` con `src/estilos/publico-reporte.css`; la RPC `reporte_publico` toma `piezas_por_formato` de
  `piezas_plan` cuando la invitación del Radar lo tiene ([campanas.md](campanas.md), "Pulido de la base"). El detalle de
  pantalla: `docs/historia/historia-por-slice.md`, "Reporte final de campaña en B (S57)".

## Revisión de contenido por el cliente (S97)

**El cliente revisa sin cuenta en `/p/revision/<token>`.** El flujo del equipo (S96) está en [campanas.md](campanas.md).

### La base

- Migración `revision_publica` (pgTAP `36_revision_publica.test.sql`; `19_privilegios_por_defecto` cuenta 9 RPC de
  `anon`).
- `enlaces_publicos` suma el tipo `revision` (recurso: una campaña, como el reporte) y `crear_enlace_publico` lo acepta
  (misma firma; pide `private.ve_campana`; 14 días por defecto; `renovar_enlace` lo acepta).
- Dos RPC públicas `security definer`, `search_path` vacío, EXECUTE solo `anon`/`authenticated`:
  - `revision_publica(token)` →
    `{disponible, campana: {nombre, cliente}, piezas: [{id, creador: {usuario, red}, formato, fecha, estado,
    borrador_link, comentarios: [{texto, origen, creado}]}]}`:
    solo por revisar, cambios y aprobada; solo `interno = false`; nunca el autor; archivada → `{disponible: false}`;
    cuenta la visita con `usar_enlace`.
  - `revisar_pieza(token, pieza, decision, borrador, comentario)`: `aprobada` | `cambios` (que pide comentario
    ≤ 1.000); la pieza tiene que ser de la campaña del enlace, estar por revisar y tener el `borrador_link` que vio el
    cliente (S111, BUG-2: si el equipo lo cambió con la página abierta, `borrador_cambio` y nada cambia; la firma de
    cuatro argumentos ya no existe); 60 por minuto con las columnas de S77; usa la marca
    `radar.estado_pieza` de S96 y `radar.cambio_del_cliente`, así el historial queda con origen `cliente` y sin actor;
    el comentario queda `origen = 'cliente'`, `interno = false`, autor null.
- Errores P0001 con el código como mensaje (`codigoError` los reconoce): `enlace_no_valido`, `demasiadas_respuestas`,
  `revision_no_disponible`, `decision_no_valida`, `falta_comentario`, `comentario_largo`, `pieza_ajena`,
  `pieza_no_por_revisar`, `borrador_cambio` (S111).
- Aviso `cliente_reviso` (`{decision, aprobadas, con_cambios, n}`, agrupado por campaña: `avisos_agrupados_key`,
  `private.avisar` y `private.marcar_aviso` lo suman a los agrupados). Lo deja el trigger `piezas_plan_avisos_revision`
  (`private.avisos_revision`, solo si el cambio es del cliente) a `private.a_cargo` de la campaña más el responsable del
  creador.

### La página `src/publico/revision.js`

- Con `src/estilos/publico-revision.css`, en `PAGINAS` de `publico/main.js`.
- Lo puro en `calculo/revision.js`: resumen, orden, `quienDijo` → "Von Raab" / "Tú", `linkBorrador` (solo http/https),
  `motivoDecision`, `textoErrorRevision`.
- Estado por tarjeta como la lista (Guardando… / Guardado / No se guardó · Reintentar / Vas muy rápido); si la pieza
  cambió en la base se pone al día con `revision_publica` (`ponerAlDia`). `decidir` manda el `borrador_link` que pintó
  (S111): con `borrador_cambio` la tarjeta trae el link nuevo y dice "El borrador cambió mientras lo mirabas. Revisa el
  nuevo antes de decidir."
- **S105 (P5):** cada `<li>` es `.rv-cuerpo` (lo que se repinta; `display: contents`) + `.rv-estado` (`role="status"`,
  siempre el mismo nodo y solo se reescribe si su texto cambia), así "Guardando…" y "No se guardó" se anuncian. Vacía
  no es `display: none` (la sacaría del árbol de accesibilidad): queda como solo lector, sin caja. Una tarjeta "fuera"
  atenúa los hijos de `.rv-cuerpo` (la opacidad de un `display: contents` no se pinta). Si el
  guardado falla o la base frena ("Vas muy rápido"), el foco va a "Reintentar"; si sale bien, al nombre del creador.

### En el Radar

- "Compartir revisión con el cliente" en la cabecera de Piezas comprometidas (`pl-revision`, `vistas/plan.js`; el panel
  `#plRevision` con `montarEnlacePublico({tipo: 'revision'})` se arma una vez por campaña y `trasPintarPlan` lo vuelve a
  poner tras cada repintada).
- En vivo, `quienCambio` dice "El cliente" y `textoAviso` "El cliente aprobó / pidió cambios en una pieza de…"
  (`calculo/vivo.js`). El panel de la pieza relee sus comentarios si la pieza cambió (`hayQueReleer`,
  `calculo/aprobacion.js`). La bandeja lleva a `#cvPlan` (ancla `plan`).
- E2E `pruebas/s97-revision-cliente.spec.mjs` y `pruebas/s111-piezas-deshacer-y-revision.spec.mjs` (el borrador que
  cambia con la página abierta).
