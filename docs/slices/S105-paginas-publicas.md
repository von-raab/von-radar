# S105 — Páginas públicas y formulario del creador

**Rama:** `s105-paginas-publicas` · **Base:** `v5` · **Requiere:** la v5 (S97 y S102) · **Tamaño:** M ·
**Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S105`. Si no dice `LISTO`, detente y reporta el
> mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-1-arreglos.md` (§2.5 y §5.8), `docs/slices/S95-formulario-mas-completo.md`,
> `docs/slices/S97-aprobacion-enlace-cliente.md`, `docs/arquitectura/paginas-publicas-y-formulario.md` y este archivo,
> y ejecuta el slice S105.
> Skills: `superpowers:test-driven-development`, `design:accessibility-review`, `design:ux-copy`, `ux-heuristics`,
> `microinteractions`, `design-taste-frontend`.

## Por qué
Las páginas `/p/…` las usan personas de afuera: creadores y clientes, muchos en el celular y algunos con lector de
pantalla. Ahí está el hallazgo de uso más grave: el formulario **corrompe en silencio** una dirección como "Pasaje 7"
(P1, alta). Además el formulario agradece antes de enviar (P3), la región viva lee la página entera (P4), la
revisión y la lista del cliente pierden el foco y no anuncian errores (P5), los bordes y la opción elegida no se ven
(P6), el combobox de comunas no dice nada (P10) y "Reintentar" de la lista es chico al tacto (P11). Todo vive en
`src/publico/`, `publico.html`, `src/ui/combobox.js` y los tres CSS públicos.

## Qué hacer

- **P1 (`src/publico/formulario.js`, `src/calculo/formulario.js`):** no partir lo escrito a mano. Separar el número
  solo cuando el texto llegó por el autocompletar (`inputType === 'insertReplacementText'` o un `input` sin teclas
  antes). Si se escribió a mano y termina en número, mostrar bajo Calle "¿El 1520 es el número? Pasarlo a Número"
  (`data-accion`, un toque lo pasa; si no, nada cambia).
- **P3:** "Gracias por avisar" solo en la pantalla Recibido. Antes de enviar, bajo "No, gracias": "Toca Enviar
  respuesta para avisarle al equipo".
- **P4 (`publico.html`, `src/publico/main.js`, `formulario.js`, `lista.js`):** quitar `aria-live` y `aria-busy` de
  `#pub`; un `<p role="status">` aparte, vacío desde el principio, para el cambio de estado ("Enlace abierto", "Este
  enlace venció"). Quitar `aria-live` de cada `.fc-err` (ya están en `aria-describedby`). `#fcResumen` se escribe
  solo al enviar, no en `marcar()`.
- **P5 (`src/publico/revision.js`, `lista.js`):** en la revisión, `.rv-estado` es un nodo fijo fuera de lo que se
  repinta (o se actualiza solo su texto); si falla, el foco va a "Reintentar". En la lista, tras "Volver" el foco va a
  "Confirmar selección" y tras confirmar a `.pl-confirmada` (`tabindex="-1"`); "Selección confirmada" se escribe en un
  `#plVivo role="status"` que existe desde el principio.
- **P6 (`src/estilos/formulario-publico.css`, `publico-lista.css`, `publico-revision.css`):** token
  `--p-control-borde` ≥ 3:1 en claro y oscuro, usado en `.fc-campo input/select`, `.cbx-in`, `.fc-opcion`, `.fc-vop`,
  `.pl-op`, `.pl-coment textarea`, `.rv-op.cambios`, `.rv-form textarea` y `.rv-sec`. La opción elegida suma una marca
  que no depende del color (un visto o borde de 2 px en `--p-text`).
- **P10 (`src/ui/combobox.js`):** un `<span class="cv-sr" role="status">` propio del combobox con "7 comunas" o el
  texto de `nada`, después de cada filtrado (con ~300 ms de espera). Sirve también en la app (ciudad, keywords).
- **P11 (solo `publico-lista.css`):** `.pl-link` con `min-height: 44px` y padding en `@media (pointer: coarse)`, como
  `.rv-link`. Las casillas de la app son de S107.
- Manual: el capítulo del formulario y de la lista del cliente, si cambia un texto que se cita.

## Test primero
- `src/calculo/formulario.test.js`: "Pasaje 7", "Calle 2" y "Ruta 68" escritos a mano → `null`; los casos de hoy
  siguen.
- `src/publico/formulario.test.js`: tocar "No, gracias" no muestra "Gracias por avisar"; tras enviar, sí. El resumen
  no se reescribe al escribir. Ningún `.fc-err` con `aria-live`.
- `src/publico/main.test.js`: `#pub` sin `aria-live`; el `role="status"` existe antes de pintar.
- `src/publico/revision.test.js` y `lista.test.js`: el foco tras error, tras "Volver" y tras confirmar.
- Test nuevo `src/estilos/contraste-publico.test.js` (no toques `contraste-b.test.js`, que es de S107): bordes de
  controles ≥ 3:1 y la opción elegida con marca que no es color, en claro y oscuro.
- Test del combobox (P10): el aviso dice cuántas opciones hay o el texto de `nada`.
- E2E `pruebas/s105-paginas-publicas.spec.mjs`: formulario a 390 px con "Pasaje 7" y Número "1520" → se envía
  "Pasaje 7" y "1520"; "No, gracias" → enviar → Recibido.

## Cómo verificar
- La lista de "Antes de empujar" de `CLAUDE.md` con `npx vitest run --testTimeout=120000`; `npx playwright test
  --list` sin errores.
- `npm run revision-visual -- origin/v5 --vistas <las públicas> --anchos 390,1440 --detalle`: los bordes y la opción
  elegida cambian a propósito; explica cada par; sin desbordes ni montados a 390 px.
- Con el lector de pantalla del sistema o el árbol de accesibilidad de Chromium: la lista y el reporte ya no se leen
  de corrido.

## Qué toca la base
Nada.

## Criterios de aceptación
- [ ] Una calle escrita a mano que termina en número no se parte.
- [ ] "Gracias por avisar" solo después de enviar.
- [ ] Ninguna región viva envuelve la página; los avisos que importan (Guardado, Recibido, Selección confirmada) se
  anuncian.
- [ ] Bordes ≥ 3:1 y opción elegida visible sin color, en claro y oscuro.
- [ ] La evidencia de HECHO es `pruebas/s105-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
