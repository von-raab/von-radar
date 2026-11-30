// S104 (v5.1): la base deja leer y editar por columna lo que la app usa. Si la carga o editarCampana pidieran una
// columna que la base no da, la carga de Despacho o el guardado de una campaña fallarían con 42501 en producción. Este
// test amarra las dos listas: las columnas de la app tienen que estar en los `grant` por columna de las migraciones.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { COLUMNAS_CARGA } from './cargar.js';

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

describe('S104 · permisos por columna de la base', () => {
  it('SB-05: la carga de Despacho pide solo columnas que la base deja leer, y nunca el teléfono', () => {
    const permitidas = ultimoGrant('select', 'despachos');
    expect(permitidas).not.toBeNull();
    expect(permitidas).not.toContain('telefono');
    for (const c of lista(COLUMNAS_CARGA.despachos)) expect(permitidas, c).toContain(c);
  });

  it('SB-08: lo que guarda editarCampana (brief, cerrar, tope de la captura y archivar) se puede editar', () => {
    const permitidas = ultimoGrant('update', 'campanas');
    expect(permitidas).not.toBeNull();
    for (const c of ['nombre', 'cliente', 'desde', 'hasta', 'redes', 'extra', 'archivada_en']) {
      expect(permitidas, c).toContain(c);
    }
    for (const c of ['origen', 'created_at', 'created_by', 'carga', 'id']) expect(permitidas, c).not.toContain(c);
  });
});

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
