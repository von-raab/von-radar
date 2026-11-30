# S38 — Poner en marcha → la campaña tipo Lefty, con animación

**Ola 4 · P1 · Rama:** `s38-campana-lefty` · **Requiere:** S37

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S38`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-opcion-b.md` y `docs/historia/slices/S38-*.md`, y ejecuta el slice S38. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
El tablero de pasos de "Poner en marcha" no se usa. El equipo quiere ver la campaña como en Lefty.

## Qué hacer
1. En B, al apretar **Crear campaña**: animación breve **"Armando tu campaña…"** (respeta `prefers-reduced-motion`).
2. Después, la **vista de campaña** (también al abrir una campaña desde la lista): cabecera (nombre, cliente, fechas, plataformas, formatos, keywords), cifras (invitados, aceptaron, publicaron, piezas, alcance, EMV) y la **tabla de creadores** con estado (invitado, aceptó, publicó), piezas por formato, redes seguidas y resultados.
3. Los pasos manuales (seguimiento en Lefty, despacho) quedan como una lista corta de tareas con fecha (los usa S32).
4. Se quita el tablero de pasos actual en B.

## Criterios de aceptación
- [ ] E2E (B): crear una campaña sintética muestra la animación y luego la vista con la tabla de sus creadores; cambiar el estado de uno a "publicó" actualiza las cifras.
- [ ] En A nada cambia: los E2E existentes siguen en verde.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/historia/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s38-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Alto con S36/S37.
