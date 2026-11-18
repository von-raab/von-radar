import { describe, test, expect } from 'vitest';
import {
  instanteChile, partesChile, opcionesRecordar, opcionesPosponer, posponer, estadoRecordatorio, contarPospuestos,
  cuandoRecordatorio, pospuestoTxt, pospuestosTxt, camposDe, instanteDeCampos, recordatoriosDe, fichaDe,
  sinHacer, TEXTO_MAX, queRecordatorio, esTeclaRecordar, diaCorto,
} from './recordatorios.js';

// Un instante en la hora de Chile: "2026-11-18 10:00" → el Date de ese momento
const cl = (fecha, hora = '10:00') => instanteChile(fecha, ...hora.split(':').map(Number));
const iso = d => d.toISOString();

describe('la hora de Chile', () => {
  test('instanteChile pasa la hora de Chile a un instante (verano: UTC−3)', () => {
    expect(iso(cl('2026-11-18', '09:00'))).toBe('2026-11-18T12:00:00.000Z');
  });
  test('en invierno es UTC−4', () => {
    expect(iso(cl('2026-07-15', '09:00'))).toBe('2026-07-15T13:00:00.000Z');
  });
  test('abril: el domingo del cambio la hora vuelve a UTC−4', () => {
    expect(iso(cl('2026-04-04', '09:00'))).toBe('2026-04-04T12:00:00.000Z');
    expect(iso(cl('2026-04-05', '09:00'))).toBe('2026-04-05T13:00:00.000Z');
  });
  test('septiembre: el domingo del cambio la hora pasa a UTC−3', () => {
    expect(iso(cl('2026-09-05', '09:00'))).toBe('2026-09-05T13:00:00.000Z');
    expect(iso(cl('2026-09-06', '09:00'))).toBe('2026-09-06T12:00:00.000Z');
  });
  test('partesChile lee la fecha, la hora y el día de la semana en Chile', () => {
    expect(partesChile(new Date('2026-11-19T02:30:00Z'))).toEqual({ fecha: '2026-11-18', h: 23, mi: 30, dia: 3 });
  });
});

describe('opcionesRecordar', () => {
  test('a las 10:00 de un miércoles: esta tarde, mañana, en 3 días, el lunes y elegir', () => {
    const o = opcionesRecordar(cl('2026-11-18', '10:00'));
    expect(o.map(x => x.texto)).toEqual(['Esta tarde (18:00)', 'Mañana a las 9:00', 'En 3 días', 'El lunes a las 9:00',
      'Elegir fecha y hora…']);
    expect(o.map(x => x.para)).toEqual(['2026-11-18T21:00:00.000Z', '2026-11-19T12:00:00.000Z', '2026-11-21T12:00:00.000Z',
      '2026-11-23T12:00:00.000Z', null]);
  });
  test('desde las 17:00 ya no ofrece "Esta tarde"', () => {
    expect(opcionesRecordar(cl('2026-11-18', '17:00')).map(x => x.clave)).toEqual(['manana', 'tres', 'lunes', 'elegir']);
    expect(opcionesRecordar(cl('2026-11-18', '16:59')).map(x => x.clave)[0]).toBe('tarde');
  });
  test('un domingo, "el lunes" es mañana: no lo repite', () => {
    expect(opcionesRecordar(cl('2026-11-22', '10:00')).map(x => x.clave)).toEqual(['tarde', 'manana', 'tres', 'elegir']);
  });
  test('un lunes, "el lunes" es el de la otra semana', () => {
    const lunes = opcionesRecordar(cl('2026-11-23', '10:00')).find(x => x.clave === 'lunes');
    expect(lunes?.para).toBe('2026-11-30T12:00:00.000Z');
  });
  test('cerca de medianoche manda la fecha de Chile, no la UTC', () => {
    // 23:30 del miércoles en Chile ya es jueves en UTC: mañana sigue siendo el jueves
    const o = opcionesRecordar(new Date('2026-11-19T02:30:00Z'));
    expect(o.find(x => x.clave === 'manana')?.para).toBe('2026-11-19T12:00:00.000Z');
  });
  test('abril: mañana 9:00 desde el sábado del cambio cae en el domingo con UTC−4', () => {
    const o = opcionesRecordar(cl('2026-04-04', '10:00'));
    expect(o.find(x => x.clave === 'manana')?.para).toBe('2026-04-05T13:00:00.000Z');
    expect(o.find(x => x.clave === 'tres')?.para).toBe('2026-04-07T13:00:00.000Z');
    expect(o.find(x => x.clave === 'tarde')?.para).toBe('2026-04-04T21:00:00.000Z');
  });
  test('septiembre: mañana 9:00 desde el sábado del cambio cae en el domingo con UTC−3', () => {
    const o = opcionesRecordar(cl('2026-09-05', '10:00'));
    expect(o.find(x => x.clave === 'manana')?.para).toBe('2026-09-06T12:00:00.000Z');
    expect(o.find(x => x.clave === 'lunes')?.para).toBe('2026-09-07T12:00:00.000Z');
  });
});

describe('posponer', () => {
  const rec = { id: 1, persona_id: 'p1', para: '2026-11-18T12:00:00.000Z', pospuesto: 0 };
  const ahora = cl('2026-11-18', '10:00');
  test('opcionesPosponer: 1 hora, mañana, 3 días y el lunes', () => {
    expect(opcionesPosponer(ahora).map(x => [x.clave, x.texto, x.para])).toEqual([
      ['hora', '1 hora', '2026-11-18T14:00:00.000Z'], ['manana', 'Mañana a las 9:00', '2026-11-19T12:00:00.000Z'],
      ['tres', 'En 3 días', '2026-11-21T12:00:00.000Z'], ['lunes', 'El lunes a las 9:00', '2026-11-23T12:00:00.000Z']]);
  });
  test('un domingo no repite el lunes', () => {
    expect(opcionesPosponer(cl('2026-11-22', '10:00')).map(x => x.clave)).toEqual(['hora', 'manana', 'tres']);
  });
  test('devuelve la fecha nueva y suma uno a pospuesto', () => {
    expect(posponer(rec, 'manana', ahora)).toEqual({ para: '2026-11-19T12:00:00.000Z', pospuesto: 1 });
    expect(posponer({ ...rec, pospuesto: 2 }, 'hora', ahora)).toEqual({ para: '2026-11-18T14:00:00.000Z', pospuesto: 3 });
  });
  test('sin pospuesto cuenta desde 0; una opción que no existe, null', () => {
    expect(posponer({ ...rec, pospuesto: undefined }, 'tres', ahora)?.pospuesto).toBe(1);
    expect(posponer(rec, 'nunca', ahora)).toBeNull();
  });
  test('también con un instante elegido a mano', () => {
    expect(posponer(rec, { para: '2026-12-01T12:00:00.000Z' }, ahora)).toEqual({ para: '2026-12-01T12:00:00.000Z', pospuesto: 1 });
  });
});

describe('estadoRecordatorio', () => {
  const ahora = cl('2026-11-18', '10:00');
  const r = para => ({ id: 1, persona_id: 'p1', para: iso(para), pospuesto: 0, hecho_en: null });
  test('hecho si tiene hecho_en', () => {
    expect(estadoRecordatorio({ ...r(cl('2026-11-10')), hecho_en: '2026-11-11T12:00:00Z' }, ahora)).toBe('hecho');
  });
  test('vencido si era para un día anterior (en Chile)', () => {
    expect(estadoRecordatorio(r(cl('2026-11-17', '23:59')), ahora)).toBe('vencido');
  });
  test('hoy si es para hoy, antes o después de esta hora', () => {
    expect(estadoRecordatorio(r(cl('2026-11-18', '09:00')), ahora)).toBe('hoy');
    expect(estadoRecordatorio(r(cl('2026-11-18', '18:00')), ahora)).toBe('hoy');
  });
  test('próximo si es para mañana o después', () => {
    expect(estadoRecordatorio(r(cl('2026-11-19', '00:05')), ahora)).toBe('proximo');
  });
  test('el día lo decide Chile: las 22:00 en Chile son el día siguiente en UTC', () => {
    expect(estadoRecordatorio(r(cl('2026-11-18', '22:00')), ahora)).toBe('hoy');
  });
});

describe('contarPospuestos y los textos', () => {
  test('cuenta los sin hacer que se pospusieron al menos una vez', () => {
    expect(contarPospuestos([
      { id: 1, para: 'x', pospuesto: 0 }, { id: 2, para: 'x', pospuesto: 1 }, { id: 3, para: 'x', pospuesto: 4 },
      { id: 4, para: 'x', pospuesto: 2, hecho_en: '2026-11-18T12:00:00Z' }])).toBe(2);
    expect(contarPospuestos([])).toBe(0);
  });
  test('pospuestoTxt: "pospuesto 1 vez", "pospuesto 3 veces"; sin posponer, nada', () => {
    expect(pospuestoTxt(0)).toBe('');
    expect(pospuestoTxt(1)).toBe('pospuesto 1 vez');
    expect(pospuestoTxt(3)).toBe('pospuesto 3 veces');
  });
  test('pospuestosTxt: el chip de Mi día', () => {
    expect(pospuestosTxt(1)).toBe('1 pospuesto');
    expect(pospuestosTxt(4)).toBe('4 pospuestos');
  });
  test('cuandoRecordatorio: hoy, mañana, ayer, el día de la semana o la fecha, con la hora de Chile', () => {
    const ahora = cl('2026-11-18', '10:00');
    expect(cuandoRecordatorio(iso(cl('2026-11-18', '18:00')), ahora)).toBe('hoy 18:00');
    expect(cuandoRecordatorio(iso(cl('2026-11-19', '09:00')), ahora)).toBe('mañana 9:00');
    expect(cuandoRecordatorio(iso(cl('2026-11-17', '09:30')), ahora)).toBe('ayer 9:30');
    expect(cuandoRecordatorio(iso(cl('2026-11-23', '09:00')), ahora)).toBe('el lunes 9:00');
    expect(cuandoRecordatorio(iso(cl('2026-12-02', '09:00')), ahora)).toBe('el 2 dic 9:00');
    expect(cuandoRecordatorio(iso(cl('2026-11-10', '09:00')), ahora)).toBe('el 10 nov 9:00');
  });
});

describe('elegir fecha y hora', () => {
  test('camposDe: la fecha y la hora de Chile para los campos', () => {
    expect(camposDe('2026-11-19T12:00:00.000Z')).toEqual({ fecha: '2026-11-19', hora: '09:00' });
  });
  test('instanteDeCampos: de los campos al instante (en Chile)', () => {
    expect(instanteDeCampos('2026-11-19', '09:00')).toBe('2026-11-19T12:00:00.000Z');
    expect(instanteDeCampos('2026-07-01', '18:30')).toBe('2026-07-01T22:30:00.000Z');
  });
  test('sin hora, a las 9:00; sin fecha o con algo que no es fecha, null', () => {
    expect(instanteDeCampos('2026-11-19', '')).toBe('2026-11-19T12:00:00.000Z');
    expect(instanteDeCampos('', '09:00')).toBeNull();
    expect(instanteDeCampos('19-11-2026', '09:00')).toBeNull();
    expect(instanteDeCampos('2026-11-19', '25:00')).toBeNull();
  });
});

describe('los de una ficha', () => {
  const lista = [
    { id: 1, persona_id: 'p1', para: '2026-11-20T12:00:00Z', pospuesto: 0 },
    { id: 2, persona_id: 'p1', para: '2026-11-19T12:00:00Z', pospuesto: 0 },
    { id: 3, persona_id: 'p1', para: '2026-11-18T12:00:00Z', pospuesto: 0, hecho_en: '2026-11-18T13:00:00Z' },
    { id: 4, campana_id: 'c1', para: '2026-11-19T12:00:00Z', pospuesto: 0 },
    { id: 5, propuesta_id: 7, para: '2026-11-19T12:00:00Z', pospuesto: 0 },
  ];
  test('recordatoriosDe: los sin hacer de esa ficha, del más cercano al más lejano', () => {
    expect(recordatoriosDe(lista, { tipo: 'persona', id: 'p1' }).map(r => r.id)).toEqual([2, 1]);
    expect(recordatoriosDe(lista, { tipo: 'campana', id: 'c1' }).map(r => r.id)).toEqual([4]);
    expect(recordatoriosDe(lista, { tipo: 'propuesta', id: '7' }).map(r => r.id)).toEqual([5]);
    expect(recordatoriosDe(lista, { tipo: 'persona', id: 'p1', ids: ['p9', 'p1'] }).map(r => r.id)).toEqual([2, 1]);
  });
  test('con los ids de un creador fundido, también los de sus otras filas', () => {
    expect(recordatoriosDe(lista, { tipo: 'persona', id: 'p9', ids: ['p9', 'p1'] }).map(r => r.id)).toEqual([2, 1]);
  });
  test('fichaDe: de qué es cada recordatorio', () => {
    expect(fichaDe(lista[0])).toEqual({ tipo: 'persona', id: 'p1' });
    expect(fichaDe(lista[3])).toEqual({ tipo: 'campana', id: 'c1' });
    expect(fichaDe(lista[4])).toEqual({ tipo: 'propuesta', id: 7 });
  });
  test('sinHacer y TEXTO_MAX', () => {
    expect(sinHacer(lista).map(r => r.id)).toEqual([1, 2, 4, 5]);
    expect(TEXTO_MAX).toBe(280);
  });
});

describe('el historial de Deshacer', () => {
  test('nombra el recordatorio por su texto o por su ficha', () => {
    expect(queRecordatorio('crear', { texto: 'Escribirle' })).toBe('recordatorio «Escribirle» creado');
    expect(queRecordatorio('posponer', { texto: null }, '@sint_1')).toBe('recordatorio sobre @sint_1 pospuesto');
    expect(queRecordatorio('hecho', { texto: '  ' })).toBe('recordatorio marcado como hecho');
  });
});

describe('la tecla H', () => {
  const t = (key, o = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...o });
  const libre = { enCampo: false, conDialogo: false };
  test('H o h, fuera de un campo y sin un diálogo abierto', () => {
    expect(esTeclaRecordar(t('h'), libre)).toBe(true);
    expect(esTeclaRecordar(t('H', { shiftKey: true }), libre)).toBe(true);
  });
  test('no mientras escribes, con un diálogo abierto o con Ctrl, ⌘ o Alt', () => {
    expect(esTeclaRecordar(t('h'), { enCampo: true, conDialogo: false })).toBe(false);
    expect(esTeclaRecordar(t('h'), { enCampo: false, conDialogo: true })).toBe(false);
    expect(esTeclaRecordar(t('h', { ctrlKey: true }), libre)).toBe(false);
    expect(esTeclaRecordar(t('h', { metaKey: true }), libre)).toBe(false);
    expect(esTeclaRecordar(t('h', { altKey: true }), libre)).toBe(false);
    expect(esTeclaRecordar(t('j'), libre)).toBe(false);
  });
});

describe('diaCorto', () => {
  test('el día de la semana, el número y el mes, en Chile', () => {
    expect(diaCorto('2026-11-19T12:00:00.000Z')).toBe('jue 19 nov');
    expect(diaCorto('2026-11-23T12:00:00.000Z')).toBe('lun 23 nov');
    expect(diaCorto('2026-11-19T02:30:00.000Z')).toBe('mié 18 nov');
  });
});
