# S119 — Contactos de a uno, con tope y registro

**Rama:** `s119-contactos-de-a-uno` · **Base:** `v5` · **Requiere:** **el sí del dueño en SB-07** (`docs/ESTADO.md`,
"Decisiones pendientes del dueño", 4; `docs/PRD-seguridad.md` §11, pregunta 1) y S118 en `v5` (comparten el
ayudante de los pgTAP) · **Tamaño:** M · **Toca la base:** sí (grants por columna, dos RPC, una tabla privada)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** en el worktree, desde `origin/v5`:
> ```bash
> git fetch origin && git merge-base --is-ancestor origin/v5 HEAD && echo "rama al día"
> git ls-tree -r --name-only origin/v5 docs/slices | grep -q '^docs/slices/S119-' && echo "doc en v5"
> git ls-tree -r --name-only origin/v5 supabase/tests/database | grep -q 'sesion_en_la_base' && echo "S118 hecho"
> git ls-tree -r --name-only origin/v5 supabase/tests/database | grep -q 'contactos_de_a_uno' && echo "YA HECHO"
> grep -n "SB-07" docs/ESTADO.md
> ```
> Si falta "rama al día", "doc en v5" o "S118 hecho", si sale "YA HECHO", o si `docs/ESTADO.md` no dice que el dueño
> **decidió que sí** en SB-07, detente y reporta.
> Lee `CLAUDE.md`, `docs/PRD-seguridad.md` (§2, puntos 4, 6 y 16; §9, R7), `docs/arquitectura/permisos-y-roles.md`,
> `docs/arquitectura/datos-y-carga.md`, `src/datos/contactos.js`,
> `supabase/migrations/20261201144956_contactos_fuera_de_ediciones.sql` (`private.campos_sensibles`,
> `guardar_contacto`) y este archivo, y ejecuta el slice S119.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `security-review`.

## Por qué
`contactos` trae RUT, teléfono, dirección y correo reales de ~6.500 creadores. La app los pide de a una persona al
abrir la ficha (`leerContactos`), pero la política "contactos: miembros leen" y los grants dejan que **cualquier
sesión de miembro** pida todas las filas y columnas por la API: siete pedidos de 1.000 bajan todo. Una sesión robada
(S118 la acota en el tiempo, no en el volumen) o alguien que se va se lleva la base de contactos sin dejar rastro.
Cifrar columnas no lo frena (quien lee como miembro ve el texto descifrado: `PRD-seguridad.md` §6); leer de a pocos,
con tope y registro, sí.

## Qué hacer
- **Migración** (`npx supabase migration new contactos_de_a_uno < /dev/null`):
  - `revoke select` de las columnas de `private.campos_sensibles()` (las que hoy son RUT, teléfono, dirección, correo y
    las demás de esa lista) sobre `public.contactos` a `authenticated`, y `grant select` solo de las que la carga
    necesita (`persona_id`, la tarifa y lo que no es sensible). Escribe la lista; un test la compara con
    `campos_sensibles()`.
  - Tabla `private.lecturas_contacto` (identity, `user_id`, `persona_id`, `en timestamptz default now()`), con RLS
    y sin grants (solo la RPC escribe).
  - `public.contacto_de(p_ids text[])` (`security invoker`) → `private.contacto_de` (`security definer`, `search_path
    = ''`, solo miembros vía `private.es_miembro()`): devuelve las filas completas de esos ids (hasta 20 por llamada:
    una ficha fundida trae varias), anota una fila por persona en `lecturas_contacto` y, si el usuario ya leyó más de
    **200 personas distintas en la última hora**, responde un `VR0xx` nuevo (el siguiente libre de
    `docs/arquitectura/permisos-y-roles.md`, "VRnnn") sin devolver nada. `grant execute … to authenticated`.
  - `public.contar_con_dato(p_campo text, p_fuera text[])` (mismo patrón, sin tope): el conteo que hoy hace
    `contarConDato` con `head: true`, que sin el grant de la columna ya no podría filtrar por ella. Solo acepta los
    campos de `campos_sensibles()`.
  - Retención: `lecturas_contacto` se limpia a los 90 días con pg_cron (como `limpiar-sesiones-viejas`).
- **Auditoría:** las lecturas se ven en Más → Auditoría (quién vio cuántos contactos, por día), sin el dato.
- **`src/datos/contactos.js`:** `leerContactos` llama a la RPC; `contarConDato` a la otra. Si la RPC responde el VR del
  tope, la ficha dice "Viste muchos contactos en la última hora: espera un rato" (`design:ux-copy`).
- **`src/datos/trabajo-creadores.js` (alta):** el `insert` de `contactos` no pide de vuelta las columnas sensibles
  (`.select` solo de lo que sigue con grant).
- `node scripts/tipos-de-la-base.mjs` y `src/datos/tipos-de-la-base.js` en el mismo commit.
- Antes de la migración, `grep -rn "contactos" src --include=*.js` y anota en las notas cada lectura y cómo queda.

## Test primero
- `supabase/tests/database/48_contactos_de_a_uno.test.sql` (evidencia de HECHO):
  - un miembro **no** puede `select rut from contactos` (42501) y sí la tarifa;
  - `contacto_de` devuelve la fila completa y anota la lectura; más de 20 ids: error; la persona 201 de la hora: el
    VR del tope y nada devuelto; un no miembro: nada;
  - `contar_con_dato` cuenta igual que antes y rechaza un campo fuera de la lista;
  - la lista de columnas con grant no se cruza con `campos_sensibles()`.
- Vitest de `src/datos/contactos.js` con el cliente de mentira (la RPC, el tope, el conteo).
- E2E: abrir una ficha muestra el contacto como hoy.

## Cómo verificar
- La lista de "Antes de empujar" de `CLAUDE.md`, más `bash scripts/base-local.sh todo`, `node
  scripts/tipos-de-la-base.mjs --revisar` y `BASE_LOCAL=1 npx vitest run`. Revisión visual de la ficha y Auditoría.

## Qué toca la base
- **Sección en `docs/salida-v5.md`** (o en la salida que la lleve): prevuelo de solo lectura (los grants de
  `contactos` hoy, por `information_schema.column_privileges`), riesgo (R7 del PRD: una pantalla que leía `contactos`
  directo), aplicar, verificación (como miembro, `select rut from contactos` da 42501; la ficha muestra el contacto) y
  vuelta atrás (los grants de antes).

## Docs
- `docs/arquitectura/permisos-y-roles.md` (los grants, el VR nuevo), `datos-y-carga.md` (contactos a pedido por RPC),
  `docs/manual-del-radar.md` (el aviso del tope, si se ve), `docs/ESTADO.md` (SB-07 resuelto),
  `docs/PRD-seguridad.md` §2 (puntos 6 y 16: "Hecho (S119)").

## Criterios de aceptación
- [x] Por la API, un miembro no lee RUT, teléfono, dirección ni correo de `contactos` sin la RPC.
- [x] La RPC devuelve de a pocos, con tope por hora, y cada lectura queda en Auditoría (sin el dato).
- [x] La ficha, el alta, el editor, Auditoría y Kal.AI siguen igual para quien los usa.
- [x] La evidencia de HECHO es `supabase/tests/database/48_contactos_de_a_uno.test.sql` en `origin/v5`.

## Notas de ejecución

- **2026-12-02, en `v5`** (sin PR, CI en pausa). Decisión del dueño (SB-07, pregunta 1 del PRD de seguridad): **sí**.
  Va después de S118 (`9798684`); el pgTAP entra con `pruebas.como_sub` de `_como.psql`, que desde S118 trae la sesión.
- **Las lecturas de `contactos` antes de la migración** (`grep -rn contactos src --include=*.js`) y cómo quedan:
  - `datos/cargar.js`, la carga: `persona_id, tarifa` con `tarifa` no nula → igual (las dos columnas siguen con grant).
  - `datos/contactos.js`, `leerContactos` (la ficha y el editor, por `pedirContacto` de `vistas/alta-editor.js`) →
    RPC `contacto_de`. `contarConDato` (Auditoría, "Salud de la base", y Kal.AI, `CAMPOS_DESPACHO`) → RPC
    `contar_con_dato`, misma interfaz (`fuera`/`suman`).
  - `datos/trabajo.js`, `guardarAltas`: el `insert` ya no pide la fila de vuelta (ni `.select`): lo escrito es la fila
    completa y queda leída (`anotarContactos`). `COLUMNAS_CONTACTO` (cargar.js) quedó sin uso y se borró.
  - `guardarContacto` (S112) ya era RPC; `importarTrabajo` la usa. Las exportaciones, "Copiar datos" y la copia local
    leen lo que hay en memoria (lo leído por la ficha): sin cambios. El importador usa la clave secreta: sin cambios.
  - No hay Realtime de `contactos` ni otra vista, RPC invoker o Edge Function que lea sus columnas sensibles.
- **Migración `20261202125936_contactos_de_a_uno.sql`:** `revoke select` de la tabla y `grant select (persona_id,
  tarifa, created_at, updated_at)`: con un grant de tabla, revocar por columna no hace nada, así que se revoca entero y
  se da por columna. `extra` también queda fuera (trae agente, nota de la planilla y lo demás de la planilla). La lista
  se escribe en la migración y el pgTAP la compara con `campos_sensibles()` (no se cruzan).
  - `contacto_de`: los ids sin repetir (`null` fuera); más de 20 → 22023; sin ids → nada y sin anotar. El tope cuenta
    la **unión** de lo leído en la última hora y lo pedido: volver a abrir a alguien ya leído no suma, y la persona 201
    da VR016 sin anotar ni devolver (la excepción deshace todo). Se anota una fila por persona y por pedido, también
    de un id sin fila en `contactos` (fue una lectura). Un `pg_advisory_xact_lock` por usuario evita que dos pedidos
    a la vez se salten el tope. Sin FK en `lecturas_contacto` (el registro queda si se borra la cuenta o la persona).
  - `contar_con_dato`: solo `rut`, `telefono`, `direccion` o `email` (las columnas de `contactos` que están en
    `campos_sensibles()`; los demás de esa lista no son columnas) → si no, 22023. Sin SQL dinámico (un `case`).
  - `contactos_vistos(user, desde)`: lo pide el "Auditoría" del slice; solo admin (`rol_actual()`, como `actividad`).
    Una fila por día en hora de Chile y una con `dia` null para el período (`grouping sets`): una persona leída dos
    días cuenta una vez en el total.
  - Las tres de public son `security invoker` en SQL y llaman a su par `security definer` de `private` (search_path
    vacío, `auth.uid()` + `es_miembro()` o `rol_actual()` adentro); EXECUTE solo `authenticated`.
  - pg_cron `limpiar-lecturas-contacto`, cada día 04:50 UTC, borra lo de más de 90 días.
- **Ficha:** VR016 → `ErrorGuardado` con motivo `tope-contactos` (`RAZONES` de `trabajo.js`); `pedirContacto` lo guarda
  como estado `'tope'` y `contactoBHTML` dice "Viste muchos contactos en la última hora: espera un rato y vuelve a
  intentarlo." con **Reintentar** (`design:ux-copy`: qué pasó y qué hacer, sin culpar a la red).
- **Auditoría:** bajo el uso de la persona elegida, "Contactos vistos": cuántos creadores distintos en el período y
  una barra por día (hasta 14). Reusa `.aud-admin` y `bar()`: sin CSS nuevo.
- **Pruebas:** pgTAP `48_contactos_de_a_uno` (rojo antes de la migración; 50 aserciones). `03_acceso` y
  `44_ediciones_sin_contacto` leían columnas sensibles como miembro: ahora por `contacto_de`. `base-local.sh todo`:
  68 archivos, 2809 aserciones en verde. Vitest de `datos/contactos.js` (las tres RPC y el VR016), `trabajo.js` (el
  alta), `ui/contacto.js` y `vistas/alta-editor.js` (estado 'tope') y `vistas/mas.js` (Contactos vistos).
- **E2E** (sin Docker, no corrieron): `contactos-a-pedido` sigue los pedidos a la tabla y a las RPC, más un test nuevo
  (la tabla no da el RUT ni deja filtrar por el teléfono; `contacto_de` sí); `s3`, `s62` y `solo-b-contacto` leen el
  contacto con `contactoDe` (nuevo en `pruebas/sesiones.mjs`, también en `fotoContacto`); `s18` pide de `contactos`
  `persona_id,tarifa` (con `*` daría 42501 antes de la RLS). `scripts/supabase-acceso-api.mjs` (CI de Supabase) igual,
  más un chequeo de que el miembro no lee el RUT. La base de mentira de la revisión visual contesta las tres RPC.
- **Revisión visual** (`origin/v5` contra el commit): 80 pares, 76 iguales. Los 4 distintos son Auditoría (claro y
  oscuro, 1280 y 390): el bloque nuevo "Contactos vistos" alarga la página 160 px (1280) y 232 px (390); nada se sale
  del ancho.
- **No confirmado:** contra un Supabase real (PostgREST con el grant por columna, el código VR016 en la respuesta y los
  E2E): en la CI de la rama cuando vuelva. Que la suite E2E entera no pase de 200 personas por hora con una misma
  cuenta (abren pocas fichas; si alguna vez pasa, la ficha dice el aviso del tope).
- **Para orden-archivos:** `docs/PRD-seguridad.md` §2, filas 6 y 16 → "Hecho (S119)", §7 la evidencia
  `48_contactos_de_a_uno.test.sql`, §10 el criterio de S119 y §11 la pregunta 1 respondida (sí, 2026-12-02); R7 queda
  con su `grep` en estas notas. `node scripts/tipos-de-la-base.mjs` vive allá: tiene que sumar `contacto_de`,
  `contar_con_dato`, `contactos_vistos` y la tabla `private.lecturas_contacto` (si mira `private`). Los pgTAP 45 y 46
  de allá que lean columnas sensibles de `contactos` como miembro tienen que pasar por `contacto_de`.

### Ajuste 2026-12-02

- **Pedido del dueño** (2026-12-02): "necesito que los usuarios puedan hacer, si es su trabajo con esa información, la
  idea es proteger para los que intenten hackear y esté esa información". Quien trabaja con los contactos no se topa
  con barreras; el tope es para una sesión robada o para quien quiera sacar la base entera.
- **Migración nueva `20261202132835_contactos_sin_tope_en_campanas.sql`** (las de antes no se tocan). Solo redefine
  `private.contacto_de` (misma firma, mismos permisos; `public.contacto_de` cambia solo su comentario):
  - Los creadores de las campañas que quien llama ve (`private.campanas_visibles()`: importadas, creadas por él o a su
    cargo; la regla de la RLS de `campana_creadores`, S81) **no cuentan para el tope**, de a uno o en grupo. El tope
    cuenta la unión de lo leído en la hora y lo pedido, `except` los `persona_id` de esas campañas.
  - **Fuera de esas campañas, el tope sube de 200 a 2000 personas distintas por hora.** Un admin, sin tope (ni el
    candado). **Todo se sigue anotando**, también lo de las campañas: Auditoría ("Contactos vistos") lo muestra igual.
  - Hasta **1000 ids por llamada** (antes 20): una campaña entera en un pedido. Es un límite del tamaño del pedido.
- **Cómo se midió el 2000.** El contacto solo se lee al abrir la ficha o el editor de alguien (una vez por persona y
  por página: `contactoLeido`); Creadores y Scouting no lo leen al listar. Con Playwright contra la base de mentira de
  la revisión visual (`npm run build:test`, `vite preview`, 40 fichas de Creadores: clic, esperar el contacto, Esc),
  **abrir y cerrar una ficha con su contacto toma 137 ms** (mediana 135, 129–172): un script por la pantalla llega a
  ~26.000 por hora. Una persona que solo hace clic, mira y cierra sin leer (3 s por ficha) llega a 1200 por hora; el
  trabajo intenso de verdad (6 a 10 s por ficha) a 360–600. **2000 es más de 3 veces el trabajo intenso y queda sobre
  lo que una persona alcanza a abrir**; la base entera (~6.500) sigue tomando más de 3 horas y queda en Auditoría. No
  se pudo medir con el uso real: el MCP de producción contestó "Database is possibly not accessible" (Supabase
  pausado); la consulta para confirmarlo está abajo.
- **Qué lee contactos en grupo** (el inventario de arriba, revisado de nuevo con `grep` de `contacto`, `telefono`,
  `rut`, `direccion` y `email` en `src/`): **ninguna función del Radar baja contactos de varias personas.** La ficha
  y el editor piden los ids de una persona (los de una fundida, juntos); el Excel del lote nunca lleva el contacto
  (`calculo/lote.js`); "Descargar envíos" lee las respuestas del formulario (`leerEnvios`), no `contactos`; "Con
  teléfono" y los demás de la Salud de la base (Más) y Kal.AI ("¿Qué me falta para poder despachar?") cuentan con
  `contar_con_dato`, sin filas y sin tope; el alta escribe sin pedir la fila de vuelta. Por eso la app no cambia de
  llamada: el límite de 1000 deja lista la lectura de una campaña entera si alguna pantalla la necesita.
- **El aviso** (`design:ux-copy`: qué pasó, qué hacer, sin culpar): en la ficha, "Por seguridad, los contactos de
  creadores fuera de tus campañas quedaron en pausa: en la última hora se abrieron más de 2.000 con esta cuenta. Se
  reanudan solos antes de una hora y los de tus campañas siguen a la vista. Si no fuiste tú, avisa a un admin." con
  **Reintentar**; el mensaje del error (`RAZONES`, VR016): "Contactos fuera de tus campañas en pausa por seguridad
  (más de 2.000 en la última hora): se reanudan solos antes de una hora."
- **Pruebas:** pgTAP nuevo `49_contactos_sin_tope_en_campanas` (rojo antes de la migración: "hasta 20 personas por
  pedido"; 15 aserciones): con 1999 fuera en la hora, un miembro lee de una vez los 1000 creadores de su campaña, dos
  veces; la persona 2000 fuera pasa y la 2001 da VR016; la campaña de otra persona cuenta como fuera; en el tope, los
  de su campaña y los ya leídos siguen; lo de hace dos horas no cuenta; un admin con 5000 en la hora sigue leyendo;
  sin membresía, 42501; lo frenado no se anota y lo leído sí. `48_contactos_de_a_uno` con los números nuevos (1001 ids,
  la persona 2001). `base-local.sh todo`: 69 archivos, 2824 aserciones en verde. Vitest de `ui/contacto.js` y
  `datos/contactos.js` con el texto nuevo. Los E2E no dependen del número.
- **Riesgo que queda (decisión del dueño):** un miembro puede crear una campaña y sumarle creadores; los de esa campaña
  se leen sin tope. Una sesión robada podría sacar así la base, pero queda a la vista: la campaña con cientos de
  creadores, el lote en la actividad y cada lectura en "Contactos vistos". Cerrarlo del todo choca con el pedido (sin
  tope en las campañas); un tope a lo recién agregado solo lo atrasa una hora. Si se quiere más, un aviso a los admins
  cuando alguien suma cientos de creadores a una campaña de una vez.
- **No confirmado:** el uso real por hora (cuando Supabase despierte, como admin y solo conteos:
  `with f as (select user_id, detalle->>'persona_id' pid, creado from actividad where tipo = 'ficha') select max((select
  count(distinct b.pid) from f b where b.user_id = a.user_id and b.creado > a.creado - interval '1 hour' and b.creado
  <= a.creado)) from f a;` → tiene que quedar muy bajo 2000); que las fundidas sumen pocas veces más de un id (los ids
  que no son el de `campana_creadores` cuentan como fuera; con 2000 no importa); el VR016 contra un PostgREST real.
