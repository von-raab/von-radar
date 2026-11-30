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
- [ ] Con la base en pausa, el arranque y Entrar dicen que puede estar en pausa; Reintentar no bota la sesión.
- [ ] Safari ("Load failed") se trata como falta de red en carga, acceso y guardados.
- [ ] Ningún guardado sale como anónimo con sesión guardada; un cuerpo colgado se corta.
- [ ] Tras un deploy, Kal.AI, los Excel y el .pptx ofrecen recargar en vez de fallar para siempre.
- [ ] La copia local se escribe a lo más cada 60 s o al ocultar la pestaña.
- [ ] La evidencia de HECHO es `src/calculo/red.test.js` en `origin/v5`.

## Notas de ejecución
