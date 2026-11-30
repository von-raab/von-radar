# S15 — Extraer vistas B: scouting, campañas, audiencia, estadística, reportes y "más"

**Ola B · P1 · Rama:** `s15-vistas-b` · **Requiere:** S13 · **Paralelo con:** S14

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S15`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§4 y §7) y `docs/historia/slices/S15-vistas-b.md`, y ejecuta el slice S15. Cero cambios de comportamiento, salvo 15.4. Commits separados: mover código, borrar código muerto y optimizar. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Qué hacer
1. Mueve a `src/vistas/`:
   - `scouting.js`;
   - `campanas.js`: lista y crear campaña;
   - `audiencia.js`;
   - `estadistica.js`: `pintarEst`, gráficos y el panel "?";
   - `reportes.js`;
   - `mas.js`: configuración, fórmulas, glosario, auditoría, despacho y exportar datos (S11);
   - `kalai.js`: tutorial y preguntas.

   Usa `estado.js` (S14). Si S14 todavía no está mergeado, créalo con las mismas exportaciones y anótalo en el PR.
2. **Gráficos:** los ejes, las marcas y los atributos de fuente se repiten en los gráficos SVG. Extrae un helper
   `ejeX` en `src/ui/graficos.js`.
3. **Código muerto de esta zona.** Confírmalo con grep:
   - `rangoPlot` y `dispersion`, con sus ramas `svg[data-disp]` y `svg[data-rango]` del tooltip;
   - `window.__grafFmt` y `window.__rangoFmt` (fuga: acumulan una entrada por render);
   - `razon`;
   - `porTramo` y `conDatos` en `pintarEst`;
   - el handler `[data-tr]`;
   - `radar_tut` (se escribe y no se lee);
   - las poses de Kal.AI `hola` y `senala2` (~100 KB);
   - las clases CSS `doslistas`, `pareto`, `paretolbl`, `pasos3`, `tutbox`, `tutcab`, `p3`, `cond` y `numanim`.
4. **Rendimiento de Estadística:** memoiza los universos de `VARS` por `varId` + `CFG.er_tope`, invalidándolos con
   `invalidarCachesER`. Cada cambio no debe recorrer otra vez las ~13 mil cuentas. Mide antes y después.

5. **Duplicación con el importador (S17):** `importador/mapeo.js` repite el agrupamiento de personas de `main.js`
   (`agruparPersonas`). Muévelo a `src/calculo/personas.js` y haz que `main.js` y el importador usen esa única versión.
   Los tests del importador siguen en verde.

## Criterios de aceptación
- [ ] Los E2E pasan sin cambiar aserciones; 0 errores de consola.
- [ ] `grep -rn "__grafFmt\|__rangoFmt\|rangoPlot\|dispersion" src` da 0.
- [ ] El bundle pesa ≥ 100 KB menos (por las poses) y el PR lo reporta.
- [ ] Test: cambiar `eSeg` 10 veces no recalcula los universos (contador espiado con `enRadar`).
- [ ] Menos warnings de lint que después de S13.

## Riesgo de conflicto
Medio con S14 en las importaciones de `main.js` y `estado.js`: se resuelve conservando ambas.

## Notas de ejecución
- Vistas nuevas en `src/vistas/`: `campanas`, `audiencia`, `estadistica`, `scouting`, `reportes`, `mas` y `kalai`, cada una con su `montar…()`. El menú Más (`cerrarMas`) y los botones de tutorial, entrada y exportar se quedan en `main.js`, que es su dueño. `numCL` pasó a `ui/formato.js`.
- `agruparPersonas` está en `calculo/personas.js`; `estado.js` y `importador/mapeo.js` usan esa versión (mapeo la reexporta porque sus tests la piden por ahí).
- Gráficos: `grafico`, el tooltip y `engancharGraficos(cont, fmt)` pasaron a `ui/graficos.js`, con `ejeX` y `etq`. El formato del tooltip va por parámetro: ya no hay `window.__grafFmt` ni `window.__rangoFmt`.
- Borrado: `rangoPlot`, `dispersion`, `razon`, `porTramo`, `conDatos`, el handler `[data-tr]`, `radar_tut`, las poses `hola` y `senala2` y nueve clases CSS. Dos E2E de `seguridad-enlaces` (los de `data-pto` y `data-fila`) probaban el código borrado y se quitaron; `humo.test.js` cuenta 13 poses.
- 15.4: `universo(id)` en `vistas/estadistica.js` guarda cada universo por variable, `CFG.er_tope` y `versionP()` (alta o edición de una persona), y `invalidarCachesER` lo bota. Cambiar `eSeg` 10 veces arma 0 universos (antes 70). El tiempo de 10 repintados casi no cambia (24 → 22 ms en reparto): lo que pesa es el ajuste y el SVG, no el recorrido.
