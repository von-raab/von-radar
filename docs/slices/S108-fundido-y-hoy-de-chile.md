# S108 — El creador fundido y el "hoy" de Chile

**Rama:** `s108-fundido-y-hoy-de-chile` · **Base:** `v5` · **Requiere:** la v5 (S97 y S102) · **Tamaño:** M ·
**Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S108`. Si no dice `LISTO`, detente y reporta el
> mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-1-arreglos.md` (§2.1, §5.3 y §5.4), `docs/arquitectura/creadores-y-scouting.md`,
> `docs/arquitectura/historial-avisos-mi-dia.md`, `docs/slices/S86-historial-y-notas.md` y este archivo, y ejecuta el
> slice S108.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`.

## Por qué
Un creador **fundido** (sus filas `ig:` y `tt:` juntas) toma como id el de la cuenta con más seguidores, y ese id
cambia cuando un import da vuelta las cifras. Todo lo de la v5 que se guarda con un solo id (notas, Historial,
favorito, recordatorios, etiquetas de personalidad) queda colgando del viejo y la ficha no lo encuentra; y aunque no
cambie, la ficha nunca muestra lo anotado con el otro id (C3). Lo de campaña ya usa todos los ids
(`private.familia`): la v5 rompió esa convención en lo nuevo. Al lado, Mi día mezcla la fecha del aparato con la de
Chile (C6); el verificador pidió arreglarlo en `hoyISO`, para toda la app.

## Qué hacer

### C3, el creador fundido
- **Id estable (`src/calculo/personas.js`, `fundirPersonas`):** la plantilla base se elige de forma estable, sin
  mirar seguidores: la de origen manual si hay, si no la de menor id. La **foto** y las cifras pueden seguir viniendo
  de la medida con más seguidores; el **id** no. Ojo: para los fundidos que hoy tienen de base la cuenta con más
  seguidores, el id cambia **una vez**; por eso el punto siguiente es obligatorio.
- **Todos los ids llevan a la persona (`src/estado.js`):** `PID` guarda cada id de `p.ids`, no solo `p.id`. Con eso
  `tituloFicha` (`vistas/favoritos.js`), `nombreFicha` y `conIds` (`vistas/recordatorios.js`), `persDe`
  (`vistas/alta-editor.js`) y las etiquetas de personalidad (`PERS`, juntando lo de todos los ids) encuentran a la
  persona con cualquiera de sus ids. Revisa con `grep` cada `PID.get(`.
- **El Historial de toda la familia (base):** `linea_de_tiempo` con `p_tipo = 'persona'` lee los eventos y las notas de
  `private.familia(v_persona)` en vez de `persona_id = v_persona` (misma firma: el Radar no cambia la llamada). Las
  notas nuevas se crean con `p.id` (ya estable).
- `src/vistas/ficha.js` (`montarHistorial`): sin cambios si la base resuelve la familia; si no, pasar el id estable.

### C6, el "hoy" de Chile
- `src/ui/fechas.js`: `hoyISO` (e `isoMas`, `diaMas`) con la fecha de `America/Santiago` (`Intl.DateTimeFormat`,
  como `partesChile`/`diaDeChile` de `calculo/`). Revisa los ~20 lugares que lo usan y el comentario de
  `calculo/midia.js`. Sin cambiar lo que se guarda (las fechas siguen siendo `YYYY-MM-DD`).

## Test primero
- `src/calculo/personas.test.js`: `agruparPersonas` con dos cuentas cuyos seguidores se cruzan entre dos imports deja
  el **mismo** `p.id`; `p.ids` trae los dos.
- `src/estado.test.js` (o el de la vista): `PID.get` con el id de la otra cuenta devuelve la persona fundida;
  `tituloFicha` de un favorito guardado con el id viejo encuentra el nombre.
- pgTAP `NN_historial_familia.test.sql` (evidencia de HECHO): nota y evento guardados con `ig:x`, `linea_de_tiempo`
  pedida con `tt:x` (misma familia) los trae; otra persona no.
- `src/ui/fechas.test.js`: con `process.env.TZ` en `Europe/Madrid` y el reloj a las 21:00 de Chile del 4 de
  diciembre, `hoyISO()` = `2026-12-04`; a las 23:30 de Chile sigue siendo el 4.

## Cómo verificar
- `bash scripts/base-local.sh todo` en verde; la lista de "Antes de empujar" de `CLAUDE.md` con
  `npx vitest run --testTimeout=120000` (C6 puede mover tests de fechas: arregla el test solo si probaba la zona del
  aparato, nunca un umbral).
- `npm run revision-visual -- origin/v5 --detalle`: no debería cambiar nada; si cambia una fecha, explícalo.

## Qué toca la base
Una migración con la nueva versión de `public.linea_de_tiempo` (misma firma) que usa `private.familia`. Sección en
`docs/salida-v5.md` (prevuelo: cuántas personas comparten `clave_usuario`, solo el conteo; vuelta atrás: la versión
anterior) y la cuenta de migraciones al día.

## Criterios de aceptación
- [ ] El id de un creador fundido no cambia con los seguidores.
- [ ] Notas, Historial, favorito, recordatorios y etiquetas se encuentran con cualquiera de sus ids.
- [ ] La ficha muestra el Historial de toda la familia.
- [ ] "Hoy" es la fecha de Chile en toda la app, cualquiera sea la zona del aparato.
- [ ] La evidencia de HECHO es `supabase/tests/database/*historial_familia*.test.sql` en `origin/v5`.

## Notas de ejecución
