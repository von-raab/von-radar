import { describe, it, expect } from 'vitest';
import { palabrasDe, indicePaleta, buscarPaleta, resaltar, TOPES, GRUPOS, marcarFichas } from './paleta.js';

// el mismo sinAc de ui/formato.js (calculo/ no importa ui/: la paleta recibe la normalización por parámetro)
const sinAc = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const persona = (id, u, nom, seg = 1000, cuentas = []) => ({ id, u, nom, seg, cuentas });
const VISTAS = [
  { id: 'home', titulo: 'Home', sub: 'Tu día', claves: 'inicio' },
  { id: 'camp', titulo: 'Crear campaña', sub: 'El brief', claves: 'nueva' },
  { id: 'cfg', titulo: 'Ajustes y fórmulas', sub: 'Constantes', claves: 'configuracion' },
];
const base = () => indicePaleta({
  creadores: [
    persona('p1', 'josefina.perez', 'Josefina Pérez', 50000),
    persona('p2', 'pepe_cocina', 'José Muñoz', 900000, [{ u: 'pepecocina_tt', red: 'tt' }]),
    persona('p3', 'otra', 'María Ángeles', 10),
    persona('p4', '', 'Sin Usuario', 5),
  ],
  campanas: [
    { id: 'c1', nombre: 'Verano Ñuñoa', cliente: 'Marca Uno', desde: '2026-01-10', tipo: 'campana' },
    { id: 'c2', nombre: 'Invierno', cliente: 'Marca Dos', desde: '2026-06-01', tipo: 'campana' },
  ],
  propuestas: [
    { id: 7, nombre: 'Propuesta café', brief: { cli: 'Cafetería', camp: 'Lanzamiento' }, updated_at: '2026-10-01' },
  ],
  vistas: VISTAS,
}, sinAc);

describe('palabrasDe', () => {
  it('quita tildes, mayúsculas, espacios de más y la @ del comienzo', () => {
    expect(palabrasDe('  @Josefína  PÉREZ ', sinAc)).toEqual(['josefina', 'perez']);
  });
  it('sin texto, ninguna palabra', () => {
    expect(palabrasDe('   ', sinAc)).toEqual([]);
    expect(palabrasDe('@', sinAc)).toEqual([]);
  });
});

describe('indicePaleta', () => {
  it('arma una entrada por creador, campaña, propuesta y vista', () => {
    const ix = base();
    expect(ix.filter(e => e.tipo === 'creador')).toHaveLength(4);
    expect(ix.filter(e => e.tipo === 'campana')).toHaveLength(2);
    expect(ix.filter(e => e.tipo === 'propuesta')).toHaveLength(1);
    expect(ix.filter(e => e.tipo === 'vista')).toHaveLength(3);
  });
  it('el creador se muestra por su usuario con @ y su nombre debajo; sin usuario, por el nombre', () => {
    const ix = base();
    expect(ix.find(e => e.id === 'p1')).toMatchObject({ titulo: '@josefina.perez', sub: 'Josefina Pérez' });
    expect(ix.find(e => e.id === 'p4')).toMatchObject({ titulo: 'Sin Usuario', sub: '' });
  });
  it('si el nombre es el mismo usuario no lo repite debajo', () => {
    const ix = indicePaleta({ creadores: [persona('q', 'Mario_Houses', 'mario_houses')] }, sinAc);
    expect(ix[0]).toMatchObject({ titulo: '@Mario_Houses', sub: '' });
  });
  it('S68: deja fuera las campañas archivadas', () => {
    const ix = indicePaleta({ campanas: [{ id: 'x', nombre: 'Vieja', tipo: 'campana', archivada_en: '2026-11-01T00:00:00Z' },
      { id: 'y', nombre: 'Viva', tipo: 'campana', archivada_en: null }] }, sinAc);
    expect(ix.map(e => e.id)).toEqual(['y']);
  });
  it('deja fuera las campañas que no son campañas (los pools de scouting)', () => {
    const ix = indicePaleta({ campanas: [{ id: 'x', nombre: 'Pool', tipo: 'pool_scouting' }] }, sinAc);
    expect(ix).toHaveLength(0);
  });
  it('la propuesta sin nombre usa el cliente del brief', () => {
    const ix = indicePaleta({ propuestas: [{ id: 1, brief: { cli: 'Cliente X' } }] }, sinAc);
    expect(ix[0].titulo).toBe('Cliente X');
  });
});

describe('buscarPaleta', () => {
  const ids = (grupos, tipo) => (grupos.find(g => g.tipo === tipo)?.items || []).map(e => e.id);

  it('sin texto muestra solo las vistas y acciones', () => {
    const g = buscarPaleta(base(), '', sinAc);
    expect(g.map(x => x.tipo)).toEqual(['vista']);
    expect(ids(g, 'vista')).toEqual(['home', 'camp', 'cfg']);
  });
  it('encuentra creadores por usuario y por nombre, sin tildes ni mayúsculas', () => {
    expect(ids(buscarPaleta(base(), 'MUÑOZ', sinAc), 'creador')).toEqual(['p2']);
    expect(ids(buscarPaleta(base(), 'angeles', sinAc), 'creador')).toEqual(['p3']);
    expect(ids(buscarPaleta(base(), '@josefina', sinAc), 'creador')).toEqual(['p1']);
  });
  it('encuentra por el usuario de otra de sus redes', () => {
    expect(ids(buscarPaleta(base(), 'pepecocina_tt', sinAc), 'creador')).toEqual(['p2']);
  });
  it('todas las palabras tienen que estar', () => {
    expect(ids(buscarPaleta(base(), 'jose munoz', sinAc), 'creador')).toEqual(['p2']);
    expect(ids(buscarPaleta(base(), 'jose zzz', sinAc), 'creador')).toEqual([]);
  });
  it('lo que empieza igual va antes que lo que solo lo contiene, y después el más grande', () => {
    // "jose": @josefina.perez empieza con "jose"; @pepe_cocina (José Muñoz) solo lo contiene en el nombre
    expect(ids(buscarPaleta(base(), 'jose', sinAc), 'creador')).toEqual(['p1', 'p2']);
    // "pe": los dos lo tienen al comienzo de una palabra; el de más seguidores primero
    const ix = indicePaleta({ creadores: [persona('a', 'pe_chico', 'A', 10), persona('b', 'pe_grande', 'B', 99)] }, sinAc);
    expect(ids(buscarPaleta(ix, 'pe', sinAc), 'creador')).toEqual(['b', 'a']);
  });
  it('agrupa en orden fijo: creadores, campañas, propuestas, vistas, y omite los grupos vacíos', () => {
    const g = buscarPaleta(base(), 'n', sinAc);
    expect(g.map(x => x.tipo)).toEqual(['creador', 'campana', 'propuesta', 'vista']);
    expect(g.map(x => x.titulo)).toEqual(['Creadores', 'Campañas', 'Propuestas', 'Vistas y acciones']);
    expect(buscarPaleta(base(), 'nuno', sinAc).map(x => x.tipo)).toEqual(['campana']);
  });
  it('campañas por nombre o cliente; propuestas por nombre, cliente o campaña del brief', () => {
    expect(ids(buscarPaleta(base(), 'marca dos', sinAc), 'campana')).toEqual(['c2']);
    expect(ids(buscarPaleta(base(), 'cafeteria', sinAc), 'propuesta')).toEqual([7]);
    expect(ids(buscarPaleta(base(), 'lanzamiento', sinAc), 'propuesta')).toEqual([7]);
  });
  // S90: cada comando lleva su atajo (el id del registro de calculo/atajos.js) para mostrarlo a la derecha
  it('una vista o acción conserva su atajo; las demás entradas no traen', () => {
    const ix = indicePaleta({ vistas: [{ id: 'home', titulo: 'Home', atajo: 'ir-home' }, { id: 'cfg', titulo: 'Ajustes' }],
      creadores: [persona('p9', 'una', 'Una')] }, sinAc);
    expect(ix.find(e => e.id === 'home')?.atajo).toBe('ir-home');
    expect(ix.find(e => e.id === 'cfg')?.atajo).toBeUndefined();
    expect(ix.find(e => e.id === 'p9')?.atajo).toBeUndefined();
  });
  it('las vistas también por sus palabras clave', () => {
    expect(ids(buscarPaleta(base(), 'configuracion', sinAc), 'vista')).toEqual(['cfg']);
    expect(ids(buscarPaleta(base(), 'formulas', sinAc), 'vista')).toEqual(['cfg']);
  });
  it('respeta el tope de cada grupo', () => {
    const muchos = Array.from({ length: 50 }, (_, i) => persona('m' + i, 'ana' + i, 'Ana ' + i, i));
    const g = buscarPaleta(indicePaleta({ creadores: muchos }, sinAc), 'ana', sinAc);
    expect(g[0].items).toHaveLength(TOPES.creador);
    expect(g[0].total).toBe(50);
    expect(g[0].items[0].id).toBe('m49');
  });
  it('con 6.500 creadores contesta en menos de 50 ms', () => {
    const silabas = ['ma', 'ri', 'jo', 'se', 'pe', 'ña', 'lu', 'ca', 'án', 'to'];
    const nombre = i => silabas[i % 10] + silabas[(i * 7) % 10] + silabas[(i * 3) % 10];
    const gente = Array.from({ length: 6500 }, (_, i) =>
      persona('x' + i, nombre(i) + '_' + i, nombre(i + 1) + ' ' + nombre(i + 2), i, [{ u: 'otra' + i, red: 'tt' }]));
    const ix = indicePaleta({ creadores: gente, vistas: VISTAS }, sinAc);
    for (const q of ['ma', 'jo', 'ña']) buscarPaleta(ix, q, sinAc);   // en caliente, como al escribir
    const consultas = ['m', 'ma', 'mar', 'jose', 'pena', 'lu ca', 'otra6', 'zzz'];
    const t0 = performance.now();
    for (const q of consultas) buscarPaleta(ix, q, sinAc);
    expect((performance.now() - t0) / consultas.length).toBeLessThan(50);
  });
});

describe('resaltar', () => {
  it('da dónde está la primera palabra en el texto original, aunque tenga tildes', () => {
    expect(resaltar('José Muñoz', ['munoz'], sinAc)).toEqual([5, 10]);
    expect(resaltar('@josefina.perez', ['jose'], sinAc)).toEqual([1, 5]);
  });
  it('sin coincidencia o sin palabras, nada', () => {
    expect(resaltar('Home', ['zz'], sinAc)).toBeNull();
    expect(resaltar('Home', [], sinAc)).toBeNull();
  });
});

// S91: con la consulta vacía, Favoritos y Recientes van primero; con texto, un favorito gana el desempate.
describe('favoritos y recientes', () => {
  const ids = (grupos, tipo) => (grupos.find(g => g.tipo === tipo)?.items || []).map(e => e.id);
  const FAV = [{ tipo: 'campana', ref: 'c2', orden: 1 }, { tipo: 'persona', ref: 'p3', orden: 0 }, { tipo: 'persona', ref: 'no-esta', orden: 2 }];
  const REC = [{ tipo: 'propuesta', ref: '7' }, { tipo: 'persona', ref: 'p3' }, { tipo: 'persona', ref: 'p1' }];
  it('GRUPOS empieza con Favoritos y Recientes', () => {
    expect(GRUPOS.slice(0, 2)).toEqual([['favorito', 'Favoritos'], ['reciente', 'Recientes']]);
  });
  it('sin texto: Favoritos (por su orden), Recientes (el último primero, sin los favoritos) y después las vistas', () => {
    const g = buscarPaleta(marcarFichas(base(), { favoritos: FAV, recientes: REC }), '', sinAc);
    expect(g.map(x => x.tipo)).toEqual(['favorito', 'reciente', 'vista']);
    expect(ids(g, 'favorito')).toEqual(['p3', 'c2']);
    expect(ids(g, 'reciente')).toEqual([7, 'p1']);
    expect(g[0].items[1].tipo).toBe('campana');   // cada uno abre lo suyo
  });
  it('una ficha que ya no está (o no se ve) no se muestra', () => {
    const g = buscarPaleta(marcarFichas(base(), { favoritos: FAV, recientes: [] }), '', sinAc);
    expect(ids(g, 'favorito')).not.toContain('no-esta');
    expect(g.map(x => x.tipo)).toEqual(['favorito', 'vista']);
  });
  it('sin texto, las vistas y acciones van todas (sin el tope de 6), también con favoritos', () => {
    const vistas = Array.from({ length: 9 }, (_, i) => ({ id: 'v' + i, titulo: 'Vista ' + i }));
    const g = buscarPaleta(marcarFichas(indicePaleta({ vistas, creadores: [persona('a', 'una', 'Una')] }, sinAc),
      { favoritos: [{ tipo: 'persona', ref: 'a', orden: 0 }] }), '', sinAc);
    expect(g.find(x => x.tipo === 'vista')?.items).toHaveLength(9);
  });
  it('sin favoritos ni recientes, como antes: solo las vistas', () => {
    expect(buscarPaleta(marcarFichas(base(), {}), '', sinAc).map(x => x.tipo)).toEqual(['vista']);
  });
  it('con texto, un favorito gana el desempate dentro de su grupo', () => {
    const ix = indicePaleta({ creadores: [persona('a', 'pe_chico', 'A', 10), persona('b', 'pe_grande', 'B', 99)] }, sinAc);
    expect(ids(buscarPaleta(ix, 'pe', sinAc), 'creador')).toEqual(['b', 'a']);
    const conFav = marcarFichas(ix, { favoritos: [{ tipo: 'persona', ref: 'a', orden: 0 }] });
    expect(ids(buscarPaleta(conFav, 'pe', sinAc), 'creador')).toEqual(['a', 'b']);
    expect(buscarPaleta(conFav, 'pe', sinAc).map(x => x.tipo)).toEqual(['creador']);   // con texto no hay grupo Favoritos
  });
  it('no toca las entradas que recibe (la paleta las reusa entre aperturas)', () => {
    const ix = base();
    const antes = JSON.stringify(ix);
    marcarFichas(ix, { favoritos: FAV, recientes: REC });
    expect(JSON.stringify(ix)).toBe(antes);
  });
});
