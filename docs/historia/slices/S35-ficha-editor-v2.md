# S35 — Ficha y editor v2: personalidad arriba, contacto y redes múltiples

**Ola 3 · P1 · Rama:** `s35-ficha-editor-v2` · **Requiere:** S34

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S35`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-opcion-b.md` y `docs/historia/slices/S35-*.md`, y ejecuta el slice S35. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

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
  A no cambia (ver `docs/historia/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s35-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Medio con S34 (`creadores.css`).

## Notas de ejecución

- Base: `s34-creadores-v2` (los PR #35, #38 y #40 aún no estaban en `main`); el PR apunta a `s34-creadores-v2`.
- **Hubo migración** (`20261029120000_cuentas_del_equipo.sql`), aunque el PRD §6 decía "sin migración": la RLS
  de S16 solo dejaba agregar `cuentas` a personas manuales y editar `audiencia_manual`. Ahora el equipo agrega una
  red a cualquier creador y corrige `usuario`, `usuario_norm` y `link`; `seg`, `er`, `tramo` y `audiencia` siguen
  siendo del importador. `03_acceso.test.sql` y `docs/supabase.md` lo reflejan. Hay que aplicarla al proyecto real
  (`supabase db push`) antes de que el editor de B sirva para creadores importados.
- La ficha en B: `cifrasB` pone Eng/100 y Eng/1000 (`calculo/plantilla.js`, las medidas de S34) en el lugar de
  "engagement" y "publicaciones", así la grilla sigue de 6; las cuatro de contexto van en una fila (`.stgrid.cuatro`).
- La personalidad va al comienzo con el CSS de B (`order:0` en `.perswrap.persb`); el "+" abre un campo inline y
  `persAgregar` (alta-editor.js) guarda la etiqueta propia en `personas.personalidad` como las demás. Las propias se
  listan junto a las fijas solo en B (`persChips(p, true, {propias: true})`); A sigue mostrando solo las fijas.
- Contacto en B: Nombre (`p.nom` o `nombre_ficha`), Celular y Mail (`contactos`), Instagram y TikTok (la cuenta
  de esa red). "Copiar" copia solo esos cinco.
- El editor en B: sin `u`, `seg` ni `erpct` (`ED_SOLO_A`); al guardar, esos campos se copian de la edición vigente
  para que no se emita una fila `null` que los borre. La lista de redes corrige el usuario de una red que ya tiene
  (por red + usuario normalizado de antes) y agrega nuevas con `guardarCuentas` (datos/trabajo.js); si la base no
  las acepta, el editor sigue abierto y nada más se guarda.
