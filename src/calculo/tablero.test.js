import { describe, test, expect } from 'vitest';
import { columnasTablero, idsPorColumna, destinoPorTecla, textoMovido, textoLevantada, textoSobre, textoCancelado, modoCampana,
  MODOS_CAMPANA } from './tablero.js';

const HOY = '2026-11-19';
/** Un creador de la campaña C1 como lo deja creadoresDeCampana (sintético). */
const fila = (id, h = {}, p = {}) => ({ p: { id, u: id, cuentas: [{ red: 'INSTA', u: id }], redes: ['INSTA'], contacto: {}, ...p },
  h: { cid: 'C1', ...h } });

describe('columnasTablero', () => {
  test('cuatro columnas en el orden de ESTADOS, con su nombre, su número y sus tarjetas', () => {
    const cols = columnasTablero([
      fila('ana', { estado: 'acepto' }), fila('beto'), fila('caro', { estado: 'rechazo' }), fila('dani', { act: 1 }),
      fila('eli', { estado: 'invitado' }),
    ], { plan: [], hoy: HOY });
    expect(cols.map(c => [c.estado, c.titulo, c.n])).toEqual([
      ['invitado', 'Invitado', 2], ['acepto', 'Aceptó', 1], ['publico', 'Publicó', 1], ['rechazo', 'No aceptó', 1]]);
    expect(cols[0].tarjetas.map(t => t.pid)).toEqual(['beto', 'eli']);
    expect(cols[2].tarjetas[0]).toMatchObject({ pid: 'dani', usuario: 'dani', red: 'INSTA' });
  });

  test('sin creadores, las cuatro columnas vacías', () => {
    expect(columnasTablero([], { plan: [], hoy: HOY }).map(c => c.n)).toEqual([0, 0, 0, 0]);
  });

  test('la red: la primera que se sigue en la campaña; si no, la primera de la persona', () => {
    const [col] = columnasTablero([fila('ana', { redes_seguir: ['TIKTOK', 'INSTA'] }), fila('beto', {}, { redes: [], cuentas: [] })],
      { plan: [], hoy: HOY });
    expect(col.tarjetas.map(t => t.red)).toEqual(['TIKTOK', null]);
  });

  test('la tarifa sale de contacto.tarifa; sin ella, el canje de la invitación (extra.canje)', () => {
    const [col] = columnasTablero([
      fila('ana', { canje: 50000 }, { contacto: { tarifa: 120000 } }),
      fila('beto', { canje: 80000 }),
      fila('caro', {}, { contacto: { tarifa: 'nada' } }),
    ], { plan: [], hoy: HOY });
    expect(col.tarjetas.map(t => [t.tarifa, t.canje])).toEqual([[120000, null], [null, 80000], [null, null]]);
  });

  test('el responsable (S84) y la respuesta del formulario', () => {
    const [col] = columnasTablero([
      fila('ana', { resp: 'u-1', formulario: { respuesta: 'si', en: '2026-11-10' } }),
      fila('beto', { formulario: { respuesta: 'no' } }),
      fila('caro'),
    ], { plan: [], hoy: HOY });
    expect(col.tarjetas.map(t => [t.responsable, t.formulario])).toEqual([['u-1', 'si'], [null, 'no'], [null, null]]);
  });

  test('la fecha: la próxima pieza comprometida pendiente de la campaña; "vencida" si ya pasó', () => {
    const plan = [
      { id: 1, campana_id: 'C1', persona_id: 'ana', formato: 'Reel', fecha: '2026-11-25' },
      { id: 2, campana_id: 'C1', persona_id: 'ana', formato: 'Story', fecha: '2026-11-21' },
      { id: 3, campana_id: 'C2', persona_id: 'ana', formato: 'Reel', fecha: '2026-11-20' },   // otra campaña
      { id: 4, campana_id: 'C1', persona_id: 'beto', formato: 'Reel', fecha: '2026-11-12' },
      { id: 5, campana_id: 'C1', persona_id: 'beto', formato: 'Reel', fecha: '2026-11-30' },
    ];
    const [col] = columnasTablero([fila('ana'), fila('beto')], { plan, hoy: HOY });
    expect(col.tarjetas.map(t => [t.proximaFecha, t.fechaTipo, t.vencida])).toEqual([
      ['2026-11-21', 'proxima', false], ['2026-11-12', 'proxima', true]]);
  });

  test('con todo publicado, la fecha de la última publicada; sin plan, la última pieza de la campaña en top_posts', () => {
    const plan = [
      { id: 1, campana_id: 'C1', persona_id: 'ana', formato: 'Reel', fecha: '2026-11-05', estado: 'publicada' },
      { id: 2, campana_id: 'C1', persona_id: 'ana', formato: 'Story', fecha: '2026-11-09', pieza_id: 7 },
    ];
    const beto = fila('beto', { estado: 'publico' }, { top_posts: [{ cid: 'C1', fecha: '2026-11-03T10:00:00Z' },
      { cid: 'C1', fecha: '2026-11-08' }, { cid: 'OTRA', fecha: '2026-11-15' }] });
    const cols = columnasTablero([fila('ana', { estado: 'publico' }), beto, fila('caro', { estado: 'publico' })], { plan, hoy: HOY });
    expect(cols[2].tarjetas.map(t => [t.proximaFecha, t.fechaTipo, t.vencida])).toEqual([
      ['2026-11-09', 'publicada', false], ['2026-11-08', 'publicada', false], [null, null, false]]);
  });

  test('una persona fundida: sus piezas comprometidas con cualquiera de sus ids', () => {
    const plan = [{ id: 1, campana_id: 'C1', persona_id: 'ana-2', formato: 'Reel', fecha: '2026-11-22' }];
    const [col] = columnasTablero([fila('ana', {}, { ids: ['ana', 'ana-2'] })], { plan, hoy: HOY });
    expect(col.tarjetas[0].proximaFecha).toBe('2026-11-22');
  });
});

describe('idsPorColumna', () => {
  test('el orden del tablero (columna por columna): así Shift + clic elige lo que se ve entre las dos tarjetas', () => {
    expect(idsPorColumna([fila('ana', { estado: 'publico' }), fila('beto'), fila('caro', { estado: 'acepto' }), fila('dani'),
      fila('eli', { estado: 'rechazo' })])).toEqual(['beto', 'dani', 'caro', 'ana', 'eli']);
  });
});

describe('destinoPorTecla', () => {
  test('← y → pasan a la columna de al lado, sin dar la vuelta', () => {
    expect(destinoPorTecla('invitado', 'ArrowRight')).toBe('acepto');
    expect(destinoPorTecla('acepto', 'ArrowRight')).toBe('publico');
    expect(destinoPorTecla('publico', 'ArrowRight')).toBe('rechazo');
    expect(destinoPorTecla('rechazo', 'ArrowRight')).toBe(null);
    expect(destinoPorTecla('acepto', 'ArrowLeft')).toBe('invitado');
    expect(destinoPorTecla('invitado', 'ArrowLeft')).toBe(null);
  });
  test('Inicio y Fin, a la primera y la última; otra tecla o columna, nada', () => {
    expect(destinoPorTecla('publico', 'Home')).toBe('invitado');
    expect(destinoPorTecla('acepto', 'End')).toBe('rechazo');
    expect(destinoPorTecla('invitado', 'Home')).toBe(null);
    expect(destinoPorTecla('acepto', 'ArrowUp')).toBe(null);
    expect(destinoPorTecla(/** @type {any} */ ('otra'), 'ArrowRight')).toBe(null);
  });
});

describe('los textos', () => {
  test('textoMovido nombra a quien se movió (uno) o cuántos, y la columna', () => {
    expect(textoMovido(1, 'acepto', 'ana')).toBe('Moviste a @ana a «Aceptó»');
    expect(textoMovido(1, 'rechazo', '@@beto')).toBe('Moviste a @beto a «No aceptó»');
    expect(textoMovido(1, 'publico')).toBe('Moviste 1 creador a «Publicó»');
    expect(textoMovido(4, 'rechazo')).toBe('Moviste 4 creadores a «No aceptó»');
    expect(textoMovido(1200, 'invitado')).toBe('Moviste 1.200 creadores a «Invitado»');
  });
  test('levantar, pasar por una columna y cancelar, para el lector de pantalla', () => {
    expect(textoLevantada('ana', 'invitado')).toBe('Levantaste la tarjeta de @ana, en «Invitado». Muévela con ← → y suéltala con Espacio. Esc cancela.');
    expect(textoSobre('acepto')).toBe('Sobre «Aceptó», columna 2 de 4');
    expect(textoCancelado('ana', 'invitado')).toBe('@ana sigue en «Invitado»');
  });
});

describe('modoCampana', () => {
  test('tabla o tablero; lo demás (nada guardado, un valor viejo) es tabla', () => {
    expect(MODOS_CAMPANA).toEqual(['tabla', 'tablero']);
    expect(modoCampana('tablero')).toBe('tablero');
    expect(modoCampana('tabla')).toBe('tabla');
    expect(modoCampana(null)).toBe('tabla');
    expect(modoCampana('kanban')).toBe('tabla');
  });
});
