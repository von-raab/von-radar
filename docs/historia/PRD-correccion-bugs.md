# PRD — Corrección de bugs del Radar Von-Raab

**Estado:** listo para ejecutar · **Fecha:** 2026-10-13 · **Base:** commit `6cdaa9e` (`index.html` idéntico al artifact publicado)

## 1. Problema

El equipo usa el Radar para elegir creadores, armar propuestas de scouting y reportar campañas. Una
revisión completa del código encontró bugs que **entregan números o recomendaciones equivocadas sin
avisar**:
- El scouting nunca propone a los creadores con tarifa.
- Kal.AI dice que hay 0 creadores en cada tramo.
- Los creadores agregados a mano quedan rotos al recargar.
- El reporte de campaña puede mostrar piezas de otra campaña.
- Los percentiles están inflados.

Como nada de esto da error visible, el equipo puede estar tomando decisiones con datos malos.

## 2. Objetivos

1. Que los 4 bugs críticos (S1–S3, S5) dejen de producir resultados incorrectos, con un test que lo demuestre.
2. Que cada bug corregido quede cubierto por un test automático que corra con `npm test`.
3. Que los slices puedan ejecutarse **en paralelo en Conductor** sin pisarse, cada uno con su rama y su PR.
4. Que ningún arreglo cambie el comportamiento fuera de lo descrito en su slice: las 8 vistas cargan sin errores en consola.

## 3. Fuera de alcance

| Fuera de alcance | Por qué |
|---|---|
| Separar el archivo en módulos o carpetas | Es la siguiente fase (ordenar). Mezclarlo ahora haría imposible revisar los arreglos. |
| Optimizar rendimiento (debounce, índices, quitar la espera de la intro) | Es otra fase. Solo se toca si un bug lo exige. |
| Sacar los datos personales del repo ("opción B") | Es una decisión y un trabajo aparte. |
| Cambiar los datos embebidos | Los bugs están en el código, no en los datos. |
| Rediseñar la UI | Solo se corrigen textos cuando el texto mismo es el bug. |

## 4. Historias de usuario

- Como **ejecutivo de cuentas**, quiero que la propuesta de scouting considere a los creadores con tarifa, para no dejar fuera perfiles que sí calzan con el presupuesto.
- Como **ejecutivo**, quiero que los creadores que agrego a mano se vean y midan igual que los demás después de recargar, para poder usarlos en campañas.
- Como **ejecutivo**, quiero que al editar una plantilla los cambios, incluso borrar un dato, se vean de inmediato, para confiar en lo que muestra la ficha.
- Como **analista**, quiero percentiles y estadísticas correctos y que se actualicen al cambiar la configuración, para no presentar números inflados.
- Como **líder de cuenta**, quiero que el reporte de una campaña muestre solo sus propias piezas y una tasa de activación coherente con su texto.
- Como **cualquier usuario**, quiero que Kal.AI responda con los conteos reales de la base.

## 5. Requisitos y slices

Cada slice tiene su archivo en `docs/historia/slices/` con la ubicación del código, el comportamiento esperado,
los criterios de aceptación y un prompt listo para Conductor.

| Slice | Tema | Prioridad | Ola | Zona del código |
|---|---|---|---|---|
| [S0](slices/S0-red-de-pruebas.md) | Red de pruebas (Playwright) + `conductor.json` | P0 | **0** (primero, solo) | archivos nuevos, no toca `index.html` |
| [S1](slices/S1-scouting.md) | Ranking y selección de scouting | P0 | 1 | `SCOUTING` (`scProponer`, `scPintar`) |
| [S2](slices/S2-kalai-conteos.md) | Conteos de Kal.AI | P0 | 1 | `PREG` dentro de `TUTORIAL CON KAL.AI` |
| [S3](slices/S3-alta-manual-y-editor.md) | Alta manual y editor de plantillas | P0 | 1 | `PERSONALIDAD Y ALTA MANUAL`, `EDITAR LA PLANTILLA` |
| [S4](slices/S4-estadistica.md) | Percentiles, cachés y estadística | P0/P1 | 1 | `ANÁLISIS DE AUDIENCIA` (histograma), `MATEMÁTICA`, `fitER`, `pintarEst`, panel `?` |
| [S5](slices/S5-reportes-y-campanas.md) | Reporte de campaña y crear campaña | P0 | 1 | `REPORTES` (`repCampana`), `CREAR CAMPAÑA` |
| [S6](slices/S6-detalles-ui-y-uso.md) | Detalles de UI, auditoría de uso y fechas | P1 | 1 | `HOME`, `USO, AUDITORÍA…`, arranque, búsqueda, duelo |
| [S7](slices/S7-tema-oscuro.md) | Tema oscuro incompleto | P1 | 1 | solo CSS |
| [S8](slices/S8-seguridad-enlaces.md) | Escape de HTML y enlaces seguros | P1 | **2** (al final) | `esc` + todos los `href` dinámicos |

### Estrategia de pruebas

Todo el JS del Radar está dentro de un IIFE, así que sus variables (`P`, `tramoDe`, `erPercentil`…)
no son accesibles desde afuera. Para probarlas sin modificar `index.html`, S0 crea un acceso **solo de
prueba**:
- Playwright intercepta la carga de la página e inyecta `window.__radar = src => eval(src);` justo
  antes del cierre del IIFE.
- Los tests usan `enRadar(page, fn, ...args)`, que ejecuta `fn` dentro del IIFE.

Producción no cambia. Como no hay una lista de funciones exportadas, los slices pueden agregar helpers
nuevos sin pisarse entre sí. Los detalles están en `CLAUDE.md`, sección "Cómo probar".

**P0** significa que el Radar entrega hoy un resultado incorrecto. **P1** significa que el riesgo está latente o es un defecto de calidad visible.

### Ejecución en Conductor

1. **Ola 0:** correr S0 solo. Mergear su PR a `main`.
2. **Ola 1:** abrir S1–S7 en paralelo, un workspace por slice, todos desde `main` actualizado.
   Tocan zonas distintas del archivo, así que git debería mezclar sin conflictos. Mergear **de a uno**
   y, antes de cada merge, actualizar la rama con `main` y volver a correr `npm test`.
3. **Ola 2:** S8 al final, porque toca líneas repartidas por todo el archivo.
4. **Cierre:** recorrer las 8 vistas a mano en el navegador y volver a publicar el artifact.

Si hay un conflicto de merge, se resuelve conservando ambos cambios. Nunca se descarta el arreglo del
otro slice.

## 6. Métricas de éxito

| Métrica | Meta |
|---|---|
| Bugs P0 corregidos con test | 100 % (S1–S5) |
| `npm test` en `main` después de cada merge | Siempre en verde |
| Errores en consola al recorrer las 8 vistas | 0 |
| Diferencias fuera del alcance del slice (revisión del PR) | 0 |
| Scouting con presupuesto, que incluye creadores con tarifa cuando caben | Sí (lo verifica el test de S1) |

## 7. Preguntas abiertas

| # | Pregunta | Quién | ¿Bloquea? | Respuesta por defecto si nadie decide |
|---|---|---|---|---|
| 1 | En scouting, ¿cómo se compara un creador con tarifa contra uno de canje (costo 0)? | Negocio | Bloquea S1 | Ver la propuesta en S1: alcance por peso para quienes tienen costo, y el canje compite por alcance dentro del cupo. |
| 2 | Activación de campaña: ¿se divide por perfiles (54) o por creadores (41)? El benchmark actual usa perfiles (28/54 = 51,9 %). | Negocio | No | Mantener perfiles (coincide con el benchmark) y corregir el texto para que diga "perfiles". |
| 3 | Desviación estándar: ¿muestral (n−1) o poblacional (n)? Cambia las bandas y el tarifario que se muestran. | Analista | No | Pasar a n−1 solo con aprobación; S4 lo deja como P1 separado. |
| 4 | Engagement escrito como "0.8": ¿es 0,8 % o 80 %? | Negocio | No | Siempre en %: "0.8" es 0,8 %. La UI muestra cómo se interpretó. |
| 5 | Las personas con el mismo usuario en redes distintas hoy se fusionan en una sola. ¿Puede ser un error? | Datos | No | Fuera de alcance: se registra como deuda, porque cambia cómo se arman los datos. |

## 8. Plazos

No hay fecha comprometida. Orden sugerido: Ola 0 el primer día, Ola 1 en paralelo y Ola 2 al cerrar.
Después viene la fase de **ordenar** (separar en módulos y helpers compartidos) y luego la de
**rendimiento**. Los hallazgos de esas fases están en el análisis inicial y no forman parte de este PRD.
