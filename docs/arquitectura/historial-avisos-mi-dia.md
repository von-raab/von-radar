# Historial, avisos, Mi día, recordatorios y favoritos

Lo del trabajo diario de cada persona (PRD v5): quién cambió qué en cada ficha y las notas del equipo, la bandeja de
avisos, Mi día, los recordatorios y los favoritos y recientes.

## Historial y notas: la base (S85)

**Quién cambió qué en cada ficha, y las notas del equipo.** Migración `historial`; pgTAP `22_historial.test.sql`.

### La tabla `historial`

- Columnas: `persona_id` / `campana_id` / `propuesta_id` (al menos uno, FK on delete cascade); `actor` → `auth.users` on
  delete set null (null = sistema); `origen` `equipo` \| `sistema` \| `cliente` \| `creador`; `accion` cerrada por
  check; `detalle` objeto ≤ 2 KB; `recuperado`; `fuente` (la fila de origen de lo recuperable, única y fuera de la API).
- La escriben solo los triggers `after … for each row` de:
  - `personas`: usuario, nombre, comuna, nicho, personalidad puestas/quitadas, foto sin ruta; no seg, er, tramo ni
    extra;
  - `ediciones`: edito {campo, despues}; sensibles sin valor (`private.campo_sensible`); la nota no;
  - `cuentas`: alta, baja, usuario;
  - `campanas`: alta, nombre, cliente, fechas, archivada; `brief` sin detalle al cambiar `extra` o `redes`;
  - `campana_creadores`: agrego/quito con los dos ids, estado y `responsable` (S84), leída con `to_jsonb`;
  - `campana_pasos`; `piezas` (registrada / asignada); `propuestas` (alta, estado, selección ≤ 50 ids por lado);
  - `responsables` (no el creador); `enlaces_publicos` (creado / renovado / revocado, sin token);
  - `respuestas_cliente`, `confirmaciones_cliente` y `respuestas_formulario` (sin el comentario ni ningún dato del
    formulario).
- Todos llaman a `private.anotar(accion, detalle, persona, campaña, propuesta, origen, fuente)` (security definer,
  `search_path = ''`, sin EXECUTE para nadie):
  - origen `cliente` si `radar.cambio_del_cliente = 'si'` o lo dice la tabla, `equipo` con sesión, `creador` si el JWT
    es `anon`, si no `sistema`;
  - descarta la fila si la ficha ya no existe (cascada) y un actor que ya no está en `auth.users`;
  - un detalle > 2 KB pierde `antes`/`despues`/listas.
- `private.limpiar_historial()` + pg_cron `limpiar-historial` (`15 4 * * 0`).

### La tabla `notas`

- Exactamente una ficha; `autor` default `auth.uid()`; texto 1–4.000; `menciones` ≤ 20.
- `editada_en` y `borrada_en` los pone `private.firmar_nota`, que también frena con 42501 a quien cambia texto o
  menciones de otro.
- RLS, una política por comando: leer cualquier creador, o la campaña/propuesta visible (una borrada, solo su autor o un
  admin); agregar a su nombre en lo que ve; editar el autor o un admin. Sin DELETE. En Realtime.
- `private.limpiar_menciones` (invoker) deja solo a quien `es_del_equipo` y `puede_ver` (definer, con `grant execute` a
  authenticated).

### La RPC `linea_de_tiempo`

- `linea_de_tiempo(p_tipo, p_id, p_antes, p_limite ≤ 200, p_sistema)` (invoker): `clase` `cambio`/`nota`, más nuevas
  primero, paginada, sin el sistema por defecto, sin las notas borradas de otros (la del autor vuelve con `borrada_en`
  para el Deshacer).
- Cada fila trae `persona_id`, `campana_id` y `propuesta_id` al final, para nombrar al creador y la campaña de cada
  cambio (migración `linea_de_tiempo_fichas`, drop + create con su `grant execute` a authenticated; pgTAP
  `23_linea_de_tiempo_fichas.test.sql`).
- Pagina con (creado, clase, id) del último evento de la página tal como lo ordenó la base (`p_antes_clase`,
  `p_antes_id`; `st.cursor` en `vistas/historial/leer-y-escribir.js`), no solo por la hora: un lote deja muchas filas
  con el mismo `now()` (migración `linea_de_tiempo_cursor`, pgTAP `28_linea_de_tiempo_cursor.test.sql`).
- De un creador lee **toda su familia** (`private.familia(p_id)`: las filas que el Radar funde por usuario), con la
  misma firma: una nota o un cambio guardado con el id de otra fila se ve en la ficha (S108, C3; migración
  `historial_familia`, pgTAP `38_historial_familia.test.sql`). `contarSistema` recibe `ids` y cuenta igual. Las notas
  nuevas van al `p.id` de la persona; el Realtime de la ficha escucha solo ese id.

### Lo recuperado

- `private.recuperar_historial()` (la corre la migración; repetible):
  - la última fila `ediciones.campo = 'nota'` de cada persona (si no quedó vacía) → `notas` con su autor y fecha;
  - ediciones, altas de campañas del Radar y propuestas, pasos hechos, responsables sumados, respuestas del cliente y
    del formulario y piezas `extra.origen = 'radar'` → `historial` con `recuperado`.

## Historial en pantalla (S86)

**La línea de tiempo de cada ficha, con las notas.**

- `calculo/historial.js` (puro, con test):
  - `agruparEventos` (cambios seguidos del mismo actor y origen a ≤ 10 min, `VENTANA_GRUPO_MIN`; una nota corta el
    grupo), `filtrarEventos({ver, sistema})` (las borradas nunca);
  - `textoEvento(e, {tipo, nombres, campanas, propuestas, personas})` con `TEXTOS_EVENTO` por `accion` (sin quién:
    `quienEvento`; un campo sensible sin valor, la misma lista que `private.campo_sensible`; no repite el nombre de la
    ficha donde se muestra);
  - `mencionesDe(texto, equipo)` → `{ids, partes}` (el nombre más largo primero, sin acentos, no una @ pegada a letras),
    `sugerirMencion`, `mencionEnCurso`;
  - `cuandoTexto` / `cuandoAbsoluto` (hora local), `notaAEvento`, `juntarEventos`;
  - `quienesVen` (creador e importada: todo el equipo; campaña del Radar: quien la creó y sus responsables; propuesta:
    dueño y responsables; menos uno mismo; los admins no se conocen acá y la base limpia igual);
  - `cuentaHistorial`, `iniciales`, `PAGINA_HISTORIAL` 50.
- `datos/historial.js`: `leerLineaDeTiempo`, `contarSistema` (HEAD con count en `historial`, null si falla),
  `crearNota`, `editarNota`, `borrarNota` (pone `borrada_en`), `volverNota`, `escucharNotas(tipo, id, alLlegar)` (un
  canal Realtime por ficha, filtrado por su columna) y `COLUMNAS_NOTA`.
- `vistas/historial.js`: `montarHistorial(contenedor, {tipo, id, titulo, alContar})`. Es la entrada: guarda el estado,
  arma y engancha el bloque y registra los clics (`montarHistoriales`). Sus partes, en `vistas/historial/`:
  `pintar.js` (la lista, los filtros, el formulario, `pintarLista`) y `leer-y-escribir.js` (leer, en vivo, la @ y
  escribir, editar y borrar una nota).
  - Guarda el estado por ficha (`ESTADOS`: lo leído, el filtro, el borrador, el foco y el cursor) y, si la vista se
    repinta, mueve el mismo bloque `.histl` al contenedor nuevo (no `.hist`: es el histograma de `radar/`) sin perder
    lo escrito.
  - Refresca en silencio si pasaron 30 s; cierra los canales de los bloques que ya no están (`soltarHistorial` al cerrar
    la ficha).
  - Escribir (`Ctrl/⌘ Enter`), editar en el lugar y borrar pasan por `guardando(…, 'la nota', {id: 'nota:<tipo>:<id>'})`
    y avisan con Deshacer (`escribir-nota`, `editar-nota`, `borrar-nota`).
  - Una nota de otra persona llega sola y, si estás escribiendo, `.hist-llego` (role=status) avisa sin mover el foco.
  - La @ abre un listbox (`teclaCombobox` de `ui/combobox.js`; el textarea lleva `aria-autocomplete`, `aria-controls` y
    `aria-activedescendant`).
  - "Mostrar cambios del sistema (N)" se recuerda con `store` (`radar_historial_sistema`) y vuelve a pedir la primera
    página.
- Dónde va: en la ficha del creador (`#fhistsec` / `#fhist`, debajo de Contacto; `abrirEnHistorial(id)` de
  `vistas/ficha.js`), al final de la campaña (`#cvHist`, con `#cvHistIr` "Historial (N)" en la cabecera, `cuentaDe`) y
  en Scouting (`#scHist`, h3).
- El editor no tiene "Nota del equipo" ([creadores-y-scouting.md](creadores-y-scouting.md)).
- Actividad: `registrar('nota', {<tipo>_id})`. CSS en `pantallas/historial.css`. E2E
  `pruebas/s86-historial-y-notas.spec.mjs`.

## Mi día (S88)

**Lo que le toca a cada persona en un lugar, para todos los roles.**

### La base

- Migración `esperando_cliente`: la RPC `esperando_cliente()` (invoker, `language sql stable`, EXECUTE solo
  `authenticated`): por propuesta en `enviada` que se ve, `enviada_en` (enlace de lista activo más viejo: sin revocar,
  sin vencer, con usos), `ultima_respuesta` y `confirmada` (de cualquier enlace de lista de la propuesta, también
  revocado o vencido).
- pgTAP `25_esperando_cliente.test.sql`.

### Lo puro (`calculo/midia.js`)

- `itemsMiDia` → `{vencido, hoy, proximos, esperando, recordatorios}`, cada ítem
  `{tipo, id, titulo, donde, fecha, dias, accion, …}`; `contarVencidos`, `resumenMiDia`, `cuandoItem`,
  `cfgMiDia`, `DIAS_MIDIA_DEF`, `queProximoPaso`.
- "Hoy" es la fecha de Chile (`hoyISO`, S108 C6), la misma de los recordatorios (`partesChile` y `diaDeChile` de
  `calculo/fechas.js`, S116): un aparato con la hora
  de otro país no mezcla dos "hoy".
- Reglas:
  - campaña mía = `created_by` o responsable (S81); propuesta mía = `owner` o responsable;
  - un creador con `responsable` (S84) es solo de esa persona, sin él de los de la campaña; un paso con `responsable`,
    igual;
  - no cuentan archivadas, cerradas (a mano o con `piezas`), pools ni `rechazo`;
  - despacho "entregado" = `fecha + dias_entrega` si `fecha` cae entre `desde − 15` y `hasta`; aparece a los
    `dias_publicar` sin pieza publicada (`top_posts` con `cid`, plan `publicada` o estado `publico`); el más nuevo por
    campaña y creador.
- Los tres días en `CFG_DEF` (`estado.js`, enteros 0–90, `cfgEnRango`) y en Ajustes.

### Las vistas

- `vistas/midia-resumen.js` (viene al entrar): `creadoresEnMemoria` (de `p.hist` y `p.top_posts`),
  `itemsDe(yo, esperando)`, el número de `#navMiDia` (`.cuenta` con "N vencidos" para el lector) y `lineaMiDia` en el
  banner de `vistas/alertas.js`. Se pone al día con `radar:datos`, `radar:pasos`, `radar:plan` (de `vistas/plan.js`) y
  `visibilitychange`.
  - **La línea va al final del banner**, debajo de la cabecera (`.hal-cab`) y de su lista; `pintarCuentaMiDia` la
    agrega con `beforeend`. Los vencidos se arman con los pasos, que llegan después de pintar el Home: arriba, la línea
    bajaba la cabecera 47 px al aparecer (S44: al llegar el dato no se corre nada; E2E 44.1). Decidido el 2026-12-01
    al arreglar la CI de la v5, a revisar por el dueño. Tests: `alertas-midia.test.js`, `midia-resumen.test.js`.
- `vistas/midia.js` (carga aparte, `cargadores.js` clave `midia`, precarga en reposo) + `pantallas/midia.css`:
  - grupos; Hecho (`marcarTareaHecha` de alertas.js) → "¿Qué sigue?" (`crearPasos` + `sumarPasos`; Deshacer `borrarPaso`
    + `quitarPasos`, acción `proximo-paso`);
  - Mover fecha (`moverFechaPieza` de plan.js); Copiar enlace (`enlaceReciente` de ui/enlace-publico.js: solo el creado
    en esta sesión);
  - Abrir campaña con la fila marcada (`.md-marcada`, se vuelve a marcar si la campaña se repinta) y "Ver el día de"
    (admin, `equipo_asignable`).
- `esperando_cliente` se pide al abrir y cada 10 min con la vista abierta.
- La carga pide `despachos.fecha` (solo quien carga despachos: admin; el equipo no ve ese grupo).
  `TABLAS_DE_VISTA.midia`. ⌘K "Mi día".
- E2E `pruebas/s88-mi-dia.spec.mjs`.

## Recordatorios (S89)

**Recordatorios personales sobre un creador, una campaña o una propuesta.**

- Migración `recordatorios`: tabla `recordatorios` (dueño `auth.uid()`, exactamente una ficha, `texto` ≤ 280, `para`,
  `pospuesto`, `hecho_en`; FK on delete cascade a la ficha y a la cuenta).
  - RLS por dueño como `filtros_guardados` (ni un admin ve los de otro); crear exige ver la ficha (S81); GRANT por
    columna.
  - Tope de 200 sin hacer (`private.tope_recordatorios`, `VR012`).
  - pgTAP `26_recordatorios.test.sql`.
- `calculo/recordatorios.js`: `opcionesRecordar`, `opcionesPosponer`, `posponer`, `estadoRecordatorio`,
  `contarPospuestos`, `cuandoRecordatorio`, `diaCorto` (la hora de Chile, con `instanteChile`/`partesChile` de
  `calculo/fechas.js`, probados en los cambios de hora de abril y septiembre), `recordatoriosDe`, `fichaDe`,
  `queRecordatorio`. La tecla H está en el registro de atajos (S90).
- Carga: `recordatorios` (opcional; los sin hacer y los hechos de los últimos 7 días, `RECORDATORIOS_HECHOS_MS`) →
  `T.recordatorios`; va a la copia local.
- `datos/recordatorios.js`: crear, posponer, marcar y borrar, con `anotarFilas`/`quitarFilas`.
- `vistas/recordatorios.js` (viene al entrar):
  - `botonRecordar(ficha)` y `lineasRecordatorios(ficha)` (contenedor `[data-rec-lineas]` que se repinta con
    `radar:recordatorios`);
  - el `<dialog id="recDlg">` anclado al botón (abajo a < 700 px), `posponerUno`, `marcarHecho`;
  - acciones `rec-abrir`, `rec-posponer`, `rec-hecho`, la acción del atajo `recordar` (H) y `fichaParaRecordar` (la
    ficha la da `main.js`: la del creador, la campaña a la vista o la propuesta abierta).
- Dónde: en la ficha del creador, la cabecera de la campaña y `#scRec` en Scouting.
- Mi día: `itemsMiDia` pone los vencidos y de hoy en `vencido`/`hoy` y los que vienen en `recordatorios`
  (`accion: 'recordatorio'`, `hora`, `pospuesto`, `ficha`); el chip `#mdPospuestos` filtra; `md-ficha` abre la ficha.
- Deshacer: `crear-recordatorio`, `posponer-recordatorio`, `recordatorio-hecho`. ⌘K "Recordarme sobre…". CSS
  `pantallas/recordatorios.css`.
- E2E `pruebas/s89-recordatorios.spec.mjs`.

## Favoritos y recientes (S91)

**La estrella de cada persona y las últimas fichas abiertas.**

- Migración `favoritos`: tabla `favoritos` (`owner` default `auth.uid()` on delete cascade, `tipo`, `ref` texto sin FK,
  `orden`; PK `(owner, tipo, ref)`).
  - RLS por dueño como `filtros_guardados`; GRANT por columna (crear `tipo, ref, orden`; editar `orden`).
  - Tope de 50 (`private.tope_favoritos`, `VR013`) y `private.limpiar_favoritos()` con pg_cron `limpiar-favoritos`
    (domingos 04:30 UTC).
  - pgTAP `27_favoritos.test.sql`.
- Carga: `favoritos` (opcional) → `T.favoritos` (sin id: `reemplazarDatos` la reemplaza entera; no cambia en vivo); va a
  la copia local.
- `datos/favoritos.js`: `marcarFavorito` y `quitarFavorito` (con `anotarFilas`/`quitarFilas` por la clave).
- Lo puro:
  - `calculo/favoritos.js`: `esFavorito`, `ordenNuevo`, `fichasDeBarra` (hasta `TOPE_BARRA` = 7, sin las fichas que no
    se ven), `estrella`, `queFavorito`;
  - `calculo/recientes.js`: `sumarReciente`, `recientesDe`, `TOPE_RECIENTES` = 10;
  - `calculo/paleta.js`: los grupos `favorito` y `reciente` (`marcarFichas` marca copias; con la consulta vacía van
    primero; con texto un favorito gana el desempate).
- `vistas/favoritos.js` (viene al entrar):
  - `botonFavorito(ficha)` (`aria-pressed`, tooltip con la S), `alternarFavorito` (al tiro, `guardando` con
    `reintentar`, `avisar` con Deshacer: `agregar-favorito` / `quitar-favorito`);
  - un creador se compara por su id de hoy (`PID`, S108 C3): el favorito guardado con otro id del mismo creador prende
    la estrella y quitarlo borra la fila con su `ref`; `fichasAlDia` deja la barra y ⌘K con el id de hoy, sin repetir;
  - la sección `#bFavs` de la barra (desde 1100 px; plegada, solo la inicial) y `#mFavs` en el menú (bajo 1100 px);
  - `anotarReciente` (la ficha del creador, `abrirCampanaVista` y `scAbrirPropuesta`; `store` `radar_recientes` con el
    uid de quien entró), `recientes()`, el atajo `favorito` (S) y el evento `radar:favoritos`.
- `main.js`: `montarFavoritos({fichaActual, ir, verTodos})` y las fuentes de ⌘K con `favoritos` y `recientes`;
  `montarPaleta` devuelve `abrir`.
- CSS `pantallas/favoritos.css`. E2E `pruebas/s91-favoritos-y-recientes.spec.mjs`.

## Avisos: la bandeja (S92)

**Lo que te toca, dentro del Radar y sin correo, push ni sonido.** Migración `avisos`; pgTAP `31_avisos.test.sql`.

### La tabla `avisos`

- Columnas: `para`; `tipo` (`cliente_respondio`/`cliente_confirmo`/`creador_respondio`/`asignacion`/`mencion`, más
  `cliente_reviso` de S97); `de` (null: el cliente o el creador); la ficha; `nota_id`; `detalle`
  `{n, acepta?, aceptan?, que?, paso_id?}` sin nada escrito por el cliente o el creador; `leido_en`, `archivado_en`,
  `creado`.
- RLS por `para` (lee, marca y borra los suyos; ni un admin ve los de otro), **sin INSERT** por la API; GRANT de UPDATE
  solo `leido_en, archivado_en`; en `supabase_realtime`.
- La escriben solo los triggers (security definer en `private`, `search_path` vacío) con
  `private.avisar(para[], tipo, detalle, ficha…, nota, suma)`: destinatarios sin repetir, del equipo y **menos quien
  hizo la acción** (sin sesión no hay asignaciones ni menciones). `private.a_cargo(campaña, propuesta)` = responsables +
  quien la creó.
- **Agrupados:** un aviso sin leer que suma `detalle.n` y sube `creado`, `on conflict` sobre el único parcial
  `avisos_agrupados_key ... nulls not distinct`:
  - `cliente_respondio` por propuesta (cambiar una decisión con el aviso sin leer suma 0);
  - `creador_respondio` por campaña (con `aceptan`);
  - `asignacion` de creadores por campaña (S103: el Deshacer de "Asignar a…", `asignar_creadores` con `p_revisar`,
    pone la marca `radar.deshacer`; `private.avisos_asignacion` no avisa al de antes y le descuenta a quien la recibió
    por error esa asignación de su aviso sin leer, o lo borra si era todo);
  - `cliente_reviso` por campaña (S97).
  - Las asignaciones de campaña, propuesta y paso van sueltas (por eso el índice no las cubre).
- `private.marcar_aviso` (before update): la hora la pone la base, archivar deja leído y volver a sin leer no choca con
  un agrupado nuevo.
- `private.limpiar_avisos()` con pg_cron `limpiar-avisos` (domingos 04:45 UTC): leídos de más de 90 días.

### La app

- Carga: `avisos` (opcional; solo los sin leer ni archivar) → `T.avisos` (`reemplazarDatos` la reemplaza entera); **no
  va a la copia local** (`TABLAS_FUERA`).
- `calculo/bandeja.js`: `textoAviso(a, {nombres, campanas, propuestas, creadores, pasos})`, `destinoDe` →
  `{tipo, id, ancla}` con `nota:`, `creador:` o `paso:`, `porDia` (Hoy, Ayer, Esta semana = 2 a 7 días, Antes),
  `contarNoLeidos`, `cuentaCampana` ("9+"), `rotuloCampana`, `separarBandeja`, `normalizarAviso`/`aplicarAviso` para lo
  que llega en vivo, `conAvisoBreve` (menciones y pasos), `queMarcar`.
- `datos/avisos.js`: `leerAvisos({antes, limite: 50})`, `marcarLeidos`, `marcarSinLeer`, `marcarTodoLeido`,
  `archivarAviso`, `desarchivarAviso`.
- En vivo: `escucharAvisos({alAviso, alVolver})` de `datos/vivo.js`; al volver a quedar suscrito se releen los sin leer
  (`leerTablas(['avisos'])`).
- `vistas/bandeja.js` (viene al entrar):
  - la campana `#bAvisos` (número, `aria-label` con el número entero, `data-sin-leer`);
  - el `<dialog id="bandeja">` anclado bajo la campana (de lado a lado bajo 700 px; foco al título, Esc devuelve el
    foco);
  - `irAviso` (cierra, marca leído sin aviso breve, abre con el `ir` de `main.js` —`irAFicha`, el mismo de favoritos— y
    resalta el ancla con `.bd-destacado`);
  - `marcarTodo` y `archivar` (con `guardando` y `avisar` con Deshacer: `leer-avisos`, `archivar-aviso`);
  - el aviso breve con "Ver" (menciones y pasos; las demás asignaciones ya avisan con S81/S84), el atajo `ir-bandeja` (G
    luego B) y la línea `#mdAvisos` de Mi día;
  - los nombres del equipo salen de `leerEquipo` (`equipo_asignable`). `avisosDeBandeja()` para los E2E.
- CSS `pantallas/bandeja.css` (la cuarta columna de la barra desde 1100 px). E2E `pruebas/s92-avisos.spec.mjs`.

### Un tipo de aviso nuevo

- Se agrega en el `check` de la tabla, en un trigger y en `textoAviso` / `destinoDe`.
