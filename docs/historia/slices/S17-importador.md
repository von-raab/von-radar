# S17 — Importador de datos a Supabase

**Ola C · P0 · Rama:** `s17-importador` · **Requiere:** S16 · **Paralelo con:** S18

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S17`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§5, §7 y §9) y `docs/historia/slices/S17-importador.md`, y ejecuta el slice S17. Se verifica en la CI: agrega un job al workflow `.github/workflows/supabase.yml` (de S16) que corra el importador contra el Supabase de la CI con un fixture **sintético**. El proyecto real solo lo carga el usuario, con su clave secreta. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Qué hacer
1. **`importador/`** en Node, con versiones fijadas. Usa supabase-js con la **clave secreta** leída de `.env` (que no se
   versiona). El importador corre local; nunca en el navegador y nunca en un PR.
2. **Paso 1: carga inicial desde el JSON actual** (`src/datos/datos.json`, o el `<script id="datos">` si S12 todavía
   no está).
   - Reutiliza `fundirPersonas` y `normU0` de `src/calculo/` (S13), o sus equivalentes. Así la base queda igual que lo
     que muestra hoy la app: **6.504 personas y sus cuentas**.
   - Reparte `contacto` → `contactos`, `hist` → `campana_creadores`, `top_posts` → `piezas`, `meta.campanas` →
     `campanas`, `meta.despachos` → `despachos` y `meta.bench` → `config_equipo`.
   - El ER se guarda en fracción.
3. **Idempotente:**
   - upsert por clave natural (`personas.id`; `cuentas (red, usuario_norm)`);
   - correr dos veces deja la base igual;
   - **no toca** `ediciones`, `propuestas` ni nada creado por el equipo.
4. **`--dry-run`:** reporta cuántos registros crea, actualiza y deja igual por tabla, sin escribir nada.
5. **Verificación al terminar:** conteos en la base contra conteos del JSON, por tabla. El script sale con error si no
   cuadran.
6. **Paso 2: exports de Lefty.** Deja la interfaz lista (`importador/fuentes/lefty.js` con su contrato) pero **no lo
   implementes** hasta que la §9.3 entregue el "motor" actual o archivos de ejemplo. Anótalo en el PR.

## Criterios de aceptación
- [ ] Test (Vitest) del mapeo JSON → filas, con un fixture **sintético** que reproduzca la forma del JSON real.
- [ ] En el workflow de la CI: la carga del fixture sintético da los conteos esperados; una segunda corrida reporta 0
      cambios.
- [ ] `docs/supabase.md` agrega el comando exacto para que el usuario cargue los datos reales (`npm run importar`).
- [ ] `--dry-run` no escribe nada (verificado contando filas antes y después).
- [ ] Ningún dato real en tests, logs del PR ni commits. En los logs del importador, solo conteos.

## Riesgo de conflicto
Ninguno: carpeta nueva.

## Notas de ejecución

**2026-10-14 · rama `s17-importador`.** Verificado en GitHub Actions (`supabase.yml`, job nuevo `importador`) con un fixture
sintético de 1.250 plantillas (1.235 personas): la primera corrida crea 1.235 personas, 1.275 cuentas, 1.235 contactos,
2 campañas, 40 participaciones, 32 piezas y 30 despachos, y actualiza la fila única de `config_equipo`; la segunda reporta
0 cambios (también con la clave `sb_secret_`); `--dry-run` no escribe nada (conteos antes y después); el trabajo del equipo
sobrevive a una carga con novedades (42 comprobaciones); las barreras frenan (7). Una mutación de prueba (el mapeo escribiendo
`personalidad`, `foto` y `audiencia_manual`) hizo fallar justo las 3 comprobaciones que debían fallar. Además se ensayó con el JSON
real en una base local desechable (no en la CI; solo conteos, y se borró después): 6.504 · 6.551 · 6.504 · 2 · 32 · 28 · 267 · 1,
segunda corrida con 0 cambios, y los 56 despachos cruzados que dice `meta.despachos.cruzados`.

Decisiones que los slices siguientes toman como dadas (el mapeo completo está en `docs/supabase.md`, "Cargar los datos"):

- **Todo lo que no tiene columna va entero a `extra`**, también las derivadas (`redes`, `tramo_lbl`, `n_camp`…) y, en las
  personas fundidas, `ids` y `fundida`. S18 puede rearmar `P` con `{...extra, id, u: usuario, nom: nombre, seg, er, tramo, comuna}`
  más sus `cuentas`, `contacto`, `hist` y `top_posts`. `cuentas.audiencia` lleva `{edades, paises, ciudades, muj}`.
- **Una fila de `contactos` por persona con contacto**, con los datos de envío en columnas y el resto en `extra`.
- **`campana_creadores` tiene una fila por persona ya fundida** (32 con el JSON actual); `campanas.influencers` conserva el
  número que traía el JSON (41). `piezas.campana_id` queda en null: el JSON no dice de qué campaña es cada pieza.
- **`despachos` no tiene clave natural en la base**: su clave es `(archivo, hoja, extra.fila)`, la posición de la fila en su
  planilla. No hizo falta una migración; las filas sin `extra.fila` no son del importador.
- **Del `meta` solo se cargan `campanas`, `despachos.filas` y `bench`.** `eficiencia`, `eficiencia_red`, `universo`, `fuentes`,
  `sin_publicar`, `capturas`, `historia`, `generado`, `n_*` y los agregados de `despachos` son derivados o metadatos: S18 los
  calcula de las tablas.
- **No borra**, y se detiene sin escribir nada si una fila del JSON pisaría trabajo del equipo (persona o campaña manual con el
  mismo id, cuenta de otra persona).
- **Barreras:** en la CI (variable `CI`) solo acepta el fixture sintético (`meta.sintetico`) y solo contra el Supabase local; un
  fixture sintético nunca va a un proyecto que no sea local; rechaza la clave publicable.
- **Para S23:** la ruta del JSON se puede mover fuera del repo con `IMPORTADOR_ARCHIVO` en el `.env`, y
  `npm run importar -- --dry-run --sin-cambios` contra producción es la comprobación de conteos antes de borrar el JSON.

Desvíos del slice: (1) `vite.config.js` incluye `importador/**/*.test.js` en Vitest (una línea); (2) `package.json` agrega
`@supabase/supabase-js` con versión exacta y el script `importar`, en su propio commit; (3) el agrupamiento que hace `main.js` al armar
`P` (por `normU0(u)` y `fundirPersonas`) se repite en `importador/mapeo.js` (`agruparPersonas`), porque `main.js` no se tocó: cuando S14 y
S15 terminen conviene moverlo a `calculo/personas.js` y que `main.js` lo importe; (4) `CLAUDE.md` y `.env.example` ganan unas líneas del
importador. **Paso 2 (Lefty):** solo quedó la interfaz, con su contrato, en `importador/fuentes/lefty.js`; no está implementado.
