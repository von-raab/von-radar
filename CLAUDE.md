# Radar Von-Raab

Plataforma interna de Von Raab para buscar creadores (influencers), compararlos, armar campañas y
propuestas de scouting, y leer estadística de rendimiento. La usa solo el equipo interno.

- Desde S18 pide login (email y contraseña, cuentas creadas por un admin) y lee sus datos de Supabase. El artifact
  (https://claude.ai/artifact/NG6iAnCoWBfz1AeBpbzgzN) ya no se actualiza: el build no es de un solo archivo.
- Repo: github.com/von-raab/von-radar — **PRIVADO. Debe seguir privado** (ver "Datos personales").
- **Documentación de entrega (S74), para la agencia:** `README.md` (una pantalla), `docs/manual-del-radar.md` (uso,
  12 capítulos; desde S75 el build lo publica en `/manual.html` y lo enlaza el panel "?" de B), `docs/runbook.md` (incidentes, usuarios, respaldos, costos, anexos "Día 1
  de la entrega" y "Qué rotar cuando alguien se va") y `docs/operacion.md` (workflows, valores esperados de Auth,
  logs, Realtime, 2FA). **Un cambio que agregue, quite o renombre un botón o una pantalla de B actualiza el manual en
  el mismo PR.** Antes de mergear un PR con migraciones o con cambios en `admin-usuarios`, se aplican a producción
  (runbook §9). **La salida de `integracion-v4` a producción:** `docs/salida-v4.md` (el paso a paso del día).

## Estructura

Desde S12 el Radar se arma con **Vite**. Desde S13 el núcleo vive en módulos: la lógica pura en `src/calculo/` y los
helpers compartidos en `src/ui/`. Desde S14 el estado compartido está en `src/estado.js` y las vistas en `src/vistas/`; desde S15 están
todas ahí:

| Archivo | Qué es |
|---|---|
| `index.html` | Solo el esqueleto: `<head>` (las fuentes propias de `src/estilos/fuentes.css` y `src/estilos/radar.css`), la pantalla de acceso `#acceso` (S18) y el HTML de las vistas: home, creadores, scouting, campañas, audiencia, estadística, reportes, más. `<body class="bloqueado">` deja ver solo `#acceso` hasta que hay datos |
| `src/arranque.js` | **La entrada (S18)**: login (sin "¿Olvidaste tu contraseña?" que mande correos por su cuenta: desde S80 la nota dice "Pídele a un admin que te reenvíe el enlace", y el admin usa **Enviar enlace** en Usuarios; `detectSessionInUrl: false`), "No tienes acceso", la carga con progreso, error y "Reintentar", y "Salir". Desde el 2026-11-18 revisar el acceso (`sesionActual`, `miMembresia`, `leerSeguridad` + `estadoCodigo`) espera cada paso como mucho `TOPE_ACCESO_MS` (15 s, `limitarTiempo` de `calculo/carga.js`, sin cancelar nada) y el error sale de `errorDeAcceso`: sin red "Revisa tu conexión", con red y la base en pausa, 5xx o sin respuesta `MSJ_SIN_RESPUESTA`, por tiempo "La base tardó más de 15 segundos…" y solo el error propio de la base (un 403) dice `MSJ_ACCESO` ("No pudimos revisar tu acceso…"). E2E: `pruebas/topes-de-tiempo.spec.mjs`. Con sesión, membresía y datos en memoria importa `main.js` (que queda en su propio archivo del build). **S76:** recién con la membresía (quien no es miembro no pide nada más: S18) lee `leerSeguridad()` (`datos/seguridad.js`) y `estadoCodigo()` en paralelo, arranca el vigía de inactividad y, antes de cargar, `pasoDeCodigo` decide si pedir el código (`#accCodigo`) o activarlo con QR (`#accActivar`, admin sin código con la exigencia encendida) |
| `src/calculo/sesion.js` | **S82**, lo puro de "Mantener mi sesión iniciada": `mantenerDe` / `textoMantener` (la casilla, `CLAVE_MANTENER`), `diasSesion` / `validarDias` (1–90, 30), `inicioDeToken` (el `amr` del access token), `inicioSesion`, `vencioSesion`, `avisoVencida` y `crearAlmacenSesion` (el `storage` de supabase-js; los almacenamientos llegan por parámetro). Lo del navegador está en `datos/cliente.js` (`almacenSesion`, `mantenerSesion`, `elegirMantener`, `inicioGuardado` / `anotarInicio` / `olvidarInicio`, `anotarSesionVencida` / `tomarAvisoVencida`) |
| `src/inactividad.js` | **S76**, como `diseno.js` (lo usa `arranque.js`, toca `localStorage` acá con try/catch): `crearVigiaInactividad` / `vigiaInactividad` (marca `radar_ultima_actividad`, compartida entre pestañas, renovada con clic/tecla cada 15 s como mucho, revisando antes si venció —al despertar de una suspensión el primer clic cierra, no renueva—; control cada minuto y al volver a la pestaña), `cambiarHorasInactividad`, `anotarCierrePorInactividad` / `tomarAvisoInactividad` (el aviso tras recargar). Lo puro en `calculo/inactividad.js` (`horasInactividad`, `vencioInactividad`, `validarHoras`, `AVISO_INACTIVIDAD`) |
| `src/salida.js` | **"Salir" y el aviso SIGNED_OUT, juntos** (como `inactividad.js`, lo usa `arranque.js` con las dependencias por parámetro): `crearSalida({salir, limpiar, radarAbierto, recargar})` → `salirYRecargar` (el botón, el cierre por inactividad de S76 y la sesión vencida de S82: sale y recarga al terminar, pase lo que pase) y `alCerrarse` (lo que hace `alSalir`: suelta el canal en vivo y la copia local y, con el Radar abierto, recarga, para cuando la sesión se cierra en otra pestaña u otro aparato). **Mientras esta pestaña sale, el aviso no recarga** (`saliendo`): desde supabase-js 2.119, `signOut({scope: 'local'})` avisa SIGNED_OUT **antes** de pedir `/logout`, y esa recarga cortaba el pedido y dejaba vivo el refresh token en Auth. Tests: `src/salida.test.js` y, con el supabase-js real, el último de `datos/salir.test.js`; E2E `pruebas/salir-cierra-en-auth.spec.mjs` (`/logout` demorado a propósito) |
| `src/datos/` | **La única capa que habla con Supabase (S18)**. `cliente.js` (el único que importa supabase-js, con `cliente-auth-publico.js`, el cliente anónimo con Auth de crear-clave (S80); lo exige ESLint; solo la publishable key; **desde el 2026-11-18 su fetch global (`conTopeYKeepalive`) corta cada pedido sin respuesta con un AbortController propio abortado sin motivo** —sale como AbortError: postgrest-js no lo reintenta y `traducir()` de `trabajo.js` lo toma como 'red', "Sin conexión: no se guardó…"—: 20 s (`TOPE_CORTO_MS`) para GET, HEAD y PATCH de la Data API y los POST chicos a `/rpc`; 60 s (`TOPE_LARGO_MS`) para Storage, `/functions/v1` y las demás escrituras de la Data API (POST a una tabla, DELETE, un POST de más de ~50 KB); sin tope Auth y la actividad y los errores (keepalive). La señal del pedido (la carga de 15 s) aborta la propia con un listener, sin `AbortSignal.any`. Ojo en los E2E con `page.clock`: es un setTimeout de la página, adelantar más de 20 s con un pedido en vuelo lo corta. Tests: `datos/cliente.test.js` y, con el supabase-js real, `datos/topes.test.js`), `cliente-publico.js` (desde el 2026-11-18, `rpcPublica(nombre, args)` de las páginas de /p/ **sin supabase-js**: un POST a `/rest/v1/rpc/<nombre>` con fetch —`apikey` y `Authorization: Bearer` con la publishable key—, tope de 15 s (`TOPE_RPC_MS`, AbortController propio), sin reintentos (las RPC de escritura no son idempotentes); red caída, tope, 5xx o un cuerpo que no es JSON → `Error('la base no respondió')` con `codigo` null; los códigos de S77 llegan en `codigo` por `codigoError`. supabase-js pesaba 155 KB en gzip, el 88 % del JS de /p/lista. Test: `datos/cliente-publico.test.js`, con fetch simulado), `sesion.js` (entrar, salir, `miMembresia` —desde el 2026-11-18 lanza con el `status` de la respuesta, para que el arranque distinga la base en pausa—; `salir` no espera a Auth sin red y como mucho 3 s si no contesta, y si Auth no cerró la sesión la borra igual con `olvidarSesion` de `cliente.js` —de los dos almacenamientos— y avisa `SIGNED_OUT` a las otras pestañas: con el token vencido supabase-js reintenta la renovación ~25 s y no borraba nada; `mandarPendiente([tareas])`, lo que `salirYRecargar` manda antes de salir —actividad y errores—, con el mismo tope y sin intentarlo sin red (test con el supabase-js real: `datos/salir.test.js`); desde S65 `sesionActual` le pregunta a Auth con `getUser` si la sesión sigue viva —una cerrada por un cambio de clave vuelve a pedir entrar, sin red no bota a nadie— y `cambiarMiClave(actual, nueva)` verifica la actual con `signInWithPassword` **en `clienteDesechable()` de `cliente.js`** (S76: sin persistencia, para no reemplazar la sesión aal2 de quien tiene código; esa sesión de verificación se cierra con `signOut({scope: 'local'})`) y usa `cambiarClave` con la sesión de siempre), `cargar.js` (todas las tablas paginadas, todo o nada, 15 s; **desde el 2026-11-16, también las páginas de cada tabla en paralelo**: la primera trae el total (count=exact) y las demás salen juntas, de a 6 por tabla (`PAGINAS_A_LA_VEZ`): con 6.504 filas, 2 idas y vueltas a Supabase en vez de 7. Cada página después de la primera empieza en la última fila de la anterior y tiene que empezar justo con ella (`desdesDePaginas`, `juntarPaginas` y `claveDeOrden` de `calculo/carga.js`): si entró o salió una fila antes de un corte mientras se pedían (se repetiría una o se perdería otra), la tabla se vuelve a leer, hasta 3 veces (`INTENTOS`; después queda la última lectura sin repetidas), y si la última página llega llena se sigue pidiendo; el progreso sigue siendo filas recibidas sobre el total (sube si entraron filas). La relectura de S47 (`leerTablas`) lee igual y, si una tabla falla, corta las demás. **Desde el 2026-11-18, `despachos` solo con `cargarFilas({despachos: true})`** (sin eso no se pide y llega vacía; lo decide `arranque.js` con `cargaDespachos` de `calculo/permisos.js`: en B, solo un admin) **y nunca con `telefono`** (no se muestra en ninguna parte; el RUT sí, por `rut_malos`). **Mejoras después de la v4 (contactos a pedido): de `contactos` solo `persona_id, tarifa` de las filas con `tarifa` no nula** (un pedido chico; en producción eran 6.504 filas, 7 páginas y 1,29 MB con RUT, teléfono, dirección y correo de todos); con `cargarFilas({contactosCompletos: true})` (A, el build de pruebas: lo decide `arranque.js`) la fila entera, `COLUMNAS_CONTACTO`. La fila completa de un creador la lee `contactos.js` (`leerContactos(ids)`, un pedido con los ids de la persona; los de una fundida, juntos) al abrir su ficha o su editor; `memoria.js` la anota (`anotarContactos`, `contactoLeido`; queda en las filas en memoria sin avisar a la copia, y `fijarFilas` la vuelve a juntar con cada carga nueva), `estado.js` la pone en las personas que la usan sin rearmar a nadie (`ponerContactos`, con `contactoDe` de `adaptador.js`, lo mismo que arma la carga; con algo editado, en `_orig`) y `vistas/alta-editor.js` lo orquesta (`pedirContacto(id)`: un pedido compartido si se pide dos veces, después `aplicarEdit`; `estadoContacto(p)`: 'listo', 'cargando' o 'error'). La ficha de B lo pide cada vez que se abre (y repinta solo su sección Contacto, `#fcontacto`, si algo cambió); el editor de B, si falta, con "Buscando lo que tiene la base…" en el "en la base:" de teléfono, mail, RUT y dirección. Auditoría y Kal.AI ("¿Qué me falta para poder despachar?") cuentan teléfono, RUT y dirección con `contarConDato` (HEAD, count=exact, sin filas; lo editado por el equipo se suma una vez con `editadosCon` de `calculo/contacto.js`); en A, de la memoria como siempre. El alta pide de vuelta la fila completa y la deja leída. La búsqueda de invitados ya no mira `nombre_ficha`. No hay cambios en vivo de `contactos`: cada apertura de la ficha relee la fila. Despacho (`vistas/mas.js`) lee `M.despachos` al pintar y rearma sus filtros si cambiaron: un admin que abre con la copia local los recibe con la carga de fondo. Test con el supabase-js real y una base de mentira con latencia: `datos/cargar.test.js`; desde S75 el mensaje de falla sale de `errorDeCarga` de `calculo/carga.js`: sin red en el aparato, "Revisa tu conexión"; con red y Supabase sin contestar o con 5xx, "El Radar no está respondiendo… (puede que la base esté en pausa)"), `adaptador.js` (filas → el `{meta, personas, trabajo, config}` de siempre, puro y con test), `memoria.js` (donde quedan los datos y quién entró hasta que `estado.js` los toma) y `trabajo.js` (S19: guarda el trabajo del equipo —altas, ediciones, personalidad, audiencia, campañas, propuestas— y lanza `ErrorGuardado` con su `tipo`; las propuestas se guardan con la versión leída; desde S32 también los pasos manuales de cada campaña: `leerPasos`, `marcarPaso` y `crearPasos(campanaId, pasos)`, que usa S38 (desde el 2026-11-17, `desmarcarPaso(id, hechoEn)`: el Deshacer de "Marcar como hecho", solo si sigue con esa marca; si no, null); `leerEdiciones(personaId)` (2026-11-17: el historial de ediciones de una persona, para revisar antes de deshacer); y desde S38 `guardarEstadoCreador(campanaId, personaIds, estado)`, el estado de un creador en `campana_creadores.extra.estado`, atómico por la RPC `guardar_estado_creador`, que desde S61 cambia las filas de todos los ids de una persona fundida y desde el 2026-11-17 acepta `rechazo` ("No aceptó"); desde el 2026-11-17 `quitarCreador(campanaId, personaIds)` (RPC `quitar_creador`: borra y devuelve las filas enteras; VR002 → `ErrorGuardado` 'conflicto' con `motivo: 'publicaciones'`, VR003 → `motivo: 'importada'`, tabla `RAZONES`) y `restaurarCreadores(filas)` (su Deshacer: las vuelve a crear con todo menos `updated_by`; 23505 si alguien ya lo volvió a agregar); desde el bug #16, `cambiarPersonalidad(id, etiqueta, poner)` pone o quita UNA etiqueta con la RPC `cambiar_personalidad` (migración `cambiar_personalidad`, security invoker, atómica sobre la lista que hay en la base: no borra lo que otro etiquetó después de la carga; pgTAP `17_cambiar_personalidad.test.sql`) y `guardarPersonalidad` con la lista entera queda solo para "Importar mis datos"), `piezas.js` (S56: `leerPiezas(campanaId)`, `crearPiezas` —sin duplicar el mismo link de un creador—, `editarPieza`, `borrarPiezas`; la RLS base ya deja a los miembros todo en `piezas`), `fuentes/` (S56: `fuente.js` con la interfaz `{nombre, disponible(), traerMetricas(links)}` y `fuenteActiva`, y `manual.js`, el único proveedor: no llama a nada externo; la captura automática con Apify está diseñada para la v5 —S98–S102, construida y apagada—, ver `docs/captura-automatica.md`), `config.js` (S20: `guardarConfig`, la fila única de `config_equipo` con la versión leída; solo admin; ante 0 filas vuelve a leer la versión: si es la misma, nadie guardó y es la RLS —con "Exigir código" encendido, un admin sin `aal2` cuenta como equipo: "Para cambiar la configuración tienes que entrar con tu código…"—, si cambió, el conflicto de siempre), `actividad.js` (S20: la cola de actividad —`registrar(tipo, {ids})`, envío en lote cada 30 s y al ocultar la pestaña, `vaciarActividad`, `actividadDeSesion`, `actividadTiempo`— y lo que lee Auditoría: `leerMiembros`, `leerActividad`) `eficiencia.js` (S33: lo que lee Eficiencia, solo admin: `leerActividadEquipo`, `leerCampanasCreadas`, `leerPropuestasCreadas`, `leerImportaciones`) y `errores.js` (S48: el registro de errores de la app, en A y en B: `capturarErrores` engancha `error` y `unhandledrejection` lo primero de `arranque.js`, `activarErrores` empieza a mandar en lote a `errores_cliente` con sesión y membresía, `contextoErrores` (vista y versión, desde `main.js`), `vaciarErrores` y `leerErrores` para el panel de Eficiencia; cada error se limpia con `calculo/errores.js`, máximo 20 distintos por sesión) y `cache.js` (S45, solo en B: la copia local de la última carga en IndexedDB nativo —`leerCopia`, `guardarCopia`, `descartarCopia`, `borrarCopia`—, sin lanzar nunca; la arma y la revisa `calculo/cache.js`: sin `contactos`, `despachos` ni ediciones de RUT, teléfono, dirección o correo, con `user_id` y versión de esquema (`ESQUEMA_COPIA`, 2 desde S75: las de antes de `archivada_en` se descartan; 3 desde S81: las de cuando todo el equipo veía todas las campañas), de menos de 7 días. `arranque.js` abre con ella (sin marcar nada de contactos: desde las mejoras después de la v4 la ficha pide la fila de la persona al abrirse, haya copia o no), carga detrás con `cargarFilas` y se la pasa al Radar con `actualizarDatos` de `memoria.js`; `main.js` la toma con `reemplazarDatos` de `estado.js` (todo por dentro, mismos objetos) y repinta como en `radar:diseno`. Se borra al salir, con la sesión vencida y sin acceso) |
| `manual.html`, `scripts/manual.js` | **El manual dentro del Radar (S75)**: `manual.html` es otra entrada de Vite, estática y sin scripts (`noindex`, CSP de siempre, estilos de B en `src/estilos/manual.css`, índice de capítulos al costado desde 1100 px). El plugin `manualDelRadar` de `vite.config.js` cambia sus marcas por `docs/manual-del-radar.md` convertido con `scripts/manual.js` (`mdAHtml`, `indiceHtml`, `conManual`: títulos, párrafos, listas anidadas, negritas, código, tablas; todo escapado; sin dependencias; test con `scripts/fixtures/manual-mini.md`). Lo abre cualquiera con el enlace: el manual no lleva datos sensibles. Un cambio solo en el manual sí despliega (`ignoreCommand`) |
| `publico.html`, `src/publico/` | **Las páginas públicas (S53)**, sin la app del Radar ni la sesión del equipo: `/p/<tipo>/<token>` (`lista`, `form`, `reporte`) cae en `publico.html` (`rewrites` de `vercel.json`; en `npm run dev` y `vite preview`, el plugin `rutasPublicas` de `vite.config.js`, que además arma las dos entradas). `src/publico/main.js` lee la ruta (`leerRutaPublica`, `calculo/enlaces.js`), pregunta a la RPC pública `enlace_publico_estado` y pinta cargando / válido / venció / ya se usó / no válido (`estados.js`); si el tipo tiene página en `PAGINAS` (S54 lista, S55 formulario, S57 reporte) le pasa el contenedor `#pubContenido` y el token; si ese `import()` o su `pintar` fallan (el chunk no llegó al celular), queda el estado `error` ("No pudimos abrir el enlace") con "Reintentar", que recarga (`publico/main.test.js`, 2026-11-16). Habla con Supabase solo por `rpcPublica` de `datos/cliente-publico.js` (fetch a PostgREST con la publishable key, sin supabase-js, tope de 15 s: con la base colgada queda "No pudimos abrir el enlace" con "Reintentar" y no "Abriendo el enlace…" para siempre; 2026-11-18). ESLint impide que supabase-js vuelva al bundle y `pruebas/s12-build.spec.mjs` revisa el build (`pruebas/grafo-build.mjs`). Estilos propios en `src/estilos/publico.css` (estética de B, mobile-first). E2E: `pruebas/s53-base-publica.spec.mjs` y `pruebas/publico-sin-supabase-js.spec.mjs` (sin supabase-js, 502 y base colgada) |
| `crear-clave.html`, `src/crear-clave/` | **Crear la contraseña desde el enlace del correo (S80)**: otra entrada, como `publico.html` (sin la app ni la sesión del equipo; `noindex`, `no-referrer`, la CSP de siempre). `/crear-clave?token_hash=…&type=invite\|recovery` cae ahí (`rewrites` de `vercel.json`; en dev y preview, `RUTA_CREAR_CLAVE` de `vite.config.js`). `src/crear-clave/main.js` pinta; lo puro en `calculo/crear-clave.js` (`leerEnlace`, `validarClaves`, `problemaDeEnlace`, `problemaDeClave`, `TEXTOS`) y lo de Auth en `datos/crear-clave.js` (`crearFlujoClave(auth)`, con el cliente anónimo de `cliente-auth-publico.js`: `persistSession: false`, `storageKey` `radar-publico`; la única página pública que baja supabase-js): **`verifyOtp({ token_hash, type })` recién al apretar "Crear contraseña"** (abrir la página no gasta el enlace), si la cuenta tiene código (S76) lo pide **antes** de `updateUser({ password })`, y al final `signOut({ scope: 'global' })`. Estilos: `estilos/crear-clave.css` sobre los tokens de `publico.css` |
| Enlaces públicos (S53) | Tabla `enlaces_publicos` (migración `enlaces_publicos`): sha256 del token (32 bytes, se muestra una vez), tipo ↔ recurso con check, vence a los 30 días (desde S77, `crear_enlace_publico` sin fecha da 14), `revocado_en` (lo pone la base, sin vuelta atrás), `usos`/`max_usos`. anon no la lee; miembros leen sin el hash y crean solo por `crear_enlace_publico` (desde S64 security definer con `search_path = ''`, sin INSERT directo: valida miembro, tipo y fecha futura, y una vigencia de más de 90 días queda en 90; `venceFormulario` ya no pide más); revoca quien lo creó o un admin. Las RPC públicas de S54/S55/S57 son `security definer` con `search_path = ''`, `execute` solo a `anon`/`authenticated`, y validan con `private.validar_enlace(token, tipo)` (y suman usos con `private.usar_enlace(id)`). Desde el Radar: `datos/enlaces.js` (`crearEnlace`, `listarEnlaces`, `revocarEnlace`, `renovarEnlace`) y el componente "Copiar enlace" `montarEnlacePublico(el, {tipo, propuestaId…})` de `ui/enlace-publico.js` (solo en B; CSS en `b/enlaces.css`). **2026-11-16:** el link recién creado queda en memoria por recurso (`RECIENTES`, mientras la página siga abierta) y vuelve a la vista si el componente se monta de nuevo (el reporte final se repinta con cada cambio en vivo y antes lo perdía); se olvida al crear otro, al revocarlo o si la lista dice que ya no está activo (`ui/enlace-publico.test.js`). `venceTexto` cuenta días de calendario en la hora local hasta el último momento en que el enlace sirve: "Vence hoy" todo el día en que vence, "Vence mañana" el anterior (antes redondeaba bloques de 24 h). pgTAP: `08_enlaces_publicos.test.sql`. **S77 (H-seg 7, migración `paginas_publicas_acotadas`, solo columnas nuevas y `create or replace`; fechada después de la de S76):** `usar_enlace` no suma ni escribe si el último uso (`ultimo_uso`) fue hace menos de 30 s, salvo en el formulario (cada envío cuenta para su tope de 3); `responder_lista` acepta 60 respuestas por enlace por minuto (`respuestas_desde`/`respuestas_en_minuto`) y lanza `demasiadas_respuestas`, que la lista pública muestra como "Vas muy rápido: espera un momento" en la tarjeta (`rpcPublica` deja el código en `error.codigo`, `codigoError`); `crear_enlace_publico` sin fecha da 14 días y el reporte nace con `max_usos` 200. En "Copiar enlace", la lista y el reporte eligen 7, 14, 30 o 90 días (`[data-enlace-dias]`, `pedidoEnlace`, `DIAS_ENLACE`); un activo de lista o reporte con menos de 3 días dice "Vence pronto" (`filasEnlaces(...).pronto`, nunca el formulario) con "Renovar" (`enlace-renovar`): la RPC `renovar_enlace(id, dias)` (migración `renovar_enlace`, security definer, solo quien lo creó o un admin, solo lista y reporte, no un desactivado; tope de 90 días y de los 366 desde `created_at`) corre `expira_en` del **mismo** enlace: el token y las respuestas del cliente (que van por `enlace_id`) se conservan. Si falla, el error se pinta sin recargar. En la lista pública, una respuesta frenada vuelve a lo guardado (`guardado.get(id).guardada`/`pendiente`), "Reintentar" la vuelve a mandar y con tarjetas en `rapido`/`error` no se llama a `confirmar_lista` (`SIN_GUARDAR`). `contenidoEstado(e, vence, tipo)`: el reporte agotado dice "Este reporte ya no está disponible". `src/estilos/tokens.test.js` exige que todo `var(--b-…)` exista. **2026-11-18:** "Renovar" y "Revocar" se pintan solo si `puedeGestionarEnlace(fila, miembroActual())` (calculo/enlaces.js: admin, o `created_by` = su id; sin id de sesión se ofrecen y decide la base; `filasEnlaces` trae `creadoPor`). Desde S81 el responsable de una propuesta lee los enlaces pero no suele ser su creador: en vez de los botones ve `notaEnlaceAjeno` (`[data-enlace-otro]`, "Lo creó X: solo X o un admin puede renovarlo o desactivarlo."; "otra persona del equipo" si la lista de `equipo_asignable` no llegó: `equipoYaLeido()` de datos/responsables.js, sin pedirla). Los avisos de permiso de renovar y revocar quedan de respaldo; la base y la RLS no cambiaron. pgTAP `14_paginas_publicas_acotadas.test.sql` y `15_renovar_enlace.test.sql`; E2E `pruebas/s77-paginas-publicas-acotadas.spec.mjs` y 81.7 en `pruebas/s81-responsables.spec.mjs` |
| Listas para el cliente (S54) | Migración `listas_cliente`: `respuestas_cliente` (una por enlace + creador: `decision` si/no/duda o null, `comentario` ≤ 500) y `confirmaciones_cliente` (una por enlace); miembros leen, anon nada, nadie escribe directo; `respuestas_cliente` va por Realtime. RPC públicas: `lista_publica(token)` (por creador usuario (desde S64 sin foto: la página pinta iniciales con `inicialesDe`), red, seguidores, ER, tramo, resumen de audiencia, el porqué de `brief.porque[<id>]` y su respuesta; nunca contacto ni tarifa), `responder_lista(token, persona, decision, comentario)` (solo personas de la selección, no después de confirmar) y `confirmar_lista(token)` (propuesta → `aprobada`, desde S64 solo desde `borrador`/`enviada` y sin subir `version`: marca `radar.cambio_del_cliente` y `tocar_version` lo respeta, así el autoguardado del dueño no choca). **S75:** con la propuesta `descartada`, `lista_publica` devuelve solo `{disponible: false}` (la abierta suma `disponible: true`) y `responder_lista`/`confirmar_lista` lanzan `lista_no_disponible`; la página dice "Esta selección ya no está disponible" (migración `propuesta_descartada_cierra_lista`, pgTAP `13_propuesta_descartada.test.sql`). Página: `src/publico/lista.js` + `src/estilos/publico-lista.css` (guardado al instante con estado por tarjeta; si el enlace deja de servir, se bloquea). **2026-11-16:** la respuesta de la base ya no pisa lo que el cliente tocó mientras viajaba (cada guardado de la fila manda lo que está en pantalla); `persona_ajena` (el equipo sacó al creador con la lista abierta) deja la tarjeta en `fuera` (`FUERA_DE_LA_SELECCION`, `data-fuera`, apagada), fuera del resumen y de confirmar; el pie se repinta tras cada guardado. `lista_publica` junta a una persona fundida como `reporte_publico` (migración `lista_publica_fundidos`: usuario de la base, seguidores sumados, tramo de la suma, ER ponderado de las medidas y `redes` nuevo, la principal primero; `red` sigue; pgTAP `17_lista_publica_fundido.test.sql`; desde la migración `lista_publica_fecha_chile` de `mejoras`, `fecha` es el día de Chile, `(created_at at time zone 'America/Santiago')::date`, y no el de UTC: una propuesta creada de noche ya no sale con el día siguiente; desde la migración `lista_publica_er_imposible` de `mejoras`, un ER de 100 % o más sale `er: null` —la clave sigue: los enlaces ya enviados abren igual— y el ponderado de una fundida deja fuera las cuentas con ER imposible, como `fundirPersonas`; pgTAP `21_lista_publica_er_imposible.test.sql`; `erTexto` tampoco lo escribe si llega: «—») y la tarjeta muestra todas las redes (`redesDe`). `cifraCorta` redondea antes de elegir la unidad, como `kf` (nunca "1.000 mil"). Tests de la página: `src/publico/lista.test.js` (DOM de mentira y `rpcPublica` simulada); E2E `pruebas/correcciones-publico.spec.mjs`. Radar (solo B): panel `#scCliente` en Scouting (`vistas/lista-cliente.js`, CSS `b/listas.css`) con "Compartir con el cliente" (desde el 2026-11-17 se ve también sin propuesta guardada: "Sin guardar", el botón desactivado y `#scClienteFalta` "Guarda la propuesta para compartirla con el cliente.", `estadoCompartir` de `calculo/listas.js`; "Actualizar respuestas" solo con la propuesta guardada) y las respuestas por creador (`datos/respuestas.js`, en vivo); el autoguardado de Scouting conserva `brief.porque`. Lógica pura: `calculo/listas.js`. pgTAP `09_listas_cliente.test.sql`; E2E `pruebas/s54-listas-cliente.spec.mjs` |
| Formulario para creadores (S55) | Migración `formulario_creadores`. RPC públicas `formulario_publico(token)` (marca, campaña, fechas, plataformas, formatos, keywords, do/don'ts de `campanas.extra.dos`/`donts` y el usuario; nunca contacto) y `enviar_formulario(token, acepta, datos)` (valida largo y forma, consentimiento si acepta, `usar_enlace`: máx. 3 envíos; devuelve `{ok}` o `{ok:false, motivo: enlace\|datos\|consentimiento, campos}`, nunca lo enviado). Las respuestas van a `respuestas_formulario` (una fila por envío; RLS: leen y borran los miembros, como `contactos`; solo entran por la RPC); `contactos` se completa solo donde está vacío; `campana_creadores.extra` recibe `formulario: {respuesta, en}` y el estado (sin datos personales): hasta el 2026-11-17 `acepto` si estaba invitado; desde la migración `no_acepto_y_quitar`, la última palabra del creador manda, en todas las filas de la persona fundida: "sí" → `acepto`, "no" → `rechazo`, salvo que alguna fila ya esté en `publico` (o, sin estado, `activado`): ahí no cambia ninguna. Página `src/publico/formulario.js` (`/p/form/<token>`, estilos en `estilos/formulario-publico.css`, cargan con la página); lógica pura en `calculo/formulario.js` (`validarCampo`, `validarEnvio`, `venceFormulario`, `respuestaFormulario`, `periodoTexto`). En B, columna "Formulario" de la vista de campaña: "Respondió: acepta/no acepta" y el `<dialog>` de `vistas/formulario-creador.js` (enlace de 3 usos que vence con la campaña y la última respuesta, leída con `datos/formularios.js`; CSS `b/formulario.css`). pgTAP `09_formulario_creadores.test.sql`; E2E `pruebas/s55-formulario-creadores.spec.mjs` |
| `src/main.js` | El arranque de las vistas, la navegación (`irA`, el menú Más), el tema, la preferencia y la animación de la entrada (~300 líneas), como **un módulo ES**. Importa de `estado.js`, `vistas/`, `calculo/` y `ui/`, y llama al `montar…()` de cada vista en el orden del arranque. Desde S46 las vistas que el Home no necesita **no se importan acá**: `irA` las pide con `cargarVista` (`vistas/perezosas.js`) la primera vez, ver "Vistas que cargan aparte" |
| `src/estado.js` | El **estado compartido**, con exportaciones explícitas: `D` (JSON crudo), `M`, `B`, `P` (personas ya fusionadas), `PID` (índice por id), `CFG` (con `CFG_DEF`, `cfgGuardar`, `cfgRestablecer`…), `CONF` (S20: la configuración del equipo leída de `config_equipo`, con `configGuardar` y `esAdmin`), `F` (filtros de la búsqueda), `recalcER`, `fitER` (con su caché e `invalidarFitER`), `alcEsp`, `prepararPersona`, `agregarPersona` y las campañas (`cpsLeer`, `todasCampanas`, `estadoCamp`…). El comentario de arriba explica el patrón |
| `src/vistas/` | Una vista por módulo, cada una con su `montar…()` (listeners y lo fijo de la pantalla): `home.js` (en B, desde S31, el Home personal: "Tus campañas", el "+" de la cabecera y `rendimientoHTML`, que Estadística pinta en su pestaña Rendimiento), `creadores.js` (búsqueda, grilla, `carta`, `badges`; desde S34, en B: el rango de seguidores `F.segDesde`/`F.segHasta`, las etiquetas sin los tres flags, y el modo "armar campaña" que llena el `SEL` de `campanas.js`; desde el 2026-11-17, en B tampoco las etiquetas de tramo: la categoría es una sola fila, los atajos del rango (`#fSeg [data-tramo]`), y un tramo que llega a `F.tramo` por otro lado —el inventario de Estadística, un filtro guardado de antes— pasa a su rango en `render` (`tramoComoRango`; los guardados con `categoriaComoRango` de `calculo/filtros.js`)), `ficha.js` (desde S35, en B: personalidad al comienzo con el "+", cifras de la plantilla v2 y Contacto con cinco datos; desde el 2026-11-17, con solo B, Contacto suma lo que antes mostraba solo A —la ficha de envío con RUT, dirección, comuna y ciudad, y "Más datos"—, para todos como en A, con `ui/contacto.js`), `duelo.js` (comparar y el modal `#cmpw`: `abrirModal({foco})` lo abre para todos —duelo, alta, editor, noticias, exportar, propuestas guardadas— y `cerrarDuelo` lo cierra), `alta-editor.js` (desde S35, en B: la lista de redes del editor, que escribe `cuentas`: el equipo agrega redes y solo un admin corrige el usuario de una existente, y `persAgregar`; bug #9: lo guardado en el editor va a la persona que está en `PID` al volver de cada espera, `actual()`, porque un cambio en vivo o la carga real arman personas nuevas; desde el 2026-11-18 los seguidores y la tarifa del alta (`MAN_CAMPOS`) y la tarifa del editor (`ED_NUM`) llevan `data-num` y se leen con `leerCampoNum`: en B "150.000" es ciento cincuenta mil, lo que no se entiende (o unos seguidores en cero) no se guarda y el error queda en su campo, y la tarifa editada se guarda ya leída —"150000"—; en A, como siempre), `campanas.js` (lista y Crear campaña; en B, desde S36, el brief v2 con `BRIEF` y `pintarBrief`, y desde S32 la pestaña Calendario), `proyeccion-textos.js` (2026-11-18: `notaComoSeCalcula`, `msgsProyectar`, `pieProyeccion`, `valorUsado`, `marcaAjuste`: los textos de Crear campaña que explican la proyección —la nota "Cómo se calcula", los mensajes del cargador y el pie— citan los valores de Ajustes que usa el cálculo (`CFG`), no el benchmark `B`; si uno difiere del medido (`CFG_DEF`) agregan "(ajustado por el equipo; medido: X)" y las medianas van aparte), `referencia.js` (2026-11-18, solo en B: `referenciaDe(gente, {paraCliente})` y `notaReferencia`, la línea "Referencia de alcance: …" de `lineaReferencia` —en `proyeccion-textos.js`— con `B`, `M.eficiencia`, `CFG` y `CFG_DEF`: va bajo los KPI y en el pie de Crear campaña, en el brief copiable, en la nota de Comparar y en la propuesta de scouting, ahí con "la agencia" y sin mandar a Ajustes; Ajustes y fórmulas trae "Alcance por pieza según tamaño" en `mas.js`, `pintarRefTramo`, con el mismo "Guardar y aplicar"; `estado.js` deja `CFG.ref_tramo` y `cfgGuardar` no lo borra), `campana.js` (S38: la vista de una campaña tipo Lefty en B y "Armando tu campaña…"); desde S56 pinta la sección Publicaciones de `publicaciones.js`), `publicaciones.js` (S56, solo en B: pegar links de publicaciones → creador → `piezas` con la campaña, la primera pieza deja al creador en "Publicó", cifras editables en línea e Importar CSV/.xlsx; las piezas quedan en memoria en `p.top_posts` y en las filas crudas (bug #14: una que venía sin campaña y se asigna sale de donde estaba, por id en las filas y por link en `top_posts`; "Deshacer" la devuelve sin campaña), y `cifrasDeCampana` de `calculo/seguimiento.js` —la fuente común de la vista, la lista de Campañas y el panel de Clientes— suma las registradas en el Radar (`piezasRegistradas`: `origen: 'radar'`; las del export no, ya vienen en `campana_creadores`; desde S61 tampoco las de un creador que el export ya trae medido, `medidosDe`, y la vista lo dice bajo las cifras). Desde S61 guarda con `registrarPiezas` de `datos/piezas.js`: un link que el importador trajo sin campaña se le asigna a esta (deshacer con `soltarPiezas`) y uno de otra campaña no se mueve: el aviso dice en cuál; desde el 2026-11-18, sin estados falsos: si `registrarPiezas` falla a mitad (no es atómico), `rescatar` relee la campaña, marca "Ya registrada" lo que quedó y deja en "Publicó" a sus creadores; las que ya estaban en la campaña y la pantalla no conocía (`aqui`) se agregan y marcan; los "Publicó" van de a 6 en paralelo y el aviso no los espera (su Deshacer sí); Importar cifras guarda de a 6, dice "N no se guardaron (sin conexión o error)…" con hasta 3 links, deja el indicador en el error y trae un solo Deshacer que no pisa lo que otro editó después; y borrar la última pieza de un creador en "Publicó" lo dice y ofrece "Volver a Aceptó", sin cambiarlo solo), `alertas.js` (S32, solo en B: el banner de alertas del Home, `pintarAlertas`, y la pestaña Calendario de Campañas, `pintarCalendarioCamps`; lee los pasos manuales con `cargarPasos` y tolera que la tabla no exista), `audiencia.js` (informe, `erBase`, `invalidarCachesER`; desde el 2026-11-17 el selector de creador busca en un índice de `calculo/buscador.js` que se rearma solo si cambia `versionP()`, pinta 90 ms después de la última tecla (`PK_ESPERA`) y Enter elige sin esperar; "Agregar a mano" de `scouting.js` usa el mismo índice de usuarios), `estadistica.js` (`VARS`, `universo` con caché, `pintarEst`, el panel "?"), `scouting.js`, `reportes.js`, `mas.js` (configuración, glosario, auditoría, despacho y exportar datos), `formulas.js` (S46: las fórmulas editables, `FORM_DEF`, `FORM`, `formCalc`, que Crear campaña usa al entrar y Ajustes edita), `eficiencia.js` (S33: la pestaña Eficiencia, solo admin y solo en B: `pintarEficiencia`) y `kalai.js` (tutorial y preguntas). **S46:** `perezosas.js` (`cargarVista`, `vistaCargada`, `precargarEnReposo`, `VISTAS_PEREZOSAS`) y `cargadores.js` / `cargadores-test.js` (qué vista es qué `import()`; el de test, estático) |
| `src/calculo/` | **Lógica pura**, sin DOM, sin red y sin globales: lo que necesita (personas, `CFG`, fórmulas) lo recibe por parámetro. `permisos.js` (S79: qué ve cada rol en B, ver "Vistas por rol"), `contacto.js` (2026-11-17: `CONT_CAMPOS`, `CONT_ENVIO`, `fichaContacto` —qué va en "Ficha de envío" y en "Más datos" y qué falta para enviar—, `estadoRut`, `faltaTexto`), `personas.js` (`agruparPersonas`, `fundirPersonas`, `normU0`, `tramoDe`, `rangoTramo`, `rangoDeTramos` (2026-11-17: el rango que cubre unos tramos), `TRAMO_ORDEN`, `TRAMO_LBL`, `TIER`, `EDADES`; `personaDeCuenta`: la fila de `personas` de una cuenta, que en un creador fundido no es la de la base), `engagement.js` (`erOkDe`, `erDesdePct`, `percentilEmp`, `erBin`, `ER_BINS`; mejoras, er-imposible-a-revisar: `ER_IMPOSIBLE` (1, es decir 100 %), `erImposible`, `erConfiable(er, tope)` —un número desde 0, hasta el tope y bajo 100 %: lo que entra en promedios, rankings y ajustes; `erOkDe` la usa, así que un ER imposible nunca es confiable aunque un admin suba `er_tope` (Ajustes deja hasta 500 %)—, `erParaCliente` —lo que ve el cliente: el ER si es posible, si no null—, `ER_A_REVISAR`, `porQueErImposible` —el porqué de la marca— y `erFueraDeRango`, la observación del Home; `fundirPersonas` no promedia un ER imposible y `erDudosoDe` deja a revisar a quien tenga uno; `fitER` y Estadística/Audiencia usan `erConfiable`), `estadistica.js` (`logStats`, que ignora lo que no es finito, `mediana`, `erf`, `Phi`, `ajusteLineal`, `fitER`, `porSeguidor`: una cifra por pieza sobre los seguidores de su cuenta, sin las de 0 seguidores), `scouting.js` (`seleccionar`, `costoDe`, `SC_TOPE`, `SC_TOPE_CANJE`), `trabajo.js` (S19: leer el archivo de "Exportar mis datos", la regla `radar_er_v2` y el plan de "Importar mis datos" sin duplicados), `campanas.js` (S31: `estadoPropio` y `campanasDe`, para "Tus campañas"), `alertas.js` (S32: `alertasDe`, `resumenAlertas`, `diasEntre`, `enDias`, `estaCerrada`, `DIAS_AVISO`; "hoy" llega por parámetro, de `hoyISO`), `calendario.js` (S32: `diasDelMes`, `filasCalendario`, `mesDe`, `mesMas`, `nombreMes`), `seguimiento.js` (S38: `estadoDe`, `cifrasCampana`, `piezasTxt`, `pasosIniciales`: el estado de cada creador y las cifras de la campaña tipo Lefty; desde el 2026-11-17 el cuarto estado `rechazo` ("No aceptó", `ESTADOS`/`ESTADO_LBL`, `noAcepto`): no cuenta en `invitados`, `aceptaron` ni `comprometidas` y va en `rechazaron` (`rechazosTxt`: "2 no aceptaron"), lo medido de su fila sí suma; `motivoNoQuitar(camp, {p, h})`: null, `'importada'` o `'publicaciones'`; `piezasDelReporte`: las piezas del "Reporte de campaña" de Reportes, las de esa campaña y las sin campaña de su período, nunca las de otra), `actividad.js` (S20: `resumirActividad`, `rangoPeriodo`, `PERIODOS`), `eficiencia.js` (S33: `semanasDe`, `usoPorPersona`, `resumirCargas`, `fmtDuracion`, `METRICAS`), `proyeccion.js` (`proyectar`, `alcanceEsperado`, `segFactor`; desde S36 acepta `redes[]`; `hayBench`, 2026-11-17: si el benchmark trae campaña base y publicaciones, para el pie de Crear campaña; desde el 2026-11-18 `alcanceEsperado` y `proyectar` usan el alcance del tamaño de cada persona), `referencia.js` (2026-11-18, hallazgo datos-y-calculos-4: la referencia de alcance por tamaño. El alcance por pieza medido —hasta hoy con piezas Nano y Micro— valía para todos los tamaños; un admin lo ajusta por tamaño y se guarda en `config_equipo.cfg.ref_tramo` —`{Macro: {imp_seg_INSTA: 0.08}}`, solo lo ajustado, sin migración: `cfg` es jsonb—. `alcancePorPieza(red, tramo, cfg)`: el ajustado o, si no hay, el general de `CFG`; `refTramoDe` sanea lo guardado (tamaños y redes conocidos, `REF_RANGO`); `tramosMedidos(M.eficiencia)`; `origenReferencia`: `'medida'`, `'prestada'`, `'ajustes'` o `'tramo'`; `refDeCampos`: los campos de Ajustes; `tramoDePersona`), `formulas.js` (`FORMULAS`, `evaluar`), `rut.js` (`rutValido`), `brief.js` (S36: `PLATAFORMAS`, `FORMATOS`, `validarFechas`, `normKeyword`, `agregarKeyword`, `keywordsUsadas`, `extraBrief`: el brief de Crear campaña en B), `handles.js` (S37: `parsearHandles`, `handleDeUrl`, `buscarHandle`, `resolverHandles`: pegar una lista de cuentas en B; desde S67, `esLinkCorto`: un link corto de TikTok —`vm.`/`vt.tiktok.com`, `/t/`— no trae el usuario, queda en `cortos` y la vista lo dice sin ofrecer el alta; desde la revisión del 2026-11-16, un usuario puede empezar con `_` —también en `links.js`— y un link que no es de un perfil queda en `sinPerfil`, sin handle: una URL nunca termina como usuario de un alta), `invitados.js` (S37: los filtros de "A quién invitamos" en B, `pasaFiltrosB`, y lo que va a `campana_creadores.extra`, `extraInvitado`), `exportar-reporte.js` (S39: `filasSheet`, `columnasSheet`, `laminas`, `celda`, `nombreArchivo`: un reporte leído como datos, vuelto filas de .xlsx y láminas de .pptx; desde el 2026-11-18 una tabla de 8 columnas o más va de a `FILAS_POR_LAMINA_ANCHA` (9) filas por lámina, y `anchos`/`vinculos` opcionales pasan a la lámina) `links.js` (S56: `reconocerLink`, `partirLinks`, `limpiarLink`: red, tipo, usuario, id y link sin tracking de Instagram, TikTok, YouTube, X y otros), `piezas.js` (S56: `candidatosPieza`, `numeroCifra`, `leerCsv`, `filasImportacion`, `cruzarImportacion`, `derivadas`, `totalesPiezas`, `cifrasConPiezas`, `filaNueva`; `repartirExistentes` devuelve también `aqui`, las filas que ya estaban en esta campaña), `importar-cifras.js` (2026-11-18: `enTandas` y `TANDA` —de a 6, en orden—, `resumenImportacion` —el texto bajo "Importar cifras", con "N no se guardaron…"— y `restaurables`, lo que vuelve atrás el Deshacer de una importación), `deshacer.js` (2026-11-17: el historial de "Deshacer" —`crearHistorial`, `crearDeshacedor`, `TOPE_DESHACER`—, `estadoBotonDeshacer`, `esAtajoDeshacer`, `queDeAviso`, `resultadoDeshacer`, `textoDeshecho`, `textoNoDeshecho`, `motivoDeError`), `ediciones.js` (2026-11-17: `filasEdicion`, `correccionesDe`, `vigentesDe`, `cambiadosDesde`, `textoBorrarCorrecciones`), `buscador.js` (2026-11-17: `armarIndice`, `buscarEnIndice`: el texto normalizado y el orden se arman una vez y cada tecla recorre hasta llenar el tope; da lo mismo que filtrar y ordenar porque el orden es estable), `errores.js` (S48: `limpiarMensaje`, `limpiarArchivo`, `armarError`, `crearTope`, `agruparErrores`: sin correos, RUT, teléfonos con separadores (S64), tokens base64url de 43 caracteres (S64), números de 6+ dígitos ni parámetros de URL) y `plantilla.js` (S34: `engPor100`, `engPor1000`, `ultimasPiezas`, `promedioUltimas`, las medidas de la plantilla en B; el rango de cada tramo es `rangoTramo` en `personas.js`). Con tipos JSDoc y `checkJs` (`jsconfig.json`) |
| `src/ui/` | Helpers compartidos: `contacto.js` (2026-11-17: la sección Contacto de la ficha en B, `contactoBHTML(p, {estado})` —'listo', 'cargando' con "Cargando el celular, el mail, el RUT y la dirección…" o 'error' con "Reintentar" (`data-accion="contacto-reintentar"`); sin la fila no ofrece copiar— y `contactoBTexto`), `escape.js` (2026-11-18: el único `esc` de `src/`, sin imports: lo importan las páginas públicas; `escape.test.js` falla si aparece otra definición), `formato.js` (`esc` reexportado, `urlSegura`, `sinAc`, `nf`, `kf`, `pf`, `p0`, `clp`, `clpk`, `numCL`; mejoras (er-imposible-a-revisar): `erHtml(er)` —el ER de una persona o una cuenta en pantalla: como `pf` y, desde 100 %, `<span class="er-revisar" title="…">a revisar</span>` con el porqué (CSS en `b/base.css`)— y `erCopia(er)` —lo que sale del Radar como texto (Copiar ficha, el informe de Audiencia, el brief de la campaña, la propuesta de Scouting impresa o copiada): un ER imposible es «—» sin marca, porque puede llegar al cliente—. **Un ER de persona o cuenta nuevo en pantalla va con `erHtml`, y en lo que se copia o imprime con `erCopia`**; desde el 2026-11-18 también `fechaTxt` ("2 de noviembre"), `fechaHora` ("5 nov, 03:30 p. m.") y `listaY` ("a, b y c"), que antes estaban copiadas en las vistas; desde S67 `kf` y `clpk` redondean antes de elegir la unidad y comparten criterio, NaN da "—", y `numCL(s, {decimal: true})` lee un único punto como coma decimal: lo usan los campos de porcentaje de Ajustes en B, que avisan "Fuera de rango" en vez de descartar; `TIPOS_NUM`, `leerNumero(texto, tipo)` y `avisoNumero`: un campo `monto` o `cantidad` lleva punto de miles, uno `fraccion` punto decimal; desde el 2026-11-18 un `monto` o `cantidad` también acepta la coma de miles a la inglesa con dos grupos o más —"3,000,000"— y con uno solo —"150,000"— da NaN y el aviso "¿Son miles? Escríbelos con punto: 150.000."; `numCL` no cambió), `campos-num.js` (revisión del 2026-11-16, solo en B: cada `input[data-num]` dice su tipo; `prepararCamposNum` lo deja de texto con teclado numérico —en A sigue `type="number"`—, `leerCampoNum` lo lee y `revisarCampoNum` pone `.numaviso` debajo si no es un número; `montarCamposNum` en `main.js`. **Un campo nuevo de monto o cantidad lleva `data-num` y se lee con `leerCampoNum`**), `fechas.js` (`hoyISO`, `diaMas`, `isoMas`), `store.js` (`store`: todo `localStorage`; desde S20 solo preferencias del aparato; desde el 2026-11-18 `storePestana`, lo mismo sobre `sessionStorage`, y `quitar`), `recarga-vista.js` (2026-11-18: `reintentarVista` y `vistaTrasRecarga`, el "Reintentar" de una vista que no llegó tras un deploy; ver "Vistas que cargan aparte"), `guardado.js` (S19: el indicador "Guardando… / Guardado / Sin conexión" de la barra, `guardando(promesa, 'qué')`, `guardadosPendientes()`, `conPausa` y, desde el 2026-11-17, `fallasDeGuardado()`: cuántos fallaron y el último error; desde el 2026-11-18 `hayGuardadosPendientes()` —síncrono—, `conPausa(...).programado()` y `avisoAlCerrar`: ver "Guardados que no se pierden"), `avisos.js` y `deshacer.js` (S44 y 2026-11-17: los avisos breves, el historial de "Deshacer" y el botón `#bDeshacer`; ver "Deshacer siempre a la vista"), `copiar.js` (`copiarBtn`), `modal.js` (`cabeceraModal`), `capa.js` (2026-11-17: `abrirCapa`/`cerrarCapa`/`montarCapas`, las capas modales que no son `<dialog>`; ver "Teclado y accesibilidad"), `menu.js` (2026-11-17: `crearMenu`, el menú «Más» con el teclado), `aviso-campo.js` (2026-11-17: `avisarCampo`, el error de un formulario anunciado y en su campo), `dom.js` (`$`; desde el 2026-11-17 `ponerHTML(el, html)`, que no vuelve a asignar `innerHTML` si es el mismo de la última vez —la grilla y la lista de Creadores, las cartas y los tops del Home, la lista del selector de Audiencia: un repintado igual no reemplaza los nodos ni recalcula estilos—, y `olvidarHTML(el)`, que llama quien cambia esos nodos a mano, como `elegir` y el lote de Creadores), `redes.js` (`RED`, `logo`, `usoRed`: el `<use href="#l-…">` con la red escapada, S64; la base solo acepta esas cuatro llaves en `cuentas.red`), `sonido.js` (`sfx`, `nota`), `tendencias.js` (`tend`, `flecha`), `cargar.js` (`cargar`), `navegacion.js` (el `irA` de las vistas), `acciones.js` (el despachador de clics por `data-accion`), `version.js` (S30: `VERSION` y `esB()`, la prueba A/B desde el JS), `combobox.js` (S36: `combobox(cont, {id, opciones, libre…})`, el desplegable buscable y accesible, con `filtrarOpciones` y `teclaCombobox` puras y con test; en modo `libre` es el campo de las keywords), `exportar-google.js` (S39: `leerDoc`, `exportarSheets`, `exportarSlides`, `dibujarLaminas`, `botonesGoogle`: los reportes a Google Slides y Sheets como descarga de .pptx y .xlsx; carga con Reportes. Desde el 2026-11-18, `pptxDe` escribe el .pptx y lo vuelve a comprimir con jszip —pptxgenjs 4.0.1 lo deja sin comprimir y su `write()` ignora `compression` si se le da `outputType`—; las cifras toman el alto que hay, una tabla con `anchos` los usa y una columna marcada en `vinculos` va como «Ver publicación» con su link; el Doc puede traer `archivo`, el nombre del archivo si no es el título), `pptx-libs.js` (2026-11-18: pptxgenjs y jszip juntas, en el archivo de pptxgenjs: jszip es CommonJS y, importada desde `exportar-google.js`, dejaba el runtime de Rolldown ahí y `main` lo importaba al entrar), `descargar.js` (S46: `descargar`, el `<a download>` a un `blob:`; lo usan Reportes y Creadores), `kal-cara.js` (S46: `KAL_CARA`, la carita del botón de Kal.AI, que se ve al entrar) y `kal.js`, `graficos.js` (`grafico`, `engancharGraficos`, `ejeX`) |
| `src/estilos/radar.css` | El CSS: tokens en `:root`, tema oscuro con `@media` + `[data-theme="dark"]`. Arriba, la base que antes ponía el esqueleto del artifact |
| `src/estilos/fuentes.css`, `src/estilos/fuentes/` | **Las fuentes, desde el propio sitio (2026-11-18; antes, Google Fonts)**: los `@font-face` (swap, subconjunto latin) de Archivo variable 400-700 (el texto base) y Barlow Condensed 500, 600 y 700 (titulares), con los woff2 bajados de la hoja de Google y su licencia (`fuentes/OFL.txt`). Las 4 páginas (`index`, `publico`, `crear-clave`, `manual`) lo enlazan primero y precargan `fuentes/archivo-latin.woff2` (`<link rel=preload as=font crossorigin>`); Vite los copia a `/assets` con hash (caché immutable). Ninguna página pide nada a Google: la CSP queda en `font-src 'self'`. Otro peso u otra familia: bájala igual (solo latin) y agrégala acá. Test: `scripts/fuentes-propias.test.js`; E2E `pruebas/s12-build.spec.mjs` |
| `src/estilos/b/` | **La versión B de la prueba A/B del diseño** (el rediseño). Solo CSS, todo bajo `:root[data-diseno="b"]`: sin ese atributo no aplica nada. `indice.css` importa un archivo por área (`base.css` con los tokens `--b-*`, la barra lateral y los componentes comunes; `home`, `creadores`, `campanas`, `scouting`, `analitica`, `admin`). El interruptor "Diseño clásico" de Ajustes (S60) se fue el 2026-11-16; el `.interruptor` (role="switch") que queda es el de Ajustes → Seguridad (S76), en `admin.css` |
| `src/diseno.js` | La prueba A/B: `aplicarDiseno` (pone el atributo y despacha `radar:diseno`, S30), `disenoGuardado` (en `localStorage`, del aparato como el tema; borra siempre la clave vieja `radar_diseno` del selector A \| B). **Desde el 2026-11-16 solo existe B para las personas** (`hayClasico()` = `import.meta.env.MODE === 'test'`, que Vite fija al armar: en `dist/` queda `() => false`): en producción y en `npm run dev`, `disenoGuardado` devuelve `'b'` y borra `radar_diseno_clasico`, y `aplicarDiseno`/`elegirDiseno` no ponen A; solo el build de pruebas abre A con `radar_diseno_clasico === '1'` (S60). `elegirDiseno` (guarda y aplica) la usan solo los E2E: `main.js` la cuelga del puente (`window.__radar.elegirDiseno`) solo en el build de test. `montarAtajosB` (Despacho, Auditoría y Ajustes a la vista en la barra lateral de B) y `montarBarraB`. No importa nada: `arranque.js` lo aplica antes del login. Test: `src/diseno.test.js` (los dos modos; producción con `vi.stubEnv('MODE', 'production')`) |
| `src/captcha.js` | S71: el widget de Cloudflare Turnstile (`crearCaptcha(contenedor, alCambiar)` → `token`, `estado`, `reiniciar`; el script con `render=explicit`, una vez, tope 20 s). Lo piden con `import()` la pantalla de acceso (`#accCaptcha`, al mostrar `accEntrar`) y "Cambiar mi contraseña" (`#mcCaptcha`), **solo si el build trae `VITE_TURNSTILE_SITE_KEY`**: la condición va escrita `import.meta.env.VITE_TURNSTILE_SITE_KEY ? () => import(…) : null` para que sin la clave Vite la vuelva falsa y el archivo ni entre al build. Qué falta y los textos: `calculo/captcha.js` (`captchaActivo`, `faltaCaptcha`, `opcionesCaptcha`, `CAPTCHA_SIN_CARGAR`). El token va en `options.captchaToken` de `signInWithPassword` (`entrar` y `cambiarMiClave`, que siguen verificando la actual así: `updateUser({currentPassword})` solo se revisa si el proyecto tiene "Require current password") y es de un solo uso: se reinicia tras cada intento. Activarlo: `docs/despliegue.md`, paso 6 |
| *(sin datos en el repo, S23)* | `src/datos/datos.json` se borró: los datos reales viven en Supabase y la fuente del importador, **fuera del repo** (ruta en `IMPORTADOR_ARCHIVO` del `.env`). Los tests usan el fixture sintético `importador/fixtures/sintetico.js`. El job `chequeos` de la CI (`scripts/chequeo-datos.js`, antes job `datos-personales`) falla si se versiona un xlsx, un `datos.json`, un RUT o un correo real |
| `src/ui/kal.js`, `src/ui/kal/` | `KAL`: las 12 poses de Kal.AI y `cara`. **Desde el 2026-11-16 las poses son archivos aparte** (`ui/kal/<pose>.webp`, con `new URL('./kal/<pose>.webp', import.meta.url)`): Vite los publica en `assets/` con hash (`vercel.json` los deja en caché un año, inmutables; la CSP ya permite `img-src 'self'`) y el navegador los pide recién al abrir Kal.AI; antes eran ~750 KB de base64 en el chunk de Kal.AI, que se volvía a bajar con casi cada deploy. `cara` sigue en base64 en `kal-cara.js` (se ve al entrar). `tutAbrir` (`vistas/kalai.js`) espera solo la pose de su primer cuadro con `poseLista(pose)` (la de "Pregúntame", `piensa`, o la del primer paso del recorrido; nunca falla: con error o pasados 4 s abre igual), así que Kal.AI abre rápido y con esa pose completa; recién ahí `precargarPoses()` pide las otras 11 detrás, sin esperarlas. Cada pose se pide una vez y queda referenciada. Si alguien avanza antes de que llegue la siguiente, aparece un instante tarde (el recuadro no cambia de tamaño): decisión del 2026-11-16. Una pose nueva: su `.webp` en `ui/kal/` y su línea en `KAL` (`src/humo.test.js` revisa que cada una sea un webp válido; `ui/kal.test.js`, la precarga; `vistas/kalai.test.js`, que `tutAbrir` no espere las 12; el E2E de S46, el primer cuadro con las otras retenidas) |
| `src/**/*.test.js` | Tests unitarios de Vitest, al lado de cada módulo, más `src/humo.test.js` |
| `public/robots.txt` | `Disallow: /`; Vite lo copia a `dist/` |
| `vite.config.js` | Build normal de Vite (`index.html` + `assets/`; desde S18 sin `vite-plugin-singlefile`), sin minificar, con los `const` de primer nivel intactos (`topLevelVar: false`); config de Vitest. Desde 2026-11-18, la excepción: en producción (no en modo test) el JS sale sin espacios ni comentarios (`output.minify: { compress: false, mangle: false, codegen: { removeWhitespace: true } }`): no renombra ni reescribe nada, `supabase-*.js` baja de ~155 a ~68 KB gzip e `index-*.js` de ~34 a ~21. El CSS sigue sin minificar (lightningcss junta selectores en `:is()`: otro paso, con control del CSSOM) y el build de test sale idéntico, así el puente no cambia (`scripts/build-sin-espacios.test.js`). Desde S46: en modo test, el alias que cambia `vistas/cargadores.js` por `cargadores-test.js`; en producción, `codeSplitting.groups` deja pptxgenjs (y desde el 2026-11-18 `ui/pptx-libs.js`, con la jszip que comprime el .pptx) y los ayudantes de Vite (`\0vite/…`) en sus archivos, para que `main` no importe el de pptxgenjs ni `exportar-google`. Desde S22, `vite preview` del build de producción sirve las cabeceras de producción de `vercel.json` (el de test no: su puente es un eval) |
| `vercel.json` | Build y salida para Vercel, `ignoreCommand` (S70: contra `VERCEL_GIT_PREVIOUS_SHA`, respaldo `HEAD^`) y las cabeceras: las de S22a en todo, y la CSP (S22) en modo enforce en todo host salvo los previews (`von-radar-.*-vonraab\.vercel\.app`, S70: un dominio propio la recibe sin tocar nada), que la reciben en Report-Only. S70: `Cache-Control` inmutable en `/assets/*` y `no-cache` en `/`, los dos HTML y `/p/…`. Detalle, checklist de cuentas y "Agregar un dominio propio" en `docs/despliegue.md` |
| `scripts/cabeceras-vercel.js` | S22: lee `vercel.json` y da las cabeceras que Vercel le manda a un host (`cabecerasPara(config, host, ruta?)`: sin ruta, solo las reglas `/(.*)`; con ruta, también las de `/assets/(.*)` y demás, S70) y las de `vite preview`, con la CSP apuntando al Supabase del build (`cabecerasDePreview(config, url, sitioTurnstile)`; S71: sin la clave del sitio, `cspConCaptcha` saca `TURNSTILE` de la CSP). Con su test de Vitest al lado (que también corre el `ignoreCommand` en un repo git temporal) |
| `scripts/configurar-correo-produccion.sh`, `scripts/correo-produccion.js` | **Salida v4:** configura el correo de Supabase Auth de producción por la Management API (`PATCH /v1/projects/{ref}/config/auth`): SMTP de Gmail (`smtp.gmail.com`, 465 o 587) con la casilla remitente que se pasa con `--remitente` (no está en el repo), las plantillas de `supabase/templates/` con los asuntos de `config.toml` y `mailer_otp_exp` 86400. Por defecto simula (GET, exige `site_url` = `https://von-radar.vercel.app`, muestra los cambios sin secretos); `--aplicar` pide `APLICAR`, guarda una copia sin secretos fuera del repo (`RADAR_RESPALDO_DIR`, `~/radar-respaldos`), pide la contraseña de aplicación con `read -s`, aplica y verifica campo por campo; `--restaurar <copia>` vuelve atrás. Bash 3.2, solo curl y node; el token va a curl por `-H @<(printf …)` y nada imprime ni guarda un secreto. Lo armado y lo que se muestra es `correo-produccion.js` (sin dependencias); los tests (`correo-produccion.test.js`) corren el bash contra una Management API de mentira en 127.0.0.1 (`SUPABASE_API_URL`, que solo acepta `api.supabase.com` o localhost) y pasan `shellcheck`. Nombres de campos: OpenAPI de la Management API (`UpdateAuthConfigBody`) |
| `eslint.config.js` | Recomendadas + `no-undef` (error) + `no-unused-vars` (aviso). En `src/`, solo `datos/cliente.js` puede importar `@supabase/*`. En `src/calculo/`, `no-restricted-imports` (nada de `ui/`, `vistas/`, `datos/` ni `main.js`) y `no-restricted-globals` (`document`, `window`, `localStorage`…) |
| `pruebas/` | E2E de Playwright (`radar.mjs` tiene los helpers; `sesiones.mjs` y `global-setup.mjs`, las sesiones de prueba por rol contra el Supabase local). `formulas-viejo.mjs` es el evaluador de fórmulas de antes de S13, solo como referencia para `src/calculo/formulas.test.js` |
| Responsables (S81) | **Quién ve qué, en la base.** Migración `responsables`: tabla `responsables` (`campana_id` o `propuesta_id`, `user_id`, `agregado_por` firmado por la base; sin UPDATE); quien crea una campaña o propuesta queda a cargo (trigger `responsable_al_crear`) y lo existente quedó con su creador. RLS: `admin` (por `private.rol_actual()`) ve y edita todo; `equipo`, las campañas que creó (`created_by`), las propuestas suyas (`owner`), las que tiene a cargo, **las campañas `origen = 'import'`** (el historial de los creadores: como antes, todo el equipo) y lo que cuelga: `campana_creadores`, `campana_pasos`, `piezas` (las sin campaña, todos), `respuestas_formulario`, `enlaces_publicos`, `respuestas_cliente`, `confirmaciones_cliente`. Los responsables los cambia quien creó el recurso o un admin, y solo se asigna a gente de `miembros`. Helpers `private.campanas_a_cargo()`, `campanas_visibles()`, `propuestas_a_cargo()`, `propuestas_visibles()`, `es_del_equipo(uuid)` (stable, security definer, `search_path = ''`; en las políticas siempre dentro de `(select …)` o `in (select …)`, y siempre después de `(select private.es_miembro())`: S76 sigue mandando) y `ve_campana`/`ve_propuesta` para las RPC definer: `crear_enlace_publico` y `renovar_enlace` ahora piden ver el recurso. Las RPC públicas no cambian; `guardar_estado_creador` (invoker) queda cubierta por la RLS. **Borrar en `campana_creadores` (2026-11-17, migración `no_acepto_y_quitar`):** admin, o `equipo` en las campañas que creó o tiene a cargo (`private.campanas_propias()`; ya no las importadas que no tiene a cargo: la importación volvería a poner la fila); la RPC `quitar_creador(campaña, ids)` (invoker) además no deja con publicaciones en la campaña (VR002) ni en una del export (VR003); pgTAP `18_no_acepto_y_quitar.test.sql`. RPC `equipo_asignable()` (definer, solo miembros): `{user_id, nombre}` para el selector, sin correos ni roles (un `equipo` no lee las filas ajenas de `miembros`); trae a todo el que tiene cuenta, también a quien fue invitado (S80) y todavía no crea su contraseña: se le asigna antes de que entre (pgTAP `17_eliminar_usuario`). Realtime publica `responsables`. **Una tabla nueva que cuelgue de una campaña o propuesta lleva su política con `campanas_visibles()` / `propuestas_visibles()`; un test pgTAP que cree campañas o propuestas como postgres deja a su equipo en `responsables`.** En el Radar (solo B): `calculo/responsables.js` (`responsablesDe`, `idsACargo`, `puedeCambiarResponsables`, `personasACargo`, `porAsignar`, `efectoAsignacion`, `textoAsignacion`, `panelEquipo`, `VISTA_EQUIPO`), `datos/responsables.js` (`leerEquipo`, `agregarResponsable`, `quitarResponsable`; dejan las filas al día con `anotarFilas`/`quitarFilas` de `memoria.js`), `T.responsables` (la tabla va en la carga —opcional: si no existe llega vacía, `faltaLaTabla`—, en la copia local, `ESQUEMA_COPIA` 3, y en `TABLAS_VIVO`), `vistas/responsables.js` (el bloque "Responsables": `.resp[data-resp-tipo][data-resp-id]` en `#cvResp` de la vista de campaña y `#scResp` de Scouting; `responsablesHTML`, `pintarResponsables`, `repintarResponsables`, `montarResponsables`), `vistas/equipo.js` (la vista **Equipo**, solo admin, carga aparte con la clave `equipo`: `#vEquipo`, `pintarEquipo`; entradas `[data-ir-b="equipo"]`, `.mit[data-ir="equipo"]` y ⌘K; que sea solo de admin lo dice `VISTAS_SOLO_ADMIN` de `calculo/permisos.js` (S79), y `irA('equipo')` en A va al Home porque la vista solo existe en B), el Home ("Tus campañas" = creadas o a cargo, con `.asig` "Te asignaron") y `vistas/vivo.js` (`alCambioResponsables`: al asignado se le releen las tablas en vivo y las piezas de esa campaña, y sale "Te asignaron a «X»", clave de aviso `asignacion`; al que quitan, "Ya no eres responsable de «X»"). CSS en `b/responsables.css`. pgTAP `16_responsables.test.sql`; E2E `pruebas/s81-responsables.spec.mjs` (roles `equipo`, `equipo2` —nuevo en el seed— y `admin`; `asignar()` de `sesiones.mjs`) |
| `supabase/` | Migraciones (`migrations/`, con `npx supabase migration new <nombre>`), `seed.sql` sintético y pruebas pgTAP (`tests/database/`; corren en la CI, `.github/workflows/supabase.yml`, y en local, sin Docker, con `bash scripts/base-local.sh todo` sobre la imitación mínima de Supabase de `tests/imitacion.sql`). S32 agrega `campana_pasos` (los pasos manuales de cada campaña, con RLS para miembros y la firma de "hecho" puesta por la base) y su prueba `05_campana_pasos.test.sql`. **Firmas y cuentas borradas** (migración `firmas_de_cuentas_borradas`, pgTAP `17_eliminar_usuario.test.sql`): toda FK de `public` a `auth.users` es `on delete set null` (o `cascade`), y un trigger de firma que repone el valor anterior en un UPDATE (`private.firmar_cambio` repone `created_by`, `private.firmar_paso_hecho` repone `hecho_por`) deja pasar el null solo si `private.cuenta_borrada(id)` (security definer: el trigger corre como quien escribe o, en la cascada, como el dueño de la tabla); si no, eliminar a esa persona falla (23503) o deja la firma huérfana. **Una firma nueva que la base reponga en un UPDATE hace lo mismo**; el pgTAP recorre todas las FK a `auth.users`. **Permisos mínimos** (migración `permisos_minimos`, pgTAP `19_privilegios_por_defecto`, `03_acceso` y `06_cuentas_y_estado`): (1) una función nueva que crea postgres **no nace con EXECUTE para nadie** (revocación global a PUBLIC, también en `private`, y por esquema a anon/authenticated en public); las tablas y secuencias nuevas de public, tampoco. **Toda función nueva lleva su `grant execute … to …` escrito, y un helper nuevo de `private` que use una política RLS necesita `grant execute … to authenticated`** (sin él, la política falla con 42501). Las secuencias de public ya no dan nada a anon ni authenticated: son todas de columnas `generated … as identity` (nextval no pide permiso); una tabla nueva usa identity, no `serial`. (2) `contactos`: el equipo lee y agrega (el alta, `guardarAltas`); `despachos`: solo lee (los escribe el importador). Sin políticas de editar ni borrar: afectan 0 filas. Borrar una persona manual sigue llevándose su contacto en cascada y deja `despachos.persona_id` en null. (3) `cuentas`: una política por comando (`cuentas: miembros agregan` une las dos de INSERT; ya no existe "solo admin corrige el usuario"). **El único freno al cambio de usuario es el trigger `cuentas_normalizar` (`private.normalizar_cuenta`): no se borra** |
| `dist/`, `dist-test/` | Salida de `npm run build` y `npm run build:test`. **No se versionan** |

Los números de línea se mueven con cada cambio. **Ubica el código por nombre de función o por el
comentario de sección**, nunca solo por número de línea.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo de Vite, en http://localhost:5173 (en Conductor, el run script lo levanta en `$CONDUCTOR_PORT`) |
| `npm run build` | `dist/` (`index.html` + `assets/`): lo que publica Vercel. Toma `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` del entorno, y `VITE_TURNSTILE_SITE_KEY` si está (S71: vacía = sin CAPTCHA) |
| `npm run build:test` | `dist-test/`: igual, con el puente de pruebas |
| `npm test` | Arma los dos builds y corre los E2E de Playwright contra el de test. **Necesita un Supabase local** con seed y fixture (ver "Cómo probar"); sin Docker, corre en la CI |
| `npm run lint` | ESLint. Tiene que quedar en 0 errores; los avisos los atacan S13–S15 |
| `npx vitest run` | Tests unitarios (`src/**/*.test.js`: `calculo/`, `ui/` y el de humo). También `npm run test:unit` |
| `bash scripts/base-local.sh todo` | **La base sin Docker ni Actions:** el Postgres 17 de Homebrew con pgTAP (`PG_BIN`; no instala nada) en una carpeta temporal fuera del repo y solo en 127.0.0.1, la imitación mínima de Supabase (`supabase/tests/imitacion.sql`, **no es Supabase**), `supabase/migrations/*.sql` en orden, `seed.sql` y todos los pgTAP de `supabase/tests/database/`, con un resumen por archivo; ~10 s, borra todo al final aunque falle y sale con error si algo falla. Por partes: `iniciar [--puerto N]`, `migrar [--seed]`, `probar [archivo.sql…]`, `psql`, `parar`. Sin pg_cron en ese Postgres, salta su `create extension` y las 2 aserciones "pg_cron está instalada" quedan en skip. Ver `docs/supabase.md`, "Probar la base" |

## Reglas para trabajar el código

- **Nunca leas con Read `src/ui/kal-cara.js`, las poses `src/ui/kal/*.webp`, `dist/index.html` ni `dist-test/index.html`**: traen
  la línea del JSON de datos, una línea base64 o binarios y rompen el contexto. Para leer código usa `Read` con
  `offset/limit` o `grep -n` + `sed -n 'A,Bp'`. Para inspeccionar datos usa el fixture sintético o la base; el JSON real ya no está en el repo.
- **No modifiques los datos** salvo que el slice lo pida explícitamente.
- Mantén el estilo existente: JS vanilla, funciones flecha `const x = () => …`, estado en variables del módulo,
  HTML armado con template strings. Comentarios y textos de la UI **en español**, en el mismo tono
  conversacional que ya tienen.
- Usa los helpers que ya existen antes de crear otros: `$` (getElementById, en `ui/dom.js`), `esc` (escapar HTML;
  vive solo en `ui/escape.js`, la app lo toma de `ui/formato.js` y las páginas públicas de `ui/escape.js`),
  `urlSegura` (todo `href` armado con datos va como `esc(urlSegura(link))`: solo deja pasar http,
  https y mailto), `nf` / `kf` / `pf` / `clp` (formato número / miles / % / pesos), `sinAc` (quitar
  acentos), `hoyISO` (fecha local), `fechaTxt` / `fechaHora` / `listaY` (`ui/formato.js`; no las copies en la vista), `sfx` (sonido, en `ui/sonido.js`), `tramoDe`, `TIER`, `TRAMO_LBL`, `recalcER`,
  `copiarBtn` (botones de "Copiar") y `cabeceraModal` (la cabecera `.nfotop` con su ✕).
- Todo acceso a `localStorage` pasa por `store` (`src/ui/store.js`): `store.get(clave, porDefecto)` y
  `store.set(clave, valor)` guardan JSON; `store.getTexto` y `store.setTexto`, el texto tal cual; `store.claves()`,
  la lista. Ya traen el `try/catch` (puede fallar en modo privado, con los datos del sitio bloqueados o con la cuota
  llena). Un test revisa que `localStorage` no aparezca en ningún otro archivo de `src/`. Las únicas excepciones son
  `src/diseno.js` (la prueba A/B), `src/inactividad.js` (S76, la marca de la última actividad) y `src/datos/cliente.js`
  (S82: dónde queda la sesión, la casilla "Mantener mi sesión iniciada" y sus marcas; con `ui/store.js`, el único que
  toca `sessionStorage`): los usa `arranque.js` antes del login, que no importa `ui/`, y traen su propio `try/catch`.
  Lo que vale solo en esta pestaña va por `storePestana` (`ui/store.js`, sobre `sessionStorage`, con `quitar(clave)`
  como `store`; hoy, la vista a la que vuelve "Reintentar", `ui/recarga-vista.js`). El
  test es `src/almacenamiento.test.js` (Vitest) y el de `pruebas/s19-trabajo-compartido.spec.mjs`; los dos buscan la
  palabra en el archivo entero, así que fuera de esos archivos no se nombran ni en comentarios.
- **El trabajo del equipo no va al navegador (S19):** se guarda en Supabase con `datos/trabajo.js`, y cada guardado pasa
  por `guardando(promesa, 'la propuesta')` (`ui/guardado.js`), que lo muestra en la barra y devuelve `{ok, valor}` o
  `{ok: false, error}` sin lanzar. Lo normal es mostrar el cambio al tiro y, si la base no lo acepta, volver atrás.
  Autor y fecha los pone la base: nunca se mandan desde el cliente. Lo cargado está en `T` (`estado.js`) y quién entró
  en `YO` (con su `id`, el de `auth.uid()`).
- **Las fotos están en Storage (S21), no en base64:** `personas.foto` guarda la ruta (`personas/<id>.webp`) del bucket
  privado `fotos`. Las vistas pintan `imgFoto(p)` (`ui/fotos.js`: `<img data-foto loading="lazy">` sin `src`) y un
  observer pide las URLs firmadas de todo lo que aparece en una sola petición (`datos/fotos.js`, con caché en memoria);
  sin foto o si falla la carga quedan las iniciales. Subir y borrar: `subirFoto`/`borrarFoto` de `datos/trabajo.js`
  (reglas y rutas puras en `calculo/fotos.js`). La foto ya no va a `ediciones` ni a `localStorage`; las que traiga
  "Importar mis datos" en base64 suben solas a Storage.
- **La configuración y la actividad tampoco (S20):** `CFG`, las fórmulas, las noticias y la lista del equipo salen de
  `config_equipo` (`CONF` en `estado.js`) y se guardan con `configGuardar(cambios, 'qué')`, solo si `esAdmin()`: a un
  miembro `equipo` la UI no le ofrece guardar (la RLS igual lo rechazaría). Lo fuera de rango se sanea en memoria y solo
  un admin persiste la corrección. Lo que antes sumaba `USO` se registra con `registrar('ficha', {persona_id})`
  (`datos/actividad.js`): solo ids y tipos, nunca textos (lo escrito en la búsqueda no sale).
- `src/calculo/` es lógica pura: no importa de `ui/`, `vistas/`, `datos/` ni `main.js`, no toca el DOM ni el
  navegador y recibe por parámetro lo que necesite (por ejemplo `erOkDe(p, CFG)`). ESLint lo revisa. Cada
  función pública lleva su tipo JSDoc y su test en el `.test.js` de al lado. Los tipos los revisa
  `npm run typecheck` (`tsc` 5.9.3, fijo en devDependencies, con `src/calculo/jsconfig.json`: `checkJs`,
  `strictNullChecks` y las libs `ES2022` + `WebWorker`, sin `DOM`: usar `document` o `window` en calculo/ da error), que
  también corre en la CI después de lint y tiene que salir en 0. Un `@` suelto en un comentario JSDoc se lee como
  etiqueta: va entre comillas invertidas (`` `@` ``). Ampliarlo a `datos/` y `ui/` queda pendiente.
- Lo que los E2E usan por `enRadar` y vive fuera de `main.js` (`estado.js`, `vistas/`, `calculo/` o `ui/`) se
  importa en `main.js` **con su mismo nombre** (sin `as`): ver "Puente de pruebas". Si `main.js` no lo usa, va
  además en la línea `void [...]` del final, para que ESLint no lo cuente como sin usar. **Ojo:** el `void` no trae
  nada del archivo de entrada (lo que importa `arranque.js`, como `diseno.js`): el bundler descarta el `void` y no
  importa de otro archivo lo que nadie usa. Por eso `elegirDiseno` va colgado del puente
  (`window.__radar.elegirDiseno = elegirDiseno`, también solo en el build de test). Cuando hay otra versión
  con el mismo nombre (por ejemplo `fitER()` con caché o `proyectar()` que lee la pantalla), la de `calculo/` se
  importa con `as` donde se use, y la que ven los E2E es la que importa o declara `main.js`.
- **Puente chequeado (2026-11-18):** `node scripts/puente-libres.mjs` (en la CI, antes de Chromium y Supabase; en local,
  después de `npm run build:test`) revisa que cada nombre libre de las funciones de `enRadar` en `pruebas/` esté declarado
  con ese nombre exacto en `dist-test/assets/main-*.js`, y si no, falla con el nombre y el spec. `scripts/puente-libres.test.js`
  exige además que la línea `void [...]` no tenga nombres que ningún E2E use.
- Estado compartido (en `src/estado.js`, exportado con su nombre; **no** son globales de `window`): `D` (JSON crudo),
  `M = D.meta`, `B = M.bench`, `P` (personas ya fusionadas), `PID`, `CFG` (configuración del equipo), `CONF`
  (lo leído de `config_equipo`), `F` (filtros de búsqueda). Los objetos se cambian por dentro (`F.q = …`, `CFG.er_tope = …`);
  un import no se puede reasignar, así que para reemplazar un valor entero se usa la función de `estado.js` que lo
  hace (`cfgRestablecer`, `invalidarFitER`), y una persona nueva entra con `agregarPersona` (la suma a `P` y a `PID`).
  Lo mismo con el estado de una vista que se cambia desde otra: `primeraPagina()` pone en 1 la página de Creadores.
- Las vistas de `src/vistas/` no tocan la página al importarse: lo hacen en su `montar…()`, que `main.js` llama en
  orden. Tampoco importan `main.js`: para cambiar de vista usan `irA` de `ui/navegacion.js`.
- **Clics:** lo que se aprieta lleva `data-accion="nombre"` (con sus datos en otros `data-*`) y la vista registra qué
  hacer con `acciones({nombre: (el, e) => …})` (`ui/acciones.js`) en su `montar…()`. Un solo listener en
  `document.body` despacha al `data-accion` más cercano al clic. Nada de `onclick="…"` en el HTML: la CSP de S22 los
  prohíbe.
- **La CSP de producción (S22)** solo deja cargar scripts propios (sin `eval`, `new Function` ni JS en línea), estilos
  propios o en línea, fuentes propias (desde el 2026-11-18 ya no las de Google Fonts: `src/estilos/fuentes.css`), imágenes propias, `data:`, `blob:` y de Supabase, y conexiones al propio
  origen y a Supabase; desde S71 también el script y el iframe de Cloudflare Turnstile (`https://challenges.cloudflare.com`,
  el CAPTCHA del login, que solo se pide con `VITE_TURNSTILE_SITE_KEY`). Un recurso de otro dominio no carga: si de verdad hace falta, va en `vercel.json` y en
  `scripts/cabeceras-vercel.test.js` (ver `docs/despliegue.md`).
- **Descargas (S39):** un archivo que se arma en el navegador (.pptx, .xlsx) se descarga con un `<a download>` a un
  `blob:` URL (`descargar` de `ui/exportar-google.js`); la CSP lo permite. Las librerías que lo arman (`pptxgenjs`,
  `write-excel-file`, versiones fijas en `package.json`) se importan con `import()` al apretar el botón, en su
  propio chunk, y no usan `eval` ni recursos de otro dominio. Nada de scripts externos: solo lo instalado por npm y
  empaquetado por Vite.
- No exportes variables a `window` para facilitar los tests: los tests tienen su propio acceso (ver "Cómo probar").
- **Prueba A/B del diseño:** A es el Radar de siempre y no se toca para la prueba (`docs/PRD-v2-opcion-b.md` §2). B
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
    cambia `claveFiltros(F)`. Lo puro en `calculo/lote.js`. E2E: `pruebas/s43-acciones-en-lote.spec.mjs`.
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

## Vistas que cargan aparte (S46)

Para que al entrar se baje y se ejecute poco, `main.js` trae solo lo que necesitan el Home y lo que se usa desde él
(Creadores, la ficha, el duelo, Campañas, la campaña, Scouting, las alertas…). Kal.AI (sus poses, `ui/kal/*.webp`, se piden recién al abrirlo),
Estadística, Audiencia, Reportes (con `exportar-google.js`; pptxgenjs y write-excel-file siguen esperando al botón),
Más (Ajustes, Despacho, Auditoría, glosario, exportar/importar), Eficiencia, Clientes (S58) y Equipo (S81) van cada una en su archivo:

- `irA(v)` mira `VISTA_MODULO` (`main.js`). La primera vez muestra la vista y, en B, un esqueleto (`.vista-cargando`,
  S44) mientras llega; si no llega, en B queda el error "No se pudo cargar esta pantalla." con "Reintentar"
  (`vista-reintentar`). Con el código ya cargado, `irA` es igual que antes. Si mientras llega se fue a otra vista, no
  se pinta.
- **Tras un deploy** (auditoría de fiabilidad, 2026-11-18): Vercel borra los `/assets/*-hash.js` viejos y una pestaña
  abierta desde antes recibe 404 al pedir la vista. `vista-reintentar` llama a `reintentarVista` (`ui/recarga-vista.js`):
  con `navigator.onLine` recarga la página (el `index.html` es `no-cache` y trae los nombres nuevos) y anota la vista en
  `storePestana` (`radar_vista_tras_recargar`); al arrancar, `main.js` la lee y la borra con `vistaTrasRecarga` y hace
  `irA` (Clientes a su lista; el reporte final, sin su campaña, a Campañas). Sin red, vuelve a pedirla como antes. Es
  un clic explícito: el `beforeunload` de `ui/guardado.js` pregunta si algo se está guardando. No hay recarga sola
  con `vite:preloadError` (podría cortar a alguien a mitad de algo). E2E: `pruebas/vista-tras-deploy.spec.mjs`.
- `cargarVista(nombre)` lo pide una sola vez, llama a su `montar…()` (la tabla `MONTAR` de `perezosas.js`) y lo
  guarda; si falla, se vuelve a pedir la próxima vez. `vistaCargada(nombre)` lo da sin pedirlo (o `null`): así
  `aplicarDatos` bota los cachés de Audiencia solo si ya se abrió.
- Con el Home pintado, `precargarEnReposo(modulosQueVe(['est', 'aud', 'mas']))` pide esas en `requestIdleCallback`, de a
  una (S79: en B, a un `equipo` solo Audiencia desde el 2026-11-16, que trae consigo el código de Estadística porque lo
  importa; las otras son vistas de admin). Kal.AI y Reportes, nunca solas.
- Lo de esas vistas que se usa desde el resto va por `cargarVista(…).then(m => m.algo())`: el "?" (`[data-nfo]`, en
  `main.js` → `abrirNfo`), Kal.AI (`#bTut`, `#bTutM`), Exportar e Importar del menú, y el reporte de una campaña desde
  la lista en A (`campanas.js`). Lo que el Home necesita de ellas se sacó a un módulo propio que sí viene al entrar
  (`vistas/formulas.js`, `ui/descargar.js`, `ui/kal-cara.js`). Lo que su `montar…()` hacía al arrancar y no es de
  esa pantalla (la sesión de actividad de `montarMas`) quedó en `main.js`.

**Cómo agregar una vista que carga aparte:** (1) su `montar…()` solo engancha lo de su pantalla; lo que se usa fuera
de ella va en un módulo que viene al entrar. (2) Agrégala con la misma clave en `vistas/cargadores.js` (`import()`) y
en `cargadores-test.js` (estático), y su `montar…()` en `MONTAR` (`perezosas.js`). (3) En `main.js`, en
`VISTA_MODULO` (vista de `irA` → clave), quita su `import` y llama a lo suyo con `mod.` dentro de `irA`, o con
`cargarVista` desde otro lado. Nadie de lo que viene al entrar la importa de forma estática: si no, vuelve a
`main`. (4) Revisa con `npx vite build` que salga en su archivo y que `main-*.js` no la traiga, y que en el build de
test no aparezcan nombres nuevos con `$1` (`grep -E '^(const|let) \w+\$[0-9]' dist-test/assets/main-*.js`).

## Datos personales

`personas[].contacto` trae RUT, teléfono, dirección y email reales (en B, desde las mejoras después de la v4, solo de
las personas cuya ficha o editor se abrió: la carga trae de `contactos` únicamente la tarifa), y `meta.despachos` nombre,
RUT y comuna de quien recibe (desde el 2026-11-18 sin el teléfono, y en B solo en el navegador de un admin:
`cargaDespachos`). Por eso:

- No copies esos valores a commits, PRs, issues, logs, tests ni mensajes. En los tests usa conteos o
  ids, no datos de contacto.
- No cambies la visibilidad del repo.
- Sacar estos datos del repo es un trabajo aparte (pendiente: "opción B").

## Importador (S17)

`importador/` carga los datos a Supabase (pasos para el usuario en `docs/supabase.md`, "Cargar los datos"). Corre en la
máquina de quien lo usa, con la clave secreta del `.env`: nunca en el navegador y nunca en un PR.

| Comando | Qué hace |
|---|---|
| `npm run importar -- --dry-run` | Cuenta qué crearía, actualizaría y dejaría igual por tabla. No escribe nada |
| `npm run importar` | Carga el JSON de `IMPORTADOR_ARCHIVO` (o de `--archivo`; sin default dentro del repo) y verifica la base contra el JSON |
| `node importador/prueba-ci.mjs …` | Solo para la fase B (importador) de `.github/workflows/supabase.yml`, contra el Supabase local |
| `npm run importar -- --fuente lefty-fotos` | (S24) Fotos de perfil desde el export de Lefty (`LEFTY_EXPORT`, fuera del repo); `--dry-run`, `--limite N`, `--reemplazar`. Pasos en `docs/supabase.md`. `node importador/prueba-ci-fotos.mjs` es su prueba en la CI |

- Reutiliza `fundirPersonas` y `normU0` de `src/calculo/personas.js`: no dupliques esa lógica. Es idempotente y no toca
  lo que crea el equipo (ver el mapeo y las claves naturales en `docs/supabase.md`).
- **El id de una persona fundida es estable (2026-11-18):** `importar()` (`cargar.js`) lee la base antes de mapear y
  `mapear(datos, {existentes})` resuelve el id de cada persona con `idsEstables` (`mapeo.js`) ANTES de repartir filas:
  si una de sus `p.ids` ya es persona `import`, ese id; con varias, la dueña de sus cuentas (también por `extra.alias`);
  con las cuentas repartidas no elige (sigue el choque de `tablas.js` y `avisos.fusiones_repartidas` lo cuenta). No
  cambies el `choque` de cuentas en `tablas.js`: es la barrera de las cuentas manuales. El error de choque dice en qué
  tablas están, solo con conteos.
- **S61:** en `campana_creadores.extra` y `piezas.extra` mezcla lo del JSON sobre lo de la base y conserva las llaves
  del equipo (`extraDelEquipo` en `tablas.js`, `mezclarExtra` en `plan.js`). Una llave nueva que el Radar escriba en
  esos `extra` va a esa lista.
- Lo único que imprime son **conteos**. No agregues logs con filas. Sus tests y la CI usan el fixture sintético
  (`importador/fixtures/sintetico.js`), con la misma forma que el JSON real.
- **Bitácora (S33):** cada corrida que escribe deja una fila en `importaciones` (`importador/bitacora.js`:
  `registrarCorrida`), con solo conteos; `--dry-run` no. La lee la pestaña Eficiencia (solo admin, solo en B). Si la
  bitácora falla, la carga igual termina y avisa. La base en memoria de los tests la guarda aparte, en `base.corridas`.
- La CI nunca carga datos reales: si la variable `CI` está puesta, el importador solo acepta el fixture sintético y solo
  contra el Supabase local.
- **Formato y revisión previa (2026-11-18):** el formato del JSON está en `docs/formato-json.md` (un test de
  `revision.test.js` carga su ejemplo: si cambias el mapeo, cambia el doc). `mapear` corre primero `revisar`
  (`importador/revision.js`): se detiene (`textoBloqueos`) solo si una persona no tiene id o usuario, o una cuenta no
  tiene red o trae una que no es de `RED`; ER >= 1, 0 seguidores, números como texto y fechas raras son avisos con
  conteo (`avisos.er_100`, `seguidores_0`, `numeros_texto`, `fechas_raras`, impresos con `lineasAvisos`). No conviertas
  avisos en bloqueos: en producción hay ER sobre 1 de verdad.
- **La campaña de una pieza nueva (2026-11-18):** `importar()` pasa `planes.piezas.crear` por `asignarCampanas`
  (`importador/campana-de-pieza.js`): `campana_id` solo si, de las campañas del creador (JSON y base), exactamente una
  tiene período completo que incluye la fecha y ninguna está sin período; `avisos.piezas_asignadas` y
  `piezas_sin_campana` lo cuentan. Una pieza que ya está no se toca (`campana_id` sigue fuera de `columnas` en
  `tablas.js`). Como las nuevas traen `campana_id` y las actualizadas no, `escribir` agrupa el upsert por columnas: un
  lote de PostgREST pone en null las columnas que faltan en una fila (la base en memoria lo imita).

## Cómo probar

- **La base (migraciones, RLS, pgTAP) se prueba en local, sin Docker ni Actions:** `bash scripts/base-local.sh todo`
  (ver "Comandos" y `docs/supabase.md`, "Probar la base"). Una migración nueva o un pgTAP nuevo se prueba ahí antes
  del push; si la migración usa algo de Supabase que la imitación no tiene, se agrega a `supabase/tests/imitacion.sql`.
  La CI con el Supabase de verdad sigue confirmando (y es la única que corre el hook de registro, los advisors y la API).
- **Desde S18 los E2E necesitan el Supabase local** (Docker): `supabase start` + `seed.sql` (usuarios de prueba por rol
  con contraseña sintética) + el fixture sintético del importador, y el build armado con la URL y la publishable key
  de ese stack. Los pasos están en `docs/supabase.md`, "Los E2E de la app". Sin Docker, corren en la CI (`ci.yml`, en
  cada PR): push y `gh run watch`.
- **Sesiones:** el `globalSetup` entra una vez por rol (`equipo`, `admin`, `sinacceso` y `actividad`, un `equipo` que
  solo usa el test de Auditoría de S20) y `abrirRadar(page, {rol})`
  deja esa sesión en localStorage (`radar-sesion`) antes de abrir; por defecto, `equipo`. `ponerSesion(page, rol)` hace
  solo eso, para tests que abren la página a su manera. `leerBase(ruta, {rol})` (en `sesiones.mjs`) lee la base por
  la Data API sin pasar por la app; `escribirBase(ruta, {rol, metodo, cuerpo})` escribe (para probar la RLS) e
  `idDe(rol)` da el `auth.uid()` de esa sesión. Los datos son sintéticos: los tests miden contra la base, no contra el JSON.
  **S81:** hay un quinto usuario, `equipo2` (otro `equipo`), y un `equipo` solo ve las campañas y propuestas que creó o
  donde es responsable: un test en que un rol crea y otro mira deja antes al segundo a cargo con
  `asignar({campana_id | propuesta_id}, rol, {por})` (`sesiones.mjs`), y eso le llega en vivo como "Te asignaron a «X»".
- **La base es compartida (S19):** todos los tests de una corrida escriben en el mismo Supabase local, en paralelo. Lo
  que se crea (altas, campañas, propuestas) lleva un nombre único por corrida, y lo que se edita es una persona del seed
  que ningún otro test toca (por usuario, `sintetica_NN`). Antes de recargar o de leer la base, esperar a que termine el
  guardado: `await enRadar(page, () => guardadosPendientes())` (o `scGuardarYa()` para el guardado automático de la
  propuesta abierta). Para contar personas contra la base, contar las `origen=eq.import`: las altas de otros tests
  entran mientras tanto.
- **`config_equipo` es una sola fila (S20):** un test que guarda la configuración para ver qué pasa en la pantalla usa
  `configSinGuardar(page)` (`radar.mjs`), que contesta el guardado sin tocar la base; el que sí la guarda cambia un valor
  que nadie más mira, la deja como estaba y corre al final, solo (proyecto `config-compartida` de
  `pruebas/proyectos-e2e.mjs`). La actividad se cuenta contra lo que había antes del test, y la cola se manda
  con `await enRadar(page, () => vaciarActividad())`.
- **2 workers en la CI (mejoras, 2026-11-18):** `workers` y los proyectos viven en `pruebas/proyectos-e2e.mjs`
  (`playwright.config.mjs` los importa; `scripts/proyectos-e2e.test.js` los revisa sin navegador). Por qué 2: los
  runners de repos privados tienen 2 vCPU y Playwright, sin fijarlo, usaba 1 (341 tests en 7,8 min pagados por
  minuto); no 3, porque en esas 2 vCPU también corre el Supabase en Docker. Fuera de la CI queda el valor por defecto.
  Los specs con **umbral de tiempo** (S9: 500 y 1.500 ms; S41: 50 ms por tecla) corren aparte, solos (proyecto
  `tiempos`, `workers: 1`, detrás de `chromium`), y la cadena sigue `tiempos` → `config-compartida` →
  `segundo-factor`. Sin `retries`: un choque entre tests en paralelo tiene que verse. Si un test se vuelve
  intermitente por el paralelo, se marca con `test.describe.configure({ mode: 'serial' })` o se mueve a un proyecto
  de la cadena; **nunca se relaja el umbral**. Un spec nuevo con umbral de tiempo va a `TIEMPOS` de ese archivo.
  Medición pendiente (Actions estaba sin cuota): 3 corridas de `ci.yml` y comparar `passed (` con los 7,8 min; si
  baja menos del 20 % o aparece un choque que no se arregla así, volver a 1 en `workersE2E` (y en su test).

- Abrir localmente: `npm run dev`, con `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en `.env` (sin ellas la
  app muestra "El Radar no está bien instalado"). Para mirar el build tal como se publica: `npm run build && npm run preview`
  (con las cabeceras de producción, CSP incluida).
- **La CSP (S22):** `pruebas/s22-csp.spec.mjs` no usa el puente. Levanta su propio `vite preview` del build de
  producción (`dist/`) con la CSP en modo enforce y recorre la app con clics, mirando el evento
  `securitypolicyviolation`. Desde S71 pasa también con un `dist/` armado con `VITE_TURNSTILE_SITE_KEY` (usa el
  Turnstile falso `simularTurnstile` de `radar.mjs`). `pruebas/s71-captcha-login.spec.mjs` prueba los dos modos: sin
  la clave (el `dist/` de la CI: sin Cloudflare en el build ni en la CSP), y con la clave de prueba de Cloudflare en
  un build propio que arma en una carpeta temporal. El Supabase local no tiene el CAPTCHA encendido: se prueba que el
  token viaja, no que Auth lo exija.
- Para saltarte la intro de ~5 s: en la consola del navegador, `localStorage.setItem('radar_intro_modo','nunca')`.
- Tests automáticos: `npm test`, con Playwright sobre Chromium headless. Primero arma `dist/` y `dist-test/`;
  después Playwright levanta `vite preview --mode test` (que sirve `dist-test/`) en `$CONDUCTOR_PORT+1`, o en un
  puerto libre fuera de Conductor. `testDir` es `pruebas/` y los helpers compartidos viven en `pruebas/radar.mjs`.
  Si `dist-test/` falta o es más viejo que `src/` o `index.html`, Playwright se niega a correr: usa `npm test`.
- Sin trazas, capturas ni videos (`trace`, `screenshot` y `video` en `'off'`): pueden mostrar datos personales.
- **Selector de "Home pintado":** `#hKpis .hk` — son las tarjetas de KPI que `pintarHome()` (`vistas/home.js`) llena en
  `$('hKpis').innerHTML`. `abrirRadar(page)` espera ese selector antes de devolver el control, así que
  cualquier test que empiece con `await abrirRadar(page)` ya tiene el Home cargado y pintado.
- **Puente de pruebas:** `P`, `tramoDe`, etc. son variables de los módulos del Radar y no se ven desde
  `page.evaluate`. La última línea de `main.js` es
  `if (import.meta.env.MODE === 'test') window.__radar = src => eval(src);`. Solo existe en el build de
  test (`vite build --mode test`): en producción la condición es falsa al armar y la línea desaparece, y un
  test revisa que `dist/index.html` no traiga `__radar` ni `eval(`. Como es un eval directo dentro del mismo
  módulo, ve todas sus variables y lo que importa. Para que lleguen con su nombre el build no minifica, y como el
  bundler reescribe los nombres de los imports, `estado.js` copia el JSON a su propia `const D`.
- **Lo de `estado.js`, `vistas/`, `calculo/` y `ui/` también se ve** (`P`, `abrir`, `tramoDe`, `logStats`, `esc`…):
  el bundler junta todos los módulos en uno y deja cada cosa con el nombre con que se declaró. Si un nombre choca,
  Rolldown conserva el que `main.js` (el módulo con el eval) declara o importa, y renombra el otro (`fitER$1`,
  `irA$1`). Por eso un import con `as` no llega al puente con el nombre nuevo: el eval solo ve el nombre original.
- En los tests usa siempre el helper `enRadar(page, fn, ...args)`: serializa `fn` y la ejecuta dentro
  del módulo del Radar. Por ejemplo, `await enRadar(page, () => P.length)` o
  `await enRadar(page, (v) => erPercentil(v), 0.05)`. `fn` no puede usar variables del test por
  cierre: pásalas como `args`, que deben ser serializables a JSON.
- Si la página no trae el puente (por ejemplo, el build de producción), `abrirRadar` falla con un error
  explícito. Nunca debe fallar en silencio.
- **Tests sin internet:** `abrirRadar` corta con `page.route` toda petición fuera de `localhost`/`127.0.0.1`.
  Desde el 2026-11-18 las fuentes salen del propio sitio (`src/estilos/fuentes.css`): ningún dominio externo es
  esperado. Cualquiera se bloquea y se anota en los errores que devuelve, así que el test que exige `errores == []` falla.
- El objeto `D` es el mismo que el código modifica. Si un test necesita el valor original, léelo de la base con
  `leerBase` desde Node y compáralo adentro de la página sin sacarlo (ver la huella SHA-256 del test 3.4 en
  `s3-alta-y-editor.spec.mjs`).
- **El puente y las vistas que cargan aparte (S46):** en producción Kal.AI, Estadística, Audiencia, Reportes, Más y
  Eficiencia van en sus propios archivos y el eval de `main.js` no las vería. En el build de test, `vite.config.js`
  cambia `vistas/cargadores.js` por `cargadores-test.js`, que las importa de forma estática: quedan en el archivo de
  `main.js` con su nombre (`pintarEst`, `aInforme`, `repCartera`, `PREG`…) y, al final del arranque, `main.js` las
  carga y monta todas (`VISTAS_PEREZOSAS.forEach(cargarVista)`), así que después de `abrirRadar` están listas como
  antes. Por eso no van en el `void [...]` del final: `main.js` no las importa. Lo que de verdad se carga aparte se
  prueba contra `dist/` (`pruebas/s46-cargar-por-vista.spec.mjs`, como la CSP).
- **El puente con dos archivos (S18):** `arranque.js` y lo que comparte con el Radar (`datos/`, `calculo/personas.js`)
  quedan en el archivo de entrada; `main.js` con todo lo demás, en el suyo. El eval de `main.js` sigue viendo esos
  nombres porque el archivo del Radar los importa con su nombre (`import { tramoDe } from "./index-….js"`). No
  importes desde `arranque.js` cosas de `ui/` o `vistas/`.
- **`abrirRadar` no borra `localStorage`:** cada test arranca con un contexto nuevo, así que ya está
  vacío, y lo que el test guarde sobrevive a `page.reload()` (lo necesitan los tests de configuración y de
  preferencias). Lo único que fija es `radar_intro_modo = 'nunca'` y, desde S60, `radar_diseno_clasico = '1'` (A), cada uno
  solo si el test no le dio otro valor antes. Un test que abre con `ponerSesion` + `page.goto` sin fijar
  `radar_diseno_clasico` corre en B, la versión por defecto. Desde el 2026-11-16 esa clave solo cuenta en el build de
  pruebas (`dist-test/`): contra `dist/` (los specs que levantan su `vite preview`, como s22, s39.4, s46 y s60) todo
  corre en B.
- **Recargar en B (S45):** B abre con la copia local y la carga real llega detrás. Un test en B que recarga para
  leer lo que guardó usa `recargarAlDia(page)` (`radar.mjs`), que espera a que se vaya el aviso "actualizando…".
- **Navegar con algo por guardar:** en B, el `beforeunload` de `ui/guardado.js` pide confirmar mientras algo se guarda
  o Scouting tiene su autoguardado programado. Playwright (1.64) acepta solo ese aviso cuando el test no tiene oyente de
  `dialog`, y la recarga corta el guardado; con un `page.on`/`page.once`/`waitForEvent('dialog')` activo que no lo
  acepta, `reload()` se queda esperando hasta el tope. Antes de `reload`/`goto` tras editar, `esperarGuardados(page)`
  (`radar.mjs`: `scGuardarYa()` + `guardadosPendientes()`, sin timers); `recargarAlDia` ya lo hace. Un test que prueba
  justo la salida con algo pendiente maneja el diálogo explícito y revisa `type() === 'beforeunload'` (E4b en
  `guardados-que-no-se-pierden.spec.mjs`). Nunca un oyente global que acepte todo.
- **Ejemplo de test nuevo**, combinando `abrirRadar` y `enRadar` (así escriben sus tests S1–S12):

  ```js
  import { test, expect } from '@playwright/test';
  import { abrirRadar, enRadar } from './radar.mjs';

  test('tramoDe clasifica por seguidores', async ({ page }) => {
    const errores = await abrirRadar(page);
    const tramo = await enRadar(page, (seg) => tramoDe(seg), 50000);
    expect(tramo).toBe('Micro');
    expect(errores).toEqual([]);
  });
  ```

## Flujo de trabajo

- **Antes de lanzar o empezar un slice:** `bash scripts/prerrequisitos.sh` muestra qué slices están HECHOS, LISTOS o
  BLOQUEADOS, siempre contra `origin/main`. Con un slice, por ejemplo `bash scripts/prerrequisitos.sh S12`, es el
  **paso 0 obligatorio** de cada agente. Si no dice `LISTO`, el agente se detiene y lo reporta: no implementa, no
  inventa la base de otro slice y no crea docs.
- Cada workspace de Conductor se crea desde `origin/main` actualizado, un slice por workspace. Los docs deben estar
  en `main` **antes** de lanzar el slice.
- Ningún slice crea ni edita el PRD ni docs de otros slices. Solo puede agregar "Notas de ejecución" al final de su
  propio doc.
- Una rama y un PR por slice (`docs/slices/`). Nada directo a `main`, salvo los docs del plan.
- Commits de un solo propósito: un arreglo de bug no se mezcla con reordenar código.
- Por cada bug: primero un test que falle mostrando el bug, después el arreglo, y el test pasa.
- Antes de abrir el PR: `npm test`, `npm run lint` y `npx vitest run` en verde, y la consola del navegador sin
  errores al recorrer las 8 vistas. La CI (`.github/workflows/ci.yml`) corre lo mismo en cada PR y en `main`, y
  tiene que quedar en verde para mergear.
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
  un PR contra `v5`; `scripts/prerrequisitos.sh` evalúa S83–S102 contra `origin/v5`. Antes: `docs/PRD-v3-tipo-lefty.md` (S53–S59, lo que faltaba frente a Lefty), `docs/PRD-v2-1-opcion-b.md` (S40–S52, mejoras de B) y `docs/PRD-v2-opcion-b.md`, con los slices S30–S39 (la v2 del Radar, solo en la versión B de la
  prueba A/B). Cerrados: fase 1 (`docs/PRD-correccion-bugs.md`, S0–S8) y fase 2
  (`docs/PRD-fase2-solido-seguro-supabase.md`, S9–S24).
- Desde S12 la estructura cambia (Vite, `src/`). Cada slice de la ola B actualiza este archivo.
- Los commits van como `von-raab <digital@vonraab.com>`, que es la configuración global de git.
- **Merge automático (S52):** un PR con la etiqueta `automerge` (`gh pr edit <n> --add-label automerge`) se mergea solo
  a `main` (`.github/workflows/merge-automatico.yml`) cuando no es draft, no tiene conflictos y en su último commit
  `ci`, `chequeos` (datos personales y detector de claves; antes eran los checks `datos-personales` y `secretos`) y,
  si corrió, `Migraciones, seed y RLS` (el único job de `supabase.yml`) están en verde, sin otro check pendiente
  ni en rojo. **Minutos de Actions (mejoras):** `supabase.yml` es un solo job con un solo `supabase start` y tres
  fases (A: seed comprobado, pgTAP, advisors y API sobre lo que deja start, sin `db reset`; B: importador desde
  `db reset --no-seed`; C: respaldo desde `db reset` + fixture). B y C corren aunque falle otra fase (`!cancelled()`)
  y dentro de cada fase cada paso espera al anterior (`steps.<id>.outcome == 'success'`); `scripts/workflows.test.js`
  fija eso y que cada check exigido por el merge automático exista como check de un job. El filtro del merge automático va en el `if` del job (un job saltado
  no se cobra): `workflow_run` solo en verde, fuera de `main` y desde `pull_request` o `push`; `check_suite` solo en
  verde, fuera de `main`, con un PR y que no sea de Dependabot. Dependabot propone una vez al mes y agrupado. Un agente le pone la etiqueta solo si el usuario se lo pide. Para frenarlo:
  sacar la etiqueta o pasar a draft. **S75:** un PR que toca `supabase/migrations/` o `supabase/functions/` además
  necesita la etiqueta `migraciones-aplicadas` (la pone quien aplicó `db push` y desplegó la función; sin ella el
  workflow comenta una vez qué hacer), y después de mergear el workflow pide `CI` y `supabase` en `main` con
  `gh workflow run` (`ci.yml` tiene `workflow_dispatch`; `actions: write` solo en ese job). Detalle en `docs/operacion.md`.
- **Operación (S49–S51):** `supabase-sin-pausas.yml` (lunes), `respaldo-semanal.yml` (domingo, cifrado) y
  `vigilancia-produccion.yml` (diaria; abre un issue `vigia` si producción falla). Los secretos que necesitan y cómo
  correrlos a mano: `docs/operacion.md`. La vigía es `pruebas/vigia/` con su propio config: `playwright.config.mjs`
  la ignora, no la corre `npm test`. Su lógica está en `scripts/vigia.js`. **Desde la salida v4** recorre
  `VISTAS_VIGIA` (Creadores, Campañas, Clientes, Scouting y Home): el usuario vigía es `equipo` y desde S79 no ve
  Estadística ni Reportes; `scripts/vigia.test.js` revisa con `calculo/permisos.js` que el equipo vea cada una. **S75:** si la pantalla de entrar muestra
  el CAPTCHA (`#accCaptcha`), no entra: revisa la página sin sesión y la API (`comprobarApi`), deja `captcha: true` y la
  `::notice` "CAPTCHA activo: la vigía no entra con sesión" (`vigia.js aviso`); `vigia.js errores` ante `captcha_failed`
  se salta en verde. **Mejoras (operacion-4):** antes de entrar, sin sesión (también con el CAPTCHA), abre
  `PAGINAS_SIN_SESION`: `/p/lista/<TOKEN_INVENTADO>` tiene que decir "Enlace no válido" (`#pub[data-estado="no_valido"]`;
  `esEscritura` deja pasar el POST a la RPC `enlace_publico_estado`, que solo lee) y `/manual.html` tiene que mostrar
  `#manual h2`; `vigia.test.js` ata el título a `src/publico/estados.js` y el selector a `scripts/manual.js`. El issue
  dice "encontró problemas en producción" (ya no "en la versión B"). Runbook §7: la vigía aún no tuvo una corrida verde
  real (la primera va a mano) y el monitor externo gratuito (UptimeRobot o Better Stack).
- **Operación sin mentiras (S69):** sin un secreto o variable, esos workflows terminan en **rojo** (`::error`, exit
  1), nunca en verde con un aviso. Sin-pausas corre lunes y jueves. El respaldo es `scripts/respaldo.sh`
  (`volcar` con `--schema=auth`, `verificar`, `contar`) y se restaura con `scripts/restaurar-respaldo.sh`; el job
  `supabase.yml` (fase C, "Respaldo y restauración") prueba los dos contra el Supabase local en cada cambio. La vigía cuenta
  `errores_cliente` de 24 h con la RPC `errores_recientes()` (solo un número, para miembros) y avisa con más de 20;
  `pg_cron` borra los de más de 90 días. `scripts/workflows.test.js` fija todo eso; antes de tocar un workflow,
  `actionlint`. Todas las actions van por SHA.
- **Respaldo con rol propio (mejoras):** `SUPABASE_DB_URL` debe usar el rol `respaldo` (`create role respaldo with
  login bypassrls; grant pg_read_all_data to respaldo;`, usuario `respaldo.<ref>` en el Session pooler), no `postgres`.
  Lo crea el usuario a mano (no hay migración: la clave no va al repo; se pone con `\password respaldo`). Solo lee, pero
  lee todo (datos personales y sesiones): no baja la exposición de lectura. Restaurar sigue con `postgres`. El pgTAP
  `20_rol_respaldo` prueba ese mismo rol (sin `bypassrls`, pg_dump falla con 42501) y `workflows.test.js` que
  `docs/operacion.md` ("Un rol propio para el respaldo") y el anexo B del runbook digan lo mismo.
- **Detector de claves (S78):** el job `chequeos` de `ci.yml` (antes `secretos`), después de `chequeo-datos.js`, corre gitleaks (binario oficial fijado por versión y
  SHA-256, no `gitleaks-action`) con `.gitleaks.toml`: reglas por defecto + seis propias: `sb_secret_`,
  `sb_publishable_` (20+ caracteres), el token `sbp_` de la cuenta, URLs de Postgres con contraseña, los secretos
  propios del Radar con su valor (`RESPALDO_CLAVE`, `VIGIA_CLAVE`, `VERCEL_BYPASS`, `x-vercel-protection-bypass`;
  la regla genérica no los ve porque no son nombres en inglés) y un JWT pegado en una URL. Revisa el árbol y los
  commits del PR (o del push a `main`), con `--redact -v` (regla, archivo, línea y commit en el log, sin el valor) y
  sin artefactos; si el rango de commits no se resuelve, falla. Un valor inventado en un test lleva `gitleaks:allow`
  en esa línea: el escaneo de commits ignora un hallazgo viejo cuya línea sigue igual en el árbol final con ese
  comentario (si la línea cambió, hay que meter el comentario en el commit original). Las claves de prueba cortas
  (`sb_secret_FALSA_01`) no las marcan las reglas propias. En tests que necesiten una clave con el formato real,
  ármala por partes (`'sb_' + 'secret_' + …`), como `scripts/workflows.test.js`, que también prueba cada regla con su
  entropía y sus excepciones. Un PR cuya CI corrió con un `ci.yml` anterior no tiene el check `chequeos` y un Re-run no lo agrega:
  necesita un push nuevo. El escaneo completo de la historia (`gitleaks git . --config .gitleaks.toml`, ~10 min) da 0:
  las cinco claves de prueba viejas van en `.gitleaksignore` por huella exacta (commit:archivo:regla:línea), nunca por
  regex. Si salta: `docs/operacion.md`, "Detector de claves". **Logins fallidos:** no hay alerta
  (Supabase no los anota en `auth.audit_log_entries`); se miran a mano, runbook §7.
- Los fixtures de tests son **sintéticos**: nunca copies datos reales a `pruebas/`, `supabase/seed.sql` ni al importador.

## Publicar

El repo es la fuente. Desde S18 el destino es **Vercel** (con login); el artifact quedó congelado y no se republica.
Antes de mergear S18 o publicar, el proyecto de Supabase y Vercel tienen que estar configurados (`docs/supabase.md`).
Las cabeceras, la CSP y lo que hace quien administra Vercel, Supabase y GitHub (variables, URLs de Auth, abrir
producción, protección de `main`) están en `docs/despliegue.md` (S22). Lo de abajo describe cómo era hasta S17:

- **Vercel** despliega solo desde `main` (y un preview por PR): corre `npm run build` y sirve `dist/`
  (`buildCommand` y `outputDirectory` en `vercel.json`). Un commit que solo toca `docs/` o `*.md` no despliega, salvo `docs/manual-del-radar.md` (S75: de ahí sale `/manual.html`).
- **El artifact**, lo que ve el equipo: después de mergear a `main`, `npm run build` y se publica
  **`dist/index.html`** (no el `index.html` de la raíz, que es solo el esqueleto) en la misma URL del artifact,
  desde Claude Code, con la herramienta Artifact y esa URL. El servicio de artifacts le agrega su propio
  esqueleto; las reglas base de ese esqueleto ya vienen en `radar.css`, así que se ve igual en los dos lados.
  Quien publica revisa antes que la versión del artifact no tenga cambios que falten en el repo.
