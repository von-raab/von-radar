import { describe, test, expect } from 'vitest';
import { revisarEntorno, repositorioSupabase } from '../supabase.js';

const SECRETA = 'sb_secret_deprueba';
const ENTORNO = { SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_CLAVE_SECRETA: SECRETA };

describe('revisarEntorno', () => {
  test('devuelve url y clave cuando están las dos', () => {
    expect(revisarEntorno(ENTORNO)).toEqual({ url: ENTORNO.SUPABASE_URL, clave: SECRETA });
  });

  test('falla nombrando la variable que falta', () => {
    expect(() => revisarEntorno({ SUPABASE_URL: 'http://x' }))
      .toThrow(/SUPABASE_CLAVE_SECRETA/);
    expect(() => revisarEntorno({ SUPABASE_CLAVE_SECRETA: SECRETA }))
      .toThrow(/SUPABASE_URL/);
  });

  test('rechaza la clave publicable: con RLS no podría escribir', () => {
    expect(() => revisarEntorno({ ...ENTORNO, SUPABASE_CLAVE_SECRETA: 'sb_publishable_xxx' }))
      .toThrow(/publicable/i);
  });

  test('rechaza una clave anon antigua', () => {
    const jwt = 'a.' + Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url') + '.b';
    expect(() => revisarEntorno({ ...ENTORNO, SUPABASE_CLAVE_SECRETA: jwt }))
      .toThrow(/anon/i);
  });

  test('acepta una clave service_role antigua', () => {
    const jwt = 'a.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')
      + '.b';
    expect(revisarEntorno({ ...ENTORNO, SUPABASE_CLAVE_SECRETA: jwt }).clave).toBe(jwt);
  });
});

/* Doble de PostgREST: responde por páginas, como la Data API. */
function clienteFalso(tablas, { errorEn } = {}) {
  const llamadas = [];
  return {
    llamadas,
    from(tabla) {
      const estado = { tabla, filtros: {} };
      const api = {
        select(columnas, opciones = {}) {
          estado.columnas = columnas; estado.head = !!opciones.head;
          estado.count = opciones.count;
          return api;
        },
        eq(col, val) { estado.filtros[col] = val; return api; },
        order() { return api; },
        /* El builder de PostgREST se espera directo cuando se pide solo el conteo. */
        then(resolver, rechazar) {
          llamadas.push({ ...estado, tipo: 'contar' });
          if (errorEn === tabla) return Promise.resolve({ count: null, error: { message: 'no' } })
            .then(resolver, rechazar);
          const n = (tablas[tabla] || []).filter(f => f.origen === estado.filtros.origen).length;
          return Promise.resolve({ count: n, error: null }).then(resolver, rechazar);
        },
        range(desde, hasta) {
          llamadas.push({ ...estado, tipo: 'leer', desde, hasta });
          if (errorEn === tabla) return Promise.resolve({ data: null, error: { message: 'no' } });
          const todas = (tablas[tabla] || []).filter(f => f.origen === estado.filtros.origen);
          return Promise.resolve({ data: todas.slice(desde, hasta + 1), error: null });
        },
        upsert(filas, opciones) {
          llamadas.push({ tabla, tipo: 'upsert', n: filas.length, onConflict: opciones.onConflict });
          if (errorEn === tabla) return Promise.resolve({ error: { message: 'no' } });
          return Promise.resolve({ error: null });
        },
      };
      return api;
    },
  };
}

describe('repositorioSupabase', () => {
  const muchas = n => Array.from({ length: n },
    (_, i) => ({ id: 'IG:' + i, origen: 'import' }));

  test('lee por páginas hasta traer todas las filas importadas', async () => {
    const cliente = clienteFalso({ personas: muchas(2500) });
    const repo = repositorioSupabase(cliente, { pagina: 1000 });

    const filas = await repo.leer('personas');

    expect(filas).toHaveLength(2500);
    expect(cliente.llamadas.filter(l => l.tipo === 'leer')).toHaveLength(3);
  });

  test('no lee lo que creó el equipo a mano', async () => {
    const cliente = clienteFalso({
      personas: [...muchas(2), { id: 'MAN:1', origen: 'manual' }] });

    expect(await repositorioSupabase(cliente).leer('personas')).toHaveLength(2);
  });

  test('escribe con la clave natural de la tabla como onConflict', async () => {
    const cliente = clienteFalso({});
    await repositorioSupabase(cliente).escribir('cuentas', [{ red: 'INSTA' }],
      ['red', 'usuario_norm']);

    expect(cliente.llamadas.at(-1))
      .toMatchObject({ tabla: 'cuentas', tipo: 'upsert', onConflict: 'red,usuario_norm' });
  });

  test('cuenta solo lo importado', async () => {
    const cliente = clienteFalso({
      personas: [...muchas(3), { id: 'MAN:1', origen: 'manual' }] });

    expect(await repositorioSupabase(cliente).contar('personas')).toBe(3);
  });

  test('un error de la base corta la corrida diciendo la tabla', async () => {
    const cliente = clienteFalso({ personas: [] }, { errorEn: 'personas' });

    await expect(repositorioSupabase(cliente).leer('personas')).rejects.toThrow(/personas/);
  });
});
