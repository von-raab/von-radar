# S17 — Importador de datos a Supabase

**Ola C · P0 · Rama:** `s17-importador` · **Requiere:** S16 · **Paralelo con:** S18

> **Prompt para Conductor:**
> Lee `CLAUDE.md`, `docs/PRD-fase2-solido-seguro-supabase.md` (§5, §7 y §9) y `docs/slices/S17-importador.md`, y ejecuta el slice S17. Primero contra el Supabase local (`supabase start`); el proyecto real solo lo carga quien tenga la clave secreta, nunca la CI. El plan ya está aprobado; no hace falta diseño previo.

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
- [ ] Contra Supabase local: la carga completa da los conteos esperados; una segunda corrida reporta 0 cambios.
- [ ] `--dry-run` no escribe nada (verificado contando filas antes y después).
- [ ] Ningún dato real en tests, logs del PR ni commits. En los logs del importador, solo conteos.

## Riesgo de conflicto
Ninguno: carpeta nueva.
