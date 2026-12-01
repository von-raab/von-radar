// Reglas del código sobre el escape y los formatos (COD-10, S116: venían de ui/escape.test.js, ui/formato.test.js y
// ui/redes.test.js, que ahora prueban solo lo que hacen esas funciones). Se lee el JS de src/ como texto.
//
// Un solo esc() para todo src/: de él depende que lo que viene de los datos no se cuele como HTML. Había cuatro
// copias (ui/formato.js y las tres páginas públicas) y una ya se había desviado: la de publico/main.js daba 'null'
// con null.
import { describe, test, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SRC = join(import.meta.dirname, '..');
const archivos = dir => readdirSync(dir, { recursive: true }).filter(n => /\.js$/.test(n) && !/\.test\.js$/.test(n))
  .map(n => join(dir, n));
const rel = r => relative(SRC, r).split(sep).join('/');

describe('esc', () => {
  test('esc se define una sola vez en src/, en ui/escape.js', () => {
    const definen = archivos(SRC).filter(r => /\b(const|let|var)\s+esc\s*=|\bfunction\s+esc\s*\(/.test(readFileSync(r, 'utf8')));
    expect(definen.map(rel)).toEqual(['ui/escape.js']);
  });

  test('ui/escape.js no importa nada: las páginas públicas no arrastran ui/version.js ni la app', () => {
    expect(readFileSync(join(SRC, 'ui', 'escape.js'), 'utf8')).not.toMatch(/^\s*import\b/m);
  });

  test('las páginas públicas toman esc de ui/escape.js, no de ui/formato.js', () => {
    for (const f of ['main.js', 'lista.js', 'formulario.js']) {
      const txt = readFileSync(join(SRC, 'publico', f), 'utf8');
      expect(txt, f).toMatch(/import \{ esc \} from '\.\.\/ui\/escape\.js';/);
      expect(txt, f).not.toMatch(/ui\/formato\.js/);
    }
  });
});

describe('formatos de ui/formato.js', () => {
  test('ninguna vista vuelve a copiar esos formatos: cada cuerpo aparece una sola vez en src/, en ui/formato.js', () => {
    const plano = s => s.replace(/\s+/g, '');
    const CUERPOS = [
      "newDate(iso+'T12:00:00').toLocaleDateString('es-CL',{day:'numeric',month:'long'})",
      "l.length<2?(l[0]||''):l.slice(0,-1).join(',')+'y'+l[l.length-1]",
      "newDate(iso).toLocaleString('es-CL',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})",
    ];
    const textos = archivos(SRC).map(r => [rel(r), plano(readFileSync(r, 'utf8'))]);
    for (const cuerpo of CUERPOS) {
      expect(textos.filter(([, t]) => t.includes(cuerpo)).map(([r]) => r), cuerpo).toEqual(['ui/formato.js']);
    }
  });
});

// Las redes (S64, H-seg 6): el ícono de una red se arma con logo() de ui/redes.js, que escapa.
describe('la grilla de Creadores', () => {
  test('no arma el href del ícono de una red sin escapar', () => {
    // la vista y sus partes (vistas/creadores/, donde está la plantilla)
    const carpeta = join(SRC, 'vistas', 'creadores');
    const fuentes = [join(SRC, 'vistas', 'creadores.js'), ...archivos(carpeta)];
    expect(fuentes.length).toBeGreaterThan(1);
    for (const f of fuentes) expect(readFileSync(f, 'utf8'), rel(f)).not.toMatch(/#l-\$\{/);
  });
});
