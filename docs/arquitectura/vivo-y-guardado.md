# Cambios en vivo, guardado y Deshacer

Cómo se guarda el trabajo del equipo, cómo se muestra que se está guardando, cómo se deshace y cómo llegan los cambios
de los demás. Las reglas para código nuevo están en [reglas-del-codigo.md](reglas-del-codigo.md). El recorrido
completo de cada pantalla está en `docs/historia/historia-por-slice.md`: "Deshacer siempre a la vista", "Cambios en
vivo en B (S47)", "Lo propio no se pisa (S62)", "Guardados que no se pierden", "Aviso con un guardado que falló" y
"Pulido de guardados".

## Guardar el trabajo del equipo (`datos/trabajo.js`, S19)

- `trabajo.js` es la entrada (las vistas importan de ahí); el código está por tema:
  - `datos/pedir.js`: `pedir`, `ErrorGuardado`, `errorGenerico`, `alMenosUna`, `solo` y `alDia` (las filas que vuelven
    a memoria, S62);
  - `datos/trabajo-creadores.js`: altas, ediciones, el contacto que corrige el editor (`guardarContacto`, S112),
    personalidad, audiencia, redes y fotos;
  - `datos/trabajo-campanas.js`: campañas, quién está en cada una, quitar y su Deshacer, el lote (S84) y los pasos;
  - `trabajo.js`: las propuestas, `leerEsperando` e "Importar mis datos" (`importarTrabajo`).
- Guarda altas, ediciones, personalidad, audiencia, campañas y propuestas, y lanza `ErrorGuardado` con su `tipo`.
- Las propuestas se guardan con la versión leída.
- **Pasos manuales de cada campaña** (S32): `leerPasos`, `marcarPaso` y `crearPasos(campanaId, pasos)` (lo usa S38).
  `desmarcarPaso(id, hechoEn)` es el Deshacer de "Marcar como hecho": solo si sigue con esa marca; si no, null.
- `leerEdiciones(personaId)`: el historial de ediciones de una persona, para revisar antes de deshacer.
- **Estado de un creador:** `guardarEstadoCreador(campanaId, personaIds, estado)` escribe
  `campana_creadores.extra.estado`, atómico por la RPC `guardar_estado_creador`; cambia las filas de todos los ids de
  una persona fundida (S61) y acepta `rechazo` ("No aceptó"). En lote: `guardarEstadoCreadores` / `asignarCreadores`
  (S84, [campanas.md](campanas.md)).
- **Quitar un creador:** `quitarCreador(campanaId, personaIds)` llama la RPC `quitar_de_campana` y devuelve
  `{filas, plan, papelera}` (saca las filas y el plan de memoria). Los errores: VR002 → `ErrorGuardado` 'conflicto' con
  `motivo: 'publicaciones'`, VR003 → `motivo: 'importada'` (tabla `RAZONES`).
- Su Deshacer, `restaurarCreadores({filas, plan, papelera})`, vuelve a crear las filas con todo menos `updated_by`
  (23505 si alguien ya lo volvió a agregar) y devuelve sus piezas desde la papelera de la base con
  `restaurarPiezasPlan` (S103: idénticas, con su mismo id, estado y comentarios). Si no vuelven (pasaron 24 h, o no hay
  papelera), `planFalto` y la nota `textoSinPlan`. Devuelve también el responsable.
- **VR015** (S103, `restaurar_piezas_plan`): `ErrorGuardado` 'conflicto' con el motivo (`vencida`, `no_existe`,
  `no_es_tuya`) y su frase (`NO_SE_DEVUELVE`); el Deshacer de "Quitar" de una pieza la muestra como su motivo.
- **Personalidad:** `cambiarPersonalidad(id, etiqueta, poner)` (bug #16) pone o quita UNA etiqueta con la RPC
  `cambiar_personalidad` (migración `cambiar_personalidad`, security invoker, atómica sobre la lista que hay en la base:
  no borra lo que otro etiquetó después de la carga; pgTAP `17_cambiar_personalidad.test.sql`). `guardarPersonalidad`
  con la lista entera queda solo para "Importar mis datos".
- La aprobación de piezas traduce sus errores con `motivoAprobacion` ([campanas.md](campanas.md)).
- Cada guardado pide de vuelta sus filas y las junta en memoria (`alDia`), para que un cambio en vivo no lo deshaga.
- **Falta de red (S106):** `traducir` usa `esFallaDeRed` de `calculo/red.js` con el `status` de la respuesta (0 si no
  llegó): también el "Load failed" de Safari sale como 'red' ("Sin conexión: no se guardó…", reintentable y con aviso
  al cerrar). Un pedido que `datos/cliente.js` no dejó salir como anónimo (R8, sesión sin renovar) también es 'red',
  con el mensaje `MSJ_SESION_SIN_RENOVAR`; antes llegaba a la base y volvía como 'permiso' (definitivo).
- La copia local se deja al día como mucho cada 60 s, en reposo y al ocultar la pestaña (S106, R9;
  [datos-y-carga.md](datos-y-carga.md), "La copia local").

## El indicador de guardado (`ui/guardado.js`, S19)

- El indicador "Guardando… / Guardado / Sin conexión" de la barra.
- `guardando(promesa, 'qué', {id, reintentar})` lo muestra y devuelve `{ok, valor}` o `{ok: false, error}` sin lanzar.
- `guardadosPendientes()`, `conPausa` (con `conPausa(...).programado()`), `fallasDeGuardado()` (cuántos fallaron y el
  último error) y `avisoAlCerrar`, que pregunta con `hayPendientes` del indicador, síncrono.
- **Lo que no se guardó se cuenta por `que` y registro:** `guardando(p, que, {id})`. Sin `id`, solo por `que`: lo que
  crea un registro nuevo, la configuración del equipo, las cifras de una importación.
- Cada falla sale cuando eso mismo se guarda bien, con `yaNoFaltaGuardar(que, id)`, o al cerrar ese error de la barra
  (la barra pasa al anterior). El aviso al cerrar (`beforeunload`) pregunta también con eso (`haySinGuardar()`), y con
  `scSinGuardar()` de Scouting.
- La barra (S107): `#guardado` es un `<span role="status">` con el estado y `#guardadoAcc`, al lado, un `<button>` que
  aparece solo con un error a la vista. `pintar(estado, texto, boton)` recibe qué hace: `'reintentar'`, `'cerrar'` o
  `''` (guardando, guardado o solo "Sin conexión"). El botón llama a `alClic`. Bajo 1100 px, un error o "Sin conexión"
  va en su propia franja, abajo de la barra de arriba (solo CSS: `.guardado-fila`, ver
  [estilos-y-ui.md](estilos-y-ui.md)); `pintar` no cambia.
- Con `reintentar` (la propuesta de Scouting: `scReintentar`; un favorito…) el error dice "Aprieta Reintentar" (con el
  dedo, `pointer:coarse`, "Toca Reintentar": el `verbo` de `crearIndicador`, S113) y el botón Reintentar lo reintenta
  (`alClic`) en vez de descartarlo; sin él, el botón dice "Cerrar" y descarta el error.
- **Dónde se ve el error (S113, UX-1).** Desde 1100 px la barra es la lateral y su pie (con el aviso) quedaba fuera de
  la pantalla a 1280×860 y 1440×900; en el celular, la ficha abierta tapa la barra de arriba (y la deja `inert`). Por
  eso un error con botón (`boton` no vacío) se pinta también en `#guardadoFranja`, un hijo del `body` justo después de
  `</header>`: el mismo texto (`#guardadoFranjaTxt`), el mismo botón (`#guardadoFranjaAcc`, que llama a `alClic`) y una
  ✕ (`#guardadoFranjaX`, solo con Reintentar) que oculta la franja sin tocar el error: sigue en la barra y en
  `haySinGuardar()`. Una falla nueva (`fallas().n` mayor que cuando se cerró) la vuelve a mostrar. Se va sola cuando ya
  no hay error a la vista; si tenía el foco, pasa a `#guardado`. No es otro `role="status"` (el de la barra ya lo
  anuncia). `capa.js` la deja fuera del `inert` (`LIBRES`). Dónde va según el ancho: [estilos-y-ui.md](estilos-y-ui.md).

## Avisos breves y Deshacer

- `ui/avisos.js` y `ui/deshacer.js` (S44): los avisos breves, el historial de "Deshacer" y el botón `#bDeshacer`. Toda
  acción que cambia datos avisa con `avisar(texto, {deshacer, que})`; un lote es una sola entrada.
- Lo puro en `calculo/deshacer.js`: `crearHistorial`, `crearDeshacedor`, `TOPE_DESHACER`, `estadoBotonDeshacer`,
  `esAtajoDeshacer`, `queDeAviso`, `resultadoDeshacer` (acepta `{ok: true, nota}` y el aviso suma la nota: "1 lo cambió
  otra persona después…"), `textoDeshecho`, `textoNoDeshecho`, `motivoDeError`.
- `calculo/avisos.js`: los textos de los avisos (`textoAviso(accion, detalle)`). Qué se deshace no está en una lista:
  lo decide quien guarda, que pasa `deshacer` al aviso solo si tiene con qué volver atrás (COD-1, S114).
- `calculo/ediciones.js`: `filasEdicion`, `correccionesDe`, `vigentesDe`, `cambiadosDesde`, `textoBorrarCorrecciones`
  (revisar y deshacer correcciones de una ficha).

### Lo que no se deshace

Su aviso no trae "Deshacer", a propósito:

- **Crear o editar una campaña:** editar mezcla el brief en `extra` y una llave nueva no se quita con el mismo guardado.
- **"Agregar a campaña…" de a uno:** sacar las filas borraría el estado, el formulario o las piezas que se les pongan
  después. El de lote (S83) sí: quita solo las filas que acaba de crear, que aún no tienen nada.
- **Importar** (cifras o datos): muchas filas sin versión.
- **La foto y las redes de un creador:** viven en Storage y en `cuentas`.
- **Revocar un enlace:** no tiene vuelta atrás en la base.
- **Desmarcar una tarea hecha** (`desmarcar-tarea`): volver a marcarla la firmaría quien deshace, a esa hora (la base
  pone `hecho_por` y `hecho_at` al marcar y el cliente no puede escribirlos).

Lo que sí se deshace y toca algo que otra persona pudo cambiar después (la versión de la propuesta o de la campaña, el
historial de ediciones, la marca de hecho) lo revisa antes y, si cambió, no se deshace y lo dice.

## Cambios en vivo (S47)

- `datos/vivo.js`: `escucharCambios({alCambio, alVolver})` abre un canal de Realtime con las tablas de `TABLAS_VIVO`;
  `escucharAvisos({alAviso, alVolver})` agrega `avisos` al mismo canal (si ya estaba abierto, lo reabre);
  `dejarDeEscuchar`, `releerTablasVivo`, `leerNombresEquipo`, `leerPiezasDe`.
- `calculo/vivo.js`: `TABLAS_VIVO` (hoy `campanas`, `campana_creadores`, `campana_pasos`, `propuestas`, `responsables`,
  `piezas_plan`), `TABLAS_DE_VISTA` (qué tablas repintan qué vista), `quienCambio`, `textoAviso` ("El cliente aprobó /
  pidió cambios en una pieza de…" cuando cambia el cliente).
- `vistas/vivo.js`: aplica los cambios, `alCambioResponsables` (al asignado se le releen las tablas en vivo y las piezas
  de esa campaña, y sale "Te asignaron a «X»", clave de aviso `asignacion`; al que quitan, "Ya no eres responsable de
  «X»") y `creadorAsignado` junta por campaña "Te asignaron N creadores en «X»". Al quedar suscrito (`alVolver`)
  relee las tablas en vivo (bug #17), salvo la primera vez si la carga completa terminó hace menos de 2 s (S115,
  CAR-6: `marcarCargaCompleta` y `msDesdeLaCarga` de `datos/memoria.js`, que anota `arranque.js`); tras un corte,
  siempre.
- El repintado de la vista abierta (`repintarVista` de `main.js`) pasa por `conservarFoco` (`ui/foco.js`): si el foco
  estaba en un nodo que el repintado reemplazó (el título de la campaña, una tarjeta del tablero) y quedó en el
  `<body>`, vuelve al nodo nuevo (por su id, su `data-accion`/`data-id` o su `data-pid`). En la campaña, el HTML se pone
  dentro de `pintandoCampana` (`vistas/tablero.js`): el focusout de la tarjeta vieja no suelta la levantada con el
  teclado (2026-12-01, fallas 11 y 40 de la CI de v5).
- Con un campo en foco (escribiendo), un cambio en vivo no se repinta hasta salir del campo, y en la campaña cuenta como
  edición pisada ("Actualizar"). Un input de solo lectura o desactivado no cuenta (`editable` de `vistas/vivo.js`): el
  link recién creado de "Compartir revisión con el cliente" queda elegido con el foco y la aprobación del cliente se ve
  al tiro (falla 42). Mientras hay un puntero apretado (un clic, un arrastre del tablero) tampoco se repinta: se
  repinta al soltar (pointerup); repintar entre el mousedown y el mouseup reemplazaba el botón y el clic se perdía
  (s88 88.2, "¿Qué sigue?") o soltaba la tarjeta arrastrada (s93 93.1).
- `reemplazarDatos` (`app/estado.js`) copia antes de vaciar (`vaciarEn`): el rearmado desde las filas en memoria
  (`adaptar(filasActuales())`) trae el mismo objeto `bench` que `BENCH`, y lo dejaba vacío (EMV por impresión sin valor;
  fallas 3 y 17).
- Realtime publica además `notas`, `capturas`, `pieza_comentarios` y `respuestas_cliente` para quien las escucha aparte
  (Historial, captura, panel de la pieza, Scouting).
