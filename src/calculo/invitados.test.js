// A quién invitamos, v2 (S37): los filtros de B y lo que se guarda por invitado. Todo inventado.
import { describe, test, expect } from 'vitest';
import { canjeDe, generoAudiencia, rangoEdad, calzaEdad, calzaCanje, coincideBusqueda, pasaFiltrosSugerencias,
  canjePromedio, redesSeguirDe, piezasPorFormato, totalPiezas, extraInvitado, personalidadesEnUso } from './invitados.js';

const ana = { id: 'p-ana', u: 'ana.perez', nom: 'Ana Pérez', muj: 0.72, edad_top: '25-34', seg: 50000,
  ciudades: [['Ciudad Uno', 0.4], ['Ciudad Dos', 0.2]], contacto: { tarifa: 150000, nombre_ficha: 'Ana Pérez' },
  cuentas: [{ red: 'INSTA', u: 'ana.perez' }, { red: 'TIK_TOK', u: 'anita' }] };
const beto = { id: 'p-beto', u: 'beto', nom: null, muj: 0.31, edad_top: '18-24', seg: 8000,
  ciudades: [['Ciudad Dos', 0.5]], contacto: {}, cuentas: [{ red: 'YOUTUBE', u: 'beto' }] };
const sinDatos = { id: 'p-x', u: 'x_sin', contacto: {}, cuentas: [] };

describe('lo que se lee de cada persona', () => {
  test('canjeDe: la tarifa declarada, o null si no hay o no es un número positivo', () => {
    expect(canjeDe(ana)).toBe(150000);
    expect(canjeDe(beto)).toBeNull();
    expect(canjeDe({ contacto: { tarifa: '0' } })).toBeNull();
    expect(canjeDe({ contacto: { tarifa: '120000' } })).toBe(120000);
  });
  test('generoAudiencia: mujeres desde la mitad, hombres bajo eso, null sin dato', () => {
    expect(generoAudiencia(ana)).toBe('muj');
    expect(generoAudiencia(beto)).toBe('hom');
    expect(generoAudiencia({ muj: 0.5 })).toBe('muj');
    expect(generoAudiencia(sinDatos)).toBeNull();
  });
  test('rangoEdad: los seis rangos; 65+ llega a 99; otro texto es null', () => {
    expect(rangoEdad('18-24')).toEqual([18, 24]);
    expect(rangoEdad('65+')).toEqual([65, 99]);
    expect(rangoEdad('joven')).toBeNull();
    expect(rangoEdad(null)).toBeNull();
  });
});

describe('los filtros', () => {
  test('calzaEdad: el rango principal tiene que tocar el pedido; sin límites pasa todo; sin dato no pasa', () => {
    expect(calzaEdad(ana, 18, 34)).toBe(true);
    expect(calzaEdad(ana, 30, null)).toBe(true);      // 25-34 toca desde 30
    expect(calzaEdad(ana, 35, null)).toBe(false);
    expect(calzaEdad(ana, null, 24)).toBe(false);
    expect(calzaEdad(beto, null, 24)).toBe(true);
    expect(calzaEdad(sinDatos, null, null)).toBe(true);
    expect(calzaEdad(sinDatos, 18, null)).toBe(false);
  });
  test('calzaCanje: dentro del rango; sin límites pasa todo; sin tarifa no pasa si hay límite', () => {
    expect(calzaCanje(ana, 100000, 200000)).toBe(true);
    expect(calzaCanje(ana, 200000, null)).toBe(false);
    expect(calzaCanje(ana, null, 100000)).toBe(false);
    expect(calzaCanje(beto, null, null)).toBe(true);
    expect(calzaCanje(beto, 1, null)).toBe(false);
    expect(calzaCanje(ana, 0, 0)).toBe(true);          // 0 es "sin límite"
  });
  test('coincideBusqueda: por usuario, por el de otra cuenta o por nombre, sin tildes ni mayúsculas', () => {
    expect(coincideBusqueda(ana, 'PEREZ')).toBe(true);
    expect(coincideBusqueda(ana, 'pérez')).toBe(true);
    expect(coincideBusqueda(ana, '@anita')).toBe(true);
    expect(coincideBusqueda(ana, 'beto')).toBe(false);
    expect(coincideBusqueda(beto, '')).toBe(true);
  });
  test('coincideBusqueda no mira el nombre para la ficha de `contactos`: la carga no lo trae (contactos a pedido)', () => {
    const soloFicha = { id: 'p-f', u: 'usuario_f', nom: null, contacto: { nombre_ficha: 'Nombre De Ficha' }, cuentas: [] };
    expect(coincideBusqueda(soloFicha, 'nombre de ficha')).toBe(false);
    expect(coincideBusqueda(soloFicha, 'usuario_f')).toBe(true);
  });
  test('pasaFiltrosSugerencias junta todo: ciudades (varias), canje, género, edad, personalidad y búsqueda', () => {
    const persDe = id => (id === 'p-ana' ? ['Cercano', 'Educativo'] : []);
    expect(pasaFiltrosSugerencias(ana, {}, persDe)).toBe(true);
    expect(pasaFiltrosSugerencias(ana, { ciudades: ['Ciudad Dos', 'Ciudad Tres'] }, persDe)).toBe(false);   // su principal es Ciudad Uno
    expect(pasaFiltrosSugerencias(beto, { ciudades: ['Ciudad Dos', 'Ciudad Tres'] }, persDe)).toBe(true);
    expect(pasaFiltrosSugerencias(ana, { genero: 'muj', edadMin: 18, edadMax: 34, canjeMin: 100000 }, persDe)).toBe(true);
    expect(pasaFiltrosSugerencias(beto, { genero: 'muj' }, persDe)).toBe(false);
    expect(pasaFiltrosSugerencias(ana, { pers: 'Cercano' }, persDe)).toBe(true);
    expect(pasaFiltrosSugerencias(beto, { pers: 'Cercano' }, persDe)).toBe(false);
    expect(pasaFiltrosSugerencias(ana, { busca: 'ana', pers: 'Serio' }, persDe)).toBe(false);
  });
  test('canjePromedio: solo entre quienes declararon; nadie → null', () => {
    expect(canjePromedio([ana, beto, { contacto: { tarifa: 50000 } }])).toBe(100000);
    expect(canjePromedio([beto, sinDatos])).toBeNull();
  });
});

describe('lo que se guarda por invitado', () => {
  test('redesSeguirDe: sus cuentas en las plataformas del brief; si no tiene ninguna ahí, todas', () => {
    expect(redesSeguirDe(ana, ['INSTA'])).toEqual(['INSTA']);
    expect(redesSeguirDe(ana, ['INSTA', 'TIK_TOK', 'YOUTUBE'])).toEqual(['INSTA', 'TIK_TOK']);
    expect(redesSeguirDe(beto, ['INSTA', 'TIK_TOK'])).toEqual(['YOUTUBE']);
    expect(redesSeguirDe(sinDatos, ['INSTA'])).toEqual([]);
  });
  test('piezasPorFormato: conserva lo que sigue, los nuevos en 0, y si todo es 0 el primero lleva las piezas por defecto', () => {
    expect(piezasPorFormato(null, ['Reel', 'Story'], 2)).toEqual({ Reel: 2, Story: 0 });
    expect(piezasPorFormato({ Reel: 2, Post: 1 }, ['Reel', 'Story'], 1)).toEqual({ Reel: 2, Story: 0 });
    expect(piezasPorFormato({ Reel: 0, Story: 3 }, ['Story'], 1)).toEqual({ Story: 3 });
    expect(piezasPorFormato({ Reel: 'x' }, ['Reel'], 1)).toEqual({ Reel: 1 });
    expect(piezasPorFormato({ Reel: 2 }, [], 1)).toEqual({});
  });
  test('totalPiezas suma solo lo positivo', () => {
    expect(totalPiezas({ Reel: 2, Story: 1, Post: 0 })).toBe(3);
    expect(totalPiezas({})).toBe(0);
    expect(totalPiezas(null)).toBe(0);
  });
  test('extraInvitado: redes conocidas, piezas enteras positivas y canje número o null; las claves siempre están', () => {
    expect(extraInvitado({ redes_seguir: ['TIK_TOK', 'INSTA', 'FACEBOOK'], piezas_por_formato: { Reel: 2, Story: 0, Post: '1' },
      canje: '150000' })).toEqual({ redes_seguir: ['INSTA', 'TIK_TOK'], piezas_por_formato: { Reel: 2, Post: 1 }, canje: 150000 });
    expect(extraInvitado(null)).toEqual({ redes_seguir: [], piezas_por_formato: {}, canje: null });
    expect(extraInvitado({ canje: 0 }).canje).toBeNull();
  });
});

// El filtro "Personalidad" de Crear campaña ofrece solo las etiquetas que el equipo ya le puso a alguien (T.pers).
describe('personalidadesEnUso', () => {
  test('de la más usada a la menos; empate, por orden alfabético', () => {
    expect(personalidadesEnUso({ a: ['seria', 'divertida'], b: ['divertida'], c: ['cálida'], d: ['bélica'] }))
      .toEqual(['divertida', 'bélica', 'cálida', 'seria']);
  });
  test('sin etiquetas, o con algo que no es una lista, nada', () => {
    expect(personalidadesEnUso({})).toEqual([]);
    expect(personalidadesEnUso(undefined)).toEqual([]);
    expect(personalidadesEnUso({ a: 'texto', b: null })).toEqual([]);
  });
});
