# S31 — Home v2: Home personal, tus campañas, botón "+" y la pestaña Rendimiento

**Ola 2 · P1 · Rama:** `s31-home-v2` · **Requiere:** S30

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S31`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-opcion-b.md` y `docs/historia/slices/S31-*.md`, y ejecuta el slice S31. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
El equipo quiere abrir el Radar y ver lo propio: sus campañas y qué hacer. La panorámica general queda, pero más liviana.

## Qué hacer
1. En B, el título del Home es **"Home"**; el subtítulo mantiene la última carga y agrega **"Versión 1.0"** (`VERSION`).
2. En B no se muestra el aviso de flechas de demostración ni las flechas demo (solo flechas reales, con ≥ 2 capturas).
3. **Tus campañas**: bloque arriba con las campañas que creó quien entró (`campanas.created_by = YO.id`), con estado (borrador, en curso, terminada), fechas y un enlace a cada una. Vacío: una frase y el botón para crear la primera.
4. Botón **"+"** fijo en la cabecera del Home (en B) con un menú: Nueva campaña, Nueva propuesta (Scouting), Agregar creador.
5. **"Dónde rinde mejor cada seguidor"** sale del Home y pasa a una pestaña **"Rendimiento"** dentro de Estadística (junto a las tres preguntas).

## Criterios de aceptación
- [ ] E2E (B): el Home dice "Home" y "Versión 1.0"; no aparece el texto de flechas de demostración; "Tus campañas" lista solo las del usuario de prueba; el "+" abre las tres acciones y cada una lleva a su vista.
- [ ] E2E (B): "Dónde rinde mejor cada seguidor" no está en el Home y sí en Estadística → Rendimiento.
- [ ] En A nada cambia: los E2E existentes siguen en verde.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/historia/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s31-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Medio con S32 (también toca el Home): S32 va después.

## Notas de ejecución
- "Tus campañas" toma `campanas.created_by = YO.id` (lo pone la base al crear); las cargadas por el importador no tienen
  autor y no son de nadie. El estado sale de las fechas (`calculo/campanas.js`): **terminada** si `hasta` ya pasó,
  **borrador** si todavía no empieza (sin `desde` o con uno futuro: S36 deja las fechas obligatorias), **en curso** si no.
  El enlace de cada una lleva a la lista de Campañas con esa tarjeta a la vista (la vista de campaña propia es de S38).
- El "+" va en la cabecera del Home (no flota) y es el único botón amarillo de la pantalla: el "Abrir" de "Seguir donde
  quedaste" pasa a secundario en B. "Agregar creador" abre Creadores con el alta a mano ya abierta.
- "Dónde rinde mejor cada seguidor" es `rendimientoHTML()` en `home.js` y lo comparten el Home de A y la pestaña
  Rendimiento de Estadística en B (cuarta `.preg`, con `hidden` en `index.html`). Si se vuelve a A con esa pestaña
  elegida, Estadística pasa a la primera pregunta.
- Base `s30-cimientos-v2` (S30 aún no estaba en `main`): el PR apunta a `diseno-b`.
