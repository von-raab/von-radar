# Creadores y scouting

Buscar y comparar creadores, la ficha y su editor, Audiencia, Scouting (las propuestas) y la selección múltiple con
acciones en lote. Lo que se comparte con el cliente desde Scouting está en
[paginas-publicas-y-formulario.md](paginas-publicas-y-formulario.md).

## Las personas

- Una **persona** es un creador; puede tener varias cuentas (`cuentas`, una por red) y varias filas de `personas`
  fundidas en una sola por su usuario.
- `calculo/personas.js`: `agruparPersonas`, `fundirPersonas`, `baseEstable`, `normU0`, `tramoDe`, `rangoTramo`,
  `rangoDeTramos` (el rango que cubre unos tramos), `TRAMO_ORDEN`, `TRAMO_LBL`, `TIER`, `EDADES`; `personaDeCuenta` (la
  fila de `personas` de una cuenta, que en un creador fundido no es la de la base).
- **El id de un creador fundido es estable** (S108, C3): `baseEstable` elige la fila de un alta manual o, si no hay, la
  de menor id, sin mirar seguidores (un import que da vuelta las cifras ya no le cambia el id). La foto y lo que no se
  calcula siguen saliendo de la medida con más seguidores. `p.ids` trae la base primero.
- `estado.js` arma `P` (personas ya fusionadas) y `PID`, **con cada id de `p.ids`**: lo guardado con el id de otra
  fila del creador (favorito, recordatorio, pieza, etiquetas, una selección) lleva a la misma persona. Una persona
  nueva entra con `agregarPersona` y sale con `quitarPersona`, las dos con todos sus ids.
- Lo que se guarda por fila y la ficha junta: las etiquetas de personalidad (`persDe` une las de todas las filas;
  `persDeFila`, una; poner va al id de la persona y quitar, a la fila que la tiene; el lote quita en todas), el
  Historial (`linea_de_tiempo` con `private.familia`, [historial-avisos-mi-dia.md](historial-avisos-mi-dia.md)) y los
  contactos (`ponerContactos`). Las ediciones de la plantilla siguen por `p.id`.

## ER y estadística

- `calculo/engagement.js`: `erOkDe`, `erDesdePct`, `percentilEmp`, `erBin`, `ER_BINS`.
- **ER imposible:** `ER_IMPOSIBLE` (1, es decir 100 %), `erImposible` y `erConfiable(er, tope)`: un número desde 0,
  hasta el tope y bajo 100 %; es lo que entra en promedios, rankings y ajustes.
  - `erOkDe` la usa, así que un ER imposible nunca es confiable aunque un admin suba `er_tope` (Ajustes deja hasta 500
    %).
  - `erParaCliente`: lo que ve el cliente, el ER si es posible, si no null.
  - `ER_A_REVISAR`, `porQueErImposible` (el porqué de la marca) y `erFueraDeRango` (la observación del Home).
  - `fundirPersonas` no promedia un ER imposible y `erDudosoDe` deja a revisar a quien tenga uno; `fitER` y
    Estadística/Audiencia usan `erConfiable`.
  - En pantalla, con `erHtml`; en lo que se copia o imprime, con `erCopia` ([estilos-y-ui.md](estilos-y-ui.md)).
- `calculo/estadistica.js`: `logStats` (ignora lo que no es finito), `mediana`, `erf`, `Phi`, `ajusteLineal`, `fitER`,
  `porSeguidor` (una cifra por pieza sobre los seguidores de su cuenta, sin las de 0 seguidores); y lo de Estadística,
  `calceDelModelo`, `tarifaSugerida` y `concentracion`.
- `calculo/plantilla.js` (S34): `engPor100`, `engPor1000`, `ultimasPiezas`, `promedioUltimas`, las medidas de la
  plantilla. El rango de cada tramo es `rangoTramo` en `personas.js`.
- `calculo/rut.js`: `rutValido`.

## Creadores (`vistas/creadores.js` y `vistas/creadores/`)

- `creadores.js` es la entrada: engancha los controles de la vista (`montarCreadores`: el buscador `#q`, el orden, la
  comuna y el contenido, el rango de seguidores, el paginador y "Vista lista") y reexporta lo que usan las otras vistas
  y `main.js`. Las partes, en `vistas/creadores/`:
  - `busqueda.js`: el texto, las etiquetas de red, los atajos del rango, `filtrar`, `ciudadesTop`; y lo que comparten
    las partes: la página (`pagina`, `irAPagina`, `primeraPagina`), los resultados de la última búsqueda
    (`resultados`) y `repintar()`, que llama al `render` de `resultados.js` (se lo entrega con `fijarRender`, como
    `fijarIrA`): así las partes repintan sin importarse en círculo.
  - `resultados.js`: la plantilla (`carta`, `badges`, `d1`), `render` (la grilla o la lista) y el paginador; qué
    números de página se muestran es `paginasAMostrar` de `calculo/paginador.js`.
- **La plantilla es un `<article>`** (S117, UX-9): `carta(p, {accion})` arma `<article class="carta"
  aria-label="Plantilla de @x" data-accion=…>` sin `role` ni `tabindex` (antes un `role="button"` con los enlaces de
  las redes adentro: el lector oía solo "Plantilla de…, botón"). Lo que se enfoca es el botón del nombre
  (`.carta-abrir`, con la misma acción: "Abrir la plantilla de @x" o, armando una campaña, "Elegir a @x"); el clic en
  el resto de la tarjeta sigue haciendo lo mismo (su `data-accion`), y las redes, el ⇄ y la casilla, lo suyo. En la
  ficha va con `accion: ''` (sin botón). El foco se marca en `.item` (`:has(.carta-abrir:focus-visible)`) y, al cerrar
  la ficha, vuelve al botón. Sin piezas, el globo de "Likes collab" dice "Sin piezas con nosotros todavía" (UX-15).
- **Buscar en el celular** (S117, UX-7): bajo 700 px, Buscar (y Enter en `#q`) lleva al título de los resultados
  (`#rtit`, `tabindex="-1"`) justo debajo de la barra sticky, con el foco ahí: el teclado se cierra. En el computador
  el foco sigue en `#q`.
- **"Vista lista"** (`#bLista`) va en `.rbar`, junto a Comparar y Crear campaña (S117, UX-3; antes en el pie de la
  barra lateral). Nace `oculto` y `main.js` lo muestra solo en Creadores.
  - `seleccion.js`: armar una campaña desde la búsqueda y la selección en lote con su barra (abajo).
  - `guardados.js`: los filtros guardados (S42).
- El rango de seguidores `F.segDesde`/`F.segHasta` (S34) y las etiquetas sin los tres flags.
- La categoría es una sola fila, sin etiquetas de tramo; los atajos del rango (`#fSeg [data-tramo]`). Un tramo que llega
  a `F.tramo` por otro lado (el inventario de Estadística, un filtro guardado de antes) pasa a su rango en `render`
  (`tramoComoRango`; los guardados con `categoriaComoRango` de `calculo/filtros.js`).
- El modo "armar campaña" llena el `SEL` de `campanas.js`. En "Agregar creadores" (`armarEnCampana`, S84), `F.ocultarEn`
  va puesto por defecto con la casilla `data-armar-ocultar`, y al salir vuelve el de antes.
- La fecha de los datos en `#rc` (S94, [publicaciones-y-cruce.md](publicaciones-y-cruce.md)).
- `primeraPagina()` pone en 1 la página de Creadores desde otra vista.

## La ficha (`vistas/ficha.js`)

- Personalidad al comienzo con el "+", cifras de la plantilla v2 y Contacto con cinco datos (S35).
- Contacto, para todos, con `ui/contacto.js`: la ficha de envío con RUT, dirección, comuna y ciudad, y "Más datos".
  - `contactoHTML(p, {estado})`: 'listo', 'cargando' con "Cargando el celular, el mail, el RUT y la dirección…" o
    'error' con "Reintentar" (`data-accion="contacto-reintentar"`); sin la fila no ofrece copiar. `contactoTexto`, el
    texto copiable.
  - Lo puro en `calculo/contacto.js`: `CONT_CAMPOS`, `CONT_ENVIO`, `fichaContacto` (qué va en "Ficha de envío" y en "Más
    datos" y qué falta para enviar), `estadoRut`, `faltaTexto`, `editadosCon`.
  - Cómo llega la fila de contacto: [datos-y-carga.md](datos-y-carga.md), "Contactos a pedido".
- El Historial va debajo de Contacto (`#fhistsec` / `#fhist`; `abrirEnHistorial(id)`), ver
  [historial-avisos-mi-dia.md](historial-avisos-mi-dia.md).
- La cabecera (S117): bajo el nombre, `subFicha(p)` (nombre real, categoría, seguidores y cuentas; el id de Lefty ya
  no va ahí, UX-17: es la última fila de "Más datos" de `contactoHTML`, "Id de Lefty", y no entra en lo que se copia).
  En el celular (bajo 700 px, UX-8) la plantilla (`.fcartaw`) no sale y debajo del nombre van dos saltos
  (`saltosFicha`, `data-accion="ficha-ir"`): Contacto (`#fcontactosec`) e Historial (`#fhistsec`); abren la sección,
  la traen arriba y dejan el foco en su `<summary>`.
- La frescura de las cifras (`frescuraHTML`, `.ffresca`) y los seguidores por red (`#fseg`):
  [publicaciones-y-cruce.md](publicaciones-y-cruce.md) y [captura-apify.md](captura-apify.md).

## El alta y el editor (`vistas/alta-editor.js` y `vistas/alta-editor/`)

- `alta-editor.js` es la entrada (`montarAltaEditor`, con las acciones `personalidad` y `ed-historial`) y reexporta lo
  de antes. Las partes, en `vistas/alta-editor/`:
  - `personalidad.js`: las etiquetas de personalidad (`persDe`, `persChips`, `persAgregar`, `persToggle`…).
  - `alta.js`: "Agregar creador a mano" (`abrirAlta`). La persona que se arma con lo escrito (`manAPersona`), el
    engagement como se guarda (`erGuardable`) y el enlace de cada red (`linkDeRed`) son de `calculo/alta-manual.js`.
  - `ediciones.js`: lo editado en memoria (`EDITS`, `aplicarEdit`), los contactos a pedido y volver una edición atrás
    (`volverEdicion`; y `volverContacto`, S112).
  - `editor.js`: el editor de la plantilla (`abrirEditor`, `filaRed`, `redesDelEditor`; el guardado, que desde S112
    parte lo de contacto con `separarContacto`).
- La lista de redes del editor escribe `cuentas`: el equipo agrega redes y solo un admin corrige el usuario de una
  existente (S35); `persAgregar`.
- **Lo guardado en el editor va a la persona que está en `PID` al volver de cada espera** (`actual()`, bug #9): un
  cambio en vivo o la carga real arman personas nuevas.
- Los seguidores y la tarifa del alta (`MAN_CAMPOS`) y la tarifa del editor (`ED_NUM`) llevan `data-num` y se leen con
  `leerCampoNum`: "150.000" es ciento cincuenta mil; lo que no se entiende (o unos seguidores en cero) no se guarda y el
  error queda en su campo; la tarifa editada se guarda ya leída ("150000").
- El editor no tiene "Nota del equipo" (`ED_NO_MUESTRA`): la nota vieja se conserva al guardar y no pisa
  `nota_equipo`, que se llama "Nota de la planilla" (`CONT_CAMPOS` de `calculo/contacto.js`). Las notas van al
  Historial (S86).
- Los contactos a pedido (`pedirContacto`, `estadoContacto`): [datos-y-carga.md](datos-y-carga.md).
- **RUT, teléfono, correo y dirección van a `contactos`, no a `ediciones`** (S112, SEG-1). Al guardar (`editor.js`),
  `separarContacto` (`calculo/ediciones.js`) parte lo escrito: lo de contacto que cambió contra lo que trae la base va a
  `guardarContacto` (RPC `guardar_contacto`, esperado con `guardando()`, como las redes y la foto: si la base no lo
  acepta, el editor sigue abierto y dice "No se pudieron guardar los datos de contacto."); lo demás, a `ediciones`. En
  el editor esos campos quedan vacíos con "en la base: …" (el valor ya es el de la base, sin marca de editado).
  - **Deshacer** vuelve primero el contacto (`volverContacto` de `ediciones.js`: lo de antes, con lo que dejó el
    guardado como esperado; si alguien lo cambió después, la base contesta `conflicto` y no se pisa) y después la
    plantilla.
  - "Importar mis datos" (`importarTrabajo`, en `datos/trabajo.js`) manda igual lo de contacto de un paquete viejo a
    `guardarContacto`, y descarta los demás campos sensibles.
  - La base marca el campo en `contactos.extra.corregido`: el importador ya no lo pisa con la planilla
    ([importador.md](importador.md)). `contactoDe` no lo pone en `p.contacto`.

## Comparar (`vistas/duelo.js`)

- Comparar y el modal `#cmpw`: `abrirModal({foco})` lo abre para todos (duelo, alta, editor, noticias, exportar,
  propuestas guardadas) y `cerrarDuelo` lo cierra.
- Nombres (S107): el chip de cada plantilla (`cmpChip`) se llama "Comparar @usuario" siempre, con el estado en
  `aria-pressed`; el texto a la vista queda en "comparar" (elegido, con `.on` y una ✓; revisión v5.1, WCAG 2.5.3:
  "elegido" no estaba en el nombre); cada ✕ del dock, "Quitar @usuario de la
  comparación". El buscador `#q` tiene su `<label class="cv-sr">` "Buscar creadores".
- "Vista lista" (S107): el @usuario de cada fila es un `<button class="lnk" data-accion="ficha">`, la vía del teclado a
  la ficha; el clic en la fila sigue abriéndola.

## Audiencia (`vistas/audiencia.js`)

- El informe, `erBase`, `invalidarCachesER`.
- El selector de creador busca en un índice de `calculo/buscador.js` que se rearma solo si cambia `versionP()`, pinta 90
  ms después de la última tecla (`PK_ESPERA`) y Enter elige sin esperar.
- `calculo/buscador.js`: `armarIndice`, `buscarEnIndice`. El texto normalizado y el orden se arman una vez y cada tecla
  recorre hasta llenar el tope; da lo mismo que filtrar y ordenar porque el orden es estable.
- "Agregar a mano" de Scouting (`scouting/lista.js`) usa el mismo índice de usuarios.

## Scouting (`vistas/scouting.js` y `vistas/scouting/`)

- `scouting.js` es la entrada: la propuesta abierta (`scAbrirPropuesta`, `scPintarActual`), `montarScouting` y los
  mismos exports de antes. Las partes, en `vistas/scouting/`:
  - `brief.js`: el brief (`scBrief`), quiénes calzan (`scCandidatos`), lo elegido y sus totales. `SC_SEL`,
    `SC_TRAMOS` y `SC_BRIEF` viven acá; las otras partes los cambian con `ponerSel`, `ponerTramos` y
    `ponerBriefPropuesto` (los E2E los leen y asignan por el puente: no se renombran).
  - `guardado.js`: las propuestas (`SC_LISTA`), la abierta (`SC_ACTUAL`, `ponerActual`) y el autoguardado. "Recargar la
    propuesta" la reabre con el `scAbrirPropuesta` que la entrada le entrega (`fijarAbrirPropuesta`), sin ciclo.
  - `lista.js`: proponer, la tabla de la propuesta, "Agregar a mano", las sugerencias y el lote (S83).
  - `propuesta.js`: "Ver la propuesta" (imprimible) y "Copiar para PPT".
- Las propuestas: armar, guardar con autoguardado (`scGuardarYa()`), compartir con el cliente (`#scCliente`),
  Responsables (`#scResp`), Recordarme (`#scRec`) e Historial (`#scHist`).
- Lo puro en `calculo/scouting.js`: `calzanConBrief`, `seleccionar`, `costoDe`, `SC_TOPE`, `SC_TOPE_CANJE`,
  `sugeridos`.
- Un solo guardado directo en una propuesta cerrada: `scCambiarEn` (lo vigila `src/revisiones/repetido.test.js`).
  Reintentar un guardado que falló: `scReintentar`; lo pendiente: `scSinGuardar()`.
- El autoguardado conserva `brief.porque` (el porqué de cada creador para el cliente).
- **Pegar una lista de cuentas** (S37): `calculo/handles.js` con `parsearHandles`, `handleDeUrl`, `buscarHandle`,
  `resolverHandles`.
  - `esLinkCorto` (S67): un link corto de TikTok (`vm.`/`vt.tiktok.com`, `/t/`) no trae el usuario, queda en `cortos` y
    la vista lo dice sin ofrecer el alta.
  - Un usuario puede empezar con `_` (también en `links.js`); un link que no es de un perfil queda en `sinPerfil`, sin
    handle: una URL nunca termina como usuario de un alta.
- **A quién invitamos** (S37): `calculo/invitados.js`, con los filtros `pasaFiltrosSugerencias` y lo que va a
  `campana_creadores.extra`, `extraInvitado`.

## Selección múltiple y lote (S83)

**Elegir varios y actuar sobre todos.**

### Lo puro

- `calculo/seleccion.js`: `alternar`, `marcar`, `rango` (Shift + clic, del último marcado al actual en el orden de la
  vista), `todoLoFiltrado`, `estadoSeleccion` → `{n, todosVisibles, algunos, fueraDeVista}`, `TOPE_LOTE = 500`,
  `sobreTope`, `textosSeleccion`, `teclaSeleccion` y `crearSeleccion` (el estado sin DOM).
- `calculo/lote.js`: `idsEnDestino` y `sinLosQueYaEstan` con los ids fundidos, `textoLote`, `TEXTOS_LOTE`,
  `reponerVarios`, `textoQuedanEnCampana`.

### La selección (`ui/seleccion.js`)

- `montarSeleccion(contenedor \| [contenedores], {ids, alCambiar, activo})` engancha el clic en `input[data-sel]` (la
  casilla de `casillaSel(id, usuario, on)`, con "Elegir @usuario"), Shift + clic, **X** sobre lo que tiene el foco
  dentro de `[data-sel-id]`, **Ctrl/⌘ A** y **Esc** (fuera de un campo de texto).
- Deja las casillas y la clase `elegida` al día sin repintar.

### La barra de los elegidos (`vistas/lote.js`)

- `montarBarraLote(el, {pre, sel, visible, visibles, pagina, acciones, propias,
  propuesta, alOcultar, ocultoEn, alTerminar, foco})`:
  ids `${pre}Panel`, `${pre}Destino`; `data-barra` decide a qué barra va cada `data-accion="lote-…"`.
- Muestra cuántos y cuántos no se ven con el filtro, y "Elegir los N del filtro".
- Paneles:
  - propuesta;
  - campaña (`loteACampana`, Deshacer con `quitar_agregados` de las filas que creó y siguen sin tocar; el aviso dice
    cuántas quedan y por qué con `textoQuedanEnCampana`);
  - etiqueta (`etiquetarLote` → RPC `cambiar_personalidad_lote`, Deshacer al revés con los ids que cambiaron).
- `exportarLote`, las acciones propias de cada vista, el tope con su motivo y "Más acciones" en ≤ 700 px.
- Mide su alto en `--app-lote-alto` (los avisos y el `scroll-padding-bottom` suben sobre ella).
- El foco tras una acción (S117, UX-5): `correr` recuerda dónde estaba y, al terminar, si quedó en el body (el botón
  "Agregar los N" se fue con el panel o quedó deshabilitado mientras guardaba) lo devuelve ahí si sigue a la vista;
  si no, al botón que abrió el panel; si tampoco (en el celular, dentro de "Más acciones"), a `.lotemsg`
  (`tabindex="-1"`). Al deshacer, `.lotemsg` se limpia si sigue diciendo lo que se deshizo (UX-6).
- Cada acción: un `avisar(texto, {deshacer, que})` (una entrada de Deshacer por lote) y
  `registrar('lote', {accion, n})`.

### Dónde se monta

- Creadores: sobre la grilla y la lista (`F.ocultarEn`, filtro de la sesión con el chip `#fOcultar`, fuera de los
  filtros guardados; la selección no se limpia al filtrar).
- Scouting: sobre la propuesta (`#scLoteBarra`: Quitar de la propuesta con la versión vía `scCambiarEn`) y las
  sugerencias (`#scSug`, `sugeridos` de `calculo/scouting.js`, `#scSugBarra`: Agregar a la propuesta). Elegir en una
  suelta la otra.
- La vista de una campaña tiene su propia barra: `vistas/campana-lote.js` (S84), con estado, responsable y quitar en
  lote, la columna Responsable (`campana_creadores.responsable`) y "Solo los míos" ([campanas.md](campanas.md)).

### La base

- Migración `personalidad_lote`: `cambiar_personalidad_lote(text[], text, boolean) returns text[]`, security invoker,
  devuelve solo los que cambiaron; más de 500 → VR010; EXECUTE solo `authenticated`.
- `quitar_agregados`: ver "Pulido de la base" en [campanas.md](campanas.md).
