import { describe, expect, test } from 'vitest';
import { FILAS_POR_LAMINA, FILAS_POR_LAMINA_ANCHA, celda, columnasSheet, filasSheet, laminas, nombreArchivo } from './exportar-reporte.js';

const DOC = {
  titulo: 'Campaña Sintética Uno',
  sub: 'Ficticio A · tracking 2026-08-01 al 2026-08-31 · Instagram',
  cifras: [{ valor: '20', etiqueta: 'creadores invitados' }, { valor: '$7.772.001', etiqueta: 'EMV' }],
  secciones: [
    { titulo: 'Qué pasó', parrafos: ['De 20 perfiles publicaron 14 (70%).'] },
    { titulo: 'Top 5 por EMV', tabla: {
      cols: ['Creador', 'Red', 'Seguidores', 'EMV'], der: [false, false, true, true],
      filas: [['persona_01', 'Instagram', '12.500', '$1.200'], ['persona_02', 'TikTok', '—', '$900']] },
      parrafos: [] },
    { titulo: 'Cómo se leen estas cifras', parrafos: ['Las impresiones son views.', 'El EMV es a $4 por impresión.'] },
  ],
};

describe('nombreArchivo', () => {
  test('el título del reporte con la extensión', () => {
    expect(nombreArchivo('Campaña Sintética Uno', 'pptx')).toBe('Campaña Sintética Uno.pptx');
    expect(nombreArchivo('Costos y eficiencia', 'xlsx')).toBe('Costos y eficiencia.xlsx');
  });
  test('sin lo que un sistema de archivos no acepta, y nunca vacío', () => {
    expect(nombreArchivo('Verano 2026/27: "ola" <b>', 'xlsx')).toBe('Verano 2026 27 ola b.xlsx');
    expect(nombreArchivo('', 'pptx')).toBe('Reporte.pptx');
    expect(nombreArchivo(null, 'pptx')).toBe('Reporte.pptx');
  });
});

describe('celda', () => {
  test('un número a la chilena queda como número', () => {
    expect(celda('1.850.001', true)).toEqual({ value: 1850001, type: Number, format: '#,##0', align: 'right' });
    expect(celda('20', true)).toMatchObject({ value: 20, type: Number });
  });
  test('pesos y porcentajes, con sus decimales', () => {
    expect(celda('$7.772.001', true)).toEqual({ value: 7772001, type: Number, format: '$#,##0', align: 'right' });
    expect(celda('$0,35', true)).toEqual({ value: 0.35, type: Number, format: '$#,##0.00', align: 'right' });
    expect(celda('35%', true)).toEqual({ value: 0.35, type: Number, format: '0%', align: 'right' });
    expect(celda('3,5%', true)).toEqual({ value: 0.035, type: Number, format: '0.0%', align: 'right' });
    expect(celda('2,3×', true)).toEqual({ value: 2.3, type: Number, format: '#,##0.0"×"', align: 'right' });
  });
  test('la raya de "sin dato" queda vacía; el texto, como texto', () => {
    expect(celda('—')).toEqual({});
    expect(celda('—', true)).toEqual({ align: 'right' });
    expect(celda('')).toEqual({});
    expect(celda('persona_01')).toEqual({ value: 'persona_01' });
    expect(celda('2 Reel', true)).toEqual({ value: '2 Reel', align: 'right' });
    expect(celda('2026-08-01')).toEqual({ value: '2026-08-01' });
  });
  test('fuera de una columna de cifras, un identificador con puntos queda como texto', () => {
    expect(celda('12.345.678')).toEqual({ value: '12.345.678' });
    expect(celda('12.345.678', true)).toMatchObject({ value: 12345678, type: Number });
  });
});

describe('filasSheet', () => {
  const filas = filasSheet(DOC);
  const texto = f => f.map(c => c.value ?? '').join(' | ');

  test('arranca con el título en negrita y la bajada', () => {
    expect(filas[0]).toEqual([{ value: 'Campaña Sintética Uno', fontWeight: 'bold', fontSize: 16 }]);
    expect(filas[1]).toEqual([{ value: DOC.sub }]);
  });
  test('las cifras van una por fila, etiqueta y número', () => {
    expect(texto(filas[3])).toBe('En cifras');
    expect(filas[4]).toEqual([{ value: 'creadores invitados' }, { value: 20, type: Number, format: '#,##0', align: 'right' }]);
    expect(filas[5][1]).toMatchObject({ value: 7772001 });
  });
  test('cada sección: una fila vacía, su título en negrita, la tabla con cabecera y sus párrafos', () => {
    const i = filas.findIndex(f => f[0]?.value === 'Top 5 por EMV');
    expect(filas[i - 1]).toEqual([]);
    expect(filas[i][0]).toMatchObject({ fontWeight: 'bold' });
    expect(filas[i + 1]).toEqual([
      { value: 'Creador', fontWeight: 'bold' }, { value: 'Red', fontWeight: 'bold' },
      { value: 'Seguidores', fontWeight: 'bold', align: 'right' }, { value: 'EMV', fontWeight: 'bold', align: 'right' }]);
    expect(filas[i + 2]).toEqual([{ value: 'persona_01' }, { value: 'Instagram' },
      { value: 12500, type: Number, format: '#,##0', align: 'right' },
      { value: 1200, type: Number, format: '$#,##0', align: 'right' }]);
    expect(filas[i + 3][2]).toEqual({ align: 'right' });
    const j = filas.findIndex(f => f[0]?.value === 'Cómo se leen estas cifras');
    expect(filas[j + 1]).toEqual([{ value: 'Las impresiones son views.', wrap: true }]);
    expect(filas[j + 2]).toEqual([{ value: 'El EMV es a $4 por impresión.', wrap: true }]);
    expect(filas.length).toBe(j + 3);
  });
  test('una sección sin título (el aviso antes del primer h3) no deja una fila de título vacía', () => {
    const f = filasSheet({ titulo: 'Costos', sub: '', cifras: [], secciones: [{ titulo: '', parrafos: ['Los costos están en cero.'] }] });
    expect(f).toEqual([[{ value: 'Costos', fontWeight: 'bold', fontSize: 16 }], [], [{ value: 'Los costos están en cero.', wrap: true }]]);
    expect(laminas({ titulo: 'Costos', sub: '', cifras: [], secciones: [{ titulo: '', parrafos: ['Aviso.'] }] })[1])
      .toEqual({ tipo: 'texto', titulo: 'Costos', parrafos: ['Aviso.'] });
  });
  test('en una columna que no es de cifras, un teléfono o un RUT con puntos sigue siendo texto', () => {
    const f = filasSheet({ titulo: 'T', sub: '', cifras: [], secciones: [{ titulo: 'Contactos', parrafos: [],
      tabla: { cols: ['Creador', 'Teléfono', 'Seguidores'], der: [false, false, true],
        filas: [['persona_01', '12.345.678', '12.345.678']] } }] });
    expect(f.at(-1)).toEqual([{ value: 'persona_01' }, { value: '12.345.678' },
      { value: 12345678, type: Number, format: '#,##0', align: 'right' }]);
  });
  test('sin cifras ni bajada no deja filas de más', () => {
    const f = filasSheet({ titulo: 'Solo', sub: '', cifras: [], secciones: [] });
    expect(f).toEqual([[{ value: 'Solo', fontWeight: 'bold', fontSize: 16 }]]);
  });
  test('las columnas: tantas como la tabla más ancha, la primera más ancha', () => {
    expect(columnasSheet(DOC)).toEqual([{ width: 34 }, { width: 16 }, { width: 16 }, { width: 16 }]);
    expect(columnasSheet({ titulo: '', sub: '', cifras: [], secciones: [] })).toEqual([{ width: 34 }, { width: 16 }]);
  });
});

describe('laminas', () => {
  test('portada, cifras y una lámina por tabla y por bloque de párrafos', () => {
    expect(laminas(DOC).map(l => `${l.tipo}:${l.titulo}`)).toEqual([
      'portada:Campaña Sintética Uno', 'cifras:En cifras', 'texto:Qué pasó', 'tabla:Top 5 por EMV',
      'texto:Cómo se leen estas cifras']);
    const [portada, cifras, , tabla] = laminas(DOC);
    expect(portada).toEqual({ tipo: 'portada', titulo: DOC.titulo, sub: DOC.sub });
    expect(cifras.cifras).toBe(DOC.cifras);
    expect(tabla).toMatchObject({ cols: ['Creador', 'Red', 'Seguidores', 'EMV'], der: [false, false, true, true] });
    expect(tabla.filas).toEqual(DOC.secciones[1].tabla.filas);
  });
  test('una tabla vacía no deja lámina, y sin cifras no hay lámina de cifras', () => {
    const doc = { titulo: 'T', sub: '', cifras: [],
      secciones: [{ titulo: 'Vacía', tabla: { cols: ['A'], filas: [], der: [false] }, parrafos: [] }] };
    expect(laminas(doc)).toEqual([{ tipo: 'portada', titulo: 'T', sub: '' }]);
  });
  test('una tabla larga se parte en láminas con la misma cabecera', () => {
    const filas = Array.from({ length: FILAS_POR_LAMINA * 2 + 1 }, (_, i) => [`fila ${i + 1}`, String(i)]);
    const doc = { titulo: 'T', sub: '', cifras: [],
      secciones: [{ titulo: 'Larga', tabla: { cols: ['Qué', 'N'], filas, der: [false, true] }, parrafos: [] }] };
    const ls = laminas(doc).filter(l => l.tipo === 'tabla');
    expect(ls.map(l => l.titulo)).toEqual(['Larga (1 de 3)', 'Larga (2 de 3)', 'Larga (3 de 3)']);
    expect(ls.map(l => l.filas.length)).toEqual([FILAS_POR_LAMINA, FILAS_POR_LAMINA, 1]);
    expect(ls[2].filas[0]).toEqual([`fila ${FILAS_POR_LAMINA * 2 + 1}`, String(FILAS_POR_LAMINA * 2)]);
    expect(ls.every(l => l.cols === doc.secciones[0].tabla.cols)).toBe(true);
  });
  test('una tabla de 8 columnas o más va con menos filas por lámina, y lleva sus anchos y vínculos', () => {
    const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const filas = Array.from({ length: FILAS_POR_LAMINA_ANCHA + 1 }, (_, i) => cols.map(c => c + i));
    const anchos = cols.map(() => 1 / 8), vinculos = cols.map((_, i) => i === 7);
    const doc = { titulo: 'T', sub: '', cifras: [],
      secciones: [{ titulo: 'Ancha', tabla: { cols, filas, der: cols.map(() => false), anchos, vinculos }, parrafos: [] }] };
    const ls = laminas(doc).filter(l => l.tipo === 'tabla');
    expect(FILAS_POR_LAMINA_ANCHA).toBeLessThan(FILAS_POR_LAMINA);
    expect(ls.map(l => l.filas.length)).toEqual([FILAS_POR_LAMINA_ANCHA, 1]);
    expect(ls.every(l => l.anchos === anchos && l.vinculos === vinculos)).toBe(true);
    // sin anchos ni vínculos (los reportes de Reportes) la lámina no los trae
    expect(laminas(DOC).find(l => l.tipo === 'tabla')).not.toHaveProperty('anchos');
  });
});
