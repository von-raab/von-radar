// S101: la programada `perfiles` y su webhook, sin red: un repositorio en memoria (el de verdad es repo.js) y un Apify
// de mentira que responde con los fixtures sintéticos de perfiles. Nada llama a Apify.
import { describe, test, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { crearManejador } from './manejador.js';

const fixture = nombre => JSON.parse(readFileSync(new URL(`./fixtures/${nombre}`, import.meta.url), 'utf8'));
const CRON = 'secreto-cron-sintetico-0123456789';
const WEBHOOK = 'secreto-webhook-sintetico-9876543210';
const URL_WEBHOOK = 'https://sintetico.supabase.co/functions/v1/captura/webhook';

const repoFalso = () => {
  const ahora = { t: new Date('2026-11-16T12:00:00Z') };   // lunes, 9:00 en Chile
  const ajustes = { encendida: true, historias: false, posts: true, perfiles_activos: true, perfiles_base: false,
    tope_mes_usd: 20, tope_campana_usd: 6, tope_corrida_usd: 2, cierre_dias: 2, enfriar_horas: 6 };
  const campanas = [
    { id: 'c1', desde: '2026-11-01', hasta: '2026-11-30' },
    { id: 'c2', desde: '2026-09-01', hasta: '2026-09-30' },   // terminó: sus creadores van solo en la base
    { id: 'c3', desde: '2026-12-01', hasta: '2026-12-31' },   // futura
  ];
  const creadores = [{ campana_id: 'c1', persona_id: 'p1' }, { campana_id: 'c1', persona_id: 'p2' },
    { campana_id: 'c2', persona_id: 'p5' }, { campana_id: 'c3', persona_id: 'p6' }];
  const propuestas = ['p3'];   // las personas de las propuestas abiertas (borrador o enviada)
  const cuentas = new Map([
    [1, { id: 1, persona_id: 'p1', red: 'INSTA', usuario_norm: 'sintetica_01', seg: 11000, extra: { nota: 'del equipo' } }],
    [2, { id: 2, persona_id: 'p2', red: 'INSTA', usuario_norm: 'sintetica_02', seg: 2000, extra: {} }],
    [3, { id: 3, persona_id: 'p3', red: 'TIK_TOK', usuario_norm: 'sintetica_03', seg: 15000, extra: {} }],
    [4, { id: 4, persona_id: 'p1', red: 'TIK_TOK', usuario_norm: 'sintetica_08', seg: 500, extra: {} }],
    [5, { id: 5, persona_id: 'p5', red: 'INSTA', usuario_norm: 'sintetica_07', seg: 900000, extra: { seg_fuente: 'apify', seg_fecha: '2026-05-01' } }],
    [6, { id: 6, persona_id: 'p6', red: 'TIK_TOK', usuario_norm: 'sintetica_06', seg: 100, extra: {} }],
    [7, { id: 7, persona_id: 'p1', red: 'YOUTUBE', usuario_norm: 'sintetica_01', seg: 50, extra: {} }],
    [8, { id: 8, persona_id: 'p2', red: 'INSTA', usuario_norm: 'no es un usuario', seg: 10, extra: {} }],
  ]);
  const capturas = new Map();
  const reparto = [];
  const perfiles = new Map();
  const recalculadas = [];
  let n = 0;
  return {
    ahora, ajustes, campanas, creadores, propuestas, cuentas, capturas, reparto, perfiles, recalculadas,
    gastoExtra: { valor: 0 },
    config: async () => ({ ...ajustes }),
    configEquipo: async () => ({ formulas: {}, cfg: {}, bench: {} }),
    gastoMes: async function () { return this.gastoExtra.valor + [...capturas.values()].reduce((a, k) => a + (k.costo_usd || 0), 0); },
    gastoCampana: async () => 0,
    campanasActivas: async () => campanas.map(c => ({ ...c })),
    creadoresParaPerfiles: async cids => creadores.filter(c => cids.includes(c.campana_id)).map(c => ({ ...c })),
    personasDePropuestasAbiertas: async () => [...propuestas],
    cuentasParaPerfiles: async pids => [...cuentas.values()].filter(k => pids.includes(k.persona_id)).map(k => structuredClone(k)),
    cuentasBase: async () => [...cuentas.values()].map(k => structuredClone(k)),
    cuentasPerfilPorIds: async ids => [...cuentas.values()].filter(k => ids.includes(k.id)).map(k => structuredClone(k)),
    actualizarCuenta: async (id, cambios) => { Object.assign(cuentas.get(id), structuredClone(cambios)); return {}; },
    guardarPerfiles: async filas => {
      for (const f of filas) perfiles.set(`${f.cuenta_id}|${f.fecha}`, { ...f });
      return {};
    },
    recalcularSegPersonas: async pids => { recalculadas.push(...pids); },
    crearCaptura: async fila => {
      const id = ++n;
      capturas.set(id, { id, run_id: null, estado: 'pendiente', costo_usd: null, costo_final: false, terminada: null,
        creada: ahora.t.toISOString(), detalle: {}, ...structuredClone(fila) });
      return id;
    },
    actualizarCaptura: async (id, cambios) => { Object.assign(capturas.get(id), cambios); },
    guardarReparto: async (capturaId, filas) => {
      for (const f of filas) {
        const i = reparto.findIndex(r => r.captura_id === capturaId && r.campana_id === f.campana_id);
        if (i >= 0) reparto[i] = { captura_id: capturaId, ...f }; else reparto.push({ captura_id: capturaId, ...f });
      }
    },
    repartoDe: async capturaId => reparto.filter(r => r.captura_id === capturaId).map(({ campana_id, items }) => ({ campana_id, items })),
    capturaPorRun: async runId => {
      const k = [...capturas.values()].find(x => x.run_id === runId);
      return k ? structuredClone(k) : null;
    },
    reclamar: async (id, vencido) => {
      const k = capturas.get(id);
      if (!k || !['pendiente', 'corriendo'].includes(k.estado) || (k.terminada && k.terminada >= vencido)) return false;
      k.terminada = ahora.t.toISOString();
      return true;
    },
    soltar: async id => { const k = capturas.get(id); if (k && ['pendiente', 'corriendo'].includes(k.estado)) k.terminada = null; },
  };
};

const apifyFalso = () => {
  let n = 0;
  const corridas = new Map();
  const items = new Map([['ds-ig-perfiles', fixture('instagram-perfiles.json')], ['ds-tt-perfiles', fixture('tiktok-perfiles.json')]]);
  const llamadas = [];
  return {
    corridas, llamadas,
    iniciarCorrida: async (actorId, input, o) => {
      llamadas.push({ que: 'iniciar', actorId, input, o });
      const id = `run_${++n}`;
      const ds = actorId.includes('tiktok') ? 'ds-tt-perfiles' : 'ds-ig-perfiles';
      corridas.set(id, { id, status: 'RUNNING', defaultDatasetId: ds, usageTotalUsd: 0 });
      return { id, status: 'READY', defaultDatasetId: ds };
    },
    leerCorrida: async id => ({ ...corridas.get(id) }),
    leerItems: async (ds, o) => { llamadas.push({ que: 'leerItems', ds, o }); return items.get(ds) || []; },
    probar: async () => ({ plan: 'STARTER', limites: null }),
  };
};

let repo, apify, manejar;
beforeEach(() => {
  repo = repoFalso();
  apify = apifyFalso();
  manejar = crearManejador({ repo, apify, secretos: { cron: CRON, webhook: WEBHOOK }, webhookUrl: URL_WEBHOOK,
    ahora: () => repo.ahora.t });
});

const pedir = async (cuerpo, { ruta = '', headers = {} } = {}) => {
  const r = await manejar(new Request(`https://sintetico.supabase.co/functions/v1/captura${ruta}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(cuerpo) }));
  const texto = await r.text();
  return { status: r.status, cuerpo: texto ? JSON.parse(texto) : null };
};
const perfiles = () => pedir({ accion: 'programada', tipo: 'perfiles' }, { headers: { 'x-radar-cron': CRON } });
const webhook = runId => pedir({ eventType: 'ACTOR.RUN.SUCCEEDED', resource: { id: runId } },
  { ruta: '/webhook', headers: { 'x-radar-webhook': WEBHOOK } });
const terminar = (runId, costo = 0.03) => {
  const k = apify.corridas.get(runId);
  apify.corridas.set(runId, { ...k, status: 'SUCCEEDED', usageTotalUsd: costo, finishedAt: '2026-11-16T12:04:00.000Z' });
};
const iniciadas = () => apify.llamadas.filter(l => l.que === 'iniciar');
const filas = () => [...repo.capturas.values()];

describe('programada perfiles: apagada', () => {
  test('con los dos tipos de perfiles apagados → apagada, sin llamar a Apify', async () => {
    repo.ajustes.perfiles_activos = false;
    expect((await perfiles()).cuerpo).toEqual({ ok: false, motivo: 'apagada' });
    expect(iniciadas()).toEqual([]);
    expect(repo.capturas.size).toBe(0);
  });
  test('con la captura apagada → apagada', async () => {
    repo.ajustes.encendida = false;
    expect((await perfiles()).cuerpo).toEqual({ ok: false, motivo: 'apagada' });
  });
});

describe('programada perfiles: los activos (base apagada)', () => {
  test('una corrida por red con las cuentas de campañas activas y propuestas abiertas', async () => {
    const r = await perfiles();
    expect(r.status).toBe(200);
    expect(r.cuerpo).toMatchObject({ ok: true, cuentas: 4, base: 0 });
    expect(r.cuerpo.capturas).toHaveLength(2);
    expect(iniciadas().map(l => [l.actorId, l.input])).toEqual([
      ['apify/instagram-profile-scraper', { usernames: ['sintetica_01', 'sintetica_02'] }],
      ['clockworks/tiktok-profile-scraper', { profiles: ['sintetica_03', 'sintetica_08'], resultsPerPage: 1,
        profileScrapeSections: ['videos'], shouldDownloadVideos: false, shouldDownloadCovers: false, shouldDownloadAvatars: false }],
    ]);
    expect(iniciadas()[0].o).toMatchObject({ maxTotalChargeUsd: 2, maxItems: 3, timeout: 900,
      webhook: { url: URL_WEBHOOK, secreto: WEBHOOK } });
  });
  test('S102: una campaña con tope propio en 0 no suma sus creadores (solo quedan los de propuestas)', async () => {
    repo.campanas[0].tope_captura_usd = 0;
    const r = await perfiles();
    expect(r.cuerpo).toMatchObject({ ok: true, cuentas: 1 });
    expect(iniciadas().map(l => l.input.profiles || l.input.usernames)).toEqual([['sintetica_03']]);
  });
  test('las filas de capturas: tipo perfiles, motivo semanal, los ids de las cuentas (nunca usuarios)', async () => {
    await perfiles();
    const [ig, tt] = filas();
    expect(ig).toMatchObject({ tipo: 'perfiles', motivo: 'semanal', campana_id: 'c1', pedida_por: null, estado: 'corriendo',
      actor: 'apify/instagram-profile-scraper', items_pedidos: 2, tope_usd: 2, detalle: { cuentas: [1, 2] } });
    // una de una propuesta y otra de c1: va sin campaña y con su reparto por ítems
    expect(tt).toMatchObject({ motivo: 'semanal', campana_id: null, items_pedidos: 2, detalle: { cuentas: [3, 4] } });
    expect(repo.reparto).toEqual([{ captura_id: tt.id, campana_id: 'c1', items: 1, costo_usd: 0 }]);
    expect(JSON.stringify(filas())).not.toContain('sintetica');
  });
  test('no pide YouTube, usuarios que no son de Instagram/TikTok ni creadores de campañas terminadas o futuras', async () => {
    await perfiles();
    const pedidas = filas().flatMap(k => k.detalle.cuentas);
    expect(pedidas.sort()).toEqual([1, 2, 3, 4]);
  });
  test('un activo con un export de esta semana tampoco', async () => {
    repo.cuentas.get(2).extra = { seg_fuente: 'export', seg_fecha: '2026-11-13' };
    await perfiles();
    expect(filas()[0].detalle.cuentas).toEqual([1]);
  });
  test('un activo leído esta semana no se vuelve a pedir; sin nada que leer → ok sin corridas', async () => {
    for (const id of [1, 2, 3, 4]) repo.cuentas.get(id).extra = { seg_fuente: 'apify', seg_fecha: '2026-11-14' };
    expect((await perfiles()).cuerpo).toEqual({ ok: true, capturas: [], cuentas: 0, base: 0 });
    expect(iniciadas()).toEqual([]);
  });
});

describe('programada perfiles: la rotación de la base', () => {
  test('encendida: además, las demás cuentas, en corridas aparte con motivo base y sin campaña', async () => {
    repo.ajustes.perfiles_base = true;
    const r = await perfiles();
    expect(r.cuerpo).toMatchObject({ ok: true, cuentas: 4, base: 2 });
    const base = filas().filter(k => k.motivo === 'base');
    expect(base.map(k => [k.actor, k.campana_id, k.detalle.cuentas])).toEqual([
      ['apify/instagram-profile-scraper', null, [5]], ['clockworks/tiktok-profile-scraper', null, [6]]]);
    expect(repo.reparto.filter(x => base.some(k => k.id === x.captura_id))).toEqual([]);
  });
  test('solo la base encendida: solo la base', async () => {
    Object.assign(repo.ajustes, { perfiles_activos: false, perfiles_base: true });
    const r = await perfiles();
    expect(r.cuerpo).toMatchObject({ cuentas: 0 });
    expect(filas().every(k => k.motivo === 'base')).toBe(true);
    // un treceavo de la base de cada red (3 cuentas → 1), las nunca leídas primero
    expect(filas().map(k => k.detalle.cuentas)).toEqual([[1], [3]]);
  });
});

describe('programada perfiles: topes y prioridades (4 activos, 5 base)', () => {
  test('con menos del 20 % del tope del mes, ni activos ni base: filas sin_presupuesto y nada a Apify', async () => {
    repo.ajustes.perfiles_base = true;
    repo.gastoExtra.valor = 16.5;
    const r = await perfiles();
    expect(r.cuerpo).toMatchObject({ ok: false, motivo: 'sin_presupuesto' });
    expect(iniciadas()).toEqual([]);
    expect(filas().map(k => [k.motivo, k.estado, k.tope_usd])).toEqual([
      ['semanal', 'sin_presupuesto', 0], ['semanal', 'sin_presupuesto', 0], ['base', 'sin_presupuesto', 0], ['base', 'sin_presupuesto', 0]]);
  });
  test('los activos van primero: si se llevan lo que quedaba sobre la reserva, la base no corre', async () => {
    repo.ajustes.perfiles_base = true;
    repo.gastoExtra.valor = 13;   // quedan 7: Instagram 2 (quedan 5), TikTok 2 (quedan 3 = 15 %): la base, no
    const r = await perfiles();
    expect(r.cuerpo).toMatchObject({ ok: true, cuentas: 4, base: 0 });
    expect(filas().map(k => [k.motivo, k.estado])).toEqual([
      ['semanal', 'corriendo'], ['semanal', 'corriendo'], ['base', 'sin_presupuesto'], ['base', 'sin_presupuesto']]);
  });
  test('lo que el tope de la corrida no alcanza a pagar queda fuera (se cuenta) y se lee la semana siguiente', async () => {
    repo.ajustes.tope_corrida_usd = 0.1;   // US$0,10 a US$2,60 por 1.000 = 38 perfiles
    for (let i = 0; i < 45; i++) {
      repo.cuentas.set(100 + i, { id: 100 + i, persona_id: `px${i}`, red: 'INSTA', usuario_norm: `sintetica_x${i}`, seg: 1, extra: {} });
      repo.creadores.push({ campana_id: 'c1', persona_id: `px${i}` });
    }
    await perfiles();
    const ig = filas().find(k => k.actor === 'apify/instagram-profile-scraper');
    expect(ig.items_pedidos).toBe(38);
    expect(ig.detalle.cuentas).toHaveLength(38);
    expect(ig.detalle.fuera_de_tope).toBe(9);
    expect(iniciadas()[0].input.usernames).toHaveLength(38);
  });
});

describe('el webhook de una corrida de perfiles', () => {
  test('escribe perfiles_metricas (una por cuenta y día) y cuentas.seg solo si es más nuevo', async () => {
    await perfiles();
    // mientras Apify leía, se importó un export del día siguiente con la cuenta 2
    repo.cuentas.get(2).extra = { seg_fuente: 'export', seg_fecha: '2026-11-17' };
    terminar('run_1');
    expect((await webhook('run_1')).cuerpo).toEqual({ ok: true, estado: 'terminada' });
    expect([...repo.perfiles.values()]).toEqual([
      { cuenta_id: 1, fecha: '2026-11-16', seguidores: 12340, siguiendo: 512, publicaciones: 210, verificada: false,
        privada: false, fuente: 'apify', captura_id: 1 },
      { cuenta_id: 2, fecha: '2026-11-16', seguidores: 3100, siguiendo: 800, publicaciones: 45, verificada: false,
        privada: true, fuente: 'apify', captura_id: 1 },
    ]);
    // la 1 tenía lo del export (sin fecha): gana la lectura; la 2 tiene un export más nuevo: no se pisa
    expect(repo.cuentas.get(1)).toMatchObject({ seg: 12340, extra: { nota: 'del equipo', seg_fuente: 'apify', seg_fecha: '2026-11-16' } });
    expect(repo.cuentas.get(2)).toMatchObject({ seg: 2000, extra: { seg_fuente: 'export', seg_fecha: '2026-11-17' } });
    expect(repo.recalculadas).toEqual(['p1']);
    expect(repo.capturas.get(1)).toMatchObject({ estado: 'terminada', costo_usd: 0.03, items_recibidos: 4, filas_escritas: 2,
      detalle: { cuentas: [1, 2], pedidas: 2, sin_datos: 0, seg_actualizados: 1 } });
  });
  test('TikTok: sin videos o privada quedan "sin dato"', async () => {
    await perfiles();
    terminar('run_2');
    await webhook('run_2');
    expect([...repo.perfiles.keys()]).toEqual(['3|2026-11-16']);
    expect(repo.cuentas.get(3).seg).toBe(20000);
    expect(repo.cuentas.get(4).seg).toBe(500);
    expect(repo.recalculadas).toEqual(['p3']);
    expect(repo.capturas.get(2).detalle).toMatchObject({ pedidas: 2, sin_datos: 1, seg_actualizados: 1 });
  });
  test('repetido: no vuelve a escribir', async () => {
    await perfiles();
    terminar('run_1');
    await webhook('run_1');
    repo.cuentas.get(1).seg = 1;
    expect((await webhook('run_1')).cuerpo).toEqual({ ok: true, ya: true });
    expect(repo.cuentas.get(1).seg).toBe(1);
  });
  test('una corrida de varias campañas reparte su costo por ítems', async () => {
    await perfiles();
    terminar('run_2', 0.05);
    await webhook('run_2');
    expect(repo.reparto).toEqual([{ captura_id: 2, campana_id: 'c1', items: 1, costo_usd: 0.05 }]);
  });
});
