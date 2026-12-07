# S20 — Actividad por usuario y configuración del equipo

**Ola C · P1 · Rama:** `s20-actividad` · **Requiere:** S18 · **Paralelo con:** S19, S21

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S20`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§4 y §7) y `docs/historia/slices/S20-actividad-auditoria.md`, y ejecuta el slice S20. Primero el test que falla, después la implementación. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Qué hacer
1. **Actividad:**
   - `src/datos/actividad.js` registra en `actividad` los mismos eventos que hoy cuenta `USO`: sesión, vista,
     ficha, búsqueda, duelo, campaña, alta y edición, más el tiempo con la pestaña visible.
   - Agrupa los envíos: cola con flush cada 30 s y al ocultar la pestaña (`visibilitychange`), para no hacer una
     petición por evento.
2. **Auditoría:** lee de `actividad`, por persona del equipo y por período (solo admin). Se elimina `radar_uso`.
3. **Configuración del equipo:**
   - `CFG`, fórmulas y noticias se leen de `config_equipo`.
   - Solo un admin puede guardarlas. Guardar aplica los cambios a todos al recargar, e invalida los cachés de
     estadística (`invalidarCachesER`).
4. **Saneo de la configuración:** hoy `CFG_RANGO` corrige los valores fuera de rango al leer y **reescribe**
   `localStorage`. Con `config_equipo`, sanea en memoria; solo un `admin` persiste la corrección. Un miembro `equipo` no
   tiene permiso de escritura, y el intento fallaría o ensuciaría la consola.
5. **`radar_uso` cambia de significado:** hoy mide un navegador y en `actividad` mide a una persona. Los contadores que
   lleguen en un archivo de S11 no se pueden atribuir a nadie con certeza: no se importan como actividad (ver
   `docs/historia/slices/S19-modelo-del-trabajo-del-equipo.md`).
6. Eventos sin datos personales: ids y tipos, nunca textos de contacto.

## Criterios de aceptación
- [ ] Test: abrir 3 fichas y buscar 2 veces → un admin ve 3 y 2 en Auditoría para ese usuario.
- [ ] Test: un miembro `equipo` no puede guardar la configuración (UI y RLS); un `admin` sí, y otro usuario la ve al recargar.
- [ ] Test: la cola no pierde eventos al ocultar la pestaña.
- [ ] `grep -rn "radar_uso\|radar_cfg\|radar_form\|radar_noti" src` da 0 (salvo en el importador de S19).

## Riesgo de conflicto
Medio con S19 en "Más": mergear después de S19.

## Notas de ejecución
- **Sin migración nueva:** `config_equipo` y `actividad` ya tenían columnas, GRANT y RLS desde S16 (pgTAP en
  `03_acceso.test.sql`). El seed suma `ficticio.actividad@vonraab.com` (`equipo`), que usa solo el E2E de Auditoría para
  que otros tests no le sumen actividad.
- **Cola:** `datos/actividad.js`. El tiempo se junta y sale como un evento `tiempo` cada 5 minutos o al ocultar la
  pestaña; los envíos a `actividad` van con `keepalive` (`datos/cliente.js`) para que lleguen aunque se cierre. Un envío
  fallido vuelve a la cola; uno rechazado por permiso se descarta. "Salir" manda lo pendiente antes de cerrar la sesión.
- **Configuración:** se guarda solo lo que difiere del valor medido y de la fórmula original, con la versión leída. La
  lista descriptiva del equipo (`radar_equipo`) también pasó a `config_equipo.equipo`, como pedía el modelo de S19.
- **E2E:** los tests de estadística que guardan el tope ahora entran como admin y contestan el guardado sin tocar la base
  (`configSinGuardar`). Los de USO de `detalles-uso.spec.mjs` miran `actividadDeSesion()` y `actividadTiempo()`; el de
  "Auditoría muestra las campañas creadas" pasó a `s20-actividad-config.spec.mjs` y el de la fecha local de `USO` se fue
  con `radar_uso`.
- **Seed:** `config_equipo.cfg` pasó a `{}` (traía `costo_creador: 50000`, que la app no leía hasta S20 y rompía los
  E2E de scouting) y las noticias de ejemplo tienen la forma que pinta el Home.
- **Playwright:** el único test que escribe de verdad `config_equipo` (`s20-config-compartida.spec.mjs`) corre en el
  proyecto `config-compartida`, que depende de `chromium`: al final y solo.
