# S8 — Escape de HTML y enlaces seguros

**Ola 2 (después de mergear S1–S7) · P1 · Rama:** `s8-seguridad` · **Requiere:** S0–S7 mergeados

> **Prompt para Conductor:**
> Lee `CLAUDE.md` y `docs/historia/slices/S8-seguridad-enlaces.md`, y ejecuta el slice S8 sobre `main` actualizado. Primero los tests y después el arreglo. Los tests usan `abrirRadar` y `enRadar` de `pruebas/radar.mjs` (ver "Cómo probar" en `CLAUDE.md`). El plan ya está aprobado; no hace falta diseño previo.

## Contexto

Hoy los datos están limpios: todos los links son `http(s)` y ningún usuario tiene apóstrofes. Pero los
datos vienen de planillas Excel y de campos que el equipo edita a mano, así que un valor malicioso o
mal pegado podría ejecutar código.

## Bugs

### 8.1 Los `href` dinámicos aceptan `javascript:`
Hay varios `href="${esc(link)}"` (en la carta, la ficha, el contacto, el sitio web y la tabla de scouting)
que escapan el HTML pero no validan el esquema. Un `javascript:alert(1)` en `website` se ejecuta al
hacer clic. Encuéntralos con `grep -n 'href="\${' index.html`.

**Esperado:** un helper `urlSegura(u)` que devuelva el link solo si es `http:`, `https:` o `mailto:`, y
`'#'` (o que no se pinte el enlace) en cualquier otro caso. Úsalo en **todos** los `href` armados con datos.

### 8.2 `esc` no escapa la comilla simple
`esc` escapa `& < > "`, pero no `'`. En los lugares donde se arma un atributo con comillas simples
(por ejemplo, `data-pto='…'`, `data-fila='…'`), un apóstrofe rompe el `JSON.parse` posterior y permite
inyectar atributos.

**Esperado:** que `esc` también escape `'` como `&#39;`, y verificar que ningún texto de la UI cambia
de forma visible.

## Fuera de alcance
- Cambiar `innerHTML` por otra técnica de render.
- Una política de seguridad de contenido (CSP).
- Las fórmulas editables con `new Function`: la lista blanca ya es sólida.

## Criterios de aceptación
- [ ] Test: `urlSegura('javascript:alert(1)')` no devuelve el link, y `urlSegura('https://x.com/a')` sí.
- [ ] Test: una persona simulada con `contacto.website = 'javascript:alert(1)'` no genera ningún `href` que empiece con `javascript:` en su ficha.
- [ ] Test: `esc("O'Higgins")` no contiene `'`.
- [ ] `grep` no encuentra `href="${` sin `urlSegura` alrededor de datos.
- [ ] `npm test` en verde y sin errores de consola en las 8 vistas.

## Riesgo de conflicto
Alto si corre en paralelo, porque toca líneas de casi todas las secciones. Por eso va sola, al final.
