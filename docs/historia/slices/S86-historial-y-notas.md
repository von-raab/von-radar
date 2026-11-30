# S86 — Historial: la línea de tiempo y las notas en cada ficha

**Rama:** `s86-historial-pantalla` · **Base:** `v5` · **Requiere:** S85 · **Tamaño:** M · **Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S86`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-trabajo-diario.md`, `docs/historia/slices/S85-historial-base.md` (sus notas de ejecución) y este
> archivo, y ejecuta el slice S86. Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `design-taste-frontend`, `ux-heuristics`, `design:ux-copy`,
> `microinteractions`.

## Por qué
Decisión U3: una sola línea de tiempo por ficha, con las notas del equipo y los cambios, **agrupados** y con **los del
sistema ocultos por defecto** (HubSpot, Airtable, monday). Reemplaza la "Nota del equipo" del editor.

## Qué hacer

### 1. Lo puro, con tests primero (`src/calculo/historial.js`)
- `agruparEventos(eventos, {ventanaMin: 10})`: cambios seguidos del mismo actor en la misma ficha a menos de 10 min
  → un grupo ("Ana cambió 4 cosas"); una nota nunca se agrupa.
- `filtrarEventos(eventos, {ver: 'todo' | 'notas' | 'cambios', sistema: boolean})`.
- `textoEvento(e, {nombres, campanas, propuestas})`: la frase de cada código de `accion` de S85 ("pasó a @ana de
  Invitado a Aceptó en «Verano»", "editó la dirección", "el cliente respondió Sí"), con `TEXTOS_EVENTO`.
- `mencionesDe(texto, equipo)` → `{ids, partes}` (para pintar la mención resaltada sin `innerHTML` de lo escrito) y
  `sugerirMencion(prefijo, equipo)`.
- `cuandoTexto(iso, ahora)` ("hace 2 h", "ayer 18:40", "12 nov") y el absoluto para el `title`.

### 2. Datos (`src/datos/historial.js`)
`leerLineaDeTiempo({tipo, id, antes, sistema})` (RPC `linea_de_tiempo`), `crearNota`, `editarNota`, `borrarNota`
(pone `borrada_en`) y `volverNota` (la saca); `escucharNotas(tipo, id, alLlegar)` (Realtime de `notas` filtrado por la
ficha). Errores con `ErrorGuardado` como `trabajo.js`.

### 3. La pantalla (solo B), `src/vistas/historial.js` + `src/estilos/b/historial.css`
- `montarHistorial(contenedor, {tipo, id})`, usado en: la **ficha del creador** (sección "Historial" debajo de
  Contacto), la **vista de campaña** (sección al final, con ancla desde la cabecera "Historial (12)") y **Scouting**
  (panel de la propuesta abierta).
- **Escribir una nota** arriba: `textarea` "Escribe una nota para el equipo… (@ para mencionar)", **Guardar nota**
  (Ctrl/⌘ Enter). La @ abre un listbox accesible (patrón combobox de `ui/combobox.js`) con quienes **pueden ver esta
  ficha**; la mención queda como `@Nombre`. Texto de ayuda bajo el campo según la ficha: "Las notas de un creador las
  ve todo el equipo." / "Las ve quien ve esta campaña."
- **La lista:** iniciales, nombre, cuándo (con el absoluto en `title`), la nota con las menciones resaltadas, o el
  cambio en una línea; un grupo se abre con un botón (`aria-expanded`). Lo `recuperado` lleva "(recuperado del
  registro anterior)". "Ver más" pagina de a 50.
- **Filtros:** Todo / Notas / Cambios (segmentado) y **"Mostrar cambios del sistema (N)"**, apagado por defecto
  (preferencia del aparato con `store`).
- **Notas propias:** **Editar** (en el lugar; queda "editada") y **Borrar** con aviso y **Deshacer** (`volverNota`;
  entra al historial de la sesión). Un admin también puede borrar.
- Vacío: "Todavía no hay nada acá. Escribe la primera nota." Error de lectura: `errorBloque` con "Reintentar".
- Una nota nueva de otra persona aparece sola arriba, con un aviso discreto si estás escribiendo (no mueve el foco).
- **El editor del creador en B** ya no tiene "Nota del equipo": en su lugar, el enlace "Escribe notas en el
  Historial", que lleva a la sección con el foco en el campo. En Contacto → Más datos, `nota_equipo` se rotula **"Nota
  de la planilla"** (`CONT_CAMPOS` de `calculo/contacto.js`). A no cambia.
- Actividad: `registrar('nota')`. Manual cap. 4, 6, 8 y 11 ("Qué se guarda y quién lo ve").

## Criterios de aceptación
- [ ] En la ficha de un creador, una campaña y una propuesta: escribir una nota con una mención, editarla, borrarla y
  deshacer; la nota migrada de S85 aparece con su autor y fecha.
- [ ] Diez cambios seguidos de la misma persona se ven como un grupo; los del sistema no se ven hasta encender el
  interruptor, que dice cuántos hay.
- [ ] El `equipo` no ve, en la ficha de un creador, lo de una campaña que no ve (lo garantiza la RLS; el E2E lo mira).
- [ ] Lector de pantalla: la lista es una `ol` con `aria-label`, cada evento se lee completo; el listbox de menciones
  funciona con flechas, Enter y Esc.
- [ ] Unitarios en verde; E2E `pruebas/s86-*.spec.mjs` escrito; a 390 px se lee sin scroll horizontal.
- [ ] La evidencia de HECHO es `pruebas/s86-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)

**2026-11-18, en `v5` (sin PR: la CI está en pausa).** Tests primero: `calculo/historial.test.js` (35),
`datos/historial.test.js` (9), los de `avisos`, `contacto` y el editor (`alta-editor.test.js`), y el pgTAP
`23_linea_de_tiempo_fichas.test.sql`, cada uno en rojo antes del código. E2E `pruebas/s86-historial-y-notas.spec.mjs`
(86.1–86.6), escrito para la CI: aquí no corre contra Supabase. Revisado en local con Chromium, el build de test y una
base de mentira (`page.route`) a 1280 y 390 px: notas con @mención por teclado, editar, borrar y Deshacer, grupos,
filtros, el interruptor del sistema, "Historial (N)", el borrador y el foco que sobreviven a un repintado de la campaña,
el enlace del editor, Scouting, sin scroll horizontal y A sin cambios.

Decisiones:
- **Sí toca la base, poco:** la RPC de S85 no decía de qué campaña o creador era cada cambio, y sin eso no se puede
  escribir "pasó a @ana … en «Verano»". La migración `20261118195748_linea_de_tiempo_fichas.sql` la vuelve a crear con
  `persona_id`, `campana_id` y `propuesta_id` al final (drop + create, con su grant). Sección en `docs/salida-v5.md`.
- **"Mostrar cambios del sistema (N)":** N sale de un HEAD con `count=exact` sobre `historial` (la misma RLS); encender
  el interruptor vuelve a pedir la primera página con `p_sistema`. Si el conteo falla, el interruptor va sin número.
- **El bloque se mueve, no se rearma:** la campaña se repinta entera con cada cambio en vivo; `montarHistorial` lleva el
  mismo nodo al contenedor nuevo, con lo escrito, sus oyentes, el foco y el cursor. La raíz es `.histl`: `.hist` ya era
  el histograma de `radar.css` (le ponía `height:96px`).
- **Menciones:** la lista ofrece a quien puede ver la ficha según lo que el Radar sabe (`quienesVen`); los admins de
  una campaña del Radar no se ofrecen si no son responsables (el Radar no sabe quién es admin desde una cuenta
  `equipo`); la base limpia igual (S85). Solo se resalta a quien quedó en `menciones`.
- **S87 llegó a `v5` mientras tanto:** la migración quedó con timestamp posterior a `piezas_plan` y `textoEvento` dice
  también los cambios de una pieza comprometida (`plan_id`: comprometida, fecha, publicada, pendiente).
- **Grupos:** "Ana cambió 4 cosas" con **Ver cuáles** (`aria-expanded`); se agrupa por actor **y** origen.
- **Deshacer:** escribir (la borra), editar (vuelve el texto anterior) y borrar (`volverNota`) entran al historial de la
  sesión; `ACCIONES_DESHACER` suma `escribir-nota`, `editar-nota` y `borrar-nota`.
- **El editor de B:** sin "Nota del equipo"; la nota vieja del editor se conserva al guardar (no se borra de
  `ediciones`) y en B ya no pisa `nota_equipo`, que se rotula "Nota de la planilla" solo en B (`ROTULO_B`): A sigue
  igual, con su `CONT_CAMPOS`.
- **No confirmado aquí:** el E2E contra Supabase (Realtime de `notas`, la RLS en la pantalla de `equipo2`, la nota
  migrada de S85 con su autor: el seed no trae "Notas del equipo", así que 86.2 la imita con una nota de otra persona).
