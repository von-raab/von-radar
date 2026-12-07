# PRD — Radar v2 (opción B): el feedback de la agencia del 2026-10-29

**Fecha:** 2026-10-29 · **Estado:** aprobado por el usuario (documento "Von Radar", 10 páginas) · **Slices:** S30–S39
**Base:** la prueba A/B del PR #35 (`src/estilos/b/`, `src/diseno.js`). Este PRD reemplaza al diseño de fase 3
(`docs/historia/superpowers/specs/2026-10-19-fase3-feedback-agencia-design.md`) en lo que se superponen.

> **Prompt para Conductor (en cada slice):** el paso 0 es siempre `bash scripts/prerrequisitos.sh SXX`. Si no dice
> `LISTO`, detente y reporta el mensaje.

## 0. Antes de empezar

- **PR #35 tiene que estar mergeado en `main`.** Sin eso no existen `src/estilos/b/` ni `src/diseno.js`, y Conductor
  no ve los slices (los workspaces salen de `main`). `prerrequisitos.sh` lo revisa (`S30` requiere `ab-mergeado`).
- **Supabase del plan gratis se pausa** tras ~7 días sin uso. Si la app dice "No pudimos conectar con el servidor",
  el proyecto está `INACTIVE`: se reactiva desde el panel de Supabase (o la Management API, `POST /projects/{ref}/restore`).

## 1. Por qué

El equipo probó la opción B y pidió que sea **la herramienta del día a día**, como Lefty: abrir y ver lo propio,
encontrar creadores rápido, armar campañas sin fricción y saber qué hay que hacer hoy. 90 % de uso en computador.

## 2. Regla de oro: A no cambia

- Todo lo nuevo se ve **solo en B**. A queda como estaba, para comparar.
- B deja de ser "solo CSS": desde S30 el JS puede pintar distinto en B con `esB()` (`src/ui/version.js`). Al cambiar
  A ↔ B, la vista actual se vuelve a pintar (sin recargar).
- Los cambios de **datos y esquema** son aditivos y los comparten las dos versiones (A los ignora).
- Lo de B que es HTML fijo va con `hidden` y lo muestra el CSS de B (como ya hace `#bSecciones`).
- Cada slice agrega sus E2E en `pruebas/` corriendo en B (`localStorage.radar_diseno = 'b'`), y confirma que A sigue
  igual: `pruebas/diseno-ab.spec.mjs` y los E2E existentes, que corren en A, deben seguir en verde.

## 3. Lo que pidió el equipo, por pantalla (y el slice que lo hace)

| # | Pedido (palabras del documento) | Decisión | Slice |
|---|---|---|---|
| 1 | "Panorámica de la cartera" → que diga **Home**; dejar "última carga" y **versión (1.0)** | Título "Home"; subtítulo con la última carga y "Versión 1.0" (constante en `version.js`) | S31 |
| 2 | Borrar el aviso **demo** de las flechas ▲▼ | En B no se muestra el aviso ni las flechas de demostración; solo flechas reales (con ≥ 2 capturas) | S31 |
| 3 | **Home personal**: el dashboard, **tus campañas**, botón **"+"** para agregar rápido | Bloque "Tus campañas" (las creadas por quien entró, con estado y fechas) y un botón "+" con: nueva campaña, nueva propuesta, agregar creador | S31 |
| 4 | Sacar "**Dónde rinde mejor cada seguidor**" del Home; "que quede como una pestaña" | Pasa a una pestaña nueva "Rendimiento" dentro de Estadística | S31 |
| 5 | **Banner horizontal chico de alertas** | Franja de una línea arriba del Home, con contador y desplegable | S32 |
| 6 | Alertas de **tiempo de las campañas** y un **calendario** | Alertas: campaña que empieza/termina en ≤ 3 días, campaña vencida sin cerrar. Calendario mensual de campañas | S32 |
| 7 | Alerta de **lo manual que no se hizo** ("si pasa el día y no lo hice manual, generar una alerta") | Los pasos "a mano" de cada campaña (seguimiento en Lefty, despacho, etc.) tienen fecha; vencido y sin marcar → alerta | S32 |
| 8 | **2 tipos de usuarios**; el **administrador** ve eficiencia, cuánto scraping se ha hecho y cuántos recursos se gastaron | Los roles ya existen (equipo/admin). Pestaña "Eficiencia" solo admin: uso por persona, cargas/scraping hechos (filas, cuentas, duración) y recursos (registro de cada carga; costo de Apify cuando exista) | S33 |
| 9 | Creadores: **filtro por cantidad de seguidores** | Rango desde/hasta con atajos Nano/Micro/Macro/Celebrity | S34 |
| 10 | Borrar las etiquetas "Ya trabajó con nosotros", "Nunca activado", "Listos para despachar" | Se quitan de las etiquetas de B (los mismos filtros siguen en Campañas y Despacho) | S34 |
| 11 | "**+ Agregar creador**" más grande que "Comparar" | Agregar creador pasa a botón principal; Comparar, secundario | S34 |
| 12 | Botón **crear la campaña e ir seleccionándolos** | Modo "Armar campaña": marcar creadores desde la grilla y "Crear campaña con N" lleva a Crear campaña con ellos ya invitados | S34 |
| 13 | Plantilla: **eng por 100 y por 1000**; **likes collab promedio últimos 5 post**; **comments collab**; borrar "publicaciones" | Eng/100 = interacciones por cada 100 seguidores; Eng/1000 = por cada 1.000; likes y comentarios promedio de sus últimas 5 piezas con nosotros (tabla `piezas`); "Publicaciones" fuera | S34 |
| 14 | Ficha: fuera **tarifa declarada** y **de dónde salió** | Se quitan de la ficha en B (el dato sigue en la base) | S35 |
| 15 | **Personalidad** arriba, al principio, con botón **"+"** | Personalidad sube al comienzo de la ficha; "+" agrega una etiqueta propia del equipo | S35 |
| 16 | Contacto: **Nombre, celular, mail, Instagram, TikTok** | El bloque Contacto muestra esos cinco campos (Instagram y TikTok desde sus cuentas), con copiar | S35 |
| 17 | Editor: "usuario que se muestra" → **sus redes sociales**, con campo para **más de una**; borrar **seguidores totales** y **engagement** | Lista editable de cuentas (red + usuario, "+ otra red"); las métricas dejan de editarse (vienen del importador) | S35 |
| 18 | Crear campaña: **todos los nombres visibles**; **desplegables buscables** | Sin cortar nombres; los selects largos pasan a un combobox buscable | S36 |
| 19 | "Red" → **Plataforma**, seleccionable, **más de una** | Chips multi-selección: Instagram, TikTok, YouTube, X | S36 |
| 20 | **Formato de publicaciones**; **fecha de inicio y término**; **selección y creación de keywords** | Formatos multi-selección (Reel, Post, Carrusel, Story, Video TikTok, Live, Short); fechas obligatorias; keywords como chips con autocompletar de las ya usadas | S36 |
| 21 | "A quién invitamos": **pegar una lista** y que se suban al tiro; los que no, **agregar manual** | Pegar handles (líneas, comas o espacios, con o sin @, o URLs) → encontrados se agregan, ambiguos se preguntan, no encontrados quedan para alta manual | S37 |
| 22 | Filtros: **ciudades principales**, **canje promedio/mínimo/máximo**, **género**, **edad mín/máx**, **personalidad**; eliminar "audiencia mujeres mínima"; **buscar una persona** | Filtros nuevos (ver §5 para las definiciones) y un buscador por nombre o usuario | S37 |
| 23 | **Animación** al agregar ("se carga, pero si no se va a agregar 14 veces") | Al apretar "+", la persona vuela a "Creadores invitados", el botón queda en "Agregado" y no se puede repetir | S37 |
| 24 | **Botón de edición en el creador** invitado | Lápiz por fila que abre el editor de la plantilla | S37 |
| 25 | "**RR.SS**": seleccionar cuáles se quieren **scrapear** | Por creador invitado, marcar qué cuentas se siguen en la campaña (se guarda; lo usa la fase 4 de scraping) | S37 |
| 26 | "**Piezas**": que muestre **qué tipo de piezas** son | Por creador, las piezas por formato (p. ej. 2 Reel + 1 Story) según los formatos del brief | S37 |
| 27 | **Borrar el dashboard de "Poner en marcha"**, que salga **lo mismo que en Lefty** y una **animación bonita de "haciendo tu campaña"** | Al crear: animación "Armando tu campaña…" y luego la vista de campaña tipo Lefty: cabecera con fechas y plataformas, cifras, y la tabla de creadores con estado (invitado, aceptó, publicó), piezas y resultados | S38 |
| 28 | Reportes: **2 botones**, uno para **Google Slides** y otro para **Google Sheets** | Primero descargas que Google abre (.pptx y .xlsx); con la conexión a Google configurada, se crean directo en el Drive de la agencia | S39 |

## 4. Fuera de alcance (y por qué)

- **Scraping real** (Apify): sigue en la fase 4. S33 y S37 dejan listos el registro de cargas y la selección de cuentas.
- **Costo en dinero de Supabase/Vercel** en Eficiencia: no hay API pública segura para leerlo desde el navegador;
  se muestra el uso de la plataforma y el registro de cargas. El costo de Apify entra cuando exista el scraping.

## 5. Definiciones y decisiones (revisables por el usuario)

- **Eng por 100 / por 1000:** (likes + comentarios promedio) ÷ seguidores × 100 y × 1.000. "Por 100" es el ER en %.
- **Likes y comentarios collab:** promedio de las **últimas 5 piezas con nosotros** (`piezas`, por fecha). Sin piezas: "—".
- **Canje promedio/mínimo/máximo:** el valor del producto o tarifa por creador (`contactos.tarifa`, y
  `campana_creadores.extra.canje` cuando la campaña lo registra). El filtro deja elegir un rango.
- **Género y edad mín/máx:** de la **audiencia** del creador (`cuentas.audiencia`): género predominante y rango de edad
  principal. Si el equipo quería el género y la edad **del creador**, se agrega un campo en el editor (decisión abierta).
- **"Lo mismo que en Lefty":** la vista de campaña de Lefty (tabla de influencers con estado y resultados). Si hay una
  captura de referencia de Lefty, adjuntarla al slice S38.
- **Pestaña de "Dónde rinde":** dentro de Estadística ("Rendimiento"), no en el menú principal.

## 6. Esquema (migraciones aditivas)

| Slice | Cambio |
|---|---|
| S32 | `campana_pasos` (campana_id, paso, responsable, vence date, hecho_at, hecho_por) + RLS miembros; pgTAP |
| S33 | `importaciones` (id, fuente, inicio, fin, filas, cuentas, ok, detalle jsonb) escrita por el importador; lectura solo admin; pgTAP |
| S35 | `personas.personalidad` ya es jsonb: admite etiquetas propias. Contacto usa `contactos.telefono/email`. Sin migración |
| S36 | `campanas.extra`: `plataformas[]`, `formatos[]`, `keywords[]` (desde/hasta ya existen). Sin migración |
| S37 | `campana_creadores.extra`: `redes_seguir[]`, `piezas_por_formato{}`, `canje`. Sin migración |

## 7. Slices y orden

| Slice | Qué | Requiere | Toca | Riesgo de conflicto |
|---|---|---|---|---|
| **S30** | Cimientos v2: `esB()`, re-pintar al cambiar A/B, `VERSION` | PR #35 mergeado | `src/ui/version.js`, `main.js`, `diseno.js` | bajo |
| **S31** | Home v2 (título, versión, sin demo, tus campañas, "+", pestaña Rendimiento) | S30 | `home.js`, `estadistica.js`, `index.html`, `b/home.css`, `b/analitica.css` | medio con S32 (home) |
| **S32** | Alertas y calendario | S31, S36 | `vistas/alertas.js` (nuevo), `home.js`, migración, `b/home.css` | medio |
| **S33** | Pestaña Eficiencia (admin) | S30 | `mas.js`, `importador/`, migración, `b/admin.css` | bajo |
| **S34** | Creadores v2 (seguidores, etiquetas, botones, armar campaña, métricas de la plantilla) | S30 | `creadores.js`, `calculo/`, `b/creadores.css` | medio con S35 (`carta`) |
| **S35** | Ficha y editor v2 | S30 | `ficha.js`, `alta-editor.js`, `b/creadores.css` | medio con S34 |
| **S36** | Crear campaña v2 — el brief | S30 | `campanas.js` (brief), `ui/combobox.js` (nuevo), `b/campanas.css` | alto con S37/S38 |
| **S37** | Crear campaña v2 — a quién invitamos | S36 | `campanas.js` (sugerencias y selección), `calculo/handles.js` | alto con S36/S38 |
| **S38** | Poner en marcha → vista tipo Lefty + animación | S37 | `campanas.js` (flujo), `b/campanas.css` | alto con S36/S37 |
| **S39** | Reportes: Google Slides y Sheets | S30 | `reportes.js`, `ui/exportar-google.js` (nuevo) | bajo |

**Olas para Conductor:** Ola 1 = S30. Ola 2 (en paralelo) = S31, S33, S34, S36, S39. Ola 3 = S35 (después de S34),
S37 (después de S36). Ola 4 = S32 (S31 + S36) y S38 (S37).

## 8. Criterios generales de aceptación

- En B, cada pedido de la tabla §3 se ve y funciona en 1440 px (y no se rompe a 768 y 390).
- En A, nada cambia: los E2E existentes en verde y la comparación de capturas sin diferencias fuera del selector A|B.
- CSS nuevo bajo `:root[data-diseno="b"]` con los tokens `--b-*`; `lint.mjs --app` de la skill sin FAIL.
- Sin datos personales en tests, logs, PR ni commits (fixtures sintéticos).
