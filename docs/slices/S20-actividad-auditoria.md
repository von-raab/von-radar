# S20 — Actividad por usuario y configuración del equipo

**Ola C · P1 · Rama:** `s20-actividad` · **Requiere:** S18 · **Paralelo con:** S19, S21

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S20`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/PRD-fase2-solido-seguro-supabase.md` (§4 y §7) y `docs/slices/S20-actividad-auditoria.md`, y ejecuta el slice S20. Primero el test que falla, después la implementación. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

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
   `docs/slices/S19-modelo-del-trabajo-del-equipo.md`).
6. Eventos sin datos personales: ids y tipos, nunca textos de contacto.

## Criterios de aceptación
- [ ] Test: abrir 3 fichas y buscar 2 veces → un admin ve 3 y 2 en Auditoría para ese usuario.
- [ ] Test: un miembro `equipo` no puede guardar la configuración (UI y RLS); un `admin` sí, y otro usuario la ve al recargar.
- [ ] Test: la cola no pierde eventos al ocultar la pestaña.
- [ ] `grep -rn "radar_uso\|radar_cfg\|radar_form\|radar_noti" src` da 0 (salvo en el importador de S19).

## Riesgo de conflicto
Medio con S19 en "Más": mergear después de S19.
