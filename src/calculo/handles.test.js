// Pegar handles en Crear campaña v2 (S37): separadores, @, links, repetidos, ambiguos y no
// encontrados. Las personas son inventadas ("ana", "beto"…): nada sale de la base.
import { describe, test, expect } from 'vitest';
import { handleDeUrl, esLinkCorto, parsearHandles, indexarHandles, buscarHandle, resolverHandles } from './handles.js';

// `cuentas` en extra es el usuario por red cuando difiere del de la persona (como en la base real).
const persona = (id, u, redes = ['INSTA'], { seg = 1000, cuentas = {} } = {}) => ({
  id, u, seg, redes, cuentas: redes.map(red => ({ red, u: cuentas[red] ?? u })),
});
const BASE = [
  persona('p-ana', 'ana.perez', ['INSTA', 'TIK_TOK'], { seg: 50000 }),
  persona('p-beto', 'beto', ['INSTA']),
  persona('p-carla', 'carla_ok', ['TIK_TOK'], { cuentas: { TIK_TOK: 'carla.tk' } }),   // su usuario y el de TikTok difieren
  persona('p-dani1', 'dani_01', ['INSTA']),
  persona('p-dani2', 'dani_02', ['TIK_TOK'], { seg: 9000 }),
  persona('p-dani3', 'dani_03', ['INSTA'], { seg: 20000 }),
  persona('p-eli-ig', 'eli', ['INSTA']),
  persona('p-eli-tk', 'eli_tk', ['TIK_TOK'], { cuentas: { TIK_TOK: 'eli' } }),           // "eli" también es otra persona en TikTok
  persona('p-flor', 'flor.ana', ['INSTA']),
];

describe('handleDeUrl', () => {
  test('perfiles de Instagram, TikTok, YouTube y X, con o sin www, con o sin /, con parámetros', () => {
    expect(handleDeUrl('https://www.instagram.com/Ana.Perez/')).toEqual({ handle: 'ana.perez', red: 'INSTA' });
    expect(handleDeUrl('https://instagram.com/ana.perez?hl=es')).toEqual({ handle: 'ana.perez', red: 'INSTA' });
    expect(handleDeUrl('https://www.tiktok.com/@beto')).toEqual({ handle: 'beto', red: 'TIK_TOK' });
    expect(handleDeUrl('https://www.tiktok.com/@beto/video/123')).toEqual({ handle: 'beto', red: 'TIK_TOK' });
    expect(handleDeUrl('https://www.youtube.com/@canal-x')).toEqual({ handle: 'canal-x', red: 'YOUTUBE' });
    expect(handleDeUrl('https://youtube.com/c/canal')).toEqual({ handle: 'canal', red: 'YOUTUBE' });
    expect(handleDeUrl('https://x.com/beto')).toEqual({ handle: 'beto', red: 'TWEET' });
    expect(handleDeUrl('https://twitter.com/beto/status/1')).toEqual({ handle: 'beto', red: 'TWEET' });
  });
  test('sin https:// igual se entiende', () => {
    expect(handleDeUrl('instagram.com/ana.perez')).toEqual({ handle: 'ana.perez', red: 'INSTA' });
    expect(handleDeUrl('www.tiktok.com/@beto')).toEqual({ handle: 'beto', red: 'TIK_TOK' });
  });
  test('una historia trae el usuario; una publicación o un reel no', () => {
    expect(handleDeUrl('https://www.instagram.com/stories/ana.perez/123/')).toEqual({ handle: 'ana.perez', red: 'INSTA' });
    expect(handleDeUrl('https://www.instagram.com/p/ABC123/')).toBeNull();
    expect(handleDeUrl('https://www.instagram.com/reel/ABC123/')).toBeNull();
    expect(handleDeUrl('https://www.youtube.com/watch?v=abc')).toBeNull();
    expect(handleDeUrl('https://x.com/i/status/1')).toBeNull();
  });
  test('otro dominio o un texto que no es link: null', () => {
    expect(handleDeUrl('https://example.com/ana')).toBeNull();
    expect(handleDeUrl('@ana')).toBeNull();
    expect(handleDeUrl('')).toBeNull();
    expect(handleDeUrl('https://instagram.com/')).toBeNull();
  });
  test('un link con un escape mal formado (%E0) no rompe: null', () => {
    expect(handleDeUrl('instagram.com/%E0')).toBeNull();
    expect(handleDeUrl('https://www.tiktok.com/@ana%')).toBeNull();
    // #5: un link que no se entiende tampoco se vuelve handle (antes quedaba "instagram.com/%e0")
    expect(parsearHandles('beto instagram.com/%E0')).toEqual([{ crudo: 'beto', handle: 'beto', red: null },
      { crudo: 'instagram.com/%E0', handle: '', red: null, sinPerfil: true }]);
  });
});

describe('links cortos de TikTok (S67 · H-bug 17)', () => {
  test('vm., vt. y /t/ no traen el usuario: null, no "zmabc" ni "t"', () => {
    expect(handleDeUrl('https://vm.tiktok.com/ZMabc/')).toBeNull();
    expect(handleDeUrl('vm.tiktok.com/ZMabc/')).toBeNull();
    expect(handleDeUrl('https://vt.tiktok.com/ZSxyz/')).toBeNull();
    expect(handleDeUrl('https://www.tiktok.com/t/XYZ/')).toBeNull();
    expect(handleDeUrl('tiktok.com/t/XYZ')).toBeNull();
  });
  test('esLinkCorto los reconoce, con o sin https://; un perfil no lo es', () => {
    expect(['https://vm.tiktok.com/ZMabc/', 'vt.tiktok.com/ZSxyz', 'https://www.tiktok.com/t/XYZ/', 'm.tiktok.com/t/XYZ']
      .every(esLinkCorto)).toBe(true);
    expect(['https://www.tiktok.com/@beto', 'https://www.tiktok.com/@t', '@t', 'vm', 'https://example.com/t/x']
      .some(esLinkCorto)).toBe(false);
  });
  test('pegados, quedan aparte como "cortos": no son un handle que buscar ni que crear', () => {
    const r = resolverHandles('@beto https://vm.tiktok.com/ZMabc/ tiktok.com/t/XYZ', BASE);
    expect(r.encontrados.map(e => e.persona.id)).toEqual(['p-beto']);
    expect(r.no).toEqual([]);
    expect(r.cortos).toEqual([{ crudo: 'https://vm.tiktok.com/ZMabc/' }, { crudo: 'tiktok.com/t/XYZ' }]);
    expect(r.total).toBe(3);
  });
});

describe('parsearHandles', () => {
  test('líneas, comas, puntos y comas y espacios, con o sin @, en minúsculas y sin repetir', () => {
    const l = parsearHandles(' @Ana.Perez, beto;  @beto\n\tCarla_OK  \n\n ana.perez/ ');
    expect(l.map(h => h.handle)).toEqual(['ana.perez', 'beto', 'carla_ok']);
    expect(l.every(h => h.red === null)).toBe(true);
  });
  test('los links dan el handle y la red; el mismo handle como @ y como link cuenta una vez', () => {
    const l = parsearHandles('https://www.instagram.com/ana.perez/ @ana.perez https://www.tiktok.com/@beto');
    expect(l).toEqual([
      { crudo: 'https://www.instagram.com/ana.perez/', handle: 'ana.perez', red: 'INSTA' },
      { crudo: 'https://www.tiktok.com/@beto', handle: 'beto', red: 'TIK_TOK' },
    ]);
  });
  test('lo que envuelve al handle al copiarlo (paréntesis, comillas, dos puntos) no estorba', () => {
    expect(parsearHandles('(@ana.perez) "beto": <carla_ok>').map(h => h.handle)).toEqual(['ana.perez', 'beto', 'carla_ok']);
  });
  test('lo que no es un handle queda en la lista igual, tal como vino, para decir que no está', () => {
    const l = parsearHandles('@ana.perez Juanita');
    expect(l.map(h => h.crudo)).toEqual(['@ana.perez', 'Juanita']);
    expect(l[1].handle).toBe('juanita');
  });
  test('vacío o nulo: ninguno', () => {
    expect(parsearHandles('')).toEqual([]);
    expect(parsearHandles(null)).toEqual([]);
    expect(parsearHandles(' , ,\n')).toEqual([]);
  });
});

describe('buscarHandle', () => {
  const indice = indexarHandles(BASE);
  test('exacto y una sola persona: encontrado (por su usuario o por el de una de sus cuentas)', () => {
    expect(buscarHandle('ana.perez', indice)).toMatchObject({ estado: 'encontrado', persona: { id: 'p-ana' } });
    expect(buscarHandle('@ANA.PEREZ', indice)).toMatchObject({ estado: 'encontrado', persona: { id: 'p-ana' } });
    expect(buscarHandle('carla.tk', indice)).toMatchObject({ estado: 'encontrado', persona: { id: 'p-carla' } });
  });
  test('exacto pero dos personas distintas (la misma cuenta en redes distintas): ambiguo, la de esa red primero', () => {
    const r = buscarHandle('eli', indice, { red: 'TIK_TOK' });
    expect(r.estado).toBe('ambiguo');
    expect(r.estado === 'ambiguo' && r.candidatos.map(p => p.id)).toEqual(['p-eli-tk', 'p-eli-ig']);
    const r2 = buscarHandle('eli', indice);
    expect(r2.estado === 'ambiguo' && r2.candidatos.map(p => p.id)).toEqual(['p-eli-ig', 'p-eli-tk']);  // sin red: por seguidores (empate: el orden de la base)
  });
  test('con la red del link: si la persona encontrada no tiene ese usuario en esa red, es ambiguo (se pregunta)', () => {
    expect(buscarHandle('beto', indice, { red: 'TIK_TOK' })).toMatchObject({ estado: 'ambiguo', candidatos: [{ id: 'p-beto' }] });
    expect(buscarHandle('carla_ok', indice, { red: 'TIK_TOK' })).toMatchObject({ estado: 'ambiguo', candidatos: [{ id: 'p-carla' }] });
    expect(buscarHandle('carla.tk', indice, { red: 'TIK_TOK' })).toMatchObject({ estado: 'encontrado', persona: { id: 'p-carla' } });
    expect(buscarHandle('ana.perez', indice, { red: 'INSTA' })).toMatchObject({ estado: 'encontrado', persona: { id: 'p-ana' } });
    expect(resolverHandles('tiktok.com/@beto', BASE)).toMatchObject({ encontrados: [], ambiguos: [{ handle: 'beto', red: 'TIK_TOK' }] });
  });
  test('sin exacto, parecido: el mismo usuario sin puntos ni guiones, o uno que empieza igual → ambiguo, de más a menos seguidores', () => {
    expect(buscarHandle('ana_perez', indice)).toMatchObject({ estado: 'ambiguo', candidatos: [{ id: 'p-ana' }] });
    const r = buscarHandle('dani_0', indice);
    expect(r.estado === 'ambiguo' && r.candidatos.map(p => p.id)).toEqual(['p-dani3', 'p-dani2', 'p-dani1']);
  });
  test('nada parecido, un handle muy corto o parecido a demasiadas: no está', () => {
    expect(buscarHandle('zoe', indice)).toEqual({ estado: 'no', parecidos: 0 });
    expect(buscarHandle('dan', indice)).toEqual({ estado: 'no', parecidos: 0 });          // menos de 4 letras no busca por comienzo
    expect(buscarHandle('dani_0', indice, { max: 2 })).toEqual({ estado: 'no', parecidos: 3 });
    expect(buscarHandle('', indice)).toEqual({ estado: 'no', parecidos: 0 });
  });
});

describe('resolverHandles', () => {
  test('5 handles: 3 existen, 1 ambiguo, 1 no (y el repetido no cuenta dos veces)', () => {
    const r = resolverHandles('@ana.perez, beto\nhttps://www.tiktok.com/@carla.tk dani_0 zoe @beto', BASE);
    expect(r.total).toBe(5);
    expect(r.encontrados.map(e => e.persona.id)).toEqual(['p-ana', 'p-beto', 'p-carla']);
    expect(r.encontrados[2]).toMatchObject({ handle: 'carla.tk', red: 'TIK_TOK' });
    expect(r.ambiguos).toHaveLength(1);
    expect(r.ambiguos[0]).toMatchObject({ handle: 'dani_0' });
    expect(r.ambiguos[0].candidatos).toHaveLength(3);
    expect(r.no).toEqual([{ handle: 'zoe', crudo: 'zoe', red: null }]);
  });
  test('el usuario de Instagram y el de TikTok de la misma persona la encuentran una sola vez', () => {
    const r = resolverHandles('carla_ok carla.tk', BASE);
    expect(r.encontrados.map(e => e.persona.id)).toEqual(['p-carla']);
    expect(r.total).toBe(2);
  });
  test('sin texto, nada', () => {
    expect(resolverHandles('', BASE)).toEqual({ encontrados: [], ambiguos: [], no: [], cortos: [], sinPerfil: [], total: 0 });
  });
});

// Revisión de código 2026-11-16, #5: un usuario que empieza con "_" es válido en las cuatro redes, y un link que no se
// entiende como perfil nunca termina como handle (antes salía "@https://www.instagram.com/_ana no está en la base" con
// "Agregar a mano", que creaba un creador duplicado con id "man:https://…").
describe('usuarios con "_" inicial y links que no son un perfil (#5)', () => {
  const CON_GUION = [...BASE, persona('p-guion', '_ana', ['INSTA', 'TIK_TOK'])];
  test('handleDeUrl entiende el perfil de un usuario que empieza con "_"', () => {
    expect(handleDeUrl('https://www.instagram.com/_ana/')).toEqual({ handle: '_ana', red: 'INSTA' });
    expect(handleDeUrl('https://www.tiktok.com/@_Ana.Paz')).toEqual({ handle: '_ana.paz', red: 'TIK_TOK' });
    expect(handleDeUrl('https://x.com/_ana')).toEqual({ handle: '_ana', red: 'TWEET' });
    expect(handleDeUrl('https://www.instagram.com/stories/_ana/123/')).toEqual({ handle: '_ana', red: 'INSTA' });
  });
  test('pegado como link o como @, encuentra a la persona', () => {
    const r = resolverHandles('https://www.instagram.com/_ana/ @_ana', CON_GUION);
    expect(r.encontrados.map(e => e.persona.id)).toEqual(['p-guion']);
    expect(r.no).toEqual([]);
  });
  test('un link que no apunta a un perfil no es un handle: queda aparte, sin handle que buscar ni crear', () => {
    const pegado = 'https://www.instagram.com/p/ABC123/ https://example.com/ana instagram.com/reel/R1 www.youtube.com/watch?v=x';
    const l = parsearHandles(pegado);
    expect(l).toHaveLength(4);
    expect(l.every(h => h.handle === '' && h.sinPerfil === true)).toBe(true);
    const r = resolverHandles(pegado + ' zoe', BASE);
    expect(r.no).toEqual([{ handle: 'zoe', crudo: 'zoe', red: null }]);
    expect(r.sinPerfil.map(x => x.crudo)).toEqual(pegado.split(' '));
    expect(r.total).toBe(5);
  });
  test('ninguna URL termina como handle, entienda o no el perfil', () => {
    const l = parsearHandles('https://www.instagram.com/_ana/ http://example.org/x www.ejemplo.cl/perfil ana.perez/ @beto');
    expect(l.map(h => h.handle)).toEqual(['_ana', '', '', 'ana.perez', 'beto']);
    expect(l.some(h => /[/:]/.test(h.handle))).toBe(false);
  });
  test('el mismo link pegado dos veces cuenta una vez', () => {
    expect(parsearHandles('https://example.com/ana https://example.com/ana')).toHaveLength(1);
  });
});
