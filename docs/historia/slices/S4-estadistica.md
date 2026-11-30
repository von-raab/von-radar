# S4 — Percentiles, cachés y estadística

**Ola 1 · P0 (4.1–4.4) y P1 (4.5–4.6) · Rama:** `s4-estadistica` · **Requiere:** S0 mergeado

> **Prompt para Conductor:**
> Lee `CLAUDE.md` y `docs/historia/slices/S4-estadistica.md`, y ejecuta el slice S4. Primero los tests y después el arreglo. **No hagas el punto 4.6 (n−1) sin aprobación explícita**: déjalo propuesto en el PR. Toca solo las funciones nombradas. Los tests usan `abrirRadar` y `enRadar` de `pruebas/radar.mjs` (ver "Cómo probar" en `CLAUDE.md`). El plan ya está aprobado; no hace falta diseño previo.

## Dónde

- `ANÁLISIS DE AUDIENCIA`: `ER_BINS`, `erTodos`, `erHisto`, `erMaxBin`, `erPercentil` y quien use `binYo`.
- `COMPARAR: EL DUELO`: `FIT_ER` / `fitER`.
- `MATEMÁTICA`: `logStats`.
- `teoriaHTML` (mediana), el panel `?` (tabla de filas con `Phi(zDe(...))`).
- `LA VISTA`: `pintarEst` (filtro de `eTramo`).
- `CONFIGURACIÓN`: el handler que guarda la configuración y llama `recalcER()`. **Solo** para agregar la invalidación de cachés.

## Bugs

### 4.1 El percentil se cuenta a sí mismo
`erPercentil = v => … erTodos.filter(x => x <= v).length / …`: la cuenta con más engagement siempre da 100 %.

**Esperado:** percentil = porcentaje de cuentas **estrictamente por debajo**, más la mitad de los empates
(convención de rango medio). Documenta la convención en un comentario.

### 4.2 Histograma y percentil congelados, y engagement de 25 % o más fuera del histograma
`erTodos` y `erHisto` se calculan una sola vez al cargar con `CFG.er_tope`. Si se cambia el tope en
Configuración no se recalculan. Además, el último borde es 0,25: una cuenta con 25 % o más cuenta en el
percentil pero no cae en ninguna barra, y `binYo` da −1.

**Esperado:** recalcular con una función (`erBase()`) que se invalide al guardar la configuración.
La última barra debe ser abierta ("25 %+"), para que toda cuenta incluida caiga en alguna.

### 4.3 El ajuste del duelo no se actualiza
`FIT_ER` se cachea con el `er_tope` vigente y nunca se invalida.

**Esperado:** al guardar la configuración, `FIT_ER = undefined` (y la invalidación de 4.2), justo
después de `recalcER()`.

### 4.4 Percentil mal rotulado y mediana inconsistente
- En el panel `?`, la columna "Percentil" dice "qué porcentaje del universo queda por debajo", pero
  calcula `Phi(z)` del modelo log-normal. **Esperado:** mostrar el percentil empírico (con la convención
  de 4.1) en esa columna. Si se quiere conservar el del modelo, que vaya en una columna aparte
  rotulada "Percentil (modelo)".
- `teoriaHTML` usa `datos[Math.floor(n/2)]` como mediana (incorrecto con n par). **Esperado:** usar la
  misma mediana que `calce`, extraída a un helper `mediana(arr)`.

### 4.5 Filtro de tramo oculto en el modo precio
En `pintarEst`, `eTramo` está oculto en el modo `precio`, pero su valor sigue filtrando.

**Esperado:** ignorar `eTramo` cuando el control no aplica al modo actual (sus `data-para`).

### 4.6 (P1, requiere aprobación) Desviación estándar poblacional
`logStats` divide por `n`. Con muestras chicas (28 piezas en total) subestima σ y las bandas.
**No lo implementes:** en el PR, muestra el antes y el después de σ, de las bandas y del tarifario para
la configuración por defecto, para que el analista decida (pregunta abierta 3 del PRD).

## Fuera de alcance
El rendimiento de `pintarEst` (debounce, memoización), el código muerto (`rangoPlot`, `dispersion`,
`porTramo`, `conDatos`) y el atributo `stroke-width` duplicado (va en S6).

## Criterios de aceptación
- [ ] Test: el `erPercentil` del máximo de `erTodos` es menor que 100, y el de un valor bajo el mínimo es 0.
- [ ] Test: cambiar `CFG.er_tope` y guardar la configuración cambia el resultado de `fitER()` y el total del histograma.
- [ ] Test: toda cuenta incluida en el percentil cae en una barra del histograma (la suma de las barras es igual a la cantidad de cuentas).
- [ ] Test: `mediana([1,2,3,4]) === 2.5`.
- [ ] Test: en modo `precio`, con `eTramo` en "Micro", el resultado es igual que con `eTramo` vacío.
- [ ] `npm test` en verde y las vistas Audiencia y Estadística sin errores de consola.

## Riesgo de conflicto
Medio. Toca varias funciones, pero ningún otro slice de la Ola 1 las toca. S6 también trabaja en la
sección de audiencia, pero en otras líneas (texto con una frase rota); revisa el merge si se cruzan.
