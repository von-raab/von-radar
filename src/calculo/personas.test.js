// Personas: tramos y la fusión de plantillas de una misma persona. Las personas de acá son
// inventadas (usuarios "ana", "beto"…, correos de ejemplo.cl): ningún dato sale de la base.
import { describe, test, expect } from 'vitest';
import { normU0, tramoDe, rangoTramo, rangoDeTramos, TRAMO_ORDEN, TRAMO_LBL, TIER, EDADES, fundirPersonas, agruparPersonas,
  erDudosoDe, personaDeCuenta, fundirHist } from './personas.js';

describe('normU0', () => {
  test('deja el usuario en minúsculas, sin @ adelante, sin / al final y sin espacios', () => {
    expect(normU0('  @@Ana.Prueba/ ')).toBe('ana.prueba');
    expect(normU0('beto//')).toBe('beto');
  });
  test('sin usuario da texto vacío', () => {
    expect(normU0(null)).toBe('');
    expect(normU0(undefined)).toBe('');
  });
});

describe('tramoDe', () => {
  test('corta en 10 mil, 100 mil y un millón de seguidores', () => {
    expect([9999, 10000, 99999, 100000, 999999, 1e6].map(tramoDe))
      .toEqual(['Nano', 'Micro', 'Micro', 'Macro', 'Macro', 'Celebrity']);
  });
  test('sin seguidores es Nano', () => {
    expect([0, null, undefined].map(tramoDe)).toEqual(['Nano', 'Nano', 'Nano']);
  });
});

describe('las constantes de tramo', () => {
  test('TRAMO_ORDEN va de menor a mayor, en el mismo orden que los cortes', () => {
    expect([1, 1e4, 1e5, 1e6].map(tramoDe)).toEqual(TRAMO_ORDEN);
  });
  test('cada tramo tiene su nombre de agencia y su color de carta', () => {
    expect(TRAMO_ORDEN.map(t => TRAMO_LBL[t]))
      .toEqual(['Nano-influencer', 'Micro-influencer', 'Macro-influencer', 'Celebrity']);
    expect(TRAMO_ORDEN.map(t => TIER[t])).toEqual(['bronce', 'plata', 'oro', 'elite']);
  });
});

// Dos plantillas medidas de la misma persona: Instagram con 30 mil y TikTok con 10 mil.
const insta = () => ({
  id: 'a1', u: 'ana', sc: 0, seg: 30000, er: 0.04, likes: 1000, coms: 50, score: 0.8, muj: 0.6,
  er_decl: 0, foto: 'foto-a', activado: 1,
  cuentas: [{ red: 'INSTA', u: 'ana', seg: 30000 }],
  edades: [0, 0.5, 0.5, 0, 0, 0],
  paises: [['CL', 0.8], ['AR', 0.2]],
  ciudades: [['Santiago', 1]],
  hist: [{ c: 'camp1', act: 1, pub: 2, imp: 100, emv: 10, redes: ['INSTA'] }],
  marcas: [{ marca: 'M1', piezas: 1, emv: 5, ultima: '2026-01-01' }],
  clientes: ['C1'],
  top_posts: [{ impresiones: 10 }, { impresiones: 30 }],
  contacto: { email: 'a@ejemplo.cl', comuna: 'Comuna A' },
});
const tiktok = () => ({
  id: 'b1', u: '@Ana/', sc: 0, seg: 10000, er: 0.08, likes: 200, coms: 10, score: 0.4, muj: 0.2,
  er_decl: 1, nom: 'Ana Prueba', invitada: 1,
  cuentas: [{ red: 'TIK_TOK', u: 'ana', seg: 10000 }],
  edades: [1, 0, 0, 0, 0, 0],
  paises: [['CL', 0.4], ['PE', 0.6]],
  hist: [{ c: 'camp1', act: 0, pub: 1, imp: 50, emv: 5, redes: ['TIK_TOK'] }, { c: 'camp2', act: 1 }],
  marcas: [{ marca: 'M1', piezas: 2, emv: 7, ultima: '2026-03-01' }],
  clientes: ['C1', 'C2'],
  top_posts: [{ impresiones: 20 }],
  contacto: { email: 'b@ejemplo.cl', telefono: '+56 9 0000 0000' },
});

describe('fundirPersonas', () => {
  test('la foto es la de la medida con más seguidores, aunque llegue segunda', () => {
    const p = fundirPersonas([tiktok(), insta()]);
    expect(p.id).toBe('a1');
    expect(p.ids).toEqual(['a1', 'b1']);
    expect(p.foto).toBe('foto-a');
    expect(p.fundida).toBe(2);
  });

  test('suma los seguidores de las cuentas y recalcula el tramo con ese total', () => {
    const p = fundirPersonas([insta(), tiktok()]);
    expect(p.redes).toEqual(['INSTA', 'TIK_TOK']);
    expect(p.seg).toBe(40000);
    expect(p.tramo).toBe('Micro');
    expect(p.tramo_lbl).toBe('MICRO-INFLUENCER');
  });

  test('una misma cuenta repetida en dos plantillas cuenta una sola vez', () => {
    const otra = { ...tiktok(), cuentas: [{ red: 'INSTA', u: '@ANA', seg: 30000 }] };
    const p = fundirPersonas([insta(), otra]);
    expect(p.cuentas).toHaveLength(1);
    expect(p.seg).toBe(30000);
  });

  test('engagement, likes y audiencia se ponderan por seguidores', () => {
    const p = fundirPersonas([insta(), tiktok()]);
    expect(p.er).toBeCloseTo(0.05, 12);          // (0,04·30k + 0,08·10k) / 40k
    expect(p.likes).toBeCloseTo(800, 9);         // (1000·30k + 200·10k) / 40k
    expect(p.muj).toBeCloseTo(0.5, 12);
    expect(p.edades.map(v => +v.toFixed(4))).toEqual([0.25, 0.375, 0.375, 0, 0, 0]);
    expect(p.edad_top).toBe('18-24');            // empate 18-24 / 25-34: gana el primero
    expect(p.paises.map(([k, v]) => [k, +v.toFixed(4)])).toEqual([['CL', 0.7], ['AR', 0.15], ['PE', 0.15]]);
    expect(p.ciudades).toEqual([['Santiago', 1]]);
  });

  test('el engagement declarado solo queda si todas lo declaran', () => {
    expect(fundirPersonas([insta(), tiktok()]).er_decl).toBe(0);
    expect(fundirPersonas([{ ...insta(), er_decl: 1 }, tiktok()]).er_decl).toBe(1);
  });

  test('una ficha de scouting aporta cuentas y seguidores, pero no métricas', () => {
    const ficha = { id: 'c1', u: 'ana', sc: 1, seg: 500000, er: 0.5, muj: 0.9,
      cuentas: [{ red: 'YOUTUBE', u: 'ana', seg: 500000 }] };
    const p = fundirPersonas([ficha, insta()]);
    expect(p.id).toBe('a1');
    expect(p.sc).toBe(0);
    expect(p.seg).toBe(530000);
    expect(p.tramo).toBe('Macro');
    expect(p.er).toBeCloseTo(0.04, 12);
    expect(p.muj).toBeCloseTo(0.6, 12);
    expect(p.er_dudoso).toBe(0);
  });

  test('seg_med son los seguidores de las cuentas de donde salen likes y comentarios, sin la ficha', () => {
    const ficha = { id: 'c1', u: 'ana', sc: 1, seg: 500000, er: 0.5, cuentas: [{ red: 'YOUTUBE', u: 'ana', seg: 500000 }] };
    expect(fundirPersonas([ficha, insta()]).seg_med).toBe(30000);
    expect(fundirPersonas([insta(), tiktok()]).seg_med).toBe(40000);
  });

  test('si todas son fichas de scouting, las métricas salen de todas', () => {
    const a = { id: 'a', u: 'beto', sc: 1, seg: 10000, er: 0.02, cuentas: [{ red: 'INSTA', u: 'beto', seg: 10000 }] };
    const b = { id: 'b', u: 'beto', sc: 1, seg: 30000, er: 0.06, cuentas: [{ red: 'TIK_TOK', u: 'beto', seg: 30000 }] };
    const p = fundirPersonas([a, b]);
    expect(p.sc).toBe(1);
    expect(p.er).toBeCloseTo(0.05, 12);
  });

  test('una plantilla medida con engagement sobre 25 % deja a la persona a revisar', () => {
    expect(fundirPersonas([insta(), { ...tiktok(), er: 0.3 }]).er_dudoso).toBe(1);
    expect(fundirPersonas([insta(), { ...tiktok(), er: 0.25 }]).er_dudoso).toBe(0);
  });

  test('dos campañas con el mismo nombre pero distinto id (`cid`) no se juntan; la misma campaña sí', () => {
    const a = { ...insta(), hist: [{ cid: 'n1', c: 'Navidad', act: 1, pub: 1 }, { cid: 'n2', c: 'Navidad', act: 0, pub: 2 }] };
    const b = { ...tiktok(), hist: [{ cid: 'n1', c: 'Navidad', act: 0, pub: 3 }] };
    const p = fundirPersonas([a, b]);
    expect(p.hist.map(h => [h.cid, h.pub])).toEqual([['n1', 4], ['n2', 2]]);
  });

  test('junta el historial de campañas por código, y las marcas por nombre', () => {
    const p = fundirPersonas([insta(), tiktok()]);
    expect(p.hist).toEqual([
      { c: 'camp1', act: 1, pub: 3, imp: 150, emv: 15, redes: ['INSTA', 'TIK_TOK'] },
      { c: 'camp2', act: 1, redes: [] },
    ]);
    expect(p.n_camp).toBe(2);
    expect(p.marcas).toEqual([{ marca: 'M1', piezas: 3, emv: 12, ultima: '2026-03-01' }]);
    expect(p.clientes).toEqual(['C1', 'C2']);
    expect(p.top_posts.map(x => x.impresiones)).toEqual([30, 20, 10]);
  });

  test('en el contacto manda la base; lo que falta se completa con las otras', () => {
    const p = fundirPersonas([insta(), tiktok()]);
    expect(p.contacto).toEqual({ email: 'a@ejemplo.cl', comuna: 'Comuna A', telefono: '+56 9 0000 0000' });
    expect(p.nom).toBe('Ana Prueba');
    expect(p.activado).toBe(1);
    expect(p.invitada).toBe(1);
  });

  test('S63 (H-bug 5): no corta las piezas; las del Radar (`origen: radar`, sin impresiones) no se pierden', () => {
    const delExport = n => Array.from({ length: n }, (_, i) => ({ impresiones: 1000 + i, cid: 'k1' }));
    const delRadar = [{ origen: 'radar', cid: 'k1', link: 'https://ejemplo.cl/p/1' },
      { origen: 'radar', cid: 'k1', link: 'https://ejemplo.cl/p/2' }];
    const p = fundirPersonas([{ ...insta(), top_posts: delExport(6) }, { ...tiktok(), top_posts: [...delExport(5), ...delRadar] }]);
    expect(p.top_posts).toHaveLength(13);
    expect(p.top_posts.filter(t => t.origen === 'radar')).toHaveLength(2);
    // siguen ordenadas por impresiones: las del Radar, sin impresiones, al final
    expect(p.top_posts[0].impresiones).toBe(1005);
    expect(p.top_posts.slice(-2).every(t => t.origen === 'radar')).toBe(true);
  });

  test('un engagement de 100 % o más no entra en el promedio, y la persona queda a revisar (er-imposible-a-revisar)', () => {
    const p = fundirPersonas([insta(), { ...tiktok(), er: 30.75 }]);
    expect(p.er).toBeCloseTo(0.04, 12);          // solo Instagram: el 3.075 % de TikTok no se promedia
    expect(p.er_dudoso).toBe(1);
    // con un tope de Ajustes más alto que 100 %, igual queda a revisar
    expect(fundirPersonas([insta(), { ...tiktok(), er: 2.23 }], 5).er_dudoso).toBe(1);
    // si todas son imposibles, no hay engagement que mostrar
    expect(fundirPersonas([{ ...insta(), er: 1 }, { ...tiktok(), er: 2.23 }]).er).toBeNull();
  });

  test('S63 (H-bug 15): el tope de engagement dudoso es el que llega por parámetro (CFG.er_tope)', () => {
    const viral = () => [insta(), { ...tiktok(), er: 0.3 }];
    expect(fundirPersonas(viral(), 0.5).er_dudoso).toBe(0);
    expect(fundirPersonas(viral(), 0.2).er_dudoso).toBe(1);
    expect(fundirPersonas([insta(), { ...tiktok(), er: 0.22 }], 0.2).er_dudoso).toBe(1);
    // sin tope, el de siempre: 25 %
    expect(fundirPersonas(viral()).er_dudoso).toBe(1);
  });

  test('no toca las plantillas que recibe', () => {
    const a = insta(), b = tiktok();
    fundirPersonas([a, b]);
    expect(a).toEqual(insta());
    expect(b).toEqual(tiktok());
  });
});

test('EDADES son los seis rangos de la audiencia, de menor a mayor', () => {
  expect(EDADES).toEqual(['13-17', '18-24', '25-34', '35-44', '45-64', '65+']);
});

// C3 (v5.1, S108): el id de un creador fundido no depende de los seguidores. Si dependiera, un import que da vuelta las
// cifras le cambiaría el id y lo guardado con el de antes (notas, favorito, recordatorios, etiquetas) quedaría colgando.
describe('C3: el id de una fundida es estable', () => {
  const cuenta = (id, red, seg, extra = {}) => ({ id, u: 'creadora_sintetica', sc: 0, seg, er: 0.03, foto: `foto-${id}`,
    cuentas: [{ red, u: 'creadora_sintetica', seg }], ...extra });

  test('dos imports con los seguidores cruzados dejan el mismo p.id, y p.ids trae los dos', () => {
    const antes = agruparPersonas([cuenta('ig:creadora_sintetica', 'INSTA', 50000), cuenta('tt:creadora_sintetica', 'TIK_TOK', 48000)]);
    const despues = agruparPersonas([cuenta('ig:creadora_sintetica', 'INSTA', 50000), cuenta('tt:creadora_sintetica', 'TIK_TOK', 52000)]);
    expect(antes).toHaveLength(1);
    expect(despues[0].id).toBe(antes[0].id);
    expect(antes[0].id).toBe('ig:creadora_sintetica');   // el menor id
    expect([...despues[0].ids].sort()).toEqual(['ig:creadora_sintetica', 'tt:creadora_sintetica']);
    expect(despues[0].ids[0]).toBe(despues[0].id);         // la base primero, como dice fundirHist
  });
  test('la foto y las cifras siguen saliendo de la medida con más seguidores', () => {
    const p = fundirPersonas([cuenta('ig:creadora_sintetica', 'INSTA', 50000), cuenta('tt:creadora_sintetica', 'TIK_TOK', 52000)]);
    expect(p.id).toBe('ig:creadora_sintetica');
    expect(p.foto).toBe('foto-tt:creadora_sintetica');
    expect(p.seg).toBe(102000);
  });
  test('si una es un alta manual, el id es el de esa, aunque otro id vaya antes', () => {
    const p = fundirPersonas([cuenta('ig:creadora_sintetica', 'INSTA', 50000), cuenta('man:creadora_sintetica', 'TIK_TOK', 100, { manual: 1 })]);
    expect(p.id).toBe('man:creadora_sintetica');
    expect(p.ids).toEqual(['man:creadora_sintetica', 'ig:creadora_sintetica']);
  });
  test('una de scouting con más seguidores no manda la foto: manda la medida', () => {
    const p = fundirPersonas([cuenta('tt:creadora_sintetica', 'TIK_TOK', 90000, { sc: 1 }), cuenta('ig:creadora_sintetica', 'INSTA', 5000)]);
    expect(p.id).toBe('ig:creadora_sintetica');
    expect(p.foto).toBe('foto-ig:creadora_sintetica');
  });
});

describe('fundirHist (2026-11-17: el historial de una fundida, sin volver a fundirla entera)', () => {
  test('da el mismo historial y la misma cuenta de campañas que fundirPersonas, en el orden de `ids`', () => {
    const p = fundirPersonas([tiktok(), insta()]);
    const porId = new Map([insta(), tiktok()].map(x => [x.id, x]));
    expect(fundirHist(p.ids.map(id => porId.get(id)))).toEqual({ hist: p.hist, n_camp: p.n_camp });
  });
  test('no cambia lo que recibe y sin historial queda vacío', () => {
    const a = insta(), b = { ...tiktok(), hist: undefined };
    const antes = JSON.stringify([a, b]);
    expect(fundirHist([a, b]).hist).toHaveLength(1);
    expect(JSON.stringify([a, b])).toBe(antes);
    expect(fundirHist([{ ...a, hist: undefined }, b])).toEqual({ hist: [], n_camp: 0 });
  });
});

describe('agruparPersonas', () => {
  const sola = { id: 'c1', u: 'carla', cuentas: [{ red: 'INSTA', u: 'carla' }] };
  const sinUsuario1 = { id: 'x1', u: '', cuentas: [] };
  const sinUsuario2 = { id: 'x2', u: null, cuentas: [] };

  test('junta las plantillas de un mismo usuario, aunque lo escriban distinto, y deja las demás tal cual', () => {
    const r = agruparPersonas([insta(), sola, tiktok()]);
    expect(r).toHaveLength(2);
    expect(r[0].ids).toEqual(['a1', 'b1']);
    expect(r[1]).toBe(sola);
  });
  test('el orden es el de la primera aparición de cada usuario', () => {
    expect(agruparPersonas([sola, tiktok(), insta()]).map(p => p.id)).toEqual(['c1', 'a1']);
  });
  test('S63: le pasa el tope de engagement a la fusión', () => {
    const [p] = agruparPersonas([insta(), { ...tiktok(), er: 0.3 }], 0.5);
    expect(p.er_dudoso).toBe(0);
    expect(agruparPersonas([insta(), { ...tiktok(), er: 0.3 }], 0.2)[0].er_dudoso).toBe(1);
  });
  test('sin usuario no se juntan: cada plantilla es su propia persona, por su id', () => {
    expect(agruparPersonas([sinUsuario1, sinUsuario2])).toEqual([sinUsuario1, sinUsuario2]);
  });
});

describe('erDudosoDe', () => {
  test('S63: con alguna plantilla medida sobre el tope, a revisar; las fichas de scouting no cuentan si hay medidas', () => {
    expect(erDudosoDe([insta(), { ...tiktok(), er: 0.3 }], 0.25)).toBe(1);
    expect(erDudosoDe([insta(), { ...tiktok(), er: 0.3 }], 0.35)).toBe(0);
    expect(erDudosoDe([insta(), { ...tiktok(), sc: 1, er: 0.9 }], 0.25)).toBe(0);
    expect(erDudosoDe([{ ...insta(), sc: 1, er: 0.9 }, { ...tiktok(), sc: 1 }], 0.25)).toBe(1);
  });
});

describe('rangoTramo', () => {
  test('cada tramo cubre justo los seguidores que tramoDe le asigna', () => {
    for (const t of TRAMO_ORDEN) {
      const { desde, hasta } = rangoTramo(t);
      expect(tramoDe(desde)).toBe(t);
      if (desde > 0) expect(tramoDe(desde - 1)).not.toBe(t);
      if (hasta === null) expect(tramoDe(desde * 50)).toBe(t);
      else { expect(tramoDe(hasta)).toBe(t); expect(tramoDe(hasta + 1)).not.toBe(t); }
    }
  });
  test('los cortes son los de la planilla: 10 mil, 100 mil y un millón', () => {
    expect(rangoTramo('Nano')).toEqual({ desde: 0, hasta: 9999 });
    expect(rangoTramo('Micro')).toEqual({ desde: 10000, hasta: 99999 });
    expect(rangoTramo('Macro')).toEqual({ desde: 100000, hasta: 999999 });
    expect(rangoTramo('Celebrity')).toEqual({ desde: 1000000, hasta: null });
  });
});

// 2026-11-17: en B la categoría de Creadores es solo el rango de seguidores (los atajos Nano, Micro, Macro y Celebrity).
// Un tramo que llega de otro lado (un filtro guardado de antes, el inventario de Estadística) se vuelve su rango.
describe('rangoDeTramos', () => {
  test('un tramo da su mismo rango', () => {
    for (const t of TRAMO_ORDEN) expect(rangoDeTramos([t])).toEqual(rangoTramo(t));
  });
  test('varios tramos seguidos dan el rango que los cubre, en cualquier orden', () => {
    expect(rangoDeTramos(['Macro', 'Micro'])).toEqual({ desde: 10000, hasta: 999999 });
    expect(rangoDeTramos(new Set(['Celebrity', 'Macro']))).toEqual({ desde: 100000, hasta: null });
  });
  test('tramos salteados dan el rango de punta a punta (incluye los del medio)', () => {
    expect(rangoDeTramos(['Nano', 'Macro'])).toEqual({ desde: 0, hasta: 999999 });
  });
  test('sin tramos conocidos no hay rango', () => {
    expect(rangoDeTramos([])).toBeNull();
    expect(rangoDeTramos(['Giga'])).toBeNull();
  });
});

// Revisión de código 2026-11-16, #3: en un creador fundido (Instagram en la plantilla m1, TikTok en m2, base m1) las
// cuentas de las dos plantillas quedan en `p.cuentas`, pero el id de la persona es el de la base. Lo que se guarda de una
// cuenta (la audiencia manual, la corrección del usuario) va a la fila de esa cuenta, no a la de la base.
describe('personaDeCuenta', () => {
  const m1 = { id: 'm1', u: 'ana', seg: 150000, cuentas: [{ red: 'INSTA', u: 'ana', seg: 150000, persona_id: 'm1' }] };
  const m2 = { id: 'm2', u: 'Ana', seg: 900000, cuentas: [{ red: 'TIK_TOK', u: 'ana', seg: 900000, persona_id: 'm2' }] };
  test('en un fundido, cada cuenta es de su plantilla aunque la persona tenga el id de la base', () => {
    const [p] = agruparPersonas([m1, m2]);
    expect(p.id).toBe('m1');   // el menor id (C3, S108), aunque TikTok tenga más seguidores
    expect(personaDeCuenta(p, p.cuentas.find(c => c.red === 'INSTA'))).toBe('m1');
    expect(personaDeCuenta(p, p.cuentas.find(c => c.red === 'TIK_TOK'))).toBe('m2');
  });
  test('una cuenta sin persona_id (recién agregada en memoria, un alta) es de la persona misma', () => {
    expect(personaDeCuenta({ id: 'man:ana' }, { red: 'INSTA', u: 'ana' })).toBe('man:ana');
    expect(personaDeCuenta({ id: 'man:ana' }, undefined)).toBe('man:ana');
  });
});
