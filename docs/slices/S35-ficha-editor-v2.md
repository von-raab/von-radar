# S35 — Ficha y editor v2: personalidad arriba, contacto y redes múltiples

**Ola 3 · P1 · Rama:** `s35-ficha-editor-v2` · **Requiere:** S34

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S35`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/PRD-v2-opcion-b.md` y `docs/slices/S35-*.md`, y ejecuta el slice S35. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
La ficha tiene que servir para contactar: personalidad y contacto a la vista, y las métricas no se editan a mano.

## Qué hacer
1. En B la ficha no muestra **Tarifa declarada** ni **De dónde salió** (el dato sigue en la base).
2. **Personalidad** sube al comienzo de la ficha, con un botón **"+"** para agregar una etiqueta propia (se guarda en `personas.personalidad`).
3. **Contacto** muestra: Nombre, Celular, Mail, Instagram y TikTok (desde sus cuentas), con "Copiar los datos de contacto".
4. **Editor**: "Usuario que se muestra" pasa a una lista de **redes** (red + usuario, "+ otra red"), que crea o actualiza `cuentas`; se quitan **Seguidores totales** y **Engagement** (vienen del importador; las ediciones viejas se conservan).

## Criterios de aceptación
- [ ] E2E (B): en la ficha, Personalidad aparece antes que las cifras; agregar la etiqueta "Gamer" con "+" queda guardada al recargar; Contacto muestra los 5 campos del fixture.
- [ ] E2E (B): en el editor no están Seguidores ni Engagement; agregar una cuenta de TikTok la deja en la ficha.
- [ ] En A nada cambia: los E2E existentes siguen en verde.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s35-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Medio con S34 (`creadores.css`).
