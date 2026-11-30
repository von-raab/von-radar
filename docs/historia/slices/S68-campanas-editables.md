# S68 — Campañas editables, archivables y con brief completo

**Rama:** `s68-campanas-editables` · **Requiere:** S60

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S68`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S36, S38, S54, S55), `docs/PRD-v4-entrega.md` y este archivo, y ejecuta S68. Solo en B. Skills
> `design-taste-frontend` (`lint.mjs --app`), `microinteractions`, `ux-heuristics`, TDD.

## Qué hacer (decisiones P5 y P6 del PRD)
- **U4 (Alto).** Una campaña no se puede editar después de creada (nombre, cliente, fechas, brief, plataformas,
  formatos, keywords), ni agregar invitados desde su vista, ni archivar. En `src/vistas/campana.js`:
  1. **"Editar campaña"** reabre el brief de B (`BRIEF`/`pintarBrief` de `campanas.js`, reutilizado, no copiado) con los
     valores actuales y guarda con la versión leída (`datos/trabajo.js`: agrega `editarCampana(id, cambios, version)`;
     la RLS de UPDATE ya existe). Lo que no es columna va a `campanas.extra` como hoy.
  2. **"Agregar creadores"** lleva a Creadores en modo "armar campaña" con la campaña ya elegida (el lote de S43 ya
     sabe agregar a una campaña).
  3. **"Archivar"** (con confirmación en línea y Deshacer de S44): columna `campanas.archivada_en timestamptz null`
     (migración, firmada por la base como `updated_at`). Las archivadas no salen en Home ("Tus campañas"), alertas,
     calendario, Clientes ni ⌘K; en la lista de Campañas hay un filtro "Archivadas" para verlas y desarchivar. Nunca
     se borra desde la UI. Con 0 invitados, la vista ofrece "Agregar creadores" en vez de solo el mensaje.
- **U5 (Alto).** El formulario público lee `campanas.extra.dos`/`donts` y la lista pública lee `brief.porque[<id>]`,
  pero nadie los escribe. En el brief de B: dos campos "Qué sí" y "Qué no" (una línea por ítem, máximo 10 de 120
  caracteres; `calculo/brief.js` los valida). En Scouting, por fila: "¿Por qué este creador?" (máximo 300), guardado en
  `brief.porque` con el autoguardado que ya conserva esa llave.
- **U6 (Alto).** "Copiar el brief" solo existe en la sesión en que se creó la campaña (`ARMADAS`, un `Map`). Regenerar
  el texto desde la campaña y `extra` cada vez que se abre la vista; el botón siempre está.

## Criterios de aceptación
- [ ] Unitarios de `calculo/brief.js` (sí/no) y `calculo/campanas.js` (archivadas fuera). pgTAP de la columna.
- [ ] E2E en B: editar nombre y fechas y verlo en la lista; archivar y que desaparezca del Home y vuelva con el filtro;
  escribir "Qué sí/no" y verlo en `/p/form/<token>`; escribir el porqué y verlo en `/p/lista/<token>`; "Copiar el brief"
  tras recargar.
- [ ] A no cambia; `pruebas/s36-*`, `s38-*`, `s54-*`, `s55-*` en verde.
- [ ] La evidencia de HECHO es `pruebas/s68-*.spec.mjs` en `main`. CI en verde. `CLAUDE.md` al día.

## Notas de ejecución

- **Editar** reutiliza el brief de Crear campaña (`BRIEF`, `pintarBrief`, los mismos campos de `#vCamp`) en un modo
  `data-editando`: el CSS de B esconde los pasos 2–4, piezas y costo, y muestra Guardar cambios / Cancelar. Lo que la
  persona tenía a medio armar en Crear campaña se guarda aparte y vuelve al terminar; cualquier `irA` a otra vista (o
  cambiar a A) termina la edición. Solo se ofrece en campañas armadas en el Radar (`origen: 'radar'`): las que trae el
  importador las volvería a pisar en la próxima carga. Archivar y Agregar creadores sí están para todas.
- `editarCampana(id, cambios, version)` lee `extra` y `version` antes de guardar cuando cambia `extra` (para juntarlo
  con lo que la pantalla no edita, como `objetivo`) y guarda con `.eq('version', version)`: un guardado ajeno en medio
  es un conflicto con mensaje, nunca se pisa. Archivar no lee antes (solo `archivada_en`).
- `archivada_en` la firma la base con un trigger (`firmar_archivada`, mismo patrón que `campana_pasos.hecho_at`):
  el cliente manda cualquier valor para archivar y `null` para desarchivar. La RLS de UPDATE no cambió.
- Archivar espera el guardado (es rápido) y luego repinta y avisa con Deshacer (`admiteDeshacer` suma
  `archivar-campana` y `desarchivar-campana`); editar no tiene Deshacer (como crear).
- "Agregar creadores" usa el modo armar campaña de S34 (grilla con casillas) con la campaña como destino y agrega con
  `loteACampana` de S43 (sin repetir a quien ya está); al terminar vuelve a la vista con un aviso.
- "Copiar el brief" se arma con `briefDeCampana` desde la campaña y `campana_creadores` (en `p.hist`); la proyección
  se recalcula con los benchmarks y fórmulas vigentes, sin costo por creador (ese dato no se guarda).
- Fuera: los KPI del Home ("Campañas activas/finalizadas") siguen contando las archivadas (no lo pide el slice y en A
  no cambia nada); la copia local de S45 no sube de esquema: una copia vieja sin `archivada_en` muestra una archivada
  hasta que llega la carga real (segundos). Los 4 FAIL de `lint.mjs --app` que quedan en estos archivos (el ✓ de
  "Copiado" en A y en Creadores) son anteriores; los dos de la vista de la campaña se quitaron.
