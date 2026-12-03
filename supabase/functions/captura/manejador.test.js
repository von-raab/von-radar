// S99: la Edge Function `captura`, sin red: el manejador con un repositorio en memoria (el de verdad es repo.js) y un
// cliente de Apify de mentira que responde con los fixtures sintéticos. Nada llama a Apify.
import { describe, test, expect, beforeEach, vi } from 'vitest';
import { crearManejador } from './manejador.js';
import { fixture, CRON, WEBHOOK, URL_WEBHOOK, capturasEnMemoria, apifyFalso, gastoDe } from './fixtures/falsos.js';

const ORIGEN = 'https://von-radar.vercel.app';

/** Un repositorio en memoria con la misma interfaz que repo.js. */
const repoFalso = () => {
  const ahora = { t: new Date('2026-11-17T13:00:00Z') };
  const tokens = new Map([['tok-admin', { id: 'u-admin', aal: 'aal2' }], ['tok-equipo', { id: 'u-eq', aal: 'aal1' }],
    ['tok-admin-aal1', { id: 'u-admin', aal: 'aal1' }], ['tok-nadie', { id: 'u-nadie', aal: 'aal1' }],
    ['tok-admin2-aal1', { id: 'u-admin2', aal: 'aal1' }], ['tok-eqcod-aal1', { id: 'u-eqcod', aal: 'aal1' }],
    ['tok-eqcod', { id: 'u-eqcod', aal: 'aal2' }]]);
  const miembros = new Map([['u-admin', { rol: 'admin' }], ['u-eq', { rol: 'equipo' }], ['u-admin2', { rol: 'admin' }],
    ['u-eqcod', { rol: 'equipo' }]]);
  // S109 (SB-04): quién tiene un código (factor) verificado. u-admin2 es un admin que todavía no lo activa.
  const conCodigo = new Set(['u-admin', 'u-eqcod']);
  // lo que la RLS de cada persona deja ver
  const visibles = new Map([['tok-admin', new Set(['c1', 'c2', 'c3'])], ['tok-admin-aal1', new Set(['c1', 'c2', 'c3'])],
    ['tok-admin2-aal1', new Set(['c1', 'c2', 'c3'])], ['tok-equipo', new Set(['c1'])], ['tok-eqcod', new Set(['c1'])]]);
  const config = { encendida: true, historias: true, posts: true, perfiles_activos: true, perfiles_base: false,
    tope_mes_usd: 20, tope_campana_usd: 6, tope_corrida_usd: 2, cierre_dias: 2, enfriar_horas: 6 };
  const configEquipo = { formulas: {}, cfg: { emv_imp: 2 }, bench: { emv_imp: 3 } };
  const campanas = [
    { id: 'c1', desde: '2026-11-01', hasta: '2026-11-30' },
    { id: 'c2', desde: '2026-10-01', hasta: '2026-11-15' },   // cierra hoy (15 + 2)
    { id: 'c3', desde: '2026-12-01', hasta: '2026-12-31' },   // futura
  ];
  const piezas = new Map([
    [1, { id: 1, persona_id: 'p1', campana_id: 'c1', red: 'INSTA', tipo: 'reel', fecha: null, link: 'https://www.instagram.com/reel/SINT01reel/',
      impresiones: null, alcance: null, likes: null, comentarios: null, compartidos: null, er: null, emv: null, extra: {} }],
    [2, { id: 2, persona_id: 'p2', campana_id: 'c1', red: 'INSTA', tipo: 'post', fecha: '2026-11-03', link: 'https://www.instagram.com/p/SINT02foto/',
      impresiones: 9000, alcance: 4000, likes: 10, comentarios: 1, compartidos: 3, er: null, emv: null, extra: { nota: 'del equipo' } }],
    [3, { id: 3, persona_id: 'p3', campana_id: 'c1', red: 'TIK_TOK', tipo: 'video', fecha: null, link: 'https://vm.tiktok.com/ZMsint01/',
      impresiones: null, alcance: null, likes: null, comentarios: null, compartidos: null, er: null, emv: null, extra: {} }],
    [4, { id: 4, persona_id: 'p4', campana_id: 'c1', red: 'TIK_TOK', tipo: 'video', fecha: null, link: 'https://vm.tiktok.com/ZMnoresuelve/',
      impresiones: null, alcance: null, likes: null, comentarios: null, compartidos: null, er: null, emv: null, extra: {} }],
    [5, { id: 5, persona_id: 'p1', campana_id: 'c1', red: 'YOUTUBE', tipo: 'video', fecha: null, link: 'https://www.youtube.com/watch?v=abc',
      impresiones: null, alcance: null, likes: null, comentarios: null, compartidos: null, er: null, emv: null, extra: {} }],
    [6, { id: 6, persona_id: 'p5', campana_id: 'c2', red: 'TIK_TOK', tipo: 'video', fecha: '2026-11-06', link: 'https://www.tiktok.com/@sintetica_05/video/7300000000000000002',
      impresiones: null, alcance: null, likes: null, comentarios: null, compartidos: null, er: null, emv: null, extra: {} }],
    [7, { id: 7, persona_id: 'p6', campana_id: 'c2', red: 'INSTA', tipo: 'post', fecha: '2026-08-01', link: 'https://www.instagram.com/p/SINT99vieja/',
      impresiones: null, alcance: null, likes: null, comentarios: null, compartidos: null, er: null, emv: null, extra: {} }],
  ]);
  const cuentas = [{ persona_id: 'p1', red: 'INSTA', seg: 10000 }, { persona_id: 'p2', red: 'INSTA', seg: 0 }];
  const personas = [{ id: 'p2', seg: 5000 }];
  const capturas = new Map();
  const reparto = [];
  const escrituras = [];
  return {
    ahora, tokens, miembros, visibles, ajustes: config, equipo: configEquipo, campanas, piezas, capturas, reparto, escrituras,
    exigir: { valor: true },
    usuarioDeToken: async t => (tokens.has(t) ? { ...tokens.get(t) } : null),
    // S118: la base ya no cuenta como miembro a quien está en `vencidas` (sesión de más de sesion_dias, o borrada)
    vencidas: new Set(),
    sesionViva: async function (t) { return !this.vencidas.has(t); },
    miembroPorUserId: async id => miembros.get(id) || null,
    exigirCodigo: async function () { return this.exigir.valor; },
    tieneCodigo: async id => conCodigo.has(id),
    campanaVisible: async (token, cid) => !!visibles.get(token)?.has(cid),
    config: async () => ({ ...config }),
    configEquipo: async () => configEquipo,
    // S109: como private.gasto_mes / gasto_campana: lo de las corridas en vuelo cuenta su tope (y su parte por ítems)
    gastoMes: async () => [...capturas.values()].reduce((a, k) => a + gastoDe(k), 0),
    gastoCampana: async cid => [...capturas.values()].filter(k => k.campana_id === cid).reduce((a, k) => a + gastoDe(k), 0)
      + reparto.filter(r => r.campana_id === cid && capturas.get(r.captura_id)?.campana_id !== cid).reduce((a, r) => {
        const k = capturas.get(r.captura_id);
        if (k?.costo_usd != null || !['pendiente', 'corriendo'].includes(k?.estado)) return a + r.costo_usd;
        const total = reparto.filter(x => x.captura_id === k.id).reduce((t, x) => t + x.items, 0);
        return a + (total ? (k.tope_usd || 0) * r.items / total : 0);
      }, 0),
    ultimaManual: async cid => {
      const l = [...capturas.values()].filter(k => k.campana_id === cid && k.motivo === 'manual'
        && ['pendiente', 'corriendo', 'terminada'].includes(k.estado)).sort((a, b) => b.creada.localeCompare(a.creada));
      return l[0]?.creada || null;
    },
    campanasActivas: async () => campanas.map(c => ({ ...c })),
    topePropio: async cid => campanas.find(c => c.id === cid)?.tope_captura_usd ?? null,
    piezasDeCampanas: async cids => [...piezas.values()].filter(p => cids.includes(p.campana_id)).map(p => ({ ...p })),
    piezasPorIds: async ids => [...piezas.values()].filter(p => ids.includes(p.id)).map(p => ({ ...p })),
    seguidores: async ids => ({ cuentas: cuentas.filter(c => ids.includes(c.persona_id)), personas: personas.filter(p => ids.includes(p.id)) }),
    ...capturasEnMemoria({ ahora, capturas, reparto }),
    capturasPorReconciliar: async antes => [...capturas.values()].filter(k =>
      (['pendiente', 'corriendo'].includes(k.estado) && k.creada < antes)
      || (['terminada', 'fallida'].includes(k.estado) && k.run_id && !k.costo_final)).map(k => ({ ...k })),
    actualizarPieza: async (id, cambios) => { escrituras.push({ id, cambios }); Object.assign(piezas.get(id), cambios); return {}; },
    limpiar: async antes => {
      let borradas = 0;
      for (const [id, k] of capturas) if (k.creada < antes) { capturas.delete(id); borradas++; }
      return borradas;
    },
  };
};

/** Apify de mentira: corridas que se crean y se leen desde los fixtures. */
const apifyDePiezas = () => apifyFalso({ dataset: a => (a.includes('tiktok') ? 'ds-tt' : 'ds-ig'),
  items: { 'ds-ig': fixture('instagram-posts.json'), 'ds-tt': fixture('tiktok-videos.json') },
  limites: { maxMensualUsd: 25, usadoMesUsd: 3.2 }, anotarCorridas: true });

const resolverCorto = async link => (link.includes('ZMsint01')
  ? 'https://www.tiktok.com/@sintetica_03/video/7300000000000000001?_r=1' : null);

let repo, apify, manejar;
const armar = ({ conApify = true } = {}) => {
  repo = repoFalso();
  apify = conApify ? apifyDePiezas() : null;
  manejar = crearManejador({ repo, apify, secretos: { cron: CRON, webhook: WEBHOOK }, webhookUrl: URL_WEBHOOK,
    resolverCorto, ahora: () => repo.ahora.t });
};
beforeEach(() => armar());

const pedir = async (cuerpo, { token = 'tok-equipo', ruta = '', headers = {}, metodo = 'POST' } = {}) => {
  const r = await manejar(new Request(`https://sintetico.supabase.co/functions/v1/captura${ruta}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Origin: ORIGEN, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: metodo === 'POST' ? (typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)) : undefined,
  }));
  const texto = await r.text();
  return { status: r.status, cuerpo: texto ? JSON.parse(texto) : null, headers: r.headers };
};
const cron = (tipo, secreto = CRON) => pedir({ accion: 'programada', tipo }, { token: '', headers: { 'x-radar-cron': secreto } });
const webhook = (runId, secreto = WEBHOOK) => pedir({ eventType: 'ACTOR.RUN.SUCCEEDED', eventData: { actorRunId: runId },
  resource: { id: runId, status: 'SUCCEEDED' } }, { token: '', ruta: '/webhook', headers: { 'x-radar-webhook': secreto } });
/** Termina en Apify (de mentira) la corrida `id` con el fixture del run. */
const terminar = (id, nombre = 'run-terminado.json') => {
  const f = fixture(nombre).data;
  const k = apify.corridas.get(id);
  apify.corridas.set(id, { ...k, status: f.status, usageTotalUsd: f.usageTotalUsd });
};

describe('sin APIFY_TOKEN, todo responde "no configurado"', () => {
  beforeEach(() => armar({ conApify: false }));
  test('estado → {configurado: false} y nada más', async () => {
    expect(await pedir({ accion: 'estado' })).toMatchObject({ status: 200, cuerpo: { configurado: false } });
    expect(Object.keys((await pedir({ accion: 'estado' })).cuerpo)).toEqual(['configurado']);
  });
  test('actualizar, probar, programada y webhook → motivo no_configurado, sin escribir nada', async () => {
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo).toEqual({ ok: false, motivo: 'no_configurado' });
    expect((await pedir({ accion: 'probar' }, { token: 'tok-admin' })).cuerpo).toEqual({ ok: false, motivo: 'no_configurado' });
    for (const tipo of ['posts_semanal', 'posts_cierre', 'reconciliar', 'historias', 'perfiles'])
      expect((await cron(tipo)).cuerpo, tipo).toEqual({ ok: false, motivo: 'no_configurado' });
    expect((await webhook('run_x')).cuerpo).toEqual({ ok: false, motivo: 'no_configurado' });
    expect(repo.capturas.size).toBe(0);
    expect(repo.escrituras).toEqual([]);
  });
  test('limpiar sí corre (la retención no necesita el token)', async () => {
    expect((await cron('limpiar')).cuerpo).toEqual({ ok: true, borradas: 0, imagenes: 0 });
  });
  test('igual exige la sesión y el secreto', async () => {
    expect((await pedir({ accion: 'estado' }, { token: '' })).status).toBe(401);
    expect((await cron('posts_semanal', 'malo')).status).toBe(401);
  });
});

describe('autenticación', () => {
  test('sin sesión → 401; sesión vencida → 401', async () => {
    expect(await pedir({ accion: 'estado' }, { token: '' })).toMatchObject({ status: 401, cuerpo: { ok: false, motivo: 'no_autorizado' } });
    expect((await pedir({ accion: 'estado' }, { token: 'tok-falso' })).status).toBe(401);
    // S118: Auth lo reconoce, pero la base ya no lo cuenta como miembro (más de sesion_dias)
    repo.vencidas.add('tok-admin');
    expect((await pedir({ accion: 'estado' }, { token: 'tok-admin' })).status).toBe(401);
    repo.vencidas.delete('tok-admin');
  });
  test('S118: si la base no responde al preguntar por la sesión → 500 con registro (no un 401 que saque a todos)', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    repo.sesionViva = async () => { throw Object.assign(new Error('500'), { name: 'ErrorConfigEquipo' }); };
    expect((await pedir({ accion: 'estado' }, { token: 'tok-admin' })).status).toBe(500);
    expect(espia.mock.calls.flat().join(' ')).toContain('ErrorConfigEquipo');
    espia.mockRestore();
  });
  test('el JWT de quien no es miembro → 403', async () => {
    expect(await pedir({ accion: 'estado' }, { token: 'tok-nadie' })).toMatchObject({ status: 403, cuerpo: { motivo: 'no_autorizado' } });
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' }, { token: 'tok-nadie' })).status).toBe(403);
  });
  test('una campaña que la RLS de esa persona no deja ver → 403, sin pedir nada', async () => {
    expect(await pedir({ accion: 'actualizar', campana_id: 'c2' })).toMatchObject({ status: 403, cuerpo: { motivo: 'no_autorizado' } });
    expect(apify.llamadas).toEqual([]);
  });
  test('cron con secreto malo o sin él → 401', async () => {
    expect((await cron('posts_semanal', 'otro-secreto')).status).toBe(401);
    expect((await cron('posts_semanal', '')).status).toBe(401);
    expect((await pedir({ accion: 'programada', tipo: 'posts_semanal' })).status).toBe(401);   // un JWT no sirve
  });
  test('sin CAPTURA_CRON_SECRET en el entorno, ningún cron pasa', async () => {
    manejar = crearManejador({ repo, apify, secretos: { cron: '', webhook: WEBHOOK }, webhookUrl: URL_WEBHOOK, resolverCorto,
      ahora: () => repo.ahora.t });
    expect((await cron('posts_semanal', '')).status).toBe(401);
  });
  test('webhook con secreto malo → 401', async () => {
    expect((await webhook('run_1', 'malo')).status).toBe(401);
    expect((await webhook('run_1', '')).status).toBe(401);
  });
  test('probar es solo de admin, con su código si se exige', async () => {
    expect((await pedir({ accion: 'probar' })).status).toBe(403);
    expect((await pedir({ accion: 'probar' }, { token: 'tok-admin-aal1' })).status).toBe(403);
    expect(await pedir({ accion: 'probar' }, { token: 'tok-admin' }))
      .toMatchObject({ status: 200, cuerpo: { ok: true, plan: 'STARTER', limites: { maxMensualUsd: 25, usadoMesUsd: 3.2 } } });
  });
  test('OPTIONS responde CORS; otro método, 405; una acción desconocida, 400', async () => {
    const r = await manejar(new Request('https://sintetico.supabase.co/functions/v1/captura', { method: 'OPTIONS', headers: { Origin: ORIGEN } }));
    expect(r.status).toBe(204);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGEN);
    expect((await pedir(null, { metodo: 'GET' })).status).toBe(405);
    expect((await pedir({ accion: 'borrar_todo' })).status).toBe(400);
    expect((await pedir('no es json')).status).toBe(400);
  });
});

describe('estado', () => {
  test('configurado, encendida, tipos, lo gastado del mes y su tope', async () => {
    expect((await pedir({ accion: 'estado' })).cuerpo).toEqual({ configurado: true, encendida: true,
      tipos: { historias: true, posts: true, perfiles_activos: true, perfiles_base: false },
      mes: { gastado: 0, tope: 20 }, enfriar_horas: 6 });
  });
});

describe('actualizar (el botón "Actualizar cifras")', () => {
  test('una corrida por red con las piezas capturables; los links cortos de TikTok se resuelven antes', async () => {
    const r = await pedir({ accion: 'actualizar', campana_id: 'c1' });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toMatchObject({ ok: true, piezas: 3, sin_resolver: 1 });
    expect(r.cuerpo.capturas).toHaveLength(2);
    const [ig, tt] = apify.llamadas.filter(l => l.que === 'iniciar');
    expect(ig.actorId).toBe('apify/instagram-scraper');
    expect(ig.input.directUrls).toEqual(['https://www.instagram.com/reel/SINT01reel/', 'https://www.instagram.com/p/SINT02foto/']);
    expect(ig.o).toMatchObject({ maxTotalChargeUsd: 2, maxItems: 3, timeout: 600, webhook: { url: URL_WEBHOOK, secreto: WEBHOOK } });
    expect(tt.actorId).toBe('clockworks/tiktok-video-scraper');
    expect(tt.input.postURLs).toEqual(['https://www.tiktok.com/@sintetica_03/video/7300000000000000001']);
    const k = repo.capturas.get(r.cuerpo.capturas[0]);
    expect(k).toMatchObject({ tipo: 'posts', motivo: 'manual', campana_id: 'c1', pedida_por: 'u-eq', actor: 'apify/instagram-scraper',
      run_id: 'run_1', estado: 'corriendo', items_pedidos: 2, tope_usd: 2 });
    expect(repo.capturas.get(r.cuerpo.capturas[1]).detalle).toMatchObject({ sin_resolver: 1 });
    // el detalle lleva conteos e ids de piezas, nunca links ni textos
    expect(JSON.stringify([...repo.capturas.values()].map(x => x.detalle))).not.toMatch(/https?:|sintetica/);
  });
  test('dos veces seguidas → muy_seguido, con la hora desde la que se puede', async () => {
    await pedir({ accion: 'actualizar', campana_id: 'c1' });
    repo.ahora.t = new Date('2026-11-17T14:00:00Z');
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo)
      .toEqual({ ok: false, motivo: 'muy_seguido', vuelve: '2026-11-17T19:00:00.000Z' });
    // S109: mientras sus corridas sigan en vuelo, tampoco (el índice); terminadas y pasadas las 6 h, sí
    for (const run of ['run_1', 'run_2']) { terminar(run); await webhook(run); }
    repo.ahora.t = new Date('2026-11-17T19:00:00Z');
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo.ok).toBe(true);
  });
  test('S109: con las 6 h pasadas pero la corrida anterior todavía en vuelo → muy_seguido', async () => {
    await pedir({ accion: 'actualizar', campana_id: 'c1' });
    repo.ahora.t = new Date('2026-11-17T19:00:00Z');
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo).toEqual({ ok: false, motivo: 'muy_seguido' });
  });
  test('apagada → apagada, sin pedir nada (también con los posts apagados)', async () => {
    repo.ajustes.encendida = false;
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo).toEqual({ ok: false, motivo: 'apagada' });
    repo.ajustes.encendida = true; repo.ajustes.posts = false;
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo).toEqual({ ok: false, motivo: 'apagada' });
    expect(apify.llamadas).toEqual([]);
  });
  test('sin piezas con link de Instagram o TikTok → sin_piezas', async () => {
    for (const [id, p] of repo.piezas) if (p.campana_id === 'c1' && id !== 5) repo.piezas.delete(id);
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo).toEqual({ ok: false, motivo: 'sin_piezas' });
  });
  test('sin presupuesto → no corre y deja una fila sin_presupuesto', async () => {
    repo.capturas.set(99, { id: 99, campana_id: 'c1', motivo: 'semanal', estado: 'terminada', costo_usd: 5.95, creada: '2026-11-10T10:00:00Z' });
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo).toEqual({ ok: false, motivo: 'sin_presupuesto' });
    expect(apify.llamadas).toEqual([]);
    expect([...repo.capturas.values()].find(k => k.estado === 'sin_presupuesto'))
      .toMatchObject({ tipo: 'posts', motivo: 'manual', campana_id: 'c1', pedida_por: 'u-eq' });
  });
  test('Apify no deja iniciar → 502 apify_fallo, la corrida queda fallida y no cuenta para el "una cada 6 h"', async () => {
    apify.falla.iniciar = true;
    const r = await pedir({ accion: 'actualizar', campana_id: 'c1' });
    expect(r).toMatchObject({ status: 502, cuerpo: { ok: false, motivo: 'apify_fallo' } });
    expect([...repo.capturas.values()].every(k => k.estado === 'fallida' && !/500/.test(k.error))).toBe(true);
    for (const k of repo.capturas.values()) expect(k).toMatchObject({ error: 'Apify no aceptó la corrida.',
      terminada: '2026-11-17T13:00:00.000Z', costo_usd: 0, costo_final: true });
    apify.falla.iniciar = false;
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo.ok).toBe(true);
  });
  test('sin campana_id → 400', async () => {
    expect((await pedir({ accion: 'actualizar' })).status).toBe(400);
  });
  // S102: el tope propio de la campaña (campanas.extra.tope_captura_usd) manda sobre el general
  test('con tope propio de la campaña, lo que queda se calcula con ese', async () => {
    repo.campanas[0].tope_captura_usd = 1.5;
    repo.capturas.set(99, { id: 99, campana_id: 'c1', motivo: 'semanal', estado: 'terminada', costo_usd: 0.25, creada: '2026-11-10T10:00:00Z' });
    await pedir({ accion: 'actualizar', campana_id: 'c1' });
    const [ig] = apify.llamadas.filter(l => l.que === 'iniciar');
    expect(ig.o.maxTotalChargeUsd).toBe(1.25);
  });
  test('con tope propio en 0, la campaña no gasta: sin_presupuesto', async () => {
    repo.campanas[0].tope_captura_usd = 0;
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo).toEqual({ ok: false, motivo: 'sin_presupuesto' });
    expect(apify.llamadas).toEqual([]);
  });
});

describe('el webhook', () => {
  const lanzar = async () => (await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo.capturas;
  test('al terminar bien: escribe las cifras en las piezas y cierra la corrida con su costo preliminar', async () => {
    const [ig] = await lanzar();
    terminar('run_1', 'run-costo-preliminar.json');
    expect(await webhook('run_1')).toMatchObject({ status: 200, cuerpo: { ok: true, estado: 'terminada' } });
    expect(repo.piezas.get(1)).toMatchObject({ impresiones: 52000, likes: 1200, comentarios: 45, fecha: '2026-11-01',
      er: (1200 + 45) / 10000, emv: 104000 });
    expect(repo.piezas.get(1).extra.captura).toEqual({ fecha: '2026-11-17', captura_id: ig, actor: 'apify/instagram-scraper' });
    // la foto: no pisa impresiones; la cuenta sin seguidores usa los de la persona
    expect(repo.piezas.get(2)).toMatchObject({ impresiones: 9000, alcance: 4000, likes: 800, comentarios: 20, compartidos: 3, fecha: '2026-11-03' });
    expect(repo.piezas.get(2).er).toBeCloseTo(823 / 5000);
    expect(repo.piezas.get(2).extra.nota).toBe('del equipo');
    expect(repo.capturas.get(ig)).toMatchObject({ estado: 'terminada', items_recibidos: 5, filas_escritas: 2, costo_usd: 0.03,
      costo_final: false });
    expect(repo.capturas.get(ig).terminada).toBeTruthy();
  });
  test('repetido → idempotente: no vuelve a leer ni a escribir', async () => {
    await lanzar();
    terminar('run_1');
    await webhook('run_1');
    const escritas = repo.escrituras.length;
    const leidas = apify.llamadas.length;
    expect(await webhook('run_1')).toMatchObject({ status: 200, cuerpo: { ok: true, ya: true } });
    expect(repo.escrituras.length).toBe(escritas);
    expect(apify.llamadas.length).toBe(leidas);
  });
  test('de una corrida desconocida → 200 sin escribir (no provoca reintentos)', async () => {
    expect(await webhook('run_que_no_existe')).toMatchObject({ status: 200, cuerpo: { ok: true, ignorada: true } });
    expect(repo.escrituras).toEqual([]);
    expect(apify.llamadas).toEqual([]);
  });
  test('una corrida fallida → fallida, con su costo y sin tocar piezas', async () => {
    const [, tt] = await lanzar();
    terminar('run_2', 'run-fallido.json');
    expect((await webhook('run_2')).cuerpo).toMatchObject({ ok: true, estado: 'fallida' });
    expect(repo.capturas.get(tt)).toMatchObject({ estado: 'fallida', costo_usd: 0.004 });
    expect(repo.capturas.get(tt).error).toMatch(/Apify/);
    expect(repo.capturas.get(tt).error).not.toMatch(/interno/);   // ni el statusMessage del actor
    expect(repo.escrituras).toEqual([]);
    expect(apify.llamadas.filter(l => l.que === 'leerItems')).toEqual([]);
  });
  test('si Apify todavía no la termina, la deja como está (otro aviso o reconciliar la cierra)', async () => {
    const [ig] = await lanzar();
    expect((await webhook('run_1')).cuerpo).toMatchObject({ ok: true, estado: 'corriendo' });
    expect(repo.capturas.get(ig)).toMatchObject({ estado: 'corriendo', terminada: null });
  });
  test('si no se puede leer la corrida → 502 (Apify reintenta) y la corrida queda libre para el próximo aviso', async () => {
    const [ig] = await lanzar();
    terminar('run_1');
    apify.falla.leer = true;
    expect((await webhook('run_1')).status).toBe(502);
    expect(repo.capturas.get(ig)).toMatchObject({ estado: 'corriendo', terminada: null });
    apify.falla.leer = false;
    expect((await webhook('run_1')).cuerpo.estado).toBe('terminada');
  });
  test('el TikTok resuelto de un link corto llega a su pieza (por el id del video)', async () => {
    await lanzar();
    terminar('run_2');
    await webhook('run_2');
    expect(repo.piezas.get(3)).toMatchObject({ impresiones: 80000, likes: 4000, comentarios: 120, compartidos: 60, fecha: '2026-11-05' });
    expect(repo.piezas.get(3).extra.captura.guardados).toBe(300);
    expect(repo.piezas.get(3).extra.texto.divulga).toBe(true);
    expect(repo.piezas.get(4).impresiones).toBe(null);   // sin resolver: no se pidió
  });
});

describe('reconciliar', () => {
  test('costo preliminar y después el final', async () => {
    const [ig] = (await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo.capturas;
    terminar('run_1', 'run-costo-preliminar.json');
    await webhook('run_1');
    expect(repo.capturas.get(ig)).toMatchObject({ costo_usd: 0.03, costo_final: false });
    terminar('run_1', 'run-terminado.json');
    repo.ahora.t = new Date('2026-11-18T12:30:00Z');
    expect((await cron('reconciliar')).cuerpo).toMatchObject({ ok: true, costos: 1 });
    expect(repo.capturas.get(ig)).toMatchObject({ costo_usd: 0.0412, costo_final: true, estado: 'terminada' });
    // y no vuelve a escribir las piezas
    const escritas = repo.escrituras.length;
    await cron('reconciliar');
    expect(repo.escrituras.length).toBe(escritas);
  });
  test('una corrida sin webhook después de 2 h: la lee de Apify y la procesa', async () => {
    const [ig] = (await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo.capturas;
    terminar('run_1', 'run-terminado.json');
    repo.ahora.t = new Date('2026-11-17T14:00:00Z');   // 1 h: todavía no
    expect((await cron('reconciliar')).cuerpo).toMatchObject({ ok: true, procesadas: 0 });
    repo.ahora.t = new Date('2026-11-17T15:30:00Z');
    expect((await cron('reconciliar')).cuerpo).toMatchObject({ ok: true, procesadas: 1 });
    expect(repo.capturas.get(ig)).toMatchObject({ estado: 'terminada', costo_usd: 0.0412, costo_final: true, filas_escritas: 2 });
    expect(repo.piezas.get(1).impresiones).toBe(52000);
  });
  test('una sin run_id (no alcanzó a iniciarse) o que sigue corriendo después de un día → perdida', async () => {
    const id = await repo.crearCaptura({ tipo: 'posts', motivo: 'semanal', campana_id: null, items_pedidos: 3 });
    const [ig] = (await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo.capturas;
    repo.ahora.t = new Date('2026-11-18T14:00:00Z');
    await cron('reconciliar');
    expect(repo.capturas.get(id).estado).toBe('perdida');
    expect(repo.capturas.get(ig).estado).toBe('perdida');
  });
  test('una corrida de varias campañas: el costo final también se reparte', async () => {
    await cron('posts_semanal');
    const tt = [...repo.capturas.values()].find(k => k.actor === 'clockworks/tiktok-video-scraper');
    terminar(tt.run_id, 'run-costo-preliminar.json');
    await webhook(tt.run_id);
    expect(repo.reparto.filter(x => x.captura_id === tt.id).map(x => x.costo_usd)).toEqual([0.015, 0.015]);
    terminar(tt.run_id, 'run-terminado.json');
    repo.ahora.t = new Date('2026-11-18T12:30:00Z');
    await cron('reconciliar');
    expect(repo.reparto.filter(x => x.captura_id === tt.id).map(x => x.costo_usd)).toEqual([0.0206, 0.0206]);
  });
  test('apagada → apagada', async () => {
    repo.ajustes.encendida = false;
    expect((await cron('reconciliar')).cuerpo).toEqual({ ok: false, motivo: 'apagada' });
  });
});

describe('programadas de posts', () => {
  test('semanal: todas las campañas activas juntas, una corrida por red, con el reparto por campaña', async () => {
    const r = await cron('posts_semanal');
    expect(r.cuerpo).toMatchObject({ ok: true });
    const iniciadas = apify.llamadas.filter(l => l.que === 'iniciar');
    expect(iniciadas.map(l => l.actorId)).toEqual(['apify/instagram-scraper', 'clockworks/tiktok-video-scraper']);
    // c1 y c2 (c3 es futura); la de agosto de c2 ya no (más de 60 días)
    expect(iniciadas[0].input.directUrls).toEqual(['https://www.instagram.com/reel/SINT01reel/', 'https://www.instagram.com/p/SINT02foto/']);
    expect(iniciadas[1].input.postURLs).toEqual(['https://www.tiktok.com/@sintetica_03/video/7300000000000000001',
      'https://www.tiktok.com/@sintetica_05/video/7300000000000000002']);
    const tt = [...repo.capturas.values()].find(k => k.actor === 'clockworks/tiktok-video-scraper');
    expect(tt).toMatchObject({ motivo: 'semanal', campana_id: null, pedida_por: null });
    expect(repo.reparto.filter(x => x.captura_id === tt.id)).toEqual([
      { captura_id: tt.id, campana_id: 'c1', items: 1, costo_usd: 0 }, { captura_id: tt.id, campana_id: 'c2', items: 1, costo_usd: 0 }]);
    const ig = [...repo.capturas.values()].find(k => k.actor === 'apify/instagram-scraper');
    expect(ig.campana_id).toBe('c1');   // una sola campaña: va con su campaña, sin reparto
    // al terminar, el costo se reparte por ítems
    terminar(tt.run_id);
    await webhook(tt.run_id);
    expect(repo.reparto.filter(x => x.captura_id === tt.id).map(x => x.costo_usd)).toEqual([0.0206, 0.0206]);
  });
  test('cierre: solo las que cierran hoy', async () => {
    await cron('posts_cierre');
    const iniciadas = apify.llamadas.filter(l => l.que === 'iniciar');
    expect(iniciadas).toHaveLength(1);
    expect(iniciadas[0].input.postURLs).toEqual(['https://www.tiktok.com/@sintetica_05/video/7300000000000000002']);
    expect([...repo.capturas.values()][0]).toMatchObject({ motivo: 'cierre', campana_id: 'c2' });
  });
  test('una campaña que ya gastó su tope del mes queda fuera', async () => {
    repo.capturas.set(99, { id: 99, campana_id: 'c2', motivo: 'manual', estado: 'terminada', costo_usd: 6, creada: '2026-11-10T10:00:00Z' });
    await cron('posts_semanal');
    const tt = apify.llamadas.find(l => l.que === 'iniciar' && l.actorId.includes('tiktok'));
    expect(tt.input.postURLs).toEqual(['https://www.tiktok.com/@sintetica_03/video/7300000000000000001']);
  });
  test('S102: una campaña con tope propio más bajo que lo que ya gastó queda fuera; con uno más alto, sigue', async () => {
    repo.capturas.set(99, { id: 99, campana_id: 'c2', motivo: 'manual', estado: 'terminada', costo_usd: 2, creada: '2026-11-10T10:00:00Z' });
    repo.campanas[1].tope_captura_usd = 2;
    await cron('posts_semanal');
    const tt = apify.llamadas.find(l => l.que === 'iniciar' && l.actorId.includes('tiktok'));
    expect(tt.input.postURLs).toEqual(['https://www.tiktok.com/@sintetica_03/video/7300000000000000001']);
  });
  test('S102: con un tope propio más alto que el general, la que gastó el general sigue entrando', async () => {
    repo.capturas.set(99, { id: 99, campana_id: 'c2', motivo: 'manual', estado: 'terminada', costo_usd: 6, creada: '2026-11-10T10:00:00Z' });
    repo.campanas[1].tope_captura_usd = 10;
    await cron('posts_semanal');
    const tt = apify.llamadas.find(l => l.que === 'iniciar' && l.actorId.includes('tiktok'));
    expect(tt.input.postURLs).toHaveLength(2);
  });
  test('semanal con el mes casi agotado (≤ 20 %) no corre: deja la fila sin_presupuesto', async () => {
    repo.capturas.set(99, { id: 99, campana_id: null, motivo: 'manual', estado: 'terminada', costo_usd: 16.5, creada: '2026-11-10T10:00:00Z' });
    expect((await cron('posts_semanal')).cuerpo).toEqual({ ok: false, motivo: 'sin_presupuesto' });
    expect(apify.llamadas.filter(l => l.que === 'iniciar')).toEqual([]);
    expect([...repo.capturas.values()].some(k => k.estado === 'sin_presupuesto' && k.motivo === 'semanal')).toBe(true);
  });
  test('apagada o con los posts apagados → apagada', async () => {
    repo.ajustes.posts = false;
    expect((await cron('posts_semanal')).cuerpo).toEqual({ ok: false, motivo: 'apagada' });
    repo.ajustes.posts = true; repo.ajustes.encendida = false;
    expect((await cron('posts_cierre')).cuerpo).toEqual({ ok: false, motivo: 'apagada' });
  });
  test('un tipo que no existe → 400 (historias: historias-corrida.test.js; perfiles: manejador-perfiles.test.js)', async () => {
    expect((await cron('otra_cosa')).status).toBe(400);
  });
});

describe('limpiar', () => {
  test('borra las corridas de más de 400 días, aunque esté apagada', async () => {
    repo.ajustes.encendida = false;
    repo.capturas.set(1, { id: 1, creada: '2025-10-01T00:00:00Z' });
    repo.capturas.set(2, { id: 2, creada: '2025-11-01T00:00:00Z' });
    expect((await cron('limpiar')).cuerpo).toEqual({ ok: true, borradas: 1, imagenes: 0 });
    expect([...repo.capturas.keys()]).toEqual([2]);
  });
});

describe('los logs y las respuestas no llevan secretos', () => {
  test('ninguna respuesta repite el secreto del webhook ni el del cron', async () => {
    const respuestas = [await pedir({ accion: 'actualizar', campana_id: 'c1' }), await pedir({ accion: 'estado' }),
      await cron('posts_semanal'), await webhook('run_1')];
    for (const r of respuestas) {
      expect(JSON.stringify(r.cuerpo)).not.toContain(WEBHOOK);
      expect(JSON.stringify(r.cuerpo)).not.toContain(CRON);
    }
  });
});

// =====================================================================================
// S109: topes y corridas que no se escapan (PRD v5.1 §2.4: R4, R5, R6; §2.2: SB-04)
// =====================================================================================
describe('S109 (R4/R5): dos pedidos a la vez no comprometen más que el saldo', () => {
  /** Lo comprometido en el mes: lo gastado más el tope de lo que sigue en vuelo. */
  const comprometido = () => [...repo.capturas.values()].reduce((a, k) => a + gastoDe(k), 0);
  test('dos campañas a la vez con saldo para una sola corrida → una sola corrida', async () => {
    repo.capturas.set(99, { id: 99, campana_id: null, motivo: 'semanal', estado: 'terminada', costo_usd: 19, creada: '2026-11-10T10:00:00Z' });
    // los dos leen lo gastado antes de que el otro reserve nada (lo peor que puede pasar)
    const leer = repo.gastoMes;
    let llegaron = 0, soltar = () => {};
    const juntos = new Promise(r => { soltar = r; });
    repo.gastoMes = async () => { const v = await leer(); if (++llegaron === 2) soltar(); if (llegaron <= 2) await juntos; return v; };
    const [a, b] = await Promise.all([pedir({ accion: 'actualizar', campana_id: 'c1' }, { token: 'tok-admin' }),
      pedir({ accion: 'actualizar', campana_id: 'c2' }, { token: 'tok-admin' })]);
    expect(apify.llamadas.filter(l => l.que === 'iniciar')).toHaveLength(1);
    expect(apify.llamadas.find(l => l.que === 'iniciar').o.maxTotalChargeUsd).toBe(1);
    expect([a.cuerpo.ok, b.cuerpo.ok].sort()).toEqual([false, true]);
    expect(comprometido()).toBeLessThanOrEqual(20);
  });
  test('la misma campaña a la vez → uno corre (una por red) y el otro responde "muy seguido"', async () => {
    const [a, b] = await Promise.all([pedir({ accion: 'actualizar', campana_id: 'c1' }),
      pedir({ accion: 'actualizar', campana_id: 'c1' })]);
    const [corrio, no] = a.cuerpo.ok ? [a, b] : [b, a];
    expect(corrio.cuerpo.ok).toBe(true);
    expect(no.cuerpo).toMatchObject({ ok: false, motivo: 'muy_seguido' });
    expect(no.cuerpo.vuelve).toBe('2026-11-17T19:00:00.000Z');
    expect(apify.llamadas.filter(l => l.que === 'iniciar')).toHaveLength(2);
  });
  test('la fila del pedido existe antes de resolver los links cortos', async () => {
    let vistas = null;
    manejar = crearManejador({ repo, apify, secretos: { cron: CRON, webhook: WEBHOOK }, webhookUrl: URL_WEBHOOK,
      ahora: () => repo.ahora.t, resolverCorto: async link => {
        vistas ??= [...repo.capturas.values()].filter(k => k.motivo === 'manual' && k.campana_id === 'c1' && k.estado === 'pendiente').length;
        return resolverCorto(link);
      } });
    await pedir({ accion: 'actualizar', campana_id: 'c1' });
    expect(vistas).toBe(1);
  });
  test('un reintento mientras el primero sigue resolviendo links no lanza una segunda corrida', async () => {
    /** @type {(v?: unknown) => void} */
    let soltar = () => {};
    const lento = new Promise(r => { soltar = r; });
    manejar = crearManejador({ repo, apify, secretos: { cron: CRON, webhook: WEBHOOK }, webhookUrl: URL_WEBHOOK,
      ahora: () => repo.ahora.t, resolverCorto: async link => { await lento; return resolverCorto(link); } });
    const primero = pedir({ accion: 'actualizar', campana_id: 'c1' });
    await new Promise(r => setTimeout(r, 5));   // el Radar cortó a los 60 s y la persona reintentó
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo).toMatchObject({ ok: false, motivo: 'muy_seguido' });
    soltar();
    expect((await primero).cuerpo.ok).toBe(true);
    expect(apify.llamadas.filter(l => l.que === 'iniciar')).toHaveLength(2);   // Instagram y TikTok, una vez
  });
  test('si ningún link se pudo leer, la fila del pedido no queda en vuelo (y se puede volver a pedir)', async () => {
    for (const id of [1, 2, 3]) repo.piezas.delete(id);   // queda solo el corto que no resuelve (y el de YouTube)
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo).toEqual({ ok: false, motivo: 'sin_piezas' });
    expect([...repo.capturas.values()].some(k => ['pendiente', 'corriendo'].includes(k.estado))).toBe(false);
    expect([...repo.capturas.values()].every(k => (k.costo_usd ?? 0) === 0)).toBe(true);
  });
  // BUG-9 (auditoría 2026-12-01): un error antes de llamar a Apify dejaba la fila del pedido en vuelo hasta el
  // reconciliar diario, y "Actualizar cifras" respondía "muy seguido" todo ese tiempo.
  test.each([
    ['al leer lo gastado en el mes', () => { repo.gastoMes = async () => { throw new Error('base caída'); }; }],
    ['al leer el tope propio de la campaña', () => { repo.topePropio = async () => { throw new Error('base caída'); }; }],
  ])('BUG-9: un error %s deja la fila fallida con costo 0 y se puede volver a pedir', async (_, romper) => {
    const gastoMes = repo.gastoMes, topePropio = repo.topePropio;
    romper();
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).status).toBe(500);
    const filas = [...repo.capturas.values()];
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ estado: 'fallida', costo_usd: 0, costo_final: true });
    expect(apify.llamadas.filter(l => l.que === 'iniciar')).toHaveLength(0);
    repo.gastoMes = gastoMes; repo.topePropio = topePropio;
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' })).cuerpo.ok).toBe(true);
  });
  test('el job y un pedido a la vez tampoco pasan el tope del mes', async () => {
    repo.capturas.set(99, { id: 99, campana_id: null, motivo: 'semanal', estado: 'terminada', costo_usd: 13, creada: '2026-11-10T10:00:00Z' });
    await Promise.all([cron('posts_semanal'), pedir({ accion: 'actualizar', campana_id: 'c1' }, { token: 'tok-admin' })]);
    expect(comprometido()).toBeLessThanOrEqual(20);
  });
});

describe('S109 (R6): ninguna corrida que Apify cobra queda sin fila o con costo 0', () => {
  test('iniciarCorrida sale bien y guardar el run_id falla dos veces: se reintenta y la fila queda corriendo', async () => {
    repo.fallas.runId = 2;
    const r = await pedir({ accion: 'actualizar', campana_id: 'c1' });
    expect(r.cuerpo.ok).toBe(true);
    const ig = repo.capturas.get(r.cuerpo.capturas[0]);
    expect(ig).toMatchObject({ run_id: 'run_1', estado: 'corriendo' });
    expect([...repo.capturas.values()].some(k => k.estado === 'fallida')).toBe(false);
  });
  test('si el run_id no se puede guardar nunca: no queda fallida con costo 0 y el run_id va a un log estructurado', async () => {
    const errores = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      repo.fallas.runId = 99;
      await pedir({ accion: 'actualizar', campana_id: 'c1' });
      for (const k of repo.capturas.values()) {
        expect(k.estado).not.toBe('fallida');
        expect(k.costo_usd ?? null).toBe(null);
        expect(k.tope_usd).toBeGreaterThan(0);   // sigue contando lo que Apify puede cobrar
      }
      const lineas = errores.mock.calls.map(c => String(c[0]));
      const run = lineas.map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
      expect(run).toEqual(expect.arrayContaining([expect.objectContaining({ evento: 'run_sin_guardar', run_id: 'run_1' })]));
    } finally { errores.mockRestore(); }
  });
  test('reconciliar: una que se perdió sin run_id sigue contando su tope (lo que Apify pudo cobrar)', async () => {
    const id = await repo.crearCaptura({ tipo: 'posts', motivo: 'semanal', campana_id: 'c1', items_pedidos: 3, tope_usd: 2 });
    repo.ahora.t = new Date('2026-11-17T16:00:00Z');
    await cron('reconciliar');
    expect(repo.capturas.get(id)).toMatchObject({ estado: 'perdida', costo_usd: 2, costo_final: true });
    expect(await repo.gastoCampana('c1')).toBe(2);
  });
});

describe('S109 (SB-04): con un código activado, la contraseña sola no basta', () => {
  test('admin con código, entrando sin él (aal1) y con "Exigir código" apagado → 403 en estado y probar', async () => {
    repo.exigir.valor = false;
    expect(await pedir({ accion: 'estado' }, { token: 'tok-admin-aal1' })).toMatchObject({ status: 403, cuerpo: { motivo: 'no_autorizado' } });
    expect((await pedir({ accion: 'probar' }, { token: 'tok-admin-aal1' })).status).toBe(403);
    expect((await pedir({ accion: 'actualizar', campana_id: 'c1' }, { token: 'tok-admin-aal1' })).status).toBe(403);
    expect(apify.llamadas).toEqual([]);
  });
  test('con su código (aal2), sí', async () => {
    repo.exigir.valor = false;
    expect((await pedir({ accion: 'estado' }, { token: 'tok-admin' })).status).toBe(200);
    expect((await pedir({ accion: 'probar' }, { token: 'tok-admin' })).status).toBe(200);
  });
  test('un equipo con código activado tampoco entra solo con la contraseña; sin código, sí', async () => {
    repo.exigir.valor = false;
    expect((await pedir({ accion: 'estado' }, { token: 'tok-eqcod-aal1' })).status).toBe(403);
    expect((await pedir({ accion: 'estado' }, { token: 'tok-eqcod' })).status).toBe(200);
    expect((await pedir({ accion: 'estado' }, { token: 'tok-equipo' })).status).toBe(200);
  });
  test('un admin que todavía no activa su código: con la exigencia apagada, probar sí; encendida, no', async () => {
    repo.exigir.valor = false;
    expect((await pedir({ accion: 'probar' }, { token: 'tok-admin2-aal1' })).status).toBe(200);
    repo.exigir.valor = true;
    expect((await pedir({ accion: 'probar' }, { token: 'tok-admin2-aal1' })).status).toBe(403);
    expect((await pedir({ accion: 'estado' }, { token: 'tok-admin2-aal1' })).status).toBe(200);   // como equipo (S76)
  });
});
