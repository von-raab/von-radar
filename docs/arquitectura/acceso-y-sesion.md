# Acceso y sesión

Entrar, el código de verificación (2FA), mantener la sesión, la inactividad, salir, el CAPTCHA y crear la contraseña
desde el correo. Las pantallas de B (Usuarios, Seguridad, Mi cuenta) están contadas en
`docs/historia/historia-por-slice.md` ("Segundo factor y sesiones (S76)", "Mantener mi sesión iniciada (S82)", "Claves
y sesiones (S65)", "Usuarios del admin en B (S59)", "Correo de bienvenida (S80)").

## La pantalla de acceso (`src/app/arranque.js`)

- Login con usuario o correo y contraseña; `detectSessionInUrl: false`.
- **Sin "¿Olvidaste tu contraseña?" que mande correos por su cuenta:** la nota dice "Pídele a un admin que te reenvíe el
  enlace", y el admin usa **Enviar enlace** en Usuarios.
- "No tienes acceso", la carga con progreso, error y "Reintentar", y "Salir".
- Quien no es miembro no pide nada más (S18).
- **Revisar el acceso con tope de tiempo:** `sesionActual`, `miMembresia`, `leerSeguridad` + `estadoCodigo` esperan cada
  paso como mucho `TOPE_ACCESO_MS` (15 s, `limitarTiempo` de `calculo/carga.js`, sin cancelar nada). El error sale de
  `errorDeAcceso`:
  - sin red: "Revisa tu conexión";
  - con red y la base en pausa, 5xx o sin respuesta: `MSJ_SIN_RESPUESTA`;
  - por tiempo: "La base tardó más de 15 segundos…";
  - solo el error propio de la base (un 403) dice `MSJ_ACCESO` ("No pudimos revisar tu acceso…").
  - S106 (R1): ante 'tiempo' o 'red' con el aparato en línea, `fallaAcceso` pasa por `conSonda` (`datos/cargar.js`):
    una sonda de 5 s a `/auth/v1/health`; si tampoco llega (o contesta 540), `MSJ_SIN_RESPUESTA`. Así, con la base en
    pausa, quien vuelve después de días lee "puede que la base esté en pausa" y no "tardó más de 15 segundos".
  - E2E: `pruebas/topes-de-tiempo.spec.mjs`.
- **El código (S76):** recién con la membresía lee `leerSeguridad()` (`datos/seguridad.js`) y `estadoCodigo()` en
  paralelo, arranca el vigía de inactividad y, antes de cargar, `pasoDeCodigo` decide si pedir el código (`#accCodigo`)
  o activarlo con QR (`#accActivar`, admin sin código con la exigencia encendida).

## Sesión en Auth (`src/datos/sesion.js`)

- Entrar, salir y `miMembresia`, que lanza con el `status` de la respuesta para que el arranque distinga la base en
  pausa.
- `sesionActual` le pregunta a Auth con `getUser` si la sesión sigue viva: una cerrada por un cambio de clave vuelve a
  pedir entrar; sin red no bota a nadie.
  - S106 (R1): si `getSession` no pudo renovar el token por la red (auth-js devuelve `{session: null, error:
    AuthRetryableFetchError}` durante su enfriamiento de 60 s), **lanza ese error** en vez de devolver null: el arranque
    muestra el error con "Reintentar" y no manda a Entrar con la sesión todavía guardada. Lo mismo después de
    confirmar el código (`conCodigoConfirmado` usa `sesionConTope`).
- `mensajeDe` (los errores de Auth al entrar o cambiar la clave), S106 (R1): status 0, 540 o `AuthRetryableFetchError`
  con el aparato en línea dice `MSJ_SIN_RESPUESTA` ("…puede que la base esté en pausa"); sin red, "Revisa tu conexión".
- `salir` no espera a Auth sin red y como mucho 3 s si no contesta. Si Auth no cerró la sesión la borra igual con
  `olvidarSesion` de `cliente.js` (de los dos almacenamientos) y avisa `SIGNED_OUT` a las otras pestañas: con el token
  vencido, supabase-js reintenta la renovación ~25 s sin borrar nada.
- `mandarPendiente([tareas])`: lo que `salirYRecargar` manda antes de salir (actividad y errores), con el mismo tope y
  sin intentarlo sin red. Test con el supabase-js real: `datos/salir.test.js`.
- `cambiarMiClave(actual, nueva)` verifica la actual con `signInWithPassword` **en `clienteDesechable()` de
  `cliente.js`** (sin persistencia, para no reemplazar la sesión aal2 de quien tiene código; esa sesión de verificación
  se cierra con `signOut({scope: 'local'})`) y usa `cambiarClave` con la sesión de siempre.

## Mantener mi sesión iniciada (S82)

- Lo puro en `src/calculo/sesion.js`: `mantenerDe` / `textoMantener` (la casilla, `CLAVE_MANTENER`), `diasSesion` /
  `validarDias` (1–90, 30), `inicioDeToken` (el `amr` del access token), `inicioSesion`, `vencioSesion`, `avisoVencida`
  y `crearAlmacenSesion` (el `storage` de supabase-js; los almacenamientos llegan por parámetro).
- Lo del navegador en `datos/cliente.js`: `almacenSesion`, `mantenerSesion`, `elegirMantener`, `inicioGuardado` /
  `anotarInicio` / `olvidarInicio`, `anotarSesionVencida` / `tomarAvisoVencida`.
- `datos/cliente.js` es una de las excepciones a `store` (dónde queda la sesión, la casilla y sus marcas; con
  `ui/store.js`, el único que toca `sessionStorage`): corre antes del login.

## La sesión se valida en la base (S118)

- El navegador cierra la sesión a los `sesion_dias` y tras la inactividad; la base no le cree al navegador:
  `private.es_miembro()` (y con ella `rol_actual()`, todas las políticas de miembros, Storage, Realtime y las RPC)
  exige que la sesión del JWT (`session_id`) siga en `auth.sessions`, sea de ese usuario, no haya pasado su
  `not_after` y no tenga más de `config_equipo.sesion_dias` días desde `created_at`, también sin "Mantener sesión".
- Por eso cerrar una sesión (Salir, eliminar a alguien, cambiarle la clave, "Cerrar mis otras sesiones", la limpieza
  diaria) corta la lectura **al tiro**, con el mismo JWT, y un refresh token robado deja de leer a los `sesion_dias`
  aunque se siga renovando. Sin columna ni pantalla nueva: el tope es el de Ajustes → Seguridad.
- Migración `20261202125914_sesion_en_la_base.sql`; pgTAP `47_sesion_en_la_base`. Los pgTAP entran con
  `pruebas.claims` / `pruebas.como_sub` (`supabase/tests/database/_como.psql`), que crean la sesión y ponen su
  `session_id`; un pgTAP que arma los claims a mano sin `session_id` no es miembro.

## Inactividad (`src/sesion/inactividad.js`, S76)

- Como `app/tema-y-barra.js`: lo usa `arranque.js` y toca `localStorage` acá con try/catch.
- `crearVigiaInactividad` / `vigiaInactividad`: marca `radar_ultima_actividad`, compartida entre pestañas, renovada con
  clic/tecla cada 15 s como mucho, revisando antes si venció (al despertar de una suspensión el primer clic cierra, no
  renueva); control cada minuto y al volver a la pestaña.
- `cambiarHorasInactividad`, `anotarCierrePorInactividad` / `tomarAvisoInactividad` (el aviso tras recargar).
- Lo puro en `calculo/inactividad.js`: `horasInactividad`, `vencioInactividad`, `validarHoras`, `AVISO_INACTIVIDAD`.

## Salir (`src/sesion/salida.js`)

- **"Salir" y el aviso SIGNED_OUT, juntos.** Como `inactividad.js`, lo usa `arranque.js` con las dependencias por
  parámetro.
- `crearSalida({salir, limpiar, radarAbierto, recargar})` → `salirYRecargar` (el botón, el cierre por inactividad de S76
  y la sesión vencida de S82: sale y recarga al terminar, pase lo que pase) y `alCerrarse` (lo que hace `alSalir`:
  suelta el canal en vivo y la copia local y, con el Radar abierto, recarga, para cuando la sesión se cierra en otra
  pestaña u otro aparato).
- **Mientras esta pestaña sale, el aviso no recarga** (`saliendo`): supabase-js (2.119 o más) con
  `signOut({scope: 'local'})` avisa SIGNED_OUT **antes** de pedir `/logout`; una recarga ahí cortaría el pedido y
  dejaría vivo el refresh token en Auth.
- Tests: `src/sesion/salida.test.js` y, con el supabase-js real, el último de `datos/salir.test.js`; E2E
  `pruebas/salir-cierra-en-auth.spec.mjs` (`/logout` demorado a propósito).

## CAPTCHA (`src/sesion/captcha.js`, S71)

- El widget de Cloudflare Turnstile: `crearCaptcha(contenedor, alCambiar)` → `token`, `estado`, `reiniciar`; el script
  con `render=explicit`, una vez, tope 20 s.
- Lo piden con `import()` la pantalla de acceso (`#accCaptcha`, al mostrar `accEntrar`) y "Cambiar mi contraseña"
  (`#mcCaptcha`), **solo si el build trae `VITE_TURNSTILE_SITE_KEY`**. Los dos lo piden con
  `crearVerificacion(contenedor, alError)` de `src/sesion/captcha-perezoso.js` (→ `preparar`, `verificacion`,
  `reiniciar`).
- La condición va escrita `import.meta.env.VITE_TURNSTILE_SITE_KEY ? () => import(…) : null` para que sin la clave Vite
  la vuelva falsa y el archivo ni entre al build.
- Qué falta y los textos: `calculo/captcha.js` (`captchaActivo`, `faltaCaptcha`, `opcionesCaptcha`,
  `CAPTCHA_SIN_CARGAR`).
- El token va en `options.captchaToken` de `signInWithPassword` (`entrar` y `cambiarMiClave`, que verifican la actual
  así: `updateUser({currentPassword})` solo se revisa si el proyecto tiene "Require current password") y es de un solo
  uso: se reinicia tras cada intento.
- Activarlo: `docs/despliegue.md`, paso 6. Cómo se prueba: [pruebas.md](pruebas.md), "La CSP".

## Crear la contraseña desde el correo (S80)

- `crear-clave.html` y `src/crear-clave/`: otra entrada, como `publico.html` (sin la app ni la sesión del equipo;
  `noindex`, `no-referrer`, la CSP de siempre).
- `/crear-clave?token_hash=…&type=invite\|recovery` cae ahí (`rewrites` de `vercel.json`; en dev y preview,
  `RUTA_CREAR_CLAVE` de `vite.config.js`).
- `src/crear-clave/main.js` pinta; lo puro en `calculo/crear-clave.js` (`leerEnlace`, `validarClaves`,
  `problemaDeEnlace`, `problemaDeClave`, `TEXTOS`).
- Lo de Auth en `datos/crear-clave.js` (`crearFlujoClave(auth)`, con el cliente anónimo de `cliente-auth-publico.js`:
  `persistSession: false`, `storageKey` `radar-publico`; la única página pública que baja supabase-js):
  - **`verifyOtp({ token_hash, type })` recién al apretar "Crear contraseña"** (abrir la página no gasta el enlace);
  - si la cuenta tiene código (S76) lo pide **antes** de `updateUser({ password })`;
  - al final, `signOut({ scope: 'global' })`.
- Estilos: `estilos/crear-clave.css` sobre los tokens de `publico.css`.
- **El Magic Link no entra (S112, SEG-2).** El Radar no usa enlaces mágicos para entrar, pero Auth los manda si alguien
  los pide (`/auth/v1/otp`). Su plantilla propia, `supabase/templates/enlace-magico.html`, **no trae enlace ni código**
  (solo `{{ .Email }}`): "Para entrar al Radar, pídele a un admin que te mande un enlace". Con la de Supabase
  (`{{ .ConfirmationURL }}`) y un comodín en las Redirect URLs, alguien se quedaría con la sesión de quien hace clic.
  La referencia `config.toml` (`[auth.email.template.magic_link]`) y la sube `scripts/configurar-correo-produccion.sh`
  con las otras dos ([despliegue.md](../despliegue.md), pasos 2 y 7). Test: `scripts/plantillas-correo.test.js`.

## Otros módulos de esta área

- Vistas de B: `vistas/usuarios.js` (Usuarios del admin, con **Enviar enlace**), `vistas/mi-clave.js` (Cambiar mi
  contraseña), `vistas/mi-cuenta.js` y `vistas/seguridad.js` (código y "Exigir código").
- Lo puro: `calculo/codigo.js`, `calculo/usuario.js` (el login; solo reexporta `emailDeUsuario` y `DOMINIO`) y
  `calculo/usuarios.js` (Ajustes). Las dos sacan la regla de `supabase/functions/admin-usuarios/reglas.js`, la que
  usa también la Edge Function (`src/revisiones/una-sola-fuente.test.js`). La base: `datos/codigo.js`,
  `datos/seguridad.js`, `datos/usuarios.js` y la Edge Function `supabase/functions/admin-usuarios/`.
