# S37 — Crear campaña v2: a quién invitamos

**Ola 3 · P1 · Rama:** `s37-campana-invitados-v2` · **Requiere:** S36

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S37`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-opcion-b.md` y `docs/historia/slices/S37-*.md`, y ejecuta el slice S37. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
Invitar es lo más repetido al armar una campaña: pegar listas, filtrar bien y no agregar dos veces.

## Qué hacer
1. **Pegar una lista** de handles (líneas, comas o espacios, con o sin @, o URLs de IG/TikTok): los encontrados se agregan al tiro, los ambiguos se preguntan y los no encontrados quedan listados con "Agregar a mano". Lógica pura en `src/calculo/handles.js` con unit tests.
2. **Filtros** (B): ciudades principales (multi, buscable), canje promedio/mín/máx, género y edad mín/máx de la audiencia, personalidad; se quita "Audiencia mujeres mínima". Definiciones en el PRD §5.
3. **Buscar una persona** por nombre o usuario.
4. **Animación al agregar**: la persona pasa a "Creadores invitados", su botón queda "Agregado" y no se puede repetir.
5. Por creador invitado: **lápiz para editar** su plantilla; **RR.SS a seguir** (marcar qué cuentas se scrapean) y **piezas por formato** según los formatos del brief (`campana_creadores.extra`).

## Criterios de aceptación
- [ ] Unit tests de `handles.js` (separadores, @, URLs, duplicados, ambiguos).
- [ ] E2E (B): pegar 5 handles sintéticos (3 existen, 1 ambiguo, 1 no) deja 3 invitados, pregunta 1 y lista 1 para alta manual; apretar "+" dos veces en la misma persona deja 1.
- [ ] En A nada cambia: los E2E existentes siguen en verde.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/historia/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s37-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Alto con S36/S38.
