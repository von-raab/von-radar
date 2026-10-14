import { describe, test, expect } from 'vitest';
import { normU0, fundirPersonas, agruparPersonas } from '../fusion.js';

describe('normU0', () => {
  test('quita arrobas, barras finales, espacios y mayúsculas', () => {
    expect(normU0('  @Ana.Perez/ ')).toBe('ana.perez');
  });

  test('null y undefined quedan en cadena vacía', () => {
    expect(normU0(null)).toBe('');
    expect(normU0(undefined)).toBe('');
  });
});

/* Dos cuentas de la misma persona, una medida y otra solo ficha de scouting. */
const dosCuentas = () => [
  { id: 'IG:1', u: 'ana', nom: 'Ana', sc: 1, seg: 1000, er: 0.10,
    cuentas: [{ red: 'INSTA', u: 'ana', link: 'https://instagram.com/ana', seg: 1000, er: 0.10 }],
    contacto: { origen: 'ficha', email: 'ana@ejemplo.cl' } },
  { id: 'TT:2', u: '@Ana', nom: 'Ana P', seg: 3000, er: 0.02, likes: 50,
    cuentas: [{ red: 'TIK_TOK', u: 'ana', link: 'https://tiktok.com/@ana', seg: 3000, er: 0.02 }],
    contacto: { origen: 'medido', telefono: '+56900000000' },
    hist: [{ c: 'Campaña A', act: 1, pub: 2, imp: 100, emv: 10, redes: ['TIK_TOK'] }] },
];

describe('fundirPersonas', () => {
  test('junta las cuentas de las dos plantillas y suma los seguidores', () => {
    const p = fundirPersonas(dosCuentas());
    expect(p.cuentas.map(c => c.red).sort()).toEqual(['INSTA', 'TIK_TOK']);
    expect(p.seg).toBe(4000);
    expect(p.fundida).toBe(2);
  });

  test('la plantilla medida manda: su id es el de la persona fundida', () => {
    const p = fundirPersonas(dosCuentas());
    expect(p.id).toBe('TT:2');
    expect(p.sc).toBe(0);
  });

  test('el engagement se pondera por seguidores y sale solo de las medidas', () => {
    const p = fundirPersonas(dosCuentas());
    expect(p.er).toBeCloseTo(0.02, 10);
  });

  test('no repite una cuenta que viene en las dos plantillas', () => {
    const g = dosCuentas();
    g[0].cuentas.push({ red: 'TIK_TOK', u: '@ana/', seg: 3000, er: 0.02 });
    expect(fundirPersonas(g).cuentas).toHaveLength(2);
  });

  test('suma la participación repetida en una misma campaña', () => {
    const g = dosCuentas();
    g[0].hist = [{ c: 'Campaña A', act: 0, pub: 1, imp: 50, emv: 5, redes: ['INSTA'] }];
    const [h] = fundirPersonas(g).hist;
    expect(h).toMatchObject({ c: 'Campaña A', act: 1, pub: 3, imp: 150, emv: 15 });
    expect(h.redes.sort()).toEqual(['INSTA', 'TIK_TOK']);
  });

  test('el contacto de la plantilla que manda pisa al de la otra', () => {
    const p = fundirPersonas(dosCuentas());
    expect(p.contacto).toEqual({ origen: 'medido', email: 'ana@ejemplo.cl',
                                 telefono: '+56900000000' });
  });
});

describe('agruparPersonas', () => {
  test('deja una sola persona por usuario y conserva el orden del JSON', () => {
    const g = dosCuentas();
    const otra = { id: 'IG:9', u: 'beto', nom: 'Beto', sc: 1, seg: 10,
                   cuentas: [{ red: 'INSTA', u: 'beto', seg: 10 }], contacto: {} };
    const out = agruparPersonas([g[0], otra, g[1]]);
    expect(out.map(p => normU0(p.u))).toEqual(['ana', 'beto']);
    expect(out[0].fundida).toBe(2);
  });

  test('una persona sin usuario no se mezcla con otra sin usuario', () => {
    const base = u => ({ id: 'IG:' + u, u: '', nom: 'x', sc: 1, seg: 1,
                         cuentas: [{ red: 'INSTA', u, seg: 1 }], contacto: {} });
    expect(agruparPersonas([base('a'), base('b')])).toHaveLength(2);
  });
});
