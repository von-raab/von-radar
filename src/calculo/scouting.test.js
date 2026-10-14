// La selección de la propuesta de scouting: presupuesto, piezas y canje. Creadores inventados
// con una cuenta de Instagram; con alcance de 10 % por pieza, el alcance es seg / 10.
import { describe, test, expect } from 'vitest';
import { costoDe, seleccionar, SC_TOPE, SC_TOPE_CANJE } from './scouting.js';

const cfg = { imp_seg_INSTA: 0.1, costo_creador: 0 };
// por defecto, ficha de scouting sin ficha de envío: el puntaje es exactamente el alcance
const cre = (id, seg, { tarifa, ficha = 0, sc = 1 } = {}) => ({
  id, seg, sc, ficha_envio: ficha,
  cuentas: [{ red: 'INSTA', seg }],
  contacto: tarifa ? { tarifa } : {},
});
const muchos = (n, pref, seg, extra) =>
  Array.from({ length: n }, (_, i) => cre(pref + i, seg - i, extra));

describe('costoDe', () => {
  test('es la tarifa declarada, o el costo por creador de la configuración', () => {
    expect(costoDe(cre('a', 1000, { tarifa: 30000 }), cfg)).toBe(30000);
    expect(costoDe(cre('a', 1000), { ...cfg, costo_creador: 5000 })).toBe(5000);
    expect(costoDe(cre('a', 1000), cfg)).toBe(0);
    expect(costoDe({ id: 'x', cuentas: [] }, {})).toBe(0);
  });
});

describe('seleccionar sin presupuesto (canje puro)', () => {
  test('ordena por alcance y propone una lista corta; la tarifa no penaliza', () => {
    const cand = [cre('chico', 1000), cre('grande', 90000, { tarifa: 500000 }), ...muchos(14, 'm', 50000)];
    const sel = seleccionar(cand, { pres: 0, pz: 1 }, cfg);
    expect(sel).toHaveLength(SC_TOPE_CANJE);
    expect(sel[0]).toBe('grande');
    expect(sel).not.toContain('chico');
  });
  test('a igual alcance, va antes quien ya se puede despachar y quien está medido', () => {
    const cand = [cre('ficha', 10000, { ficha: 1 }), cre('medido', 10000, { sc: 0 }), cre('nada', 10500)];
    // 1.000·1,15 = 1.150 > 1.000·1,1 = 1.100 > 1.050
    expect(seleccionar(cand, { pres: 0, pz: 1 }, cfg)).toEqual(['ficha', 'medido', 'nada']);
  });
});

describe('seleccionar con presupuesto', () => {
  // alcance por peso: b 3.000/10.000 = 0,3 · c 6.000/50.000 = 0,12 · a 10.000/100.000 = 0,1
  const pagados = () => [cre('a', 100000, { tarifa: 100000 }), cre('b', 30000, { tarifa: 10000 }),
    cre('c', 60000, { tarifa: 50000 })];
  const canje = () => [cre('d', 20000), cre('e', 40000)];

  test('los que cobran entran por alcance por peso hasta el presupuesto; el canje va después', () => {
    // b (10.000) + c (50.000) = 60.000 justo; a ya no cabe
    expect(seleccionar([...canje(), ...pagados()], { pres: 60000, pz: 1 }, cfg))
      .toEqual(['b', 'c', 'e', 'd']);
  });

  test('las piezas multiplican el costo de cada uno', () => {
    // con 2 piezas: b cuesta 20.000 y c 100.000, que ya no cabe
    expect(seleccionar([...canje(), ...pagados()], { pres: 60000, pz: 2 }, cfg))
      .toEqual(['b', 'e', 'd']);
  });

  test('si uno no cabe, sigue probando con los que vienen', () => {
    const cand = [cre('caro', 500000, { tarifa: 50000 }), cre('barato', 30000, { tarifa: 10000 })];
    // caro rinde más por peso (1,0 contra 0,3) pero no cabe en 20.000
    expect(seleccionar(cand, { pres: 20000, pz: 1 }, cfg)).toEqual(['barato']);
  });

  test('el canje entra hasta su tope aunque sobre presupuesto', () => {
    const sel = seleccionar(muchos(20, 'k', 50000), { pres: 1e9, pz: 1 }, cfg);
    expect(sel).toEqual(muchos(SC_TOPE_CANJE, 'k', 50000).map(p => p.id));
  });

  test('la propuesta nunca pasa del tope, y lleno de pagados el canje ya no entra', () => {
    const cand = [...muchos(45, 'p', 90000, { tarifa: 1000 }), ...canje()];
    const sel = seleccionar(cand, { pres: 1e9, pz: 1 }, cfg);
    expect(sel).toHaveLength(SC_TOPE);
    expect(sel.every(id => id.startsWith('p'))).toBe(true);
  });

  test('con costo por creador en la configuración, nadie queda como canje', () => {
    const sel = seleccionar([cre('x', 10000), cre('y', 30000), cre('z', 20000)],
      { pres: 10000, pz: 1 }, { ...cfg, costo_creador: 5000 });
    expect(sel).toEqual(['y', 'z']);
  });
});

test('no modifica la lista de candidatos que recibe', () => {
  const cand = [cre('a', 1000), cre('b', 3000), cre('c', 2000)];
  seleccionar(cand, { pres: 0, pz: 1 }, cfg);
  expect(cand.map(p => p.id)).toEqual(['a', 'b', 'c']);
});
