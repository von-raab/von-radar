// S100: las historias por la Edge Function `captura`, sin red. El manejador con un repositorio en memoria (el de verdad
// es repo.js), un Apify de mentira que responde con los fixtures sintéticos de historias, un Storage de mentira y una
// descarga de imágenes de mentira. Nada llama a Apify, a Instagram ni a Supabase.
import { describe, test, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { crearManejador } from './manejador.js';
import { crearDescargar, crearAlmacen } from './historias-corrida.js';

const fixture = nombre => JSON.parse(readFileSync(new URL(`./fixtures/${nombre}`, import.meta.url), 'utf8'));
const CRON = 'secreto-cron-sintetico-0123456789';
const WEBHOOK = 'secreto-webhook-sintetico-9876543210';
const URL_WEBHOOK = 'https://sintetico.supabase.co/functions/v1/captura/webhook';

const repoFalso = () => {
  const ahora = { t: new Date('2026-11-18T23:00:00Z') };
  const config = { encendida: true, historias: true, posts: true, perfiles_activos: true, perfiles_base: false,
    actor_historias: 'principal', tope_mes_usd: 20, tope_campana_usd: 6, tope_corrida_usd: 2, cierre_dias: 2, enfriar_horas: 6,
    guardar_imagen_historias: true, dias_imagen: 180 };
  const campanas = [
    { id: 'c1', desde: '2026-11-01', hasta: '2026-11-30', cliente: 'Marca Ficticia',
      extra: { keywords: ['Verano Ficticio'], cuentas_marca: ['marca_ficticia'] } },
    { id: 'c2', desde: '2026-11-10', hasta: '2026-12-10', cliente: 'Otra Marca', extra: { keywords: ['otono_ficticio'] } },
    { id: 'c3', desde: '2027-01-01', hasta: '2027-01-31', cliente: 'Futura', extra: {} },
    { id: 'c4', desde: '2026-01-01', hasta: '2026-03-01', cliente: 'Vieja', extra: {} },
  ];
  const creadores = [
    { campana_id: 'c1', persona_id: 'p1', activado: null, estado: 'acepto' },
    { campana_id: 'c1', persona_id: 'p2', activado: null, estado: 'publico' },
    { campana_id: 'c1', persona_id: 'p3', activado: null, estado: 'invitado' },
    { campana_id: 'c2', persona_id: 'p1', activado: null, estado: 'acepto' },
    { campana_id: 'c3', persona_id: 'p9', activado: null, estado: 'acepto' },
  ];
  const cuentas = [
    { id: 11, persona_id: 'p1', red: 'INSTA', usuario_norm: 'sintetica_01' },
    { id: 12, persona_id: 'p2', red: 'INSTA', usuario_norm: 'sintetica_02' },
    { id: 13, persona_id: 'p3', red: 'INSTA', usuario_norm: 'sintetica_03' },
    { id: 14, persona_id: 'p2', red: 'TIK_TOK', usuario_norm: 'sintetica_02' },
    { id: 19, persona_id: 'p9', red: 'INSTA', usuario_norm: 'sintetica_09' },
  ];
  const capturas = new Map();
  const reparto = [];
  const piezas = [];
  const historias = [];
  let n = 0, np = 0, nh = 0;
  return {
    ahora, ajustes: config, campanas, creadores, cuentas, capturas, reparto, piezas, historias,
    config: async () => ({ ...config }),
    configEquipo: async () => ({ formulas: {}, cfg: {}, bench: {} }),
    gastoMes: async () => [...capturas.values()].reduce((a, k) => a + (k.costo_usd || 0), 0),
    gastoCampana: async cid => [...capturas.values()].filter(k => k.campana_id === cid).reduce((a, k) => a + (k.costo_usd || 0), 0)
      + reparto.filter(r => r.campana_id === cid).reduce((a, r) => a + r.costo_usd, 0),
    campanasActivas: async () => campanas.map(({ id, desde, hasta, tope_captura_usd }) => ({ id, desde, hasta, tope_captura_usd })),
    campanasPorIds: async ids => campanas.filter(c => ids.includes(c.id)).map(c => ({ ...c })),
    creadoresDeCampanas: async cids => creadores.filter(f => cids.includes(f.campana_id)).map(f => ({ ...f })),
    cuentasDePersonas: async pids => cuentas.filter(k => pids.includes(k.persona_id)).map(k => ({ ...k })),
    cuentasPorIds: async ids => cuentas.filter(k => ids.includes(k.id)).map(k => ({ ...k })),
    historiasGuardadas: async ids => historias.filter(h => ids.includes(h.cuenta_id)).map(h => ({ cuenta_id: h.cuenta_id, story_id: h.story_id })),
    piezaHistoria: async fila => {
      const ya = piezas.find(p => p.persona_id === fila.persona_id && p.link === fila.link);
      if (ya) return ya.id;
      const id = ++np;
      piezas.push({ id, ...fila });
      return id;
    },
    guardarHistoria: async fila => {
      if (historias.some(h => h.cuenta_id === fila.cuenta_id && h.story_id === fila.story_id)) return false;
      historias.push({ id: ++nh, creada: ahora.t.toISOString(), ...fila });
      return true;
    },
    historiasConImagenVieja: async limite => historias.filter(h => {
      if (!h.imagen) return false;
      const c = campanas.find(x => x.id === h.campana_id);
      return c?.hasta ? c.hasta < limite : (h.publicada_en || h.creada).slice(0, 10) < limite;
    }).map(h => ({ id: h.id, imagen: h.imagen })),
    quitarImagenes: async ids => { for (const h of historias) if (ids.includes(h.id)) h.imagen = null; },
    crearCaptura: async fila => {
      const id = ++n;
      capturas.set(id, { id, run_id: null, estado: 'pendiente', costo_usd: null, costo_final: false, terminada: null,
        creada: ahora.t.toISOString(), detalle: {}, ...fila });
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
    capturaPorRun: async runId => { const k = [...capturas.values()].find(x => x.run_id === runId); return k ? { ...k } : null; },
    reclamar: async (id, vencido) => {
      const k = capturas.get(id);
      if (!k || !['pendiente', 'corriendo'].includes(k.estado) || (k.terminada && k.terminada >= vencido)) return false;
      k.terminada = ahora.t.toISOString();
      return true;
    },
    soltar: async id => { const k = capturas.get(id); if (k && ['pendiente', 'corriendo'].includes(k.estado)) k.terminada = null; },
    capturasPorReconciliar: async () => [],
    limpiar: async () => 0,
  };
};

const apifyFalso = () => {
  let n = 0;
  const corridas = new Map();
  const llamadas = [];
  const items = { principal: fixture('historias-principal.json'), respaldo: fixture('historias-respaldo.json') };
  return {
    corridas, llamadas, items, falla: { iniciar: false },
    iniciarCorrida: async function (actorId, input, o) {
      llamadas.push({ que: 'iniciar', actorId, input, o });
      if (this.falla.iniciar) { const e = new Error('Apify respondió 500'); e.name = 'ErrorApify'; e.status = 500; throw e; }
      const id = `run_${++n}`;
      const ds = actorId.startsWith('dami_studio') ? 'respaldo' : 'principal';
      corridas.set(id, { id, status: 'RUNNING', defaultDatasetId: ds, usageTotalUsd: 0 });
      return { id, status: 'READY', defaultDatasetId: ds };
    },
    leerCorrida: async id => ({ ...corridas.get(id) }),
    leerItems: async (ds, o) => { llamadas.push({ que: 'leerItems', ds, o }); return items[ds] || []; },
    probar: async () => ({ plan: 'STARTER', limites: null }),
  };
};

/** Un Storage de mentira: lo que se sube y lo que se borra. */
const almacenFalso = () => {
  const archivos = new Map();
  const borrados = [];
  return {
    archivos, borrados, falla: { subir: false },
    subir: async function (ruta, bytes, tipo) { if (this.falla.subir) return false; archivos.set(ruta, { bytes, tipo }); return true; },
    borrar: async rutas => { borrados.push(...rutas); for (const r of rutas) archivos.delete(r); return true; },
  };
};

let repo, apify, almacen, bajadas, manejar;
const descargarFalso = async url => { bajadas.push(url); return { bytes: new Uint8Array([0xff, 0xd8, 0xff]), tipo: 'image/jpeg' }; };
const armar = (o = {}) => {
  repo = repoFalso();
  apify = apifyFalso();
  almacen = almacenFalso();
  bajadas = [];
  manejar = crearManejador({ repo, apify, almacen, descargar: o.descargar || descargarFalso, secretos: { cron: CRON, webhook: WEBHOOK },
    webhookUrl: URL_WEBHOOK, ahora: () => repo.ahora.t, presupuestoImagenesMs: o.presupuestoImagenesMs });
};
beforeEach(() => armar());

const pedir = async (cuerpo, { ruta = '', headers = {} } = {}) => {
  const r = await manejar(new Request(`https://sintetico.supabase.co/functions/v1/captura${ruta}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(cuerpo) }));
  const texto = await r.text();
  return { status: r.status, cuerpo: texto ? JSON.parse(texto) : null };
};
const cron = tipo => pedir({ accion: 'programada', tipo }, { headers: { 'x-radar-cron': CRON } });
const webhook = runId => pedir({ eventType: 'ACTOR.RUN.SUCCEEDED', resource: { id: runId } },
  { ruta: '/webhook', headers: { 'x-radar-webhook': WEBHOOK } });
const terminar = (id, costo = 0.12) => { const k = apify.corridas.get(id); apify.corridas.set(id, { ...k, status: 'SUCCEEDED', usageTotalUsd: costo }); };

describe('programada: historias', () => {
  test('arma la lista: Aceptó o Publicó de campañas activas, con Instagram, sin repetir', async () => {
    const r = await cron('historias');
    expect(r).toMatchObject({ status: 200, cuerpo: { ok: true, usuarios: 2 } });
    const [ini] = apify.llamadas.filter(l => l.que === 'iniciar');
    expect(ini.actorId).toBe('datavoyantlab/advanced-instagram-stories-scraper');
    expect(ini.input).toEqual({ usernames: ['sintetica_01', 'sintetica_02'] });
    expect(ini.o).toMatchObject({ maxTotalChargeUsd: 2, maxItems: 50, timeout: 900, webhook: { url: URL_WEBHOOK, secreto: WEBHOOK } });
    const k = repo.capturas.get(r.cuerpo.capturas[0]);
    expect(k).toMatchObject({ tipo: 'historias', motivo: 'diaria', campana_id: null, pedida_por: null, run_id: 'run_1',
      estado: 'corriendo', items_pedidos: 2, tope_usd: 2 });
    // el detalle lleva ids de cuentas y de campañas: nunca usuarios
    expect(k.detalle).toEqual({ cuentas: { 11: ['c1', 'c2'], 12: ['c1'] } });
    expect(JSON.stringify(k.detalle)).not.toMatch(/sintetica/);
  });
  test('reparte el costo por campaña en capturas_reparto', async () => {
    const r = await cron('historias');
    const id = r.cuerpo.capturas[0];
    expect(repo.reparto.filter(x => x.captura_id === id)).toEqual([
      { captura_id: id, campana_id: 'c1', items: 2, costo_usd: 0 }, { captura_id: id, campana_id: 'c2', items: 1, costo_usd: 0 }]);
    terminar('run_1', 0.3);
    await webhook('run_1');
    expect(repo.reparto.filter(x => x.captura_id === id).map(x => x.costo_usd)).toEqual([0.2, 0.1]);
  });
  test('el actor de respaldo si Ajustes lo eligió', async () => {
    repo.ajustes.actor_historias = 'respaldo';
    await cron('historias');
    const [ini] = apify.llamadas.filter(l => l.que === 'iniciar');
    expect(ini.actorId).toBe('dami_studio/instagram-stories-scraper');
    expect(ini.input).toMatchObject({ profiles: ['sintetica_01', 'sintetica_02'], mode: 'storiesOnly' });
    expect(JSON.stringify(ini.input)).not.toMatch(/cookie/i);
  });
  test('prioridad 1: corre aunque el mes esté casi agotado (los posts semanales no)', async () => {
    repo.capturas.set(99, { id: 99, campana_id: null, motivo: 'manual', estado: 'terminada', costo_usd: 18.5, creada: '2026-11-10T10:00:00Z' });
    expect((await cron('historias')).cuerpo.ok).toBe(true);
    expect(apify.llamadas.find(l => l.que === 'iniciar').o.maxTotalChargeUsd).toBe(1.5);
  });
  test('respeta los topes: sin presupuesto no corre y deja la fila sin_presupuesto', async () => {
    repo.capturas.set(99, { id: 99, campana_id: null, motivo: 'manual', estado: 'terminada', costo_usd: 19.9, creada: '2026-11-10T10:00:00Z' });
    expect((await cron('historias')).cuerpo).toEqual({ ok: false, motivo: 'sin_presupuesto' });
    expect(apify.llamadas).toEqual([]);
    expect([...repo.capturas.values()].find(k => k.estado === 'sin_presupuesto')).toMatchObject({ tipo: 'historias', motivo: 'diaria' });
  });
  test('una campaña que ya gastó su tope del mes queda fuera', async () => {
    repo.capturas.set(99, { id: 99, campana_id: 'c2', motivo: 'manual', estado: 'terminada', costo_usd: 6, creada: '2026-11-10T10:00:00Z' });
    const r = await cron('historias');
    expect(repo.capturas.get(r.cuerpo.capturas[0]).detalle).toEqual({ cuentas: { 11: ['c1'], 12: ['c1'] } });
    expect(repo.capturas.get(r.cuerpo.capturas[0]).campana_id).toBe('c1');   // una sola campaña: sin reparto
  });
  test('S102: el tope propio de la campaña manda (más bajo: queda fuera antes del general)', async () => {
    repo.capturas.set(99, { id: 99, campana_id: 'c2', motivo: 'manual', estado: 'terminada', costo_usd: 1, creada: '2026-11-10T10:00:00Z' });
    repo.campanas[1].tope_captura_usd = 1;
    const r = await cron('historias');
    expect(repo.capturas.get(r.cuerpo.capturas[0]).detalle).toEqual({ cuentas: { 11: ['c1'], 12: ['c1'] } });
  });
  test('apagada, con las historias apagadas o sin nadie a quien pedirle → no corre', async () => {
    repo.ajustes.historias = false;
    expect((await cron('historias')).cuerpo).toEqual({ ok: false, motivo: 'apagada' });
    repo.ajustes.historias = true; repo.ajustes.encendida = false;
    expect((await cron('historias')).cuerpo).toEqual({ ok: false, motivo: 'apagada' });
    repo.ajustes.encendida = true;
    repo.creadores.length = 0;
    expect((await cron('historias')).cuerpo).toEqual({ ok: true, capturas: [], usuarios: 0 });
    expect(apify.llamadas).toEqual([]);
  });
  test('Apify no la acepta → 502 apify_fallo y la corrida queda fallida', async () => {
    apify.falla.iniciar = true;
    expect(await cron('historias')).toMatchObject({ status: 502, cuerpo: { ok: false, motivo: 'apify_fallo' } });
    expect([...repo.capturas.values()][0]).toMatchObject({ estado: 'fallida' });
  });
});

describe('el webhook de una corrida de historias', () => {
  const lanzarYTerminar = async () => {
    const r = await cron('historias');
    terminar('run_1');
    return { id: r.cuerpo.capturas[0], w: await webhook('run_1') };
  };
  test('guarda solo las que coinciden, con qué coincidió, y cuenta las demás', async () => {
    const { id, w } = await lanzarYTerminar();
    expect(w.cuerpo).toMatchObject({ ok: true, estado: 'terminada' });
    expect(repo.historias.map(h => h.story_id)).toEqual(['3500000000000000001', '3500000000000000002', '3500000000000000003',
      '3500000000000000004', '3500000000000000006', '3500000000000000007']);
    expect(repo.historias.some(h => h.story_id === '3500000000000000005')).toBe(false);   // la que no coincide: ni fila
    expect(repo.historias[0]).toMatchObject({ captura_id: id, campana_id: 'c1', persona_id: 'p1', cuenta_id: 11,
      publicada_en: '2026-11-17T20:06:40.000Z', vence_en: '2026-11-18T20:06:40.000Z', tipo: 'imagen',
      menciona_marca: true, hashtag_campana: false, enlace_campana: false, pagada: false,
      imagen: 'c1/p1/3500000000000000001.jpg' });
    expect(repo.historias.find(h => h.story_id === '3500000000000000003')).toMatchObject({ enlace_campana: true, persona_id: 'p2' });
    expect(repo.historias.find(h => h.story_id === '3500000000000000004')).toMatchObject({ pagada: true });
    expect(repo.historias.find(h => h.story_id === '3500000000000000006')).toMatchObject({ tipo: 'video' });
    expect(repo.historias.find(h => h.story_id === '3500000000000000007')).toMatchObject({ publicada_en: null });
    expect(repo.capturas.get(id)).toMatchObject({ estado: 'terminada', items_recibidos: 8, filas_escritas: 6, costo_usd: 0.12 });
    expect(repo.capturas.get(id).detalle).toMatchObject({ coinciden: 6, no_coinciden: 1 });
  });
  test('ninguna fila guarda textos, otras cuentas mencionadas, usuarios ni URLs', async () => {
    await lanzarYTerminar();
    const todo = JSON.stringify([repo.historias, [...repo.capturas.values()].map(k => k.detalle)]);
    expect(todo).not.toMatch(/otra_cuenta_sintetica|amiga_sintetica|marca_ficticia|veranoficticio|example\.(com|org)|sintetica_0/i);
    for (const h of repo.historias) expect(Object.keys(h).sort()).toEqual(['campana_id', 'captura_id', 'creada', 'cuenta_id',
      'enlace_campana', 'hashtag_campana', 'id', 'imagen', 'menciona_marca', 'pagada', 'persona_id', 'pieza_id', 'publicada_en',
      'story_id', 'tipo', 'vence_en']);
  });
  test('sube la imagen elegida al bucket, y nada de la que no coincide', async () => {
    await lanzarYTerminar();
    expect(bajadas).toContain('https://example.com/historias/sint01-480.jpg');
    expect(bajadas).not.toContain('https://example.com/historias/sint05-1080.jpg');
    expect(bajadas.some(u => u.endsWith('.mp4'))).toBe(false);
    expect([...almacen.archivos.keys()].sort()).toEqual(['c1/p1/3500000000000000001.jpg', 'c1/p1/3500000000000000002.jpg',
      'c1/p1/3500000000000000007.jpg', 'c1/p2/3500000000000000003.jpg', 'c1/p2/3500000000000000004.jpg', 'c1/p2/3500000000000000006.jpg']);
    expect(almacen.archivos.get('c1/p1/3500000000000000001.jpg').tipo).toBe('image/jpeg');
  });
  test('crea su pieza tipo story (que el trigger de S87 vincula) y la historia apunta a ella', async () => {
    await lanzarYTerminar();
    expect(repo.piezas).toHaveLength(6);
    const p = repo.piezas[0];
    expect(p).toMatchObject({ persona_id: 'p1', campana_id: 'c1', red: 'INSTA', tipo: 'story', fecha: '2026-11-17',
      link: 'https://www.instagram.com/stories/sintetica_01/3500000000000000001/' });
    expect(p.extra).toEqual({ captura: { fecha: '2026-11-18', captura_id: 1, actor: 'datavoyantlab/advanced-instagram-stories-scraper', historia: true } });
    expect(repo.historias[0].pieza_id).toBe(p.id);
    // sin taken_at: el día de la captura
    expect(repo.piezas.find(x => x.link.includes('3500000000000000007')).fecha).toBe('2026-11-18');
  });
  test('una historia ya guardada (misma cuenta e id) no se duplica ni se vuelve a bajar', async () => {
    await lanzarYTerminar();
    repo.ahora.t = new Date('2026-11-19T23:00:00Z');
    bajadas.length = 0;
    await cron('historias');
    terminar('run_2');
    const w = await webhook('run_2');
    expect(w.cuerpo).toMatchObject({ ok: true, estado: 'terminada' });
    expect(repo.historias).toHaveLength(6);
    expect(repo.piezas).toHaveLength(6);
    expect(bajadas).toEqual([]);
    expect([...repo.capturas.values()].at(-1).detalle).toMatchObject({ ya: 6, coinciden: 0 });
  });
  test('el webhook repetido no hace nada', async () => {
    await lanzarYTerminar();
    expect((await webhook('run_1')).cuerpo).toEqual({ ok: true, ya: true });
    expect(repo.historias).toHaveLength(6);
  });
  test('sin guardar_imagen_historias, se guardan sin imagen y no se baja nada', async () => {
    repo.ajustes.guardar_imagen_historias = false;
    await lanzarYTerminar();
    expect(bajadas).toEqual([]);
    expect(repo.historias.every(h => h.imagen === null)).toBe(true);
  });
  test('si la imagen no se puede bajar o subir, la historia se guarda igual y lo cuenta en sin_imagen', async () => {
    almacen.falla.subir = true;
    const { id } = await lanzarYTerminar();
    expect(repo.historias).toHaveLength(6);
    expect(repo.historias.every(h => h.imagen === null)).toBe(true);
    expect(repo.capturas.get(id).detalle).toMatchObject({ sin_imagen: 6 });
  });
  test('las que no alcanzan en el presupuesto de tiempo quedan sin imagen', async () => {
    armar({ presupuestoImagenesMs: 30, descargar: async url => {
      bajadas.push(url);
      await new Promise(r => setTimeout(r, url.includes('sint01') ? 1 : 200));
      return { bytes: new Uint8Array([1]), tipo: 'image/jpeg' };
    } });
    const { id } = await lanzarYTerminar();
    expect(repo.historias).toHaveLength(6);
    expect(repo.historias.find(h => h.story_id === '3500000000000000001').imagen).toBe('c1/p1/3500000000000000001.jpg');
    expect(repo.historias.filter(h => h.imagen === null).length).toBe(5);
    expect(repo.capturas.get(id).detalle).toMatchObject({ sin_imagen: 5 });
  });
  test('una cuenta que no se pidió no se guarda (aunque el actor la traiga)', async () => {
    await cron('historias');
    apify.items.principal = [{ ...fixture('historias-principal.json')[0], user: { username: 'sintetica_99' } }];
    terminar('run_1');
    await webhook('run_1');
    expect(repo.historias).toEqual([]);
    expect([...repo.capturas.values()][0].detalle).toMatchObject({ sin_cuenta: 1 });
  });
});

describe('limpiar: las imágenes viejas, por la API de Storage', () => {
  test('borra las de campañas terminadas hace más de dias_imagen y deja imagen = null', async () => {
    await cron('historias');
    terminar('run_1');
    await webhook('run_1');
    // una historia de una campaña que terminó en marzo
    repo.historias.push({ id: 50, campana_id: 'c4', persona_id: 'p1', cuenta_id: 11, story_id: '1', imagen: 'c4/p1/1.jpg', creada: '2026-02-01T00:00:00Z' });
    almacen.archivos.set('c4/p1/1.jpg', {});
    repo.ajustes.encendida = false;   // corre aunque esté apagada
    const r = await cron('limpiar');
    expect(r.cuerpo).toEqual({ ok: true, borradas: 0, imagenes: 1 });
    expect(almacen.borrados).toEqual(['c4/p1/1.jpg']);
    expect(repo.historias.find(h => h.id === 50).imagen).toBe(null);
    expect(repo.historias.filter(h => h.imagen).length).toBe(6);   // las de c1 (activa) siguen
  });
  test('si Storage no deja borrar, la fila conserva su imagen (se intenta la próxima semana)', async () => {
    repo.historias.push({ id: 50, campana_id: 'c4', persona_id: 'p1', cuenta_id: 11, story_id: '1', imagen: 'c4/p1/1.jpg', creada: '2026-02-01T00:00:00Z' });
    almacen.borrar = async () => false;
    expect((await cron('limpiar')).cuerpo).toEqual({ ok: true, borradas: 0, imagenes: 0 });
    expect(repo.historias[0].imagen).toBe('c4/p1/1.jpg');
  });
});

describe('crearDescargar: bajar una imagen', () => {
  const respuesta = (cuerpo, tipo = 'image/jpeg', status = 200) => new Response(cuerpo, { status, headers: { 'Content-Type': tipo } });
  test('solo https, solo imágenes y de 2 MB o menos', async () => {
    const pedidos = [];
    const f = async (url, init) => { pedidos.push({ url, init }); return respuesta(new Uint8Array([1, 2, 3])); };
    const descargar = crearDescargar({ fetch: f });
    expect(await descargar('https://example.com/a.jpg')).toEqual({ bytes: new Uint8Array([1, 2, 3]), tipo: 'image/jpeg' });
    expect(await descargar('http://example.com/a.jpg')).toBe(null);
    expect(await descargar('file:///etc/passwd')).toBe(null);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].init.signal).toBeTruthy();
    expect(pedidos[0].init.headers?.Cookie).toBeUndefined();
    expect(await crearDescargar({ fetch: async () => respuesta('<html>', 'text/html') })('https://example.com/a')).toBe(null);
    expect(await crearDescargar({ fetch: async () => respuesta(new Uint8Array(2 * 1024 * 1024 + 1)) })('https://example.com/a')).toBe(null);
    expect(await crearDescargar({ fetch: async () => respuesta('x', 'image/jpeg', 404) })('https://example.com/a')).toBe(null);
    expect(await crearDescargar({ fetch: async () => { throw new Error('red'); } })('https://example.com/a')).toBe(null);
  });
});

describe('crearAlmacen: el bucket historias con la clave secreta', () => {
  test('sube con upsert y su tipo; borra de a lotes; responde si se pudo', async () => {
    const hechos = [];
    const admin = { storage: { from: bucket => ({
      upload: async (ruta, bytes, o) => { hechos.push({ que: 'subir', bucket, ruta, o }); return { error: null }; },
      remove: async rutas => { hechos.push({ que: 'borrar', bucket, rutas }); return { error: rutas.includes('x') ? { message: 'no' } : null }; },
    }) } };
    const a = crearAlmacen(admin);
    expect(await a.subir('c1/p1/1.jpg', new Uint8Array([1]), 'image/jpeg')).toBe(true);
    expect(hechos[0]).toMatchObject({ bucket: 'historias', ruta: 'c1/p1/1.jpg', o: { contentType: 'image/jpeg', upsert: true } });
    expect(await a.borrar(['c1/p1/1.jpg'])).toBe(true);
    expect(await a.borrar(['x'])).toBe(false);
  });
});
