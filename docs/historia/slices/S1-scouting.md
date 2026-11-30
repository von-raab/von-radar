# S1 — Ranking y selección de scouting

**Ola 1 · P0 · Rama:** `s1-scouting` · **Requiere:** S0 mergeado

> **Prompt para Conductor:**
> Lee `CLAUDE.md` y `docs/historia/slices/S1-scouting.md`, y ejecuta el slice S1. Por cada bug, primero un test que falle y después el arreglo. Solo toca la sección `SCOUTING: LA PROPUESTA PARA EL CLIENTE` de `index.html`. Los tests usan `abrirRadar` y `enRadar` de `pruebas/radar.mjs` (ver "Cómo probar" en `CLAUDE.md`). El plan ya está aprobado; no hace falta diseño previo.

## Dónde

Sección `/* ================= SCOUTING: LA PROPUESTA PARA EL CLIENTE ================= */`.
Funciones: `scCosto`, `scAlcance`, `scProponer` (dentro de ella está `const puntaje`) y el listener
`input` de `#scAdd`, dentro de la función que pinta la selección.

## Bugs

### 1.1 Los creadores con tarifa nunca entran a la propuesta
```js
const puntaje = p => { const a = scAlcance(p), c = scCosto(p);
  return (c > 0 ? a/c : a) * … };
```
`CFG.costo_creador` vale 0 por defecto, así que solo los 12 creadores con `contacto.tarifa` tienen
costo. Su puntaje es alcance/costo (~0,05) y el de los demás es el alcance bruto (miles): los que tienen
tarifa quedan siempre al final. Además, con presupuesto, los de costo 0 "caben gratis" y la lista se
llena hasta 40 sin gastar nada.

**Comportamiento esperado** (respuesta por defecto a la pregunta abierta 1 del PRD; si negocio decide
otra cosa, se ajusta):
- Las dos escalas no se mezclan:
  - **Sin presupuesto (canje):** se ordena a todos por `puntaje` de alcance, con los multiplicadores
    actuales (`ficha_envio` y `sc`), y la tarifa no penaliza.
  - **Con presupuesto:** los creadores con costo > 0 se ordenan por alcance por peso. Los de costo 0 se
    ordenan por alcance y **no consumen presupuesto, pero tienen un cupo** (por ejemplo, el mismo tope
    de 12 que ya usa el canje). Así el presupuesto se gasta en quienes cobran.
- La UI debe dejar claro cuántos de los seleccionados son pagados y cuántos son canje, si eso ya
  existe en el resumen. Si no existe, no lo agregues en este slice.

### 1.2 "Agregar a mano" agrega antes de terminar de escribir
En el listener `input` de `#scAdd`: si el texto parcial coincide exacto con un usuario, ese usuario se
agrega en el momento. Al escribir "ana" camino a "ana_m", entra "ana".

**Esperado:** se agrega solo al confirmar, con Enter o con el evento `change` al elegir del `datalist`.

### 1.3 Usuario repetido: se agrega el primero que encuentra
`P.find(x => x.u === …)` toma la primera persona con ese usuario, y hay 9 usuarios repetidos en la base.

**Esperado:** si hay más de una coincidencia, mostrar las opciones con su red o seguidores en el
`datalist` usando un valor único (por ejemplo, el id), o avisar que el usuario es ambiguo. No elegir uno
al azar.

## Fuera de alcance
Rendimiento de `scProponer` (llamar `alcEsp` dentro del sort), la duplicación del resumen
(`ps`/`alc`/`emv`) y el texto de la propuesta.

## Criterios de aceptación
- [ ] Test: con presupuesto suficiente para incluir al menos un creador con tarifa, la propuesta incluye creadores con tarifa.
- [ ] Test: el gasto total de la propuesta nunca supera el presupuesto, y los de costo 0 no superan su cupo.
- [ ] Test: sin presupuesto, la propuesta tiene como máximo 12 creadores, igual que hoy.
- [ ] Test: escribir un prefijo de otro usuario en `#scAdd` no agrega a nadie; confirmar sí agrega.
- [ ] `npm test` en verde y sin errores de consola en la vista Scouting.

## Riesgo de conflicto
Bajo: solo la sección de scouting.
