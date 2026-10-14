// base.js: los lotes, los errores sin datos y la lectura paginada, contra un cliente de supabase-js de mentira.
// El cliente de verdad (PostgREST) lo prueba el job `importador` de la CI.
import { describe, test, expect, vi } from 'vitest';
import { crearBase, enLotes, errorSeguro } from './base.js';
import { ErrorImportador } from './errores.js';

describe('enLotes', () => {
  test('parte por cantidad de filas y conserva el orden', () => {
    const filas = Array.from({ length: 1200 }, (_, i) => ({ i }));
    const lotes = enLotes(filas);
    expect(lotes.map(l => l.length)).toEqual([500, 500, 200]);
    expect(lotes.flat()).toEqual(filas);
  });

  test('parte por tamaño: una fila grande no comparte lote con otra que la haga pasar del máximo', () => {
    const grande = { x: 'a'.repeat(400) };
    const lotes = enLotes([grande, grande, grande], 500, 1000);
    expect(lotes.map(l => l.length)).toEqual([2, 1]);
  });

  test('una fila más grande que el máximo va sola, y sin filas no hay lotes', () => {
    expect(enLotes([{ x: 'a'.repeat(5000) }], 500, 1000)).toHaveLength(1);
    expect(enLotes([])).toEqual([]);
  });
});

describe('errorSeguro: los errores no llevan datos de las filas', () => {
  test('una violación de restricción dice cuál, pero no los valores que trae `details`', () => {
    const e = errorSeguro('escribir', 'cuentas', { status: 409, error: { code: '23505',
      message: 'duplicate key value violates unique constraint "cuentas_red_usuario_unica"',
      details: 'Key (red, usuario_norm)=(INSTA, usuario-secreto) already exists.' } });
    expect(e).toBeInstanceOf(ErrorImportador);
    expect(e.message).toContain('cuentas_red_usuario_unica');
    expect(e.message).toContain('código 23505');
    expect(e.message).not.toContain('usuario-secreto');
  });

  test('un error de datos (clase 22) ni siquiera muestra el mensaje: cita el valor que no calzó', () => {
    const e = errorSeguro('escribir', 'personas', { status: 400, error: { code: '22P02', message: 'invalid input syntax for type integer: "12345-SECRETO"' } });
    expect(e.message).not.toContain('SECRETO');
    expect(e.message).toContain('código 22P02');
  });

  test('si faltan las tablas, sugiere aplicar las migraciones', () => {
    const e = errorSeguro('leer', 'personas', { status: 404, error: { code: 'PGRST205', message: "Could not find the table 'public.personas' in the schema cache" } });
    expect(e.message).toMatch(/Aplicaste las migraciones/);
  });

  test('con una clave que no sirve (401 o 403) sugiere revisar SUPABASE_SECRET_KEY, y sin respuesta, la URL', () => {
    expect(errorSeguro('leer', 'personas', { status: 401, error: { code: '', message: 'Invalid API key' } }).message).toMatch(/SUPABASE_SECRET_KEY/);
    expect(errorSeguro('leer', 'personas', { status: 0, error: { code: '', message: 'TypeError: fetch failed' } }).message).toMatch(/SUPABASE_URL/);
  });
});

/* Un cliente de supabase-js de mentira: arma la consulta como el de verdad (encadenando) y la ejecuta al hacer await. */
const clienteDeMentira = (ejecutar) => {
  const llamadas = [];
  const from = tabla => {
    const consulta = { tabla, columnas: null, contar: false, orden: [], rango: null, accion: 'select', valores: null, opciones: null, filtros: [] };
    const q = {
      select(columnas, opciones) { consulta.columnas = columnas; consulta.contar = opciones?.count === 'exact'; return q; },
      order(columna) { consulta.orden.push(columna); return q; },
      range(desde, hasta) { consulta.rango = [desde, hasta]; return q; },
      upsert(valores, opciones) { Object.assign(consulta, { accion: 'upsert', valores, opciones }); return q; },
      insert(valores) { Object.assign(consulta, { accion: 'insert', valores }); return q; },
      update(valores) { Object.assign(consulta, { accion: 'update', valores }); return q; },
      eq(columna, valor) { consulta.filtros.push([columna, valor]); return q; },
      then(ok, ko) { llamadas.push(consulta); return Promise.resolve(ejecutar(consulta, llamadas.length)).then(ok, ko); },
    };
    return q;
  };
  return { from, llamadas };
};

describe('crearBase.leer', () => {
  // Una tabla de 2.500 filas con un servidor que entrega como máximo `maxRows` por pedido.
  const servidor = (total, maxRows) => (consulta) => {
    const [desde, hasta] = consulta.rango;
    const n = Math.max(0, Math.min(hasta - desde + 1, maxRows, total - desde));
    return { data: Array.from({ length: n }, (_, i) => ({ id: desde + i })), error: null, count: consulta.contar ? total : null, status: 200 };
  };

  test('lee de a 1.000 y junta todas las páginas, en orden', async () => {
    const cliente = clienteDeMentira(servidor(2500, 1000));
    const filas = await crearBase(cliente).leer('personas', ['id'], ['id']);
    expect(filas).toHaveLength(2500);
    expect(filas.map(f => f.id)).toEqual(Array.from({ length: 2500 }, (_, i) => i));
    expect(cliente.llamadas.map(l => l.rango)).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    // El conteo solo se pide en la primera página.
    expect(cliente.llamadas.map(l => l.contar)).toEqual([true, false, false]);
  });

  test('si el servidor entrega menos que lo pedido (max_rows más bajo), sigue hasta juntar el total', async () => {
    const cliente = clienteDeMentira(servidor(2500, 400));
    const filas = await crearBase(cliente).leer('personas', ['id'], ['id']);
    expect(filas).toHaveLength(2500);
  });

  test('una tabla vacía da una lista vacía con un solo pedido; ordena por todas las columnas pedidas', async () => {
    const cliente = clienteDeMentira(servidor(0, 1000));
    expect(await crearBase(cliente).leer('contactos', ['persona_id', 'rut'], ['persona_id', 'rut'])).toEqual([]);
    expect(cliente.llamadas).toHaveLength(1);
    expect(cliente.llamadas[0]).toMatchObject({ columnas: 'persona_id,rut', orden: ['persona_id', 'rut'] });
  });

  test('un error de la API se convierte en un ErrorImportador sin datos', async () => {
    const cliente = clienteDeMentira(() => ({ data: null, count: null, status: 404, error: { code: 'PGRST205', message: 'no está la tabla', details: 'DATO-SECRETO' } }));
    const e = await crearBase(cliente).leer('personas', ['id'], ['id']).catch(x => x);
    expect(e).toBeInstanceOf(ErrorImportador);
    expect(e.message).not.toContain('DATO-SECRETO');
  });

  test('reintenta un 503 y sigue; con un 400 no reintenta', async () => {
    vi.useFakeTimers();
    try {
      let n = 0;
      const cliente = clienteDeMentira(() => (++n < 3
        ? { data: null, count: null, status: 503, error: { code: '', message: 'caído' } }
        : { data: [{ id: 1 }], count: 1, error: null, status: 200 }));
      const promesa = crearBase(cliente).leer('personas', ['id'], ['id']);
      await vi.runAllTimersAsync();
      expect(await promesa).toEqual([{ id: 1 }]);
      expect(cliente.llamadas).toHaveLength(3);

      const malo = clienteDeMentira(() => ({ data: null, count: null, status: 400, error: { code: '22P02', message: 'x' } }));
      await expect(crearBase(malo).leer('personas', ['id'], ['id'])).rejects.toBeInstanceOf(ErrorImportador);
      expect(malo.llamadas).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });
});

describe('crearBase: escrituras', () => {
  const ok = () => ({ data: null, error: null, status: 201 });

  test('upsert manda los lotes con el onConflict de la tabla', async () => {
    const cliente = clienteDeMentira(ok);
    await crearBase(cliente).upsert('cuentas', Array.from({ length: 700 }, (_, i) => ({ i })), 'red,usuario_norm');
    expect(cliente.llamadas.map(l => l.valores.length)).toEqual([500, 200]);
    expect(cliente.llamadas.every(l => l.accion === 'upsert' && l.opciones.onConflict === 'red,usuario_norm')).toBe(true);
  });

  test('insertar no reintenta: repetir un insert que sí llegó duplicaría filas', async () => {
    const cliente = clienteDeMentira(() => ({ data: null, error: { code: '', message: 'caído' }, status: 503 }));
    await expect(crearBase(cliente).insertar('despachos', [{ a: 1 }])).rejects.toBeInstanceOf(ErrorImportador);
    expect(cliente.llamadas).toHaveLength(1);
  });

  test('actualizarPorId filtra por id', async () => {
    const cliente = clienteDeMentira(ok);
    await crearBase(cliente).actualizarPorId('despachos', 8, { producto: 'X' });
    expect(cliente.llamadas[0]).toMatchObject({ accion: 'update', valores: { producto: 'X' }, filtros: [['id', 8]] });
  });
});
