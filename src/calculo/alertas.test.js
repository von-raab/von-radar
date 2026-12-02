// alertasDe (S32): qué vence, qué quedó sin cerrar y qué paso manual quedó sin hacer. Fechas límite, fines
// de semana que cuentan como días, y todo en la fecha local de Chile (hoyISO ya la entrega así: acá llega
// como texto y se compara como texto).
import { describe, test, expect } from 'vitest';
import { alertasDe, resumenAlertas, diasEntre, enDias, estaCerrada, DIAS_AVISO, TIPO_ALERTA_LBL, avisoPasos, sinAlertasTxt,
  queTareaHecha, MOTIVO_TAREA_CAMBIADA, ofreceCerrar } from './alertas.js';

const HOY = '2026-10-29';   // jueves
const camp = (id, desde, hasta, extra = {}) => ({ id, nombre: `Campaña ${id}`, tipo: 'campana', desde, hasta, piezas: null, ...extra });
const paso = (id, campana_id, vence, hecho_at = null) => ({ id, campana_id, paso: `Paso ${id}`, vence, hecho_at });
const tipos = l => l.map(a => a.tipo);

describe('diasEntre y enDias', () => {
  test('cuenta días de calendario, cruzando el mes y el cambio de hora de Chile (septiembre y abril)', () => {
    expect(diasEntre('2026-10-29', '2026-11-01')).toBe(3);
    expect(diasEntre('2026-10-29', '2026-10-28')).toBe(-1);
    expect(diasEntre('2026-09-05', '2026-09-07')).toBe(2);   // el domingo 6 cambia la hora en Chile
    expect(diasEntre('2026-04-04', '2026-04-06')).toBe(2);
    expect(diasEntre('2026-12-31', '2027-01-01')).toBe(1);
  });
  test('lo dice en español', () => {
    expect([0, 1, 2, -1, -4].map(enDias)).toEqual(['hoy', 'mañana', 'en 2 días', 'ayer', 'hace 4 días']);
  });
});

describe('campañas que empiezan o terminan pronto', () => {
  test('avisa hasta 3 días antes, inclusive; a los 4 no', () => {
    const L = [camp('a', '2026-10-01', '2026-11-01'), camp('b', '2026-10-01', '2026-11-02'),
      camp('c', '2026-11-01', '2026-11-20'), camp('d', '2026-11-02', '2026-11-20')];
    const al = alertasDe({ campanas: L, hoy: HOY });
    expect(al.map(a => [a.tipo, a.campanaId, a.dias])).toEqual([['termina', 'a', 3], ['empieza', 'c', 3]]);
    expect(DIAS_AVISO).toBe(3);
  });
  test('los fines de semana cuentan: el jueves avisa lo que termina el domingo', () => {
    const al = alertasDe({ campanas: [camp('a', '2026-10-01', '2026-11-01')], hoy: HOY });   // domingo 1
    expect(al[0].texto).toBe('Campaña a termina en 3 días');
  });
  test('empieza hoy y termina hoy', () => {
    const al = alertasDe({ campanas: [camp('a', HOY, HOY)], hoy: HOY });
    expect(al.map(a => a.texto)).toEqual(['Campaña a termina hoy', 'Campaña a empieza hoy']);
  });
  test('mañana', () => {
    const al = alertasDe({ campanas: [camp('a', '2026-10-01', '2026-10-30')], hoy: HOY });
    expect(al[0].texto).toBe('Campaña a termina mañana');
  });
  test('una campaña en curso y lejos de sus fechas no avisa; sin fechas tampoco; los pools nunca', () => {
    expect(alertasDe({ campanas: [camp('a', '2026-10-01', '2026-12-01')], hoy: HOY })).toEqual([]);
    expect(alertasDe({ campanas: [camp('a', null, null)], hoy: HOY })).toEqual([]);
    expect(alertasDe({ campanas: [camp('p', HOY, HOY, { tipo: 'pool_scouting' })], hoy: HOY })).toEqual([]);
  });
});

describe('campañas vencidas sin cerrar', () => {
  test('terminó ayer y no tiene resultados: alerta; con resultados cargados o cerrada a mano, no', () => {
    const L = [camp('a', '2026-10-01', '2026-10-28'), camp('b', '2026-10-01', '2026-10-28', { piezas: 12 }),
      camp('c', '2026-10-01', '2026-10-28', { cerrada: true })];
    const al = alertasDe({ campanas: L, hoy: HOY });
    expect(al).toHaveLength(1);
    expect(al[0]).toMatchObject({ tipo: 'vencida', campanaId: 'a', dias: -1 });
    expect(al[0].texto).toBe('Campaña a terminó ayer y sigue sin cerrar');
    expect(estaCerrada({ id: 'x', piezas: 0 })).toBe(true);
    expect(estaCerrada({ id: 'x', piezas: null })).toBe(false);
  });
  test('2026-11-18: una campaña cerrada a mano deja de alertar del todo (tampoco "termina" ni "empieza")', () => {
    const L = [camp('t', '2026-10-01', '2026-10-30', { cerrada: true }), camp('e', '2026-10-30', '2026-11-20', { cerrada: true }),
      camp('v', '2026-10-01', '2026-10-20', { cerrada: true })];
    expect(alertasDe({ campanas: L, hoy: HOY })).toEqual([]);
  });
  test('reabierta (`cerrada: false`, lo que deja Reabrir en extra) vuelve a alertar', () => {
    const al = alertasDe({ campanas: [camp('a', '2026-10-01', '2026-10-28', { cerrada: false })], hoy: HOY });
    expect(tipos(al)).toEqual(['vencida']);
  });
  test('ofreceCerrar: la alerta "sigue sin cerrar" de una campaña armada en el Radar trae "Cerrar campaña"', () => {
    const radar = camp('a', '2026-10-01', '2026-10-28', { origen: 'radar' }), importada = { ...radar, id: 'b', origen: 'base' };
    const [v] = alertasDe({ campanas: [radar], hoy: HOY });
    expect(ofreceCerrar(v, radar)).toBe(true);
    expect(ofreceCerrar({ ...v, campanaId: 'b' }, importada)).toBe(false);   // la del export se cierra con sus resultados
    expect(ofreceCerrar({ ...v, tipo: 'termina' }, radar)).toBe(false);      // todavía no termina: se cierra desde su vista
    expect(ofreceCerrar(v, undefined)).toBe(false);
  });
  test('el último día (hasta == hoy) todavía no está vencida: termina hoy', () => {
    expect(tipos(alertasDe({ campanas: [camp('a', '2026-10-01', HOY)], hoy: HOY }))).toEqual(['termina']);
  });
});

describe('pasos manuales', () => {
  const C = [camp('a', '2026-10-01', '2026-12-01')];
  test('vencido y sin marcar: alerta; vence hoy, marcado o sin fecha: no', () => {
    const P = [paso(1, 'a', '2026-10-27'), paso(2, 'a', HOY), paso(3, 'a', '2026-10-20', '2026-10-21T10:00:00Z'),
      paso(4, 'a', null)];
    const al = alertasDe({ campanas: C, pasos: P, hoy: HOY });
    expect(al).toHaveLength(1);
    expect(al[0]).toMatchObject({ tipo: 'paso', campanaId: 'a', pasoId: 1, paso: 'Paso 1', dias: -2 });
    expect(al[0].texto).toBe('"Paso 1" de Campaña a venció hace 2 días');
  });
  test('los pasos de una campaña cerrada (con resultados o cerrada a mano) ya no avisan', () => {
    const cerradas = [camp('r', '2026-09-01', '2026-10-01', { piezas: 12 }), camp('m', '2026-09-01', '2026-12-01', { cerrada: true })];
    const al = alertasDe({ campanas: [...C, ...cerradas], pasos: [paso(1, 'r', '2026-10-27'), paso(2, 'm', '2026-10-27'), paso(3, 'a', '2026-10-27')], hoy: HOY });
    expect(al.filter(a => a.tipo === 'paso').map(a => a.pasoId)).toEqual([3]);
  });
  test('un paso de una campaña que no está en la lista igual avisa, con el id como nombre', () => {
    const al = alertasDe({ campanas: C, pasos: [paso(9, 'zzz', '2026-10-01')], hoy: HOY });
    expect(al[0].nombre).toBe('zzz');
  });
});

describe('orden y resumen', () => {
  test('primero los pasos (el más atrasado primero), después vencidas, termina y empieza (la más próxima primero)', () => {
    const L = [camp('e2', '2026-11-01', '2026-11-30'), camp('e1', '2026-10-30', '2026-11-30'),
      camp('t2', '2026-10-01', '2026-10-31'), camp('t1', '2026-10-01', '2026-10-29'),
      camp('v', '2026-09-01', '2026-10-20')];
    const P = [paso(1, 'v', '2026-10-25'), paso(2, 't2', '2026-10-10')];
    const al = alertasDe({ campanas: L, pasos: P, hoy: HOY });
    expect(al.map(a => [a.tipo, a.campanaId])).toEqual([
      ['paso', 't2'], ['paso', 'v'], ['vencida', 'v'], ['termina', 't1'], ['termina', 't2'], ['empieza', 'e1'], ['empieza', 'e2'],
    ]);
    const r = resumenAlertas(al);
    expect(r.n).toBe(7);
    expect(r.principal).toBe(al[0]);
    expect(r.cuantas).toBe('7 alertas');
  });
  test('sin alertas y con una', () => {
    expect(resumenAlertas([])).toEqual({ n: 0, principal: null, cuantas: '0 alertas' });
    expect(resumenAlertas(alertasDe({ campanas: [camp('a', HOY, '2026-12-01')], hoy: HOY })).cuantas).toBe('1 alerta');
  });
  test('no cambia lo que recibe y cada tipo tiene su etiqueta', () => {
    const L = [camp('a', HOY, HOY)];
    const copia = JSON.parse(JSON.stringify(L));
    alertasDe({ campanas: L, hoy: HOY });
    expect(L).toEqual(copia);
    for (const t of ['paso', 'vencida', 'termina', 'empieza']) expect(TIPO_ALERTA_LBL[t]).toBeTruthy();
  });
});

describe('lo que dice el banner sobre las tareas manuales', () => {
  test('leídas: sin aviso, y "sin alertas" puede decir que no hay pasos atrasados', () => {
    expect(avisoPasos('ok')).toBeNull();
    expect(sinAlertasTxt('ok')).toBe('Sin alertas: nada vence en los próximos 3 días y no hay pasos manuales atrasados.');
  });
  test('si la lectura falló, lo dice (y no promete que no hay pasos atrasados)', () => {
    expect(avisoPasos('error')).toBe('No se pudieron leer las tareas manuales.');
    expect(sinAlertasTxt('error')).not.toMatch(/pasos manuales atrasados/);
  });
  test('mientras se leen, tampoco promete nada', () => {
    expect(avisoPasos('leyendo')).toBe('Leyendo las tareas manuales…');
    expect(avisoPasos('sin-leer')).toBe('Leyendo las tareas manuales…');
    expect(sinAlertasTxt('sin-leer')).toBe('Sin alertas de fechas: nada vence en los próximos 3 días.');
  });
});

describe('S68: las campañas archivadas no avisan', () => {
  test('ni por fechas ni por sus pasos vencidos', () => {
    const L = [camp('a', '2026-10-01', '2026-10-30', { archivada_en: '2026-10-20T10:00:00Z' }),
      camp('b', '2026-10-01', '2026-10-20', { archivada_en: '2026-10-21T10:00:00Z' })];
    const pasos = [paso(1, 'a', '2026-10-20'), paso(2, 'b', '2026-10-10')];
    expect(alertasDe({ campanas: L, pasos, hoy: HOY })).toEqual([]);
  });
});

// 2026-11-17: el nombre de "Marcar como hecha" en el historial de Deshacer, el mismo desde el banner y desde la campaña
describe('queTareaHecha', () => {
  test('la tarea entre comillas; sin texto, "sin nombre"', () => {
    expect(queTareaHecha('Despachar los productos')).toBe('tarea «Despachar los productos» marcada como hecha');
    expect(queTareaHecha('')).toBe('tarea «sin nombre» marcada como hecha');
    expect(queTareaHecha(null)).toBe('tarea «sin nombre» marcada como hecha');
  });
  test('el motivo cuando otro la cambió después dice qué queda', () => {
    expect(MOTIVO_TAREA_CAMBIADA).toBe('Alguien la cambió después: queda como esa persona la dejó.');
  });
});
