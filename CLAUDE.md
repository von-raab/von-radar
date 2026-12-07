# Radar Von-Raab

Plataforma interna de la agencia Von Raab para el marketing de influencers: buscar y comparar creadores (influencers),
armar propuestas de scouting y campañas, y leer estadística de rendimiento. La usa solo el equipo interno: pide login
(usuario o correo y contraseña, cuentas que crea un admin), lee sus datos de Supabase y se publica en Vercel.

Este archivo es para quien llega a trabajar el código, persona o agente de IA: **el mapa del presente**, las reglas
que no se pueden romper, por dónde empezar y dónde está el resto.

## Por dónde empezar

1. **`docs/ESTADO.md`**: una página con qué está en producción, qué falta subir y en qué orden, qué no se ha probado,
   qué está apagado y qué decide el usuario. **Es el único lugar con el estado**: no se repite aquí, para que no se
   contradigan.
2. Las **reglas que no se pueden romper**, abajo. Antes de tocar nada.
3. Para personas, `docs/EMPEZAR-AQUI.md` (los primeros 10 minutos y los pasos de una migración, un slice y una
   salida); para todos, el `README.md` de cada carpeta (qué va en ella, qué no y adónde va).
4. `docs/arquitectura/README.md`: el índice por área, las capas en un dibujo y el **glosario**. Después, el archivo del
   área que vas a tocar (tabla "Dónde está cada área", abajo).
5. Cómo se llegó a cada cosa, con fechas y lo que había antes: `docs/historia/historia-por-slice.md`.

Para la agencia: `docs/manual-del-radar.md` (uso; el build lo publica en `/manual.html`), `docs/runbook.md`
(incidentes, usuarios, respaldos, costos, "Día 1 de la entrega", "Qué rotar cuando alguien se va") y
`docs/operacion.md` (workflows, Auth, logs, Realtime, 2FA). La base y el importador: `docs/supabase.md`; Vercel,
dominio y CAPTCHA: `docs/despliegue.md`.

## Palabras de la casa

Las que más vas a ver. Todas, en el [glosario](docs/arquitectura/README.md#glosario).

- **B**: el diseño de la app, el único. **A** (el diseño clásico) se retiró el 2026-11-19 y ya no existe. "En B" es
  "en la app".
- **Slice** (S46, S83…): un trozo de trabajo con su doc en `docs/slices/` mientras no está en producción (después, en
  `docs/historia/slices/`); los agrupan los planes
  (`docs/PRD-*.md`; los ya en producción, en `docs/historia/`). La v4 es S60–S82, la v5 S83–S102, sus arreglos
  (v5.1) S103–S109 y la v5.2 S110–S117.
- **CI en pausa**: GitHub Actions sin minutos: no corren la CI ni la operación automática (el respaldo y la **vigía**,
  el robot diario que recorre producción). Si lo está hoy y **cómo se empuja hoy**: `docs/ESTADO.md`.
- **Prerrequisitos**: `scripts/prerrequisitos.sh`, el paso 0 de un slice: revisa que lo que necesita ya esté hecho.
- **base-local**: `scripts/base-local.sh`, la base con un Postgres local, sin Docker; corre los **pgTAP** (pruebas de
  la base escritas en SQL) sobre una imitación mínima de Supabase.
- **RLS** y **RPC**: las reglas de la base sobre quién ve qué fila, y las funciones de Postgres que la app llama.
- **Deshacer**: el botón y el historial que revierten lo último que cambió datos; un lote es una sola entrada.
- **Copia local**: los datos de la última carga guardados en el navegador, para abrir al tiro mientras llega la real.
- **Puente de pruebas**: un `eval` que solo trae el build de test, para que los E2E (Playwright) lean el estado.
- **VRnnn**: los códigos de error propios de la base. **Kal.AI**: el asistente del Radar.

## Reglas que no se pueden romper

### Datos personales

`contactos` trae RUT, teléfono, dirección y correo reales, y `despachos` nombre, RUT y comuna de quien recibe. En B la
carga trae de `contactos` solo la tarifa y dos banderas calculadas por la base (`ficha_envio`, `tiene_email`: sí o no,
sin el dato; la ficha pide la fila de una persona al abrirse) y los despachos solo los baja un admin; nunca el teléfono de `despachos`. Por eso:

- No copies esos valores a commits, PRs, issues, logs, tests ni mensajes. En los tests usa conteos o ids, no datos de
  contacto. Los fixtures son **sintéticos**: nunca copies datos reales a `pruebas/`, `supabase/seed.sql` ni al
  importador.
- Repo: github.com/von-raab/von-radar — **PRIVADO. Debe seguir privado.** No cambies la visibilidad del repo.
- Ningún dato real se versiona: `node scripts/chequeo-datos.js` (job `chequeos` de la CI) lo revisa.

### Producción, solo lectura

- **`.mcp.json` conecta el MCP de Supabase a producción** (`fxnohhtyhchxvjhpedzd`) en **solo lectura**
  (`read_only=true`, desde el 2026-11-24). Por ahí solo se lee: catálogos y conteos, nunca filas con datos de personas.
  No se escribe, no se aplican migraciones ni se despliega: eso va con la CLI, en los pasos de `docs/salida-*.md` y el
  runbook §9.
- **No modifiques los datos** salvo que el slice lo pida explícitamente.
- `npm run dev` sin un Supabase local apunta a **producción**, con datos personales reales: solo con un usuario propio
  y para mirar.

### Secretos

- Ninguna clave va a un chat, un correo, un issue, un PR, un log ni un commit: viven en el gestor de contraseñas de la
  agencia, en los paneles de cada servicio y en `.env` (fuera de git; plantilla en `.env.example`).
- El importador usa la clave secreta del `.env`: corre en la máquina de quien lo usa, **nunca en el navegador y nunca
  en un PR**.
- La CI busca claves con gitleaks (job `chequeos`); un valor inventado en un test lleva `gitleaks:allow` en su línea
  (`docs/arquitectura/ci-y-operacion.md`, "Detector de claves").

### Seguridad en capas

Cada riesgo importante tiene dos defensas independientes: no quites una porque "la otra ya lo cubre". Los 18 puntos,
sus capas y lo que no se hace: `docs/PRD-seguridad.md`. Los hooks: `docs/hooks.md`.

- `.claude/settings.json` trae los hooks del repo (la capa local; la CI es la remota): `git commit` y `git push` sin
  claves ni datos personales; nada de escribir `.env` ni de editar una migración que ya está en origin (se crea
  otra). No los apagues ni los esquives: saltarlos (`RADAR_HOOK_SALTAR`) lo hace una persona y queda anotado.
- Al navegador solo va la clave publishable: el build falla si una variable `VITE_` trae la secreta.
- Una clave filtrada se **rota** primero (runbook, anexo B); reescribir la historia de git lo decide el dueño.

### No instalar nada

En el repo, `npm ci` (las dependencias tal cual el `package-lock.json`) y nada más. **No instales programas en el Mac**
(Homebrew, Docker, paquetes globales…) sin un sí explícito del usuario. `scripts/base-local.sh` y los demás scripts no
instalan nada: si falta algo, lo dicen.

### Antes de empujar, todo en verde

**Antes de abrir el PR o de empujar:**

```bash
npm run lint && npm run typecheck && npx vitest run && npm run build && npm run build:test \
  && node scripts/puente-libres.mjs && node scripts/chequeo-datos.js
bash scripts/base-local.sh todo && node scripts/tipos-de-la-base.mjs --revisar   # además, si tocaste supabase/
BASE_LOCAL=1 npx vitest run         # además, si tocaste supabase/ o scripts/base-local.sh (los tests con Postgres)
npm test                            # además, si hay Docker
```

Y la consola del navegador sin errores al recorrer las vistas. La CI corre lo mismo, **también los tipos de la base**
(desde S116): `ci.yml` corre `tipos-de-la-base.mjs --revisar --url` contra el Postgres de `supabase start` y falla si
`src/datos/tipos-de-la-base.js` no está al día. Con cada migración, `node scripts/tipos-de-la-base.mjs` y el archivo en
el mismo commit. `npx vitest run` pasa con el tope por defecto (5 s por test; bash, git y Postgres, 30 s).

### Un arreglo suelto y un slice

- **Cómo se empuja hoy** (con PR o directo a una rama, y a cuál) lo dice solo `docs/ESTADO.md`: depende de si la CI
  tiene minutos y de qué salida está pendiente. Si el rebase trajo cambios, corre la lista de arriba de nuevo. `main`
  es producción: le llega solo lo que sale por los pasos de `docs/ESTADO.md`.
- **Un arreglo suelto** (lo que no es un slice): un worktree desde la rama de hoy, primero el test que muestra el
  problema y después el arreglo, la lista de arriba y el push; al final, `git worktree remove` y `git branch -D` de la
  rama local. Comando por comando: `docs/EMPEZAR-AQUI.md`, "Un arreglo suelto".
- **Un slice.** Paso 0 de cada slice: el que trae su doc o `bash scripts/prerrequisitos.sh S<NN>` (contra
  `origin/main`; los de la v5 y la v5.1, contra `origin/v5`). Si no dice `LISTO`, el agente se detiene y lo reporta: no
  implementa, no inventa la base de otro slice y no crea docs. Cada workspace (la copia del repo donde trabaja un
  agente de Conductor) nace de su rama actualizada (la que dice su doc), un slice por workspace, con sus docs ya en esa
  rama. Ningún slice crea ni edita el PRD ni docs de otros slices.
- Con la CI andando, una rama y un PR por slice; nada directo a `main`, salvo los docs del plan. Commits de un solo
  propósito, como `von-raab` (la configuración global de git). Por cada bug, primero un test que falle y después el
  arreglo.
- **Merge automático:** un PR con la etiqueta `automerge` (un agente la pone solo si el usuario se lo pide) se mergea
  solo cuando `ci`, `chequeos` y, si corrió, `Migraciones, seed y RLS` están en verde; si toca `supabase/migrations/` o
  `supabase/functions/`, además necesita `migraciones-aplicadas`.
- Las migraciones y las Edge Functions (`admin-usuarios`, `captura`) se aplican a producción **antes** de mergear
  (runbook §9).

### Al leer y cambiar el código

- **Nunca leas con Read `src/ui/kal-cara.js`, las poses `src/ui/kal/*.webp`, `dist/index.html` ni
  `dist-test/index.html`**: traen base64 o binarios y rompen el contexto. Usa `Read` con `offset/limit` o `grep -n` +
  `sed -n 'A,Bp'`.
- Los números de línea se mueven con cada cambio. **Ubica el código por nombre de función o por el comentario de
  sección**, nunca solo por número de línea.
- **Un solo diseño (B):** el diseño clásico (A) se retiró el 2026-11-19, también del build de pruebas: no hay `esB()`
  ni ramas de A (`src/revisiones/un-solo-diseno.test.js` lo vigila). No lo traigas de vuelta. `<html data-diseno="b">`
  y el prefijo `:root[data-diseno="b"]` de `src/estilos/pantallas/` se quedan: le ganan a la base (`radar/`) por
  especificidad (`docs/arquitectura/estilos-y-ui.md`, "CSS").
- **El CSS de la app se carga solo desde `src/estilos/app.css`**, la lista de hojas en el orden en que se pisan: un
  archivo nuevo va en su lugar de esa lista; moverlo es un cambio de CSS, con la revisión visual.
- **Un botón o una pantalla de B que se agrega, quita o renombra actualiza el manual en el mismo PR.**
- **Los umbrales de tiempo de los E2E nunca se relajan.**

## Estructura

Vite + JS vanilla en módulos ES. El mapa de módulos por área: `docs/arquitectura/capas-y-arranque.md`.

| Ruta | Qué es |
|---|---|
| `index.html` | El esqueleto: `<head>`, la pantalla de acceso `#acceso` y el HTML de las vistas |
| `src/app/arranque.js` | La entrada: login, 2FA, sesión, carga y copia local; con datos, importa `main.js` |
| `src/app/main.js` | Monta las vistas y la navegación (`irA`, el menú Más); al final, el puente de pruebas |
| `src/app/estado.js` | El estado compartido (`D`, `M`, `P`, `PID`, `T`, `YO`, `CFG`, `CONF`, `F`) y lo que lo cambia |
| `src/app/tema-y-barra.js` | El tema (antes del login y su botón), la barra lateral y la limpieza del diseño viejo |
| `src/app/entrada.js` | La entrada animada al abrir el Radar y su preferencia (siempre, una vez al día, nunca) |
| `src/sesion/` | Lo que `arranque.js` usa antes del login: inactividad, Salir y el CAPTCHA (no importan `ui/`) |
| `src/vistas/` | Una vista por módulo, con su `montar…()`; las que el Home no usa cargan aparte (`perezosas.js`) |
| `src/vistas/<vista>/` | Las partes de una vista grande (`creadores/`, `campanas/`…); `<vista>.js` es la entrada |
| `src/calculo/` | Lógica pura, sin DOM ni red, con su tipo JSDoc y su test al lado |
| `src/ui/` | Helpers compartidos: `dom`, `escape`, `formato`, `store`, `acciones`, `guardado`, `avisos`, `capa`… |
| `src/datos/` | La única capa que habla con Supabase (supabase-js solo en `cliente.js` y `cliente-auth-publico.js`) |
| `src/datos/tipos-de-la-base.js` | La forma de la base para tsc, **generada** desde las migraciones (no a mano) |
| `src/estilos/` | `app.css` (el orden de carga), `radar/` (la base), `pantallas/` (por pantalla, `--app-*`), fuentes |
| `publico.html`, `src/publico/` | Páginas públicas `/p/<tipo>/<token>`, sin la sesión del equipo ni supabase-js |
| `crear-clave.html`, `manual.html` | Crear la contraseña desde el correo; el manual, convertido a HTML en el build |
| `src/**/*.test.js` | Vitest al lado de cada módulo; los que revisan todo `src/` o el HTML, en `src/revisiones/` |
| `importador/` | Carga los datos a Supabase desde un JSON fuera del repo (ver "Importador") |
| `pruebas/` | E2E de Playwright: `radar.mjs` (helpers), `sesiones.mjs`, `global-setup.mjs`; `vigia/` va aparte |
| `supabase/` | `migrations/`, `seed.sql` sintético, pgTAP (`tests/database/`), `functions/`, `templates/` |
| `scripts/` | `base-local.sh`, `chequeo-datos.js`, `puente-libres.mjs`, `prerrequisitos.sh`, `respaldo.sh`… |
| `.github/workflows/` | `ci.yml`, `supabase.yml`, `merge-automatico.yml` y los de operación |
| `vite.config.js`, `vercel.json` | El build y Vitest; la publicación en Vercel, con cabeceras y CSP |
| `dist/`, `dist-test/` | Salida de `npm run build` y `npm run build:test`. **No se versionan** |

Cómo agregar una vista que carga aparte: `docs/arquitectura/capas-y-arranque.md`, "Vistas que cargan aparte". Los
datos reales no están en el repo: viven en Supabase y en la fuente del importador, fuera del repo. Las tablas, la RLS
y las RPC: `docs/supabase.md` y el archivo de cada área.

## Comandos

Node 24 (`.nvmrc`) y `npm ci`. Con Node 25 también corre (`npm ci` avisa `EBADENGINE` por vitest: se ignora).

| Comando | Qué hace |
|---|---|
| `npm run dev` | Vite en http://localhost:5173 (en Conductor, `$CONDUCTOR_PORT`). Necesita las `VITE_` en `.env` |
| `npm run build` | `dist/`, lo que publica Vercel. Toma `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` |
| `npm run build:test` | `dist-test/`: igual, con el puente de pruebas para los E2E |
| `npm run preview` | Sirve el build con las cabeceras de producción, CSP incluida |
| `npm test` | Los dos builds y los E2E. **Necesita un Supabase local** (Docker); sin Docker, corren en la CI |
| `npm run lint` | ESLint: 0 errores (hoy, 0 errores y 0 avisos) |
| `npm run typecheck` | `tsc` en `calculo/` (sin DOM), `datos/`, `sesion/` y parte de `app/` (`jsconfig`): 0 errores |
| `node scripts/tipos-de-la-base.mjs` | Tras una migración que toca tablas o RPC: rehace `datos/tipos-de-la-base.js` |
| `npx vitest run` | Unitarios (`src/`, `scripts/`, `importador/`, `supabase/functions/`); Postgres: `BASE_LOCAL=1` |
| `node scripts/chequeo-datos.js` | Falla si se versiona un xlsx, un `datos.json`, un RUT o un correo real |
| `node scripts/puente-libres.mjs` | Tras `npm run build:test`: cada nombre que usan los E2E existe en el puente |
| `bash scripts/base-local.sh todo` | La base sin Docker: Postgres 17 + pgTAP de Homebrew, migraciones, seed y pgTAP |

## Reglas del código, en corto

La versión larga, con su porqué: `docs/arquitectura/reglas-del-codigo.md`.

- **Estilo:** JS vanilla, funciones flecha `const x = () => …`, estado en variables del módulo, HTML con template
  strings. Comentarios y textos de la UI **en español**, en el tono que ya tienen, con una palabra por concepto
  ("contraseña", nunca "clave"). Todo campo tiene nombre (`<label for>` o `aria-label`). Usa los helpers que ya
  existen (`$`, `esc`, `urlSegura`, `nf`, `fechaTxt`…): todo `href` con datos va como `esc(urlSegura(link))`.
- **Todo acceso a `localStorage` pasa por `store`** (`ui/store.js`), que trae su `try/catch`: el `catch` vacío es a
  propósito. Excepciones: `src/app/tema-y-barra.js`, `src/sesion/inactividad.js` y `src/datos/cliente.js`.
- **El trabajo del equipo no va al navegador:** se guarda en Supabase con `datos/trabajo.js` (la entrada; el código, en
  `pedir.js`, `trabajo-creadores.js` y `trabajo-campanas.js`) y cada guardado pasa por
  `guardando(promesa, 'la propuesta', {id, reintentar})` (`ui/guardado.js`), que no lanza. Se muestra el cambio al
  tiro y, si la base no lo acepta, se vuelve atrás. Autor y fecha los pone la base.
- **`src/calculo/` es lógica pura:** no importa de `ui/`, `vistas/`, `datos/` ni `main.js`, no toca el DOM y recibe
  por parámetro lo que necesita (ESLint lo revisa). Cada función pública lleva su tipo JSDoc y su test al lado.
- **Estado compartido:** se importa de `estado.js` y se cambia por dentro (`F.q = …`). No exportes nada a `window`
  para los tests. Las vistas no tocan la página al importarse ni importan `main.js`: para cambiar de vista, `irA`.
- **Clics y CSP:** el código nuevo usa `data-accion="nombre"` y `acciones({nombre: (el, e) => …})`. Nada de
  `onclick="…"` en el HTML ni scripts de otro dominio: la CSP de producción lo prohíbe (un recurso externo va en
  `vercel.json` y en `scripts/cabeceras-vercel.test.js`).
- **Accesibilidad y roles:** una capa nueva es un `<dialog>` con `showModal()` o usa `abrirCapa`; un campo nuevo pinta
  su borde con `--app-control-borde`. Qué ve cada rol vive en `calculo/permisos.js`; lo que el `equipo` no puede tocar
  lo cierra la RLS.
- **Tipos de la base:** el cliente es `SupabaseClient<Base>` y tsc revisa tablas, columnas y RPC de `src/datos/`. Un
  select va con sus columnas en un texto fijo y por `pedir`; tras una migración, `node scripts/tipos-de-la-base.mjs`
  (la CI lo revisa y falla si el archivo quedó viejo).
- **Fechas de Chile, solo en `calculo/fechas.js`:** `hoyChile`, `diaDeChile`, `sumarDias`, `partesChile` e
  `instanteChile` (la UI, `hoyISO`/`isoMas`/`diaMas` de `ui/fechas.js`). `src/revisiones/una-sola-hora-de-chile.test.js`
  falla si aparece otra copia.
- **La base:** migraciones con `npx supabase migration new <nombre> < /dev/null`, con RLS y pgTAP, sin `select *`
  hacia afuera. Una función nueva lleva su `grant execute … to …` escrito; una tabla nueva usa identity, no `serial`.

## Dónde está cada área

Todo en `docs/arquitectura/`. Cuando un doc de slice pide "Lee `CLAUDE.md` (S47 cambios en vivo, "Deshacer siempre a
la vista"…)", eso está en `docs/historia/historia-por-slice.md` (las pantallas de B) o en el archivo del área (los
archivos y la base), con el mismo título.

| Si vas a tocar… | Lee |
|---|---|
| Entradas, arranque, estado, vistas que cargan aparte (S46), build | `capas-y-arranque.md` |
| Login, código (2FA), sesión, inactividad, CAPTCHA | `acceso-y-sesion.md` |
| Carga, copia local, configuración, actividad, errores, fotos | `datos-y-carga.md` |
| Guardar, Deshacer, cambios en vivo (S47) | `vivo-y-guardado.md` |
| Vistas por rol, responsables, firmas, permisos de la base, VRnnn | `permisos-y-roles.md` |
| Creadores, ficha, Scouting, selección múltiple y lote (S83) | `creadores-y-scouting.md` |
| Campañas, lote (S84), tablero (S93), piezas, aprobación (S96) | `campanas.md` |
| Publicaciones y el cruce con el export (S94) | `publicaciones-y-cruce.md` |
| Estadística, Reportes, Eficiencia, fórmulas, Más | `analitica-y-reportes.md` |
| Historial, Mi día (S88), recordatorios, favoritos, avisos (S92) | `historial-avisos-mi-dia.md` |
| Páginas `/p/…`, formulario del creador, revisión del cliente (S97) | `paginas-publicas-y-formulario.md` |
| El importador | `importador.md` |
| La captura con Apify (**apagada**; diseño en `docs/captura-automatica.md`) | `captura-apify.md` |
| CSS, helpers de `ui/`, atajos de teclado (S90), Kal.AI | `estilos-y-ui.md` |
| Vitest, pgTAP, E2E y sus helpers, el puente | `pruebas.md` |
| Workflows, merge automático, respaldo, vigía, detector de claves | `ci-y-operacion.md` |

## Cómo probar

El detalle está en `docs/arquitectura/pruebas.md`.

- **Sin Docker** se prueba todo menos los E2E: la lista de "Antes de empujar" y la base con
  `bash scripts/base-local.sh todo` (una migración o un pgTAP nuevo se prueba ahí antes del push). La CI con el
  Supabase de verdad sigue confirmando.
- **Los E2E necesitan el Supabase local** (Docker: `npx supabase start`; pasos en `docs/supabase.md`, "Los E2E de la
  app"). Sin Docker corren en la CI (`ci.yml`), que se paga por minuto. Sin trazas, capturas ni videos: pueden mostrar
  datos personales.
- **Revisión visual, sin Docker:** `npm run revision-visual -- origin/<rama>` compara las pantallas con las del árbol
  actual y avisa si una queda más ancha que la pantalla; una tabla, RPC o pantalla nueva va también a su base de
  mentira (`pruebas.md`, "Revisión visual").
- `abrirRadar(page, {rol})` entra con la sesión de ese rol y espera el Home pintado. Antes de copiar un helper, búscalo
  en `radar.mjs`, `sesiones.mjs`, `codigo.mjs` y, para la captura, `captura-falsa.mjs`.
- **La base es compartida:** los tests corren en paralelo contra el mismo Supabase; lo que se crea lleva un nombre
  único por corrida. Los umbrales de tiempo van en el proyecto `tiempos` (`pruebas/proyectos-e2e.mjs`).

### Puente de pruebas

`P`, `tramoDe`, etc. no se ven desde `page.evaluate`. La última línea de `main.js` es
`if (import.meta.env.MODE === 'test') window.__radar = src => eval(src);`: solo existe en el build de test (un test
revisa que `dist/` no traiga `__radar` ni `eval(`). Los tests usan `enRadar(page, fn, ...args)`: `fn` corre dentro del
módulo y lo del test le llega solo como `args` serializables a JSON. Lo que los E2E usan y vive fuera de `main.js` se
importa ahí **con su mismo nombre** (sin `as`) y, si `main.js` no lo usa, va en la línea `void [...]` del final;
`node scripts/puente-libres.mjs` lo comprueba. No importes `ui/` ni `vistas/` desde `arranque.js`. Ejemplo y detalle:
`docs/arquitectura/pruebas.md`, "El puente de pruebas".

## Importador

`importador/` carga los datos a Supabase (pasos en `docs/supabase.md`, "Cargar los datos"; formato en
`docs/formato-json.md`; reglas en `docs/arquitectura/importador.md`). Es idempotente, no toca lo que crea el equipo
y solo imprime **conteos**.

| Comando | Qué hace |
|---|---|
| `npm run importar -- --dry-run` | Cuenta qué crearía, actualizaría y dejaría igual. No escribe nada |
| `npm run importar` | Carga el JSON de `IMPORTADOR_ARCHIVO` (o `--archivo`) y verifica la base contra el JSON |
| `npm run importar -- --fuente lefty-fotos` | Fotos de perfil desde el export de Lefty (`LEFTY_EXPORT`) |

## Publicar

El repo es la fuente. **Vercel** despliega solo desde `main` (y un preview por PR): corre `npm run build` y sirve
`dist/`. Un commit que solo toca `docs/` o `*.md` no despliega, salvo `docs/manual-del-radar.md` (de ahí sale
`/manual.html`). Cabeceras, CSP, variables y URLs de Auth: `docs/despliegue.md`. El artifact de antes de S18 está
congelado (`docs/historia/historia-por-slice.md`, "Publicar: el artifact").

## Mantener este archivo

**`CLAUDE.md` describe el presente; la historia va al doc del slice.** Un cambio corrige este mapa solo en lo que dejó
de ser cierto; el porqué y el cómo se llegó van a "Notas de ejecución" de su doc en `docs/slices/` (o
`docs/historia/slices/`; lo de antes del 2026-11-18, en `docs/historia/historia-por-slice.md`), y el detalle al archivo
de su área en `docs/arquitectura/`. Líneas de 120 caracteres o menos; una regla que crece se pasa a su área y aquí
queda una línea.
