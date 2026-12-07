# Campañas

La lista de campañas y su calendario, Crear campaña con su brief y la proyección, la vista de una campaña (tipo
Lefty) con su lote, su tablero, las piezas comprometidas y la aprobación de contenido por el equipo. Las publicaciones
y el cruce con el export están en [publicaciones-y-cruce.md](publicaciones-y-cruce.md); el enlace de revisión del
cliente, en [paginas-publicas-y-formulario.md](paginas-publicas-y-formulario.md).

## El Home y "Tus campañas"

- `vistas/home.js`: el Home personal, con "Tus campañas", el "+" de la cabecera y `rendimientoHTML`, que Estadística
  pinta en su pestaña Rendimiento.
- "Tus campañas" = las que creó (`created_by`) o tiene a cargo (S81), con `.asig` "Te asignaron". Lo puro en
  `calculo/campanas.js` (S31): `estadoPropio` y `campanasDe`.
- El banner de alertas va arriba del Home (ver abajo) con la línea de Mi día (`lineaMiDia`) al final, debajo de su
  cabecera y de su lista.

## Alertas y calendario (S32)

- `vistas/alertas.js`: el banner de alertas del Home (`pintarAlertas`) y la pestaña Calendario de Campañas
  (`pintarCalendarioCamps`). Lee los pasos manuales con `cargarPasos` y tolera que la tabla no exista.
- `marcarTareaHecha` (también la usa Mi día). Lo que cambia pasos por fuera de la carga avisa `radar:pasos`.
- Los puntos del calendario incluyen las piezas comprometidas (S87).
- Teclado (S107): las pestañas Lista | Calendario son un tablist (tabindex móvil; ← →, Inicio y Fin las cambian, con
  `teclaPestanas` en `#cpsPestanas`). Al repintar, `pintarCalendarioCamps` devuelve el foco al botón equivalente (la
  pestaña, "Mes anterior", "Mes siguiente" o "Hoy"; con "Hoy" apagado, a "Mes siguiente"). Test: `alertas.test.js`.
- `calculo/alertas.js`: `alertasDe`, `resumenAlertas`, `diasEntre`, `enDias`, `estaCerrada`, `DIAS_AVISO`; "hoy" llega
  por parámetro, de `hoyISO`.
- `calculo/calendario.js`: `diasDelMes`, `filasCalendario`, `mesDe`, `mesMas`, `nombreMes`.

## Lista y Crear campaña (`vistas/campanas.js` y `vistas/campanas/`)

- La lista y Crear campaña, con el brief v2 (`BRIEF` y `pintarBrief`) y la pestaña Calendario.
- `campanas.js` es el archivo de entrada (los exports de siempre y `montarCampanas`); cada parte, en `vistas/campanas/`:
  - `lista.js`: la lista de campañas (`pintarCamps`). Cada una con la palabra de su estado (`estadoEnLista` y
    `ESTADO_LBL` de `calculo/campanas.js`, S117 UX-13: la misma del Home, su vista y el calendario) y sus fechas con
    `fechaTxt` (UX-14). Los grupos de los filtros y de la cuenta de arriba (`estadoCamp`: 'activa', 'fin', 'pool')
    se llaman "Sin terminar" y "Terminadas" (`FILTROS_LISTA`, `resumenLista`; los KPI del Home, `KPIS_LBL`).
  - `brief.js`: el brief, el paso 1 (`BRIEF`, `avisarBrief`, `extraDeBrief`), y editar una campaña ya creada
    (`editarBriefDeCampana`, `terminarEdicion`, `guardarEdicion`). `CREAR` guarda lo que comparten las partes
    (`briefPintado`, `desdeSolo`, `editando`). **COD-6 (S117):** `leerBrief()` lee y valida el brief en un solo lugar
    para crear y para editar (el nombre, obligatorio en los dos; las fechas; una plataforma; Qué sí / Qué no; las
    cuentas de la marca; las variantes) y devuelve los valores o el primer error con su campo; `avisarDelBrief` lo
    muestra con `avisarBrief`, que pasa por `avisarCampo` (`ui/aviso-campo.js`: `aria-invalid`, `aria-describedby` y
    el foco).
  - `invitados.js`: el paso 1 en pantalla (chips, keywords, filtros), las sugerencias (`pintarSug`), los invitados
    (`SEL`, `INV`, `agregarInvitado`, `pintarSel`) y el pie (`pintarPieCamp`).
  - `pegar-lista.js`: pegar una lista de cuentas (`pegarHandles`, `clicEnPegaRes`).
  - `crear.js`: `proyectar`, "Calcular proyección" (`armarProyeccion`), "Crear campaña" (`crearCampana`, que pone en
    marcha con `crearYPonerEnMarcha`) y el brief copiable (`briefDeCampana`). `crearCampana` revisa primero el brief
    (`leerBrief`) y después que haya invitados: sin ninguno, `#invitarAviso` (`role="alert"`, arriba del paso 2,
    `#pasoInvitar`) lo dice y el foco va a "Pega una lista de cuentas" (S117, UX-16; se va en `pintarSel`).
- El código de una campaña nueva: `slugCamp(cliente) + '-' + slugCamp(nombre)` (`calculo/brief.js`). La personalidad
  del paso 2 ofrece las etiquetas en uso, `personalidadesEnUso(T.pers)` (`calculo/invitados.js`).
- `calculo/brief.js` (S36): `PLATAFORMAS`, `FORMATOS`, `validarFechas`, `normKeyword`, `agregarKeyword`,
  `keywordsUsadas`, `extraBrief`. Lo que no es columna va a `campanas.extra`.
- En el brief también: variantes (`cVar`) y aprobación (`cAprob`) de S95, y "Cuentas de la marca" (`#cMarca`) de S94.
- `calculo/campanas.js` (S31): `estadoPropio` y `campanasDe`. El grupo de una campaña en la lista (sin terminar,
  terminada o pool) sale de `estadoCamp` (`estado.js`); su palabra, de `estadoEnLista`/`ESTADO_LBL` (S117).

### La proyección

- `calculo/proyeccion.js`: `proyectar`, `alcanceEsperado`, `segFactor`; acepta `redes[]` (S36). `alcanceEsperado` y
  `proyectar` usan el alcance del tamaño de cada persona. `hayBench`: si el benchmark trae campaña base y publicaciones,
  para el pie de Crear campaña.
- `vistas/proyeccion-textos.js`: `notaComoSeCalcula`, `msgsProyectar`, `pieProyeccion`, `valorUsado`, `marcaAjuste`. Los
  textos de Crear campaña que explican la proyección (la nota "Cómo se calcula", los mensajes del cargador y el pie)
  citan los valores de Ajustes que usa el cálculo (`CFG`), no el benchmark `B`; si uno difiere del medido (`CFG_DEF`)
  agregan "(ajustado por el equipo; medido: X)" y las medianas van aparte.
- Las fórmulas editables (`vistas/formulas.js`, `FORM_DEF`, `FORM`, `formCalc`) las usa Crear campaña al entrar; Ajustes
  las edita ([analitica-y-reportes.md](analitica-y-reportes.md)).

### La referencia de alcance por tamaño

- El alcance por pieza medido vale para todos los tamaños; un admin lo ajusta por tamaño y se guarda en
  `config_equipo.cfg.ref_tramo` (`{Macro: {imp_seg_INSTA: 0.08}}`, solo lo ajustado; sin migración: `cfg` es jsonb).
  `estado.js` deja `CFG.ref_tramo` y `cfgGuardar` no lo borra.
- `calculo/referencia.js`: `alcancePorPieza(red, tramo, cfg)` (el ajustado o, si no hay, el general de `CFG`),
  `refTramoDe` (sanea lo guardado: tamaños y redes conocidos, `REF_RANGO`), `tramosMedidos(M.eficiencia)`,
  `origenReferencia` (`'medida'`, `'prestada'`, `'ajustes'` o `'tramo'`), `refDeCampos` (los campos de Ajustes),
  `tramoDePersona`.
- `vistas/referencia.js`: `referenciaDe(gente, {paraCliente})` y `notaReferencia`, la línea "Referencia de alcance: …"
  de `lineaReferencia` (en `proyeccion-textos.js`) con `B`, `M.eficiencia`, `CFG` y `CFG_DEF`.
  - Va bajo los KPI y en el pie de Crear campaña, en el brief copiable, en la nota de Comparar y en la propuesta de
    scouting (ahí con "la agencia" y sin mandar a Ajustes).
- Ajustes y fórmulas trae "Alcance por pieza según tamaño" en `mas/configuracion.js` (`pintarRefTramo`), con el mismo
  "Guardar y aplicar".

## La vista de una campaña (`vistas/campana.js` y `vistas/campana/`, S38)

- La vista tipo Lefty y "Armando tu campaña…". Pinta la sección Publicaciones de `publicaciones.js` (S56).
- `campana.js` es el archivo de entrada: abrir la campaña (`abrirCampanaVista`, `abrirSiTieneVista`, `campanaVista`),
  los exports de siempre y `montarCampana` (las secciones y las `data-accion` `cv-…`). Cada parte, en `vistas/campana/`:
  - `estado.js`: `EN_VISTA` (la campaña a la vista y lo que tiene abierto: `id`, `aviso`, `confirmar`, `quitar`,
    `quitarMotivo`), `creadoresDe`, `campanaActual`, las filas guardándose (`GUARDANDO`, `VERSIONES`) y `cuentasLefty`.
  - `pintar.js`: `pintarCampana` (cabecera, cifras, tabla o tablero, tareas) y `repintarCifras`.
  - `acciones-creadores.js`: cambiar el estado (`ponerEstado`, `estadoConAviso`) y quitar de la campaña.
  - `gestion.js`: archivar, cerrar y reabrir (`cerrarCampanaConAviso`) y marcar una tarea.
  - `armando.js`: "Armando tu campaña…" (`ponerEnMarcha`).
- Cabecera: Recordarme, Historial (`#cvHistIr` "Historial (N)", `cuentaDe`), Responsables (`#cvResp`).
- `estadoConAviso`: cambiar el estado de un creador (el `ponerEstado` del selector de la tabla).
- **Cerrar** una campaña armada en el Radar: a mano con `campanas.extra.cerrada` (detalle en
  `docs/historia/historia-por-slice.md`, "Cerrar campaña en B").
- `calculo/seguimiento.js` (S38):
  - `estadoDe`, `cifrasCampana`, `piezasTxt`, `pasosIniciales`: el estado de cada creador y las cifras de la campaña.
  - Los estados (`ESTADOS`/`ESTADO_LBL`), con el cuarto, `rechazo` ("No aceptó", `noAcepto`): no cuenta en `invitados`,
    `aceptaron` ni `comprometidas` y va en `rechazaron` (`rechazosTxt`: "2 no aceptaron"); lo medido de su fila sí suma.
  - `motivoNoQuitar(camp, {p, h})`: null, `'importada'` o `'publicaciones'`.
  - `piezasDelReporte`: las piezas del "Reporte de campaña" de Reportes, las de esa campaña y las sin campaña de su
    período, nunca las de otra.
  - `cifrasDeCampana`: la fuente común de la vista, la lista de Campañas y el panel de Clientes
    ([publicaciones-y-cruce.md](publicaciones-y-cruce.md)).
  - `cifrasCampana(filas, delPlan)` / `comprometidasPorPlan`: quien tiene plan compromete esas filas; sin plan, las de
    su fila.
  - Lote: `gruposDeLote`, `textoLoteEstado`, `textoLoteQuitar`, `textoCambiadosDespues` (S84).

## Lote en la campaña y responsable por creador (S84)

**La vista de una campaña con casillas, barra de los elegidos y quién sigue a cada creador.**

### La base

- Migración `lote_en_campana`: `campana_creadores.responsable` (uuid → `auth.users` on delete set null; índices
  `(campana_id, responsable)` y `(responsable) where not null`; trigger `campana_creadores_validar_responsable` →
  `private.validar_responsable_creador`, invoker: null o `private.es_del_equipo`, si no VR004;
  `grant update (responsable)`).
- `guardar_estado_creadores(p_campana, p_grupos jsonb, p_estado) returns jsonb`: grupos `[ids]` o `{ids, estado, si}`
  para Deshacer; atómica; VR011 si un grupo no tiene filas, VR010 sobre 500. Devuelve `[{ids, antes, previos}]` de los
  que cambiaron; `previos` es el estado guardado de cada fila (null si no tenía) y un grupo de Deshacer con `previos`
  vuelve a "sin estado guardado".
- `asignar_creadores(p_campana, p_personas, p_user, p_revisar, p_era)`: devuelve `(persona_id, antes)`; con `p_revisar`
  solo las que siguen con `p_era`; VR004; VR010 sobre 2000 ids.
- Las dos son invoker con la RLS de S81. El historial de S85 anota `responsable`. El importador no la toca (test en
  `importador/cargar.test.js`).
- pgTAP `24_lote_en_campana.test.sql`.

### La app

- La carga pide `responsable`; el adaptador la deja como `h.resp`.
- `datos/trabajo.js`: `guardarEstadoCreadores` / `asignarCreadores` (relectura de a 100 con `alDia`).
- `calculo/responsables.js`: `responsableDeCreador`, `soloMios`, `inicialesDe`, `textoLoteAsignar`, `textoAsignarUno`,
  `creadorAsignado`, `textoCreadoresAsignados`, `SIN_RESPONSABLE`.
- `vistas/campana-lote.js` (`montarLoteCampana(ctx, {contenedor, barra})`):
  - la selección sobre `#cvCuerpo` (las teclas solo con el foco en `#cvCreadores` o fuera de la vista);
  - la barra `#cvLoteBarra` con los paneles propios de `vistas/lote.js` (`paneles`: `estado` con `botones` —un clic por
    estado— y `asignar` con combobox de `equipo_asignable` + "Sin responsable");
  - `propias` con `oculta`: Quitar de la campaña solo en las del Radar, uno por uno con `quitar_creador`, y Copiar
    cuentas; el resultado puede traer `boton` para el aviso ("Cambiar a «No aceptó»");
  - la celda Responsable (iniciales con el `<select>` encima, transparente) y "Elegir todos" / "Solo los míos";
  - `deshacerEstado`: el Deshacer de "Cambiar estado a…" manda los `previos`;
  - `devolverLote`, el Deshacer de "Quitar" en lote: si la red falla con algunos, sigue con el resto y los que no
    volvieron quedan en una entrada nueva de Deshacer con su aviso (`textosNoVolvieron` de `calculo/seguimiento.js`;
    S117, BUG-5: antes la entrada se gastaba con "1 no volvió."); si no vuelve ninguno, el error va al indicador;
  - `moverLote` y el orden de la selección con `idsPorColumna` en el tablero.
- En vivo: `creadorAsignado` junta por campaña "Te asignaron N creadores en «X»".
- E2E `pruebas/s84-lote-en-la-campana.spec.mjs`.

## Tablero de la campaña (S93)

**La campaña como columnas por estado; sin migración.**

- `calculo/tablero.js`:
  - `columnasTablero(creadores, {plan, hoy})`: una columna por `ESTADOS`, con
    `{pid, usuario, red, tarifa, canje, proximaFecha, fechaTipo, vencida, responsable, formulario}`. La tarifa sale de
    `contacto.tarifa`, si no el canje de `extra.canje`. La fecha es la primera pieza comprometida pendiente (`vencida`
    si pasó) o la última publicada del plan o de `top_posts` de esa campaña.
  - `idsPorColumna` (el orden de la selección en el tablero), `destinoPorTecla` (← → Inicio Fin, sin dar la vuelta),
    `textoMovido`, `textoLevantada`, `textoSobre`, `textoCancelado`, `modoCampana`.
- `vistas/tablero.js`:
  - el selector Tabla \| Tablero (`role="radiogroup"`, `store` `radar_campana_vista`);
  - `tableroHTML` (`#cvTablero` con `#tbAyuda`, `#tbVivo` `aria-live="assertive"` y `#tbCols`, lo único que se repinta:
    `repintarTablero`);
  - roving tabindex por columna (la tarjeta con foco y sus controles entran con Tab);
  - el teclado en captura sobre `#cvCuerpo` (antes que la selección: Esc con una levantada la cancela);
  - arrastrar con eventos de puntero (mouse desde la tarjeta, dedo desde el asa `.tb-asa` con `touch-action:none`; un
    clon `.tb-fantasma` fijo y la columna `.destino`; autodesplazamiento cerca del borde);
  - "Mover a…" por tarjeta (menú dentro de la tarjeta: la columna tiene su propio desplazamiento).
- Mover una se guarda con `estadoConAviso` de `vistas/campana/acciones-creadores.js` (el mismo `ponerEstado` del
  selector; con el tablero a la vista, `poner` repinta las columnas). Una elegida junto con otras, con `moverLote` de
  `vistas/campana-lote.js` (`guardar_estado_creadores`, una entrada de Deshacer).
- `campana-lote.js` ordena la selección con `idsPorColumna` y llama "Mover a…" a "Cambiar estado a…" en el tablero.
- CSS `estilos/pantallas/tablero.css` (a 720 px o menos, `scroll-snap` de lado y la cabecera de cada columna `sticky`
  dentro de su desplazamiento).
- Tests `calculo/tablero.test.js`, `vistas/tablero.test.js`, `vistas/campana-lote.test.js`; E2E
  `pruebas/s93-tablero-de-la-campana.spec.mjs`.

## Piezas comprometidas (S87)

**Cada pieza que un creador se comprometió a publicar, con fecha, y su vínculo con la publicación.**

### La tabla `piezas_plan`

- Migración `piezas_plan`. Columnas:
  - `campana_id`, `persona_id` on delete cascade;
  - `red` de `cuentas.red` o null;
  - `formato` cerrado por check a `FORMATOS` de `calculo/brief.js` (`calculo/plan.test.js` compara los dos);
  - `fecha` o null;
  - `estado` (`pendiente` \| `publicada`, más los de la aprobación de S96) con check ⇔ `pieza_id` no null;
  - `pieza_id` única → `piezas` on delete set null;
  - `orden`; `created_by`/`updated_by` con `private.firmar_cambio`.
- RLS de S81: una política por comando, `campana_id in (select private.campanas_visibles())`.
- `authenticated` no escribe `estado`: lo decide `private.estado_plan` (before insert or update), que además vincula una
  pieza nueva con una publicación libre de su campaña y revisa que `pieza_id` sea de la misma campaña (23514).
- En Realtime. pgTAP `22_piezas_plan.test.sql`.

### El vínculo con la publicación

- `private.vincular_pieza` (after insert or update of `campana_id`, `link` en `piezas`): una publicación con campaña
  cumple la pendiente de esa campaña y persona, también de una fundida (`private.familia(persona)`: las filas con la
  misma `private.clave_usuario`, por el índice `personas_clave_usuario_idx`).
- De la misma red si la tiene (una publicación sin red o con red `OTRA` sirve para cualquiera), formato compatible
  (`private.formato_de`: video, post, story, live; sin familia, cualquiera). Entre las que cumplen, primero la aprobada,
  después la por revisar (S103, C2) y recién después la fecha más cercana. Si sale de la campaña, la suelta.
- Sin security definer en el vínculo (corre con el rol de quien escribe): por eso `authenticated` y `service_role`
  tienen EXECUTE de los helpers y de `clave_usuario`.
- Historial: `private.historial_piezas_plan` (definer, como los de S85) anota `pieza` con `plan_id` y `cambio`
  `comprometida` / `fecha` / `publicada` / `pendiente`.

### La app

- `calculo/plan.js`: armar desde `piezas_por_formato` con `fechasRepartidas`, `estadoPlan`, `vencidasDe`,
  `textoEstadoPlan`, `piezasPlanDelMes`.
- `datos/plan.js`: `leerPlan`, `crearPlan`, `editarPlan`, `borrarPlan` (S103: por `quitar_piezas_plan`, devuelve los
  ids de papelera), `restaurarPlan` (su Deshacer: `restaurar_piezas_plan`) y `quitarCreadas` (S111: el Deshacer de
  armar y agregar, por `quitar_piezas_creadas`), con las filas al día en memoria.
- `T.plan` (`estado.js`; carga opcional, `TABLAS_VIVO`, en la copia local).
- `vistas/plan.js` + `pantallas/plan.css`: la sección "Piezas comprometidas" de la campaña (`#cvPlan`), con "Mover
  fechas…" sobre `crearSeleccion` de S83 y casillas propias `data-plan-sel`. `moverFechaPieza` (también desde Mi día).
  `planFuera` / `planDeVuelta` mantienen `T.plan` al día y avisan `radar:plan`.
- Los puntos del calendario de Campañas (`vistas/alertas.js`).

## Aprobación de contenido: el flujo del equipo (S96)

**Cada pieza comprometida de una campaña con `extra.aprobacion` pasa por Pendiente → Por revisar → Cambios pedidos →
Aprobada → Publicada.** El interruptor de la campaña es de S95 (`extra.aprobacion`).

### La base

- Migración `aprobacion_piezas`: `piezas_plan` suma `por_revisar`, `cambios`, `aprobada` al check de `estado`,
  `borrador_link` (http/https ≤ 500, el cliente lo escribe), `revisado_por`/`revisado_en` (los pone el trigger al pedir
  cambios o aprobar), `estado_previo` (al vincular; al desvincular vuelve a ese) y `extra` (`sin_aprobar`: se vinculó
  una publicación sin estar aprobada en una campaña con aprobación).
- `private.estado_plan` exige la marca local `radar.estado_pieza` para cambiar el estado: `authenticated` tiene UPDATE
  de la columna porque las RPC son invoker, y un UPDATE directo da VR014 `directo`.
- RPC `cambiar_estado_pieza(p_id, p_estado, p_comentario, p_interno)`: transiciones de `private.transicion_pieza`
  (`calculo/aprobacion.test.js` la compara con los botones de `accionesPosibles`); borrador y comentario obligatorios.
- RPC `volver_estado_pieza(p_id, p_desde, p_hacia, p_comentario_id)`: el Deshacer, solo si sigue en `p_desde`; borra su
  comentario.
- Las dos devuelven `{pieza, comentario}` con columnas explícitas.
- Errores VR014 con el motivo en el mensaje: `falta_borrador`, `falta_comentario`, `transicion`, `movida`, `no_existe`,
  `publicada`, `largo`, `directo`. `datos/trabajo.js` lo traduce con `motivoAprobacion`.
- Tabla `pieza_comentarios`: `campana_id` copiado por trigger para la RLS, `autor` null = cliente, `origen` equipo \|
  cliente, `interno` default true, `texto` 1–2.000, `accion` cambios \| aprobada solo desde el flujo. RLS S81 por
  campaña; insertar como uno mismo y `origen = 'equipo'`; sin UPDATE; borrar, el autor. En Realtime. Historial `pieza` /
  `comentario` (sin el texto si es interno, 140 si no).
- pgTAP `35_aprobacion_piezas.test.sql`.
- S103 (C4): cambiar `borrador_link` de una pieza `aprobada` la vuelve a `por_revisar` (lo hace `estado_plan`; queda
  en el Historial) y limpia `revisado_por` y `revisado_en` (revisión v5.1: eran el visto bueno del link de antes; el
  Deshacer la deja aprobada sin esa firma). En los otros estados, el link se cambia como siempre.
- Revisión v5.1 (migración `borrador_y_papelera`, pgTAP `41_borrador_y_papelera.test.sql`): vaciar el link de una pieza
  `por_revisar` o `aprobada` (o `publicada` desde una de esas) responde VR014 `falta_borrador`; en `pendiente` y
  `cambios` se puede. El panel (`guardarBorradorPieza`) ni lo manda: lo dice junto al campo.

### La app

- `calculo/aprobacion.js`: estados, rótulos, `accionesPosibles`, `paraElCreador`, `comentariosDe`, `hayQueReleer` (el
  panel relee sus comentarios si la pieza cambió).
- `datos/aprobacion.js`: borrador, RPC y comentarios; los comentarios no van a la carga, el panel los pide.
- `vistas/pieza.js` + `pantallas/pieza.css`: el `<dialog id="piezaPanel">` lateral (`abrirPieza(id)`): borrador,
  acciones, pestañas Con el cliente / Internos, Copiar para el creador; `pasarA` con Deshacer. S103: un borrador de
  comentario por pestaña (`BORRADOR`, P8: lo escrito en Internos nunca pasa a Con el cliente) y "Lo verá el cliente"
  junto a los botones de esa pestaña; con la pieza aprobada, "Cambiar el link la vuelve a Por revisar" bajo el link y
  `guardarBorradorPieza` avisa `borrador-a-revision`, cuyo Deshacer devuelve el link y después el estado
  (`volver_estado_pieza`).
- El chip `.pl-aprob` de `vistas/plan.js` y "Para revisar" / "Cambios pedidos" de Mi día (`itemsMiDia`: `revisar` y
  `cambios`).
- El cliente revisa sin cuenta en `/p/revision/<token>` (S97: `revision_publica` y `revisar_pieza`, "Compartir
  revisión con el cliente" en Piezas comprometidas;
  [paginas-publicas-y-formulario.md](paginas-publicas-y-formulario.md)).
- `ESQUEMA_COPIA` 8.

## Pulido de la base (revisión v5)

Migración `pulido_base_v5` (pgTAP `30_pulido_base_v5.test.sql`). Paso a paso de producción: `docs/salida-v5.md`,
"Pulido de la base".

- `guardar_estado_creadores` devuelve `previos` y Deshacer "Cambiar estado a…" (`deshacerEstado` de
  `vistas/campana-lote.js`) los manda: una fila sin estado guardado vuelve a no tenerlo (el import la puede pasar a
  Publicó).
- `quitar_agregados(campaña, ids)` (invoker, solo `authenticated`, VR010 sobre 2000) es el Deshacer de "Agregar a
  campaña…": quita solo las filas sin tocar y devuelve `(persona_id, motivo)`, con motivo `null`, `publicaciones`,
  `plan`, `formulario`, `responsable`, `estado`, `cambios` (`updated_at > created_at`), `sin_permiso` o `no_esta`.
- `esperando_cliente` cuenta respuestas de cualquier enlace de lista
  ([historial-avisos-mi-dia.md](historial-avisos-mi-dia.md)).
- La política de SELECT de `notas` esconde una borrada a quien no es su autor ni admin (Realtime: el UPDATE que la borra
  no les llega; la ficha abierta de otro la sigue mostrando hasta volver a abrirla).
- `personas_clave_usuario_idx` + `private.familia(text)` en `private.estado_plan` y `private.vincular_pieza` (si
  `private.clave_usuario` cambia, `reindex`).
- `reporte_publico` (misma forma) toma `piezas_por_formato` de `piezas_plan` en una invitación del Radar que lo tiene.
- `quitar_creador` se lleva las `piezas_plan` del creador y `quitar_de_campana(campaña, ids)` (invoker) devuelve
  `{filas, plan, papelera}` (la papelera, de S103: abajo). En la app, `quitarCreador` / `restaurarCreadores`
  ([vivo-y-guardado.md](vivo-y-guardado.md)).
- Tests: `datos/trabajo.test.js`, `vistas/campana-lote.test.js`, `vistas/lote.test.js`, `calculo/lote.test.js`,
  `calculo/seguimiento.test.js`.

## Deshacer que restaura: la papelera de piezas (S103)

**Quitar una pieza comprometida (o a un creador, que se lleva sus piezas) y Deshacer la devuelve idéntica:** mismo id,
estado, borrador, revisión, `extra` y todos sus comentarios, también los del cliente. Migración
`deshacer_que_restaura` (pgTAP `39_deshacer_que_restaura.test.sql`); producción: `docs/salida-v5.md`, "Deshacer que
restaura".

- `private.piezas_quitadas`: la fila entera (`pieza` jsonb) y sus comentarios (`comentarios` jsonb), `campana_id`,
  `quien` y `cuando`. La llena el trigger `piezas_plan_papelera` (BEFORE DELETE, `private.a_la_papelera`, definer): solo
  lo que la RLS de quien borra dejó borrar; sin sesión no guarda. Sin GRANT ni políticas: nadie de la Data API la toca,
  así que no hay cómo meter un comentario "del cliente" inventado.
- `quitar_piezas_plan(ids)` (invoker) es el "Quitar" de una pieza y devuelve `(id, papelera)`; `quitar_de_campana`
  devuelve además `papelera`. Los dos leen sus ids con `private.papelera_de` (solo lo de quien llama, en esa
  transacción).
- `restaurar_piezas_plan(papelera)` (public definer → `private.restaurar_piezas_plan`, `search_path` vacío): todo o
  nada; inserta con `overriding system value` y la marca `radar.estado_pieza = 'restaurar'`, que `estado_plan` acepta
  tal cual (no recalcula `sin_aprobar` ni `estado_previo`), `antes_pieza_comentario` deja pasar el comentario con
  acción y los dos historiales no anotan (Deshacer deja el Historial como estaba). Si su publicación ya no está libre,
  vuelve a como estaba antes de publicarse; si al volver se vincula con una publicación que llegó mientras estaba en la
  papelera, eso sí se anota ("publicada", con `sin_aprobar` si corresponde; revisión v5.1, `borrador_y_papelera`).
  Solo quien la quitó, dentro de 24 h, viendo la campaña y con su creador todavía en ella (S111, BUG-4: cualquiera de
  sus ids, `private.familia`): si no, VR015 `no_es_tuya`, `vencida`, `no_existe` o `sin_creador` (`NO_SE_DEVUELVE` de
  `datos/pedir.js` lo dice en palabras). `created_by` queda como quien la
  devuelve (lo firma la base). Devuelve las piezas con las columnas de la carga.
- pg_cron `limpiar-piezas-quitadas` (cada día 04:20 UTC) borra lo de más de 7 días.
- **Qué quita el Deshacer de "Armar las piezas comprometidas" y "Agregar pieza" (S111, BUG-1).** No usa
  `quitar_piezas_plan`: `quitar_piezas_creadas(ids)` (public definer → `private.quitar_piezas_creadas`, `search_path`
  vacío, solo `authenticated`, VR010 sobre 2000) toma las piezas con candado (`for update`) y quita solo las que siguen
  como se crearon: pendientes, sin borrador, sin comentarios y sin publicación. Devuelve `(id, motivo)`: null =
  quitada; si no, `publicada`, `revision` (por revisar, cambios pedidos o aprobada), `comentarios`, `borrador` o
  `no_esta` (ya no estaba, o quien llama no ve la campaña: ahí no quita nada). El permiso es el de la RLS de borrar
  de `piezas_plan`, revisado adentro. `quitarVarias` (`vistas/plan.js`) saca de la vista lo que salió y el aviso lo
  arma `deshacerCreadas` (`calculo/plan.js`): "Deshecho: armar 5 piezas comprometidas. Se quitaron 2. Quedan 3 piezas:
  1 publicada, 1 aprobada o en revisión y 1 con comentarios."; si no salió ninguna, "No se pudo deshacer: … Queda la
  pieza aprobada o en revisión." No hay Deshacer del Deshacer. Lo quitado igual pasa por la papelera (el trigger).
  pgTAP `43_borrador_visto.test.sql`.
- La app: `borrarPlan` / `restaurarPlan` (`datos/plan.js`) en "Quitar" de `vistas/plan.js`; `restaurarCreadores`
  (`datos/trabajo.js`) devuelve las piezas por `restaurarPiezasPlan` (sin papelera o si falla, `planFalto`: el creador
  vuelve y se dice). Los comentarios no van a la carga: el panel de la pieza los relee al abrirse.
