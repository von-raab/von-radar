# S106 — Red, pausa y deploys: mensajes que dicen la verdad

**Rama:** `s106-red-pausa-y-deploys` · **Base:** `v5` · **Requiere:** la v5 (S97 y S102) · **Tamaño:** L ·
**Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S106`. Si no dice `LISTO`, detente y reporta el
> mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-1-arreglos.md` (§2.3), `docs/arquitectura/acceso-y-sesion.md`,
> `docs/arquitectura/datos-y-carga.md`, `docs/arquitectura/vivo-y-guardado.md`, `docs/runbook.md` (§3 y §4) y este
> archivo, y ejecuta el slice S106.
> Skills: `superpowers:test-driven-development`, `superpowers:systematic-debugging`, `release-it`, `design:ux-copy`.

## Por qué
Hoy el proyecto de Supabase está en pausa, y quien abre el Radar después de una hora lee "La base tardó más de 15
segundos", "Reintentar" lo manda a Entrar aunque su sesión sigue guardada, y Entrar dice "Revisa tu conexión" (R1).
El mensaje correcto ya existe y casi nunca sale. Al lado: Safari no se reconoce como falta de red (R2), un deploy deja
rotos Kal.AI, los Excel y el .pptx hasta recargar (R7), un token vencido manda guardados como anónimo y se pierden
(R8), la copia local da tirones al escribir (R9) y un cuerpo colgado no tiene tope (R10). Todo vive en la capa de
datos y en el arranque.

## Qué hacer

- **Una sola detección de red (R2):** `src/calculo/red.js` con `esFallaDeRed(error)`: status 0 sin `code` de
  Postgres, `name` `TypeError` o `AbortError`, y los textos "Failed to fetch", "NetworkError", "Load failed" y
  "network connection was lost". Se usa en `src/calculo/carga.js`, `src/datos/trabajo.js` (`traducir`; no toques
  `restaurarCreadores` ni `COLUMNAS_PLAN`, que son de S103) y `src/datos/config.js`, en vez de sus regex.
- **R1 (`src/datos/sesion.js`, `src/arranque.js`, `src/calculo/carga.js`):**
  1. En `sesionActual`, si `getSession` trae `error` reintentable (`isAuthRetryableFetchError`), lanzar un error de
     red en vez de devolver null: el arranque muestra el error con "Reintentar" y no manda a Entrar.
  2. Ante 'tiempo' o 'red' con `navigator.onLine === true`, una sonda de 5 s a `${URL}/auth/v1/health`; si falla por
     red o responde 540, decir `MSJ_SIN_RESPUESTA` ("puede que la base esté en pausa").
  3. En `mensajeDe` del login: con status 0 (o 540) y `navigator.onLine`, el mismo texto.
- **R8 (`src/datos/cliente.js`, `conTopeYKeepalive`):** si un pedido a `/rest/v1` o `/storage` (que no sea
  `actividad` ni `errores_cliente`) va con la clave publicable en `Authorization` habiendo sesión guardada, no se
  manda: se rechaza como red ("No se pudo renovar tu sesión: se reintenta al volver la conexión"). Queda reintentable
  y con aviso al cerrar.
- **R10 (`src/datos/cliente.js`):** el reloj de 20/60 s se mantiene hasta leer el cuerpo entero (envolver la
  `Response` con un `TransformStream` que limpia el reloj al terminar), o un tope total pedido + cuerpo. La carga de
  15 s sigue igual.
- **R7 (`src/main.js`, `src/vistas/reportes.js`, `lote.js`, `clientes.js`, `publicaciones.js`):** escuchar
  `vite:preloadError` y un helper `importarOAvisar(f)` (en `ui/`) que, si un `import()` falla por red, muestre un aviso
  fijo "Hay una versión nueva del Radar · Recargar" (guarda la vista con `reintentarVista` y recarga). Usarlo en los
  `cargarVista(...).then` sueltos de `main.js` (el "?", Exportar, Importar y Kal.AI) y en los `import()` de
  `write-excel-file`, `read-excel-file` y `pptx-libs`. En `publicaciones.js` toca solo el `import()` de Importar
  cifras (`pedirCifras` es de S109).
- **R9 (`src/vistas/vivo.js`, `src/datos/cache.js`):** `guardarCopiaPronto` escribe la copia como mucho cada 60 s,
  dentro de `requestIdleCallback` (con respaldo `setTimeout`), y siempre en `visibilitychange` 'hidden' y `pagehide`.
- Runbook §3 y §4: el síntoma de la pausa pasa a ser "El Radar no está respondiendo… puede que la base esté en pausa".

## Test primero
- `src/calculo/red.test.js` (evidencia de HECHO): cada texto de Chrome, Firefox y Safari, status 0 con y sin `code`,
  `AbortError`, y que un error de Postgres no es red.
- `src/datos/sesion.test.js`: `getSession` falso que devuelve `{session: null, error: AuthRetryableFetchError}` →
  `sesionActual` lanza error de red; `mensajeDe` con status 0 y en línea → el texto de la pausa.
- `src/calculo/carga.test.js`: "TypeError: Load failed" es 'red', no 'base'.
- `src/datos/cliente.test.js`: pedido con la clave publicable y sesión guardada → no sale y queda como 'red'; un
  `ReadableStream` que nunca cierra se corta al tope (R10).
- Un test de `importarOAvisar` (R7) con un `import()` que rechaza; un test de `guardarCopiaPronto` con relojes
  falsos (R9: diez cambios en 30 s = una escritura).

## Cómo verificar
- La lista de "Antes de empujar" de `CLAUDE.md` con `npx vitest run --testTimeout=120000`.
- `npm run dev` contra un Supabase que no existe (una `VITE_SUPABASE_URL` inventada en un `.env.local` propio, nunca
  producción) con una sesión vencida en el navegador: el arranque dice "puede que la base esté en pausa" y Reintentar
  no manda a Entrar. Anota cómo lo probaste.
- `npm run revision-visual -- origin/v5 --detalle`: sin diferencias salvo el aviso nuevo (si se ve en alguna
  captura, explícalo).

## Qué toca la base
Nada.

## Criterios de aceptación
- [x] Con la base en pausa, el arranque y Entrar dicen que puede estar en pausa; Reintentar no bota la sesión.
- [x] Safari ("Load failed") se trata como falta de red en carga, acceso y guardados.
- [x] Ningún guardado sale como anónimo con sesión guardada; un cuerpo colgado se corta.
- [x] Tras un deploy, Kal.AI, los Excel y el .pptx ofrecen recargar en vez de fallar para siempre.
- [x] La copia local se escribe a lo más cada 60 s o al ocultar la pestaña.
- [x] La evidencia de HECHO es `src/calculo/red.test.js` en `origin/v5`.

## Notas de ejecución

2026-11-30 · agente s106 (worktree propio desde `origin/v5`, push directo a `v5`). No toca la base.

**Qué se hizo, por hallazgo (cada uno con su test primero, visto fallar):**
- **R2:** `src/calculo/red.js` con `esFallaDeRed` (status 0 sin código, `TypeError`/`AbortError` por nombre o al inicio
  del mensaje como lo arma postgrest-js, y los textos de Chrome, Firefox y Safari) y `esFallaDeImport` (R7). Reemplaza
  las tres regex de `calculo/carga.js`, `datos/trabajo.js` (`traducir`, que ahora recibe también el `status` de la
  respuesta: postgrest-js no lo pone dentro del error) y `datos/config.js`. No se tocaron `restaurarCreadores` ni
  `COLUMNAS_PLAN` (S103).
- **R1:** `sesionActual` lanza el `AuthRetryableFetchError` de `getSession` en vez de devolver null (Reintentar no
  manda a Entrar); `mensajeDe` dice `MSJ_SIN_RESPUESTA` con status 0, 540 o `AuthRetryableFetchError` y el aparato en
  línea. La sonda: `sondearBase()` en `datos/cliente.js` (`/auth/v1/health`, 5 s, con la clave publicable),
  `pideSonda`/`trasSonda` puros en `calculo/carga.js` y `conSonda` en `datos/cargar.js`, usada por `cargarFilas` y por
  `fallaAcceso` del arranque. `conCodigoConfirmado` pasa a usar `sesionConTope` (ahora `sesionActual` puede lanzar).
  - Decisión: la sonda da "sin respuesta" con cualquier 5xx, no solo 540 (un 502/503 de Auth también es la base sin
    responder, igual que en `errorDeCarga`).
- **R8:** en `conTopeYKeepalive`, un pedido a `/rest/v1` o `/storage/v1` con `Authorization: Bearer <clave publicable>`
  y sesión guardada (`almacenSesion`, los dos almacenamientos) se rechaza con un error `SesionSinRenovar`, que
  `esFallaDeRed` reconoce (también envuelto por Storage). `traducir` lo deja como 'red' con su mensaje.
  - Decisión de copy (`design:ux-copy`): el texto es "No se pudo renovar tu sesión. Vuelve a intentarlo cuando vuelva la
    conexión." y no "…se reintenta al volver la conexión" del slice: la barra no reintenta sola al volver la red (lo
    reintenta el siguiente guardado o el clic), y el texto no debe prometer lo que no pasa.
- **R10:** la respuesta lleva el cuerpo por un `TransformStream` que suelta el reloj en `flush`; el reloj también se
  suelta al abortar la señal propia (el test de "abortar después de las cabeceras" sigue sin relojes colgando). Sin
  cuerpo (204, HEAD) se suelta al llegar. El test viejo que pedía la misma `Response` (identidad) pasa a revisar estado y
  cuerpo: ahora es otra `Response` con el cuerpo envuelto.
- **R7:** `src/ui/version-nueva.js` (`importarOAvisar`, `avisarVersionNueva`, `esVersionNueva`, `textoRecargar`,
  `fijarRecarga`). Aviso fijo "Hay una versión nueva del Radar" con "Recargar" (clave `version-nueva`), que hace lo de
  `vista-reintentar`. En `main.js`: `perezosa(nombre, f)` para el "?", Exportar, Importar y Kal.AI, y el listener de
  `vite:preloadError` (solo avisa; no recarga solo ni hace `preventDefault`). Envueltos: write-excel-file en
  `vistas/lote.js`, `vistas/clientes.js` y `ui/exportar-google.js` (los botones de Reportes y del reporte final viven
  ahí, no en `reportes.js`), `pptx-libs` y read-excel-file en `publicaciones.js` (solo `celdasDe`; `pedirCifras` es de
  S109). Quien llamó dice "…: recarga para armar el Excel." (o "Recarga para descargar" en el botón de Reportes) en
  vez de "Prueba de nuevo".
  - Decisión: sin red no se ofrece recargar (como `reintentarVista`) y el error sigue como estaba. Solo cuentan como
    "versión nueva" los textos de un import() que no llegó (`esFallaDeImport`), no un error del módulo.
- **R9:** `crearCopiaEspaciada` en `calculo/cache.js` (relojes por parámetro; `COPIA_CADA_MS` = 60 s): el primer cambio
  pendiente programa una escritura a los 60 s, que corre en `requestIdleCallback` (respaldo `setTimeout`); `ya()` en
  `visibilitychange` 'hidden' y `pagehide`. El test con relojes falsos está en `calculo/cache.test.js` (diez cambios en
  30 s = una escritura), porque la lógica salió de `vistas/vivo.js` a algo puro.
  - Decisión: espera fija de 60 s desde el primer cambio (no una escritura inmediata y otra a los 60 s): así "diez
    cambios en 30 s" es exactamente una escritura. Lo que se pierde es frescura de la copia mientras la pestaña sigue
    visible, y ese caso no la usa (la copia sirve al volver a abrir).

**Cómo se probó la pausa (R1):** `npm run dev` con un `.env.local` propio (`VITE_SUPABASE_URL` con un host `.invalid`
que no existe, clave inventada; nunca producción) y Playwright (Chromium headless, script fuera del repo) dejando en
`localStorage` una sesión con el token vencido hace 2 h. Resultado: a los 15,5 s el arranque dice "El Radar no está
respondiendo… (puede que la base esté en pausa)" sin mostrar Entrar; "Reintentar" vuelve a decir lo mismo (10 s), no
muestra Entrar y la sesión sigue guardada; sin sesión, Entrar dice el mismo texto. Después se borró el `.env.local` y
se apagó el servidor.

**Revisión visual:** `npm run revision-visual -- origin/v5 --detalle`: 72 pares, 72 iguales, consola sin errores; de nuevo tras el
rebase sobre S103, S104, S105, S107 y S108: 76 pares, 76 iguales. El
aviso nuevo no sale en ninguna captura (solo aparece si un import() falla).

**Docs:** runbook §3 (fila 2) y §4 (el síntoma); `arquitectura/datos-y-carga.md` (cliente, carga, copia local),
`acceso-y-sesion.md`, `vivo-y-guardado.md`, `capas-y-arranque.md` ("Tras un deploy" y el mapa de `calculo/`),
`estilos-y-ui.md`; el manual (la tabla de mensajes de Entrar y el aviso "Hay una versión nueva del Radar"); ESTADO
("Qué NO se ha probado": el 540 real y un deploy real).

