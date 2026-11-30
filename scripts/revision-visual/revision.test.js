// Lo que se puede probar sin armar builds del comando de la revisión visual (revision.mjs) y de la captura: los
// argumentos, que las carpetas queden fuera del repo, qué cambió en la consola, cómo se cuenta una vista más ancha que
// la pantalla y con qué sale el comando.
import { describe, expect, test } from 'vitest';
import { leerArgs, fueraDe, cambiosDeConsola, codigoDeSalida } from './revision.mjs';
import { VISTAS, ANCHOS, ANCHOS_DESBORDE, TEMAS, elegir, lineasDesborde, lineasMontados } from './capturar.mjs';

describe('leerArgs', () => {
  test('sin [despues] compara contra el árbol actual, con todas las vistas, anchos y temas', () => {
    expect(leerArgs(['origin/v5'])).toEqual({ ayuda: false, antes: 'origin/v5', despues: null, detalle: false, salida: null,
      vistas: VISTAS.map(v => v.nombre), anchos: ANCHOS, temas: Object.keys(TEMAS) });
  });

  test('con [despues] y las opciones', () => {
    expect(leerArgs(['a', 'HEAD', '--vistas', 'ficha,home', '--anchos', '390', '--temas', 'oscuro', '--detalle', '--salida', '/tmp/x']))
      .toMatchObject({ antes: 'a', despues: 'HEAD', vistas: ['home', 'ficha'], anchos: [390], temas: ['oscuro'], detalle: true, salida: '/tmp/x' });
  });

  test('sin <antes>, con tres referencias o con una vista que no existe: lanza', () => {
    expect(() => leerArgs([])).toThrow(/Falta <antes>/);
    expect(() => leerArgs(['a', 'b', 'c'])).toThrow(/Falta <antes>/);
    expect(() => leerArgs(['a', '--vistas', 'home,inventada'])).toThrow(/inventada/);
    expect(() => leerArgs(['a', '--anchos', '100'])).toThrow(/100/);
    expect(() => leerArgs(['a', '--anchos', '390,ancho'])).toThrow(/ancho/);
    expect(() => leerArgs(['a', '--rapido'])).toThrow();
  });

  test('--ayuda', () => { expect(leerArgs(['--ayuda'])).toEqual({ ayuda: true }); });

  test('--anchos acepta cualquier ancho en px (para barrer de 320 a 1024), sin repetir', () => {
    expect(leerArgs(['a', '--anchos', '320,360,414,600,1024,320']).anchos).toEqual([320, 360, 414, 600, 1024]);
  });
});

test('ANCHOS_DESBORDE: el celular más angosto y la tablet, que no se capturan por defecto', () => {
  expect(ANCHOS_DESBORDE).toEqual([320, 768]);
  for (const a of ANCHOS_DESBORDE) expect(ANCHOS).not.toContain(a);
});

test('las vistas tienen nombres únicos y cada una sabe cómo abrirse', () => {
  const nombres = VISTAS.map(v => v.nombre);
  expect(new Set(nombres).size).toBe(nombres.length);
  for (const v of VISTAS) expect(Boolean(v.abrir) !== Boolean(v.ruta && v.listo), v.nombre).toBe(true);
  expect(elegir({}).vistas).toEqual(nombres);
});

test('el error de guardado va al final de las del Radar: queda a la vista y saldría en las que vienen después', () => {
  const delRadar = VISTAS.filter(v => v.abrir).map(v => v.nombre);
  expect(delRadar.at(-1)).toBe('guardado-error');
});

test('fueraDe: la carpeta tiene que quedar fuera del repo', () => {
  expect(fueraDe('/tmp/radar-revision', '/Users/x/repo')).toBe(true);
  expect(fueraDe('/Users/x/repo-hermano', '/Users/x/repo')).toBe(true);
  expect(fueraDe('/Users/x/repo/dist-test', '/Users/x/repo')).toBe(false);
  expect(fueraDe('/Users/x/repo', '/Users/x/repo')).toBe(false);
});

test('cambiosDeConsola: lo que sale en una versión y no en la otra, con su tema y ancho', () => {
  const antes = { 'claro-1280': ['[error] viejo', '[warning] igual'] };
  const despues = { 'claro-1280': ['[warning] igual'], 'oscuro-390': ['[pageerror] nuevo'] };
  expect(cambiosDeConsola(antes, despues)).toEqual({ nuevas: ['oscuro-390: [pageerror] nuevo'], idas: ['claro-1280: [error] viejo'] });
});

test('lineasDesborde: la vista, cuánto mide la página y qué la ensancha', () => {
  expect(lineasDesborde([
    { vista: 'ajustes', clave: 'claro-390', pagina: 793, pantalla: 390, culpables: ['#usrLista … table.lst.usr-tabla (hasta 793 px)'] },
    { vista: 'home', clave: 'oscuro-390', pagina: 400, pantalla: 390, culpables: [] },
    { vista: 'x', clave: 'claro-390', pagina: 500, pantalla: 390, culpables: ['a', 'b', 'c', 'd', 'e', 'f'] },
  ])).toEqual([
    'ajustes (claro-390): la página mide 793 px en una pantalla de 390; la ensancha: #usrLista … table.lst.usr-tabla (hasta 793 px)',
    'home (oscuro-390): la página mide 400 px en una pantalla de 390; la ensancha: no se encontró el elemento (¿un margen?)',
    'x (claro-390): la página mide 500 px en una pantalla de 390; la ensancha: a; b; c; d y 2 más',
  ]);
});

test('codigoDeSalida: una vista del después más ancha que la pantalla sale con 1, aunque todo lo demás sea igual', () => {
  const limpio = { fallos: [], desbordes: [], montados: [] };
  const ancha = { fallos: [], desbordes: [{ vista: 'ajustes' }], montados: [] };
  expect(codigoDeSalida({ distintos: [], antes: limpio, despues: limpio })).toBe(0);
  expect(codigoDeSalida({ distintos: [], antes: ancha, despues: ancha })).toBe(1);
  // el después la arregló: el desborde de antes no cuenta
  expect(codigoDeSalida({ distintos: [], antes: ancha, despues: limpio })).toBe(0);
  expect(codigoDeSalida({ distintos: [{}], antes: limpio, despues: limpio })).toBe(1);
  expect(codigoDeSalida({ distintos: [], antes: { fallos: ['x'], desbordes: [], montados: [] }, despues: limpio })).toBe(1);
});

test('codigoDeSalida: algo montado sobre su vecino de fila en el después sale con 1; si el después lo arregló, no', () => {
  const limpio = { fallos: [], desbordes: [], montados: [] };
  const montada = { fallos: [], desbordes: [], montados: [{ vista: 'campana-tablero', clave: 'claro-320', hallazgos: ['x'] }] };
  expect(codigoDeSalida({ distintos: [], antes: limpio, despues: montada })).toBe(1);
  expect(codigoDeSalida({ distintos: [], antes: montada, despues: limpio })).toBe(0);
});

test('lineasMontados: la vista, el tema y el ancho, y qué se monta sobre qué (hasta 4)', () => {
  const pieza = '#cvPlan … li.pl-pieza.hoy: span.cv-red se monta 33 px sobre button.pl-quitar';
  expect(lineasMontados([
    { vista: 'campana-tablero', clave: 'claro-320', hallazgos: [pieza] },
    { vista: 'x', clave: 'oscuro-390', hallazgos: ['a', 'b', 'c', 'd', 'e'] },
  ])).toEqual([
    `campana-tablero (claro-320): ${pieza}`,
    'x (oscuro-390): a; b; c; d y 1 más',
  ]);
});
