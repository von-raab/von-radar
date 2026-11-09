// Formato y escape: lo que se pinta en pantalla. Los números van a la chilena (punto de miles,
// coma decimal), igual que en el navegador.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { esc, urlSegura, sinAc, nf, kf, pf, p0, clp, clpk, numCL } from './formato.js';

describe('esc', () => {
  test('escapa los cinco caracteres que rompen el HTML, también la comilla simple', () => {
    expect(esc(`<a href="x" title='y'>&</a>`))
      .toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  });
  test('sin texto da vacío, y un número se escribe tal cual', () => {
    expect([esc(null), esc(undefined), esc(''), esc(0)]).toEqual(['', '', '', '0']);
  });
});

describe('urlSegura', () => {
  test('deja pasar http, https y mailto, sin los espacios de los bordes', () => {
    expect(urlSegura('  https://ejemplo.cl/a?b=1 \n')).toBe('https://ejemplo.cl/a?b=1');
    expect(urlSegura('HTTP://ejemplo.cl')).toBe('HTTP://ejemplo.cl');
    expect(urlSegura('mailto:hola@ejemplo.cl')).toBe('mailto:hola@ejemplo.cl');
  });
  test('cualquier otro esquema, o nada, da el destino inerte #', () => {
    expect(['javascript:alert(1)', ' JaVaScRiPt:x', 'data:text/html,x', 'vbscript:x', '/relativo',
      'ejemplo.cl', '', null, undefined, 42].map(urlSegura)).toEqual(Array(10).fill('#'));
  });
});

test('sinAc quita acentos y pasa a minúsculas', () => {
  expect(sinAc('Ñuñoa Árbol ÉXITO')).toBe('nunoa arbol exito');
  expect(sinAc(null)).toBe('');
});

describe('números', () => {
  test('nf redondea y separa miles con punto', () => {
    expect([nf(1234567.6), nf(0), nf(-1500), nf(null)]).toEqual(['1.234.568', '0', '-1.500', '—']);
  });
  test('kf compacta: millones con un decimal, miles redondos desde 10 mil', () => {
    expect([kf(1600000), kf(1e6), kf(25000000), kf(13200), kf(1500), kf(716.4), kf(0), kf(null)])
      .toEqual(['1,6M', '1M', '25M', '13K', '1,5K', '716', '0', '—']);
  });
  test('pf y p0 escriben fracciones como porcentaje', () => {
    expect([pf(0.05), pf(0.1234, 2), pf(0.5, 0), pf(0), pf(null)]).toEqual(['5,0%', '12,34%', '50%', '0,0%', '—']);
    expect([p0(0.456), p0(0), p0(null)]).toEqual(['46%', '0%', '—']);
  });
  test('clp y clpk escriben pesos; cero o nada es una raya', () => {
    expect([clp(1234.4), clp(0), clp(null)]).toEqual(['$1.234', '—', '—']);
    expect([clpk(2500000), clpk(15400), clpk(999), clpk(0), clpk(null)])
      .toEqual(['$2,5M', '$15K', '$999', '—', '—']);
  });
});

describe('S67 · H-bug 18: redondear antes de elegir la unidad, y NaN es una raya', () => {
  test('kf: lo que redondea a mil pasa a la unidad de arriba', () => {
    expect([kf(999950), kf(999.6), kf(9960), kf(999499)]).toEqual(['1M', '1K', '10K', '999K']);
  });
  test('clpk usa el mismo criterio que kf: un decimal en miles y punto de miles', () => {
    expect([clpk(1500), clpk(999.6), clpk(999950), clpk(12345)]).toEqual(['$1,5K', '$1K', '$1M', '$12K']);
  });
  test('NaN no se pinta como "NaN"', () => {
    expect([nf(NaN), kf(NaN), pf(NaN), p0(NaN), clp(NaN), clpk(NaN)]).toEqual(Array(6).fill('—'));
  });
});

describe('miles de millones (S40: en B, legibles)', () => {
  const version = diseno => vi.stubGlobal('document', { documentElement: { dataset: diseno ? { diseno } : {} } });
  afterEach(() => vi.unstubAllGlobals());
  test('en B, desde mil millones: "mil M" con un decimal, como los millones', () => {
    version('b');
    expect([clpk(2085.5e6), clpk(1e9), clpk(999.9e6), kf(1234.5e6), kf(3e9)])
      .toEqual(['$2,1 mil M', '$1 mil M', '$999,9M', '1,2 mil M', '3 mil M']);
  });
  test('en B, lo que redondea a mil millones ya es "1 mil M" (S67)', () => {
    version('b');
    expect([kf(999.96e6), clpk(999.96e6)]).toEqual(['1 mil M', '$1 mil M']);
  });
  test('en A no cambia nada', () => {
    version('');
    expect([clpk(2085.5e6), kf(1234.5e6)]).toEqual(['$2.085,5M', '1.234,5M']);
  });
});

describe('numCL', () => {
  test('lee a la chilena, a la inglesa y con un solo punto de miles', () => {
    expect([numCL('1.234,5'), numCL('1234.5'), numCL('150.000'), numCL('1.234.567'), numCL('48,4867')])
      .toEqual([1234.5, 1234.5, 150000, 1234567, 48.4867]);
  });
  test('ignora los espacios y no inventa un número donde no hay', () => {
    expect(numCL(' 12 500 ')).toBe(12500);
    expect([numCL(''), numCL(null), numCL('abc')].every(Number.isNaN)).toBe(true);
  });
});

describe('numCL en un campo de fracción o porcentaje (S67 · H-bug 16)', () => {
  const dec = { decimal: true };
  test('un único punto con 1 a 3 dígitos es la coma decimal, no el punto de miles', () => {
    expect([numCL('0.230', dec), numCL('12.345', dec), numCL('23.5', dec), numCL('-0.5', dec)])
      .toEqual([0.23, 12.345, 23.5, -0.5]);
  });
  test('la coma y los números sin punto se leen igual que siempre', () => {
    expect([numCL('0,23', dec), numCL('1.234,5', dec), numCL('23', dec)]).toEqual([0.23, 1234.5, 23]);
    expect(Number.isNaN(numCL('', dec))).toBe(true);
  });
  test('sin la opción, "150.000" sigue siendo ciento cincuenta mil', () => {
    expect([numCL('150.000'), numCL('0.230')]).toEqual([150000, 230]);
  });
});
