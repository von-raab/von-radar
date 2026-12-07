# S2 — Conteos de Kal.AI

**Ola 1 · P0 · Rama:** `s2-kalai-conteos` · **Requiere:** S0 mergeado

> **Prompt para Conductor:**
> Lee `CLAUDE.md` y `docs/historia/slices/S2-kalai-conteos.md`, y ejecuta el slice S2. Primero los tests que fallen y después el arreglo. Solo toca el arreglo `PREG` de la sección `TUTORIAL CON KAL.AI`. Los tests usan `abrirRadar` y `enRadar` de `pruebas/radar.mjs` (ver "Cómo probar" en `CLAUDE.md`). El plan ya está aprobado; no hace falta diseño previo.

## Dónde

Sección `/* ================= TUTORIAL CON KAL.AI ================= */`, arreglo `PREG`: preguntas
con `q:` y una función `r: () => …` que arma la respuesta.

## Bugs

### 2.1 La pregunta de tramos dice 0 creadores en cada uno
```js
P.forEach(p => { c[p.tramo] = (c[p.tramo]||0)+1; });
… ${nf(c.nano||0)} … ${nf(c.micro||0)} … ${nf(c.macro||0)} … ${nf(c.celeb||0)}
```
`p.tramo` vale `'Nano'`, `'Micro'`, `'Macro'` o `'Celebrity'` (ver `tramoDe`/`corteTramo`), así que
`c.nano` y los demás son siempre `undefined`.

**Esperado:** usar las claves reales (`c.Nano`, `c.Micro`, `c.Macro`, `c.Celebrity`). Los números
tienen que sumar `P.length`. Aprovecha de verificar que los cortes del texto (<10K, 10K–100K,
100K–1M, 1M+) coinciden con `tramoDe`. Si no coinciden, corrige el texto, no la función.

### 2.2 "¿Por qué un perfil dice 3.000% de engagement?" cuenta también los medidos
```js
const mal = P.filter(p => p.er && p.er > 0.5).length;
```
El texto dice que es un dato **declarado**, pero el filtro incluye perfiles medidos que se viralizaron.

**Esperado:** filtrar además por `p.er_decl`.

### 2.3 Revisa las otras respuestas de `PREG`
Recorre las 26 respuestas buscando claves que no existen en los datos, como el caso 2.1. Para cada
una, ejecuta su `r()` en un test y verifica que no devuelva `NaN`, `undefined`, `Infinity` ni ceros
sospechosos donde la base tiene datos. Corrige solo los errores de este tipo y anota en el PR cuáles
revisaste.

## Criterios de aceptación
- [ ] Test: la respuesta de tramos muestra 4 números mayores que 0 que suman `P.length`.
- [ ] Test: el conteo de 2.2 es igual a `P.filter(p => p.er > 0.5 && p.er_decl).length`.
- [ ] Test: ninguna `r()` de `PREG` produce texto con `NaN`, `undefined` ni `Infinity`.
- [ ] `npm test` en verde.

## Riesgo de conflicto
Bajo: solo el arreglo `PREG`.
