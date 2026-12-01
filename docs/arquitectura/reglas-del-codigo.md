# Reglas para trabajar el código

Las reglas largas, con su porqué. `CLAUDE.md` trae la versión corta.

## Leer el código

- **Nunca leas con Read `src/ui/kal-cara.js`, las poses `src/ui/kal/*.webp`, `dist/index.html` ni
  `dist-test/index.html`:** traen una línea base64, binarios o líneas enormes y rompen el contexto.
- Para leer código usa `Read` con `offset/limit` o `grep -n` + `sed -n 'A,Bp'`.
- Para inspeccionar datos usa el fixture sintético o la base; el JSON real no está en el repo.
- Los números de línea se mueven con cada cambio. **Ubica el código por nombre de función o por el comentario de
  sección**, nunca solo por número de línea.
- **No modifiques los datos** salvo que el slice lo pida explícitamente.

## Estilo

- JS vanilla, funciones flecha `const x = () => …`, estado en variables del módulo, HTML armado con template strings.
- Comentarios y textos de la UI **en español**, en el mismo tono conversacional que ya tienen.
- Usa los helpers que ya existen antes de crear otros:
  - `$` (getElementById, en `ui/dom.js`);
  - `esc` (escapar HTML; vive solo en `ui/escape.js`, la app lo toma de `ui/formato.js` y las páginas públicas de
    `ui/escape.js`);
  - `urlSegura`: todo `href` armado con datos va como `esc(urlSegura(link))`; solo deja pasar http, https y mailto;
  - `nf` / `kf` / `pf` / `clp` (formato número / miles / % / pesos), `sinAc` (quitar acentos),
    `hoyISO` (la fecha de Chile, de `ui/fechas.js`; en `calculo/`, `hoyChile` y lo demás de `calculo/fechas.js`: ver
    "Fechas de Chile");
  - `fechaTxt` / `fechaHora` / `listaY` (`ui/formato.js`; no las copies en la vista);
  - `sfx` (sonido, en `ui/sonido.js`), `tramoDe`, `TIER`, `TRAMO_LBL`, `recalcER`;
  - `copiarBtn` (botones de "Copiar") y `cabeceraModal` (la cabecera `.nfotop` con su ✕).
- **Un ER de persona o cuenta nuevo en pantalla va con `erHtml`, y en lo que se copia o imprime con `erCopia`**
  ([estilos-y-ui.md](estilos-y-ui.md)).
- **Un campo nuevo de monto o cantidad lleva `data-num` y se lee con `leerCampoNum`.**

## Fechas de Chile (S116, PT-1)

- **La fecha y la hora de Chile se calculan solo en `src/calculo/fechas.js`:** `hoyChile(ahora?)`, `diaDeChile(iso)`
  (la fecha de Chile de un instante), `sumarDias(iso, n)`, `partesChile(t)` (`{fecha, h, mi, dia}`),
  `instanteChile(fecha, h, mi)` y `ZONA_CHILE`. En la UI, `ui/fechas.js` es su fachada con "ahora" puesto (`hoyISO`,
  `isoMas`, `diaMas`). Había 7 copias de "sumar días" con 4 nombres y cada arreglo de fechas dejaba otras mal.
  `fechaComoISO(v)` (S117, UX-14) pasa a AAAA-MM-DD una fecha escrita de otra forma (un instante, "30-11-2026"), para
  mostrarla con `fechaTxt` ("30 de noviembre", `ui/formato.js`), el formato de las fechas de las pantallas.
- Los cambios de hora: en abril una hora que pasa dos veces es la primera (UTC−3); en septiembre una que no existe
  (00:00–00:59 del domingo) se corre hacia adelante, así `instanteChile(fecha, 0)` es siempre el comienzo de ese día.
- `src/revisiones/una-sola-hora-de-chile.test.js` falla si aparece `'America/Santiago'`, un `sumarDias`/`desfase`/…
  propio o una suma de días a mano fuera de `fechas.js`. Un formateador de texto con la zona de Chile va en su lista
  `FORMATEADORES_DE_TEXTO`, con su porqué (hoy ninguno: la hora "14:30" sale de `partesChile`).
- Las Edge Functions (Deno) no importan `src/`: la captura tiene su propio `sumarDias` y su formateador en
  `supabase/functions/captura/` (`perfiles.js`, `topes.js`, `mapeo.js`).
- `calculo/enlaces.js` (`venceTexto`, "Vence hoy / mañana") cuenta los días en la hora del aparato a propósito: es el
  texto para quien mira el enlace.

## `localStorage` y `sessionStorage`

- Todo acceso a `localStorage` pasa por `store` (`src/ui/store.js`):
  - `store.get(clave, porDefecto)` y `store.set(clave, valor)` guardan JSON;
  - `store.getTexto` y `store.setTexto`, el texto tal cual; `store.claves()`, la lista.
  - Ya traen el `try/catch` (puede fallar en modo privado, con los datos del sitio bloqueados o con la cuota llena).
- Las únicas excepciones: `src/app/tema-y-barra.js` (el tema y la limpieza del diseño viejo),
  `src/sesion/inactividad.js` (S76, la marca de la última actividad) y `src/datos/cliente.js` (S82: dónde queda la
  sesión, la casilla "Mantener mi sesión iniciada" y sus marcas; con `ui/store.js`, el único que toca `sessionStorage`).
  Los usa `arranque.js` antes del login, que no importa `ui/`, y traen su propio `try/catch`.
- Lo que vale solo en esta pestaña va por `storePestana` (`ui/store.js`, sobre `sessionStorage`, con `quitar(clave)`
  como `store`; hoy, la vista a la que vuelve "Reintentar", `ui/recarga-vista.js`).
- El test es `src/revisiones/almacenamiento.test.js` (Vitest) y el de `pruebas/s19-trabajo-compartido.spec.mjs`; los dos
  buscan la palabra en el archivo entero, así que fuera de esos archivos no se nombran ni en comentarios.

## El trabajo del equipo va a Supabase (S19)

- Se guarda con `datos/trabajo.js`, y cada guardado pasa por `guardando(promesa, 'la propuesta', {id, reintentar})`
  (`ui/guardado.js`), que lo muestra en la barra y devuelve `{ok, valor}` o `{ok: false, error}` sin lanzar
  ([vivo-y-guardado.md](vivo-y-guardado.md)).
  - `id` es el registro, si lo tienes; con `reintentar`, la barra ofrece su botón Reintentar ("Toca Reintentar").
  - Cada guardado pide de vuelta sus filas y las junta en memoria (`alDia`), para que un cambio en vivo no lo deshaga.
  - El `beforeunload` pregunta también mientras quede un guardado que falló y que reintentar podría guardar
    (`haySinGuardar()` del indicador, por `que` y registro, o `scSinGuardar()` de Scouting); deja de preguntar cuando
    eso mismo se guarda bien, con `yaNoFaltaGuardar(que, id)`, o al cerrar ese error de la barra.
  - Un E2E que falla un guardado y recarga ve el diálogo; sin oyente de `dialog`, Playwright lo acepta solo (E4c,
    [pruebas.md](pruebas.md)).
- Lo normal es mostrar el cambio al tiro y, si la base no lo acepta, volver atrás.
- Autor y fecha los pone la base: nunca se mandan desde el cliente.
- Lo cargado está en `T` (`estado.js`) y quién entró en `YO` (con su `id`, el de `auth.uid()`).
- **Las fotos están en Storage (S21, bucket privado `fotos`), no en base64:** se pintan con `imgFoto(p)` (`ui/fotos.js`;
  [datos-y-carga.md](datos-y-carga.md)).
- **La configuración y la actividad tampoco van al navegador (S20):**
  - `CFG`, las fórmulas, las noticias y la lista del equipo salen de `config_equipo` (`CONF` en `estado.js`) y se
    guardan con `configGuardar(cambios, 'qué')`, solo si `esAdmin()`: a un miembro `equipo` la UI no le ofrece guardar
    (la RLS igual lo rechazaría). Lo fuera de rango se sanea en memoria y solo un admin persiste la corrección.
  - La actividad se registra con `registrar(tipo, {ids})`, por ejemplo `registrar('ficha', {persona_id})`
    (`datos/actividad.js`): solo ids y tipos, nunca textos (lo escrito en la búsqueda no sale).

## `src/calculo/` es lógica pura

- No importa de `ui/`, `vistas/`, `datos/` ni `main.js`, no toca el DOM ni el navegador y recibe por parámetro lo que
  necesite (por ejemplo `erOkDe(p, CFG)`). ESLint lo revisa.
- Cada función pública lleva su tipo JSDoc y su test en el `.test.js` de al lado.
- Los tipos los revisa `npm run typecheck` (`tsc` 5.9.3, fijo en devDependencies, con `src/calculo/jsconfig.json`:
  `checkJs`, `strictNullChecks` y las libs `ES2022` + `WebWorker`, sin `DOM`: usar `document` o `window` en calculo/ da
  error), que corre en la CI después de lint y tiene que salir en 0.
- Un `@` suelto en un comentario JSDoc se lee como etiqueta: va entre comillas invertidas (`` `@` ``).

## El typecheck de la capa de datos

- `npm run typecheck` corre también `tsc -p src/jsconfig.json` (con `DOM`, `checkJs`, `strictNullChecks`):
  `src/datos/`, `src/sesion/`, `src/app/estado.js` y `src/app/tema-y-barra.js`, y lo que importan (`ui/formato.js`,
  `ui/dom.js`, `importador/mapeo.js`…). `arranque.js` y `main.js` quedan fuera: importan todas las vistas (medido el
  2026-11-30: sumarlos trae ~400 y ~330 errores, casi todos de `vistas/` y `ui/`; `app/entrada.js` sola, 8 de `ui/`).
- **La forma de la base** está en `src/datos/tipos-de-la-base.js`, **generado** por `node scripts/tipos-de-la-base.mjs`:
  aplica `supabase/migrations/` en una base local propia (la de `scripts/base-local.sh`, nunca producción) y escribe
  cada tabla (`Row`, `Insert`, `Update`, claves foráneas) y cada función que puede llamar `authenticated`. No se edita
  a mano: después de una migración que toca tablas o RPC, se corre el script y el archivo va en el mismo commit
  (`--revisar` solo dice si está al día y qué líneas cambian; `scripts/tipos-de-la-base.test.js` lo compara con
  `BASE_LOCAL=1`). **La CI lo revisa** (S116, PT-2): el job `ci` de `ci.yml` corre `--revisar --url <DB_URL>` contra el
  Postgres de `supabase start` (con `--url` el script lee el catálogo de una base ya levantada, con psql, en vez de
  levantar la de Homebrew). Igual hay que correrlo con cada migración y subir el archivo en el mismo commit.
- `datos/cliente.js` tipa `supabase` como `ClienteBase` (`SupabaseClient<Base>`, sin null: sin configuración la app no
  se monta). Con eso tsc avisa si una tabla, una columna de un filtro (`eq`, `in`, `order`…), un insert o un update, o
  el nombre o un argumento de una RPC no existen.
- **Los select:** `pedir` (`datos/pedir.js`) no acepta una consulta cuyo select pide una columna que la tabla no tiene
  (`SinColumnasMalas`); la carga hace lo mismo con `tabla()` de `datos/cargar.js`. Para que tsc lo lea, las columnas
  van en **un solo texto fijo** (sin `+` ni armado en una función); `COLUMNAS_CARGA.<tabla>` también sirve.
- Para nombrar filas: `Fila<'personas'>`, `FilaNueva<'personas'>` y `CambiosDe<'personas'>`
  (`/** @import { Fila } from './tipos-de-la-base.js' */`). jsonb es `any`: su forma la decide quien la lee.
- Un cast (`/** @type {X} */ (valor)`) solo donde la base lo asegura y tsc no lo ve (un check, un trigger, un
  filtro), con un comentario que diga por qué.

## Estado compartido

- En `src/app/estado.js`, exportado con su nombre; **no** son globales de `window`: `D` (JSON crudo), `M = D.meta`,
  `B = M.bench`, `P` (personas ya fusionadas), `PID`, `CFG` (configuración del equipo), `CONF` (lo leído de
  `config_equipo`), `F` (filtros de búsqueda).
- Los objetos se cambian por dentro (`F.q = …`, `CFG.er_tope = …`). Un import no se puede reasignar, así que para
  reemplazar un valor entero se usa la función de `estado.js` que lo hace (`cfgRestablecer`, `invalidarFitER`), y una
  persona nueva entra con `agregarPersona` (la suma a `P` y a `PID`).
- Lo mismo con el estado de una vista que se cambia desde otra: `primeraPagina()` pone en 1 la página de Creadores.
- No exportes variables a `window` para facilitar los tests: los tests tienen su propio acceso
  ([pruebas.md](pruebas.md)).

## Vistas

- Las vistas de `src/vistas/` no tocan la página al importarse: lo hacen en su `montar…()`, que `main.js` llama en
  orden.
- Tampoco importan `main.js`: para cambiar de vista usan `irA` de `ui/navegacion.js`.

## Palabras y campos

- **Una palabra por concepto:** "contraseña" (nunca "clave"; en el código y los archivos quedó `clave`:
  `crear-clave.html`, `CLAVE_MINIMA`), "usuario", "aparato" ("equipo" es el rol). Ver el glosario
  ([README.md](README.md#glosario)).
- Todo campo tiene nombre (`<label for>` o `aria-label`). `src/revisiones/textos.test.js` y
  `src/revisiones/controles.test.js` lo revisan.

## Un solo diseño (B) y accesibilidad

- El diseño clásico (A) se retiró el 2026-11-19, también del build de pruebas: no hay `esB()` ni ramas de A
  (`src/revisiones/un-solo-diseno.test.js` lo vigila).
- `index.html` trae `<html data-diseno="b">` fijo y el CSS nuevo va bajo `:root[data-diseno="b"]` en su archivo de
  `src/estilos/pantallas/` (y en su lugar de `src/estilos/app.css`, si es un archivo nuevo): el prefijo le da la
  especificidad para ganarle a la base, `radar/` (por qué no se quita: [estilos-y-ui.md](estilos-y-ui.md), "CSS").
  `radar/` pone `[hidden]` en `display:none!important`: `hidden` queda
  para lo que el JS muestra y esconde, no para lo que siempre se ve. `limpiarDisenoViejo` (`app/tema-y-barra.js`)
  borra la elección vieja.
- Una capa nueva es un `<dialog>` con `showModal()` o usa `abrirCapa`/`cerrarCapa` (`ui/capa.js`).
- Un campo, select o chip nuevo pinta su borde con `--app-control-borde` (3:1, `src/estilos/contraste-radar.test.js`).
- Un error de campo va con `avisarCampo`. Detalle: [estilos-y-ui.md](estilos-y-ui.md).

## Vistas por rol y manual

- Qué ve cada rol vive en `calculo/permisos.js` (con `ui/permisos.js`). Una vista, un atajo o una entrada del menú que
  sea de admin se agrega ahí. Es una regla de pantalla: lo que el `equipo` no puede tocar lo cierra la RLS
  ([permisos-y-roles.md](permisos-y-roles.md)).
- **Un botón o una pantalla que se agrega, quita o renombra actualiza el manual (`docs/manual-del-radar.md`) en el mismo
  PR** (o en el mismo commit, si es un arreglo suelto).

## La base

- Migraciones con `npx supabase migration new <nombre> < /dev/null`, con RLS y pgTAP, sin `select *` hacia afuera.
- Una función nueva no nace con EXECUTE para nadie: lleva su `grant execute … to …` escrito (un helper de `private`
  que use una política, `to authenticated`). Una tabla nueva usa identity, no `serial`.
- Una firma que la base reponga en un UPDATE deja pasar el null solo con `private.cuenta_borrada(id)`.
- Un `equipo` solo ve las campañas y propuestas que creó o donde es responsable, más las importadas (S81).
- Lo que una ficha cuenta (`historial`, S85) lo anota un trigger con `private.anotar`, nunca el cliente, y sin el valor
  de un dato de contacto. El Historial de una ficha (notas y cambios) se pinta con
  `montarHistorial(contenedor, {tipo, id})` de `vistas/historial.js` (S86).
- Una pieza comprometida (`piezas_plan`, S87) la deja publicada la base al registrarse su publicación: el cliente no
  escribe su estado; se va con su creador al quitarlo de la campaña (`quitar_de_campana`) y su Deshacer la vuelve a
  crear.
- Las migraciones y las Edge Functions (`admin-usuarios`, `captura`) se aplican a producción **antes** de mergear
  (`docs/runbook.md` §9).
- Detalle: [permisos-y-roles.md](permisos-y-roles.md) y `docs/supabase.md`.

## El puente de pruebas

- Lo que los E2E usan por `enRadar` y vive fuera de `main.js` (`estado.js`, `vistas/`, `calculo/` o `ui/`) se importa en
  `main.js` **con su mismo nombre** (sin `as`). Si `main.js` no lo usa, va además en la línea `void [...]` del final,
  para que ESLint no lo cuente como sin usar.
- **Ojo:** el `void` no trae nada del archivo de entrada (lo que importa `arranque.js`, como `tema-y-barra.js`): el
  bundler descarta el `void` y no importa de otro archivo lo que nadie usa.
- Cuando hay otra versión con el mismo nombre (por ejemplo `fitER()` con caché o `proyectar()` que lee la pantalla), la
  de `calculo/` se importa con `as` donde se use, y la que ven los E2E es la que importa o declara `main.js`.
- **Puente chequeado:** `node scripts/puente-libres.mjs` (en la CI, antes de Chromium y Supabase; en local, después de
  `npm run build:test`) revisa que cada nombre libre de las funciones de `enRadar` en `pruebas/` esté declarado con ese
  nombre exacto en `dist-test/assets/main-*.js`, y si no, falla con el nombre y el spec. `scripts/puente-libres.test.js`
  exige además que la línea `void [...]` no tenga nombres que ningún E2E use.
- Cómo funciona el puente: [pruebas.md](pruebas.md).

## Clics

- Lo que se aprieta lleva `data-accion="nombre"` (con sus datos en otros `data-*`) y la vista registra qué hacer con
  `acciones({nombre: (el, e) => …})` (`ui/acciones.js`) en su `montar…()`.
- Un solo listener en `document.body` despacha al `data-accion` más cercano al clic.
- Todavía conviven muchos `.onclick =` (re-enganchados tras cada `innerHTML`, en `main.js`, `campanas/`,
  `alta-editor/`, `mas/` y `scouting/`) y `addEventListener('click')`. Se pasan a `data-accion` solo cuando se
  toca esa función, sin migración masiva ni regla de ESLint.
- **Ojo:** un `.onclick =` reemplaza en silencio al anterior, y `acciones()` pisa un nombre ya registrado
  (`Object.assign`).
- Nada de `onclick="…"` en el HTML: la CSP de S22 los prohíbe.

## La CSP de producción (S22)

- Solo deja cargar scripts propios (sin `eval`, `new Function` ni JS en línea), estilos propios o en línea, fuentes
  propias (`src/estilos/fuentes.css`), imágenes propias, `data:`, `blob:` y de Supabase, y conexiones al propio origen y
  a Supabase.
- También el script y el iframe de Cloudflare Turnstile (`https://challenges.cloudflare.com`, el CAPTCHA del login,
  S71), que solo se pide con `VITE_TURNSTILE_SITE_KEY`.
- Un recurso de otro dominio no carga: si de verdad hace falta, va en `vercel.json` y en
  `scripts/cabeceras-vercel.test.js` (ver `docs/despliegue.md`).

## Descargas (S39)

- Un archivo que se arma en el navegador (.pptx, .xlsx) se descarga con un `<a download>` a un `blob:` URL (`descargar`
  de `ui/descargar.js`); la CSP lo permite.
- Las librerías que lo arman (`pptxgenjs`, `write-excel-file`, versiones fijas en `package.json`) se importan con
  `import()` al apretar el botón, en su propio chunk, y no usan `eval` ni recursos de otro dominio.
- Nada de scripts externos: solo lo instalado por npm y empaquetado por Vite.
