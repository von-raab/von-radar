# S60 — B por defecto y selector fuera de la vista

**Rama:** `s60-b-por-defecto` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S60`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v4-entrega.md` y este archivo, y ejecuta el slice S60.

## Qué hacer
Decisión P1 del PRD. Hoy `disenoGuardado()` (`src/diseno.js`) devuelve `'a'` salvo que alguien haya elegido B: una
persona nueva ve el Radar viejo sin campañas, publicaciones, Clientes, listas, formularios, reporte final ni Usuarios
(U1). El selector "A | B" (`.abtest` en `index.html`, `#abMenu`) lo ven todos con el rótulo "prueba A/B" (U2).

1. **B por defecto:** `disenoGuardado()` devuelve `'b'` salvo que `localStorage.radar_diseno === 'a'`. Sin nada
   guardado, abre B.
2. **El selector sale de la barra y del menú Más.** Queda una sola opción, solo para admin, en Ajustes (B): "Diseño
   clásico (la versión anterior)" con un interruptor, que llama a `aplicarDiseno` y guarda como hoy. En A, para volver,
   el mismo interruptor sigue visible (si no, nadie puede regresar). Quita el `aria-label` "prueba A/B" y el tooltip
   "el rediseño en prueba"; `ubicarSelectorDiseno` deja de hacer falta o queda inerte.
3. **Los E2E existentes siguen corriendo en A:** en `abrirRadar` (`pruebas/radar.mjs`), si el test no fijó
   `radar_diseno`, fíjalo en `'a'` (igual que hace con `radar_intro_modo`). Los tests de B siguen poniendo `'b'`.
4. Un E2E nuevo abre el Radar **sin** `radar_diseno` por la vía de `ponerSesion` + `page.goto` (no `abrirRadar`) y
   comprueba `document.documentElement.dataset.diseno === 'b'`; otro comprueba que `equipo` no ve el interruptor y
   `admin` sí, y que al pasar a A y recargar sigue en A.
5. U21 queda cubierto por abrir B; no toques el CSS de A.
6. `pruebas/diseno-ab.spec.mjs` y `pruebas/s30-cimientos-v2.spec.mjs` se adaptan al interruptor nuevo.

## Criterios de aceptación
- [ ] Una visita nueva abre B; con `radar_diseno = 'a'` abre A. A no cambia de aspecto ni de comportamiento.
- [ ] El selector no está en la barra ni en Más; el interruptor está solo en Ajustes y solo para admin.
- [ ] Todos los E2E que corren en A siguen en verde sin tocarlos (salvo los dos del selector).
- [ ] La evidencia de HECHO es `pruebas/s60-*.spec.mjs` en `main`. CI en verde. `CLAUDE.md` actualizado (sección de
  la prueba A/B: "B es la versión por defecto desde S60").

## Notas de ejecución

- **B por defecto (U1):** `disenoGuardado()` devuelve `'a'` solo con `radar_diseno_clasico === '1'`; sin nada guardado,
  con otro valor o sin `localStorage`, `'b'`. **Clave nueva** (pedido del coordinador al revisar el PR): la elección
  vieja del selector A | B (`radar_diseno`) ya no cuenta y `disenoGuardado` la borra. Si no, alguien del equipo que
  alguna vez apretó "A" quedaba atrapado en A, porque el interruptor nuevo es solo de admin. El interruptor guarda
  `'1'` (A) o `'0'` (B). Por eso el punto 1 y los criterios de arriba, que hablan de `radar_diseno = 'a'`, se leen
  como `radar_diseno_clasico = '1'`. Test unitario nuevo `src/diseno.test.js` (también `elegirDiseno`).
- **Selector fuera (U2):** se quitaron `.abtest` (barra), `#abMenu` (menú Más), `ubicarSelectorDiseno`,
  `montarSelectorDiseno` y su CSS en `src/estilos/b/`. En su lugar, en Ajustes (`#vCfg`, HTML fijo en `index.html`),
  la sección `#cfgDiseno` con `data-solo-admin` y el interruptor `#cfgClasico` (`role="switch"`, `aria-checked`,
  encendido = A). Lo engancha `montarInterruptorDiseno` desde `arranque.js` (tiene que quedar en `diseno.js`: el E2E
  de S19 exige que `localStorage` solo aparezca ahí y en `ui/store.js`). Su CSS va en `src/estilos/b/indice.css` sin
  prefijo, como iba el selector, porque se ve en las dos versiones; `admin.css` lo pasa a los tokens de B. En A solo lo
  ve un admin, en Ajustes: es la única forma de volver.
- **E2E en A:** `abrirRadar` fija `radar_diseno_clasico = '1'` si el test no lo fijó; los specs de B pasan de
  `radar_diseno = 'b'` a `radar_diseno_clasico = '0'` (y los que abrían A, a `'1'`). La vigía (`pruebas/vigia/`) no se
  tocó: corre contra producción y su `radar_diseno = 'b'` abre B con el código de antes y con el de ahora. Helper nuevo `cambiarDiseno(page, d)`
  (aprieta por el DOM el mismo interruptor `#cfgClasico`, que está en la página para todos los roles y el CSS esconde a
  quien no es admin; por el puente no se podía: `elegirDiseno` vive en el archivo de entrada y `main.js` no lo usa, y el
  `void [...]` de `main.js` no sobrevive al build, así que el nombre no llega al eval).
- **Specs tocados más allá de los dos del selector:** once specs de B (S31–S40, S56) hacían clic en
  `[data-diseno-btn]` para comprobar que "en A nada cambia". El botón ya no existe: esos clics pasan a
  `cambiarDiseno(page, d)`, sin cambiar lo que comprueban. El test de S40 que revisaba dónde iba el selector a 390 px
  pasa a comprobar que ya no está ni en el menú ni en la barra. Los specs que abren sin `abrirRadar` (`ponerSesion` +
  `page.goto`: S9, S18, S22, S46, humo) ahora abren B, que es lo que ve una persona nueva; no se tocaron.
- Texto de Eficiencia en A para admin: "elige B en el selector A | B" pasa a "apaga Diseño clásico en Ajustes".
- **U21** queda cubierto por abrir B; el CSS de A (`radar.css`) no se tocó.
- Sin Docker local: los E2E se validan en la CI. `lint.mjs --app` sin FAIL (los WARN son de antes: sombras, eyebrows).
