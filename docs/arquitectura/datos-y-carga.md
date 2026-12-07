# Datos y carga

`src/datos/` es **la única capa que habla con Supabase (S18)**. Acá: el cliente y sus topes de tiempo, la carga
inicial, los contactos a pedido, la copia local, las fotos, la configuración del equipo, la actividad y los errores.
Lo que guarda el trabajo del equipo (`trabajo.js`) y los cambios en vivo: [vivo-y-guardado.md](vivo-y-guardado.md).
La forma de la base para el typecheck (`tipos-de-la-base.js`, generado): [reglas-del-codigo.md](reglas-del-codigo.md),
"El typecheck de la capa de datos".

## El cliente (`datos/cliente.js`)

- El único que importa supabase-js (con `cliente-auth-publico.js`, el cliente anónimo con Auth de crear-clave, S80); lo
  exige ESLint. Solo la publishable key.
- **Su fetch global (`conTopeYKeepalive`) corta cada pedido sin respuesta** con un AbortController propio abortado sin
  motivo. Sale como AbortError: postgrest-js no lo reintenta y `traducir()` de `pedir.js` lo toma como 'red' ("Sin
  conexión: no se guardó…").

- Los topes:
  - GET, HEAD y PATCH de la Data API, y los POST chicos a `/rpc`: 20 s (`TOPE_CORTO_MS`);
  - Storage, `/functions/v1` y las demás escrituras de la Data API (POST a una tabla, DELETE, un POST de más de
    ~50 KB): 60 s (`TOPE_LARGO_MS`);
  - Auth, la actividad y los errores (keepalive): sin tope.

- **S106 (R10): el tope cubre también el cuerpo.** fetch se resuelve con las cabeceras; la respuesta lleva el cuerpo por
  un `TransformStream` que suelta el reloj al terminar (`soltarAlTerminar`). Si el reloj salta antes, aborta la señal
  propia y la lectura del cuerpo falla con un AbortError. Una respuesta sin cuerpo (204, HEAD) lo suelta al llegar.
- **S106 (R8): nada sale como anónimo habiendo sesión guardada.** Si la renovación del token falló con un error
  reintentable y el token venció, supabase-js manda el pedido con la clave publicable en `Authorization`. Un pedido así
  a `/rest/v1` o `/storage/v1` (la actividad y los errores van aparte, con keepalive) no sale: se rechaza con un error
  `SesionSinRenovar` (`MSJ_SESION_SIN_RENOVAR` de `calculo/red.js`), que es falta de red: se puede reintentar y avisa al
  cerrar la pestaña. Antes la base lo rechazaba como permiso (definitivo) y el cambio se perdía.
- **S106 (R1): `sondearBase()`** pregunta `/auth/v1/health` con la clave publicable y un tope de 5 s (`TOPE_SONDA_MS`):
  `'sin-respuesta'` si no llega o contesta un 5xx (540: proyecto en pausa), si no `'responde'`. La usa `conSonda` de
  `cargar.js` (abajo).
- **S106 (R2): qué es falta de red** lo dice `esFallaDeRed` de `calculo/red.js`, en la carga (`errorDeCarga`), los
  guardados (`traducir` de `pedir.js`, que recibe además el `status` de la respuesta) y la configuración
  (`config.js`): status 0 sin código de Postgres, un `TypeError` o `AbortError`, y los textos "Failed to fetch",
  "NetworkError", "Load failed" (Safari) y "network connection was lost".

- La señal del pedido (la carga, con sus 15 s sin avanzar) aborta la propia con un listener, sin `AbortSignal.any`.
- **Ojo en los E2E con `page.clock`:** es un setTimeout de la página; adelantar más de 20 s con un pedido en vuelo lo
  corta.
- Tests: `datos/cliente.test.js` y, con el supabase-js real, `datos/topes.test.js`.
- Lo de la sesión (`almacenSesion`, `clienteDesechable`, `olvidarSesion`…): [acceso-y-sesion.md](acceso-y-sesion.md).
- supabase-js de mentira para los tests: `src/datos/consulta-falsa.js`.

## El cliente de las páginas públicas (`datos/cliente-publico.js`)

- `rpcPublica(nombre, args)` de las páginas de /p/ **sin supabase-js**: un POST a `/rest/v1/rpc/<nombre>` con fetch
  (`apikey` y `Authorization: Bearer` con la publishable key).
- Tope de 15 s (`TOPE_RPC_MS`, AbortController propio), sin reintentos (las RPC de escritura no son idempotentes).
- Red caída, tope, 5xx o un cuerpo que no es JSON → `Error('la base no respondió')` con `codigo` null; los códigos de
  S77 llegan en `codigo` por `codigoError`.
- Por qué sin supabase-js: pesaba 155 KB en gzip, el 88 % del JS de /p/lista.
- Test: `datos/cliente-publico.test.js`, con fetch simulado.

## La carga (`datos/cargar.js`)

- Todas las tablas paginadas, todo o nada, con un tope de **15 s sin avanzar** (S113, CAR-4a; `CARGA_TIMEOUT_MS`): el
  reloj se reinicia cada vez que termina un pedido de la carga (el mismo momento en que avisa `alProgreso`). Antes eran
  15 s para la carga entera y, con mala señal, se rendía casi lista. Sin tope total: cada pedido trae el suyo de 20 s
  (`TOPE_CORTO_MS`). El mensaje no cambió ("La base tardó más de 15 segundos en responder."). Test con reloj falso en
  `datos/cargar.test.js`.
- **Las páginas de cada tabla van en paralelo:** la primera trae el total (count=exact) y las demás salen juntas, de a 6
  por tabla (`PAGINAS_A_LA_VEZ`). Con 6.504 filas son 2 idas y vueltas a Supabase en vez de 7.
- Cada página después de la primera empieza en la última fila de la anterior y tiene que empezar justo con ella
  (`desdesDePaginas`, `juntarPaginas` y `claveDeOrden` de `calculo/carga.js`).
  - Si entró o salió una fila antes de un corte mientras se pedían (se repetiría una o se perdería otra), la tabla se
    vuelve a leer, hasta 3 veces (`INTENTOS`; después queda la última lectura sin repetidas).
  - Si la última página llega llena se sigue pidiendo.
  - El progreso es filas recibidas sobre el total (sube si entraron filas).
- La relectura de S47 (`leerTablas`) lee igual y, si una tabla falla, corta las demás.
- **`despachos` solo con `cargarFilas({despachos: true})`** (sin eso no se pide y llega vacía). Lo decide `arranque.js`
  con `cargaDespachos` de `calculo/permisos.js`: solo un admin. **Nunca con `telefono`** (no se muestra en ninguna
  parte; el RUT sí, por `rut_malos`). `despachos.fecha` sí va (Mi día).
- **`ediciones` sin los campos sensibles** (S112, SEG-1): `campo=not.in.(CAMPOS_PERSONALES)`. La base ya los rechaza
  (check `ediciones_sin_contacto`); el filtro es por si quedara alguna fila de antes. Lo demás de `ediciones` baja
  entero (el historial; la vigente de cada campo es la última).
- Tablas opcionales (si no existen llegan vacías, `faltaLaTabla`): `responsables`, `piezas_plan`, `recordatorios`,
  `favoritos`, `avisos`. Qué tabla queda en `T`: `T.responsables`, `T.plan`, `T.recordatorios`, `T.favoritos`,
  `T.avisos`.
- El mensaje de falla sale de `errorDeCarga` de `calculo/carga.js`: sin red en el aparato, "Revisa tu conexión"; con red
  y Supabase sin contestar o con 5xx, "El Radar no está respondiendo… (puede que la base esté en pausa)".
- **S106 (R1): `conSonda(error)`.** Ante 'tiempo' o 'red' con `navigator.onLine === true` (`pideSonda`), espera
  `sondearBase()` (hasta 5 s) y, si la base tampoco responde, cambia el error por `MSJ_SIN_RESPUESTA` (`trasSonda`). La
  usan `cargarFilas` y el arranque (`fallaAcceso`).
- Test con el supabase-js real y una base de mentira con latencia: `datos/cargar.test.js`.

## Contactos a pedido

- **De `contactos` la carga trae solo `persona_id, tarifa, ficha_envio, tiene_email`** de las filas con `tarifa` o con
  algo corregido (`or=(tarifa.not.is.null,ficha_envio.not.is.null)`): un pedido chico; la fila entera trae RUT,
  teléfono, dirección y correo, y en producción eran 6.504 filas, 7 páginas y 1,29 MB.
- **Desde S119 la Data API no da el resto de la tabla** (grant por columna: `persona_id`, `tarifa` y las fechas, y desde
  el 2026-12-03 las dos banderas que la base calcula de lo corregido: `null` mientras nadie corrigió nada, y ahí manda
  la de la planilla).
- La fila completa de un creador la lee `contactos.js` (`leerContactos(ids)`: la RPC `contacto_de` con los ids de la
  persona; los de una fundida, juntos) al abrir su ficha o su editor. La base anota la lectura (Auditoría). Los
  creadores de las campañas que la persona ve no tienen tope (un admin, nunca); fuera de ellas, pasadas 2000 personas
  distintas en la última hora, contesta VR016: la ficha dice "Por seguridad, los contactos de creadores fuera de tus
  campañas quedaron en pausa…" (qué pasó, que se reanuda solo y "si no fuiste tú, avisa a un admin") con
  **Reintentar** (estado 'tope').
  - `memoria.js` la anota (`anotarContactos`, `contactoLeido`; queda en las filas en memoria sin avisar a la copia, y
    `fijarFilas` la vuelve a juntar con cada carga nueva).
  - `estado.js` la pone en las personas que la usan sin rearmar a nadie (`ponerContactos`, con `contactoDe` de
    `adaptador.js`, lo mismo que arma la carga; con algo editado, en `_orig`).
  - `vistas/alta-editor/ediciones.js` lo orquesta: `pedirContacto(id)` (un pedido compartido si se pide dos veces,
    después `aplicarEdit`) y `estadoContacto(p)` ('listo', 'cargando', 'error' o
    'tope').
- La ficha lo pide cada vez que se abre (y repinta solo su sección Contacto, `#fcontacto`, si algo cambió); el editor,
  si falta, con "Buscando lo que tiene la base…" en el "en la base:" de teléfono, mail, RUT y dirección.
- Auditoría y Kal.AI ("¿Qué me falta para poder despachar?") cuentan teléfono, RUT y dirección con `contarConDato`
  (RPC `contar_con_dato`, sin filas; lo editado por el equipo se suma una vez con `editadosCon` de
  `calculo/contacto.js`). Auditoría también muestra los **contactos vistos** de una persona por día
  (`leerContactosVistos`, RPC `contactos_vistos`, solo admin; el registro se borra a los 90 días).
- El alta no pide de vuelta la fila (S119: sin grant de esas columnas); lo escrito es la fila completa y queda
  leída. La búsqueda de invitados no mira `nombre_ficha`.
- **El editor corrige RUT, teléfono, correo y dirección en `contactos`** (S112, SEG-1), con `guardarContacto` de
  `datos/trabajo.js` (en `trabajo-creadores.js`, junto a `guardarEdiciones`; RPC `guardar_contacto`): devuelve la fila
  (queda leída, `anotarContactos`) y lo de antes, para Deshacer. Nunca como fila de `ediciones`. Detalle en
  [creadores-y-scouting.md](creadores-y-scouting.md), "El alta y el editor"; quién puede, en
  [permisos-y-roles.md](permisos-y-roles.md).
- No hay cambios en vivo de `contactos`: cada apertura de la ficha relee la fila.
- Despacho (`vistas/mas/despacho.js`) lee `M.despachos` al pintar y rearma sus filtros si cambiaron: un admin que
  abre con la copia local los recibe con la carga de fondo.

## De filas a personas

- `adaptador.js`: filas → el `{meta, personas, trabajo, config}` de siempre, puro y con test. La columna `responsable`
  de `campana_creadores` queda como `h.resp`.
- `memoria.js`: donde quedan los datos y quién entró hasta que `estado.js` los toma; `anotarFilas`/`quitarFilas` dejan
  las filas al día tras un guardado; `actualizarDatos` pasa una carga nueva.

## La copia local (`datos/cache.js`, S45)

- La copia de la última carga en IndexedDB nativo: `leerCopia`, `guardarCopia`, `descartarCopia`, `borrarCopia`, sin
  lanzar nunca.
- La arma y la revisa `calculo/cache.js`: sin `contactos`, `despachos` ni ediciones de `CAMPOS_PERSONALES` (RUT,
  teléfono, dirección, correo, envío, agente y la foto vieja; la misma lista que `private.campos_sensibles()` de la
  base, y `cache.test.js` las compara), con `user_id` y versión de esquema (`ESQUEMA_COPIA`), de menos de 7 días.
  Una copia con otro `ESQUEMA_COPIA` se descarta.
- Sin `avisos` (`TABLAS_FUERA`).
- `arranque.js` abre con ella (sin marcar nada de contactos: la ficha pide la fila de la persona al abrirse, haya copia
  o no), carga detrás con `cargarFilas` y se la pasa al Radar con `actualizarDatos` de `memoria.js`; `main.js` la toma
  con `reemplazarDatos` de `estado.js` (todo por dentro, mismos objetos) y repinta.
- Se borra al salir, con la sesión vencida y sin acceso.
- **S106 (R9): se reescribe como mucho cada 60 s.** Con el Radar abierto, `vistas/vivo.js` la deja al día después de
  cada guardado propio y cada cambio en vivo con `crearCopiaEspaciada` de `calculo/cache.js` (`COPIA_CADA_MS`): el
  primer cambio pendiente programa una escritura a los 60 s, que corre con `requestIdleCallback` (respaldo
  `setTimeout`); al ocultar la pestaña (`visibilitychange` 'hidden') o en `pagehide`, lo pendiente se escribe al tiro.
  Antes era 1 s después de cada cambio, y el clon de ~6 MB de IndexedDB trababa la escritura.
- Cada tabla nueva que va a la copia sube `ESQUEMA_COPIA` (hoy 8; el historial de versiones está en
  `docs/historia/historia-por-slice.md`).
- Una tabla o RPC nueva va también a la base de mentira de la revisión visual
  (`scripts/revision-visual/base-falsa.mjs`): `base-falsa.test.js` falla si la carga o `src/` piden algo que ella no
  tiene ([pruebas.md](pruebas.md), "Revisión visual").

## Paginar (`datos/paginar.js`)

- `paginar(armar, mensaje)`: todas las filas de a 1.000. Lo usan Eficiencia, `leerActividad`, `leerErrores` y
  `leerPasos`.

## Configuración del equipo (`datos/config.js`, S20)

- `guardarConfig`: la fila única de `config_equipo` con la versión leída; solo admin.
- Ante 0 filas vuelve a leer la versión: si es la misma, nadie guardó y es la RLS (con "Exigir código" encendido, un
  admin sin `aal2` cuenta como equipo: "Para cambiar la configuración tienes que entrar con tu código…"); si cambió, el
  conflicto de siempre.
- `CFG`, las fórmulas, las noticias y la lista del equipo salen de `config_equipo` (`CONF`). Reglas:
  [reglas-del-codigo.md](reglas-del-codigo.md).

## Actividad (`datos/actividad.js`, S20)

- La cola de actividad: `registrar(tipo, {ids})`, envío en lote cada 30 s y al ocultar la pestaña, `vaciarActividad`,
  `actividadDeSesion`, `actividadTiempo`.
- Lo que lee Auditoría: `leerMiembros`, `leerActividad`.
- Solo ids y tipos, nunca textos (lo escrito en la búsqueda no sale).
- `eficiencia.js` (S33): lo que lee Eficiencia, solo admin: `leerActividadEquipo`, `leerCampanasCreadas`,
  `leerPropuestasCreadas`, `leerImportaciones`.

## Errores de la app (`datos/errores.js`, S48)

- `capturarErrores` engancha `error` y `unhandledrejection` lo primero de `arranque.js`.
- `activarErrores` empieza a mandar en lote a `errores_cliente` con sesión y membresía.
- `contextoErrores` (vista y versión, desde `main.js`), `vaciarErrores` y `leerErrores` para el panel de Eficiencia.
- Cada error se limpia con `calculo/errores.js`, máximo 20 distintos por sesión: `limpiarMensaje`, `limpiarArchivo`,
  `armarError`, `crearTope`, `agruparErrores`. Sin correos, RUT, teléfonos con separadores (S64), tokens base64url de 43
  caracteres (S64), números de 6+ dígitos ni parámetros de URL.
- `pg_cron` borra los de más de 90 días; la vigía los cuenta con `errores_recientes()`
  ([ci-y-operacion.md](ci-y-operacion.md)).

## Fotos (Storage, S21)

- `personas.foto` guarda la ruta (`personas/<id>.webp`) del bucket privado `fotos`; no van en base64.
- Las vistas pintan `imgFoto(p)` (`ui/fotos.js`: `<img data-foto loading="lazy">` sin `src`) y un observer pide las URLs
  firmadas de todo lo que aparece en una sola petición (`datos/fotos.js`, con caché en memoria); sin foto o si falla la
  carga quedan las iniciales.
- Subir y borrar: `subirFoto`/`borrarFoto` de `datos/trabajo.js` (en `trabajo-creadores.js`; reglas y rutas puras en
  `calculo/fotos.js`).
- La foto no va a `ediciones` ni a `localStorage`; las que traiga "Importar mis datos" en base64 suben solas a Storage.
