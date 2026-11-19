import { describe, it, expect } from 'vitest';
import { frescuraDatos, lineaCifras, frescuraPerfil, fechaExport, DIAS_VIEJO } from './frescura.js';

const hoy = '2026-11-17';

describe('frescuraDatos', () => {
  it('"Datos del export al 12 nov (hace 5 días)", con la importación más nueva', () => {
    expect(frescuraDatos({ importaciones: [{ fecha: '2026-11-02' }, { fecha: '2026-11-12' }], hoy }))
      .toEqual({ fecha: '2026-11-12', dias: 5, viejo: false, texto: 'Datos del export al 12 nov (hace 5 días)' });
  });
  it('la carga de la campaña cuenta como una importación (y un timestamp vale por su día)', () => {
    expect(frescuraDatos({ importaciones: ['2026-11-10T13:00:00Z'], campana: { carga: '2026-11-16' }, hoy }).texto)
      .toBe('Datos del export al 16 nov (ayer)');
    expect(frescuraDatos({ importaciones: [{ inicio: '2026-11-17T10:00:00Z' }], hoy }).texto).toBe('Datos del export al 17 nov (hoy)');
  });
  it(`con más de ${DIAS_VIEJO} días, "viejo" y el texto lo dice primero`, () => {
    expect(frescuraDatos({ importaciones: [{ fecha: '2026-10-03' }], hoy }))
      .toEqual({ fecha: '2026-10-03', dias: 45, viejo: true, texto: 'Datos de hace 45 días (export del 3 oct)' });
    expect(frescuraDatos({ importaciones: [{ fecha: '2026-10-18' }], hoy }).viejo).toBe(false);
  });
  it('sin ninguna importación, null', () => {
    expect(frescuraDatos({ importaciones: [], hoy })).toBeNull();
    expect(frescuraDatos({ hoy })).toBeNull();
  });
});

describe('lineaCifras', () => {
  it('nombra cada fuente que aplica: export, a mano y Apify', () => {
    expect(lineaCifras({ export: '2026-11-12', mano: '2026-11-15', captura: '2026-11-17', hoy }))
      .toEqual({ texto: 'Cifras del export al 12 nov · a mano el 15 nov · Apify hoy', viejo: false });
    expect(lineaCifras({ export: '2026-11-12', hoy }).texto).toBe('Cifras del export al 12 nov');
    expect(lineaCifras({ mano: '2026-11-16', hoy }).texto).toBe('Cifras a mano ayer');
  });
  it('si la más nueva tiene más de 30 días, queda vieja', () => {
    expect(lineaCifras({ export: '2026-09-01', hoy })).toEqual({ texto: 'Cifras del export al 1 sept (hace 77 días)', viejo: true });
  });
  it('sin ninguna fecha, null', () => {
    expect(lineaCifras({ hoy })).toBeNull();
  });
});

describe('frescuraPerfil', () => {
  it('"Seguidores y ER al 2 nov (export)"', () => {
    expect(frescuraPerfil({ export: '2026-11-02', hoy })).toEqual({ texto: 'Seguidores y ER al 2 nov (export)', viejo: false });
    expect(frescuraPerfil({ export: '2026-11-02', captura: '2026-11-17', hoy }).texto).toBe('Seguidores y ER al 17 nov (Apify)');
    expect(frescuraPerfil({ export: '2026-08-02', hoy })).toEqual({ texto: 'Seguidores y ER al 2 ago (export, hace 107 días)', viejo: true });
    expect(frescuraPerfil({ hoy })).toBeNull();
  });
});

describe('fechaExport', () => {
  it('la carga más nueva de las campañas que trajo el export (no la fecha en que se creó una en el Radar)', () => {
    expect(fechaExport([{ origen: 'import', carga: '2026-09-01' }, { origen: 'radar', carga: '2026-11-15' },
      { origen: 'import', carga: '2026-10-02' }, { origen: 'import', carga: null }])).toBe('2026-10-02');
    expect(fechaExport([{ origen: 'radar', carga: '2026-11-15' }])).toBeNull();
  });
});
