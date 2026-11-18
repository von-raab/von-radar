// Las publicaciones de una campaña (S56): a qué creador va cada link, las cifras escritas a mano o por CSV,
// el ER y el EMV de cada pieza y los totales. Creadores y links sintéticos.
import { describe, test, expect } from 'vitest';
import { reconocerLink } from './links.js';
import {
  candidatosPieza, numeroCifra, leerCsv, filasImportacion, cruzarImportacion, derivadas, totalesPiezas,
  cifrasConPiezas, filaNueva, CAMPOS_CIFRA, linkGuardado, repartirExistentes, sinVer,
} from './piezas.js';

const persona = (id, u, cuentas) => ({ id, u, cuentas: cuentas.map(([red, cu, seg = 1000]) => ({ red, u: cu, seg })) });
const ANA = persona('p-ana', 'ana', [['INSTA', 'ana.ig', 20000], ['TIK_TOK', 'ana.tk', 5000]]);
const BETO = persona('p-beto', 'beto', [['TIK_TOK', 'beto', 3000]]);
const CARLA = persona('p-carla', 'carla', [['INSTA', 'carla', 8000]]);

describe('candidatosPieza', () => {
  test('con usuario en el link, el creador con esa cuenta en esa red queda elegido', () => {
    const l = reconocerLink('https://www.tiktok.com/@ana.tk/video/1');
    expect(candidatosPieza(l, [ANA, BETO, CARLA])).toEqual({ elegido: 'p-ana', candidatos: ['p-ana'], porUsuario: true });
  });
  test('el usuario de la persona también sirve', () => {
    const l = reconocerLink('https://www.tiktok.com/@beto/video/2');
    expect(candidatosPieza(l, [ANA, BETO]).elegido).toBe('p-beto');
  });
  test('Instagram sin usuario: los que tienen Instagram; con uno solo, preseleccionado', () => {
    const l = reconocerLink('https://www.instagram.com/p/X1/');
    expect(candidatosPieza(l, [ANA, BETO, CARLA])).toEqual({ elegido: null, candidatos: ['p-ana', 'p-carla'], porUsuario: false });
    expect(candidatosPieza(l, [ANA, BETO])).toEqual({ elegido: 'p-ana', candidatos: ['p-ana'], porUsuario: false });
  });
  test('si nadie tiene la red (o la red es otra), todos son candidatos', () => {
    const l = reconocerLink('https://youtu.be/abcdef1');
    expect(candidatosPieza(l, [ANA, BETO]).candidatos).toEqual(['p-ana', 'p-beto']);
    expect(candidatosPieza(reconocerLink('https://example.com/x'), [CARLA])).toMatchObject({ elegido: 'p-carla' });
  });
  test('un usuario que no está en la campaña no elige a nadie', () => {
    const l = reconocerLink('https://www.tiktok.com/@otra/video/3');
    expect(candidatosPieza(l, [ANA, BETO])).toEqual({ elegido: null, candidatos: ['p-ana', 'p-beto'], porUsuario: false });
  });
  test('sin creadores', () => {
    expect(candidatosPieza(reconocerLink('https://vm.tiktok.com/Z1/'), [])).toEqual({ elegido: null, candidatos: [], porUsuario: false });
  });
});

describe('numeroCifra', () => {
  test.each([
    ['1234', 1234], ['1.234', 1234], ['1.234.567', 1234567], ['1,234', 1234], ['1,5', 1.5], ['12.5', 12.5],
    ['1.234,5', 1234.5], ['1,234.5', 1234.5], ['12k', 12000], ['1,5K', 1500], ['2M', 2000000], [' 3 400 ', 3400],
    ['0', 0], [7, 7],
  ])('%s → %s', (t, n) => { expect(numeroCifra(t)).toBe(n); });
  test.each([[''], ['  '], [null], [undefined], ['abc'], ['-5'], ['1e9'], [NaN], [-1]])('%s → null', t => {
    expect(numeroCifra(t)).toBeNull();
  });
});

describe('leerCsv', () => {
  test('con comas, comillas, BOM y líneas en blanco', () => {
    expect(leerCsv('\uFEFFlink,likes\r\n"https://a.example/x?b=1,2",10\n\n"dice ""hola""",3\n')).toEqual([
      ['link', 'likes'], ['https://a.example/x?b=1,2', '10'], ['dice "hola"', '3']]);
  });
  test('con punto y coma (Excel en español)', () => {
    expect(leerCsv('link;likes;alcance\nhttps://a.example/1;1,5;2.000')).toEqual([
      ['link', 'likes', 'alcance'], ['https://a.example/1', '1,5', '2.000']]);
  });
  test('con tabulador (copiado de una planilla)', () => {
    expect(leerCsv('link\tlikes\nhttps://a.example/1\t4')).toEqual([['link', 'likes'], ['https://a.example/1', '4']]);
  });
  test('vacío', () => { expect(leerCsv('')).toEqual([]); });
});

describe('filasImportacion', () => {
  test('lee las columnas por nombre (también sinónimos y en otro orden) y normaliza el link', () => {
    const r = filasImportacion([
      ['Likes', 'Link', 'Views', 'Reach', 'Comments', 'Shares', 'Otra'],
      ['10', 'https://www.instagram.com/p/A1/?igsh=zz', '1.000', '800', '2', '1', 'x'],
      ['', 'https://vm.tiktok.com/ZM1', '', '', '', '', ''],
    ]);
    expect(r.errores).toEqual([]);
    expect(r.filas).toEqual([
      { fila: 2, link: 'https://www.instagram.com/p/A1/', cambios: { likes: 10, impresiones: 1000, alcance: 800, comentarios: 2, compartidos: 1 } },
      { fila: 3, link: 'https://vm.tiktok.com/ZM1/', cambios: {} },
    ]);
  });
  test('sin columna link: error de archivo', () => {
    expect(filasImportacion([['likes'], ['1']])).toEqual({ filas: [], errores: [{ fila: 1, motivo: 'Falta la columna "link".' }] });
  });
  test('una fila sin link o con una cifra que no se entiende queda en errores', () => {
    const r = filasImportacion([['link', 'likes'], ['', '3'], ['https://youtu.be/abcdef1', 'muchos']]);
    expect(r.filas).toEqual([]);
    expect(r.errores).toEqual([{ fila: 2, motivo: 'Sin link.' }, { fila: 3, motivo: 'La cifra "muchos" (likes) no es un número.' }]);
  });
  test('sin filas', () => { expect(filasImportacion([])).toEqual({ filas: [], errores: [{ fila: 1, motivo: 'El archivo está vacío.' }] }); });
});

describe('cruzarImportacion', () => {
  test('cada fila va a la pieza de la campaña con ese link; las demás quedan sin pieza', () => {
    const piezas = [{ id: 1, link: 'https://www.instagram.com/p/A1/' }, { id: 2, link: 'https://vm.tiktok.com/ZM1/' }];
    const r = cruzarImportacion([
      { fila: 2, link: 'https://www.instagram.com/p/A1/', cambios: { likes: 10 } },
      { fila: 3, link: 'https://vm.tiktok.com/ZM1/', cambios: {} },
      { fila: 4, link: 'https://youtu.be/zzzzzz1', cambios: { likes: 1 } },
    ], piezas);
    expect(r).toEqual({ actualizar: [{ id: 1, cambios: { likes: 10 } }], sinCambios: 1, sinPieza: ['https://youtu.be/zzzzzz1'] });
  });
});

describe('derivadas', () => {
  const emvDe = imp => imp * 2;
  test('ER = interacciones / seguidores de la cuenta; EMV con la fórmula por impresiones', () => {
    expect(derivadas({ likes: 80, comentarios: 15, compartidos: 5, impresiones: 1000 }, 1000, emvDe)).toEqual({ er: 0.1, emv: 2000 });
  });
  test('sin seguidores, ER sobre el alcance; sin nada, null', () => {
    expect(derivadas({ likes: 10, alcance: 200 }, 0, emvDe)).toEqual({ er: 0.05, emv: null });
    expect(derivadas({}, 1000, emvDe)).toEqual({ er: null, emv: null });
  });
  test('un EMV que no es número queda null', () => {
    expect(derivadas({ impresiones: 10 }, 0, () => NaN).emv).toBeNull();
  });
});

describe('totales', () => {
  const piezas = [
    { persona_id: 'a', impresiones: 1000, alcance: 800, likes: 50, comentarios: 5, compartidos: 0, emv: 2000 },
    { persona_id: 'a', impresiones: null, alcance: null, likes: null, emv: null },
    { persona_id: 'b', impresiones: 500, alcance: 400, likes: 10, emv: 1000 },
  ];
  test('totalesPiezas', () => {
    expect(totalesPiezas(piezas)).toEqual({ piezas: 3, creadores: 2, impresiones: 1500, alcance: 1200, interacciones: 65, emv: 3000 });
    expect(totalesPiezas([])).toEqual({ piezas: 0, creadores: 0, impresiones: null, alcance: null, interacciones: null, emv: null });
  });
  test('cifrasConPiezas suma las piezas registradas a las del export', () => {
    const k = { invitados: 3, aceptaron: 1, publicaron: 1, piezas: null, comprometidas: 3, alcance: null, emv: null };
    expect(cifrasConPiezas(k, piezas)).toEqual({ ...k, piezas: 3, alcance: 1500, emv: 3000 });
    expect(cifrasConPiezas({ ...k, piezas: 2, alcance: 10, emv: 5 }, piezas)).toMatchObject({ piezas: 5, alcance: 1510, emv: 3005 });
    expect(cifrasConPiezas(k, [])).toEqual(k);
  });
  test('S61 (H-bug 10): no suma las piezas de los creadores que el export ya trae medidos', () => {
    const k = { invitados: 2, aceptaron: 2, publicaron: 2, piezas: 2, comprometidas: 0, alcance: 900, emv: 4000 };
    expect(cifrasConPiezas(k, piezas, new Set(['a']))).toEqual({ ...k, piezas: 3, alcance: 1400, emv: 5000 });
    expect(cifrasConPiezas(k, piezas, new Set(['a', 'b']))).toEqual(k);
  });
});

describe('filaNueva', () => {
  test('la fila de piezas a insertar, con el link normalizado y de dónde vino', () => {
    expect(filaNueva(reconocerLink('https://www.tiktok.com/@ana.tk/video/9?is_from_webapp=1'), 'p-ana', 'c-1', '2026-11-05')).toEqual({
      persona_id: 'p-ana', campana_id: 'c-1', red: 'TIK_TOK', tipo: 'video', fecha: '2026-11-05',
      link: 'https://www.tiktok.com/@ana.tk/video/9', extra: { origen: 'radar', id_red: '9' },
    });
  });
  test('CAMPOS_CIFRA', () => {
    expect(CAMPOS_CIFRA).toEqual(['impresiones', 'alcance', 'likes', 'comentarios', 'compartidos']);
  });
});

describe('linkGuardado', () => {
  test('normalizado si es publicación; sin tracking si es otra página; null si no es link', () => {
    expect(linkGuardado('instagram.com/reel/R1?igsh=1')).toBe('https://www.instagram.com/reel/R1/');
    expect(linkGuardado('https://www.instagram.com/perfil/?utm_source=x')).toBe('https://www.instagram.com/perfil/');
    expect(linkGuardado('nada')).toBeNull();
  });
});

describe('repartirExistentes (S61, H-bug 9)', () => {
  const pedida = (persona_id, link, extra = { origen: 'radar' }) => ({ persona_id, campana_id: 'c-1', red: 'INSTA', tipo: 'post',
    fecha: '2026-11-09', link, extra });
  const enBase = (id, persona_id, link, campana_id, extra = {}) => ({ id, persona_id, link, campana_id, extra });

  test('un link que ya existía sin campaña (lo trajo el importador) se asigna a esta campaña, conservando su extra', () => {
    const r = repartirExistentes([pedida('p-ana', 'https://x/1', { origen: 'radar', id_red: '1' })],
      [enBase(7, 'p-ana', 'https://x/1', null, { nota: 'del export' })], 'c-1');
    expect(r).toEqual({
      asignar: [{ id: 7, cambios: { campana_id: 'c-1', extra: { nota: 'del export', origen: 'radar', id_red: '1' } } }],
      enOtra: [], yaAqui: 0, aqui: [] });
  });

  test('uno que ya está en otra campaña no se mueve: se dice en cuál', () => {
    const r = repartirExistentes([pedida('p-ana', 'https://x/2')], [enBase(8, 'p-ana', 'https://x/2', 'c-otra')], 'c-1');
    expect(r).toEqual({ asignar: [], enOtra: [{ persona_id: 'p-ana', link: 'https://x/2', campana_id: 'c-otra' }], yaAqui: 0, aqui: [] });
  });

  test('uno que ya está en esta campaña se cuenta como ya registrado y vuelve en `aqui` (la fila de la base)', () => {
    const fila = enBase(9, 'p-ana', 'https://x/3', 'c-1');
    expect(repartirExistentes([pedida('p-ana', 'https://x/3')], [fila], 'c-1'))
      .toEqual({ asignar: [], enOtra: [], yaAqui: 1, aqui: [fila] });
  });

  test('S81: los que el upsert saltó y la base no deja ver (están en una campaña de otra persona) se cuentan', () => {
    const pedidas = [pedida('p-ana', 'https://x/5'), pedida('p-ana', 'https://x/6'), pedida('p-beto', 'https://x/5')];
    expect(sinVer(pedidas, [enBase(11, 'p-ana', 'https://x/5', 'c-1')])).toBe(2);
    expect(sinVer(pedidas, [])).toBe(3);
    expect(sinVer([], [])).toBe(0);
  });

  test('el mismo link de otro creador no cuenta: la clave es creador y link', () => {
    expect(repartirExistentes([pedida('p-ana', 'https://x/4')], [enBase(10, 'p-beto', 'https://x/4', null)], 'c-1'))
      .toEqual({ asignar: [], enOtra: [], yaAqui: 0, aqui: [] });
  });
});
