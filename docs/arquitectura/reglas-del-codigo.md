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
  - `nf` / `kf` / `pf` / `clp` (formato número / miles / % / pesos), `sinAc` (quitar acentos), `hoyISO` (fecha local);
  - `fechaTxt` / `fechaHora` / `listaY` (`ui/formato.js`; no las copies en la vista);
  - `sfx` (sonido, en `ui/sonido.js`), `tramoDe`, `TIER`, `TRAMO_LBL`, `recalcER`;
  - `copiarBtn` (botones de "Copiar") y `cabeceraModal` (la cabecera `.nfotop` con su ✕).
- **Un ER de persona o cuenta nuevo en pantalla va con `erHtml`, y en lo que se copia o imprime con `erCopia`**
  ([estilos-y-ui.md](estilos-y-ui.md)).
- **Un campo nuevo de monto o cantidad lleva `data-num` y se lee con `leerCampoNum`.**

## `localStorage` y `sessionStorage`

- Todo acceso a `localStorage` pasa por `store` (`src/ui/store.js`):
  - `store.get(clave, porDefecto)` y `store.set(clave, valor)` guardan JSON;
  - `store.getTexto` y `store.setTexto`, el texto tal cual; `store.claves()`, la lista.
  - Ya traen el `try/catch` (puede fallar en modo privado, con los datos del sitio bloqueados o con la cuota llena).
- Las únicas excepciones: `src/diseno.js` (el tema y la limpieza del diseño viejo), `src/inactividad.js` (S76, la marca
  de la última actividad) y `src/datos/cliente.js` (S82: dónde queda la sesión, la casilla "Mantener mi sesión iniciada"
  y sus marcas; con `ui/store.js`, el único que toca `sessionStorage`). Los usa `arranque.js` antes del login, que no
  importa `ui/`, y traen su propio `try/catch`.
- Lo que vale solo en esta pestaña va por `storePestana` (`ui/store.js`, sobre `sessionStorage`, con `quitar(clave)`
  como `store`; hoy, la vista a la que vuelve "Reintentar", `ui/recarga-vista.js`).
- El test es `src/almacenamiento.test.js` (Vitest) y el de `pruebas/s19-trabajo-compartido.spec.mjs`; los dos buscan la
  palabra en el archivo entero, así que fuera de esos archivos no se nombran ni en comentarios.

## El trabajo del equipo va a Supabase (S19)

- Se guarda con `datos/trabajo.js`, y cada guardado pasa por `guardando(promesa, 'la propuesta')` (`ui/guardado.js`),
  que lo muestra en la barra y devuelve `{ok, valor}` o `{ok: false, error}` sin lanzar
  ([vivo-y-guardado.md](vivo-y-guardado.md)).
- Lo normal es mostrar el cambio al tiro y, si la base no lo acepta, volver atrás.
- Autor y fecha los pone la base: nunca se mandan desde el cliente.
- Lo cargado está en `T` (`estado.js`) y quién entró en `YO` (con su `id`, el de `auth.uid()`).
- **Las fotos están en Storage (S21), no en base64** ([datos-y-carga.md](datos-y-carga.md)).
- **La configuración y la actividad tampoco van al navegador (S20):**
  - `CFG`, las fórmulas, las noticias y la lista del equipo salen de `config_equipo` (`CONF` en `estado.js`) y se
    guardan con `configGuardar(cambios, 'qué')`, solo si `esAdmin()`: a un miembro `equipo` la UI no le ofrece guardar
    (la RLS igual lo rechazaría). Lo fuera de rango se sanea en memoria y solo un admin persiste la corrección.
  - La actividad se registra con `registrar('ficha', {persona_id})` (`datos/actividad.js`): solo ids y tipos, nunca
    textos (lo escrito en la búsqueda no sale).

## `src/calculo/` es lógica pura

- No importa de `ui/`, `vistas/`, `datos/` ni `main.js`, no toca el DOM ni el navegador y recibe por parámetro lo que
  necesite (por ejemplo `erOkDe(p, CFG)`). ESLint lo revisa.
- Cada función pública lleva su tipo JSDoc y su test en el `.test.js` de al lado.
- Los tipos los revisa `npm run typecheck` (`tsc` 5.9.3, fijo en devDependencies, con `src/calculo/jsconfig.json`:
  `checkJs`, `strictNullChecks` y las libs `ES2022` + `WebWorker`, sin `DOM`: usar `document` o `window` en calculo/ da
  error), que corre en la CI después de lint y tiene que salir en 0.
- Un `@` suelto en un comentario JSDoc se lee como etiqueta: va entre comillas invertidas (`` `@` ``).
- Ampliar el typecheck a `datos/` y `ui/` queda pendiente.

## Estado compartido

- En `src/estado.js`, exportado con su nombre; **no** son globales de `window`: `D` (JSON crudo), `M = D.meta`,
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

## El puente de pruebas

- Lo que los E2E usan por `enRadar` y vive fuera de `main.js` (`estado.js`, `vistas/`, `calculo/` o `ui/`) se importa en
  `main.js` **con su mismo nombre** (sin `as`). Si `main.js` no lo usa, va además en la línea `void [...]` del final,
  para que ESLint no lo cuente como sin usar.
- **Ojo:** el `void` no trae nada del archivo de entrada (lo que importa `arranque.js`, como `diseno.js`): el bundler
  descarta el `void` y no importa de otro archivo lo que nadie usa.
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
