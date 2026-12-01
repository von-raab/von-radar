// S104 · lo que prueba la CI por la Data API: scripts/supabase-acceso-api.mjs (supabase.yml) pide cada tabla como una
// cuenta sin membresía y espera 200 con 0 filas. El script corre al importarse (habla con el Supabase local), así que
// se revisa leyendo su texto contra los `grant` por columna de las migraciones (COD-10, S116: venía de
// datos/permisos-base.test.js, que prueba las columnas de la app).
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const CARPETA = new URL('../../supabase/migrations/', import.meta.url);
const migraciones = readdirSync(CARPETA).filter(f => f.endsWith('.sql')).sort()
  .map(f => readFileSync(new URL(f, CARPETA), 'utf8'));

/** Las columnas del último `grant <permiso> (…) on table public.<tabla> to authenticated` de las migraciones. */
const ultimoGrant = (permiso, tabla) => {
  const re = new RegExp(`grant ${permiso} \\(([^)]*)\\)\\s+on table public\\.${tabla} to authenticated`, 'gi');
  let cols = null;
  for (const sql of migraciones) for (const m of sql.matchAll(re)) cols = m[1].split(',').map(c => c.trim());
  return cols;
};
const lista = texto => texto.split(',').map(c => c.trim());

describe('S104 · lo que prueba la CI por la Data API', () => {
  // scripts/supabase-acceso-api.mjs (supabase.yml) pide cada tabla como una cuenta sin membresía y espera 200 con 0
  // filas: con el permiso por columna de despachos, `select=*` (trae el teléfono) da 42501 y el paso falla.
  const script = readFileSync(new URL('../../scripts/supabase-acceso-api.mjs', import.meta.url), 'utf8');

  it('no pide select=* a una tabla con el permiso por columna', () => {
    expect(script).not.toMatch(/\/rest\/v1\/\$\{tabla\}\?select=\*/);
  });

  it('a despachos le pide solo columnas que la base deja leer', () => {
    const m = /despachos:\s*'([^']+)'/.exec(script);
    expect(m, 'SELECT_DE.despachos').not.toBeNull();
    const permitidas = ultimoGrant('select', 'despachos');
    for (const c of lista(/** @type {RegExpExecArray} */ (m)[1])) expect(permitidas, c).toContain(c);
  });
});
