# `importador/`

Carga los datos a Supabase desde un JSON que vive **fuera del repo**, con la clave secreta del `.env`. Corre en la
máquina de quien lo usa (`npm run importar`), nunca en el navegador ni en un PR.

## Qué hay aquí

- **La entrada:** `importar.js` (las opciones, `--dry-run`, `--fuente`) y `entorno.js` (lo que lee del `.env`).
- **Las fuentes** (`fuentes/`): el JSON actual y las fotos del export de Lefty; los exports de Lefty, a propósito
  sin hacer todavía.
- **Del JSON a las filas:** la revisión previa (lo que bloquea o avisa), el mapeo por tabla y el plan (crear,
  actualizar o dejar igual).
- **La carga:** contra la base (`base.js`) o contra una en memoria (`memoria.js`), con su bitácora.
- **Sus pruebas:** Vitest al lado; `prueba-ci*.mjs` contra el Supabase local de la CI; `fixtures/`, datos sintéticos.

## Qué NO va aquí

- **Datos reales:** ni el JSON ni un fixture copiado de él. `fixtures/` es sintético.
- Imprimir algo que no sea un conteo: nada de nombres, correos ni teléfonos en la salida.
- Pisar lo que creó el equipo o borrar con un campo vacío: es idempotente y lo vacío no borra.
- Código de la app: en [`src/`](../src/README.md); el esquema, en [`supabase/`](../supabase/README.md).

## Más

- Las reglas: [importador.md](../docs/arquitectura/importador.md). Los pasos para cargar:
  [docs/supabase.md](../docs/supabase.md), "Cargar los datos". El formato: [formato-json.md](../docs/formato-json.md).
