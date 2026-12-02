# PRD — Radar v4 "Entrega": dejar el Radar correcto para la agencia

**Fecha:** 2026-11-09 · **Estado:** pedido por el usuario ("crea los PRD necesarios para arreglar todo y ejecútalos con
agentes") tras la auditoría de cuatro frentes del 2026-11-09 (producción, uso, seguridad, bugs) · **Slices:** S60–S74 ·
**Base:** `main` con la v3 (S53–S59) mergeada. El usuario entrega el proyecto a la agencia Von Raab y no lo seguirá él:
lo que quede acá tiene que funcionar sin él.

> **Prompt para Conductor (en cada slice):** el paso 0 es `bash scripts/prerrequisitos.sh SXX`. Si no dice
> `LISTO`, detente y reporta el mensaje.

## 1. Por qué

La auditoría dejó 79 hallazgos. Ninguno es crítico en el código: la RLS, las RPC públicas, los tokens y la CI están
bien. Lo que no está listo es la **entrega**: respaldos que no existen, bugs de uso diario que la agencia va a pisar la
primera semana, textos que dicen que el trabajo "se guarda en este navegador", la versión A abriéndose por defecto sin
nada de lo nuevo, y cero documentación para quien no es técnico. Este PRD arregla todo lo que se arregla con código y
deja escrito lo que solo puede hacer el usuario (cuentas, planes, dominio).

Los reportes completos no están en el repo (traían rutas de la máquina del usuario); cada slice lista sus hallazgos
con el id original: **P** producción, **U** uso, **H-seg** seguridad, **H-bug** correctitud.

## 2. Decisiones del usuario que este PRD asume

| # | Decisión | Dónde cae |
|---|---|---|
| P1 | **B es la única versión que ve el equipo.** A no se borra (los E2E viejos corren en A y nadie la toca), pero por defecto se abre B y el selector A \| B deja de estar a la vista | S60 |
| P2 | **Sin "¿Olvidaste tu contraseña?"**: no hay SMTP ni buzones reales. Cada persona cambia su clave desde el Radar y, si la olvida, un admin se la cambia desde Usuarios. La clave sigue siendo básica (6 o más, sin reglas): esa decisión no se toca | S65 |
| P3 | **CAPTCHA de Cloudflare Turnstile en el login** como freno a intentos masivos. Es un freno de volumen, no un cambio de política de claves. Queda apagado hasta que el usuario cargue la clave del sitio | S71 |
| P4 | Cambiar la clave de alguien **cierra sus sesiones abiertas** | S65 |
| P5 | Las campañas se pueden **editar y archivar** (nunca borrar desde la UI) | S68 |
| P6 | El brief tiene **"Qué sí / Qué no"** y Scouting tiene **"¿Por qué este creador?"** por fila; hoy se muestran al cliente y al creador pero nadie los puede escribir | S68 |
| P7 | **Importar desde el Radar** (solo admin) en vez de terminal. Ver §4.3: se hace al final y solo si el usuario confirma, porque hoy nadie fuera del repo produce el archivo que el importador lee | S73 |
| — | Fotos en la lista pública del cliente: **iniciales**, sin foto (el bucket es privado y una URL externa es un pixel de rastreo que además la CSP bloquea) | S64 |

## 3. Slices

| Slice | Qué | Hallazgos | Requiere | Toca |
|---|---|---|---|---|
| S60 | B por defecto y selector fuera de la vista | U1 U2 U21 | S59 | `src/diseno.js`, `src/arranque.js`, `index.html`, `pruebas/radar.mjs`, `pruebas/diseno-ab.spec.mjs`, `src/vistas/mas.js` (Ajustes: "Diseño clásico", solo admin) |
| S61 | El importador respeta el trabajo del equipo | H-bug 1, 7, 9, 10 | S59 | `importador/tablas.js`, `importador/cargar.js`, migración (RPC `guardar_estado_creador` para todos los ids), `src/datos/piezas.js`, `src/vistas/publicaciones.js`, `src/calculo/piezas.js` |
| S62 | Cambios en vivo y copia local sin pisar lo propio | H-bug 2, 3, 8, 12 (`autorDe`), 13, 14 | S59 | `src/estado.js`, `src/vistas/vivo.js`, `src/calculo/vivo.js`, `src/arranque.js` (`refrescar`), `src/vistas/campanas.js` (`HOY`) |
| S63 | Scouting, guardado y creadores fusionados | H-bug 4, 5, 6, 11, 15, 20 | S59 | `src/vistas/scouting.js`, `src/ui/guardado.js`, `src/calculo/personas.js`, `src/calculo/reporte-final.js`, migración (RPC `reporte_publico` agrupada) |
| S64 | La base más cerrada | H-seg 6, 8, 9, 10, 11, 12; H-bug 12 (versión) | S59 | migración (CHECK en `cuentas.red`, `confirmar_lista`, `crear_enlace_publico` security definer sin INSERT directo, trigger "al menos un admin", `lista_publica` sin foto), `src/ui/redes.js`, `src/vistas/creadores.js`, `src/calculo/errores.js`, pgTAP |
| S65 | Claves y sesiones | H-seg 1, 4; U7; H-bug 19 | S59 | `supabase/functions/admin-usuarios/`, migración (función `private` que borra sesiones), `src/datos/sesion.js`, `src/arranque.js`, `index.html` (pantalla de olvido → "pídele al admin"), `src/vistas/mas.js` o menú de sesión ("Cambiar mi contraseña") |
| S66 | Textos, ayuda y tutorial al día | U3 U13 U14 U16 U18 U19 U20 U22 | S59 | `src/vistas/kalai.js` (respuestas y `TUT`), `src/vistas/mas.js`, `src/vistas/audiencia.js`, `src/vistas/estadistica.js`, `index.html`, `src/ui/guardado.js`, `src/datos/trabajo.js`, `src/ui/enlace-publico.js`, `src/vistas/eficiencia.js`, `src/diseno.js` (atajos) |
| S67 | Formatos de número y handles | H-bug 16, 17, 18 | S59 | `src/ui/formato.js`, `src/calculo/handles.js`, `src/vistas/mas.js` (campos de fracción) |
| S68 | Campañas editables, archivables y con brief completo | U4 U5 U6 | S60 | `src/vistas/campana.js`, `src/vistas/campanas.js`, `src/vistas/scouting.js`, `src/calculo/brief.js`, `src/datos/trabajo.js`, migración si hace falta (`campanas.archivada_en`), `src/calculo/campanas.js` y `clientes.js` (excluir archivadas) |
| S69 | Workflows de operación que no mienten | P2 P3 P4 P5 P10 P17 P18; H-seg 13, 15, 16 | S59 | `.github/workflows/*.yml`, `scripts/`, `package.json` (`overrides`), migración o workflow para `errores_cliente`, `docs/operacion.md` |
| S70 | Vercel listo para un dominio propio | H-seg 3, 5; P13 P19 P20 | S59 | `vercel.json`, `scripts/cabeceras-vercel.js` (+ test), `supabase/functions/admin-usuarios/reglas.js` (`RADAR_ORIGENES`), `docs/despliegue.md` |
| S71 | CAPTCHA en el login | H-seg 2 | S65 | `src/arranque.js`, `src/datos/sesion.js`, `index.html`, `vercel.json` (CSP), `scripts/cabeceras-vercel.js`, `docs/despliegue.md` |
| S72 | Navegación en celular | U15 | S60 | `src/estilos/b/base.css`, `index.html` si hace falta, E2E a 390 px |
| S73 | Importar desde el Radar (solo admin) | U8 P9 | S61 + confirmación del usuario | `supabase/functions/importar-datos/` (nueva, reusa `importador/`), `src/vistas/mas.js`, `src/datos/importar.js` (nuevo) |
| S75 | Remates de la verificación del 2026-11-10 (CI en `main` tras el merge automático, PR con migraciones solo con etiqueta `migraciones-aplicadas`, KPI del Home sin archivadas, mensaje de base en pausa, ayuda y manual dentro del Radar, propuesta descartada cierra su lista, vigía compatible con el CAPTCHA) | verificación | S74 | ver el doc del slice |
| S74 | Documentación de entrega | U9 U10 U12 U17; P6 P7 P11 P12 P15 P16; H-seg 14, 17 | S60–S72 | `README.md`, `docs/manual-del-radar.md` (nuevo), `docs/runbook.md` (nuevo), `docs/operacion.md`, `docs/despliegue.md` |

**Olas:** 1 = S60, S61, S62, S64, S69 (en paralelo). 2 = S63, S65, S66, S67, S70. 3 = S68, S71, S72. 4 = S74 (y S73
si el usuario confirma).

## 4. Límites y lo que hace el usuario

### 4.1 Solo el usuario puede (cuentas y planes)

Nada de esto lo hace un slice; S74 lo deja escrito como "Día 1 de la entrega":

1. Vercel → Deployment Protection → **Standard Protection** (P1: hoy ningún `/p/...` abre).
2. Secreto `SUPABASE_DB_URL` en GitHub y correr el respaldo a mano (P2). Sin ese secreto S69 deja el workflow en
   **rojo**, que es lo correcto.
3. **Supabase Pro** (respaldos diarios, sin pausa, logs de 7 días). GitHub Pro u org con Team (protección de `main`).
   Plan de Vercel acorde a uso comercial. Dominio propio si se quiere.
4. Cuentas a nombre de la agencia (org de GitHub, team de Vercel, org de Supabase), dos dueños cada una, 2FA, y rotar
   todo lo que fue del usuario (secret key, clave de la base, tokens, su usuario admin).
5. Supabase → Auth: activar CAPTCHA Turnstile y cargar `VITE_TURNSTILE_SITE_KEY` (S71 lo deja apagado hasta entonces).
   Ojo: con el CAPTCHA encendido la vigía no puede entrar con sesión (S75 la deja comprobando sin sesión).
6. Supabase → Realtime: "Private channels only" (H-seg 17). **Todavía no:** el Radar usa canales públicos; activarlo
   apaga los cambios en vivo. Hace falta antes un slice con canales privados y políticas en `realtime.messages`.

### 4.2 Lo que no cambia

- La política de claves (6 o más, sin reglas) es decisión del usuario y ningún slice la endurece.
- A sigue existiendo en el código: nadie la borra ni la arregla; los E2E que corren en A siguen corriendo en A.
- Apify / captura automática: fuera de este PRD (`docs/captura-automatica.md`).
- Rate limit de las RPC públicas (H-seg 7): aceptable para la entrega; no se hace.

### 4.3 El importador y Lefty (S73)

`npm run importar` lee un **JSON con la forma de `datos.json`**, y la fuente `lefty` (export xlsx/csv → ese JSON)
**no está implementada** (`importador/fuentes/lefty.js`, a propósito: sin archivos de ejemplo sería inventar el
formato). O sea que hoy el único que puede producir ese JSON es el usuario, fuera del repo. Una pantalla de "Importar"
en el Radar sirve de poco sin esa fuente. Por eso S73 se lanza solo cuando el usuario confirme una de dos:
(a) entrega un export de Lefty de ejemplo (puede ser sintético, con las columnas reales) para implementar la fuente
`lefty` y entonces S73 importa ese export directo; o (b) la agencia seguirá produciendo el JSON como hasta ahora y S73
importa el JSON. Mientras tanto, S74 documenta la importación por terminal paso a paso.

## 5. Criterios generales

- Lo del equipo sigue solo en B (`esB()`); A no cambia y sus E2E siguen en verde. S60 hace que un test que no fija
  `radar_diseno` siga corriendo en A (lo fija `abrirRadar`), y agrega el que prueba que una visita nueva abre B.
- Por cada bug: primero el test que lo muestra (unitario o E2E), después el arreglo. Las migraciones con
  `npx supabase migration new`, con RLS y pgTAP, sin `select *` hacia afuera.
- Sin datos personales en tests, logs ni commits; fixtures sintéticos. Ninguna clave en el repo ni en el chat.
- `CLAUDE.md` describe el presente: cada slice lo corrige solo en lo que dejó de ser cierto, y la historia (qué se hizo
  y por qué) va a "Notas de ejecución" de su propio doc.
- Skills: `superpowers:test-driven-development` siempre; `superpowers:systematic-debugging` en los de bugs;
  `supabase` y `supabase-postgres-best-practices` en lo de base; `design-taste-frontend` (`lint.mjs --app` sin FAIL),
  `ux-heuristics`, `design:ux-copy` y `microinteractions` en lo de pantalla; `engineering:documentation` en S74;
  `vercel:deployments-cicd` en S70; `engineering:deploy-checklist` y `release-it` en S69; `security-review` o sus
  criterios en S64, S65 y S71.

## 6. Seguridad extra (pedida el 2026-11-10, "avanza con S76")

| Slice | Qué |
|---|---|
| S76 | Código de 6 dígitos (TOTP) obligatorio para admins (se puede apagar en Ajustes), cierre por inactividad, "Cerrar mis otras sesiones", registro de acciones de admin en Auditoría |
| S77 | Páginas públicas: límite de llamadas, enlaces de 14 días por defecto, `max_usos` en el reporte, "Vence pronto" |
| S78 | Alerta de logins fallidos (si hay vía sin secretos nuevos) y detector de claves (gitleaks) en la CI |

Ya estaban: `Permissions-Policy` (S22a). La política de claves sigue siendo la del usuario. Se trabajan con GitHub
Actions en pausa (cuota del mes agotada): los PR esperan la CI hasta que vuelva.

## 7. Roles, correo de bienvenida y responsables (pedido el 2026-11-16)

| Slice | Qué |
|---|---|
| S79 | Estadística, Reportes y Más solo para admin; contraseña, Mi cuenta y ayuda visibles para todos |
| S80 | Al crear un usuario le llega un correo HTML para crear su contraseña (Resend + página `/crear-clave`). Reemplaza la decisión P2 (§2): los buzones `@vonraab.com` ahora son reales |
| S81 | Responsables de campañas y propuestas: el admin ve todo; el equipo, lo suyo o donde está asignado (RLS) |

Se construyen sobre la rama `integracion-v4` (main + #95 #93 #94 #92), porque GitHub Actions sigue en pausa y esos PR
no han podido entrar. Orden de merge cuando vuelva: #95, #93, #94, #92, S79, S80, S81.

**Cómo sale a producción:** `docs/salida-v4.md`. Toda la rama `integracion-v4` (con S82 y los arreglos del 2026-11-16)
entra a `main` en un solo PR con merge commit, que deja mergeados solos a #92–#95; antes, respaldo, las 11 migraciones y
`admin-usuarios`; después, el correo de Auth (`scripts/configurar-correo-produccion.sh`), la prueba de humo y los códigos
de los admins.

**"No aceptó" y "Quitar de la campaña" (aprobado el 2026-11-17, directo en `integracion-v4`, migración
`no_acepto_y_quitar`).** Quien rechaza ya no infla Invitados ni las piezas comprometidas:

- **No aceptó** (`extra.estado = 'rechazo'`): cuarto estado del selector. Queda en la tabla como historial, en gris, y
  se cuenta aparte ("2 no aceptaron"); no entra en Invitados, Aceptaron ni comprometidas (vista, lista de Campañas,
  Clientes, reporte final y su Excel/Slides), ni en las cuentas para Lefty ni en el brief copiable. Lo medido de su fila
  sí suma. El reporte público no manda a quien no aceptó y no tiene nada medido. Home, alertas y calendario no cuentan
  creadores: no cambian.
- **Formulario:** la última palabra del creador manda: "no" → No aceptó (desde Invitado o Aceptó), "sí" → Aceptó (desde
  Invitado o No aceptó). Si ya publicó (o el export dice que publicó), el estado no cambia. En una persona fundida
  cambian todas sus filas o ninguna.
- **Quitar** (para quien se agregó por error), solo en campañas armadas en el Radar: confirmación y Deshacer, que vuelve
  a crear la fila tal como estaba. Con publicaciones en la campaña no se puede: el Radar ofrece "Cambiar a «No
  aceptó»". Las respuestas del formulario, los enlaces y las piezas no se tocan. Borrar en `campana_creadores` queda
  como el modelo de S81: admin todo; equipo, lo que creó o tiene a cargo.
- Tests: Vitest (`seguimiento`, `reporte-final`, `clientes`, `avisos`, `datos/trabajo`, `datos/memoria`) y pgTAP
  `18_no_acepto_y_quitar` (y `09_formulario_creadores` ajustado), en verde con `bash scripts/base-local.sh todo`. Los
  E2E `pruebas/no-acepto-y-quitar.spec.mjs` (y `s55` 55.2 ajustado) quedan para la CI.
