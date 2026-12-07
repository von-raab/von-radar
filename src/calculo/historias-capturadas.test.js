// S100: las historias capturadas en la vista de una campaña (solo B), lo puro: cuándo se muestra la sección, qué
// coincidió dicho en palabras, la fecha y hora de Chile y "Publicada · capturada automáticamente".
import { describe, test, expect } from 'vitest';
import { seccionHistoriasVisible, coincidenciasTxt, fechaHoraHistoria, ordenarHistorias, esDeHistoriaCapturada,
  textoPublicadaPlan, NOTA_HISTORIAS } from './historias-capturadas.js';

const CAMP = { id: 'c1', cliente: 'Marca Ficticia', extra: { keywords: ['Verano Ficticio'], cuentas_marca: ['marca_ficticia'] } };

describe('seccionHistoriasVisible', () => {
  test('solo con la captura configurada y encendida, y con alguna historia', () => {
    expect(seccionHistoriasVisible({ configurado: true, encendida: true }, 2)).toBe(true);
    expect(seccionHistoriasVisible({ configurado: true, encendida: true }, 0)).toBe(false);
    expect(seccionHistoriasVisible({ configurado: true, encendida: false }, 2)).toBe(false);
    expect(seccionHistoriasVisible({ configurado: false }, 2)).toBe(false);
    expect(seccionHistoriasVisible(null, 2)).toBe(false);
  });
});

describe('coincidenciasTxt', () => {
  test('qué coincidió, con la cuenta y el hashtag de la campaña si se sabe cuál', () => {
    expect(coincidenciasTxt({ menciona_marca: true, hashtag_campana: true, enlace_campana: true, pagada: true }, CAMP))
      .toEqual(['Menciona @marca_ficticia', '#veranoficticio', 'Enlace', 'Colaboración pagada']);
  });
  test('con varias cuentas o varios hashtags, sin elegir uno', () => {
    const c = { extra: { keywords: ['uno', 'dos'], cuentas_marca: ['a_marca', 'b_marca'] } };
    expect(coincidenciasTxt({ menciona_marca: true, hashtag_campana: true }, c)).toEqual(['Menciona a la marca', 'Hashtag de la campaña']);
    expect(coincidenciasTxt({ menciona_marca: true }, { extra: {} })).toEqual(['Menciona a la marca']);
  });
  test('la campaña en memoria trae lo del brief arriba (sin extra): también sirve', () => {
    expect(coincidenciasTxt({ menciona_marca: true, hashtag_campana: true }, { keywords: ['verano ficticio'], cuentas_marca: ['@marca_ficticia'] }))
      .toEqual(['Menciona @marca_ficticia', '#veranoficticio']);
  });
  test('nada → vacío', () => {
    expect(coincidenciasTxt({}, CAMP)).toEqual([]);
  });
});

describe('fechaHoraHistoria', () => {
  test('el día y la hora en Chile', () => {
    expect(fechaHoraHistoria('2026-11-17T20:06:40.000Z')).toBe('17 nov, 17:06');
    expect(fechaHoraHistoria('2026-07-02T03:30:00.000Z')).toBe('1 jul, 23:30');
  });
  test('sin fecha → ""', () => {
    expect(fechaHoraHistoria(null)).toBe('');
    expect(fechaHoraHistoria('basura')).toBe('');
  });
});

describe('ordenarHistorias', () => {
  test('la más nueva primero; sin fecha de publicación, la de captura', () => {
    const l = [{ id: 1, publicada_en: '2026-11-17T10:00:00Z', creada: '2026-11-17T23:00:00Z' },
      { id: 2, publicada_en: null, creada: '2026-11-18T23:00:00Z' },
      { id: 3, publicada_en: '2026-11-17T12:00:00Z', creada: '2026-11-17T23:00:00Z' }];
    expect(ordenarHistorias(l).map(h => h.id)).toEqual([2, 3, 1]);
    expect(l.map(h => h.id)).toEqual([1, 2, 3]);   // no cambia la lista que recibe
  });
});

describe('textoPublicadaPlan', () => {
  test('una pieza comprometida cumplida por una historia capturada lo dice', () => {
    const pz = { extra: { captura: { historia: true, captura_id: 1 } } };
    expect(esDeHistoriaCapturada(pz)).toBe(true);
    expect(textoPublicadaPlan(pz)).toBe('Publicada · capturada automáticamente');
    expect(textoPublicadaPlan({ extra: { captura: { captura_id: 1 } } })).toBe('Publicada');
    expect(textoPublicadaPlan(null)).toBe('Publicada');
  });
});

test('la nota de arriba dice que pueden faltar', () => {
  expect(NOTA_HISTORIAS).toBe('Capturadas automáticamente: pueden faltar historias (cuentas privadas, días en que el servicio falló).');
});
