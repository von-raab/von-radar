# PRD — Radar v2.1 (opción B): revisión y mejoras para el día a día

**Fecha:** 2026-11-03 · **Estado:** aprobado por el usuario (checklist del 2026-11-03) · **Slices:** S40–S52
**Base:** `main` con la v2 (S30–S39) y los arreglos de la revisión (PR #48 cálculos, #49 campañas, y el de
seguridad y datos). Todo es **solo para la versión B**: A no cambia (ver `docs/historia/PRD-v2-opcion-b.md` §2).

> **Prompt para Conductor (en cada slice):** el paso 0 es `bash scripts/prerrequisitos.sh SXX`. Si no dice
> `LISTO`, detente y reporta el mensaje.

## 1. Por qué

Una prueba funcional y una revisión de código de B (2026-11-03) encontraron fallos de uso real, y el equipo
eligió mejoras para que B sea su herramienta diaria: rápida al abrir, con atajos, sin pasos repetidos, y con la
operación cuidada (sin pausas de Supabase, con respaldo y vigilancia).

## 2. Lo aprobado y el slice que lo hace

| # | Pedido | Decisión | Slice |
|---|---|---|---|
| 1 | Crear campaña y cifras | El brief sin valores reales de ejemplo (placeholders), cifras de la lista de Campañas iguales a las de la vista tipo Lefty (misma fuente), el título "Crear campaña" visible en B | S40 |
| 2 | Navegación | Eficiencia alcanzable con la barra plegada y en celular; calendario, alertas y "Tus campañas" abren la vista de la campaña; Enter en el buscador de Creadores busca (abre la ficha solo si hay un resultado) | S40 |
| 3 | Detalles visuales | Panel de comparar bajo los modales; el selector A/B no tapa botones en celular; "Ver la propuesta" cierra con Escape; cifras grandes como "$2.085M" → "$2.086 mil M" o "$2,1 mil M" según el formato del proyecto; sin el hueco de 40 px en Eficiencia | S40 |
| 4 | Buscador global ⌘K | Ctrl/⌘ + K abre una paleta: creadores (usuario, nombre), campañas, propuestas y vistas; teclado completo; resultados en < 50 ms con 6.500 creadores | S41 |
| 5 | Filtros guardados | Tabla `filtros_guardados` (dueño, nombre, filtros jsonb) con RLS por dueño; guardar, aplicar, renombrar y borrar desde Creadores | S42 |
| 6 | Acciones en lote | En la vista de lista de Creadores: casillas, "Agregar a campaña…", "Agregar a propuesta…" y "Exportar a Excel" con los elegidos | S43 |
| 7 | Cargas sin espera | Esqueletos con el tamaño real mientras carga; avisos breves ("Guardado", "Agregado") con "Deshacer" donde la acción lo permite | S44 |
| 8 | Abrir al instante | Copia local en IndexedDB de lo último cargado (**sin** la tabla `contactos`: los datos personales siguen pidiéndose a la base cada vez); abre con la copia y se actualiza en segundo plano; se borra al salir | S45 |
| 9 | Cargar por vista | División del código por vista con `import()`; el paquete inicial baja de ~1,1 MB; sin romper el puente de pruebas | S46 |
| 10 | Cambios en vivo | Supabase Realtime en `campanas`, `campana_creadores`, `campana_pasos` y `propuestas`: lo que cambia otro miembro aparece sin recargar | S47 |
| 11 | Registro de errores | Tabla `errores_cliente` (sin datos personales: mensaje, archivo, vista, versión, navegador); inserta cualquier miembro, lee solo admin; panel en Eficiencia | S48 |
| 12 | Supabase sin pausas | GitHub Action semanal (lunes) que hace una consulta liviana con la clave pública | S49 |
| 13 | Respaldo semanal | GitHub Action semanal con `pg_dump`, **cifrado** con una clave que pone el usuario, guardado como artefacto privado de 90 días | S50 |
| 14 | Vigilancia de producción | GitHub Action diaria que entra a producción con un usuario de prueba, recorre B y abre un issue si algo falla | S51 |
| 15 | Merge automático | Un workflow que mergea los PR con la etiqueta `automerge` cuando toda la CI está en verde | S52 |

## 3. Lo que necesita el usuario (secretos de GitHub y cuentas)

- **S50:** `SUPABASE_DB_URL` (cadena de conexión de la base, en Supabase → Connect) y `RESPALDO_CLAVE` (una frase larga para cifrar).
- **S51:** `RADAR_PROD_URL`, `VERCEL_BYPASS` (Vercel → Settings → Deployment Protection → Protection Bypass for Automation) y un usuario de prueba **de rol `equipo`** con su clave (`VIGIA_USUARIO`, `VIGIA_CLAVE`), creado por el admin solo para esto.
- **S52:** que el usuario ponga la etiqueta `automerge` a los PR que quiere que entren solos (o que la pongan los agentes cuando él lo pida).
- Sin esos secretos, los workflows terminan con un aviso claro y no fallan en rojo.

## 4. Decisiones (revisables)

- **Datos personales fuera del navegador (S45):** la copia local excluye `contactos` (RUT, teléfono, dirección, correo); se pide fresca a la base. Al salir se borra la copia.
- **Merge automático (S52):** GitHub no ofrece protección de ramas en repos privados del plan gratis, así que el auto-merge nativo no se puede exigir; se hace con un workflow propio por etiqueta.
- **Registro de errores (S48):** nunca guarda textos de la pantalla ni datos de creadores; el mensaje se recorta y se le quitan correos y números largos.

## 5. Slices y orden

| Slice | Qué | Requiere | Toca |
|---|---|---|---|
| S40 | Fallos de B (crear campaña, cifras, navegación, visual) | arreglos de la revisión en `main` | `campanas.js`, `campana.js`, `alertas.js`, `home.js`, `creadores.js`, `scouting.js`, `index.html`, `b/*.css` |
| S41 | Buscador global ⌘K | — | `ui/paleta.js` (nuevo), `index.html`, `b/base.css` |
| S42 | Filtros guardados | — | migración, `datos/filtros.js`, `creadores.js` (barra de filtros) |
| S43 | Acciones en lote | S42 | `creadores.js` (lista), `campanas.js` (agregar a campaña) |
| S44 | Cargas sin espera | S40 | `ui/avisos.js` (nuevo), vistas |
| S45 | Abrir al instante | — | `datos/cargar.js`, `datos/cache.js` (nuevo), `arranque.js` |
| S46 | Cargar por vista | S40–S45 | `main.js`, `vite.config.js` (va al final: toca todo) |
| S47 | Cambios en vivo | S45 | `datos/vivo.js` (nuevo), `main.js` |
| S48 | Registro de errores | — | migración, `datos/errores.js`, `arranque.js`, `vistas/eficiencia.js` |
| S49 | Supabase sin pausas | — | `.github/workflows/` |
| S50 | Respaldo semanal | — | `.github/workflows/` |
| S51 | Vigilancia de producción | — | `.github/workflows/`, `pruebas/vigia/` |
| S52 | Merge automático | — | `.github/workflows/` |

**Olas:** 1 = S41, S42, S48, S49–S52 (en paralelo). 2 = S40, S45. 3 = S43, S44, S47. 4 = S46.

## 6. Criterios generales

- Todo lo visible, solo en B (`esB()`), y A igual: E2E de A en verde.
- Tablas nuevas con RLS y pgTAP; migraciones con `npx supabase migration new`.
- Sin datos personales en tests, logs, artefactos sin cifrar ni commits.
- `lint.mjs --app` de la skill `design-taste-frontend` sin FAIL en el CSS que se toque.
