# PRD — Radar v3 (opción B): lo que nos faltaba frente a Lefty

**Fecha:** 2026-11-05 · **Estado:** pedido por el usuario ("haz todas esas") tras comparar el Radar con lefty.io ·
**Slices:** S53–S59 · **Base:** `main` con la v2.1 (S40–S52). Todo lo visible para el equipo va **solo en la
versión B** (`esB()`); A no cambia. Las páginas públicas (cliente y creador) son nuevas y no tienen A/B.

> **Prompt para Conductor (en cada slice):** el paso 0 es `bash scripts/prerrequisitos.sh SXX`. Si no dice
> `LISTO`, detente y reporta el mensaje.

## 1. Por qué

Lefty resuelve cinco cosas que hoy el equipo hace a mano o fuera del Radar: registrar lo que publicó cada creador,
mostrarle al cliente la selección para que la apruebe, entregar el reporte final, juntar los datos de envío de los
creadores y ver los resultados por cliente. Con los datos que ya hay (tablas `piezas`, `propuestas`, `campanas.cliente`,
`despachos`, `contactos`) se pueden hacer casi enteras.

## 2. Lo pedido y el slice que lo hace

| # | Pedido | Decisión | Slice |
|---|---|---|---|
| 0 | Base para páginas públicas | Entrada aparte `publico.html` (sin sesión del equipo, sin la app del Radar), rutas `/p/<tipo>/<token>`. Tabla `enlaces_publicos` con el **hash** del token (el token se muestra una vez; se puede regenerar o revocar), tipo, recurso, vencimiento (por defecto 30 días) y contador de usos. Las páginas públicas solo hablan con funciones RPC (`security definer`, `search_path = ''`, `execute` para `anon` solo en esas) que validan el token y devuelven lo justo | S53 |
| 1 | Captura de publicaciones | En la campaña (B), pestaña "Publicaciones": pegar uno o varios links → se reconoce red y, si se puede, el usuario (TikTok/YouTube lo traen en el link; Instagram no: se elige el creador, con el único candidato preseleccionado) → fila en `piezas` con la campaña. Cifras a mano o por CSV. Registrar una pieza marca al creador como "publicó". Una interfaz `src/datos/fuentes/` deja listo el enchufe para un proveedor automático; **sin proveedor elegido no llama a nada externo** (ver §4) | S56 |
| 2 | Listas para el cliente | Desde una propuesta (B): "Compartir con el cliente" crea un enlace `/p/lista/<token>`. El cliente ve los creadores elegidos (foto, usuario, red, seguidores, ER, tramo, resumen de audiencia y el porqué del equipo) **sin datos de contacto ni tarifas**, y marca Sí / No / Duda con un comentario por creador. Las respuestas aparecen en la propuesta (en vivo) y la propuesta pasa a "aprobada" cuando el cliente confirma | S54 |
| 3 | Reporte final de campaña | En la campaña (B), "Reporte final": vista lista para entregar con KPIs (EMV, impresiones, alcance, ER, piezas publicadas vs comprometidas, creadores activos), los 6 mejores contenidos (por EMV, luego ER) con su link, tabla por creador y el brief (objetivo y fechas). Se exporta con lo que ya existe (Excel, Google, impresión a PDF) y se puede compartir como enlace público de solo lectura `/p/reporte/<token>` | S57 |
| 4 | Formulario para creadores | Por creador de la campaña (B): "Enviar formulario" crea `/p/form/<token>`. El creador ve la marca, el nombre de la campaña, fechas y do/don'ts, y responde: acepta o no; si acepta, datos de envío (nombre, dirección, comuna, teléfono, talla/nota) con casilla de consentimiento. Se guarda en `despachos`/`contactos` y el estado pasa a "aceptó". La página **nunca muestra** datos ya guardados (solo "recibido"); el enlace se puede usar hasta 3 veces y vence con la campaña | S55 |
| 5 | Panel por cliente o marca | Vista "Clientes" en la barra de B: lista de clientes (de `campanas.cliente`, normalizado), y por cliente: campañas, creadores únicos, piezas, impresiones, EMV, ER medio, evolución mensual, mejores creadores y la tabla de campañas (abre la campaña). Filtro por período y Excel | S58 |
| 6 | Gestión de usuarios para el admin (pedido después: "que el perfil de administrador tenga una sección para poder agregar usuario y clave") | En B, Ajustes → **Usuarios**, solo visible para un admin: crear (usuario, clave, nombre, rol), lista con rol y último acceso, cambiar clave, cambiar rol y eliminar (con confirmación). Todo por la Edge Function `admin-usuarios` (exige la sesión de un admin en `miembros`; usa la clave secreta que inyecta Supabase, nunca el frontend). Un admin no se quita el rol ni se elimina, y nunca queda el sistema sin admins. **Clave básica** por decisión del equipo: 6 caracteres o más (el mínimo de Supabase), sin caracteres obligatorios, igual en `config.toml`, el dashboard y la pantalla | S59 |

## 3. Seguridad y roles

- `equipo` y `admin` crean y revocan enlaces de lo que pueden ver; un admin revoca cualquiera. `anon` **no** lee
  ninguna tabla: solo ejecuta las RPC públicas. Los tokens tienen 32 bytes aleatorios y se guardan hasheados (sha256).
- Lo que devuelve una RPC pública está escrito columna por columna (nada de `select *`). Nunca RUT, teléfono,
  dirección, correo ni tarifa en la lista ni en el reporte.
- Formulario: límites de largo en cada campo, máximo 3 envíos por enlace, el token se marca usado; las respuestas
  se ven en el Radar con las mismas reglas de RLS que hoy tiene `contactos`.
- Las páginas públicas llevan `noindex` (ya lo pone `vercel.json`) y una CSP igual de cerrada que la del Radar.
- pgTAP para cada RPC: token válido, vencido, revocado, de otro tipo, y que `anon` no lea tablas.

## 4. Limitantes (el usuario las conoce)

1. **Vercel SSO.** Hoy `von-radar.vercel.app` está detrás de la protección de Vercel: un cliente o creador sin
   cuenta de Vercel no puede abrir `/p/...`. Para usar S54, S55 y S57 por fuera, el usuario cambia en Vercel →
   Settings → Deployment Protection a **"Standard Protection"** (protege las previews y deja producción abierta; el
   Radar igual exige login de Supabase). Se puede construir y probar todo antes de ese cambio.
2. **Migraciones con permisos para `anon`.** El modo automático no aplica en la base real migraciones que dan
   permisos; el usuario corre `npx supabase db push` cuando estén mergeadas (la CI las prueba en una base local).
3. **Captura automática real.** Requiere un proveedor de datos de redes (por ejemplo la API de Instagram con
   autorización de cada creador, o un servicio pagado) y su clave como secreto de Supabase. S56 deja el registro
   por link y el enchufe; activar un proveedor es un slice aparte cuando el usuario lo elija.

## 5. Slices y orden

| Slice | Qué | Requiere | Toca |
|---|---|---|---|
| S53 | Base de páginas públicas y enlaces | S30 | migración `enlaces_publicos`, `publico.html`, `src/publico/`, `vite.config.js`, `vercel.json`, `src/datos/enlaces.js` |
| S54 | Listas para el cliente | S53 | migración (RPC lista), `src/publico/lista.js`, vista de propuesta en B |
| S55 | Formulario para creadores | S53 | migración (RPC formulario), `src/publico/formulario.js`, `campana.js` (botón por creador) |
| S56 | Captura de publicaciones | S30 | `src/calculo/links.js` (nuevo), `src/datos/piezas.js`, `src/datos/fuentes/`, `campana.js` |
| S57 | Reporte final de campaña | S53 S56 | `src/vistas/reporte-final.js` (nuevo), `src/publico/reporte.js`, migración (RPC reporte) |
| S58 | Panel por cliente | S30 | `src/vistas/clientes.js` (nuevo), `src/calculo/clientes.js`, `index.html`, `b/*.css` |
| S59 | Gestión de usuarios para el admin | S30 | `supabase/functions/admin-usuarios/` (nueva), `src/vistas/usuarios.js`, `src/datos/usuarios.js`, `src/calculo/usuarios.js`, `src/datos/sesion.js` (clave de 6), `supabase/config.toml`, `index.html`, `b/admin.css`, `ci.yml` (edge runtime) |

**Olas:** 1 = S53, S56, S58 (en paralelo). 2 = S54, S55, S57.

## 6. Criterios generales

- Lo del equipo, solo en B, y A igual: E2E de A en verde. Las páginas públicas probadas a 390 px (el cliente y el
  creador las abren en el celular) y a 1440 px.
- Tablas nuevas con RLS y pgTAP; migraciones con `npx supabase migration new`.
- Sin datos personales en tests, logs ni commits; fixtures sintéticos.
- Skills: `design-taste-frontend` (y su `lint.mjs --app` sin FAIL), `supabase` y `supabase-postgres-best-practices`
  en lo de base, `superpowers:test-driven-development`, `microinteractions` y `ux-heuristics` en flujos públicos.
