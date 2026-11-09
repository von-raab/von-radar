# S66 — Textos, ayuda y tutorial al día

**Rama:** `s66-textos-ayuda-tutorial` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S66`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v4-entrega.md` y este archivo, y ejecuta S66. Skills `design:ux-copy`, `ux-heuristics`.
> Tono: español conversacional, el mismo del resto de la app. Nada de jerga interna ("prueba A/B", "backend", "S19").

## Hallazgos que cierra
- **U3 (Alto).** Textos que contradicen cómo funciona la app: `src/vistas/mas.js` ("Tu trabajo se guarda en este
  navegador… no está en un servidor"), `kalai.js` (varias respuestas: "si tu compañera abre el mismo link, no ve tus
  ediciones… Cuando exista login", "Queda guardado en este navegador", "Cuando haya backend"), `audiencia.js`,
  `estadistica.js`, `index.html` (`#bExportar`: "lo que quedó en este navegador"). Desde S19/S20 todo se guarda en
  Supabase y lo ve todo el equipo. Revisa **todas** las respuestas de Kal.AI (`PREG` y afines) y cada `.nota` con
  `grep -n "navegador\|servidor\|backend\|login" src/vistas src/ui index.html`.
- **U16 (Medio).** "Importar mis datos" / "Exportar mis datos" en Más parecen funciones normales. Rotúlalos como
  "Migración desde la versión sin login" y déjalos solo para admin (`data-solo-admin`), con una nota de qué son.
- **U13 (Medio).** El tutorial de Kal.AI (`TUT` en `kalai.js`) es de la época de A. Reescríbelo en 6 a 8 pasos para B:
  Home → buscar (Ctrl+K) → propuesta y compartir con el cliente → crear campaña e invitar → formulario para creadores →
  publicaciones → reporte final → Clientes. Con `inert` como ya hace (S62 de Kal.AI, PR #62). Si el usuario está en A,
  el tutorial viejo sigue (no lo toques).
- **U14 (Medio).** No hay dónde ver los atajos (Ctrl/⌘+K, "/", Ctrl+\). Un botón "?" en la barra de B (y la tecla
  `?` fuera de un campo) abre un panel con los atajos y un enlace a `docs/manual-del-radar.md` (lo escribe S74; deja el
  link al archivo en GitHub).
- **U18 (Medio).** `src/ui/guardado.js` / `datos/trabajo.js`: el error genérico queda "No se guardó la propuesta: La
  base no aceptó el cambio." → "No se guardó la propuesta. Vuelve a intentar; si sigue pasando, avísale a un admin
  (código X)". Revisa los `traducir` de `trabajo.js`.
- **U19 (Bajo).** `src/vistas/eficiencia.js`, panel de errores: una línea de ayuda "Si un error se repite, copia la
  fila y mándala a quien dé soporte".
- **U20 (Bajo).** `src/ui/enlace-publico.js`: "¿Seguro?" → "Sí, desactivar el enlace", con la consecuencia al lado
  ("el cliente ya no podrá abrirlo; no se puede deshacer").
- **U22 (Bajo).** `index.html` `#accConfig`: sin nombres de variables; "El Radar no está bien instalado. Avísale a
  quien lo administra." Las variables, en `docs/despliegue.md` (ya están).

## Criterios de aceptación
- [ ] `grep` de "navegador", "servidor", "backend", "Cuando exista login" en `src/` e `index.html` no deja ningún texto
  de UI que mienta (comentarios de código aparte).
- [ ] E2E: el tutorial de B recorre sus pasos y cierra con foco restaurado; el panel "?" abre y cierra; `equipo` no ve
  Importar/Exportar.
- [ ] La evidencia de HECHO es `pruebas/s66-*.spec.mjs` en `main`. CI en verde. `CLAUDE.md` al día.

## Notas de ejecución

- **U3:** cambiados los textos de Más (Exportar/Importar), Kal.AI ("¿Se guarda lo que hago acá?", "¿Cómo agrego un
  creador?" y el del tema), Audiencia, las noticias de Estadística (además: "Las publica un admin", que es lo que pasa
  desde S20) y el menú. `src/textos.test.js` revisa `index.html`, `main.js`, `vistas/` y `ui/` (sin comentarios ni
  etiquetas) contra una lista de frases que mienten. Lo que sigue diciendo "este navegador" es cierto (preferencias,
  diseño clásico, la exportación de la versión sin login).
- **U16:** grupo propio del menú con `data-solo-admin` (en A y en B: el menú es el mismo). "Tus datos" pasó a "Tu
  sesión" (quedan "Cambiar mi contraseña", de S65, y Salir). Los E2E de S11 (11.3) y S19 que pasan por el menú ahora entran como admin.
- **U13:** `TUT_B` con 8 pasos. Los de formulario, publicaciones y reporte final señalan la lista de campañas en vez
  de abrir una (puede no haber ninguna); el texto dice dónde está cada cosa. No menciona "qué sí / qué no" del brief
  porque eso lo trae S68.
- **U14:** el botón no se muestra bajo 700 px (en el celular no hay teclado y la barra ya va justa; S72 ve la
  navegación en celular). La tecla `?` no abre nada si hay otro `<dialog>` abierto o Kal.AI. El enlace al manual
  apunta a `main`: funciona cuando S74 lo escriba, y solo para quien tenga acceso al repo privado.
- **U18:** `errorGenerico(codigo)` en `datos/trabajo.js` y también en `datos/config.js`. El código se muestra solo si
  tiene forma de código (2–10 letras o números), nunca el mensaje de la base.
- **U20:** la confirmación dura 6 s (antes 4) para alcanzar a leer la consecuencia; "El creador" en un formulario.
- **U19, U22:** texto en `index.html`. Las variables ya estaban en `docs/despliegue.md`.
- `lint.mjs --app` de design-taste-frontend: 0 FAIL (los 4 WARN son de líneas anteriores a S66). El dialog se miró en
  Chrome a 1280 y 390 px sobre el build.
- Sin Docker local: los E2E (`s66-…`, y los ajustes en s11, s19 y s53) se validan en la CI.
