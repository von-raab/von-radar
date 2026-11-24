# Radar Von-Raab

Plataforma interna de Von Raab para buscar creadores (influencers), compararlos, armar campañas y
propuestas de scouting, y leer estadística de rendimiento. La usa solo el equipo interno: pide login (usuario o correo y
contraseña, cuentas que crea un admin), lee sus datos de Supabase y se publica en Vercel.

- **Lo primero que se lee: `docs/ESTADO.md`** (una página: qué está en producción, qué falta subir y en qué orden, qué
  no se ha probado, qué está apagado y qué decide el usuario).
- Repo: github.com/von-raab/von-radar — **PRIVADO. Debe seguir privado** (ver "Datos personales").
- **Este archivo es el mapa del presente.** El detalle por archivo, las reglas largas, las pruebas y la operación están
  en `docs/arquitectura/` (índice y glosario —B, S##, VRnnn, el puente— en `docs/arquitectura/README.md`); cómo se llegó
  a cada cosa, slice por slice, en `docs/historia-por-slice.md`. Cuando un doc de slice pide "Lee `CLAUDE.md` (S47
  cambios en vivo, "Deshacer siempre a la vista"…)", eso está en la historia (las pantallas de B) o en el archivo del
  área de `docs/arquitectura/` (los archivos y la base), con el mismo título.
- **Documentación de entrega, para la agencia:** `README.md` (con "Para desarrollar"), `docs/manual-del-radar.md` (uso;
  el build lo publica en `/manual.html`), `docs/runbook.md` (incidentes, usuarios, respaldos, costos, "Día 1 de la
  entrega", "Qué rotar cuando alguien se va") y `docs/operacion.md` (workflows, Auth, logs, Realtime, 2FA). La base y el
  importador: `docs/supabase.md`; Vercel, dominio y CAPTCHA: `docs/despliegue.md`.

## Estructura

Vite + JS vanilla en módulos ES. Una línea por carpeta o archivo; el detalle de cada uno, en `docs/arquitectura/` (el
mapa de módulos por área está en `docs/arquitectura/capas-y-arranque.md`).

| Ruta | Qué es |
|---|---|
| `index.html` | El esqueleto: `<head>`, la pantalla de acceso `#acceso` y el HTML de las vistas. `body.bloqueado` hasta que hay datos |
| `src/arranque.js` | La entrada: login, código de 2FA (S76), "Mantener mi sesión" (S82), carga con progreso y copia local (S45); con sesión y datos importa `main.js`. No importa `ui/` ni `vistas/` |
| `src/main.js` | Monta las vistas, la navegación (`irA`, el menú Más), el tema y la entrada (~550 líneas); al final, el puente de pruebas |
| `src/estado.js` | El estado compartido, exportado con su nombre: `D`, `M`, `P`, `PID`, `T`, `YO`, `CFG`, `CONF`, `F` y las funciones que lo cambian |
| `src/vistas/` | Una vista por módulo, cada una con su `montar…()`. Las que el Home no necesita cargan aparte (`perezosas.js`, `cargadores.js`; cómo agregar una: "Vistas que cargan aparte") |
| `src/calculo/` | Lógica pura, sin DOM ni red, con su tipo JSDoc y su test al lado (permisos, personas, alertas, carga, sesión, enlaces…) |
| `src/ui/` | Helpers compartidos: `dom`, `escape`, `formato`, `store`, `acciones`, `guardado`, `avisos`, `capa`, `menu`, `permisos`, `descargar`, `seleccion`… |
| `src/datos/` | La única capa que habla con Supabase: `cliente.js` (y `cliente-auth-publico.js`) importan supabase-js; `cargar.js`, `trabajo.js`, `vivo.js`… |
| `src/inactividad.js`, `src/salida.js`, `src/captcha.js`, `src/diseno.js` | Vigía de inactividad (S76); "Salir"; Turnstile (S71, solo con `VITE_TURNSTILE_SITE_KEY`); el tema antes del login y la limpieza del diseño clásico retirado |
| `src/estilos/` | `radar.css` (la base), `b/` (el diseño, bajo `:root[data-diseno="b"]` fijo en `index.html`, tokens `--b-*`), las fuentes propias y los CSS de las páginas públicas |
| `src/ui/kal.js`, `src/ui/kal/`, `src/ui/kal-cara.js` | Kal.AI: las poses en webp (se piden al abrirlo) y la cara en base64 |
| `publico.html`, `src/publico/` | Páginas públicas `/p/<tipo>/<token>` (lista, formulario, reporte, revisión), sin la sesión del equipo y sin supabase-js (`rpcPublica`) |
| `crear-clave.html`, `src/crear-clave/` | Crear la contraseña desde el enlace del correo (S80) |
| `manual.html`, `scripts/manual.js` | El manual (`docs/manual-del-radar.md`) convertido a HTML dentro del build |
| `src/**/*.test.js` | Tests de Vitest al lado de cada módulo, más los que revisan todo `src/` (`humo`, `textos`, `almacenamiento`, `controles`…). De mentira y compartidos: supabase-js en `src/datos/consulta-falsa.js`, los almacenamientos y el arranque del cliente en `src/almacen-falso.mjs`, el contraste de WCAG y los colores de B en `src/estilos/contraste-css.js` |
| `importador/` | Carga los datos a Supabase desde un JSON fuera del repo (ver "Importador") |
| `pruebas/` | E2E de Playwright: `radar.mjs` (helpers), `sesiones.mjs` y `global-setup.mjs` (sesiones por rol), `proyectos-e2e.mjs`; `vigia/` va aparte |
| `supabase/` | `migrations/`, `seed.sql` sintético, pgTAP (`tests/database/`), `tests/imitacion.sql`, `functions/` (`admin-usuarios`, `captura` —apagada sin `APIFY_TOKEN`— y `_compartido`, que `src/calculo/` reexporta) y `templates/` (correos) |
| `scripts/` | `base-local.sh`, `chequeo-datos.js`, `puente-libres.mjs`, `prerrequisitos.sh`, `cabeceras-vercel.js`, `vigia.js`, `respaldo.sh`… |
| `.github/workflows/` | `ci.yml`, `supabase.yml`, `merge-automatico.yml` y los de operación (respaldo, vigía, Supabase sin pausas) |
| `vite.config.js` | Las cuatro entradas, el manual, las rutas públicas en dev; sin minificar (en producción solo saca espacios); config de Vitest |
| `vercel.json` | Build, `ignoreCommand`, `rewrites` y cabeceras con la CSP (detalle en `docs/despliegue.md`) |
| `eslint.config.js` | Recomendadas + `no-undef`; supabase-js solo en `datos/cliente.js` y `cliente-auth-publico.js`; `calculo/` sin `ui/`, `vistas/`, `datos/` ni DOM |
| `docs/` | `ESTADO.md`, manual, runbook, operación, despliegue, supabase, PRD y `slices/`, `salida-v4.md`, `salida-mejoras.md`, `salida-v5.md`, `arquitectura/` (un archivo por área), `historia-por-slice.md` |
| `dist/`, `dist-test/` | Salida de `npm run build` y `npm run build:test`. **No se versionan** |

Las tablas, la RLS y las RPC están en `docs/supabase.md` y, por área, en `docs/arquitectura/`:
`permisos-y-roles.md` (Responsables, **Firmas y cuentas borradas**, Permisos mínimos), `paginas-publicas-y-formulario.md`
(Enlaces públicos, Listas para el cliente, Formulario para creadores, el enlace de revisión del cliente),
`historial-avisos-mi-dia.md` (Historial y notas, Mi día, Recordatorios, Favoritos y recientes, Avisos: la bandeja),
`campanas.md` (Lote en la campaña, Piezas comprometidas, Aprobación de contenido, Pulido de la base),
`publicaciones-y-cruce.md` (Cruce con el export) y `captura-apify.md` (la captura automática, **apagada**; diseño en
`docs/captura-automatica.md`).
Los datos reales no están en el repo: viven en Supabase y la fuente del importador, fuera del repo.

Los números de línea se mueven con cada cambio. **Ubica el código por nombre de función o por el
comentario de sección**, nunca solo por número de línea.

## Comandos

Node 24 (`.nvmrc`) y `npm ci`. Con Node 25 también corre (`npm ci` avisa `EBADENGINE` por vitest: se ignora).

| Comando | Qué hace |
|---|---|
| `npm run dev` | Vite en http://localhost:5173 (en Conductor, en `$CONDUCTOR_PORT`). Necesita las `VITE_` en `.env` (ver "Cómo probar") |
| `npm run build` | `dist/`: lo que publica Vercel. Toma `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` y, si está, `VITE_TURNSTILE_SITE_KEY` |
| `npm run build:test` | `dist-test/`: igual, con el puente de pruebas para los E2E |
| `npm run preview` | Sirve el build con las cabeceras de producción, CSP incluida |
| `npm test` | Arma los dos builds y corre los E2E. **Necesita un Supabase local** (Docker); sin Docker, corren en la CI |
| `npm run lint` | ESLint: tiene que quedar en 0 errores (hoy da 0 errores y 0 avisos) |
| `npm run typecheck` | `tsc` sobre `src/calculo/` (`src/calculo/jsconfig.json`): 0 errores |
| `npx vitest run` | Tests unitarios (`src/`, `scripts/`, `importador/`, `supabase/functions/`). También `npm run test:unit` |
| `node scripts/chequeo-datos.js` | Falla si se versiona un xlsx, un `datos.json`, un RUT o un correo real |
| `node scripts/puente-libres.mjs` | Después de `npm run build:test`: cada nombre que usan los E2E existe en el puente |
| `bash scripts/base-local.sh todo` | La base sin Docker ni Actions: Postgres 17 + pgTAP de Homebrew, migraciones, seed y todos los pgTAP (~10 s). Ver `docs/supabase.md`, "Probar la base" |

## Reglas para trabajar el código

- **Nunca leas con Read `src/ui/kal-cara.js`, las poses `src/ui/kal/*.webp`, `dist/index.html` ni `dist-test/index.html`**:
  traen base64 o binarios y rompen el contexto. Usa `Read` con `offset/limit` o `grep -n` + `sed -n 'A,Bp'`.
- **No modifiques los datos** salvo que el slice lo pida explícitamente.
- Estilo: JS vanilla, funciones flecha `const x = () => …`, estado en variables del módulo, HTML con template strings.
  Comentarios y textos de la UI **en español**, en el tono conversacional que ya tienen, con **una palabra por
  concepto**: "contraseña" (nunca "clave"; en el código y los archivos quedó `clave`: `crear-clave.html`,
  `CLAVE_MINIMA`), "usuario", "aparato" ("equipo" es el rol). Todo campo tiene nombre
  (`<label for>` o `aria-label`). `src/textos.test.js` y `src/controles.test.js` lo revisan.
- Usa los helpers que ya existen: `$` (`ui/dom.js`), `esc` (solo en `ui/escape.js`; la app lo toma de `ui/formato.js`),
  `urlSegura` (todo `href` con datos va como `esc(urlSegura(link))`), `nf` / `kf` / `pf` / `clp`, `sinAc`, `hoyISO`,
  `fechaTxt` / `fechaHora` / `listaY`, `sfx`, `tramoDe`, `TIER`, `TRAMO_LBL`, `recalcER`, `copiarBtn`, `cabeceraModal`.
- **Todo acceso a `localStorage` pasa por `store`** (`ui/store.js`: `get`, `set`, `getTexto`, `setTexto`, `claves`), que
  trae su `try/catch`: si falla (modo privado, cuota llena) no hay nada que hacer, así que **el `catch` vacío es a
  propósito** (ESLint lo permite solo en `catch`). Lo de una sola pestaña va por `storePestana`. Excepciones:
  `src/diseno.js`, `src/inactividad.js` y `src/datos/cliente.js`, que corren antes del login. `src/almacenamiento.test.js`
  busca la palabra en todo `src/`: fuera de esos archivos no se nombra ni en comentarios.
- **El trabajo del equipo no va al navegador:** se guarda en Supabase con `datos/trabajo.js`, y cada guardado pasa por
  `guardando(promesa, 'la propuesta', {id, reintentar})` (`ui/guardado.js`; `id`, el registro, si lo tienes; con
  `reintentar`, en B la barra ofrece "Haz clic aquí para reintentar"), que devuelve `{ok, valor}` o `{ok: false, error}`
  sin lanzar. Se muestra el cambio al tiro y, si la base no lo acepta, se vuelve atrás. Autor y fecha los pone la base.
  Cada guardado pide de vuelta sus filas y las junta en memoria (`alDia`), para que un cambio en vivo no lo deshaga.
  En B, el `beforeunload` pregunta también mientras quede un guardado que falló y que reintentar podría guardar
  (`haySinGuardar()` del indicador, por `que` y registro, o `scSinGuardar()` de Scouting); deja de preguntar cuando eso
  mismo se guarda bien, con `yaNoFaltaGuardar(que, id)` o al cerrar ese error de la barra. Un E2E que falla un guardado
  y recarga en B ve el diálogo; sin oyente de `dialog`, Playwright lo acepta solo (E4c).
- Las fotos están en Storage (bucket privado `fotos`), se pintan con `imgFoto(p)` (`ui/fotos.js`). La configuración del
  equipo es `config_equipo` (`CONF`): se guarda con `configGuardar` y solo si `esAdmin()`. La actividad se registra
  con `registrar(tipo, {ids})`: solo ids y tipos, nunca textos.
- **`src/calculo/` es lógica pura:** no importa de `ui/`, `vistas/`, `datos/` ni `main.js`, no toca el DOM ni el
  navegador y recibe por parámetro lo que necesita (ESLint lo revisa). Cada función pública lleva su tipo JSDoc y su
  test al lado. `npm run typecheck` (`tsc` 5.9.3 fijo, sin la lib `DOM`) corre en la CI y sale en 0; un `@` suelto en un
  comentario JSDoc va entre comillas invertidas.
- **Estado compartido:** se importa de `estado.js` y se cambia por dentro (`F.q = …`); para reemplazar un valor entero,
  la función de `estado.js` que lo hace (`cfgRestablecer`, `agregarPersona`…). No exportes nada a `window` para los tests.
- Las vistas no tocan la página al importarse (lo hacen en su `montar…()`, que llama `main.js`) ni importan `main.js`:
  para cambiar de vista usan `irA` de `ui/navegacion.js`.
- **Selección múltiple (S83):** una lista de B con casillas usa `montarSeleccion` (`ui/seleccion.js`: Shift + clic, X,
  Ctrl/⌘ A, Esc) y la barra `montarBarraLote` (`vistas/lote.js`); una acción en lote es una sola entrada de Deshacer.
  En la vista de una campaña, `vistas/campana-lote.js` (S84): estado, responsable y quitar en lote, la columna
  Responsable (`campana_creadores.responsable`) y "Solo los míos".
- **Tablero (S93):** Tabla | Tablero en la campaña (`vistas/tablero.js`, `calculo/tablero.js`): mover una tarjeta es el
  `ponerEstado` del selector de la tabla; varias elegidas, `moverLote` de `campana-lote.js`.
- **Mi día (S88):** lo de cada persona lo arma `itemsMiDia` (`calculo/midia.js`) con lo que hay en memoria (`itemsDe` de
  `vistas/midia-resumen.js`, que viene al entrar y pinta el número de vencidos de la barra y la línea del Home); la vista
  (`vistas/midia.js`) carga aparte y solo pide `esperando_cliente()`. Lo que cambie pasos o fechas de piezas por fuera
  de la carga avisa con `radar:pasos` (vistas/alertas.js) o `radar:plan` (vistas/plan.js) para que se ponga al día.
- **Recordatorios (S89):** son de cada uno (RLS por dueño, ni un admin ve los de otro) y viven en `T.recordatorios`.
  "Recordarme" y las líneas de una ficha salen de `botonRecordar` / `lineasRecordatorios` de `vistas/recordatorios.js`
  (que avisa `radar:recordatorios`); la hora es la de Chile (`calculo/recordatorios.js`, con `Intl`).
- **Atajos (S90):** todos salen de `ATAJOS` (`calculo/atajos.js`, con `escribiendo` como criterio único de campo) y
  corren por un solo `keydown` (`montarAtajos` / `registrarAtajos` de `ui/atajos.js`); un botón con atajo lo muestra con
  `conAtajo` o `attrsAtajo`. Los de una tecla respetan el interruptor "Atajos de una sola tecla" (`unaTeclaActiva`).
- **Favoritos y recientes (S91):** los favoritos son de cada uno (RLS por dueño, `T.favoritos`, clave `tipo` + `ref`);
  la estrella sale de `botonFavorito` y la barra de `vistas/favoritos.js` (avisa `radar:favoritos`). Una ficha que se
  abre llama a `anotarReciente`; ⌘K pone ambos primero con la consulta vacía (`marcarFichas`).
- **Avisos (S92):** la tabla `avisos` la escriben solo los triggers (`private.avisar`: nunca a quien hizo la acción) y
  cada uno ve los suyos. Los sin leer viven en `T.avisos` (no van a la copia local) y llegan en vivo por el mismo canal
  (`escucharAvisos` de `datos/vivo.js`); la campana `#bAvisos` y su `<dialog id="bandeja">` son de `vistas/bandeja.js`,
  lo puro de `calculo/bandeja.js`. Un tipo de aviso nuevo se agrega en el `check` de la tabla, en un trigger y en
  `textoAviso` / `destinoDe`.
- **Aprobación de contenido (S96):** una pieza comprometida de una campaña con `extra.aprobacion` cambia de estado solo
  con `cambiar_estado_pieza` / `volver_estado_pieza` (VR014; un UPDATE directo lo rechaza el trigger) y se comenta en
  `pieza_comentarios` (internos o con el cliente). El panel es `vistas/pieza.js` (`abrirPieza(id)`); lo puro,
  `calculo/aprobacion.js`. El cliente revisa sin cuenta en `/p/revision/<token>` (S97: `revision_publica` y `revisar_pieza`,
  "Compartir revisión con el cliente" en Piezas comprometidas).
- **Cruce con el export (S94):** `cruzar_publicaciones` (invoker) asigna y revisa publicaciones; la llaman el importador
  y "Revisar publicaciones" (`vistas/cruce.js`). Lo puro, en `calculo/cruce.js` y `calculo/frescura.js`; los chips salen
  de `revisionDe` (el texto con el brief y CFG de ahora). La fecha del export es `fechaExport`, no `M.generado`.
- **Clics:** el código nuevo usa `data-accion="nombre"` (los datos en otros `data-*`) y registra qué hacer con
  `acciones({nombre: (el, e) => …})` (`ui/acciones.js`) en su `montar…()`; un solo listener en `document.body` despacha
  al `data-accion` más cercano. Todavía conviven muchos `.onclick =` (re-enganchados tras cada `innerHTML`, en
  `main.js`, `campanas.js`, `alta-editor.js`, `mas.js` y `scouting.js`) y `addEventListener('click')`: se pasan
  a `data-accion` solo cuando se toca esa función, sin migración masiva ni regla de ESLint. **Ojo:** un `.onclick =`
  reemplaza en silencio al anterior, y `acciones()` pisa un nombre ya registrado (`Object.assign`). Nada de
  `onclick="…"` en el HTML: la CSP lo prohíbe.
- **La CSP de producción** solo deja scripts propios (sin `eval`, `new Function` ni JS en línea), estilos propios o en
  línea, fuentes propias, imágenes propias, `data:`, `blob:` y de Supabase, conexiones a Supabase y Cloudflare
  Turnstile. Un recurso de otro dominio va en `vercel.json` y en `scripts/cabeceras-vercel.test.js` (ver
  `docs/despliegue.md`).
- **Descargas:** un .pptx o .xlsx armado en el navegador sale con `descargar` de `ui/descargar.js` (un `<a download>` a un
  `blob:`); `pptxgenjs` y `write-excel-file` se importan con `import()` al apretar el botón. Nada de scripts externos.
- **Un solo diseño (B):** el diseño clásico (A) se retiró el 2026-11-19, también del build de pruebas: no hay `esB()`
  ni ramas de A (`src/solo-b.test.js` lo vigila). `index.html` trae `<html data-diseno="b">` fijo y el CSS nuevo va bajo
  `:root[data-diseno="b"]` en su archivo de `src/estilos/b/` (HTML con `hidden` y `!important` al mostrarlo, porque
  `radar.css` pone `[hidden]` en `display:none!important`). `limpiarDisenoViejo` (`diseno.js`) borra la elección vieja.
- **Accesibilidad en B:** una capa nueva es un `<dialog>` con `showModal()` o usa `abrirCapa`/`cerrarCapa` (`ui/capa.js`);
  un campo, select o chip nuevo pinta su borde con `--b-control-borde` (3:1, `src/estilos/contraste-b.test.js`); un
  error de campo va con `avisarCampo`.
- **Vistas por rol:** qué ve cada rol en B vive en `calculo/permisos.js` (con `ui/permisos.js`). Una vista, un atajo o
  una entrada del menú que sea de admin se agrega ahí. Es una regla de pantalla: lo que el `equipo` no puede tocar lo
  cierra la RLS.
- **Un botón o una pantalla de B que se agrega, quita o renombra actualiza el manual en el mismo PR.**
- **La base:** migraciones con `npx supabase migration new <nombre> < /dev/null`, con RLS y pgTAP, sin `select *` hacia
  afuera. Una función nueva no nace con EXECUTE para nadie: lleva su `grant execute … to …` escrito (un helper de
  `private` que use una política, `to authenticated`). Una tabla nueva usa identity, no `serial`. Una firma que la base
  reponga en un UPDATE deja pasar el null solo con `private.cuenta_borrada(id)`. Un `equipo` solo ve las campañas y
  propuestas que creó o donde es responsable, más las importadas (S81). Lo que una ficha cuenta (`historial`, S85) lo
  anota un trigger con `private.anotar`, nunca el cliente, y sin el valor de un dato de contacto. Una pieza comprometida
  (`piezas_plan`, S87) la deja publicada la base al registrarse su publicación: el cliente no escribe su estado; se va
  con su creador al quitarlo de la campaña (`quitar_de_campana`) y su Deshacer la vuelve a crear. El
  Historial de una ficha (notas y cambios) se pinta en B con `montarHistorial(contenedor, {tipo, id})` de
  `vistas/historial.js` (S86). Las migraciones y las Edge Functions (`admin-usuarios`, `captura`) se aplican a producción **antes** de mergear (runbook §9).

## Vistas que cargan aparte (S46)

`main.js` trae solo lo que necesitan el Home y lo que se usa desde él. Kal.AI, Estadística, Audiencia, Reportes, Más
(Ajustes, Despacho, Auditoría, glosario, exportar e importar), Eficiencia, Clientes, Equipo y Mi día van cada una en su archivo:
`irA(v)` mira `VISTA_MODULO` (`main.js`) y la pide con `cargarVista` la primera vez (en B, con esqueleto y, si falla,
"Reintentar", que con red recarga la página tras un deploy: `reintentarVista` de `ui/recarga-vista.js`). Con el
Home pintado, `precargarEnReposo` pide las que ese rol ve. Lo que el resto usa de ellas va por
`cargarVista(…).then(m => m.algo())`.

**Cómo agregar una vista que carga aparte:** (1) su `montar…()` solo engancha lo de su pantalla; lo que se usa fuera
de ella va en un módulo que viene al entrar. (2) Agrégala con la misma clave en `vistas/cargadores.js` (`import()`) y
en `cargadores-test.js` (estático), y su `montar…()` en `MONTAR` (`perezosas.js`). (3) En `main.js`, en
`VISTA_MODULO` (vista de `irA` → clave), quita su `import` y llama a lo suyo con `mod.` dentro de `irA`, o con
`cargarVista` desde otro lado. Nadie de lo que viene al entrar la importa de forma estática: si no, vuelve a
`main`. (4) Revisa con `npx vite build` que salga en su archivo y que `main-*.js` no la traiga, y que en el build de
test no aparezcan nombres nuevos con `$1` (`grep -E '^(const|let) \w+\$[0-9]' dist-test/assets/main-*.js`).

## Datos personales

`contactos` trae RUT, teléfono, dirección y correo reales, y `despachos` nombre, RUT y comuna de quien recibe. En B la
carga trae de `contactos` solo la tarifa (la ficha pide la fila de una persona al abrirse) y los despachos solo los baja
un admin; nunca el teléfono de `despachos`. Por eso:

- No copies esos valores a commits, PRs, issues, logs, tests ni mensajes. En los tests usa conteos o
  ids, no datos de contacto. Los fixtures son **sintéticos**: nunca copies datos reales a `pruebas/`,
  `supabase/seed.sql` ni al importador.
- No cambies la visibilidad del repo.
- **`.mcp.json` conecta el MCP de Supabase a producción** (`fxnohhtyhchxvjhpedzd`) en **solo lectura**
  (`read_only=true`, desde el 2026-11-24). Por ahí solo se lee: catálogos y conteos, nunca filas con datos de personas. No se escribe, no se aplican migraciones
  ni se despliega: eso va con la CLI, en los pasos de `docs/salida-*.md` y el runbook §9.
- Ningún dato real se versiona: `node scripts/chequeo-datos.js` (job `chequeos` de la CI) lo revisa.

## Importador (S17)

`importador/` carga los datos a Supabase (pasos en `docs/supabase.md`, "Cargar los datos"; formato del JSON en
`docs/formato-json.md`). Corre en la máquina de quien lo usa, con la clave secreta del `.env`: nunca en el navegador
y nunca en un PR. Detalle en `docs/arquitectura/importador.md`.

| Comando | Qué hace |
|---|---|
| `npm run importar -- --dry-run` | Cuenta qué crearía, actualizaría y dejaría igual por tabla. No escribe nada |
| `npm run importar` | Carga el JSON de `IMPORTADOR_ARCHIVO` (o `--archivo`) y verifica la base contra el JSON |
| `npm run importar -- --fuente lefty-fotos` | Fotos de perfil desde el export de Lefty (`LEFTY_EXPORT`, fuera del repo) |

- Reutiliza `fundirPersonas` y `normU0` de `src/calculo/personas.js`. Es idempotente y no toca lo que crea el equipo.
  No cambies el `choque` de cuentas de `tablas.js`; una llave nueva que el Radar escriba en un `extra` va a
  `extraDelEquipo` (salvo `cuentas.extra.seg_fuente`/`seg_fecha`, S101: las resuelve `seguidores.js` antes de planear y
  un export más viejo que la lectura de Apify no pisa esos seguidores). Los avisos de `revisar` no se vuelven bloqueos (en producción hay ER sobre 1 de verdad).
  Al final de cada carga (no con `--dry-run`) llama `cruzar_publicaciones()` y guarda el resumen en la corrida (S94).
- Lo único que imprime son **conteos**. Sus tests y la CI usan `importador/fixtures/sintetico.js`; con `CI` puesta,
  solo acepta ese fixture y solo contra el Supabase local.

## Cómo probar

El detalle de todo esto está en `docs/arquitectura/pruebas.md`.

- **Sin Docker** se prueba todo menos los E2E: lint, typecheck, `npx vitest run`, los dos builds,
  `node scripts/puente-libres.mjs`, `node scripts/chequeo-datos.js` y la base con `bash scripts/base-local.sh todo`
  (una migración o un pgTAP nuevo se prueba ahí antes del push; lo que la imitación no tenga se agrega a
  `supabase/tests/imitacion.sql`). La CI con el Supabase de verdad sigue confirmando.
- **Los E2E necesitan el Supabase local** (Docker: `npx supabase start` + `seed.sql` + el fixture del importador, y el
  build con esa URL; pasos en `docs/supabase.md`, "Los E2E de la app"). Sin Docker corren en la CI (`ci.yml`), que se
  paga por minuto. Sin trazas, capturas ni videos: pueden mostrar datos personales.
- **Abrir la app en local:** `npm run dev` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en `.env`. Sin un
  Supabase local, eso apunta a **producción**, con datos personales reales: solo con un usuario propio y para mirar.
- **Sesiones:** el `globalSetup` entra una vez por rol (`equipo`, `equipo2`, `admin`, `sinacceso`, `actividad`) y
  `abrirRadar(page, {rol})` (por defecto `equipo`) deja esa sesión y espera el Home pintado (`#hKpis .hk`).
  `leerBase` / `escribirBase` / `idDe` / `asignar` / `rpc` / `crearPropuestaPorApi` / `borrarCampana` (`sesiones.mjs`)
  leen, escriben y dejan a un rol a cargo sin pasar por la app. Antes de copiar un helper, búscalo en `radar.mjs`
  (`vigilarErrores`, `crearCampanaEnB`, `q`, `aviso`…), `sesiones.mjs` y `codigo.mjs`. Una vista de admin en B se abre con `{ rol: 'admin' }`.
- **La base es compartida:** los tests corren en paralelo contra el mismo Supabase. Lo que se crea lleva un nombre único
  por corrida; lo que se edita es una persona del seed que nadie más toca. Antes de recargar o leer la base,
  `esperarGuardados(page)`; en B, `recargarAlDia(page)`. `config_equipo` es una fila: `configSinGuardar(page)`, o el
  proyecto `config-compartida`. Los umbrales de tiempo van en el proyecto `tiempos` (`pruebas/proyectos-e2e.mjs`) y
  **nunca se relajan**.
- **`abrirRadar` no borra `localStorage`:** fija `radar_intro_modo = 'nunca'` si el test no le dio otro valor. Todo corre
  en B, sin helper. Corta toda petición fuera de `localhost`: ningún dominio externo es esperado.
- **Puente de pruebas:** `P`, `tramoDe`, etc. no se ven desde `page.evaluate`. La última línea de `main.js` es
  `if (import.meta.env.MODE === 'test') window.__radar = src => eval(src);`: solo existe en el build de test (un test
  revisa que `dist/` no traiga `__radar` ni `eval(`; `vite.config.js` calla el aviso `[EVAL]` de esa línea). Los tests
  usan `enRadar(page, fn, ...args)`: `fn` corre dentro del módulo y lo del test le llega solo como `args` serializables a
  JSON. Lo que los E2E usan y vive fuera de `main.js` se importa ahí **con su mismo nombre** (sin `as`) y, si `main.js`
  no lo usa, va en la línea `void [...]` del final; `node scripts/puente-libres.mjs` lo comprueba. No importes `ui/` ni
  `vistas/` desde `arranque.js`.
- Ejemplo:

  ```js
  import { test, expect } from '@playwright/test';
  import { abrirRadar, enRadar } from './radar.mjs';

  test('tramoDe clasifica por seguidores', async ({ page }) => {
    const errores = await abrirRadar(page);
    expect(await enRadar(page, (seg) => tramoDe(seg), 50000)).toBe('Micro');
    expect(errores).toEqual([]);
  });
  ```

## Flujo de trabajo

- **`CLAUDE.md` describe el presente; la historia va al doc del slice.** Un cambio corrige este mapa solo en lo que dejó
  de ser cierto; el porqué y el cómo se llegó van a "Notas de ejecución" de su doc en `docs/slices/` (lo de antes del
  2026-11-18, en `docs/historia-por-slice.md`). El detalle por archivo y de la base va al archivo de su área en
  `docs/arquitectura/` (solo el presente; lo histórico, a la historia).
- **Paso 0 de cada slice:** `bash scripts/prerrequisitos.sh S<NN>` (contra `origin/main`; los de la v5, contra
  `origin/v5`). Si no dice `LISTO`, el agente se detiene y lo reporta: no implementa, no inventa la base de otro slice
  y no crea docs. Cada workspace nace de su rama actualizada (`origin/main`; los de la v5, `origin/v5`), un slice por
  workspace, con sus docs ya en esa rama. Ningún slice crea ni edita el PRD ni docs de otros slices.
- Una rama y un PR por slice; nada directo a `main`, salvo los docs del plan. **Mientras la CI esté en pausa** (PRD
  v5 §8) los slices de la v5 y los arreglos sueltos no abren PR: parten de `origin/v5` y se empujan con
  `git fetch origin && git rebase origin/v5 && git push origin HEAD:v5` (README, "Un arreglo suelto"). Commits de un
  solo propósito, como `von-raab` (la configuración global de git). Por cada bug, primero un test que falle y después
  el arreglo.
- **Antes de abrir el PR (o de empujar a `v5`):** `npm run lint`, `npm run typecheck`, `npx vitest run`,
  `npm run build`, `npm run build:test` + `node scripts/puente-libres.mjs` y `node scripts/chequeo-datos.js`, en
  verde, y `bash scripts/base-local.sh todo` si tocaste la base; `npm test` si hay Docker; la consola del navegador sin
  errores al recorrer las vistas. La CI corre lo mismo.
- **Merge automático:** un PR con la etiqueta `automerge` (un agente la pone solo si el usuario se lo pide) se mergea
  solo cuando `ci`, `chequeos` y, si corrió, `Migraciones, seed y RLS` están en verde; si toca `supabase/migrations/` o
  `supabase/functions/`, además necesita `migraciones-aplicadas`. Workflows, secretos y el detector de claves:
  `docs/operacion.md` y `docs/arquitectura/ci-y-operacion.md`.
- **Planes:** la v4 (`docs/PRD-v4-entrega.md`, S60–S82), las mejoras de la auditoría (rama `mejoras`) y la v5
  (`docs/PRD-v5-trabajo-diario.md`, S83–S102, rama `v5`, que sale de `mejoras`). **Qué está en producción, qué falta
  subir y en qué orden: solo en `docs/ESTADO.md`** (no se repite aquí, para que no se contradigan).

## Publicar

El repo es la fuente. **Vercel** despliega solo desde `main` (y un preview por PR): corre `npm run build` y sirve
`dist/` (`vercel.json`). Un commit que solo toca `docs/` o `*.md` no despliega, salvo `docs/manual-del-radar.md` (de
ahí sale `/manual.html`). Las migraciones y las Edge Functions se aplican a producción antes del merge (runbook §9).
Cabeceras, CSP, variables, URLs de Auth y lo que hace quien administra Vercel, Supabase y GitHub: `docs/despliegue.md`.
El artifact de antes de S18 está congelado (ver `docs/historia-por-slice.md`).
