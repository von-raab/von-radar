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
- [ ] Por la API, un miembro no lee RUT, teléfono, dirección ni correo de `contactos` sin la RPC.
- [ ] La RPC devuelve de a pocos, con tope por hora, y cada lectura queda en Auditoría (sin el dato).
- [ ] La ficha, el alta, el editor, Auditoría y Kal.AI siguen igual para quien los usa.
- [ ] La evidencia de HECHO es `supabase/tests/database/48_contactos_de_a_uno.test.sql` en `origin/v5`.

## Notas de ejecución
