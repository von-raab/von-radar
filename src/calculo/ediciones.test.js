// Las ediciones de la plantilla de un creador (2026-11-17): las filas que cambian lo editado, las correcciones que
// borra "Borrar todo lo editado" (con su confirmación) y la verificación antes de deshacer (si otro las editó
// después, no se pisa). Todo inventado.
import { describe, test, expect } from 'vitest';
import { filasEdicion, correccionesDe, vigentesDe, cambiadosDesde, textoBorrarCorrecciones, separarContacto,
  CAMPOS_DE_CONTACTO } from './ediciones.js';
import { CAMPOS_PERSONALES } from './cache.js';

describe('filasEdicion: una fila por campo que cambió (null = volver a lo de la base)', () => {
  test('lo nuevo, lo que cambió y lo que se vació', () => {
    expect(filasEdicion('p1', { nota: 'a', comuna: 'X' }, { nota: 'b', tarifa: '100' })).toEqual([
      { persona_id: 'p1', campo: 'nota', valor: 'b' },
      { persona_id: 'p1', campo: 'comuna', valor: null },
      { persona_id: 'p1', campo: 'tarifa', valor: '100' },
    ]);
  });
  test('lo igual no va (también un número que llega como texto)', () => {
    expect(filasEdicion('p1', { nota: 'a', seg: 12 }, { nota: 'a', seg: '12' })).toEqual([]);
  });
  test('sin antes o sin nuevo', () => {
    expect(filasEdicion('p1', undefined, { nota: 'a' })).toEqual([{ persona_id: 'p1', campo: 'nota', valor: 'a' }]);
    expect(filasEdicion('p1', { nota: 'a' })).toEqual([{ persona_id: 'p1', campo: 'nota', valor: null }]);
  });
});

describe('correccionesDe: los campos editados de una persona', () => {
  test('los que tienen valor, sin la fecha', () => {
    expect(correccionesDe({ nota: 'a', comuna: 'X', fecha: '2026-11-01', tarifa: '' })).toEqual(['nota', 'comuna']);
  });
  test('sin edición, ninguna', () => {
    expect(correccionesDe(undefined)).toEqual([]);
    expect(correccionesDe({})).toEqual([]);
  });
});

describe('vigentesDe: lo editado que vale ahora, del historial de la base', () => {
  test('la última fila de cada campo manda (por id); null es "lo borró"', () => {
    expect(vigentesDe([
      { id: 3, campo: 'nota', valor: 'b' },
      { id: 1, campo: 'nota', valor: 'a' },
      { id: 2, campo: 'comuna', valor: 'X' },
      { id: 4, campo: 'comuna', valor: null },
      { id: 5, campo: 'tarifa', valor: 100 },
    ])).toEqual({ nota: 'b', tarifa: 100 });
  });
  test('sin filas, nada', () => {
    expect(vigentesDe([])).toEqual({});
  });
});

describe('cambiadosDesde: qué campos ya no están como los dejó una acción', () => {
  test('ninguno si la base sigue igual (comparando como texto)', () => {
    expect(cambiadosDesde({ nota: 'b', tarifa: 100 }, { nota: 'b', tarifa: '100' }, ['nota', 'tarifa'])).toEqual([]);
  });
  test('un campo que otra persona editó después', () => {
    expect(cambiadosDesde({ nota: 'c' }, { nota: 'b' }, ['nota'])).toEqual(['nota']);
  });
  test('un campo que la acción vació y alguien volvió a llenar', () => {
    expect(cambiadosDesde({ comuna: 'Y' }, {}, ['comuna'])).toEqual(['comuna']);
  });
  test('solo mira los campos de la acción', () => {
    expect(cambiadosDesde({ nota: 'b', email: 'otro' }, { nota: 'b' }, ['nota'])).toEqual([]);
  });
});

describe('textoBorrarCorrecciones: la confirmación de "Borrar todo lo editado"', () => {
  test('dice cuántas, sobre quién, cuáles y que se puede deshacer', () => {
    expect(textoBorrarCorrecciones(['Nota del equipo', 'Comuna donde vive', 'Tarifa base (CLP)'], 'ana')).toEqual({
      pregunta: '¿Borrar las 3 correcciones del equipo sobre @ana?',
      detalle: 'Nota del equipo, Comuna donde vive y Tarifa base (CLP) vuelven a lo que trae la base. Puedes deshacerlo.',
      boton: 'Borrar 3 correcciones',
    });
  });
  test('una sola, en singular', () => {
    expect(textoBorrarCorrecciones(['Nota del equipo'], 'ana')).toEqual({
      pregunta: '¿Borrar la corrección del equipo sobre @ana?',
      detalle: 'Nota del equipo vuelve a lo que trae la base. Puedes deshacerlo.',
      boton: 'Borrar 1 corrección',
    });
  });
  test('dos, con "y"', () => {
    expect(textoBorrarCorrecciones(['Email', 'RUT'], 'ana').detalle).toBe('Email y RUT vuelven a lo que trae la base. Puedes deshacerlo.');
  });
});

describe('SEG-1: separarContacto, lo del editor que va a contactos y lo que va a ediciones', () => {
  test('RUT, teléfono, correo y dirección van a contactos; lo demás, a ediciones', () => {
    expect(separarContacto({ telefono: 'tel-nuevo', rut: 'rut-nuevo', comuna: 'Costa', tarifa: '150000' }, {}))
      .toEqual({ contacto: { telefono: 'tel-nuevo', rut: 'rut-nuevo' }, resto: { comuna: 'Costa', tarifa: '150000' } });
    expect(CAMPOS_DE_CONTACTO).toEqual(['rut', 'telefono', 'email', 'direccion']);
  });
  test('lo que ya es igual a lo de la base no se manda', () => {
    expect(separarContacto({ telefono: 'tel-base', email: 'otro' }, { telefono: 'tel-base', email: 'uno' }).contacto)
      .toEqual({ email: 'otro' });
  });
  test('sin la fila de la base (no se pudo leer), se manda igual', () => {
    expect(separarContacto({ telefono: 'tel-nuevo' }, null).contacto).toEqual({ telefono: 'tel-nuevo' });
  });
  test('nada sensible queda para ediciones (tampoco la foto vieja ni otro campo de contacto)', () => {
    const { resto } = separarContacto({ foto: 'data:image/png;base64,AA', agente: 'x', nom: 'Ana', direccion: 'y' }, {});
    expect(resto).toEqual({ nom: 'Ana' });
    expect(Object.keys(resto).some(k => CAMPOS_PERSONALES.includes(k))).toBe(false);
  });
});
