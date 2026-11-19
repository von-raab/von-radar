// Formato y escape: lo que se pinta en pantalla. Los números van a la chilena (punto de miles,
// coma decimal), igual que en el navegador.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { esc, urlSegura, sinAc, nf, kf, pf, p0, clp, clpk, numCL, leerNumero, TIPOS_NUM, avisoNumero, fechaTxt, listaY, fechaHora,
  erHtml, erCopia, erEnLinea } from './formato.js';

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

// Mejoras (er-imposible-a-revisar): dentro del Radar, el engagement de una persona o una cuenta que es imposible (100 % o
// más) no se escribe como cifra: dice "a revisar" y el title explica por qué.
describe('erHtml y erCopia: el engagement en el Radar y en lo que sale de él', () => {
  test('uno posible se escribe como siempre, también sobre el tope del Radar', () => {
    expect([erHtml(0.0345), erHtml(0.62), erHtml(0.12345, 2), erHtml(null)]).toEqual(['3,5%', '62,0%', '12,35%', '—']);
    expect([erCopia(0.0345), erCopia(0.62), erCopia(null)]).toEqual(['3,5%', '62,0%', '—']);
  });
  test('uno imposible dice "a revisar", con el porqué y lo guardado en el title', () => {
    // Vitest corre sin DOM: se lee el HTML con una expresión
    const m = /^<span class="er-revisar" title="([^"]*)">a revisar<\/span>$/.exec(erHtml(30.75));
    expect(m).not.toBeNull();
    const title = m?.[1] ?? '';
    expect(title).toContain('Guardado: 3.075,0%');
    expect(title).toContain('100 % o más no es posible');
    expect(title).toContain('el cliente ve «—»');
    expect(erHtml(1)).toMatch(/>a revisar<\/span>$/);
  });
  test('lo que sale del Radar (copiar, imprimir) puede llegar al cliente: uno imposible es «—», sin marca', () => {
    expect([erCopia(30.75), erCopia(1)]).toEqual(['—', '—']);
  });
});

// Pulido v5 (2026-11-19): en una línea de datos ("12K seg · 3,5% ER") el imposible decía "12K seg · a revisar ER". En B
// la sigla va antes: "ER a revisar". En A queda como estaba.
describe('erEnLinea: el engagement en una línea de datos', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const conDiseno = d => vi.stubGlobal('document', { documentElement: { dataset: { diseno: d } } });
  test('en B: "3,5% ER" o "ER a revisar"', () => {
    conDiseno('b');
    expect(erEnLinea(0.0345)).toBe('3,5% ER');
    expect(erEnLinea(1.5)).toMatch(/^ER <span class="er-revisar" title="[^"]*">a revisar<\/span>$/);
  });
  test('en A, como antes', () => {
    conDiseno('a');
    expect(erEnLinea(0.0345)).toBe('3,5% ER');
    expect(erEnLinea(1.5)).toMatch(/^<span class="er-revisar"[^>]*>a revisar<\/span> ER$/);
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

// Revisión de código 2026-11-16, #6: en Chile un monto se escribe "50.000". Un campo de número del navegador toma el punto
// como decimal y el canje quedaba en 50, el presupuesto "3.000.000" en 3. Cada campo dice su tipo (data-num) y se lee
// con él: un monto o una cantidad lleva punto de miles; una fracción o un porcentaje, punto decimal (S67).
describe('leerNumero: cada campo se lee según su tipo', () => {
  test('los tipos', () => { expect(TIPOS_NUM).toEqual(['monto', 'cantidad', 'fraccion']); });
  test('un monto o una cantidad: el punto es de miles', () => {
    for (const tipo of ['monto', 'cantidad']) {
      expect([leerNumero('50.000', tipo), leerNumero('3.000.000', tipo), leerNumero('1.500.000', tipo),
        leerNumero('300000', tipo), leerNumero(' 120 000 ', tipo), leerNumero('10.000', tipo)])
        .toEqual([50000, 3000000, 1500000, 300000, 120000, 10000]);
    }
  });
  test('un monto acepta el signo $ adelante', () => {
    expect([leerNumero('$50.000', 'monto'), leerNumero('$ 1.200', 'monto')]).toEqual([50000, 1200]);
  });
  test('una fracción: un único punto es la coma decimal (S67)', () => {
    expect([leerNumero('0.230', 'fraccion'), leerNumero('0,23', 'fraccion'), leerNumero('23%', 'fraccion')])
      .toEqual([0.23, 0.23, 23]);
  });
  test('vacío, letras o un número con algo pegado: NaN (el campo avisa, no adivina)', () => {
    for (const t of ['', '   ', null, 'abc', '50.000abc', '50 mil', '1-2', '$', '%'])
      expect(Number.isNaN(leerNumero(t, 'monto')), String(t)).toBe(true);
  });
});

describe('avisoNumero: lo que dice el campo cuando no se entiende (#6)', () => {
  test('vacío o un número de 0 o más: nada que decir', () => {
    for (const t of ['', '  ', '0', '50.000', '3.000.000', '$50.000']) expect(avisoNumero(t, 'monto'), t).toBeNull();
    expect(avisoNumero('0.23', 'fraccion')).toBeNull();
  });
  test('lo que no se entiende dice cómo escribirlo, con un ejemplo de su tipo', () => {
    expect(avisoNumero('abc', 'monto')).toBe('No es un número: escríbelo como 50.000.');
    expect(avisoNumero('50 mil', 'cantidad')).toBe('No es un número: escríbelo como 10.000.');
    expect(avisoNumero('x', 'fraccion')).toBe('No es un número: escríbelo como 0,5.');
  });
  test('un negativo no sirve', () => {
    expect(avisoNumero('-5.000', 'monto')).toBe('Tiene que ser 0 o más.');
  });
});

// Paquete alta-y-editor-de-creador (2026-11-18): la tarifa y los seguidores del alta y del editor se leen con su tipo.
// La coma de miles a la inglesa solo se acepta cuando no hay duda ("3,000,000": dos grupos o más); con un solo grupo
// ("150,000") podría ser 150 con decimales, y el campo pregunta en vez de adivinar. numCL no cambia: "0,230" en una
// fracción de Ajustes (S67) sigue siendo 0,23.
describe('leerNumero: la coma de miles a la inglesa en un monto o una cantidad', () => {
  test('con dos grupos o más es de miles: "3,000,000" son tres millones', () => {
    for (const tipo of ['monto', 'cantidad'])
      expect([leerNumero('3,000,000', tipo), leerNumero('1,500,000', tipo), leerNumero('12,000,000', tipo)])
        .toEqual([3000000, 1500000, 12000000]);
    expect(leerNumero('$3,000,000', 'monto')).toBe(3000000);
  });
  test('con un solo grupo ("150,000") no se adivina: NaN y el campo pregunta cómo escribirlo', () => {
    for (const tipo of ['monto', 'cantidad']) {
      expect(Number.isNaN(leerNumero('150,000', tipo)), tipo).toBe(true);
      expect(avisoNumero('150,000', tipo)).toBe('¿Son miles? Escríbelos con punto: 150.000.');
    }
  });
  test('una coma decimal de verdad se sigue leyendo: "150,5" y "1.234,5"', () => {
    expect([leerNumero('150,5', 'monto'), leerNumero('1.234,5', 'cantidad')]).toEqual([150.5, 1234.5]);
  });
  test('en una fracción nada cambia, y numCL tampoco', () => {
    expect([leerNumero('0,230', 'fraccion'), numCL('0,230', { decimal: true }), numCL('4,500')]).toEqual([0.23, 0.23, 4.5]);
  });
});

// Los formatos de fecha y la lista "a, b y c" estaban copiados idénticos en varias vistas (campana.js, campanas.js,
// alertas.js, formulario-creador.js, lista-cliente.js, eficiencia.js): ahora viven acá. Las fechaLarga/fechaCorta con otro formato
// (con año, con día de la semana…) siguen en su vista a propósito.
describe('fechas y listas compartidas', () => {
  test('fechaTxt: una fecha AAAA-MM-DD como "2 de noviembre", leída al mediodía local', () => {
    expect(fechaTxt('2026-11-02')).toBe('2 de noviembre');
    expect(fechaTxt('2026-01-01')).toBe('1 de enero');
  });
  test('listaY: "a", "a y b", "a, b y c" (y nada da vacío)', () => {
    expect([listaY([]), listaY(['a']), listaY(['a', 'b']), listaY(['a', 'b', 'c'])]).toEqual(['', 'a', 'a y b', 'a, b y c']);
  });
  test('fechaHora: día, mes corto y hora', () => {
    const iso = '2026-11-05T15:30:00';
    expect(fechaHora(iso)).toBe(new Date(iso).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));
    expect(fechaHora(iso)).toMatch(/^5 nov.*(03|15):30/);
  });
  test('ninguna vista vuelve a copiar esos formatos: cada cuerpo aparece una sola vez en src/, en ui/formato.js', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const { join, relative, sep } = await import('node:path');
    const SRC = join(import.meta.dirname, '..');
    const archivos = dir => readdirSync(dir).flatMap(n => {
      const ruta = join(dir, n);
      return statSync(ruta).isDirectory() ? archivos(ruta) : /\.js$/.test(n) && !/\.test\.js$/.test(n) ? [ruta] : [];
    });
    const plano = s => s.replace(/\s+/g, '');
    const CUERPOS = [
      "newDate(iso+'T12:00:00').toLocaleDateString('es-CL',{day:'numeric',month:'long'})",
      "l.length<2?(l[0]||''):l.slice(0,-1).join(',')+'y'+l[l.length-1]",
      "newDate(iso).toLocaleString('es-CL',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})",
    ];
    const textos = archivos(SRC).map(r => [relative(SRC, r).split(sep).join('/'), plano(readFileSync(r, 'utf8'))]);
    for (const cuerpo of CUERPOS) {
      expect(textos.filter(([, t]) => t.includes(cuerpo)).map(([r]) => r), cuerpo).toEqual(['ui/formato.js']);
    }
  });
});
