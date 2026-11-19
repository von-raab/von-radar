// S95 · Las comunas de Chile (CUT de SUBDERE/INE). La lista de src/calculo/comunas-cl.js y la tabla comunas_cl de la
// migración formulario_v2 tienen que ser la misma: si alguien corrige una, el test avisa que falta la otra.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { REGIONES_CL, COMUNAS_CL, comunasDeRegion, comunaPorCut, nombreRegion } from './comunas-cl.js';

const MIGRACIONES = path.resolve(import.meta.dirname, '../../supabase/migrations');

describe('la lista', () => {
  test('346 comunas en 16 regiones, sin códigos repetidos', () => {
    expect(COMUNAS_CL).toHaveLength(346);
    expect(REGIONES_CL).toHaveLength(16);
    expect(new Set(COMUNAS_CL.map(c => c.cut)).size).toBe(346);
    expect(new Set(REGIONES_CL.map(r => r.cut)).size).toBe(16);
  });
  test('cada comuna es de una región que existe, y su código empieza con el de la región', () => {
    const regiones = new Set(REGIONES_CL.map(r => r.cut));
    for (const c of COMUNAS_CL) {
      expect(c.cut, c.comuna).toMatch(/^\d{5}$/);
      expect(regiones.has(c.region_cut), c.comuna).toBe(true);
      expect(c.cut.slice(0, 2), c.comuna).toBe(c.region_cut);
    }
  });
  test('cuántas comunas tiene cada región', () => {
    const n = Object.fromEntries(REGIONES_CL.map(r => [r.cut, comunasDeRegion(r.cut).length]));
    expect(n).toEqual({ '15': 4, '01': 7, '02': 9, '03': 9, '04': 15, '05': 38, '13': 52, '06': 33, '07': 30, '16': 21,
      '08': 33, '09': 32, '14': 12, '10': 30, '11': 10, '12': 11 });
  });
  test('las regiones van de norte a sur', () => {
    expect(REGIONES_CL.map(r => r.cut)).toEqual(['15', '01', '02', '03', '04', '05', '13', '06', '07', '16', '08', '09',
      '14', '10', '11', '12']);
  });
});

describe('buscar', () => {
  test('comunaPorCut y nombreRegion', () => {
    expect(comunaPorCut('13123')).toMatchObject({ comuna: 'Providencia', region_cut: '13' });
    expect(comunaPorCut('99999')).toBeNull();
    expect(comunaPorCut(undefined)).toBeNull();
    expect(nombreRegion('13')).toBe('Metropolitana de Santiago');
    expect(nombreRegion('XX')).toBe('');
  });
  test('comunasDeRegion: en orden alfabético', () => {
    const rm = comunasDeRegion('15').map(c => c.comuna);
    expect(rm).toEqual(['Arica', 'Camarones', 'General Lagos', 'Putre']);
    expect(comunasDeRegion('nada')).toEqual([]);
  });
});

describe('la tabla comunas_cl de la migración', () => {
  test('trae exactamente la misma lista', () => {
    const archivo = readdirSync(MIGRACIONES).find(f => f.endsWith('_formulario_v2.sql'));
    expect(archivo, 'falta la migración formulario_v2').toBeTruthy();
    const sql = readFileSync(path.join(MIGRACIONES, /** @type {string} */ (archivo)), 'utf8');
    const filas = [...sql.matchAll(/\('(\d{5})', '((?:[^']|'')+)', '((?:[^']|'')+)', '(\d{2})'\)/g)]
      .map(m => ({ cut: m[1], comuna: m[2].replace(/''/g, "'"), region: m[3].replace(/''/g, "'"), region_cut: m[4] }));
    expect(filas).toEqual(COMUNAS_CL.map(c => ({ cut: c.cut, comuna: c.comuna, region: nombreRegion(c.region_cut),
      region_cut: c.region_cut })));
  });
});
