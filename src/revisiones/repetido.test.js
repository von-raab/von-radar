// Código repetido que ya se cambió en un lado y no en el otro (revisión de la v5, 2026-11-19). Se revisa el JS de src/
// sin los comentarios.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const raiz = join(import.meta.dirname, '..', '..');
const archivos = dir => readdirSync(dir, { recursive: true }).filter(n => n.endsWith('.js') && !n.endsWith('.test.js'))
  .map(n => join(dir, n));
const sinComentarios = t => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/[^\n]*/g, ' ');
const JS = archivos(join(raiz, 'src')).map(ruta => ({ ruta: relative(raiz, ruta), texto: sinComentarios(readFileSync(ruta, 'utf8')) }));

describe('una sola definición', () => {
  test('"¿es un Mac?" vive solo en ui/atajos.js (esMac); los demás lo importan', () => {
    const donde = JS.filter(f => /\/Mac\|iPhone/.test(f.texto)).map(f => f.ruta);
    expect(donde).toEqual(['src/ui/atajos.js']);
  });

  test('Scouting: un solo camino para guardar directo en una propuesta que ya no está abierta (scCambiarEn)', () => {
    // la vista y sus partes (vistas/scouting/)
    const partes = JS.filter(f => f.ruta === 'src/vistas/scouting.js' || f.ruta.startsWith('src/vistas/scouting/'));
    expect(partes.length).toBeGreaterThan(1);
    const sc = partes.map(f => f.texto).join('\n');
    expect(sc.match(/guardando\(guardarPropuesta\(x\.id, x\.version/g) || []).toHaveLength(1);
    expect(sc).not.toMatch(/\b(scDevolverA|scSacarDe)\b/);
  });
});
