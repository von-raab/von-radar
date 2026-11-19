// S99: repo.js contra un cliente de supabase-js falso que anota cada consulta (tabla, filtros, rango). Lo de verdad lo
// confirma la CI con el Supabase local; acá se revisa qué se pide y con qué cliente.
import { describe, test, expect } from 'vitest';
import { crearRepo } from './repo.js';

/** Un cliente falso: cada `from()` arma una consulta que, al esperarla, responde con `responder(consulta)`. */
const clienteFalso = (responder = () => ({ data: [], error: null })) => {
  const consultas = [];
  const rpcs = [];
  const cliente = {
    consultas, rpcs,
    from: tabla => {
      const q = { tabla, pasos: [] };
      consultas.push(q);
      const b = new Proxy({}, {
        get: (_, metodo) => {
          if (metodo === 'then') return (ok, mal) => Promise.resolve(responder(q)).then(ok, mal);
          return (...args) => { q.pasos.push([metodo, ...args]); return b; };
        },
      });
      return b;
    },
    rpc: async (nombre, args) => { rpcs.push([nombre, args]); return responder({ rpc: nombre, args }); },
    auth: { getUser: async t => (t === 'tok-ok' ? { data: { user: { id: 'u1' } }, error: null } : { data: null, error: { status: 401 } }) },
  };
  return cliente;
};
const paso = (q, metodo) => q.pasos.find(p => p[0] === metodo);

describe('repo de la captura', () => {
  test('campanaVisible consulta con el cliente de la persona (su RLS), nunca con la clave secreta', async () => {
    const admin = clienteFalso();
    const suyo = clienteFalso(() => ({ data: { id: 'c1' }, error: null }));
    const tokens = [];
    const repo = crearRepo(admin, { comoUsuario: t => { tokens.push(t); return suyo; } });
    expect(await repo.campanaVisible('tok-ok', 'c1')).toBe(true);
    expect(tokens).toEqual(['tok-ok']);
    expect(admin.consultas).toEqual([]);
    expect(suyo.consultas[0].tabla).toBe('campanas');
    expect(paso(suyo.consultas[0], 'eq')).toEqual(['eq', 'id', 'c1']);
    const nada = crearRepo(admin, { comoUsuario: () => clienteFalso(() => ({ data: null, error: null })) });
    expect(await nada.campanaVisible('tok-ok', 'c2')).toBe(false);
    const error = crearRepo(admin, { comoUsuario: () => clienteFalso(() => ({ data: null, error: { code: '42501' } })) });
    expect(await error.campanaVisible('tok-ok', 'c2')).toBe(false);
  });
  test('usuarioDeToken valida con Auth', async () => {
    const repo = crearRepo(clienteFalso(), { comoUsuario: () => clienteFalso() });
    expect(await repo.usuarioDeToken('tok-ok')).toEqual({ id: 'u1', aal: 'aal1' });
    expect(await repo.usuarioDeToken('tok-malo')).toBe(null);
  });
  test('reclamar marca la corrida solo si sigue abierta y libre (o con la marca vencida)', async () => {
    const admin = clienteFalso(() => ({ data: [{ id: 7 }], error: null }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    expect(await repo.reclamar(7, '2026-11-17T12:30:00.000Z')).toBe(true);
    const q = admin.consultas[0];
    expect(q.tabla).toBe('capturas');
    expect(paso(q, 'update')[1]).toHaveProperty('terminada');
    expect(paso(q, 'eq')).toEqual(['eq', 'id', 7]);
    expect(paso(q, 'in')).toEqual(['in', 'estado', ['pendiente', 'corriendo']]);
    expect(paso(q, 'or')).toEqual(['or', 'terminada.is.null,terminada.lt.2026-11-17T12:30:00.000Z']);
    const otro = crearRepo(clienteFalso(() => ({ data: [], error: null })), { comoUsuario: () => clienteFalso() });
    expect(await otro.reclamar(7, '2026-11-17T12:30:00.000Z')).toBe(false);
  });
  test('piezasDeCampanas trae todas, de a 1000', async () => {
    const admin = clienteFalso(q => {
      const [, desde] = paso(q, 'range');
      return { data: Array.from({ length: desde === 0 ? 1000 : 3 }, (_, i) => ({ id: desde + i })), error: null };
    });
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    expect(await repo.piezasDeCampanas(['c1'])).toHaveLength(1003);
    expect(admin.consultas.map(q => paso(q, 'range'))).toEqual([['range', 0, 999], ['range', 1000, 1999]]);
    expect(paso(admin.consultas[0], 'in')).toEqual(['in', 'campana_id', ['c1']]);
  });
  test('una lectura que falla lanza; una escritura de pieza que falla devuelve {error}', async () => {
    const admin = clienteFalso(() => ({ data: null, error: { code: 'XX000', message: 'detalle interno' } }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    await expect(repo.config()).rejects.toThrow();
    await expect(repo.config()).rejects.not.toThrow(/interno/);
    expect(await repo.actualizarPieza(1, { likes: 3 })).toEqual({ error: { code: 'XX000' } });
  });
  test('lo gastado sale de las RPC de S98', async () => {
    const admin = clienteFalso(q => (q.rpc === 'estado_captura' ? { data: { gastado_mes: 1.25 }, error: null } : { data: 0.5, error: null }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    expect(await repo.gastoMes()).toBe(1.25);
    expect(await repo.gastoCampana('c1')).toBe(0.5);
    expect(admin.rpcs).toEqual([['estado_captura', undefined], ['gasto_campana', { p_campana: 'c1' }]]);
  });
});
