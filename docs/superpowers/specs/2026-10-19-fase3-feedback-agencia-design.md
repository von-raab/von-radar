# Fase 3 — Feedback de la agencia: espacio personal, campañas completas, invitación múltiple

**Fecha:** 2026-10-19 · **Estado:** aprobado en conversación, pendiente de plan · **Base:** `main` tras S23 parte 1

## Intención y por qué

El equipo de la agencia probó el Radar en Vercel y pidió que **cada persona tenga su propio espacio** (sus propuestas,
campañas, preferencias), que **crear una campaña recoja todo el brief** (fechas, piezas opcionales por creador, keywords,
do's & don'ts), que **invitar sea rápido** (pegar muchos handles de una vez) y que el sistema quede listo para que, cuando
los datos se actualicen periódicamente (futura API de Apify), aparezcan **highlights** de crecimiento.

La fase 2 ya dejó todo lo que esto necesita por debajo: login por usuario, autor y fecha en cada guardado (S19),
actividad por persona (S20) y datos en Supabase. La fase 3 es, sobre todo, **mostrar y completar** lo que ya existe.

## Goals

1. Al entrar, cada persona ve primero **lo suyo**: sus propuestas y campañas por estado, lo último que tocó y lo que le
   falta, con un gráfico simple.
2. Las **preferencias personales** (vista, rango de seguidores, filtros) se recuerdan por usuario, en cualquier equipo.
3. **Crear campaña** captura el brief completo y lo lleva al texto que se copia para el cliente.
4. **Invitar** acepta una lista pegada de handles y reporta los que no existen.
5. La **ficha del creador** distingue lo que llena el equipo (editable) de las métricas (solo lectura, vienen del importador).
6. Queda el **historial de métricas** por cuenta para que los highlights salgan solos cuando lleguen cargas periódicas.

## Non-goals

- Conectar Apify o cualquier scraping: fase 4. Aquí solo se deja la tabla y el cálculo de highlights sobre lo que haya.
- Tareas tipo checklist/to-do: "tareas" se interpreta como las propuestas y campañas de cada uno con su estado.
- Configuración del equipo por usuario: fórmulas, benchmarks y noticias siguen siendo únicos y del admin (S20).
- Rediseño visual general.

## Anti-goals (sería un fracaso aunque funcione)

- Que el Home personal oculte las cifras del equipo que hoy sí usan: pasan a una pestaña "Equipo", no desaparecen.
- Que una preferencia personal cambie lo que ven los demás.
- Que invitar por lista agregue a la persona equivocada cuando un handle es ambiguo (misma regla que S1: si hay más de
  una coincidencia, se pregunta, no se adivina).
- Que un highlight se calcule con dos cargas idénticas (mismo día) y diga "subió 0%".

## En standby (decisión del usuario)

"Borrar, dónde dirige mejor cada seguidor" y "los top 3 fueras": no se tocan hasta que se expliquen.

## Constraints

- Todo lo de `CLAUDE.md`: Vite + JS vanilla, módulos en `src/`, nada en `localStorage` que sea trabajo del equipo,
  RLS en toda tabla nueva con pruebas pgTAP, CSP vigente (sin inline scripts), CI en verde por PR, modo sin Docker.
- Migraciones con `npx supabase migration new`, nombre posterior a `20261015200100`, y la aplica el usuario con
  `npx supabase db push` después del merge (o yo por la Management API, como se ha hecho).
- Fixtures sintéticos; ningún dato personal en tests, logs ni PRs.
- Un slice por workspace, paso 0 con `scripts/prerrequisitos.sh`.

## El cómo, en lo que el usuario decidió

- **Espacio personal:** "que cada usuario tenga sus cosas, sus plantillas, su configuración".
- **Creadores:** filtro/orden por rango de seguidores **y** el rango queda guardado por usuario.
- **Campañas:** fecha de inicio y término; piezas por creador **opcional**; "a quién invitamos" con handles múltiples;
  al crear, keywords y do's & don'ts.
- **Fotos:** vía export de Lefty (S24, ya hecho; falta el export).
- **Highlights:** "el día de mañana" con API (Apify); hoy se deja preparado.
- **Dashboard del creador:** solo la data que recolecta el equipo es editable; las métricas se levantan solas.

## Diseño por pieza (las decisiones son mías salvo que diga "usuario")

### P1. Preferencias por usuario (base de todo lo personal)
- Tabla `preferencias` (`user_id` pk → `auth.users`, `datos jsonb`, `updated_at`), RLS: cada uno lee y escribe solo la
  suya. Guarda: vista (cartas/lista), rango de seguidores preferido, filtros de Creadores, tema y sonido (hoy en
  `localStorage`; se migran la primera vez que entra y se dejan de leer de ahí).
- `src/datos/preferencias.js` con `leer()`/`guardar(parcial)` (debounce 1 s, misma idea que las propuestas).
- `estado.js` expone `PREF` ya cargada antes de pintar.
- Tema y sonido **se quedan en `localStorage`** (se aplican antes del login y son del aparato, como dice CLAUDE.md);
  `preferencias` guarda solo lo que depende de quién entró: vista, rango de seguidores y filtros de Creadores.

### P2. Creadores: rango de seguidores
- Dos campos "desde / hasta" (con atajos Nano/Micro/Macro/Celebrity que ya existen como tramos) + orden por seguidores
  asc/desc. Se aplican junto con los filtros actuales y se guardan en `PREF`.
- Contador "N creadores calzan" al cambiar.
- El rango se compara con `p.seg` (el total de la persona, que ya usan los tramos), y los atajos usan los cortes de
  `tramoDe`, única fuente de verdad.

### P3. Home personal ("Mi Radar") + pestaña "Equipo"
- Al entrar: **Mi Radar**. Secciones: "Seguir donde quedé" (ya existe, se mueve arriba), "Mis propuestas" y
  "Mis campañas" agrupadas por estado con conteo y un gráfico de barras simple (SVG, estilo de `ui/graficos.js`),
  "Pendientes" = propuestas en borrador sin tocar hace > 7 días y campañas sin fecha de término, "Lo último" = mis
  10 eventos recientes de `actividad` (ficha abierta, edición, campaña creada) con enlace a cada cosa.
- "Mío" = `owner`/`created_by` = `YO.id` (S19 ya lo guarda). Lo importado o sin dueño **no** es de nadie: no aparece
  en Mi Radar, sí en Equipo. Un usuario nuevo verá Mi Radar vacío con un texto que lo invite a crear su primera
  propuesta; es lo esperado.
- **"Lo último" no lee `actividad`** (su RLS es solo admin y no guarda ids de todo): se arma con `updated_at` y
  `owner`/`created_by`/`autor` de `propuestas`, `campanas` y `ediciones`, que cualquier miembro ya puede leer. No se toca
  la RLS de `actividad`.
- Pestaña **Equipo** = el Home actual sin cambios.
- Estados de campaña: columna `estado` en `campanas` ('borrador','en_curso','cerrada', default 'borrador'; las
  importadas se migran a 'cerrada'). No hay job: al leer, una campaña con `hasta` < hoy se **muestra** como cerrada
  aunque la columna diga otra cosa (cálculo puro en `calculo/`). A mano, cualquier miembro puede pasar
  borrador → en_curso → cerrada y volver atrás; queda registrado por `updated_by`.
- "Pendientes": propuestas en borrador sin tocar hace > 7 días, y campañas 'en_curso' cuyo `hasta` ya pasó sin estar
  cerradas a mano. (La fecha de término es obligatoria desde P4, así que "sin fecha" deja de ser un caso.)

### P4. Crear campaña: brief completo
- Paso 1 suma: **fecha de inicio** y **fecha de término** (obligatorias, término ≥ inicio; hoy `hasta` se calcula
  +30 días), **keywords** (chips, texto libre separado por coma) y **do's & don'ts** (dos áreas de texto).
- **Piezas por creador** pasa a opcional: campo vacío = "a definir", y por creador se puede fijar en la selección
  (S5 ya soporta piezas distintas por creador).
- Se guardan en `campanas` (`desde`, `hasta`, `extra.keywords`, `extra.dos`, `extra.donts`) y aparecen en el brief
  copiable y en el reporte de campaña.

### P5. Invitar con handles múltiples
- En "A quién invitamos" (Crear campaña) y en "Agregar a mano" (Scouting): un área de texto "Pegar varios" que acepta
  handles separados por salto de línea, coma, espacio o `;`, con o sin `@`, con o sin URL de Instagram/TikTok (se
  extrae el usuario de la URL).
- Resultado en tres listas: encontrados (se agregan), ambiguos (misma regla de S1: elegir cuál), no encontrados
  (quedan listados para alta manual con un clic).
- Búsqueda por `usuario_norm` en todas las redes. Si la campaña es de una red, se prioriza esa red y no es ambiguo;
  si es "Instagram y TikTok" y el handle existe en dos personas distintas, es ambiguo y se pregunta (misma regla que
  el "Agregar a mano" de S1: nunca se adivina). Si el handle existe en dos cuentas de la **misma** persona, se agrega
  una vez.
- Lógica pura en `src/calculo/handles.js` (parseo + normalización con `normU0`), con tests unitarios.

### P6. Ficha del creador: lo del equipo vs. las métricas
- La ficha separa dos bloques: **"Datos del equipo"** (contacto, tarifa, dirección, personalidad, notas, foto) con el
  botón Editar como hoy, y **"Métricas"** (seguidores, engagement, audiencia, tramo) marcadas "del importador · última
  carga <fecha>" y sin edición. El editor deja de ofrecer seguidores y engagement (hoy S3 los permite editar): esos
  campos ya no son del equipo.
- Ediciones ya hechas de `seg`/`erpct` en `ediciones`: se **siguen aplicando** (no se pierden) pero el editor no permite
  crear nuevas, y la ficha las marca "corregido a mano el <fecha>" junto al valor del importador. Si un dato del
  importador está mal, el camino es corregir la fuente (export) y reimportar; la nota del equipo (campo libre) sirve
  para dejar constancia mientras tanto.
- Esto es mi lectura de "solo la data que ellas recolectan"; el usuario la confirmó con "sí".

### P7. Historial de métricas (preparación de highlights)
- Tabla `cuentas_historial` (`cuenta_id`, `fecha` date, `seg`, `er`, `fuente`), pk `(cuenta_id, fecha)`, RLS lectura
  miembros, escritura solo importador. El importador inserta una fila por cuenta en cada carga (idempotente por fecha).
- Cálculo puro `src/calculo/highlights.js`: dado el historial, devuelve los cambios relevantes (p. ej. seguidores
  +50% o +5.000 entre dos cargas separadas ≥ 20 días; engagement ±2 puntos). Se muestran en el Home de Equipo y en la
  ficha, solo si hay ≥ 2 cargas; si no, nada (sin "subió 0%").
- En esta fase, el importador deja además una fila inicial por cuenta con la fecha de la carga que ya se hizo
  (`fuente = 'import'`), para que la segunda carga ya produzca highlights. Highlights por **cuenta** (una persona con
  Instagram y TikTok puede tener dos); en el Home de Equipo se muestran los 5 mayores.
- La conexión a Apify (fase 4) solo tendrá que escribir en `cuentas` y dejar su fila en `cuentas_historial`.

## Lo que queda al builder
- Diseño visual de "Mi Radar" dentro del sistema actual (tokens, Barlow Condensed, cartas).
- Forma exacta de los chips de keywords y del parseo de URLs.
- Umbrales de highlight (los de arriba son punto de partida; que queden en `CFG` para que el admin los ajuste).
- Orden de merge y división en slices (plan).

## Decisiones tomadas tras la revisión del builder (mías, revisables)
- "Lo último" se arma con las tablas de trabajo, no con `actividad` (que sigue siendo solo admin).
- Estado de campaña: columna + cálculo al leer, sin job; cualquier miembro lo cambia a mano.
- Lo importado no es de nadie: Mi Radar solo muestra lo creado por cada uno.
- Ediciones viejas de métricas se conservan y se marcan; no se crean nuevas.
- Tema y sonido siguen en el aparato; `preferencias` guarda solo lo ligado al usuario.
- Highlights por cuenta; el importador siembra la fila inicial del historial.
- Handles: red de la campaña manda; ambiguo solo entre personas distintas.
