// S99: repo.js contra un cliente de supabase-js falso que anota cada consulta (tabla, filtros, rango). Lo de verdad lo
// confirma la CI con el Supabase local; acá se revisa qué se pide y con qué cliente.
import { describe, test, expect } from 'vitest';
import { crearRepo } from './repo.js';
import { crearRepoHistorias } from './repo-historias.js';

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
    auth: {
      getUser: async t => (t === 'tok-ok' ? { data: { user: { id: 'u1' } }, error: null } : { data: null, error: { status: 401 } }),
      // S109: los factores de cada cuenta (u-cod: uno verificado; u-sin: uno sin verificar; u-mal: no se pudo leer)
      admin: { mfa: { listFactors: async ({ userId }) => (userId === 'u-mal' ? { data: null, error: { status: 500 } }
        : { data: { factors: userId === 'u-cod' ? [{ id: 'f1', status: 'verified' }]
          : userId === 'u-sin' ? [{ id: 'f2', status: 'unverified' }] : [] }, error: null }) } },
    },
  };
  return cliente;
};
const paso = (q, metodo) => q.pasos.find(p => p[0] === metodo);

describe('sesionViva (S118)', () => {
  const con = (data, error = null) => crearRepo(clienteFalso(), { comoUsuario: () => clienteFalso(() => ({ data, error })) });
  test('con la fila de config_equipo: viva; sin fila: no; si la base falla, lanza (500 con registro, no un 401)', async () => {
    expect(await con({ id: true }).sesionViva('tok-ok')).toBe(true);
    expect(await con(null).sesionViva('tok-ok')).toBe(false);
    await expect(con(null, { code: '500' }).sesionViva('tok-ok')).rejects.toThrow('500');
  });
});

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
  // S102: el tope propio de una campaña (campanas.extra.tope_captura_usd) viaja con las activas y se lee para el manual
  test('campanasActivas trae el tope propio de cada campaña (solo esa llave de extra)', async () => {
    const admin = clienteFalso(() => ({ data: [{ id: 'c1', desde: null, hasta: null, tope_captura_usd: 3 }], error: null }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    expect(await repo.campanasActivas()).toEqual([{ id: 'c1', desde: null, hasta: null, tope_captura_usd: 3 }]);
    expect(paso(admin.consultas[0], 'select')[1]).toBe('id, desde, hasta, tope_captura_usd:extra->tope_captura_usd');
  });
  test('topePropio: el de esa campaña, o null', async () => {
    const admin = clienteFalso(q => ({ data: paso(q, 'eq')[2] === 'c1' ? { tope_captura_usd: 2.5 } : null, error: null }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    expect(await repo.topePropio('c1')).toBe(2.5);
    expect(await repo.topePropio('c9')).toBe(null);
    expect(admin.consultas[0].tabla).toBe('campanas');
    expect(paso(admin.consultas[0], 'select')[1]).toBe('tope_captura_usd:extra->tope_captura_usd');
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

  // ---------- S109 ----------
  test('reservarCaptura llama a la RPC reservar_captura y devuelve lo reservado (0 si no hay saldo)', async () => {
    const admin = clienteFalso(q => ({ data: q.args?.p_id === 1 ? 1.25 : 0, error: null }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    expect(await repo.reservarCaptura(1, { pedido: 2, minimo: 0.1, topeCampana: 6 })).toBe(1.25);
    expect(await repo.reservarCaptura(2, { pedido: 2, minimo: 0.15 })).toBe(0);
    expect(admin.rpcs).toEqual([['reservar_captura', { p_id: 1, p_pedido: 2, p_minimo: 0.1, p_tope_campana: 6 }],
      ['reservar_captura', { p_id: 2, p_pedido: 2, p_minimo: 0.15, p_tope_campana: null }]]);
  });
  test('crearCaptura: si choca con la manual en vuelo (23505) lanza CapturaEnVuelo; otro error, la lectura de siempre', async () => {
    const choca = crearRepo(clienteFalso(() => ({ data: null, error: { code: '23505',
      message: 'duplicate key value violates unique constraint "capturas_manual_en_vuelo_uidx"' } })), { comoUsuario: () => clienteFalso() });
    await expect(choca.crearCaptura({ motivo: 'manual' })).rejects.toMatchObject({ name: 'CapturaEnVuelo' });
    const mal = crearRepo(clienteFalso(() => ({ data: null, error: { code: 'XX000', message: 'interno' } })), { comoUsuario: () => clienteFalso() });
    await expect(mal.crearCaptura({ motivo: 'manual' })).rejects.toThrow(/^lectura de capturas$/);
    const bien = crearRepo(clienteFalso(() => ({ data: { id: 7 }, error: null })), { comoUsuario: () => clienteFalso() });
    expect(await bien.crearCaptura({ motivo: 'manual' })).toBe(7);
  });
  test('tieneCodigo: un factor verificado; si no se pueden leer los factores, se da por que sí (se exige)', async () => {
    const repo = crearRepo(clienteFalso(), { comoUsuario: () => clienteFalso() });
    expect(await repo.tieneCodigo('u-cod')).toBe(true);
    expect(await repo.tieneCodigo('u-sin')).toBe(false);
    expect(await repo.tieneCodigo('u-nada')).toBe(false);
    expect(await repo.tieneCodigo('u-mal')).toBe(true);
  });

  // ---------- S101: perfiles ----------
  test('propuestas abiertas: borrador o enviada; sus personas, sin repetir', async () => {
    const admin = clienteFalso(() => ({ data: [{ seleccion: ['p1', 'p2'] }, { seleccion: ['p2', 3, null] }, { seleccion: 'x' }], error: null }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    expect(await repo.personasDePropuestasAbiertas()).toEqual(['p1', 'p2', '3']);
    const q = admin.consultas[0];
    expect(q.tabla).toBe('propuestas');
    expect(paso(q, 'select')).toEqual(['select', 'seleccion']);
    expect(paso(q, 'in')).toEqual(['in', 'estado', ['borrador', 'enviada']]);
  });
  test('las cuentas de perfiles: solo Instagram y TikTok, con lo que hace falta (nunca contacto ni audiencia)', async () => {
    const admin = clienteFalso(() => ({ data: [], error: null }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    await repo.cuentasParaPerfiles(['p1']);
    await repo.cuentasBase();
    await repo.cuentasPerfilPorIds([4, 5]);
    for (const q of admin.consultas) {
      expect(q.tabla).toBe('cuentas');
      expect(paso(q, 'select')).toEqual(['select', 'id, persona_id, red, usuario_norm, seg, extra']);
    }
    expect(paso(admin.consultas[0], 'in')).toEqual(['in', 'persona_id', ['p1']]);
    expect(admin.consultas[1].pasos.filter(p => p[0] === 'in')).toEqual([['in', 'red', ['INSTA', 'TIK_TOK']]]);
    expect(paso(admin.consultas[2], 'in')).toEqual(['in', 'id', [4, 5]]);
  });
  test('piezasPorIds y las cuentas por persona o por id van de a 200 ids, con sus filtros, y juntan lo que vuelve', async () => {
    const admin = clienteFalso(q => ({ data: [{ id: paso(q, 'in')[2][0] }], error: null }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    const ids = Array.from({ length: 450 }, (_, i) => i + 1);
    expect(await repo.piezasPorIds(ids)).toEqual([{ id: 1 }, { id: 201 }, { id: 401 }]);
    expect(admin.consultas.map(q => [q.tabla, paso(q, 'in')[1], paso(q, 'in')[2].length])).toEqual([
      ['piezas', 'id', 200], ['piezas', 'id', 200], ['piezas', 'id', 50]]);
    admin.consultas.length = 0;
    expect(await repo.cuentasParaPerfiles(ids.slice(0, 201).map(String))).toEqual([{ id: '1' }, { id: '201' }]);
    expect(admin.consultas.map(q => q.pasos.filter(p => p[0] === 'in').map(p => [p[1], p[2].length]))).toEqual([
      [['persona_id', 200], ['red', 2]], [['persona_id', 1], ['red', 2]]]);
    expect(admin.consultas.every(q => paso(q, 'order')?.[1] === 'id')).toBe(true);
    admin.consultas.length = 0;
    expect(await repo.cuentasPerfilPorIds(ids.slice(0, 201))).toEqual([{ id: 1 }, { id: 201 }]);
    expect(admin.consultas.map(q => paso(q, 'in')[2].length)).toEqual([200, 1]);
    expect(await repo.piezasPorIds([])).toEqual([]);
  });
  test('una lectura por trozos que falla lanza sin el mensaje de la base', async () => {
    const admin = clienteFalso(() => ({ data: null, error: { message: 'detalle de la base' } }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    await expect(repo.piezasPorIds([1])).rejects.toThrow(/^lectura de piezas$/);
    await expect(repo.cuentasPerfilPorIds([1])).rejects.toThrow(/^lectura de cuentas$/);
  });
  test('guardarPerfiles: un upsert por (cuenta_id, fecha), así queda una por cuenta y día', async () => {
    const admin = clienteFalso(() => ({ data: null, error: null }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    expect(await repo.guardarPerfiles([{ cuenta_id: 1, fecha: '2026-11-16', seguidores: 10 }])).toEqual({});
    const q = admin.consultas[0];
    expect(q.tabla).toBe('perfiles_metricas');
    expect(paso(q, 'upsert')).toEqual(['upsert', [{ cuenta_id: 1, fecha: '2026-11-16', seguidores: 10 }], { onConflict: 'cuenta_id,fecha' }]);
    const mal = crearRepo(clienteFalso(() => ({ data: null, error: { code: '23514', message: 'x' } })), { comoUsuario: () => clienteFalso() });
    expect(await mal.guardarPerfiles([{ cuenta_id: 1 }])).toEqual({ error: { code: '23514' } });
  });
  test('actualizarCuenta escribe solo seg y extra; recalcularSegPersonas llama a la RPC de S101', async () => {
    const admin = clienteFalso(() => ({ data: 1, error: null }));
    const repo = crearRepo(admin, { comoUsuario: () => clienteFalso() });
    expect(await repo.actualizarCuenta(3, { seg: 10, extra: { seg_fuente: 'apify' }, red: 'X' })).toEqual({});
    expect(paso(admin.consultas[0], 'update')).toEqual(['update', { seg: 10, extra: { seg_fuente: 'apify' } }]);
    expect(paso(admin.consultas[0], 'eq')).toEqual(['eq', 'id', 3]);
    await repo.recalcularSegPersonas(['p1', 'p2']);
    expect(admin.rpcs).toEqual([['recalcular_seg_personas', { p_personas: ['p1', 'p2'] }]]);
  });
  test('index.ts junta repo.js con repo-historias.js: ningún nombre se repite (uno pisaría al otro en silencio)', () => {
    const a = Object.keys(crearRepo(clienteFalso(), { comoUsuario: () => clienteFalso() }));
    const b = Object.keys(crearRepoHistorias(clienteFalso()));
    expect(a.filter(k => b.includes(k))).toEqual([]);
  });
});
