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
