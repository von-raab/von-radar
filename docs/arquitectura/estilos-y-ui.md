# Estilos y helpers de interfaz

El CSS (la base, los estilos por pantalla, las fuentes propias), los helpers compartidos de `src/ui/`, los atajos de
teclado y Kal.AI. Las reglas de uso (qué helper usar para qué) están en [reglas-del-codigo.md](reglas-del-codigo.md).

## Un solo diseño

- El Radar tiene un solo diseño: el que fue la versión B de la prueba A/B de S30. No hay `esB()` ni ramas de otro diseño
  (`src/revisiones/un-solo-diseno.test.js` lo vigila: que no vuelva `esB`, `radar:diseno`, el puente `elegirDiseno` ni
  un helper `enB` en los E2E, ni el interruptor «Diseño clásico»).
- `src/app/tema-y-barra.js`: todo el tema: el de antes del login (`temaGuardado`/`aplicarTema`) y el botón
  (`montarBotonTema`, Automático → Claro → Oscuro; devuelve `fijarTema`, que usan los E2E), `montarAtajosDeLaBarra`
  (Despacho, Auditoría y Ajustes a la vista en la barra lateral), `montarBarraPlegable({atajoMenu})`, que devuelve
  `alternar`, y `limpiarDisenoViejo`, que borra `radar_diseno_clasico` y `radar_diseno` (las elecciones de diseño de
  antes; se queda mientras producción tenga el selector A | B). No importa nada: `arranque.js` lo usa antes del login.
  No escucha teclas. Test: `src/app/tema-y-barra.test.js`.
- `ui/version.js`: `VERSION`, lo que se muestra en la app.
- Los nombres que venían de la prueba A/B se cambiaron el 2026-11-30 por lo que son: `#bSecciones` → `#atajosBarra`
  (`.atajos-barra`), `#bPlegar` → `#plegarBarra` (`.plegar-barra`), `data-ir-b` → `data-ir-atajo`, `.aviso-b` →
  `.aviso-flotante`, los tokens `--b-*` → `--app-*`, `pasaFiltrosB` → `pasaFiltrosSugerencias`, `editarCampanaB` →
  `editarBriefDeCampana` y `CONT_B` → `CAMPOS_CONTACTO`; un comentario que todavía dice "de B" o "en B" quiere decir
  "de la app". `src/revisiones/un-solo-diseno.test.js` vigila que no vuelvan los nombres. Quedan a propósito
  `data-diseno="b"` con su prefijo (abajo), la versión `'1.0-b'` de los errores, `limpiarDisenoViejo` y
  `pruebas/vigia/`, que recorre producción (todavía con el selector A | B) con los nombres de allá. La revisión visual
  busca los atajos por los dos nombres para poder capturar versiones de antes.

## CSS

- **Una sola forma de cargarlos:** `index.html` enlaza `src/estilos/fuentes.css` y `src/estilos/app.css`, y nada más.
  `app.css` es la lista, en orden, de todas las hojas de la app: primero `radar/`, después `pantallas/`. **El orden
  manda** (con el mismo peso gana la que viene después): un archivo nuevo va en su lugar de esa lista, y mover uno es
  un cambio de CSS, con la revisión visual ([pruebas.md](pruebas.md), "Revisión visual").
  `pantallas/reporte-final-radar.css` no va en la lista: lo importa `vistas/reporte-final.js`, que carga aparte.
  `src/estilos/hojas.test.js` vigila que `index.html` no enlace otra hoja, que `app.css` importe cada archivo de
  `radar/` y `pantallas/` una vez y que ninguna hoja repita el nombre de otra (`reporte-final.css` es el documento
  compartido con la página pública; `reporte-final-radar.css`, su lado en el Radar).
- `src/estilos/radar/`: la base que viene del Radar de antes, sin prefijo, en cinco archivos por parte de la pantalla
  (`base-home-y-barra`, `creadores-y-ficha`, `campanas-y-estadistica`, `audiencia-menu-y-tutorial`,
  `scouting-acceso-y-contrasena`). Arriba, los valores de partida de la página y los tokens que solo usa la base (la
  rampa `--q*`, `--sello-*`, `--tip-*`…), con su oscuro en `@media` + `[data-theme="dark"]`. Pone `[hidden]` en
  `display:none!important`.
  - **No trae lo que `pantallas/` vuelve a poner** para el mismo selector (los tokens de color, línea y sombra,
    `color-scheme`, y propiedades de `.pbtn`, `.carta`, la ficha, la barra…): se quitaron el 2026-11-30 porque nunca
    llegaban a la pantalla. Por eso una regla de `radar/` puede verse incompleta; el resto está en `pantallas/`, con
    el mismo selector. El 2026-12-01 (S115, COD-5) se quitaron también las 72 de los estados que la revisión visual
    no captura (hover, el menú Más, los diálogos, la carga, la impresión…), demostradas con el selector y la
    propiedad: `src/estilos/radar-sin-pisar.test.js` falla si una declaración de `radar/` vuelve a quedar siempre
    pisada por una de `pantallas/`.
- `src/estilos/pantallas/`: **los estilos de la app, por pantalla**, encima de `radar/`.
  - Todo va bajo `:root[data-diseno="b"]` (`index.html` trae `<html data-diseno="b">` fijo). **El prefijo se queda
    porque sube la especificidad:** cada regla le gana a la de `radar/` que toca lo mismo; sin él, el tema oscuro de
    la base (`:root:not([data-theme="light"])`) pisaría los tokens de `base-tokens-y-barra.css`. Quitarlo es un cambio
    de CSS, con la revisión visual. El detalle, arriba de `app.css`.
  - Un área grande va en varios archivos seguidos con el mismo prefijo, uno por parte de la pantalla (de 150 a 400
    líneas): `base-` (`tokens-y-barra` con los tokens `--app-*`, `componentes`, `barra-plegable-y-buscador`,
    `ayuda-avisos-y-celular`), `creadores-` (`busqueda`, `ficha-y-duelo`, `celular-y-v2`, `filtros-y-seleccion`),
    `campanas-` (`lista`, `crear`, `campana-y-reportes`, `publicaciones-y-lote`), `analitica-` (`audiencia`,
    `estadistica`) y `admin-` (`acceso-y-comun`, `despacho-auditoria-ajustes`, `kalai-dialogos-eficiencia`,
    `usuarios-seguridad-captura`). El primero de cada área dice en su cabecera qué lleva cada uno.
  - Las demás, un archivo cada una: `home`, `scouting` y los de cada función (`tablero`, `plan`, `pieza`,
    `historial`, `midia`, `recordatorios`, `favoritos`, `bandeja`, `responsables`, `enlaces`, `listas`, `formulario`,
    `clientes`).
  - Un test que revisa reglas de un área entera la lee con `leerArea('pantallas/base')` (`src/estilos/hojas.js`):
    sus archivos unidos en el orden de `app.css`, para no depender de en cuál de ellos quedó cada regla.
  - El HTML fijo que siempre se ve va sin `hidden` en `index.html`; `hidden` es para lo que el JS muestra y esconde
    (gana a cualquier `display` del CSS).
  - El `.interruptor` (role="switch") es el de Ajustes → Seguridad (S76), en `admin-usuarios-seguridad-captura.css`.
- CSS de las páginas públicas: `publico.css` (los tokens), `publico-lista.css`, `publico-reporte.css`,
  `publico-revision.css`, `formulario-publico.css`, `crear-clave.css`; el manual, `manual.css`.
- Tests de CSS: `src/estilos/tokens.test.js` (todo `var(--app-…)` existe), `src/estilos/contraste-radar.test.js` (bordes
  de controles a 3:1 con `--app-control-borde`; el texto sobre el rojo de peligro a 4,5:1 con `--app-neg-sobre`),
  `src/estilos/pulido-v5.test.js`, `src/estilos/celular-desborde.test.js` (ninguna vista más ancha que la pantalla, de
  320 a 1024 px, y las casillas chicas con 44 px al tacto) y `src/estilos/hojas.test.js` (cómo se cargan). El
  contraste de WCAG y los colores de `base-tokens-y-barra.css`: `src/estilos/contraste-css.js`.
- **En el celular, la página no se desliza de lado:** una tabla ancha o el tablero se deslizan dentro de su caja
  (`overflow-x:auto`); si esa caja trae un `position:absolute` adentro (un texto "solo para lectores"), la caja lleva
  `position:relative`, o el absolute se escapa y ensancha la página. Una tabla de pocas columnas no hereda el
  `min-width:760px` de `table.lst` (es el de la lista de creadores): la de usuarios de Ajustes lo suelta y cabe en su
  caja. Un chip con `white-space:nowrap` en una columna angosta se sale de la fila: en el celular, el estado de las
  piezas comprometidas baja de línea si no cabe. Un campo de ancho fijo en una fila de la grilla le da su ancho a la
  columna también en la otra fila: bajo 390 px la fecha de una pieza (136 px) cruza dos columnas, para que la del
  formato mida lo que el formato y la red (con su ícono, sin bajar de línea) quepa antes de "Quitar". La fila de
  arriba del celular (sello, lupa, "Deshacer", avisos, sesión, Kal.AI) va al justo: bajo 700 px Kal.AI es su carita y
  bajo 360 px hay menos aire entre los botones. "Vista lista" ya no está ahí (S117, UX-3): va en la fila de Comparar
  y Crear campaña de Creadores (`.rbar`), con su texto. La revisión visual lo mide en cada vista (y en 320 y 768 px),
  y también si algo se monta sobre su vecino de fila.
- **El pie de la barra lateral, siempre a la vista** (S117, UX-3): desde 1100 px `header .hcta` (Kal.AI, el
  guardado, "Atajos y ayuda" y la sesión) es `position:sticky;bottom:0` con el fondo de la barra; la barra deja su
  `padding-bottom` en 0 y el pie lleva los 14 px. Si la barra no cabe (a 1280×860, con los atajos y los favoritos),
  lo de arriba se desliza por detrás del pie; también con la barra plegada. Lo vigila `celular-desborde.test.js`.
- **La barra de comparar escondida no se enfoca** (S117, UX-4): `.cmpdock` sin `.on` tiene `visibility:hidden` (con
  `transition: visibility 0s .22s`, cuando termina de irse; con `.on`, visible al tiro). Si se esconde con el foco
  adentro ("Limpiar", la ✕ del último), `cmpPintar` (`vistas/duelo.js`) lo devuelve a "Comparar" (`#bCmp`).
- **Texto sobre el rojo de peligro** (S107): va con `--app-neg-sobre` (blanco en claro, `#141413` en los dos oscuros),
  nunca un `#fff` fijo: en oscuro el blanco sobre `--app-neg` daba 3,56:1. El test de contraste lo revisa en cada regla
  con `background:var(--app-neg)`.
- **Al tacto, 44 px sin cambiar el dibujo** (S107): una casilla chica crece su zona con un `::before` centrado (la de
  las tarjetas de Creadores, que tiene `appearance:none`) o con una etiqueta que la envuelve y crece con márgenes
  negativos (`.pl-selbox` de las piezas, `.tb-selbox` del tablero), dentro de `@media (pointer:coarse)`. El `::before`
  absoluto se mide desde adentro del borde (en un checkbox, `box-sizing:border-box`): 22 − 2·2 + 2·13 = 44.
- **El indicador de guardado** (S107): `#guardado` es un `<span role="status" tabindex="-1">` con el texto y
  `#guardadoAcc` el botón de al lado, que aparece solo con un error ("Reintentar" o "Cerrar", con `title`). Si se oculta
  con el foco encima (Reintentar o Cerrar con teclado), el foco pasa a `#guardado`. Los dos van en `.guardado-fila`,
  dentro de `.hcta`, que no se dibuja (`display:contents`): en el escritorio son parte del pie de la barra lateral, y
  con la barra plegada (64 px) el botón queda en su dibujo (↻ o ✕). **Bajo 1100 px, con un error o sin conexión**
  (2026-11-30), `.guardado-fila` es una franja abajo de la barra de arriba: `position:absolute` a 16 px de cada lado y
  44 px de alto, y la barra le guarda su lugar con `padding-bottom` (`:has(.guardado[data-estado=…])`). Antes el
  aviso iba en la fila, junto a la sesión, y la ensanchaba (Creadores: 485 px a 390, 822 a 768). En la franja el
  texto tiene dos líneas (`-webkit-line-clamp`, con el aire en un borde transparente para que no asome la 3.ª) y el
  botón dice su palabra. "Guardando…" y "Guardado" siguen en la fila (bajo 700 px, un punto).
- **La franja del error arriba del contenido** (S113, UX-1; `.guardado-franja`, `#guardadoFranja`, en
  `pantallas/base-tokens-y-barra.css`, después de `.guardado-acc`): desde 1100 px va en el flujo,
  `position:sticky;top:0` (empuja el contenido, no lo tapa, y `scroll-padding-top` deja lo enfocado abajo de ella); bajo
  1100 px la barra de arriba (sticky) ya tiene su franja, así que esta sale solo con una capa abierta
  (`:has(:is(#ficha,#cmpw,#propw,#nfow).on)`), `position:fixed;top:0`. `z-index:71`: encima de la ficha (61), su fondo
  (60), `#cmpw` y el «?» (70); debajo de los globos, Kal.AI, los avisos y `#propw` (a pantalla completa, 120). Con la
  franja a la vista la ficha empieza en `top:var(--app-franja)` y `.nfow` suma ese alto a su `padding-top`. Alto fijo
  `--app-franja` (48 px; bajo 700 px, 56) con el texto en dos líneas como mucho (`-webkit-line-clamp`, el texto entero
  en `title`). Colores de "No se guardó" (`--app-neg-bg`, borde `--app-neg`) o, sin conexión, de "Sin conexión"
  (`--app-warn-bg`, borde `--app-warn-ink`): texto ≥ 4,5:1 y borde ≥ 3:1 en claro y oscuro
  (`src/estilos/guardado-franja.test.js`). El botón reusa `.guardado-acc` (44 px con el dedo) y la ✕ es `.gfr-x`.
  La franja no es un `role="status"`. **Con una capa abierta** la barra queda `inert` y su `#guardado` no se anuncia:
  lo dice `#guardadoVivo` (S117), un `role="status"` solo para lectores, hijo del body después de la franja (en
  `LIBRES` por su rol), que `ui/guardado.js` llena solo mientras `#guardado` está dentro de algo `inert`; sin capa,
  vacío.
- **La fila de arriba de Creadores a 320 px con el dedo** (2026-11-30): siete botones de 44 px no cabían en 288 y la
  sesión dejaba la fila. Desde S117 "Vista lista" no está en esa fila: el sello, la lupa, "Deshacer", los avisos y
  Kal.AI (44 px cada uno) y la sesión (36) suman 240 px y caben.

### Las fuentes (`src/estilos/fuentes.css`, `src/estilos/fuentes/`)

- **Desde el propio sitio:** los `@font-face` (swap, subconjunto latin) de Archivo variable 400-700 (el texto base) y
  Barlow Condensed 500, 600 y 700 (titulares), con los woff2 bajados de la hoja de Google y su licencia
  (`fuentes/OFL.txt`).
- Las 4 páginas (`index`, `publico`, `crear-clave`, `manual`) lo enlazan primero y precargan
  `fuentes/archivo-latin.woff2` (`<link rel=preload as=font crossorigin>`).
- Vite los copia a `/assets` con hash (caché immutable).
- Ninguna página pide nada a Google: la CSP queda en `font-src 'self'`.
- Otro peso u otra familia: bájala igual (solo latin) y agrégala acá.
- Test: `scripts/fuentes-propias.test.js`; E2E `pruebas/s12-build.spec.mjs`.

## Helpers de `src/ui/`

### Texto y números

- `escape.js`: el único `esc` de `src/`, sin imports (lo importan las páginas públicas); `escape.test.js` falla si
  aparece otra definición.
- `formato.js`:
  - `esc` reexportado, `urlSegura`, `sinAc`, `nf`, `kf`, `pf`, `p0`, `clp`, `clpk`, `numCL`;
  - `kpi(v, l, s2, i)`: la tarjeta de una cifra de Despacho, Auditoría, Eficiencia y Scouting;
  - `fechaTxt` ("2 de noviembre"), `fechaHora` ("5 nov, 03:30 p. m.") y `listaY` ("a, b y c");
  - `erHtml(er)`: el ER de una persona o una cuenta en pantalla, como `pf` y, desde 100 %,
    `<span class="er-revisar" title="…">a revisar</span>` con el porqué (CSS en `pantallas/base-componentes.css`);
    `erEnLinea` para las líneas de datos;
  - `erCopia(er)`: lo que sale del Radar como texto (Copiar ficha, el informe de Audiencia, el brief de la campaña, la
    propuesta de Scouting impresa o copiada); un ER imposible es «—» sin marca, porque puede llegar al cliente;
  - `kf` y `clpk` redondean antes de elegir la unidad y comparten criterio; NaN da "—";
  - `numCL(s, {decimal: true})` lee un único punto como coma decimal (los campos de porcentaje de Ajustes, que avisan
    "Fuera de rango" en vez de descartar);
  - `leerNumero(texto, tipo)` y `avisoNumero`: un campo `monto` o `cantidad` lleva punto de miles, uno
    `fraccion` punto decimal. Un `monto` o `cantidad` acepta la coma de miles a la inglesa con dos grupos o más
    ("3,000,000"); con uno solo ("150,000") da NaN y el aviso "¿Son miles? Escríbelos con punto: 150.000.".
- `campos-num.js`: cada `input[data-num]` dice su tipo; `prepararCamposNum` lo deja de texto con teclado numérico,
  `leerCampoNum` lo lee y `revisarCampoNum` pone `.numaviso` debajo si no es un número; `montarCamposNum` en `main.js`.
- `fechas.js`: `hoyISO`, `diaMas`, `isoMas`, la fachada de `calculo/fechas.js` (S116). "Hoy" es la fecha de Chile, no
  la del aparato: un computador con la hora de otro país ve el mismo día que el equipo (S108, C6). Se guarda
  `AAAA-MM-DD`.

### DOM y clics

- `dom.js`:
  - `$` (getElementById);
  - `mensajeEn(id)`: el mensaje de estado de un formulario (Mi cuenta, Cambiar mi contraseña, Usuarios y Seguridad);
  - `verClave(btn)`: «Mostrar»/«Ocultar» de una contraseña;
  - `ponerHTML(el, html)`: no vuelve a asignar `innerHTML` si es el mismo de la última vez (la grilla y la lista de
    Creadores, las cartas y los tops del Home, la lista del selector de Audiencia: un repintado igual no reemplaza los
    nodos ni recalcula estilos), y `olvidarHTML(el)`, que llama quien cambia esos nodos a mano, como `elegir` y el lote
    de Creadores.
- `acciones.js`: el despachador de clics por `data-accion`. Toda etiqueta con `data-accion` se alcanza con el teclado
  (S107, `src/revisiones/acciones-teclado.test.js` lee las plantillas de `src/` e `index.html`): es un control nativo,
  lleva `role` + `tabindex` (Enter y espacio la activan) o lleva adentro un botón con la misma acción, como la fila de
  "Vista lista" de Creadores con su botón del @usuario o la plantilla (`<article data-accion="${…}">`, S117) con el
  botón de su nombre: con una acción calculada vale si el botón trae la misma expresión.
- Botones de un símbolo (S117, UX-10): "+", "✕", "−" y los "?" llevan un `aria-label` que dice a quién o qué; el
  `title` no alcanza (para un botón, el texto de adentro le gana). `src/revisiones/accesibilidad.test.js` lo revisa en
  `index.html` y en todo el JS de `src/`.
- `navegacion.js`: el `irA` de las vistas.
- `store.js`: `store` (todo `localStorage`, solo preferencias del aparato), `storePestana` (lo mismo sobre
  `sessionStorage`) y `quitar`.
- `cargar.js` (`cargar`), `esqueleto.js` y `sindato.js` (estados de carga y vacío), `copiar.js` (`copiarBtn`),
  `modal.js` (`cabeceraModal`).
- `recarga-vista.js`: `reintentarVista` y `vistaTrasRecarga` ([capas-y-arranque.md](capas-y-arranque.md), "Tras un
  deploy").
- `version-nueva.js` (S106): `importarOAvisar`, `avisarVersionNueva`, `esVersionNueva`, `textoRecargar` y
  `fijarRecarga`: el aviso fijo "Hay una versión nueva del Radar · Recargar" (mismo lugar, "Tras un deploy").

### Capas, menús y formularios accesibles

- `capa.js`: `abrirCapa`/`cerrarCapa`/`montarCapas`, las capas modales que no son `<dialog>`. Con un `<dialog>` nativo
  abierto encima (Recordarme, Posponer…), `tecla` no toca nada: Escape, Tab y Enter son del diálogo (S113, UX-2: antes
  Tab se iba a la capa de abajo, `inert` detrás del diálogo, y no avanzaba). `LIBRES` (lo que nunca queda `inert`)
  incluye `#guardadoFranja`.
- `menu.js`: `crearMenu`, el menú «Más» con el teclado.
- `aviso-campo.js`: `avisarCampo`, el error de un formulario anunciado y en su campo.
- `combobox.js` (S36): `combobox(cont, {id, opciones, libre…})`, el desplegable buscable y accesible, con
  `filtrarOpciones` y `teclaCombobox` puras y con test; en modo `libre` es el campo de las keywords. S105 (P10): un
  `role="status"` propio (`.cbx-sr`, escondido con estilo en línea para que sirva en la app y en las páginas públicas)
  dice, 300 ms después de la última tecla, cuántas opciones calzan o el texto de `nada` (`avisoCombobox`, con
  `unidad: ['comuna', 'comunas']`; por defecto "opciones"); al cerrar se vacía.
- El recorrido completo: `docs/historia/historia-por-slice.md`, "Teclado y accesibilidad" y "Bordes de los controles
  a 3:1".

### Íconos, sonido y gráficos

- `redes.js`: `RED`, `logo`, `usoRed` (el `<use href="#l-…">` con la red escapada, S64). La base solo acepta esas cuatro
  llaves en `cuentas.red`.
- `sonido.js` (`sfx`, `nota`), `tendencias.js` (`tend`, `flecha`), `graficos.js` (`grafico`, `engancharGraficos`,
  `ejeX`).

### Otros helpers de `ui/`

- `guardado.js`, `avisos.js`, `deshacer.js`: [vivo-y-guardado.md](vivo-y-guardado.md).
- `contacto.js`: [creadores-y-scouting.md](creadores-y-scouting.md). `fotos.js`: [datos-y-carga.md](datos-y-carga.md).
- `seleccion.js`: [creadores-y-scouting.md](creadores-y-scouting.md). `permisos.js`:
  [permisos-y-roles.md](permisos-y-roles.md).
- `enlace-publico.js`: [paginas-publicas-y-formulario.md](paginas-publicas-y-formulario.md).
- `exportar-google.js`, `pptx-libs.js`, `descargar.js`, `reporte-final.js`:
  [analitica-y-reportes.md](analitica-y-reportes.md).
- `paleta.js`: la paleta ⌘K (`montarPaleta`). `ayuda.js`: la hoja "?" (ver Atajos).

## Atajos (S90)

**Los atajos de teclado, en un registro único.**

- `calculo/atajos.js`:
  - `ATAJOS` (`{id, teclas, texto, corto, ambito: 'global' \| 'lista' \| 'ficha', unaTecla, propio?}`; `Mod` es Ctrl o
    ⌘; una secuencia son dos pasos `['G', 'D']`);
  - `atajo(id)`, `coincide(evento, atajo)` (Ctrl o ⌘ valen en cualquier sistema), `textoAtajo(atajo, esMac)` ("⌘ K", "G
    luego D"), `ariaAtajo` (`aria-keyshortcuts`; vacío para secuencias y clics);
  - `secuencia()` (la G espera `ESPERA_SECUENCIA` = 1,5 s);
  - `escribiendo(destino)`: el criterio único de campo (input de texto, textarea, select, contenteditable o combobox;
    una casilla no);
  - `resolverTecla` (lo de todo el Radar y de una ficha: las de una tecla no corren en un campo, con un diálogo encima
    ni con el interruptor apagado) y `agruparAtajos` (la hoja).
- `ui/atajos.js`:
  - `montarAtajos(mapa)`: el único `keydown`; `main.js` lo monta con `menu`, `buscador`, `ir-*` y `nota`;
  - `registrarAtajos` (la paleta registra `buscar`, la ayuda `ayuda`, `vistas/recordatorios.js` `recordar`; una acción
    que devuelve `false` deja pasar la tecla);
  - `conAtajo(boton, id, nombre)` y `attrsAtajo(id, nombre)` (tooltip "Buscar (⌘ K)" y `aria-keyshortcuts`; los botones
    fijos se ponen al día al cambiar el interruptor), `kbdAtajo` (la columna de ⌘K);
  - el interruptor "Atajos de una sola tecla" (`radar_atajos_una_tecla` en `store`, encendido por defecto;
    `fijarUnaTecla` avisa `radar:atajos`; `unaTeclaActiva`);
  - `esMac` vive solo acá (lo vigila `src/revisiones/repetido.test.js`).
- Fuera del keydown único quedan Deshacer (`ui/avisos.js`, solo su texto en el registro), Esc (cada capa) y lo de una
  lista (`ui/seleccion.js` con `teclaSeleccion`, que lee las teclas del registro y el interruptor).
- La hoja de "?" (`ui/ayuda.js`, `hojaAtajos`) se arma desde `ATAJOS` en `.ay-atajos`, con el interruptor `#ayUnaTecla`
  (`role="switch"`).
- ⌘K: `EntradaPaleta.atajo` (las vistas de `vistasPaleta` en `main.js`) y el comando "Atajos de teclado" (`atajos`).
- CSS en `pantallas/base-ayuda-avisos-y-celular.css` (`.ay-grupo`, `.ay-sw`) y `base-barra-plegable-y-buscador.css`
  (`.pal-kbd`). E2E `pruebas/s90-atajos-a-la-vista.spec.mjs`.

## Kal.AI

- `vistas/kalai.js`: el tutorial y las preguntas; carga aparte.
- `src/ui/kal.js` y `src/ui/kal/`: `KAL`, las 12 poses de Kal.AI, y `cara`.
  - **Las poses son archivos aparte** (`ui/kal/<pose>.webp`, con `new URL('./kal/<pose>.webp', import.meta.url)`): Vite
    los publica en `assets/` con hash (`vercel.json` los deja en caché un año, inmutables; la CSP ya permite
    `img-src 'self'`) y el navegador los pide recién al abrir Kal.AI.
  - `cara` sigue en base64 en `kal-cara.js` (`KAL_CARA`, la carita del botón de Kal.AI, que se ve al entrar; S46).
  - `tutAbrir` (`vistas/kalai.js`) espera solo la pose de su primer cuadro con `poseLista(pose)` (la de "Pregúntame",
    `piensa`, o la del primer paso del recorrido; nunca falla: con error o pasados 4 s abre igual), así que Kal.AI abre
    rápido y con esa pose completa; recién ahí `precargarPoses()` pide las otras 11 detrás, sin esperarlas.
  - Cada pose se pide una vez y queda referenciada. Si alguien avanza antes de que llegue la siguiente, aparece un
    instante tarde (el recuadro no cambia de tamaño).
  - **Una pose nueva:** su `.webp` en `ui/kal/` y su línea en `KAL`, a ~170 px de ancho (se ve a 84 px: el doble para
    pantallas densas) y 40 KB o menos, con transparencia (S115, CAR-9: `scripts/poses-kal.test.js`; las 12 se
    reexportaron con sharp a 170 px, webp calidad 90). `src/revisiones/humo.test.js` revisa que cada una sea un webp
    válido; `ui/kal.test.js`, la precarga; `vistas/kalai.test.js`, que `tutAbrir` no espere las 12; el E2E
    de S46, el primer cuadro con las otras retenidas.
- **Nunca leas con Read `src/ui/kal-cara.js` ni las poses** ([reglas-del-codigo.md](reglas-del-codigo.md)).
