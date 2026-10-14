# S19 — Modelo del trabajo del equipo: de `localStorage` a Supabase

**Nota de ejecución del slice [S19](S19-trabajo-compartido.md).** Resuelve el punto que el slice delega
("`radar_pers`, `radar_aud_*` → columnas `jsonb` o tablas hijas de `personas`: **decide y documenta**") y deja el
inventario completo de claves, que es la entrada del esquema de [S16](S16-supabase-esquema-rls.md) y del importador
de [S17](S17-importador.md).

**Escrito antes de implementar S19**, porque S19 está bloqueado por S18 (ver "Estado" al final) y porque S16 necesita
estas columnas hoy para no tener que migrar el esquema después.

## 1. Inventario real de claves

Lo que hay hoy en `index.html` (`grep -oE "radar_[a-z0-9_]+"`): 17 claves fijas más la familia dinámica
`radar_aud_<id>|<red>`. La columna "grano" es lo que decide si va a `personas`, a `cuentas` o a una tabla propia.

| Clave | Forma | Grano | Destino |
|---|---|---|---|
| `radar_edits` | `{ [personaId]: {campo: valor} }` | persona × campo | tabla `ediciones` (con autor y fecha) |
| `radar_manuales` | `[{u, nom, red, seg, er, comuna, nicho, telefono, email, rut, direccion, tarifa}]` | persona | `personas` (`origen='manual'`) + `cuentas` + `contactos` |
| `radar_pers` | `{ [personaId]: string[] }` | persona | **`personas.personalidad jsonb`** (ver §2) |
| `radar_aud_<id>\|<red>` | `{ [campo]: string }`, ~16 campos numéricos + 6 listas en texto libre | **cuenta** (persona × red) | **`cuentas.audiencia_manual jsonb`** (ver §2) |
| `radar_propuestas` | `[{brief, seleccion, …}]` | propuesta | `propuestas` (`owner`, `estado`, `version`) |
| `radar_campanas` | `[{tipo, hasta, …}]` | campaña | `campanas` (+ `campana_creadores`, `piezas`) |
| `radar_cfg` | `{}` parcial sobre `CFG` | equipo | `config_equipo` (S20) |
| `radar_form` | `{}` fórmulas | equipo | `config_equipo` (S20) |
| `radar_noti` | `[]` noticias | equipo | `config_equipo` (S20) |
| `radar_uso` | `{desde, sesiones, vistas, fichas, busquedas, duelos, campanas, altas, seg, ultima}` | dispositivo → **usuario** | `actividad` (S20) |
| `radar_equipo` | `[{n, rol, acceso}]` | equipo | `config_equipo` (S20) — ver §3 |
| `radar_tend` | `'1'`/`'0'` | dispositivo | **se queda local** |
| `radar_tut` | `'1'` | dispositivo | **se queda local** |
| `radar_er_v2` | `'1'` | marca de migración | **no viaja**: es local y S19 la reimplementa al importar |
| `radar_tema`, `radar_son`, `radar_intro`, `radar_intro_modo` | preferencias | dispositivo | **se quedan local** |

## 2. La decisión que pide S19

### `radar_pers` → `personas.personalidad jsonb` (columna, no tabla hija)

Es una lista corta de etiquetas de un vocabulario cerrado (`PERS_OPC`, 14 valores), al grano exacto de `personas`, y
siempre se lee y se escribe entera (`persToggle` reemplaza el arreglo completo). Una tabla hija solo agregaría un
`join` por ficha sin dar nada: no se consulta "quién es carismático" por índice, no lleva historial propio y no tiene
atributos más allá del valor. Columna `jsonb` con default `'[]'`.

### `radar_aud_*` → `cuentas.audiencia_manual jsonb` (columna aparte, **no** dentro de `cuentas.audiencia`)

Dos cosas que conviene no mezclar:

- **El grano es la cuenta, no la persona.** La clave es `radar_aud_<personaId>|<red>`, y la vista de audiencia
  trabaja por red. Va en `cuentas`, no en `personas`.
- **Tiene que ser una columna distinta de `cuentas.audiencia`.** S16 define `cuentas.audiencia jsonb` para la
  audiencia que trae el import, y S17 hace `upsert` idempotente sobre `cuentas`. Si el análisis manual viviera en esa
  misma columna, la siguiente corrida del importador lo borraría — justo lo que S17 promete que no pasa ("no toca
  nada creado por el equipo"). Separarlas deja la regla simple: **el importador escribe `audiencia`, el equipo escribe
  `audiencia_manual`, y la UI superpone la segunda sobre la primera.**

El contenido se guarda **crudo, como lo tipeó el equipo** (los campos de `A_NUM` y las listas de `A_LIS` son texto
libre que `aParse` interpreta al mostrar). Guardar el texto y no el parseo conserva lo que la persona escribió y deja
que la regla de parseo cambie sin perder el original.

## 3. Huecos de la tabla del slice

La tabla de `S19-trabajo-compartido.md` dice que "en `localStorage` quedan solo `radar_tema`, `radar_son` y
`radar_intro*`", pero no clasifica cinco claves que sí existen:

- **`radar_tend` y `radar_tut`** son del dispositivo (un interruptor de demo y "ya vi el tutorial"). Se quedan
  locales. Hay que agregarlas a la lista de excepciones, o el criterio "`grep -rn "localStorage" src` solo en el
  `store` de preferencias" se cumple igual pero la frase del slice queda incompleta.
- **`radar_er_v2`** es la marca de una migración local ya aplicada. No viaja a Supabase: S19 la necesita solo para
  decidir si al importar un archivo de S11 hay que aplicarle la regla (punto 3 del slice).
- **`radar_equipo`** es texto descriptivo de roles que se edita en "auditoría" (`{n, rol, acceso}`). **No es
  `miembros`**: no tiene `user_id`, no da acceso a nada y no debe confundirse con la autorización real. Va a
  `config_equipo` como contenido editable.
- **`radar_uso`** pasa a `actividad` (S20), pero cambia de significado: hoy mide *este navegador* y pasa a medir *este
  usuario*. Los contadores acumulados que traiga un archivo de S11 no se pueden atribuir con certeza a nadie; S19 los
  importa como actividad del usuario que importa, o los descarta. Queda por decidir con S20.

## 4. Lo que S16 tiene que incluir para que S19 sea ejecutable

- `personas.personalidad jsonb not null default '[]'`
- `cuentas.audiencia_manual jsonb not null default '{}'` (además de `cuentas.audiencia`)
- `propuestas` y `campanas` con `version int not null default 1` y `updated_at`, más el `RETURNING` o el conteo de
  filas que permita detectar el conflicto de versión sin leer de nuevo.
- Política de UPDATE que no pise: el `where` incluye `version = <la leída>`; 0 filas afectadas = conflicto.

## 5. Estado

**S19 no se puede implementar todavía.** Requiere S18 (login y capa `datos/`), que requiere S15 y S16. Al
2026-10-14, `main` está en `bce58dd` y no existen `src/`, `supabase/`, Vite ni supabase-js: las olas B (S12–S15) y C
(S16–S18) no tienen ningún commit. Este documento es la parte de S19 que sí se puede adelantar sin inventar el
esquema que le toca definir a S16.
