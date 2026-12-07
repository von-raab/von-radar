# Historia por slice del Radar

Lo que `CLAUDE.md` contaba slice por slice (S30…S82, los bugs #N y los arreglos de noviembre de 2026), movido
tal cual el 2026-11-18. Cuenta cómo se llegó al código de hoy y el detalle de cada pantalla de B; lo vigente está
en `CLAUDE.md` y el detalle por archivo en `docs/arquitectura/` (un archivo por área, solo el presente). Lo
histórico que traía el antiguo detalle por archivo está en "Archivos y base, slice por slice".

## La prueba A/B y lo que agregó cada slice en B

- **2026-11-19 · el diseño clásico (A) se retiró** (decisión del usuario: nadie lo usaba). Se fueron `esB()` y todas
  sus ramas, `aplicarDiseno`/`disenoGuardado`/`elegirDiseno`, el evento `radar:diseno` (cambiar A ↔ B sin recargar,
  S30), el puente `elegirDiseno` y `cambiarDiseno`/`enB` de los E2E, los tests "en A", el tablero de pasos de Crear
  campaña, el "Red", la ciudad en select y "Audiencia mujeres mínima" de A, el banner de flechas de demostración y el
  CSS que solo usaban (`.fcab`, `.fbola`, `.fpaso`, `.demochip`…). `index.html` trae `data-diseno="b"` fijo, así el CSS
  de B no cambió; `limpiarDisenoViejo` borra `radar_diseno_clasico` y `radar_diseno`. B se ve igual: las capturas de
  las 15 vistas contra `origin/v5` (1280 y 390 px, claro y oscuro, con una base de mentira) salieron idénticas. Lo de
  abajo es la historia.
- **Prueba A/B del diseño:** A es el Radar de siempre y no se toca para la prueba (`docs/historia/PRD-v2-opcion-b.md` §2). B
  vive en `src/estilos/b/`, con cada selector bajo `:root[data-diseno="b"]` y los tokens `--b-*`. Lo que se agregue al
  HTML o al JS se tiene que ver bien en las dos versiones. **B es la versión por defecto desde S60** (decisión P1 del
  PRD v4) **y, desde el 2026-11-16, la única para las personas** (decisión del usuario): lo que se publica abre siempre
  B y borra `radar_diseno_clasico` (un navegador que había quedado en A vuelve solo); A ("Diseño clásico") existe solo en
  el build de pruebas, con `radar_diseno_clasico = '1'`, para los E2E de siempre. Ya no hay selector A | B ni el
  interruptor "Diseño clásico" de Ajustes. El código de A (su CSS y las ramas `esB()`) sigue: borrarlo es otro trabajo.
  `pruebas/diseno-ab.spec.mjs` revisa que no haya interruptor y que ninguna vista de B se desborde;
  `pruebas/s60-b-por-defecto.spec.mjs`, que una visita nueva abre B y, contra `dist/` con `vite preview`, que lo
  publicado abre B aunque el navegador tenga guardado `'1'` (y la borra). **Cómo se agrega algo solo para B (desde S30):**
  - En CSS, bajo `:root[data-diseno="b"]` en el archivo de su área en `src/estilos/b/`. HTML fijo que es solo de B va
    con `hidden` en `index.html` y lo muestra ese CSS (como `#bSecciones`).
  - En JS, con `esB()` de `src/ui/version.js` en la función que **pinta** (`pintarHome`, `render`, `abrir`…), no en el
    `montar…()`: al cambiar A ↔ B, `aplicarDiseno` despacha `radar:diseno` y `main.js` vuelve a pintar la vista
    visible con `irA(vistaActual)` (Creadores con `render()`), reabre la ficha con el mismo creador
    (`abrir(id, {repintar: true})`) y conserva el scroll. Lo que decida `esB()` en un `montar…()` o se guarde en el
    DOM una sola vez no cambia al cambiar de versión. `VERSION` ('1.0') es lo que se muestra en la app.
  - Cada slice de la v2 agrega sus E2E en `pruebas/` corriendo en B (`localStorage.radar_diseno_clasico = '0'` antes de
    `abrirRadar`), y los E2E existentes, que corren en A, siguen en verde: desde S60 `abrirRadar` fija
    `radar_diseno_clasico = '1'` si el test no lo fijó (la respeta solo el build de pruebas, `dist-test/`, que es el que
    sirve el webServer; un spec que levanta su propio `vite preview` de `dist/` corre siempre en B). Para cambiar de
    versión a mitad de un test, `cambiarDiseno(page, d)` (`radar.mjs`, llama a `window.__radar.elegirDiseno`; si ya está
    en esa versión no hace nada). `pruebas/s30-cimientos-v2.spec.mjs` prueba el cambio A ↔ B.
  - Ojo con `[hidden]`: `radar.css` lo pone en `display:none!important`, así que el CSS de B que muestra HTML fijo
    de B lo pisa también con `!important` (`#hMas[hidden]`, `.preg[hidden]`, como ya hacía `#bSecciones`).
  - **Home en B (S31):** el título "Home" y "Versión 1.0" (`VERSION`), sin flechas de demostración, "Tus campañas"
    (`campanas.created_by = YO.id` o, desde S81, donde es responsable, con la marca "Te asignaron"; el estado por fechas sale de `calculo/campanas.js`) y el "+" de la cabecera
    (Nueva campaña, Nueva propuesta, Agregar creador: `data-accion="mas-…"`). "Dónde rinde mejor cada seguidor" es
    `rendimientoHTML()` de `home.js`: en A sigue en el Home y en B es la pestaña Rendimiento de Estadística
    (`EST_MODO = 'rendimiento'`; al volver a A, `pintarEst` pasa a la primera pregunta).
  - **Crear campaña en B (S36):** el brief pide plataformas y formatos (chips), fecha de inicio y de término
    (obligatorias; `#cDesde/#cHasta`, hidden en A) y keywords (chips con sugerencias), con el estado en `BRIEF`
    (`vistas/campanas.js`) y lo puro en `calculo/brief.js`. Lo que no es columna va a `campanas.extra`
    (`plataformas[]`, `formatos[]`, `keywords[]`) y el adaptador lo vuelca en la campaña. El select de ciudad y el
    campo de keywords son `combobox()` de `ui/combobox.js`.
  - **Alertas y calendario en B (S32):** `#hAlertas` arriba del Home (hidden en A) trae la alerta más urgente y
    "N alertas", desplegable con "Abrir campaña" y "Marcar como hecho" en los pasos manuales; lo pinta
    `pintarAlertas()` (`vistas/alertas.js`) al principio de `pintarHome`. En Campañas, `#cpsPestanas` (Lista |
    Calendario) y `#cpsCalendario` (hidden en A): `pintarCamps` llama al final a `pintarCalendarioCamps()`, que pone
    `data-modo` en `#vCamps` y arma el mes con una grilla CSS propia (`b/campanas.css`), hoy marcado y las campañas
    con alerta en rojo. Las reglas (≤ 3 días para empieza/termina, vencida sin cerrar, paso vencido sin marcar) están
    en `calculo/alertas.js`; "hoy" es `hoyISO()`. Los pasos (`campana_pasos`) se leen aparte de la carga inicial, y
    si la lectura falla el Home sigue sin alertas de pasos.
  - **Cerrar campaña en B (2026-11-18):** una campaña armada en el Radar se cierra a mano con `campanas.extra.cerrada`
    (true; **Reabrir** la deja en false), sin migración: es el `cerrada` que `estaCerrada` de `calculo/alertas.js` ya
    leía (el adaptador sube `extra` a la campaña). Se guarda con `editarCampana(id, {extra: {cerrada}}, version)` (junta
    `extra`, exige la versión; el permiso es la RLS de editar de S81). `cerrarCampanaConAviso(id, cerrar)` de
    `vistas/campana.js` (aviso "Campaña cerrada"/"Campaña reabierta" con Deshacer, `queCerrar`; un doble toque guarda una
    vez) la llaman `#cvCerrar`/`#cvReabrir` (nota `#cvCerradaNota`) y el botón `data-accion="alerta-cerrar"` de la alerta
    "sigue sin cerrar" del banner (`ofreceCerrar` de `calculo/alertas.js`; el foco vuelve a `.hal-cab`). Solo las de
    `origen === 'radar'` no archivadas (`sePuedeCerrar` de `calculo/campanas.js`): las del export se cierran solas con
    `piezas` y el importador pisa su `extra`. Cerrada a mano (`cerradaAMano`): sin ninguna alerta (tampoco
    termina/empieza ni sus pasos), `estadoPropio` → `'cerrada'` ("Cerrada": vista, Tus campañas, calendario en gris, sin
    rojo) y `estadoCamp` → `'fin'`. Sigue en el Home, Clientes y Reportes (no es archivar). E2E
    `pruebas/cerrar-campana.spec.mjs`.

  - **La campaña tipo Lefty en B (S38):** en B, **Crear campaña** ya no pinta el tablero de pasos en `#flujo`:
    `ponerEnMarchaB` (`vistas/campanas.js`) guarda la campaña, sus invitados (`campana_creadores`) y dos tareas a
    mano con fecha (`crearPasos` con `pasosIniciales`: seguimiento en Lefty y despacho; `sumarPasos` las deja en
    las alertas de S32) mientras `#armando` muestra "Armando tu campaña…" (`ponerEnMarcha`, `vistas/campana.js`;
    dura lo que el guardado y al menos 1,4 s, sin mínimo con `prefers-reduced-motion`), y después abre la vista
    `#vCampana` (`irA('campana')`, `abrirCampanaVista(id)`): cabecera, cifras (`#cvCifras`), la tabla de creadores
    con su estado editable (`select[data-estado]`, guardado con `guardarEstadoCreador`; desde el 2026-11-17 con
    **No aceptó**: la fila `tr.rechazo` queda en gris, fuera de Invitados, de las cuentas para Lefty (`cuentasLefty`) y
    del brief copiable, y las cifras dicen `.cv-rech` "N no aceptaron"; el Deshacer de un estado devuelve false si otro
    lo cambió después) y, en las armadas en el Radar, **Quitar** (`[data-accion="cv-quitar"]`, confirmación `#cvQuitar`
    en una fila `tr.cv-qconf` debajo, `QUITAR`; con publicaciones dice por qué no y ofrece "Cambiar a «No aceptó»";
    aviso `quitar-de-campana` con Deshacer = `restaurarCreadores`; E2E `pruebas/no-acepto-y-quitar.spec.mjs`) y las tareas a mano
    (`#cvTareas`, se repinta con el evento `radar:pasos`). Los creadores salen de `p.hist` (por nombre de la
    campaña); los recién invitados entran a `p.hist` en memoria. En B, la lista de Campañas abre esta vista; en A
    abre el reporte como siempre, y si se cambia a A estando en `#vCampana` se vuelve a la lista. El código de la
    campaña queda en `#cvCod` y el brief copiable en `#cvBrief` (los E2E de B los usan en vez de `#flujo .cod` y
    `#fCopyB`, que siguen siendo de A).
  - **Buscador global en B (S41):** Ctrl/⌘ + K o `#bPaleta` ("Buscar…", primero en la barra lateral) abren
    `#paleta`, un `<dialog>` modal (`ui/paleta.js`, `montarPaleta`): creadores, campañas (solo tipo `campana`, abren
    `abrirCampanaVista`), propuestas (Scouting con `scAbrirPropuesta`) y vistas o acciones (`vistasPaleta` en
    `main.js`, que también decide qué abre cada resultado). Lo puro (`indicePaleta`, `buscarPaleta`, `resaltar`,
    `TOPES` por grupo) está en `calculo/paleta.js`; la normalización (`sinAc`) llega por parámetro. En A el atajo
    no hace nada. E2E: `pruebas/s41-buscador-global.spec.mjs`.
  - **Ayuda, tutorial y textos (S66):** en B, `#bAyuda` ("Atajos y ayuda", en el pie de la barra; oculto bajo 700 px),
    `#bAyudaM` (S75: el mismo en el menú Más, junto a "Tutorial guiado"; en el celular es la única entrada) o la tecla
    `?` fuera de un campo abren `#ayuda`, un `<dialog>` modal (`ui/ayuda.js`, `montarAyuda` devuelve su `abrir`,
    `MANUAL_URL`): los atajos (Ctrl/⌘ K, `/`, Ctrl/⌘ \\, `?`, Esc), el enlace al manual (`/manual.html` desde S75) y
    "Ver el tutorial guiado". El recorrido de Kal.AI en B es `TUT_B` (8 pasos, `kalai.js` elige con `esB()` al pintar); en A
    sigue `TUT`. Importar/Exportar del menú van bajo "Migración desde la versión sin login", solo admin. Un error de
    guardado sin causa conocida es `errorGenerico(codigo)` de `datos/trabajo.js` (`generico: true`): "No se guardó X.
    Vuelve a intentar; si sigue pasando, avísale a un admin (código N)". Revocar un enlace confirma con
    `confirmarRevocar(tipo)` (`calculo/enlaces.js`). `src/textos.test.js` falla si un texto de pantalla vuelve a decir
    que el trabajo se guarda en el navegador (desde S75 revisa también `arranque.js`, `src/publico/` y `src/datos/`). E2E: `pruebas/s66-textos-ayuda-tutorial.spec.mjs`.
  - **Kal.AI y el duelo, en B y en el celular (2026-11-18):** las respuestas de uso de Kal.AI (`PREG`, `t:'uso'`)
    salen del manual: el menú está a la izquierda (abajo en el celular; Despacho y Auditoría, en Más), "Vista lista",
    el duelo decide por seguidor y se limpia con "Limpiar", Crear campaña tiene sus cuatro pasos reales y los
    resultados entran por Publicaciones. `src/textos.test.js` falla si vuelven "barra de arriba", "Ver como lista" o
    "panel de abajo" (`VIEJOS`); `vistas/kalai-preguntas.test.js` revisa cada respuesta. **En táctil**
    (`(hover:none) and (pointer:coarse)`, decidido en JS al pintar) el recorrido usa `titTactil`/`txtTactil` de cada
    paso (`textoPaso`, pura: el paso del buscador habla de "la lupa de arriba", sin ⌘ K, `/` ni `?`) y `#ayuda` suma
    arriba de `.ay-atajos` una `p.ay-nota[data-nota-tactil]` ("Los atajos son para el teclado; en el celular usa la
    lupa de arriba y el menú Más/Mi cuenta", con `nombreMenu()`); la lista no se esconde (un iPad con teclado también
    da hover:none). El veredicto del duelo es `veredictoDuelo` (pura, `vistas/duelo.test.js`): "los dos" o "los tres"
    según cuántos son, "No hay indicadores de rendimiento con dato para comparar" si ninguno tiene ganador, y el
    "×N más alcance por cada mil seguidores" solo cuando es más. E2E: `pruebas/kalai-celular.spec.mjs`.
  - **Textos y palabras (2026-11-17):** **una palabra por concepto** en lo que ve la persona: "contraseña" (nunca
    "clave" por la contraseña; la "clave de configuración" de la app de códigos es otra cosa), "usuario" (el error del
    login es "El usuario o la contraseña no coinciden.", como el campo "Usuario o correo") y "aparato" para el
    computador o teléfono ("Mantener mi sesión iniciada en este aparato": "equipo" es el rol y el grupo de trabajo).
    Vale también para los mensajes de `admin-usuarios` y el manual. `src/textos.test.js` lo revisa (`MEZCLADAS`, con
    `src/calculo/` y la función) y además que no vuelvan textos viejos o de prototipo (`VIEJOS`: "ejemplo funcional",
    "es lo que sigue", "las de todo el equipo", "fase 4", la nota "mid… mega"…) y que "Publica la primera" (noticias)
    vaya en `data-solo-admin`. **Todo campo tiene nombre** (`<label for>`, uno que lo envuelve o `aria-label`):
    `src/controles.test.js` revisa `index.html` y el selector de Reportes. "Vista lista" (`#bLista`) nace con `oculto`
    (el Home abre sin `mostrarVista`; `src/cabecera.test.js`). E2E: `pruebas/uso-textos-y-filtros.spec.mjs`.
  - **Acciones en lote en B (S43):** en la vista de lista de Creadores, `td.lsel` (casilla por fila) y `#loteTodos`
    (la página; su `th.lsel` va `hidden` en A). Con alguien elegido, `#loteBarra`: Agregar a campaña… (lee
    `leerCampanaCreadores` y agrega solo los nuevos con `crearCampanaCreadores`), Agregar a propuesta… (`leerPropuesta`
    + `guardarPropuesta` con esa versión; `scSiAbiertaRecargar` si está abierta en Scouting), Exportar a Excel (sin
    `contacto`) y Quitar selección. La selección (`LOTE`) sobrevive al paginar y se limpia con aviso (`#loteAviso`) si
    cambia `claveFiltros(F)` (S83 lo cambió por `montarSeleccion`; `claveFiltros` se borró en la auditoría de la v5).
    Lo puro en `calculo/lote.js`. E2E: `pruebas/s43-acciones-en-lote.spec.mjs`.
  - **Cargas sin espera en B (S44):** lo que se lee aparte (las tareas a mano del banner y de `#cvTareas`, Eficiencia,
    el uso de Auditoría, los filtros guardados) pinta su diseño final con barras grises planas (`ui/esqueleto.js`:
    `esqTabla`, `esqCifras`, `esqueleto` con `data-esqueleto` y `aria-busy`) y, si falla, `errorBloque` (frase con
    "Última vez bien" de `marcarBien` y "Reintentar") dentro del bloque. `avisar(texto, {deshacer})` de `ui/avisos.js`
    (`#avisos`, `role="status"`, `.aviso-b`; en A no hace nada) confirma acciones y, donde `admiteDeshacer` lo permite
    (el inventario está en `ACCIONES_DESHACER`, con lo que no se deshace y por qué), revierte con el mismo guardado.
    Lo puro (cola, 5 s, pausa) en `calculo/avisos.js`; `duracionAvisos(ms)` solo para los E2E.
    E2E: `pruebas/s44-cargas-sin-espera.spec.mjs`. **Bug #24 (teclado):** Ctrl/⌘ Z fuera de un campo de texto y sin un
    `dialog` abierto deshace lo último que se puede deshacer (desde el 2026-11-17, lo último del historial: ver
    "Deshacer siempre a la vista"; el botón del aviso lleva `aria-keyshortcuts`
    y el atajo está en el "?"), y después de un botón del aviso el foco vuelve a donde se hizo la acción: el mismo
    elemento, el que lo reemplazó al repintar (`selectorDeHuella`: mismo id o mismos `data-*`) o lo primero enfocable
    del contenedor con id más cercano; la huella es la del último elemento con foco (`focusin`), porque al avisar la
    acción ya pudo repintar su botón. Un "Deshacer" que llega tarde actúa sobre lo de origen, no sobre lo abierto
    ahora (bug #15: Scouting guarda directo en la propuesta de origen con `scDevolverA`; Publicaciones marca "Publicó"
    con `marcarPublico(cid, pid)` en la campaña donde se guardó). E2E: `pruebas/bugs-deshacer-con-teclado.spec.mjs`.
  - **Deshacer siempre a la vista (2026-11-17, solo en B, todos los roles):** todo `avisar(texto, {deshacer, que?})`
    entra además al historial de la sesión (`crearDeshacedor` de `calculo/deshacer.js`: 20 como mucho —`TOPE_DESHACER`—,
    solo en memoria de la pestaña; se pierde al recargar, y salir, el cierre por inactividad y la sesión vencida
    recargan; `vaciarDeshacer` al pasar a A). **La API de `avisar` no cambia**; `que` es cómo se nombra en el botón
    ("estado de @ana a Aceptó"): sin él, `queDeAviso(texto)` ("Filtro borrado: X" → "filtro borrado (X)"). El botón
    `#bDeshacer` (`ui/deshacer.js`, `montarBotonDeshacer`, `pintarBotonDeshacer`) va junto a "Buscar…": en escritorio en
    la tercera columna de la fila del buscador (alineado con "Ocultar el menú"; plegada, debajo de la lupa) y bajo 1100
    px en la fila de arriba, junto a la lupa. Usa `aria-disabled` (no `disabled`: no pierde el foco) cuando no hay
    nada, `aria-busy` mientras deshace, `aria-keyshortcuts` y un nombre (= tooltip) de `estadoBotonDeshacer`:
    "Deshacer: … · ⌘Z" / "Ctrl+Z", "Deshaciendo: …", "Deshacer: nada por ahora". Ctrl/⌘ Z (`esAtajoDeshacer`: fuera de
    un campo de texto y sin `dialog[open]`) y el botón deshacen la más nueva; el "Deshacer" de un aviso, la suya. Una a
    la vez: la entrada sale al empezar, salga bien o no; el resultado es otro aviso ("Deshecho: …" o "No se pudo
    deshacer: … <motivo>", 8 s, `DURACION_NO_DESHECHO`) en la caja `role="status"`. **La función de deshacer** devuelve
    true/nada (se deshizo), false o `{ok: false, motivo}`; sin motivo propio se usa el del guardado que falló mientras
    deshacía (`fallasDeGuardado` de `ui/guardado.js`) o `MOTIVO_SIN_DATOS`. **Antes de revertir algo que otro pudo
    cambiar, se revisa** con la misma verificación que al guardar: la versión de la propuesta (`quitarDePropuesta` de
    `creadores.js` con `restarSeleccion`; `scSacarDe`/`scDevolverA` de Scouting), el historial de ediciones
    (`volverEdicion` de `alta-editor.js`: `leerEdiciones` + `vigentesDe`/`cambiadosDesde` de `calculo/ediciones.js`) o la
    marca de hecho de una tarea (`desmarcarPaso(id, hecho_at)`; `desmarcarTarea` de `vistas/alertas.js`, la usan el
    banner y, desde el 2026-11-17, las tareas de la vista de campaña; desmarcar no se deshace). Lo que se deshace y lo que no está en
    `ACCIONES_DESHACER`. Los nombres de la vista de campaña son puros y con test: `queCambioEstado` ("estado de @ana a
    No aceptó") y `queQuitarCreador` (`calculo/seguimiento.js`), `queArchivar` (`calculo/campanas.js`) y
    `queTareaHecha` (`calculo/alertas.js`, también la del banner). **"Borrar todo lo editado" en B** (`#edBorrar`): abre en el editor `#edBorrarConf`
    (`role="alertdialog"`, `textoBorrarCorrecciones`: cuántas y cuáles, "Borrar N correcciones" / "Cancelar"), ya no
    recarga (`ponerEdicion`: `aplicarEdit` vuelve a la base, la foto de antes de S21 sale y vuelve con las ediciones,
    `invalidarFitER` si cambió seg o ER) y su aviso se deshace; en A sigue como antes. Al guardar una edición, el
    aviso trae "Deshacer" si tocó solo campos (la foto y las redes no se deshacen). Para que el botón quepa en el
    celular, bajo 700 px la marca queda en el sello "VR", Kal.AI en su carita y "Guardando…"/"Guardado" en un punto
    (los errores siguen con su frase). Para los E2E: `entradasDeshacer()` y `deshacerUltimo()` por el puente. Tests:
    `calculo/deshacer.test.js`, `calculo/ediciones.test.js`, `ui/deshacer.test.js`; E2E
    `pruebas/deshacer-siempre-a-la-vista.spec.mjs` (filtros con nombre único; `sintetica_38`, `_49` y `_50`).
  - **Cambios en vivo en B (S47):** con Supabase Realtime ("Postgres Changes") sobre `campanas`,
    `campana_creadores`, `campana_pasos`, `propuestas` y, desde S81, `responsables` (publicación `supabase_realtime`, migración
    `realtime_v2`; la RLS de SELECT decide qué filas le llegan a cada uno; sin `replica identity full`: un DELETE
    trae solo la clave). `datos/vivo.js` abre un canal (`escucharCambios`, `dejarDeEscuchar`; reconecta solo tras
    un corte y relee esas tablas al volver); `vistas/vivo.js` (`montarVivo`, `sincronizarVivo`: solo en B, se
    cierra al pasar a A y al salir) aplica cada cambio a las filas crudas (`fijarFilas`/`filasActuales` de
    `memoria.js`), rearma el estado con `aplicarDatos` de `main.js` (el camino de S45) y deja la copia local al día.
    **Desde el 2026-11-17 lo ajeno no rearma las 6.504 personas ni repinta lo que no lo muestra:** `procesarLote` arma con
    `adaptarVivo` (`datos/adaptador.js`) solo lo que cambió —el historial (`hist`) de las personas tocadas
    (`personasDeCambios` de `calculo/vivo.js`: las de cada participación y todas las de una campaña), lo de `meta` que
    sale de las campañas (`metaDeCampanas`, también lo usa `adaptar`) y el trabajo— y `actualizarVivo` (`estado.js`) lo
    aplica sobre las mismas personas (una fundida junta su historial con `fundirHist` de `calculo/personas.js`): `p._txt`
    y los cachés de la paleta siguen sirviendo. `aplicarDatos` (con `datos.vivo`) repinta la vista abierta solo si muestra
    esas tablas (`vistaAfectada` y `TABLAS_DE_VISTA` de `calculo/vivo.js`; una vista que no está se repinta siempre) y, si
    no, solo la ficha abierta de una persona tocada (`repintarSiToca`). Con un campo en foco, lo pendiente se junta
    (`alSalir`) y se aplica al salir. La relectura de bug #17, "Actualizar" y una asignación propia de S81 siguen
    rearmando todo. **Una vista nueva que muestre campañas, participaciones, propuestas o responsables se suma a
    `TABLAS_DE_VISTA`.** Test de equivalencia con la carga completa: `src/estado-vivo.test.js`; E2E en s47 ("solo
    repinta la vista que lo muestra"). Medido con 6.504 personas sintéticas y Realtime de mentira: ver el reporte del
    2026-11-17 (los scripts no están en el repo).
    Lo propio (`updated_by`/`created_by`/`owner` = `YO.id`) no repinta ni avisa, salvo que traiga algo que memoria no
    tiene (bug #8, `traeAlgoNuevo`: una fila que no está, una `version` más nueva o, sin versión, otro contenido; es la
    misma persona en otra pestaña u otro aparato): se rearma sin aviso (con un campo de esa campaña en foco, se repinta
    al salir) y, si es la propuesta abierta y esta pestaña no tiene esa versión (`yaLaTiene`), `TXT_PISADA_PROPIA` ("Hay
    cambios tuyos de otra pestaña o aparato · Actualizar"). El eco del guardado de esta pestaña llega con la versión que
    `anotarFilas` ya dejó y no rearma; si llega antes que la respuesta, `procesarLote` espera los guardados y la
    propuesta abierta ya la tiene. Lo ajeno muestra un aviso de S44
    (`avisar` con clave `'vivo'`: `#avisos [data-aviso-clave="vivo"]`; "Ana cambió la campaña «X»", con el nombre de `miembros`: un `equipo` solo ve el suyo, así que dice "Alguien
    del equipo"). Con un campo en foco no se repinta hasta salir de él; si el cambio toca la propuesta abierta en
    Scouting o la campaña con un campo en foco: "Hay cambios nuevos de otra persona", fijo, con el botón `.aviso-accion` "Actualizar". Lo puro en
    `calculo/vivo.js`. `campana_creadores` y `campana_pasos` suman `updated_by` (firmado por la base). **Bug #17:**
    `alVolver({primera})` corre cada vez que el canal queda suscrito, también la primera (lo cambiado entre la lectura de
    la carga y la suscripción no llega por el canal): `releerVivo` relee las tablas en vivo con `releerComoCarga` de
    `memoria.js`, las deja en las filas que haya al terminar y rearma solo si trajeron algo distinto (`mismasFilas`).
    E2E: `pruebas/s47-cambios-en-vivo.spec.mjs` (la CI levanta Realtime en el Supabase local).
  - **Lo propio no se pisa (S62):** cada guardado de `datos/trabajo.js` (y `configGuardar`) pide de vuelta sus filas
    con las columnas de la carga (`COLUMNAS_CARGA`) y las junta con las de memoria (`anotarFilas` de `memoria.js`,
    `fundirFilas` de `calculo/vivo.js`; lo que se borra sale con `quitarFilas(tabla, ids, claves?)`, por `id` o, con
    `claves`, por esas columnas: `campana_creadores` al quitar a un creador); así un rearmado por un cambio ajeno no deshace ediciones, altas, personalidad,
    audiencia ni la configuración, y la copia local se pone al día (`avisoFilas`). Una función que guarde algo nuevo
    en la base hace lo mismo (`alDia`). `refrescar` (`arranque.js`) vuelve a aplicar lo guardado mientras cargaba
    (`empezarCarga`/`terminarCarga`) y le pasa al Radar una función que arma los datos después de esperar los
    guardados. Desde el bug #17 el diario de cada carga es una lista de `[tabla, aplicar]` y anota también lo que llega
    en vivo (`anotarCambio`, que vuelve a aplicarse en orden con `aplicarCambio(…, {noRetroceder: true})`) y las
    relecturas de vivo (`releerComoCarga(tablas, leer)`: lo releído reemplaza esas tablas en la carga que corre, en el
    lugar en que empezó, y lo que llega después se aplica encima). Una carga completa saca las campañas y propuestas que la base ya no trae (`fundirPorId`), salvo las
    sin id, la propuesta abierta y las campañas guardándose. `CFG_DEF` se rearma con cada carga; "hoy" es `hoyISO()`
    al momento (ya no hay `HOY`). Un UPDATE sin `updated_by` es ajeno y el aviso dice "El cliente" (propuestas) o
    "Alguien" (`quienCambio`). E2E: `pruebas/s62-vivo-sin-pisar.spec.mjs`.
  - **Scouting, guardado y fundidos (S63):** el autoguardado de la propuesta (`scGuardarActual`) toma la pantalla
    antes de esperar y va en fila tras `scEnCurso` (cada guardado usa la versión del anterior: con red lenta ya no
    sale "Alguien más editó"). "Sin conexión" se borra con el siguiente guardado bueno (`crearIndicador`).
    `fundirPersonas` ya no corta `top_posts` (las piezas `origen: 'radar'` no se pierden; quien muestra, corta) y
    recibe el tope de ER (`agruparPersonas(plantillas, CFG.er_tope)`, `erDudosoDe`; `recalcER` lo vuelve a aplicar a
    las fundidas si un admin lo cambia). La RPC `reporte_publico` (migración `reporte_publico_fundidos`,
    `private.clave_usuario` = normU0) y `entradaPublica` juntan a la persona con una fila por red en un solo creador,
    como el Radar (desde el 2026-11-16 también `lista_publica`, migración `lista_publica_fundidos`). pgTAP
    `11_reporte_publico_fundido.test.sql`; E2E `pruebas/s63-scouting-guardado.spec.mjs` y
    `pruebas/s63-reporte-fusionados.spec.mjs`. **Revisión del 2026-11-16:** cada cuenta trae su `persona_id`
    (`cuentaDe` del adaptador): lo que se guarda de una cuenta de un fundido (la audiencia manual, el usuario que
    corrige un admin) va a la fila de esa cuenta (`personaDeCuenta`; `guardarCuentas` acepta `persona_id` por
    cambio), no a la de la base. E2E de esa revisión (números, links y cálculos): `pruebas/revision-numeros-links.spec.mjs`.
  - **Guardados que no se pierden (auditoría de fiabilidad, 2026-11-18):** `crearIndicador` separa el "Sin conexión"
    del navegador (`sinRed`, nada perdido) del guardado que falló por la red (`error.deRed`). Al volver la red
    (`alVolverRed`, evento `online`) el primero se va y el segundo pasa a "Sin guardar: <qué>. Vuelve a intentarlo"
    (estado `error`) hasta que un guardado salga bien; antes decía "Guardado" sin haber guardado nada. Scouting escucha
    `online` y llama a `scProgramarGuardado()`; si un PATCH de la propuesta falla con tipo 'red' queda `x._cortado` (lo
    que se mandó) y el siguiente guardado relee con `leerPropuesta` (`scGuardarTrasCorte`): si la versión avanzó con
    eso mismo, era el propio PATCH y se adopta sin marcar conflicto. `antesDeSalir` de `datos/memoria.js` ahora suma
    tareas (antes la última pisaba a la anterior): `main.js` agrega `Promise.all([scGuardarYa(), guardadosPendientes()])`
    a la de la actividad, dentro del tope de `mandarPendiente` y antes de `signOut`. `montarGuardado({programado,
    aProposito, activo})` engancha un `beforeunload` (solo en B) que pide confirmar mientras `hayGuardadosPendientes()`
    o `scGuardadoProgramado()` (un cambio real esperando el segundo; un repintado sin cambios no cuenta), salvo cuando
    recarga el propio Radar (`recargaAProposito()` de `salida.js`). No se guarda en `alCerrarse` (sin sesión la RLS lo
    rechaza), no hay reintento genérico para la ficha, el estado ni las cifras (deshacen en memoria al fallar), y el
    "Deshacer" de una propuesta cerrada (`scDevolverA`, `scSacarDe`) no relee tras un corte. Tests:
    `ui/guardado.test.js`, `vistas/scouting.test.js`, `salida.test.js`; E2E `pruebas/guardados-que-no-se-pierden.spec.mjs`.
  - **Aviso con un guardado que falló (mejoras, 2026-11-18):** un guardado que fallaba dejaba el cambio sin guardar sin
    nada en curso ni programado, y el `beforeunload` no preguntaba. `crearIndicador` lleva ahora un `Map` de fallas por
    `que` (la barra dice la más nueva): una sale cuando eso mismo se guarda bien (el reintento, a mano o solo), con
    `yaNoFaltaGuardar(que)` o al cerrar el error de la barra (`olvidarError`: la persona lo descarta); las de red se
    siguen borrando con cualquier guardado bueno (S63). `haySinGuardar()` dice si queda una que reintentar podría
    guardar (sin red, tope, 5xx o sin tipo; no un conflicto, permiso o repetido). `avisoAlCerrar` suma `sinGuardar`, y
    `montarGuardado({sinGuardar})` lo arma con `haySinGuardar()` y `scSinGuardar()` de Scouting: la propuesta abierta
    con `x._fallo` (su último guardado no salió, salvo conflicto) que sigue distinta en la pantalla, aunque se haya
    cerrado el error de la barra; si la pantalla vuelve a estar como en la base (Deshacer), el autoguardado no manda
    nada y llama a `yaNoFaltaGuardar('la propuesta')`. Sin red, la barra dice "Sin conexión: no se guardó <qué>.
    Vuelve a intentarlo". Tests: `ui/guardado.test.js`, `vistas/scouting.test.js`; E2E E4c en
    `pruebas/guardados-que-no-se-pierden.spec.mjs`.
  - **Pulido de guardados (mejoras, 2026-11-18):** las fallas del indicador se contaban solo por `que`: si fallaba el
    estado de dos creadores y uno se guardaba bien, el otro dejaba de contar y el aviso al cerrar podía no preguntar.
    Ahora `guardando(promesa, que, {id, reintentar})` las cuenta por `que` y registro (sin `id`, solo por `que`, como
    lo que crea un registro nuevo, la configuración del equipo y las cifras de una importación); guardar bien,
    `yaNoFaltaGuardar(que, id)` y cerrar el error de la barra (`olvidarError`: el que se ve) sacan solo esa, y la barra
    pasa a la anterior. Las de red se siguen borrando con cualquier guardado bueno (S63). Con un error de la base en
    la propuesta abierta, la barra decía "Vuelve a intentar" sin decir cómo y "Guardar propuesta" creaba otra con lo
    mismo. En B (`crearIndicador({ofrecerReintento})`, con el `activo` de `montarGuardado`), con `reintentar` el error
    dice "Haz clic aquí para reintentar" y el clic en la barra (`alClic`) lo reintenta en vez de descartarlo; Scouting
    le pasa `scReintentar(x)` (abierta: guarda ya la pantalla; si no, manda a esa lo que no salió, `x._fallo`). En B,
    "Guardar propuesta" con una propuesta abierta la guarda a ella (`scGuardarAbierta`) y no crea otra; en conflicto
    crea una nueva y la nota lo dice. A queda como estaba. Tests: `ui/guardado.test.js`, `vistas/scouting.test.js`,
    `vistas/campana.test.js`; E2E E4d (y E4c con el texto nuevo) en `pruebas/guardados-que-no-se-pierden.spec.mjs`.
  - **Campañas editables y archivables (S68):** en la vista de la campaña (`#cvEditar`, solo las armadas en el Radar:
    el importador pisaría las suyas), **Editar campaña** (en una importada, S75, la línea `#cvImportada`: "Viene del export de Lefty: se actualiza al importar.") reabre el brief de B (`BRIEF`/`pintarBrief`) en `#vCamp` con
    `data-editando` (`editarCampanaB`/`terminarEdicion` de `campanas.js`; el CSS de B deja solo el brief con
    `#bGuardarCamp`/`#bCancelarEd`; lo que había a medio armar vuelve al salir, y `irA` a otra vista termina la edición)
    y guarda con `editarCampana(id, cambios, version)` de `datos/trabajo.js` (versión leída: si otro guardó, conflicto;
    `extra` se junta con el de la base; filas al día como S62) y `cpsCambiar` de `estado.js`. **Agregar creadores**
    (`#cvAgregar`, también con 0 invitados) abre Creadores en modo armar con la campaña elegida (`armarEnCampana`,
    agrega con el lote de S43 y vuelve). **Archivar** (`#cvArchivar`, confirmación en línea `#cvArchivarConf`, aviso
    con Deshacer; `#cvDesarchivar`): `campanas.archivada_en` (migración `campanas_archivadas`, la fecha la pone la
    base; pgTAP `12_campanas_archivadas.test.sql`). Las archivadas quedan fuera de Tus campañas, los KPI de campañas del Home (S75, `kpisCampanas`), alertas, calendario,
    Clientes y ⌘K (`estaArchivada`/`sinArchivadas` de `calculo/campanas.js`, aplicadas en `campanasDe`, `alertasDe`,
    `filasCalendario`, `panelClientes` e `indicePaleta`) y la lista de B tiene el filtro "Archivadas"
    (`FILTROS_LISTA`, `filtrarLista`). Nunca se borra desde la UI. El brief de B suma **Qué sí / Qué no** (`#cDos`,
    `#cDonts`: `validarQue`, 10 líneas de 120 → `campanas.extra.dos`/`donts`, que muestra `/p/form/<token>`), y
    Scouting en B, **"¿Por qué …?"** por fila (`textarea[data-scporque]`, 300, `juntarPorque` → `brief.porque`, que
    muestra `/p/lista/<token>`). **Copiar el brief** (`#cvBrief`) está siempre: `briefDeCampana(c)` lo arma desde la
    campaña guardada y sus creadores (ya no existe `ARMADAS`). E2E: `pruebas/s68-campanas-editables.spec.mjs`.
  - **Teclado y accesibilidad (2026-11-17, decisión del usuario):** las capas que no son `<dialog>` —la ficha
    (`#ficha` + `#ovl`), el modal general `#cmpw` (`abrirModal` de `duelo.js`), el «?» de los gráficos (`#nfow`) y la
    propuesta (`#propw`)— se abren con `abrirCapa(capa, {dialogo, cerrar, foco})` y se cierran con `cerrarCapa(capa)`
    (`ui/capa.js`; quien abre sigue poniendo y sacando su `.on`). En B son modales: todo lo demás del body queda `inert`
    (salvo `LIBRES`: los `<dialog>`, `#avisos` y lo que es `role=status/alert/tooltip`, `#tutw` y `#ovl`), el diálogo
    lleva `aria-modal` y `aria-labelledby` a su primer título, el foco entra a `foco` o al título (con `tabindex=-1`) y
    Tab/Shift+Tab dan la vuelta adentro. En A y en B: una pila (una capa sobre otra deja inert a la de abajo), Escape
    (`montarCapas`, un solo listener) cierra solo la de arriba y no actúa con un `<dialog>` nativo abierto, al cerrar el
    foco vuelve a lo que lo tenía al abrir (si estaba adentro; primero se libera la página) y cerradas quedan `inert`
    (vienen así en `index.html`). En A no se aísla la página ni se mueve el foco al abrir, y la propuesta sigue sin
    Escape. **Una capa nueva que no sea `<dialog>` usa `abrirCapa`/`cerrarCapa`; mejor aún, un `<dialog>` con
    `showModal()`.** El menú «Más» es un panel (`role="group"`, sin `role="menu"`) que despliegan `#navMas` y `#quien`
    (`aria-expanded` + `aria-controls`): `crearMenu` (`ui/menu.js`, en `main.js` como `MENU`) lo deja `inert` cerrado
    (en B además `visibility:hidden` al terminar de salir), al abrirlo enfoca la primera `.mit` visible, ↑ ↓ Inicio Fin
    recorren, Escape cierra y devuelve el foco al botón que lo abrió, y se cierra si el foco sale a otra parte (no a la
    barra, `junto`: en el celular la fila de "Más" está en el `<nav>`). `cerrarMas()` con el foco adentro lo deja en
    ese botón antes de abrir un `<dialog>` (al cerrarlo vuelve ahí). La barra es navegación: `<nav id="navPrincipal"
    aria-label="Secciones">` sin `role="tablist"`/`role="tab"`; `mostrarVista` pone `aria-current="page"` en la sección
    (y en el atajo `[data-ir-b]` de B) y `data-actual` en `#navMas` cuando la vista es de "Más" (el CSS de A y de B lee
    eso, ya no `aria-selected`). `#saltar` ("Saltar al contenido", primer hijo del body, `hidden` en A) enfoca el
    primer `h1`/`h2` visible de la vista (`saltarAlContenido`). `<html lang="es">`. Bajo 700 px,
    `scroll-padding-bottom` deja libre la barra de abajo (más el dock de comparar o las barras de lote y de armar) para
    que el foco nunca quede tapado (WCAG 2.4.11). El error de «Agregar creador» y de «Editar plantilla» va con
    `avisarCampo` (`#maAviso`/`#edAviso` son `role="alert"`; el campo queda con `aria-invalid` + `aria-describedby` y el
    foco), el usuario y los seguidores del alta llevan `aria-required` y las etiquetas del alta `aria-pressed`. Tests:
    `ui/capa.test.js`, `ui/menu.test.js`, `ui/aviso-campo.test.js` y `src/accesibilidad.test.js` (lo que tiene que traer
    el HTML y el CSS); E2E `pruebas/teclado-accesibilidad.spec.mjs` (Tab, Shift+Tab, Enter, flechas y Escape de verdad).
  - **Bordes de los controles a 3:1 (2026-11-18, hallazgo accesibilidad-8, WCAG 1.4.11):** en B el borde de los
    campos, los selects, los chips para filtrar y las casillas propias es `--b-control-borde` (claro `#8A8A83`, oscuro
    `#6C6C66`: 3,1 a 3,5:1 contra `--b-surface`, `--b-ground` y `--b-raised`; antes `--b-control`, 1,46:1) y el del
    chip elegido o el campo de Ajustes cambiado es el dorado `--b-am-borde` (claro `#A08A00`, oscuro `#7A6C10`; antes
    `--b-am-200`, 1,2:1). `--b-control` (`#D0D0C8`/`#40403C`) queda para el trazo suave: botones secundarios, vacíos
    punteados, subrayados y barras. **Un campo, select o chip nuevo en B pinta su borde con `--b-control-borde`.**
    `src/estilos/contraste-b.test.js` calcula el contraste de WCAG sobre los tokens de `b/base.css` (claro, oscuro y
    oscuro del sistema) y falla si una regla de `src/estilos/b/` de esos controles usa `--b-control` o `--b-am-200`
    en el borde (la lista `CONTROLES` del test). A no cambia.
  - **Navegación en el celular (S72):** solo CSS, al final de `b/base.css`. Bajo 700 px `header nav` es una barra
    fija al pie (`--b-barra`, con el `safe-area`): Home, Creadores, Campañas, Scouting y "Más"; con "Más" abierto
    (`#navMas[aria-expanded="true"]`, por `:has`) sube una fila con Clientes, Audiencia, Estadística y Reportes y el
    menú queda encima, así que toda vista está a 2 toques. `main`, `.avisos`, `.copia-aviso`, `.cmpdock` y las barras
    de lote se corren sobre la barra. Entre 700 y 1100 px, la fila con `scroll-snap` y un degradado (`mask-image`) a la
    derecha. Con `@media (pointer: coarse)` la navegación mide 44 px o más. Un E2E que a 390 px abre Audiencia,
    Estadística o Reportes aprieta antes `#navMas` (ver `diseno-ab.spec.mjs`). Desde S79 esa barra de cinco con la fila de "Más" es la
    del admin; la del `equipo` es de seis, sin fila (`body[data-menu-sesion]`). E2E `pruebas/s72-navegacion-celular.spec.mjs`.
    Desde el 2026-11-17 la fila de arriba del celular lleva también "Deshacer": la marca queda en el sello "VR", Kal.AI
    en su carita y el guardado bueno en un punto (ver "Deshacer siempre a la vista").
    Mejoras (celular-tactil-y-tablas, solo CSS): con `pointer: coarse` también miden 44 px todos los `.pbtn` (chico y
    grande incluidos; una regla más específica de una pantalla manda, como `.ficha .fbtns .pbtn` de 40), y en la
    campaña `.cv-volver`, `.cv-estado`, el nombre del creador (`.cvt .abrir`, `inline-flex`), las tareas (la etiqueta)
    y las filas de la tarjeta a 10 px; en Clientes el período y `.cl-volver`; en Creadores los campos y atajos de
    `.fseg`; en la ficha "abrir ↗" (`.ficha .htab .pbtn`). Bajo 700 px y solo en pantalla, las tablas `.clt` de
    Clientes dejan fija la primera columna (`box-shadow` como línea; al señalar la fila se pinta con ella) con el
    degradado del Reporte final en el borde derecho. En escritorio nada cambia. E2E en el mismo s72 (`mejoras: …`).
  - **Panel por cliente en B (S58):** `#navClientes` ("Clientes", en la barra lateral solo en B; en A `hidden` y
    `irA('clientes')` manda al Home) y en la paleta. `#vClientes` lo pinta `vistas/clientes.js` (carga aparte, clave
    `clientes` en `cargadores.js`): la lista de clientes del período y, al abrir uno, seis cifras con el cambio frente
    al período anterior, el EMV por mes (una serie, columnas en `--cl-serie`, validado con la skill dataviz), los
    mejores creadores (abren la ficha), la tabla de campañas (abre `abrirCampanaVista`) y Exportar a Excel
    (write-excel-file + `descargar`). Lo puro en `calculo/clientes.js`: `claveCliente` (sin mayúsculas, acentos ni
    espacios de más; el nombre que se muestra es la forma más frecuente, "Sin cliente" si está vacío), `rangoCliente`
    (`todo`, `12m`, `anio`, `90d` y su período anterior), `resumenCliente` y `panelClientes`. Las cifras de cada
    campaña son las de `cifrasDeCampana` (las mismas que la lista de Campañas); el ER medio, el de las piezas de esas
    campañas, para lo que el adaptador deja `cid` (la campaña) en cada `top_posts`. Solo campañas tipo `campana`; una
    campaña entra al período por su fecha de inicio. Estilos en `estilos/b/clientes.css`. E2E:
    `pruebas/s58-panel-clientes.spec.mjs`.
  - **Reporte final de campaña en B (S57):** en la vista de la campaña, `#cvReporte` ("Reporte final") abre
    `#vRepFinal` (`irA('repfinal')`; carga aparte, clave `repfinal` en `cargadores.js`; en A manda a Campañas). Lo
    puro en `calculo/reporte-final.js` (`reporteFinal`, `piezasDeCampanaEnMemoria`, `kpisTexto`, `docReporte`,
    `entradaPublica` y formatos propios): EMV, impresiones, piezas y creadores salen de `cifrasCampana` +
    `cifrasConPiezas` igual que `cifrasDeCampana` (ojo: lo que la vista llama "Alcance" son impresiones; en el reporte
    "Alcance" es la **suma** del alcance de cada pieza —quien vio dos piezas cuenta dos; su nota dice "no son personas
    únicas"— y el ER, el promedio **simple** de las piezas, no ponderado: difiere unas décimas), los 6 mejores
    contenidos por EMV y luego ER, la
    tabla por creador (desde el 2026-11-17 sin quien no aceptó y no tiene nada medido; `reporte_publico` tampoco lo
    manda) y el brief (`objetivo` sale de `campanas.extra.objetivo` si existe). El HTML es
    `ui/reporte-final.js` (`reporteHTML`), el mismo en el Radar y en la página pública; estilos compartidos en
    `estilos/reporte-final.css` (tokens `--rf-*`, que llenan `b/reporte-final.css` y `publico-reporte.css`, los dos
    importados desde su JS). Desde el 2026-11-18: las cifras de cada tarjeta van en flex con `nowrap` (nunca grid
    de 3 con `overflow-wrap:anywhere`, que las partía); al imprimir la tabla se corta entre filas y su `tfoot` es
    `table-row-group` (el Total una vez, al final); bajo 600 px y solo en pantalla, la columna del creador es sticky
    y una sombra (background local/scroll) avisa que hay más columnas. E2E sin Supabase:
    `pruebas/reporte-final-impresion-y-celular.spec.mjs`. Salidas: Imprimir / PDF (`@media print` deja solo el documento), Excel y Google Slides
    (`exportarSheets`/`exportarSlides` de S39 con `docReporte`; desde el 2026-11-18 el Doc lleva `archivo:
    tituloArchivo(...)` para el nombre del archivo y el título sigue siendo "Reporte final · <campaña>", que es lo que
    dicen la portada y el pie; la portada firma "Von Raab"; las tablas pasan `anchos` —'#' angosta— y el link de
    "Mejores contenidos" va como vínculo corto en la lámina y completo en la planilla. `exportar-google.test.js` arma
    un .pptx de 40 creadores y 60 piezas y exige que nada pase del pie, que el zip vaya en Deflate y pese menos de
    150 KB) y "Compartir reporte" (`montarEnlacePublico`, tipo `reporte`). Página pública: `publico/reporte.js` (`/p/reporte/<token>`) llama a la RPC
    `reporte_publico(token)` (migración `reporte_publico`: security definer, `search_path = ''`, valida con
    `private.validar_enlace`, suma un uso, columnas explícitas, sin ids de la base ni contacto ni tarifas; pgTAP
    `09_reporte_publico.test.sql`) y arma el reporte con la misma lógica. E2E: `pruebas/s57-reporte-final.spec.mjs`.
  - **Usuarios del admin en B (S59):** en Ajustes, `#cfgUsuarios` (oculta en A y para quien no es admin) la pinta
    `vistas/usuarios.js` (`pintarUsuarios`, la llama `pintarCfg`): crear un usuario (usuario sin @ → `@vonraab.com`,
    contraseña con "Mostrar", nombre, rol), y en la lista rol, último acceso, Cambiar contraseña (editor en la fila), Hacer
    admin / Pasar a equipo (con Deshacer) y Eliminar (confirmación en la fila). `datos/usuarios.js` llama a la **Edge
    Function** `supabase/functions/admin-usuarios/` con `supabase.functions.invoke`: `index.ts` (Deno) solo arma el
    cliente con la clave secreta que inyecta Supabase; la lógica está en `manejador.js` (exige JWT y rol admin en
    `miembros`, no deja quitarse el rol ni eliminarse, ni dejar el sistema sin admins; nunca loguea claves; desde S64 la base también lo exige con el trigger `miembros_siempre_un_admin`, SQLSTATE `VR001`, que la función traduce al mismo mensaje, y a un admin lo baja de rol antes de eliminarlo) y
    `repo.js`, y las reglas en `reglas.js` (las reexporta `calculo/usuarios.js`; Vitest las prueba ahí mismo).
    `verify_jwt = false` en `config.toml` (la función valida el JWT con Auth). **Clave básica** por decisión del equipo:
    6 o más, sin caracteres obligatorios (`config.toml`, dashboard, `CLAVE_MINIMA` de `datos/sesion.js`). La CI levanta
    el edge runtime para los E2E. Se despliega con `npx supabase functions deploy admin-usuarios`. CORS: producción,
    previews y local en `reglas.js`; un dominio propio va en el secreto `RADAR_ORIGENES` (`origenesDeEntorno`, S70). E2E:
    `pruebas/s59-usuarios-admin.spec.mjs`.
  - **Correo de bienvenida (S80):** al crear un usuario el admin ya no escribe la clave (usuario, nombre, rol →
    **Crear y enviar correo**); "Sin correo: definir una contraseña ahora" (`#usrSinCorreo`) muestra `#usrClave` y crea como
    antes. En cada fila, **Enviar enlace** (`data-usr="enlace"`, sirve de "olvidé mi clave"). **Los correos los manda
    Supabase Auth** por el SMTP del proyecto (el buzón de la agencia; `docs/despliegue.md`, paso 7), no la función ni una
    API de correo: `crear` sin `clave` guarda primero la fila de `miembros` (el hook `before_user_created` la exige) y
    llama a `repo.invitar` (`auth.admin.inviteUserByEmail`: cuenta sin clave y sin confirmar); si el correo no sale, se
    deshace todo (`correo_sin_configurar` 503 sin SMTP, `correo_no_enviado` 502/429) y la UI abre la clave a mano.
    `enviar_enlace`: `repo.cuentaConfirmada` → `repo.enviarRecuperacion` (`auth.resetPasswordForEmail`) o invitación
    de nuevo si nunca la usó; no toca la clave ni las sesiones. Tope `ENLACES_POR_HORA` (5 por usuario por hora),
    contado en las filas `admin_enviar_enlace` de `actividad` (`repo.contarEnlaces`; se anota **antes** de mandar).
    `cambiarClave` además confirma la cuenta (`email_confirm`). La función nunca ve ni loguea el enlace. **Plantillas
    de marca versionadas:** `supabase/templates/invitacion.html` y `recuperacion.html` (HTML de correo: tablas, estilos
    en línea, sin recursos externos), con `{{ .SiteURL }}/crear-clave?token_hash={{ .TokenHash }}&type=…` (nunca
    `{{ .ConfirmationURL }}`); `config.toml` las referencia (`[auth.email.template.invite|recovery]`, `otp_expiry =
    86400`) **solo para local y la CI**: en producción se pegan en el panel. `scripts/plantillas-correo.test.js` las
    fija. E2E `pruebas/s80-correo-de-bienvenida.spec.mjs`: lee el enlace del buzón de pruebas del Supabase local
    (Mailpit, `pruebas/correo.mjs`; la CI ya no lo excluye de `supabase start`). **Si cambias una plantilla, hay que
    volver a pegarla en Supabase → Authentication → Emails.**
  - **Segundo factor y sesiones (S76):** código de 6 números (TOTP de Supabase Auth MFA). `datos/codigo.js`
    (`estadoCodigo`: aal actual/siguiente y el factor verificado; `empezarActivacion`: borra los factores sin verificar
    y `mfa.enroll` con `NOMBRE_FACTOR`; `confirmarCodigo`: `challengeAndVerify`) y lo puro en `calculo/codigo.js`
    (`pasoDeCodigo` → `listo`/`pedir`/`activar`, `limpiarCodigo`, `mensajeDeCodigo`). En A y en B: la pantalla de acceso y
    **Código y sesiones** en el menú (hasta el 2026-11-16 "Mi cuenta", el mismo nombre que el botón del menú del equipo;
    `#bCuenta`, `<dialog id="dCuenta">` titulado igual, `vistas/mi-cuenta.js`: estado del código, "Activar código"
    para cualquiera, "Cerrar mis otras sesiones" = `cerrarOtrasSesiones` de `datos/sesion.js`, `signOut({scope:
    'others'})`). Solo en B y solo admin: **Ajustes → Seguridad** (`#cfgSeguridad`, `vistas/seguridad.js`: interruptor
    `#cfgExigirCodigo` y `#cfgInactividad`, guardan con `configGuardar`), **Quitar código** en Usuarios y **Acciones de
    admin** en Auditoría (`#audAdmin`, `accionesAdmin` de `calculo/actividad.js`). Base (migración
    `segundo_factor_admins`, pgTAP `14_segundo_factor.test.sql`): `config_equipo.exigir_codigo_admins` (default true;
    **la migración deja la fila existente en false**: un admin la enciende en Ajustes → Seguridad cuando todos tengan
    su código, runbook §9) e `inactividad_horas` (12, 1–72); **`private.es_miembro()` exige `aal2` a quien tiene un
    factor verificado en `auth.mfa_factors`** (la clave sola de quien tiene código no es miembro para ninguna política,
    Storage, Realtime ni RPC; sin código, como siempre) y `private.rol_actual()` es null si no es miembro y cuenta
    como `equipo` a un admin sin `aal2` mientras se exija; `actividad` no acepta tipos `admin_*` desde la API. La
    función `admin-usuarios` exige `aal2` (si se exige; 403 "Confirma tu código…"), suma `quitar_factor`
    (`auth.admin.mfa.deleteFactor` + `cerrar_sesiones`: Auth solo baja las sesiones a aal1) y `con_codigo` en `listar`
    (`auth.admin.mfa.listFactors` por miembro: `listUsers` no trae los factores; `repo.test.js`), y registra cada
    acción como `admin_*` en `actividad` (`TIPOS_REGISTRO`, solo el usuario y el rol). `EXP_DISPOSITIVO` (`mas.js`)
    deja fuera del export `radar_ultima_actividad` y `radar_cierre_inactividad`. **E2E:** el seed deja la exigencia apagada
    (las sesiones del globalSetup son aal1); `pruebas/s76-sesiones.spec.mjs` corre con eso y
    `pruebas/s76-segundo-factor-compartida.spec.mjs` la enciende en su propio proyecto (`segundo-factor`, después de
    `config-compartida`, en serie). Los códigos los calcula `scripts/totp.js`; ayudas en `pruebas/codigo.mjs`.
  - **Vistas por rol (S79, solo en B):** Estadística, Reportes, lo que cuelga de Más (Ajustes con el glosario,
    Despacho, Auditoría, Eficiencia, Efectos de sonido, Entrada al abrir y la migración) y Equipo (S81) son **solo de
    admin**. **Decisiones del usuario del 2026-11-16:** **Audiencia** la abre también el equipo (la ficha le ofrece
    "Analizar audiencia", ⌘K la trae, Kal.AI responde "¿Cómo veo la audiencia de alguien?" y se le precarga), pero no va
    en su barra (`BARRA_SOLO_ADMIN`, `enLaBarra`: su barra de seis no cambia, tampoco en el celular); y el equipo elige
    el **Tema** (`bTema` en `ENTRADAS_DE_SESION`). Los datos de Audiencia ya le llegaban (la carga lee `cuentas` con
    `audiencia` y `audiencia_manual` para cualquier miembro, y la RLS le deja editar `audiencia_manual`). La regla vive en
    un solo módulo puro, `calculo/permisos.js` (`VISTAS_SOLO_ADMIN`, `ZONAS_SOLO_ADMIN`, `MODULOS_SOLO_ADMIN`,
    `BARRA_SOLO_ADMIN`, `ENTRADAS_DE_SESION`, `puedeVer(vista, rol)`, `vistaPermitida`, `filtrarVistas`,
    `modulosPermitidos`, `enLaBarra`, `entradaVisible`, `rotuloMenu`, `preguntaVisible`, `pasosPermitidos`,
    `cargaDespachos`), y
    `ui/permisos.js` le suma quién entró (`miembroActual()`) y que **en A no aplica** (`ve`, `vistaQueAbre`,
    `vistasQueVe`, `modulosQueVe`, `preguntaQueVe`, `pasosQueVe`, `nombreMenu`). La usan `irA` (una vista de admin
    manda al `equipo` al Home), `vistasPaleta` (⌘K), la precarga (`precargarEnReposo(modulosQueVe([...]))`), Kal.AI (el
    recorrido sin pasos de vistas ajenas; las preguntas con `de: '<vista o zona>'` no se ofrecen y "Llévame ahí" solo si
    `ve(ir)`; la del tema le dice a cada uno el nombre de su menú con `nombreMenu()`; **una respuesta que se le ofrece
    al equipo no nombra Ajustes**: las de los tramos, el EMV y los que no publicaron se arman con `ve('cfg')` y al
    equipo le dicen que se lo pida a un admin, `vistas/kalai-preguntas.test.js`) y la ficha (`#fanal` según
    `ve('aud')`). `marcarPermisos()` (al arrancar, en `main.js`) deja `data-sin-permiso` en `#navAud`/`#navEst`/`#navRep`
    (con `enLaBarra`), en los atajos `[data-ir-b]` y en las entradas del menú, y `body[data-menu-sesion]`; **lo esconde
    el CSS de B** (`b/base.css`, "S79"), así que al cambiar A ↔ B no hay nada que volver a marcar. `rotularMenu()`
    (también en `radar:diseno`) llama al botón `#navMas` con `nombreMenu()`: "Mi cuenta" para el `equipo` en B (con el
    ícono `.ico-sesion`) y "Más" para el resto. El menú de sesión del `equipo`: `#bTema`, `#bTutM`, `#bAyudaM`,
    `#bManualM` (S79: el manual, un `<a>` solo en B), `#bCuenta` ("Código y sesiones"), `#bClave`, `#bSalir`. En el celular su barra es de seis (Clientes baja a la barra; sin la fila de
    "Más"). **Una vista, un atajo o una entrada nueva del menú que sea de admin se agrega en `calculo/permisos.js`**
    (el test `ui/permisos.test.js` falla si `index.html` trae un `data-ir` que no está en la regla); una entrada para
    todos, en `ENTRADAS_DE_SESION`. **Es una regla de pantalla, no de seguridad:** los datos los carga cualquier
    miembro (salvo los **despachos, desde el 2026-11-18**: `arranque.js` le pasa a `cargarFilas` `despachos:
    cargaDespachos(rol, enB)`, así que en B solo un admin los baja —en A, cualquiera—; la RLS sigue dejando leer la
    tabla a todo miembro: es minimizar lo que baja cada navegador. E2E: `pruebas/despachos-solo-admin.spec.mjs`); lo de admin en la base lo cierra la RLS. **E2E:** un test que en B abre Estadística, Reportes, Ajustes,
    Despacho, Auditoría, Eficiencia, el sonido o la entrada, o que aprieta `#navAud` (Audiencia la abre el equipo, pero
    desde la ficha o ⌘K: su barra no la trae), entra con `{ rol: 'admin' }` (`abrirRadar(page)` sin rol es `equipo`; en
    A no hace falta). `pruebas/s79-vistas-por-rol.spec.mjs`; la precarga, contra `dist/`, en
    `s46-cargar-por-vista.spec.mjs`.
  - **Mantener mi sesión iniciada (S82, en A y en B):** la casilla `#accMantener` de la pantalla de acceso (marcada
    por defecto; el aparato la recuerda en `radar_mantener_sesion`, `'0'` = sin mantener). `datos/cliente.js` le pasa a
    supabase-js un `storage` propio (`almacenSesion`, de `crearAlmacenSesion` en `calculo/sesion.js`): **marcada →
    localStorage** (como siempre: los E2E que inyectan `radar-sesion` ahí siguen igual), **sin marcar →
    sessionStorage**; guardar en uno borra del otro y `removeItem` borra de los dos. `arranque.js` llama a
    `elegirMantener(casilla)` justo antes de `entrar`. En `abrirConSesion`: **manteniendo no corre el vigía de
    inactividad de S76** y sí `vigilarVencimiento` (la marca `radar_sesion_desde`: ahora si se acaba de entrar, si no la
    guardada, si no el `amr` del access token con `inicioDeToken`; pasados `config_equipo.sesion_dias` días —30, 1 a
    90— cierra con `anotarSesionVencida` + `salirYRecargar` y la pantalla de entrar dice `avisoVencida(dias)`, "Pasaron
    30 días: vuelve a entrar."; con el Radar abierto se revisa cada 10 min); **sin mantener** corre el vigía de S76 y no
    hay copia local de S45 (`borrarCopia()` al abrir, que además impide guardarla en esa página). Lo puro en
    `calculo/sesion.js` (`mantenerDe`, `diasSesion`, `validarDias`, `inicioSesion`, `vencioSesion`…). `leerSeguridad`
    trae también `dias` y, si la base no tiene `sesion_dias`, vuelve a leer solo las columnas de S76. **Ajustes →
    Seguridad** suma `#cfgSesionDias` (`#segDiasForm`, `#segDiasMsg`). `EXP_DISPOSITIVO` deja fuera las tres claves
    nuevas. Base (migración `mantener_sesion`, pgTAP `16_mantener_sesion.test.sql`): `config_equipo.sesion_dias` y
    `private.limpiar_sesiones_viejas()` (security definer, solo `service_role`; borra de `auth.sessions` lo sin uso
    hace más de `greatest(30, sesion_dias)` días; `pg_cron` 03:40 UTC, job `limpiar-sesiones-viejas`). **E2E:**
    `pruebas/s82-mantener-sesion.spec.mjs`; `abrirConSesion` y `entrarPorPantalla` de `pruebas/codigo.mjs` aceptan
    `mantener: false` (los tests de inactividad de S76 lo usan) y `sesionDeLaPagina` mira los dos almacenamientos.
  - **Claves y sesiones (S65, en A y en B):** sin "¿Olvidaste tu contraseña?" en la pantalla de acceso: si alguien
    la olvida, un admin le manda el enlace (S80) o se la cambia en Usuarios. Cambiarle la clave a alguien **cierra todas sus sesiones**: después
    de `updateUserById`, `cambiar_clave` llama a la RPC `public.cerrar_sesiones(uuid)` (security invoker, solo
    `service_role`), que llama a `private.cerrar_sesiones` (security definer, `search_path = ''`: `delete from
    auth.sessions`, los refresh tokens caen en cascada; pgTAP `11_cerrar_sesiones.test.sql`). El access token ya
    emitido vale hasta que vence (1 h), pero al recargar `sesionActual` lo descubre. La propia clave no se cambia en
    Usuarios (la función responde 400) sino en **Más → Cambiar mi contraseña** (`#bClave`, el `<dialog id="dClave">`
    de `vistas/mi-clave.js`: `enviarMiClave` decide mensaje y campo, sin DOM y con test), que conserva la sesión en
    uso. `crear` ante `email_exists` sin fila en `miembros` (`repo.cuentaPorEmail`) crea la fila con el rol pedido y
    le pone la clave. E2E: `pruebas/s65-claves-y-sesiones.spec.mjs` (cuentas sintéticas `e2e.s65.*`: nunca cambies la
    clave de un usuario del seed, sus sesiones las comparten todos los tests).

## Archivos y base, slice por slice

Lo histórico que traía `docs/arquitectura.md` hasta el 2026-11-23, cuando se partió en la carpeta `docs/arquitectura/`
(que describe solo el presente). Cada ítem cuenta cómo llegó un archivo, una tabla o una regla a lo que es hoy. Lo
de las pantallas de cada slice sigue arriba, en "La prueba A/B y lo que agregó cada slice en B".

### S12–S15: Vite y los módulos

- Desde S12 el Radar se arma con **Vite**. Desde S13 el núcleo vive en módulos: la lógica pura en `src/calculo/` y los
  helpers compartidos en `src/ui/`. Desde S14 el estado compartido está en `src/estado.js` y las vistas en
  `src/vistas/`; desde S15 están todas ahí. En S15 `main.js` quedaba en ~300 líneas; hoy son ~550.
- `pruebas/formulas-viejo.mjs` es el evaluador de fórmulas de antes de S13.
- `radar.css` trae arriba la base que antes ponía el esqueleto del artifact.

### S17–S24: la base, el login y los datos fuera del repo

- **S18:** el build deja de ser de un solo archivo (sin `vite-plugin-singlefile`), `src/arranque.js` pasa a ser la
  entrada (login, "No tienes acceso", la carga) y `src/datos/` la única capa que habla con Supabase. El puente pasa a
  ver dos archivos (el de entrada y el de `main.js`).
- **S19:** el trabajo del equipo deja el navegador y va a Supabase con `datos/trabajo.js` y `guardando(promesa, 'qué')`.
  Desde S20 `store` guarda solo preferencias del aparato.
- **S20:** la configuración (`config_equipo`) y la actividad van a la base. Lo que antes sumaba `USO` en el navegador se
  registra con `registrar('ficha', {persona_id})`.
- **S21:** las fotos dejan el base64 (que iba a `ediciones` y a `localStorage`) y pasan a Storage.
- **S22:** la CSP y `vite preview` con las cabeceras de producción. S22a, las demás cabeceras.
- **S23:** `src/datos/datos.json` se borró: los datos reales viven en Supabase y la fuente del importador fuera del
  repo. El chequeo de datos personales era el job `datos-personales` de la CI; desde las mejoras es parte del job
  `chequeos`.

### S32–S46: B crece y las vistas cargan aparte

- **S32:** `campana_pasos` y los pasos manuales (`leerPasos`, `marcarPaso`, `crearPasos`, que después usó S38).
- **S39:** `descargar` vivía en `ui/exportar-google.js` (la regla de descargas lo nombraba así); con S46 pasó a
  `ui/descargar.js` para que el Home no cargara Reportes.
- **S46:** antes, `main.js` importaba todas las vistas. Desde S46 Kal.AI, Estadística, Audiencia, Reportes, Más y
  Eficiencia cargan aparte; después se sumaron Clientes (S58), Equipo (S81) y Mi día (S88). El esqueleto y "Reintentar"
  eran solo de B; en A la vista aparecía al llegar. El reporte de una campaña desde la lista de A (`campanas.js`)
  también usaba `cargarVista`.
- **2026-11-16:** a un `equipo` solo se le precarga Audiencia (antes, las tres).

### S53–S57: las páginas públicas

- **S53:** los enlaces vencían a los 30 días por defecto; desde S77, `crear_enlace_publico` sin fecha da 14.
- **S64:** `crear_enlace_publico` pasa a security definer con `search_path = ''` y sin INSERT directo; una vigencia de
  más de 90 días queda en 90 y `venceFormulario` ya no pide más. `lista_publica` deja de mandar la foto (la página pinta
  iniciales). `confirmar_lista` solo desde `borrador`/`enviada` y sin subir `version`.
- **2026-11-16:** si el `import()` de la página o su `pintar` fallaban, la página quedaba colgada; desde ese día queda
  el estado `error` con "Reintentar" (`publico/main.test.js`). En la lista, la respuesta de la base dejó de pisar lo que
  el cliente tocó mientras viajaba, y `persona_ajena` deja la tarjeta `fuera`. El link recién creado (`RECIENTES`)
  vuelve a la vista si el componente se monta de nuevo: el reporte final se repinta con cada cambio en vivo y antes lo
  perdía. `venceTexto` antes redondeaba bloques de 24 h.
- **S77** (H-seg 7, migración `paginas_publicas_acotadas`: solo columnas nuevas y `create or replace`, fechada después
  de la de S76): topes de usos y respuestas, 14 días por defecto, "Renovar" y "Vence pronto".
- **2026-11-17:** "Compartir con el cliente" se ve también sin propuesta guardada. Hasta ese día el formulario dejaba
  `acepto` solo si el creador estaba invitado; desde la migración `no_acepto_y_quitar`, la última palabra del creador
  manda ("sí" → `acepto`, "no" → `rechazo`).
- **2026-11-18:** las páginas de /p/ dejan supabase-js (pesaba 155 KB en gzip, el 88 % del JS de /p/lista) y hablan con
  `rpcPublica`; con la base colgada ya no quedan en "Abriendo el enlace…" para siempre. "Renovar" y "Revocar" se pintan
  solo si `puedeGestionarEnlace`; la base y la RLS no cambiaron.
- **Mejoras (2026-11-18):** migraciones `lista_publica_fecha_chile` (antes la fecha era la de UTC: una propuesta creada
  de noche salía con el día siguiente) y `lista_publica_er_imposible` (antes salía el ER aunque fuera de 100 % o más).
- **S95:** `respuestas_formulario.nota` queda para las respuestas de antes de la dirección por partes.

### S56–S61: publicaciones

- **S56:** la sección Publicaciones, `piezas` y `datos/fuentes/` con el proveedor manual. La captura automática con
  Apify se diseñó para la v5 (S98–S102).
- **Bug #14:** una pieza sin campaña que se asignaba quedaba también donde estaba; desde el arreglo sale por id en las
  filas y por link en `top_posts`.
- **S61:** `registrarPiezas` (un link del importador sin campaña se asigna; uno de otra campaña no se mueve),
  `medidosDe` y `guardar_estado_creador` cambia las filas de todos los ids de una persona fundida.
- **2026-11-18:** sin estados falsos al registrar (`rescatar`) e Importar cifras de a 6 (`calculo/importar-cifras.js`).

### S64–S82: v4

- **S64:** `calculo/errores.js` también limpia teléfonos con separadores y tokens base64url de 43 caracteres; `usoRed`
  escapa la red.
- **S65:** `sesionActual` le pregunta a Auth con `getUser` (antes confiaba en la sesión guardada).
- **S67:** `kf` y `clpk` redondean antes de elegir la unidad y comparten criterio; `esLinkCorto` para los links cortos
  de TikTok.
- **S70:** `ignoreCommand` contra `VERCEL_GIT_PREVIOUS_SHA` y `Cache-Control` por ruta.
- **S71:** el CAPTCHA de Turnstile y `cspConCaptcha`.
- **S75:** `errorDeCarga`; `ESQUEMA_COPIA` 2 (las copias de antes de `archivada_en` se descartan); la propuesta
  descartada cierra la lista; la vigía con el CAPTCHA activo.
- **S76:** el código y `clienteDesechable()` para verificar la contraseña sin reemplazar la sesión aal2.
- **S79:** vistas por rol. `irA('equipo')` en A iba al Home porque la vista Equipo solo existía en B.
- **S80:** el login dejó de ofrecer "¿Olvidaste tu contraseña?"; la nota dice "Pídele a un admin que te reenvíe el
  enlace".
- **S81:** responsables. Lo existente quedó con su creador. Las campañas `origen = 'import'` las sigue viendo todo el
  equipo, como antes. Las RPC públicas no cambiaron. `ESQUEMA_COPIA` 3: se descartan las copias de cuando todo el equipo
  veía todas las campañas.
- **S82:** mantener la sesión iniciada.
- **Salida v4:** `scripts/configurar-correo-produccion.sh` y `correo-produccion.js`; la vigía recorre `VISTAS_VIGIA`
  porque el usuario vigía es `equipo` y desde S79 no ve Estadística ni Reportes.
- **supabase-js 2.119:** `signOut({scope: 'local'})` empezó a avisar SIGNED_OUT **antes** de pedir `/logout`; la recarga
  de ese aviso cortaba el pedido y dejaba vivo el refresh token en Auth. Por eso `salida.js` tiene `saliendo`.

### Bugs y arreglos de noviembre

- **Bug #9:** el editor guardaba en una persona vieja cuando un cambio en vivo o la carga real armaban personas nuevas;
  desde el arreglo, `actual()` toma la que está en `PID` al volver de cada espera.
- **Bug #16:** la personalidad se guardaba con la lista entera y borraba lo que otro había etiquetado después de la
  carga; desde el arreglo, `cambiarPersonalidad` con la RPC `cambiar_personalidad` (pgTAP
  `17_cambiar_personalidad.test.sql`).
- **2026-11-16:** la carga pide las páginas de cada tabla en paralelo (antes, una tras otra: 7 idas y vueltas con 6.504
  filas). Las poses de Kal.AI pasan a archivos aparte: antes eran ~750 KB de base64 en el chunk de Kal.AI, que se volvía
  a bajar con casi cada deploy; que una pose aparezca un instante tarde es decisión de ese día. Revisión del 2026-11-16:
  `ui/campos-num.js`, y en `calculo/handles.js` un usuario puede empezar con `_` y un link que no es de un perfil queda
  en `sinPerfil`.
- **2026-11-17:** Deshacer siempre a la vista (`calculo/deshacer.js`, `ui/deshacer.js`, `desmarcarPaso`),
  `calculo/ediciones.js` y `leerEdiciones`, `calculo/buscador.js` (el índice de Audiencia), `ui/capa.js`, `ui/menu.js`,
  `ui/aviso-campo.js`, `ponerHTML`/`olvidarHTML`, `fallasDeGuardado()`, `calculo/contacto.js` y `ui/contacto.js` (la
  ficha de B suma lo que antes mostraba solo A: la ficha de envío y "Más datos"), `rangoDeTramos`, `hayBench`. "No
  aceptó" (`rechazo`) y "Quitar de la campaña" con `quitarCreador` y `restaurarCreadores(filas)` (la firma de entonces;
  desde el pulido de la base v5, `restaurarCreadores({filas, plan})`). Creadores dejó las etiquetas de tramo por los
  atajos del rango. Borrar en `campana_creadores` ya no deja al `equipo` las campañas importadas que no tiene a cargo.
- **2026-11-18 (auditoría de fiabilidad y paquetes de mejoras):**
  - `datos/cliente.js` corta cada pedido sin respuesta (20 s / 60 s); `miMembresia` lanza con el `status`; el arranque
    revisa el acceso con tope de 15 s (`TOPE_ACCESO_MS`); antes, `salir` con el token vencido no borraba nada.
  - `despachos` solo para un admin y nunca con `telefono`.
  - `vistas/proyeccion-textos.js` y la referencia de alcance por tamaño (hallazgo datos-y-calculos-4: el alcance por
    pieza medido, hasta ese día con piezas Nano y Micro, valía para todos los tamaños); `alcanceEsperado` y `proyectar`
    por tamaño.
  - `FILAS_POR_LAMINA_ANCHA`, `pptxDe` con jszip y `ui/pptx-libs.js`.
  - `ui/escape.js` como único `esc`; `fechaTxt`, `fechaHora` y `listaY` pasan a `ui/formato.js` (antes estaban copiadas
    en las vistas); la coma de miles a la inglesa; `storePestana`, `quitar` y `ui/recarga-vista.js` ("Tras un deploy");
    `conPausa(...).programado()` y `avisoAlCerrar`.
  - Las fuentes salen del propio sitio (antes, Google Fonts) y la CSP queda en `font-src 'self'`.
  - El JS de producción sale sin espacios: `supabase-*.js` bajó de ~155 a ~68 KB gzip e `index-*.js` de ~34 a ~21.
  - El puente chequeado (`scripts/puente-libres.mjs`). Los campos con `data-num` en el alta y el editor (en A, como
    siempre).
  - Importador: id estable de una persona fundida, `docs/formato-json.md` con `revisar`, y la campaña de una pieza
    nueva.
  - Cerrar campaña a mano (`campanas.extra.cerrada`).
- **Mejoras (2026-11-18):**
  - contactos a pedido: antes la carga traía `contactos` entera (en producción eran 6.504 filas, 7 páginas y 1,29 MB con
    RUT, teléfono, dirección y correo de todos). La búsqueda de invitados ya no mira `nombre_ficha`. En A, Auditoría y
    Kal.AI contaban de la memoria como siempre, y `cargarFilas({contactosCompletos: true})` traía la fila entera para A
    y el build de pruebas (se fue con A);
  - er-imposible-a-revisar: `ER_IMPOSIBLE`, `erConfiable`, `erHtml`, `erCopia`;
  - el guardado cuenta lo que falló por `que` y registro (`guardando(p, que, {id})`) y, en B, `reintentar`;
  - 2 workers en la CI; el respaldo con rol propio; la vigía abre `PAGINAS_SIN_SESION` (operacion-4) y el issue ya no
    dice "en la versión B";
  - minutos de Actions: `supabase.yml` pasa a un solo job; `datos-personales` y `secretos` se juntan en `chequeos`.

### 2026-11-19: el diseño clásico (A) se retiró

- `src/diseno.js` fue el archivo de la prueba A/B (por eso es una de las excepciones a `store`); ya no tiene
  `aplicarDiseno`, `disenoGuardado`, `elegirDiseno` ni el evento `radar:diseno`; `limpiarDisenoViejo` borra `radar_diseno_clasico` (de S60) y `radar_diseno` (del selector A | B): quien tenía guardado
  el clásico entra a B sin aviso. `esB()` (en `ui/version.js`) se fue con el diseño clásico.
- Hasta ese día `elegirDiseno` iba colgado del puente de pruebas porque el `void [...]` no trae nada del archivo de
  entrada.
- Los E2E que corrían en A sin pedirlo se pasaron a B: los que abren Estadística, Reportes, Despacho o Ajustes entran
  como `admin` (S79), los que recargan usan `recargarAlDia`.
- Lo que en el detalle por archivo decía "en A, como siempre" (la tarifa del editor, Auditoría, el editor con "Nota del
  equipo", `irA('equipo')`) dejó de existir. Los ajustes de Mi día eran solo de B (`CFG_SOLO_B` de `vistas/mas.js`).

### v5 (S83–S102)

- **S83:** la selección de Creadores se limpiaba al filtrar; desde S83 no. El Deshacer de "Agregar a campaña…" con
  `quitar_agregados` es del pulido v5.
- **S84:** `previos` en `guardar_estado_creadores` es del pulido v5. `ESQUEMA_COPIA` 5.
- **S85:** solo la base (la pantalla es S86). El trigger de `campana_creadores` lee `responsable` con `to_jsonb` porque
  la columna llegó con S84. Que una nota borrada la vean solo su autor o un admin es del pulido v5.
- **S86:** el editor deja "Nota del equipo" (`ED_FUERA_B`); en A siguió igual hasta el retiro.
- **S87:** el vínculo con la publicación buscaba la familia con `private.misma_persona` por cada publicación; desde el
  pulido v5, `private.familia(persona)` con el índice `personas_clave_usuario_idx`. `ESQUEMA_COPIA` 4.
- **S88:** `marcarTareaHecha` se extrajo del banner de alertas y `moverFechaPieza` del campo de fecha de Piezas
  comprometidas; `radar:plan` es nuevo; la precarga de Mi día era solo en B; `confirmada` de cualquier enlace de lista
  es del pulido v5.
- **S89:** `ESQUEMA_COPIA` 6. El tope usa `VR012` porque VR011 ya era "no está en la campaña" en `datos/trabajo.js`. La
  tecla H pasó al registro de atajos en S90.
- **S90:** la tabla fija de atajos de `index.html` salió; `diseno.js` dejó de escuchar teclas; Ctrl o ⌘ siguen valiendo
  en cualquier sistema, como antes.
- **S91:** `ESQUEMA_COPIA` 7.
- **S96:** `ESQUEMA_COPIA` 8.
- **S98, revisión final (2026-11-19):** se revisó el USAGE de `net` que da `issue_pg_net_access` y se decidió no
  revocarlo.
- **S99:** `derivadas.js` y `formulas.js` estaban en `src/calculo/piezas.js` y `formulas.js`, que ahora los reexportan
  desde `supabase/functions/_compartido/`. `COLUMNAS_PIEZA` sumó `updated_at`.
- **S101:** `diaTxt` pasó a exportarse de `calculo/captura.js`.
- **Pulido v5 (2026-11-19):** `src/repetido.test.js`, `src/estilos/pulido-v5.test.js` y `pruebas/pulido-v5.spec.mjs`.

### 2026-11-23: auditoría de código

- Helpers de `pruebas/` que se repetían en los specs: `vigilarErrores`, `crearCampanaEnB`, `q`, `aviso`, `irACreadores`,
  `RAIZ` en `radar.mjs`; `rpc`, `crearEnlacePublico`, `crearPropuestaPorApi`, `borrarCampana`, `borrarPropuesta`,
  `puedeEntrar` en `sesiones.mjs`.
- `kpi` en `ui/formato.js`; `mensajeEn` y `verClave` en `ui/dom.js`; `src/captcha-perezoso.js` (`crearVerificacion`).
- `docs/arquitectura.md` (153 KB, con celdas de tabla de hasta 10 mil caracteres) se partió en `docs/arquitectura/`, un
  archivo por área y solo el presente; lo histórico quedó en esta sección. Ese archivo había nacido el 2026-11-18 con
  el detalle por archivo, las reglas largas, las pruebas y la operación que hasta entonces estaban en `CLAUDE.md`,
  movidos tal cual. Desde el mismo día, `docs/ESTADO.md` resume en una página el estado de producción y lo pendiente.

### 2026-11-30: `src/` en carpetas y sin los nombres de la prueba A/B

Solo nombres y rutas (`git mv`): el build de producción sale igual archivo por archivo y la revisión visual da todas
las pantallas iguales.

- `src/estilos/b/` → `src/estilos/pantallas/`; `src/estilos/contraste-b.test.js` → `contraste-radar.test.js`.
- `src/arranque.js`, `main.js`, `estado.js` (y sus tests) → `src/app/`; `src/diseno.js` → `src/app/tema-y-barra.js`
  (`montarAtajosB` → `montarAtajosDeLaBarra`, `montarBarraB` → `montarBarraPlegable`).
- `src/inactividad.js`, `salida.js`, `captcha.js`, `captcha-perezoso.js`, `almacen-falso.mjs` → `src/sesion/`.
- Los tests que revisan todo `src/` o el HTML → `src/revisiones/`; `solo-b.test.js` → `un-solo-diseno.test.js`.
- `pruebas/diseno-ab.spec.mjs` → `pruebas/vistas-y-barra-lateral.spec.mjs`.
- `:root[data-diseno="b"]` se quedó: quitarlo le baja la especificidad a cada regla y `radar.css` ganaría (por ejemplo,
  sus tokens oscuros). El porqué está en `src/estilos/pantallas/indice.css`.

## Plan y estado hasta el 2026-11-18

- **Plan vigente:** `docs/PRD-v4-entrega.md` (S60–S74, la entrega a la agencia: bugs de la auditoría, seguridad,
  operación y documentación; §6 y §7: S76–S82). **Decisiones del usuario del 2026-11-16, ya en `integracion-v4`:**
  solo B para las personas (sin interruptor "Diseño clásico"; A solo en el build de pruebas), Audiencia y Tema para el
  equipo, y la entrada "Mi cuenta" de S76 renombrada "Código y sesiones" (notas de S60 y S79). **Estado (2026-11-16):** S76–S82 y los arreglos están en la rama
  `integracion-v4`, que **todavía no está en `main` ni en producción** (GitHub Actions en pausa: sin CI no se mergea).
  El día que vuelva Actions se lleva a producción **siguiendo `docs/salida-v4.md`** paso a paso (respaldo, las 11
  migraciones, `admin-usuarios`, merge commit a mano, correo de Auth, prueba de humo, códigos y vuelta atrás a la
  etiqueta `antes-de-v4`). **Siguiente fase: la v5, `docs/PRD-v5-trabajo-diario.md`** (S83–S102, decidida por el
  usuario el 2026-11-17: selección múltiple y lote, Historial con notas internas, Mi día, recordatorios, atajos y
  favoritos; después avisos, tablero y cruce al importar; al final formulario más completo y aprobación de contenido; y
  la captura con Apify **construida y apagada**, diseño y runbook de activación en `docs/captura-automatica.md`). **No
  se empieza hasta que `integracion-v4` esté en `main`:** ese día se crea la rama `v5` desde `main` y cada slice va en
  un PR contra `v5`; `scripts/prerrequisitos.sh` evalúa S83–S102 contra `origin/v5`. Antes: `docs/historia/PRD-v3-tipo-lefty.md` (S53–S59, lo que faltaba frente a Lefty), `docs/historia/PRD-v2-1-opcion-b.md` (S40–S52, mejoras de B) y `docs/historia/PRD-v2-opcion-b.md`, con los slices S30–S39 (la v2 del Radar, solo en la versión B de la
  prueba A/B). Cerrados: fase 1 (`docs/historia/PRD-correccion-bugs.md`, S0–S8) y fase 2
  (`docs/historia/PRD-fase2-solido-seguro-supabase.md`, S9–S24).
- Desde S12 la estructura cambia (Vite, `src/`). Cada slice de la ola B actualiza este archivo.

## Publicar: el artifact (hasta S17)

- Desde S18 pide login (email y contraseña, cuentas creadas por un admin) y lee sus datos de Supabase. El artifact
  (https://claude.ai/artifact/NG6iAnCoWBfz1AeBpbzgzN) ya no se actualiza: el build no es de un solo archivo.
- **El artifact**, lo que ve el equipo: después de mergear a `main`, `npm run build` y se publica
  **`dist/index.html`** (no el `index.html` de la raíz, que es solo el esqueleto) en la misma URL del artifact,
  desde Claude Code, con la herramienta Artifact y esa URL. El servicio de artifacts le agrega su propio
  esqueleto; las reglas base de ese esqueleto ya vienen en `radar.css`, así que se ve igual en los dos lados.
  Quien publica revisa antes que la versión del artifact no tenga cambios que falten en el repo.
