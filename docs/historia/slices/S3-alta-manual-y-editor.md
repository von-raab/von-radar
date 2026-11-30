# S3 — Alta manual y editor de plantillas

**Ola 1 · P0 · Rama:** `s3-alta-y-editor` · **Requiere:** S0 mergeado

> **Prompt para Conductor:**
> Lee `CLAUDE.md` y `docs/historia/slices/S3-alta-manual-y-editor.md`, y ejecuta el slice S3. Primero un test que falle y después el arreglo, en un commit por bug. Solo toca las secciones `PERSONALIDAD Y ALTA MANUAL` y `EDITAR LA PLANTILLA`. Los tests usan `abrirRadar` y `enRadar` de `pruebas/radar.mjs` (ver "Cómo probar" en `CLAUDE.md`). El plan ya está aprobado; no hace falta diseño previo.

## Dónde

- `/* ================= PERSONALIDAD Y ALTA MANUAL ================= */`: `manAPersona`, la línea
  `manLeer().forEach(…)` que enchufa los manuales al arrancar, y el botón guardar de `abrirAlta`.
- `/* ================= EDITAR LA PLANTILLA ================= */`: `aplicarEdit`, `abrirEditor`
  (con `orig`), `edGuardar` y la migración de ids (el bucle sobre `localStorage`).

## Bugs

### 3.1 Los creadores manuales quedan rotos al recargar
Los manuales se agregan a `P` **después** del `P.forEach` que asigna `tier` y `chl` y después de
`recalcER()`. Al recargar quedan con la clase `t-undefined`, `erOk` indefinido y "engagement a revisar".
El flujo de alta sí recalcula; la carga al arrancar no.

**Esperado:** después de enchufar los manuales al arrancar, completar los mismos derivados que el flujo
de alta (`tier`, `chl`, los valores por defecto de `VACIO()` y `recalcER()`). Extrae una función común
(por ejemplo, `prepararPersona(p)`) y úsala en los dos lugares.

### 3.2 El chequeo de duplicado no detecta mayúsculas ni otras redes
`if (P.some(p => p.u === u))` distingue mayúsculas y solo mira `p.u`.

**Esperado:** comparar el usuario normalizado (minúsculas, sin `@`, con la misma normalización que
usa `fundirPersonas`) contra `p.u` **y** contra `p.cuentas[].u`.

### 3.3 Engagement "0.8" se guarda como 80 %
En `manAPersona` y en `aplicarEdit` se usa `+er > 1 ? er/100 : er`, así que "0.8" se toma como 80 %.

**Esperado** (pregunta abierta 4 del PRD): el campo se interpreta **siempre en %**, así que "0.8"
es 0,8 % y "4,5" es 4,5 % (acepta coma decimal). Usa un helper único, `erDesdePct(texto)`, en los dos
lugares. Si el campo tiene una etiqueta o placeholder, que diga "%".

### 3.4 Borrar un dato en el editor no se refleja hasta recargar
`aplicarEdit` solo aplica los campos con valor (`if (e.foto)`, `if (e.comuna)`, …). Si se quita la foto o
se vacía un campo, el valor anterior sigue en memoria.

**Esperado:** al guardar, los campos vaciados vuelven al valor **original** de la base. Para eso hay
que conservar los originales (ver 3.5).

### 3.5 "En la base:" muestra el dato ya editado
`orig()` en `abrirEditor` lee la `p` ya modificada.

**Esperado:** guardar una copia de los campos editables originales la primera vez que se edita una
persona (por ejemplo, en `p._orig`), y que `orig()` y la restauración de 3.4 usen esa copia.

### 3.6 Editar los seguidores rompe a las personas fusionadas
Solo se cambia `cuentas[0].seg`, así que en una persona con varias cuentas la suma ya no cuadra con
`p.seg`.

**Esperado:** si la persona tiene una sola cuenta, actualizar esa cuenta. Si tiene varias, no tocar
`cuentas[].seg`, guardar el valor editado como total en `p.seg` y anotar en el editor que el valor
reemplaza la suma de todas las redes.

### 3.7 La migración de claves se puede saltar claves
El bucle hace `setItem`/`removeItem` mientras recorre `localStorage` por índice.

**Esperado:** primero juntar las claves (`Object.keys(localStorage)` o un bucle que las copie) y
después migrar.

## Fuera de alcance
La fusión por usuario entre redes distintas (pregunta abierta 5), la duplicación de copiar al
portapapeles y el diseño del editor.

## Criterios de aceptación
- [ ] Test: dar de alta un creador manual, recargar y verificar que tiene `tier` definido, `erOk` booleano y la carta sin `t-undefined`.
- [ ] Test: dar de alta "Foo" cuando existe "foo" muestra el aviso de duplicado. Lo mismo si "foo" solo existe en `cuentas[].u` de otra persona.
- [ ] Test: `erDesdePct('0.8') === 0.008`, `erDesdePct('4,5') === 0.045` y `erDesdePct('') === null`.
- [ ] Test: editar la comuna, luego vaciarla y guardar: la persona vuelve a la comuna original sin recargar.
- [ ] Test: después de editar, `orig('comuna')` sigue devolviendo el valor original.
- [ ] `npm test` en verde y la ficha y el editor sin errores de consola.

## Riesgo de conflicto
Bajo. La zona va de `PERSONALIDAD…` hasta antes de `CREAR CAMPAÑA` y ningún otro slice la toca.
