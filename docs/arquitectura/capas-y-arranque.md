# Capas y arranque

Cómo se arma el Radar: las entradas de Vite, el orden de arranque, el estado compartido, las vistas que cargan aparte
y la configuración del build. Lo de entrar (login, 2FA, sesión) está en [acceso-y-sesion.md](acceso-y-sesion.md).

## Las capas

- **Vite + JS vanilla en módulos ES.** La lógica pura vive en `src/calculo/`, los helpers compartidos en `src/ui/`, el
  estado compartido en `src/app/estado.js`, las vistas en `src/vistas/` y lo que habla con Supabase en `src/datos/`.
- Dependencias permitidas entre capas:
  - `src/calculo/` no importa nada de `ui/`, `vistas/`, `datos/` ni `main.js` (ESLint lo exige).
  - `src/datos/` es la única capa que habla con Supabase ([datos-y-carga.md](datos-y-carga.md)); su forma de la base
    para tsc está en `datos/tipos-de-la-base.js`, generado desde las migraciones.
  - `src/app/arranque.js` no importa `ui/` ni `vistas/` (ver "El puente con dos archivos" en [pruebas.md](pruebas.md)).
  - Las vistas no importan `main.js`: para cambiar de vista usan `irA` de `ui/navegacion.js`.
  - **Entre vistas hay un ciclo de imports** (COD-3 de la [auditoría](../auditoria-2026-12-01.md)): unos 26 archivos
    (creadores, ficha, alta-editor, campañas, campaña, lote, scouting, alertas…) se importan en rueda, por la
    personalidad que vive en una vista, `abrirCampanaVista`/`abrir`/`render` importados entre vistas y `SEL`. Funciona,
    pero obliga a los `vi.mock` de los tests. No se arregla todavía (PRD v5.2 §6: sin E2E, romper la navegación no se
    ve); no lo agrandes: lo nuevo que dos vistas comparten va a `ui/` o a `calculo/`.

## Las carpetas de `src/`

En la raíz de `src/` no quedan archivos sueltos: cada uno está en la carpeta de lo que hace, con su test al lado.

- `app/`: la app del equipo (`index.html`). `arranque.js` (la entrada: login, código, carga), `main.js` (las vistas, la
  navegación y el puente de pruebas), `entrada.js` (la entrada animada y su preferencia), `estado.js` (el estado
  compartido) y `tema-y-barra.js` (el tema, antes del login y su botón, y la barra lateral).
- `sesion/`: lo de entrar y salir que `arranque.js` usa antes del login, sin importar `ui/`: `inactividad.js`,
  `salida.js` (Salir y el aviso de sesión cerrada), `captcha.js` y `captcha-perezoso.js` (Turnstile), y
  `almacen-falso.mjs`, el `localStorage` de mentira de los tests.
- `vistas/`, `calculo/`, `ui/`, `datos/`: las capas de arriba.
- `estilos/`: `app.css` (la lista de hojas de la app, en orden), `radar/` (la base), `pantallas/` (por pantalla), las
  páginas públicas y las fuentes
  ([estilos-y-ui.md](estilos-y-ui.md)).
- `publico/` y `crear-clave/`: las otras dos entradas con JS (abajo).
- `revisiones/`: tests que no prueban un módulo sino todo `src/` o el HTML (textos, accesibilidad, campos con nombre,
  quién toca el almacenamiento, código repetido, un solo diseño, las vistas partidas, el humo)
  ([pruebas.md](pruebas.md)).

## Las cuatro entradas

- `index.html`: el Radar (abajo).
- `publico.html`: las páginas públicas `/p/<tipo>/<token>`
  ([paginas-publicas-y-formulario.md](paginas-publicas-y-formulario.md)).
- `crear-clave.html`: crear la contraseña desde el correo ([acceso-y-sesion.md](acceso-y-sesion.md)).
- `manual.html`: el manual dentro del Radar (abajo).

### `index.html`

- Solo el esqueleto: `<head>` (las fuentes propias de `src/estilos/fuentes.css` y `src/estilos/app.css`), la pantalla
  de acceso `#acceso` (S18) y el HTML de las vistas: home, creadores, scouting, campañas, audiencia, estadística,
  reportes, más.
- `<body class="bloqueado">` (`body.bloqueado` en el CSS) deja ver solo `#acceso` hasta que hay datos.
- Trae `<html data-diseno="b">` fijo (ver [estilos-y-ui.md](estilos-y-ui.md)).

### `manual.html` y `scripts/manual.js` (S75)

- `manual.html` es otra entrada de Vite, estática y sin scripts (`noindex`, la CSP de siempre, estilos de B en
  `src/estilos/manual.css`, índice de capítulos al costado desde 1100 px).
- El plugin `manualDelRadar` de `vite.config.js` cambia sus marcas por `docs/manual-del-radar.md` convertido con
  `scripts/manual.js` (`mdAHtml`, `indiceHtml`, `conManual`: títulos, párrafos, listas anidadas, negritas, código,
  tablas; todo escapado; sin dependencias; test con `scripts/fixtures/manual-mini.md`).
- Lo abre cualquiera con el enlace: el manual no lleva datos sensibles.
- Un cambio solo en el manual sí despliega (`ignoreCommand`).

## El arranque

1. `src/app/arranque.js` es **la entrada (S18)**. Lo primero: `capturarErrores` de `datos/errores.js`. Con sesión,
   `precargarRadar()` (`app/precarga-radar.js`, S115/CAR-2) baja `main.js` y sus trozos con `modulepreload`, sin
   ejecutarlos, mientras pasan los pasos 2 a 4.
2. Revisa la sesión y la membresía; quien no es miembro no pide nada más (ver [acceso-y-sesion.md](acceso-y-sesion.md)).
3. Con la membresía, lee `leerSeguridad()` y `estadoCodigo()` en paralelo, arranca el vigía de inactividad y decide si
   pedir el código (`pasoDeCodigo`).
4. Carga los datos con progreso, error y "Reintentar" (`cargarFilas`, [datos-y-carga.md](datos-y-carga.md)); si hay
   copia local, abre con ella y carga detrás.
5. Con sesión, membresía y datos en memoria, importa `main.js` (que queda en su propio archivo del build).

### `src/app/main.js`

- El arranque de las vistas y la navegación (`irA`, el menú Más), como **un módulo ES**. El botón del tema vive en
  `app/tema-y-barra.js` (`montarBotonTema`). La entrada animada y su preferencia viven en `app/entrada.js`: `main.js`
  llama a `montarEntrada` y `mostrarEntrada` y pinta el Home justo después; `INTRO_MODO`, que leen los E2E, llega por
  la línea `void` del puente.
- Importa de `estado.js`, `vistas/`, `calculo/` y `ui/`, y llama al `montar…()` de cada vista en el orden del arranque.
- Las vistas que el Home no necesita **no se importan acá**: `irA` las pide con `cargarVista` (`vistas/perezosas.js`) la
  primera vez (ver "Vistas que cargan aparte").
- Al final, el puente de pruebas (ver [pruebas.md](pruebas.md)).

### `src/app/estado.js`

- El **estado compartido**, con exportaciones explícitas: `D` (JSON crudo), `M`, `B`, `P` (personas ya fusionadas),
  `PID` (índice por id), `CFG` (con `CFG_DEF`, `cfgGuardar`, `cfgRestablecer`…), `CONF` (la configuración del equipo
  leída de `config_equipo`, con `configGuardar` y `esAdmin`), `F` (filtros de la búsqueda), `recalcER`, `fitER` (con su
  caché e `invalidarFitER`), `alcEsp`, `prepararPersona`, `agregarPersona` y las campañas (`cpsLeer`, `todasCampanas`,
  `estadoCamp`…).
- También `T` (lo cargado del trabajo del equipo) y `YO` (quién entró, con su `id`, el de `auth.uid()`).
- El comentario de arriba del archivo explica el patrón. Cómo se usa: [reglas-del-codigo.md](reglas-del-codigo.md).

## Mapa de `src/vistas/`

Una vista por módulo, cada una con su `montar…()` (listeners y lo fijo de la pantalla). Las más grandes se parten en
una carpeta con su nombre (`creadores/`, `alta-editor/`, `scouting/`, `estadistica/`, `historial/`, `mas/`,
`campanas/`, `campana/`, `publicaciones/`): el archivo de entrada (`creadores.js`…) se queda con el `montar…()`, sigue
exportando lo mismo y es lo único que importan las demás (así los tests lo mockean por su ruta); sus partes no lo
importan ni tienen ciclos entre ellas (`src/revisiones/vistas-partidas.test.js`). Todas se leen igual: la cabecera de
la entrada dice "Este es el archivo de entrada de la vista (quién la importa)…" y lista cada parte
(`//   * parte.js: qué tiene;`), y la primera línea de cada parte nombra su entrada
(`// Título (vistas/<vista>.js): …`). Dónde está el detalle:

- `home.js`, `alertas.js`, `campanas.js`, `campana.js`, `proyeccion-textos.js`, `referencia.js`, `campana-lote.js`,
  `tablero.js`, `plan.js`, `pieza.js`: [campanas.md](campanas.md)
- `creadores.js`, `ficha.js`, `duelo.js`, `alta-editor.js`, `audiencia.js`, `scouting.js`, `lote.js`,
  `lista-cliente.js`: [creadores-y-scouting.md](creadores-y-scouting.md)
- `publicaciones.js`, `cruce.js`: [publicaciones-y-cruce.md](publicaciones-y-cruce.md)
- `estadistica.js`, `reportes.js`, `reporte-final.js`, `clientes.js`, `eficiencia.js`, `formulas.js`, `mas.js`:
  [analitica-y-reportes.md](analitica-y-reportes.md)
- `historial.js`, `midia.js`, `midia-resumen.js`, `recordatorios.js`, `favoritos.js`, `bandeja.js`:
  [historial-avisos-mi-dia.md](historial-avisos-mi-dia.md)
- `responsables.js`, `equipo.js`: [permisos-y-roles.md](permisos-y-roles.md)
- `formulario-creador.js`, `envios.js`: [paginas-publicas-y-formulario.md](paginas-publicas-y-formulario.md)
- `historias-capturadas.js`, `captura-ajustes.js`, `captura-campana.js`: [captura-apify.md](captura-apify.md)
- `vivo.js`: [vivo-y-guardado.md](vivo-y-guardado.md)
- `kalai.js`: [estilos-y-ui.md](estilos-y-ui.md)
- `usuarios.js`, `mi-clave.js`, `mi-cuenta.js`, `seguridad.js`: [acceso-y-sesion.md](acceso-y-sesion.md)
- `perezosas.js`, `cargadores.js`, `cargadores-test.js`: "Vistas que cargan aparte", abajo.

Una pantalla nueva va también a `VISTAS` de `scripts/revision-visual/capturar.mjs`, y lo que pida a la base, a
`base-falsa.mjs` ([pruebas.md](pruebas.md), "Revisión visual").

## Mapa de `src/calculo/`

**Lógica pura**, sin DOM, sin red y sin globales: lo que necesita (personas, `CFG`, fórmulas) lo recibe por parámetro.
Con tipos JSDoc y `checkJs` (`jsconfig.json`). Reglas en [reglas-del-codigo.md](reglas-del-codigo.md).

- `personas.js`, `engagement.js`, `estadistica.js`, `contacto.js`, `scouting.js`, `handles.js`, `invitados.js`,
  `buscador.js`, `plantilla.js`, `rut.js`, `filtros.js`, `seleccion.js`, `lote.js`, `listas.js`, `paginador.js`,
  `alta-manual.js`:
  [creadores-y-scouting.md](creadores-y-scouting.md)
- `campanas.js`, `alertas.js`, `calendario.js`, `seguimiento.js`, `proyeccion.js`, `referencia.js`, `brief.js`,
  `tablero.js`, `plan.js`, `aprobacion.js`: [campanas.md](campanas.md)
- `links.js`, `piezas.js`, `importar-cifras.js`, `cruce.js`, `frescura.js`:
  [publicaciones-y-cruce.md](publicaciones-y-cruce.md)
- `actividad.js`, `eficiencia.js`, `formulas.js`, `exportar-reporte.js`, `reporte-final.js`, `clientes.js`,
  `trabajo.js`: [analitica-y-reportes.md](analitica-y-reportes.md)
- `deshacer.js`, `ediciones.js`, `vivo.js`, `avisos.js`: [vivo-y-guardado.md](vivo-y-guardado.md)
- `historial.js`, `midia.js`, `recordatorios.js`, `favoritos.js`, `recientes.js`, `paleta.js`, `bandeja.js`:
  [historial-avisos-mi-dia.md](historial-avisos-mi-dia.md)
- `permisos.js`, `responsables.js`: [permisos-y-roles.md](permisos-y-roles.md)
- `sesion.js`, `inactividad.js`, `captcha.js`, `crear-clave.js`, `codigo.js`, `usuario.js`, `usuarios.js`:
  [acceso-y-sesion.md](acceso-y-sesion.md)
- `carga.js`, `cache.js`, `errores.js`, `fotos.js`, `red.js` (S106): [datos-y-carga.md](datos-y-carga.md)
- `enlaces.js`, `formulario.js`, `comunas-cl.js`, `revision.js`:
  [paginas-publicas-y-formulario.md](paginas-publicas-y-formulario.md)
- `captura.js`, `historias-capturadas.js`, `seguidores.js`: [captura-apify.md](captura-apify.md)
- `atajos.js`: [estilos-y-ui.md](estilos-y-ui.md)
- `fechas.js` (S116): la fecha y la hora de Chile para todos (`hoyChile`, `diaDeChile`, `sumarDias`, `partesChile`,
  `instanteChile`): [reglas-del-codigo.md](reglas-del-codigo.md), "Fechas de Chile"

## Vistas que cargan aparte (S46)

Para que al entrar se baje y se ejecute poco, `main.js` trae solo lo que necesitan el Home y lo que se usa desde él
(Creadores, la ficha, el duelo, Campañas, la campaña, Scouting, las alertas…). Van cada una en su archivo: Kal.AI (sus
poses, `ui/kal/*.webp`, se piden recién al abrirlo), Estadística, Audiencia, Reportes (con `exportar-google.js`;
pptxgenjs y write-excel-file siguen esperando al botón), Más (Ajustes, Despacho, Auditoría, glosario,
exportar/importar), Eficiencia, Clientes (S58), Equipo (S81) y Mi día.

- `irA(v)` mira `VISTA_MODULO` (`main.js`). La primera vez muestra la vista y un esqueleto (`.vista-cargando`, S44)
  mientras llega; si no llega, queda el error "No se pudo cargar esta pantalla." con "Reintentar" (`vista-reintentar`).
  Con el código ya cargado, `irA` no espera nada. Si mientras llega se fue a otra vista, no se pinta.
- `cargarVista(nombre)` lo pide una sola vez, llama a su `montar…()` (la tabla `MONTAR` de `perezosas.js`) y lo guarda;
  si falla, se vuelve a pedir la próxima vez. `vistaCargada(nombre)` lo da sin pedirlo (o `null`): así `aplicarDatos`
  bota los cachés de Audiencia solo si ya se abrió.
- Con el Home pintado, `precargarEnReposo(modulosQueVe(['est', 'aud', 'mas']))` pide esas en `requestIdleCallback`, de a
  una. A un `equipo` solo Audiencia, que trae consigo el código de Estadística porque lo importa; las otras son vistas
  de admin (S79). Kal.AI y Reportes, nunca solas.
- Lo de esas vistas que se usa desde el resto va por `perezosa(nombre, m => m.algo())` de `main.js` (S106:
  `cargarVista` envuelto en `importarOAvisar`): el "?" (`[data-nfo]` → `abrirNfo`), Kal.AI (`#bTut`, `#bTutM`) y
  Exportar e Importar del menú.
- Lo que el Home necesita de ellas está en un módulo propio que sí viene al entrar (`vistas/formulas.js`,
  `ui/descargar.js`, `ui/kal-cara.js`). Lo que un `montar…()` hacía al arrancar y no es de esa pantalla (la sesión de
  actividad de `montarMas`) está en `main.js`.
- `perezosas.js`: `cargarVista`, `vistaCargada`, `precargarEnReposo`, `VISTAS_PEREZOSAS`. `cargadores.js` /
  `cargadores-test.js`: qué vista es qué `import()`; el de test, estático.

### Tras un deploy

- Vercel borra los `/assets/*-hash.js` viejos y una pestaña abierta desde antes recibe 404 al pedir la vista.
- `vista-reintentar` llama a `reintentarVista` (`ui/recarga-vista.js`): con `navigator.onLine` recarga la página (el
  `index.html` es `no-cache` y trae los nombres nuevos) y anota la vista en `storePestana`
  (`radar_vista_tras_recargar`).
- Al arrancar, `main.js` la lee y la borra con `vistaTrasRecarga` y hace `irA` (Clientes a su lista; el reporte final,
  sin su campaña, a Campañas). Sin red, vuelve a pedirla.
- Es un clic explícito: el `beforeunload` de `ui/guardado.js` pregunta si algo se está guardando o quedó sin guardar. No
  hay recarga sola con `vite:preloadError` (podría cortar a alguien a mitad de algo).
- **S106 (R7): los `import()` que no pasan por `irA`** van por `importarOAvisar(() => import(…))` de
  `ui/version-nueva.js`: el "?", Exportar, Importar y Kal.AI (`perezosa` de `main.js`), write-excel-file (Excel del lote
  en `vistas/lote.js`, de Clientes y de los reportes en `ui/exportar-google.js`), `ui/pptx-libs.js` y read-excel-file
  (Importar cifras, `vistas/publicaciones.js`). Si el archivo no llegó con red (`esFallaDeImport` de `calculo/red.js`),
  muestra un aviso fijo **"Hay una versión nueva del Radar · Recargar"** (clave `version-nueva`) y rechaza con un error
  `VersionNueva`: quien llamó dice "…: recarga para armar el Excel." (`textoRecargar`) en vez de "Prueba de nuevo".
  "Recargar" hace lo de `vista-reintentar` (`fijarRecarga` en `main.js`). `main.js` escucha además
  `vite:preloadError` y muestra el mismo aviso, sin recargar solo. Sin red no se ofrece recargar.
- E2E: `pruebas/vista-tras-deploy.spec.mjs`.

### Cómo agregar una vista que carga aparte

1. Su `montar…()` solo engancha lo de su pantalla; lo que se usa fuera de ella va en un módulo que viene al entrar.
2. Agrégala con la misma clave en `vistas/cargadores.js` (`import()`) y en `cargadores-test.js` (estático), y su
   `montar…()` en `MONTAR` (`perezosas.js`).
3. En `main.js`, en `VISTA_MODULO` (vista de `irA` → clave), quita su `import` y llama a lo suyo con `mod.` dentro de
   `irA`, o con `cargarVista` desde otro lado. Nadie de lo que viene al entrar la importa de forma estática: si no,
   vuelve a `main`.
4. Revisa con `npx vite build` que salga en su archivo y que `main-*.js` no la traiga, y que en el build de test no
   aparezcan nombres nuevos con `$1` (`grep -E '^(const|let) \w+\$[0-9]' dist-test/assets/main-*.js`).

## Build y publicación

### `vite.config.js`

- Build normal de Vite (`index.html` + `assets/`, sin `vite-plugin-singlefile`), sin minificar, con los `const` de
  primer nivel intactos (`topLevelVar: false`); config de Vitest.
- **En producción** (no en modo test) el JS sale sin espacios ni comentarios
  (`output.minify: { compress: false, mangle: false, codegen: { removeWhitespace: true } }`): no renombra ni reescribe
  nada; `supabase-*.js` pesa ~68 KB gzip e `index-*.js` ~21. El CSS sigue sin minificar (lightningcss junta selectores
  en `:is()`: otro paso, con control del CSSOM). El build de test sale idéntico, así el puente no cambia
  (`scripts/build-sin-espacios.test.js`).
- **En los dos modos** el CSS sale sin comentarios (S115, CAR-1): el plugin `css-sin-comentarios`
  (`scripts/css-sin-comentarios.js`) los borra en `generateBundle`, sin tocar strings ni `url()`; el `index-*.css` del
  Radar baja de ~600 a ~490 KB (de ~87 a ~55 KB con brotli). Como corre después de calcular los nombres, el hash de
  un `.css` no cambia por sus comentarios (el contenido de un nombre dado es siempre el mismo CSS).
- En modo test, el alias que cambia `vistas/cargadores.js` por `cargadores-test.js`.
- En producción, `codeSplitting.groups` deja pptxgenjs (y `ui/pptx-libs.js`, con la jszip que comprime el .pptx) y los
  ayudantes de Vite (`\0vite/…`) en sus archivos, para que `main` no importe el de pptxgenjs ni `exportar-google`.
- `vite preview` del build de producción sirve las cabeceras de producción de `vercel.json` (el de test no: su puente es
  un eval).
- Plugins: `manualDelRadar` (el manual), `rutasPublicas` (las rutas `/p/…` en `npm run dev` y `vite preview`, y arma las
  entradas) y `RUTA_CREAR_CLAVE`, `cssSinComentarios` (CAR-1) y `archivosDelRadar` (CAR-2,
  `scripts/archivos-del-radar.js`): escribe en `precarga-radar.js` la lista de `main` y los trozos que importa, sin
  los que ya trae la entrada (los mismos que nombra el `import('./main.js')`, así que el hash no queda viejo).

### `vercel.json`

- Build y salida para Vercel, `ignoreCommand` (S70: contra `VERCEL_GIT_PREVIOUS_SHA`, respaldo `HEAD^`), `rewrites` y
  las cabeceras.
- Las cabeceras de S22a en todo, y la CSP (S22) en modo enforce en todo host salvo los previews
  (`von-radar-.*-vonraab\.vercel\.app`), que la reciben en Report-Only. Un dominio propio la recibe sin tocar nada.
- `Cache-Control` inmutable en `/assets/*` y `no-cache` en `/`, los dos HTML y `/p/…`.
- Detalle, checklist de cuentas y "Agregar un dominio propio": `docs/despliegue.md`.

### Otros archivos de la raíz

- `scripts/cabeceras-vercel.js` (S22): lee `vercel.json` y da las cabeceras que Vercel le manda a un host
  (`cabecerasPara(config, host, ruta?)`: sin ruta, solo las reglas `/(.*)`; con ruta, también las de `/assets/(.*)` y
  demás) y las de `vite preview`, con la CSP apuntando al Supabase del build
  (`cabecerasDePreview(config, url, sitioTurnstile)`; sin la clave del sitio, `cspConCaptcha` saca `TURNSTILE` de la
  CSP). Con su test de Vitest al lado (que también corre el `ignoreCommand` en un repo git temporal).
- `eslint.config.js`: recomendadas + `no-undef` (error) + `no-unused-vars` (aviso). En `src/`, solo `datos/cliente.js`
  (y `cliente-auth-publico.js`) puede importar `@supabase/*`. En `src/calculo/`, `no-restricted-imports` (nada de `ui/`,
  `vistas/`, `datos/` ni `main.js`) y `no-restricted-globals` (`document`, `window`, `localStorage`…).
- `public/robots.txt`: `Disallow: /`; Vite lo copia a `dist/`.
- `dist/`, `dist-test/`: salida de `npm run build` y `npm run build:test`. **No se versionan.**
- `src/**/*.test.js`: tests unitarios de Vitest, al lado de cada módulo, más los de `src/revisiones/`.

## Sin datos en el repo (S23)

- Los datos reales viven en Supabase y la fuente del importador, **fuera del repo** (ruta en `IMPORTADOR_ARCHIVO` del
  `.env`). No existe `src/datos/datos.json`.
- Los tests usan el fixture sintético `importador/fixtures/sintetico.js`.
- El job `chequeos` de la CI (`scripts/chequeo-datos.js`) falla si se versiona un xlsx, un `datos.json`, un RUT o un
  correo real.
