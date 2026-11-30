# S5 — Reporte de campaña y crear campaña

**Ola 1 · P0 · Rama:** `s5-reportes-campanas` · **Requiere:** S0 mergeado

> **Prompt para Conductor:**
> Lee `CLAUDE.md` y `docs/historia/slices/S5-reportes-y-campanas.md`, y ejecuta el slice S5. Primero el test que falla y después el arreglo. Solo toca `REPORTES` (reporte de campaña) y `CREAR CAMPAÑA`. Los tests usan `abrirRadar` y `enRadar` de `pruebas/radar.mjs` (ver "Cómo probar" en `CLAUDE.md`). El plan ya está aprobado; no hace falta diseño previo.

## Dónde

- `/* ================= REPORTES ================= */`: la función que arma el reporte de campaña
  (contiene `const posts = P.flatMap(p => (p.top_posts||[])…`).
- `/* ================= CREAR CAMPAÑA ================= */`: donde se registra la campaña
  (`cpsLeer()`, `guardadas.some(x => x.id === cod)`), el cálculo de `hasta` y el brief copiable
  (`#fCopyB`).

## Bugs

### 5.1 "Mejores piezas" mezcla campañas
`posts` toma `top_posts` de **todas** las personas. Las piezas no traen el nombre de la campaña:
`top_posts[]` tiene `fecha`, `network`, `emv_clp`, etc.

**Esperado:** quedarse solo con piezas de personas que participaron en la campaña (`gente`, que ya
filtra por `hist[].c === c.nombre`) **y** con `fecha` entre `c.desde` y `c.hasta`, inclusive. Si la
campaña no tiene fechas, usar solo el filtro por persona.

### 5.2 La activación no cuadra con su texto
Se calcula `activos / perfiles` (28/54 = 51,9 %, igual que `bench.activacion`), pero el texto dice
"de **{influencers}** creadores invitados" (41).

**Esperado** (pregunta abierta 2 del PRD): mantener el cálculo y corregir el texto para que nombre los
perfiles, por ejemplo: "De 54 perfiles invitados (41 creadores) publicaron 28 (52 %)". El número y la
frase tienen que usar el mismo denominador.

### 5.3 "Campaña creada" cuando no se guardó nada
Si el código (`cliente-nombre`) ya existe, no se guarda nada, pero el flujo sigue y dice que se creó.

**Esperado:** avisar que ya existe una campaña con ese código y ofrecer cambiar el nombre. No mostrar
el flujo de éxito.

### 5.4 El brief usa las piezas globales, no las de cada creador
El brief escribe `Piezas por creador: ${$('cPiezas').value}`, aunque cada creador puede tener su
propio número de piezas en la selección.

**Esperado:** si todos tienen el mismo valor, mostrar ese valor. Si no, listar las piezas de cada uno
en su línea de "INVITADOS".

### 5.5 Fecha de término en UTC
`hasta` se calcula con `toISOString()`, que es UTC. **Esperado:** usar la fecha local, como `hoyISO`,
o el helper que ya formatea las fechas locales en esta sección.

## Fuera de alcance
La espera artificial del loader (~3,5 s), el rediseño del reporte y los reportes de cartera y costos.

## Criterios de aceptación
- [ ] Test: con una segunda campaña simulada con `enRadar` (agregándola a `M.campanas` y a `hist` de algunas personas), con piezas fuera del rango de fechas, el reporte de la primera no las muestra.
- [ ] Test: el texto de activación del reporte usa el mismo denominador que el porcentaje mostrado.
- [ ] Test: crear dos veces una campaña con el mismo cliente y nombre muestra el aviso y no el flujo de éxito.
- [ ] `npm test` en verde y las vistas Reportes y Crear campaña sin errores de consola.

## Riesgo de conflicto
Bajo. `CREAR CAMPAÑA` y `REPORTES` no las toca otro slice de la Ola 1.
