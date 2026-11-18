// 2026-11-17: con solo B, la ficha de B muestra lo que antes mostraba solo A en Contacto (RUT, dirección y los demás
// campos de `contactos`). Lo puro: qué va en "Ficha de envío", qué en "Más datos", qué falta para enviar y el RUT.
// Datos sintéticos.
import { describe, test, expect } from 'vitest';
import { CONT_CAMPOS, CONT_ENVIO, fichaContacto, estadoRut, faltaTexto, editadosCon } from './contacto.js';

const COMPLETO = { nombre_ficha: 'Ficha Sintética', rut: '11.111.111-1', telefono: '+00 0 0000 0001',
  email: 'sintetica@example.com', direccion: 'Calle Ficticia 1', comuna: 'Comuna de Prueba', ciudad: 'Ciudad de Prueba' };
const ks = filas => filas.map(f => f.k);

describe('los campos de contacto (los mismos que mostraba A)', () => {
  test('CONT_CAMPOS trae lo de envío, lo del agente y lo del scouting, cada uno con su rótulo y su tipo', () => {
    expect(CONT_CAMPOS.map(c => c[0])).toEqual(['nombre_ficha', 'rut', 'telefono', 'email', 'direccion', 'depto', 'comuna',
      'ciudad', 'region', 'cp', 'pais', 'website', 'nicho', 'tarifa', 'agente', 'agente_email', 'agente_tel', 'origen',
      'nota_equipo', 'filtrado', 'quiere_regalo', 'cumple_requisitos', 'estado', 'comentario']);
    CONT_CAMPOS.forEach(([k, lbl, tipo]) => { expect(lbl, k).toBeTruthy(); expect(tipo, k).toBeTruthy(); });
    expect(CONT_ENVIO).toEqual(['nombre_ficha', 'rut', 'telefono', 'direccion', 'comuna', 'ciudad']);
  });
});

describe('fichaContacto', () => {
  test('la ficha de envío: RUT, dirección, comuna y ciudad siempre (con null si faltan); el resto, si está', () => {
    const { envio, faltan } = fichaContacto({});
    expect(ks(envio)).toEqual(['rut', 'direccion', 'comuna', 'ciudad']);
    expect(envio.every(f => f.valor === null)).toBe(true);
    expect(faltan).toEqual(['nombre_ficha', 'rut', 'telefono', 'direccion', 'comuna', 'ciudad']);
    const conTodo = fichaContacto({ ...COMPLETO, depto: '2B', region: 'Región de Prueba', cp: '0000000', pais: 'Chile' });
    expect(ks(conTodo.envio)).toEqual(['nombre_ficha', 'rut', 'direccion', 'depto', 'comuna', 'ciudad', 'region', 'cp', 'pais']);
    expect(conTodo.faltan).toEqual([]);
  });
  test('cada fila lleva su rótulo, su tipo y su valor', () => {
    const { envio } = fichaContacto(COMPLETO);
    expect(envio.find(f => f.k === 'rut')).toEqual({ k: 'rut', lbl: 'RUT', tipo: 'rut', valor: '11.111.111-1' });
    expect(envio.find(f => f.k === 'direccion')).toEqual({ k: 'direccion', lbl: 'Dirección', tipo: 't', valor: 'Calle Ficticia 1' });
  });
  test('el nombre de la persona cuenta como nombre para la ficha, y si es el mismo no se repite', () => {
    const sinNombreFicha = { ...COMPLETO, nombre_ficha: undefined };
    expect(fichaContacto(sinNombreFicha, { nombre: 'Ficha Sintética' }).faltan).toEqual([]);
    expect(ks(fichaContacto(COMPLETO, { nombre: 'Ficha Sintética' }).envio)).not.toContain('nombre_ficha');
    expect(ks(fichaContacto(COMPLETO, { nombre: 'Otro Nombre' }).envio)).toContain('nombre_ficha');
  });
  test('la comuna de la persona sirve si el contacto no la trae', () => {
    const r = fichaContacto({ ...COMPLETO, comuna: undefined }, { comuna: 'Comuna de la Persona' });
    expect(r.envio.find(f => f.k === 'comuna').valor).toBe('Comuna de la Persona');
    expect(r.faltan).toEqual([]);
  });
  test('un texto vacío o con espacios es como si no estuviera', () => {
    const r = fichaContacto({ ...COMPLETO, rut: '  ', direccion: '' });
    expect(r.envio.find(f => f.k === 'rut').valor).toBeNull();
    expect(r.faltan).toEqual(['rut', 'direccion']);
  });
  test('más datos: lo demás que haya, sin repetir el celular ni el mail (van arriba) ni lo de envío', () => {
    const r = fichaContacto({ ...COMPLETO, tarifa: 150000, agente: 'Agencia Ficticia', nota_equipo: 'Prefiere mail',
      quiere_regalo: true, website: '', rut_ok: true });
    expect(ks(r.otros)).toEqual(['tarifa', 'agente', 'nota_equipo', 'quiere_regalo']);
    expect(r.otros.find(f => f.k === 'tarifa')).toEqual({ k: 'tarifa', lbl: 'Tarifa base declarada', tipo: 'clp', valor: 150000 });
    expect(fichaContacto(COMPLETO).otros).toEqual([]);
  });
  test('S86: la "Nota del equipo" de la planilla se llama "Nota de la planilla" en B (las notas van al Historial); A no cambia', () => {
    const r = fichaContacto({ nota_equipo: 'Prefiere mail' });
    expect(r.otros.find(f => f.k === 'nota_equipo')?.lbl).toBe('Nota de la planilla');
    expect(CONT_CAMPOS.find(c => c[0] === 'nota_equipo')?.[1]).toBe('Nota del equipo');
  });
  test('no cambia el contacto que recibe', () => {
    const c = { rut: '1-9' };
    fichaContacto(c, { comuna: 'X', nombre: 'Y' });
    expect(c).toEqual({ rut: '1-9' });
  });
});

describe('estadoRut', () => {
  test('lo que dice la base (rut_ok) manda', () => {
    expect(estadoRut('11.111.111-1', false)).toBe('invalido');
    expect(estadoRut('cualquier cosa', true)).toBe('valido');
  });
  test('sin rut_ok, se revisa el dígito verificador', () => {
    expect(estadoRut('11.111.111-1')).toBe('valido');
    expect(estadoRut('12.345.678-4', null)).toBe('invalido');
    expect(estadoRut('FICTICIO-20')).toBe('invalido');
  });
});

describe('faltaTexto', () => {
  test('dice qué falta, con los nombres que se ven en la ficha', () => {
    expect(faltaTexto(['rut', 'telefono', 'direccion'])).toBe('RUT, celular y dirección');
    expect(faltaTexto(['nombre_ficha'])).toBe('nombre para la ficha');
    expect(faltaTexto([])).toBe('');
  });
});

// Mejoras (contactos a pedido): Auditoría y Kal.AI cuentan cuántos tienen teléfono, RUT o dirección con la base
// (count=exact, sin bajar filas). Lo que el equipo editó no está en `contactos`: esas personas no las cuenta la base
// (`fuera`, con todos sus ids si es fundida) y se suman aparte, una vez cada una.
describe('editadosCon', () => {
  const P = [{ id: 'a' }, { id: 'b', fundida: 2, ids: ['b', 'b2'] }, { id: 'c' }];
  test('por campo: los ids de quien lo tiene editado (todos los de una fundida) y cuántas personas son', () => {
    const ed = { a: { telefono: '1', nota: 'x' }, b: { telefono: '2', rut: '3' }, z: { telefono: '9' } };
    expect(editadosCon(P, ed, ['telefono', 'rut', 'direccion'])).toEqual({
      telefono: { fuera: ['a', 'b', 'b2'], suman: 2 },
      rut: { fuera: ['b', 'b2'], suman: 1 },
      direccion: { fuera: [], suman: 0 },
    });
  });
  test('un campo editado vacío no cuenta', () => {
    expect(editadosCon(P, { a: { telefono: '' }, c: { telefono: null } }, ['telefono'])).toEqual({ telefono: { fuera: [], suman: 0 } });
  });
});
