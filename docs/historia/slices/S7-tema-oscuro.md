# S7 — Tema oscuro incompleto

**Ola 1 · P1 · Rama:** `s7-tema-oscuro` · **Requiere:** S0 mergeado

> **Prompt para Conductor:**
> Lee `CLAUDE.md` y `docs/historia/slices/S7-tema-oscuro.md`, y ejecuta el slice S7. Solo CSS dentro del `<style>` del Radar (no la línea 1). Verifica con capturas de Playwright en los tres modos. Los tests usan `abrirRadar` y `enRadar` de `pruebas/radar.mjs` (ver "Cómo probar" en `CLAUDE.md`). El plan ya está aprobado; no hace falta diseño previo.

## Contexto

El tema tiene tres modos: claro, oscuro y automático (sigue al sistema). Los **tokens** (`--bg`, `--ink`…)
se redefinen bien en los dos casos:
- `@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){…}}` para el automático, y
- `:root[data-theme="dark"]{…}` para el oscuro explícito.

## Bugs

### 7.1 Unas 16 reglas oscuras no se aplican en modo automático
Hay reglas de componentes escritas solo como `:root[data-theme="dark"] .algo{…}` (por ejemplo, `.tr.dn`,
`.hbar .via i.oscuro`, `.metro .via i`, `.pnum`, `.fbola.ok`, `.fcab`, `.paso2 .n`). Con el sistema en
oscuro y el modo automático, no se aplican. Encuéntralas con
`grep -n ':root\[data-theme="dark"\] ' index.html`.

**Esperado:** que cada una se aplique en los dos casos. La opción preferida es reemplazar el valor por
un token nuevo (por ejemplo, `--pnum-bg`) definido en los dos bloques de tokens, y que la regla del
componente use el token. Si no es posible, duplica la regla dentro del `@media`.

### 7.2 Los controles nativos quedan claros en oscuro
La línea 1, el esqueleto del artifact, fija `:root{color-scheme:light}`, y el Radar nunca lo cambia: los
inputs, selects y scrollbars nativos quedan claros en el tema oscuro.

**Esperado:** en el CSS del Radar (no en la línea 1), declarar `color-scheme: dark` en los dos bloques de
tokens oscuros y `color-scheme: light` en el claro.

## Fuera de alcance
- Los selectores CSS duplicados y las clases sin uso: van en la fase de ordenar.
- Cambiar la paleta de colores.

## Criterios de aceptación
- [ ] Test: con `colorScheme: 'dark'` en Playwright y el modo automático, el estilo computado de `.pnum` (o del componente equivalente) es igual al del modo oscuro explícito.
- [ ] Test: en oscuro, `getComputedStyle(document.documentElement).colorScheme` incluye `dark`.
- [ ] Capturas del Home y de Crear campaña en claro, oscuro y automático+oscuro, adjuntas al PR.
- [ ] `npm test` en verde.

## Riesgo de conflicto
Ninguno con los otros slices: solo toca CSS.
