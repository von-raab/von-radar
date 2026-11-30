# S6 — Detalles de UI, auditoría de uso y fechas

**Ola 1 · P1 · Rama:** `s6-detalles-uso` · **Requiere:** S0 mergeado

> **Prompt para Conductor:**
> Lee `CLAUDE.md` y `docs/historia/slices/S6-detalles-ui-y-uso.md`, y ejecuta el slice S6. Un commit por punto. Toca solo los lugares nombrados; no reordenes código. Los tests usan `abrirRadar` y `enRadar` de `pruebas/radar.mjs` (ver "Cómo probar" en `CLAUDE.md`). El plan ya está aprobado; no hace falta diseño previo.

## Bugs

### 6.1 Home: "∞× más EMV por seguidor"
En `pintarHome`, la nota que compara `EF[0]` con `EF[EF.length-1]` divide por el EMV por seguidor de la
última categoría. Si ese valor es 0, el resultado es `Infinity`.
**Esperado:** si el denominador es 0 o no es finito, no mostrar la comparación.

### 6.2 Frase rota en Audiencia
En `ANÁLISIS DE AUDIENCIA` hay un texto con "las trae se completan" (búscalo con grep).
**Esperado:** que la frase se entienda; redáctala según el contexto.

### 6.3 La nota del sonido nunca aparece
`$('pieCfg').innerHTML += …` (después de `pintarHome`) queda pisado más tarde por un `$('pieCfg').innerHTML = …`
en `CONFIGURACIÓN`.
**Esperado:** incluir la nota del sonido en la asignación final de `pieCfg` y quitar el `+=`.

### 6.4 Atributo `stroke-width` duplicado
En `grafico`, en la rejilla horizontal, el `<line>` tiene `stroke-width="1"` y además
`${v ? '' : 'stroke-width="1.2"'}`. El navegador se queda con el primero.
**Esperado:** un solo atributo: `stroke-width="${v ? 1 : 1.2}"`.

### 6.5 El encabezado del filtro de despachos no se restaura
`despTabla` cambia `#despDe` a "N filas con este filtro" y, al limpiar el filtro, no lo vuelve al texto
original.
**Esperado:** guardar el texto original la primera vez (por ejemplo, en `dataset`) y restaurarlo cuando
no haya filtro.

### 6.6 Contadores de uso que nunca suben
`USO.busquedas`, `USO.duelos` y `USO.campanas` se muestran en Auditoría, pero nada los incrementa.
**Esperado:**
- `busquedas`: sube **una vez por búsqueda confirmada**, no por tecla. Por ejemplo, al perder el foco
  o tras 1 s sin escribir con texto no vacío.
- `duelos`: sube al abrir un duelo con 2 o más creadores.
- `campanas`: sube al crear una campaña. Esto ocurre en `CREAR CAMPAÑA`, zona de S5: agrega **solo la
  línea del contador** y avísalo en el PR por el posible conflicto.

### 6.7 El tiempo de uso cuenta pestañas ocultas
El `setInterval` suma 30 s aunque la pestaña esté en segundo plano.
**Esperado:** sumar solo si `document.visibilityState === 'visible'`.

### 6.8 El día cambia a las 20–21 h (UTC)
En el arranque (`const hoy = new Date().toISOString()…`) y en `USO` (`desde`, `ultima`) se usa UTC.
**Esperado:** usar `hoyISO()`. Si `hoyISO` se define más abajo en el archivo que el código que lo usa,
verifica que ya esté disponible en ese momento; si no, usa una función local equivalente.

## Fuera de alcance
- La duración de la intro.
- El conflicto entre varias pestañas al escribir `USO`: queda como deuda.
- El código muerto de `pintarHome`.

## Criterios de aceptación
- [ ] Test: con un `EF` simulado cuyo último EMV es 0, el Home no contiene "∞" ni "Infinity".
- [ ] Test: después de pintar Configuración, `#pieCfg` contiene la nota del sonido.
- [ ] Test: filtrar despachos y después limpiar el filtro restaura el encabezado original.
- [ ] Test: abrir un duelo de 2 creadores sube `USO.duelos` en 1.
- [ ] `npm test` en verde y sin errores de consola en las 8 vistas.

## Riesgo de conflicto
Bajo a medio: son cambios chicos repartidos. Puede cruzarse con S5 (contador de campañas) y con S4
(texto de audiencia). Mergear S6 **después** de S4 y S5.
