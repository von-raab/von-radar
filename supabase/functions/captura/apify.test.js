// S99: el cliente mínimo de la API de Apify (docs/captura-automatica.md §4), con un `fetch` de mentira: nada sale a la
// red. El token va SOLO en `Authorization: Bearer`; nunca en la URL ni en un mensaje de error.
import { describe, test, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { crearApify, webhooksDe, ErrorApify, BASE, PLAZO_MS } from './apify.js';

const TOKEN = 'apify_api_SINTETICO_no_es_real_0000';
const fixture = nombre => readFileSync(new URL(`./fixtures/${nombre}`, import.meta.url), 'utf8');
const json = (cuerpo, status = 200, headers = {}) => new Response(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
  { status, headers: { 'Content-Type': 'application/json', ...headers } });

/** Un fetch que responde en orden lo que se le da y anota cada pedido. */
const fetchFalso = (...respuestas) => {
  const pedidos = [];
  const f = vi.fn(async (url, init = {}) => {
    pedidos.push({ url: String(url), metodo: init.method || 'GET', headers: new Headers(init.headers), cuerpo: init.body });
    const r = respuestas.shift();
    if (r instanceof Error) throw r;
    return typeof r === 'function' ? r() : r;
  });
  return Object.assign(f, { pedidos });
};
const sinEspera = () => Promise.resolve();
const WEBHOOK = { url: 'https://sintetico.supabase.co/functions/v1/captura/webhook', secreto: 'secreto-webhook-sintetico' };

describe('iniciarCorrida', () => {
  test('POST a /acts/<usuario>~<actor>/runs con el input, los topes y el webhook; el token solo en el header', async () => {
    const f = fetchFalso(json({ data: { id: 'run_sint_01', status: 'READY', defaultDatasetId: 'ds_sint_01' } }, 201));
    const apify = crearApify({ token: TOKEN, fetch: f, esperar: sinEspera });
    const run = await apify.iniciarCorrida('apify/instagram-scraper', { directUrls: ['https://www.instagram.com/p/SINT02foto/'] },
      { maxTotalChargeUsd: 2, maxItems: 2, timeout: 600, webhook: WEBHOOK });
    expect(run).toEqual({ id: 'run_sint_01', status: 'READY', defaultDatasetId: 'ds_sint_01' });
    const [p] = f.pedidos;
    expect(p.metodo).toBe('POST');
    const url = new URL(p.url);
    expect(`${url.origin}${url.pathname}`).toBe(`${BASE}/acts/apify~instagram-scraper/runs`);
    expect(url.searchParams.get('maxTotalChargeUsd')).toBe('2');
    expect(url.searchParams.get('maxItems')).toBe('2');
    expect(url.searchParams.get('timeout')).toBe('600');
    expect(url.searchParams.has('token')).toBe(false);
    expect(p.url).not.toContain(TOKEN);
    expect(p.headers.get('Authorization')).toBe(`Bearer ${TOKEN}`);
    expect(p.headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(p.cuerpo)).toEqual({ directUrls: ['https://www.instagram.com/p/SINT02foto/'] });
    const webhooks = JSON.parse(atob(url.searchParams.get('webhooks')));
    expect(webhooks).toEqual([{
      eventTypes: ['ACTOR.RUN.SUCCEEDED', 'ACTOR.RUN.FAILED', 'ACTOR.RUN.TIMED_OUT', 'ACTOR.RUN.ABORTED'],
      requestUrl: WEBHOOK.url,
      headersTemplate: JSON.stringify({ 'x-radar-webhook': WEBHOOK.secreto }),
    }]);
  });
  test('webhooksDe es base64 de la lista de webhooks (headersTemplate es un texto JSON)', () => {
    const w = JSON.parse(atob(webhooksDe(WEBHOOK)));
    expect(JSON.parse(w[0].headersTemplate)).toEqual({ 'x-radar-webhook': WEBHOOK.secreto });
    expect(webhooksDe(WEBHOOK)).not.toContain(TOKEN);
  });
});

describe('un reintento ante 429 o 5xx', () => {
  test('429 y después bien: dos pedidos', async () => {
    const f = fetchFalso(json({ error: { type: 'rate-limit-exceeded' } }, 429, { 'Retry-After': '1' }), json(JSON.parse(fixture('run-terminado.json'))));
    const esperar = vi.fn(sinEspera);
    const run = await crearApify({ token: TOKEN, fetch: f, esperar }).leerCorrida('run_sint_01');
    expect(run.status).toBe('SUCCEEDED');
    expect(f).toHaveBeenCalledTimes(2);
    expect(esperar).toHaveBeenCalledTimes(1);
  });
  test('500 dos veces: falla con ErrorApify después del único reintento', async () => {
    const f = fetchFalso(json({}, 500), json({}, 503));
    await expect(crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }).leerCorrida('run_x'))
      .rejects.toMatchObject({ name: 'ErrorApify', status: 503 });
    expect(f).toHaveBeenCalledTimes(2);
  });
  test('un 400 o un 401 no se reintenta', async () => {
    const f = fetchFalso(json({ error: { message: 'mal' } }, 400));
    await expect(crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }).leerCorrida('run_x')).rejects.toBeInstanceOf(ErrorApify);
    expect(f).toHaveBeenCalledTimes(1);
  });
  test('una falla de red se reintenta una vez', async () => {
    const f = fetchFalso(new TypeError('network'), json(JSON.parse(fixture('run-fallido.json'))));
    expect((await crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }).leerCorrida('run_sint_02')).status).toBe('FAILED');
  });
});

describe('los errores no llevan el token ni lo que dijo Apify', () => {
  test('aunque Apify o la red repitan el token, el mensaje es limpio', async () => {
    const f = fetchFalso(json({ error: { message: `token ${TOKEN} inválido` } }, 401));
    const e = await crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }).leerCorrida('run_x').catch(x => x);
    expect(e).toBeInstanceOf(ErrorApify);
    expect(e.status).toBe(401);
    expect(e.message).not.toContain(TOKEN);
    expect(e.message).not.toContain('inválido');
    expect(String(e.stack)).not.toContain(TOKEN);
    const g = fetchFalso(new TypeError(`fallo con ${TOKEN}`), new TypeError(`fallo con ${TOKEN}`));
    const e2 = await crearApify({ token: TOKEN, fetch: g, esperar: sinEspera }).leerCorrida('run_x').catch(x => x);
    expect(e2.status).toBe(0);
    expect(e2.message).not.toContain(TOKEN);
    expect(e2.cause).toBeUndefined();
  });
  test('sin token, no hay cliente', () => {
    expect(() => crearApify({ token: '', fetch: fetchFalso() })).toThrow();
  });
});

describe('leer', () => {
  test('leerCorrida: GET /actor-runs/<id>; devuelve data', async () => {
    const f = fetchFalso(json(JSON.parse(fixture('run-costo-preliminar.json'))));
    const run = await crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }).leerCorrida('run_sint_01');
    expect(f.pedidos[0].url).toBe(`${BASE}/actor-runs/run_sint_01`);
    expect(run.usageTotalUsd).toBe(0.03);
  });
  test('leerItems: GET /datasets/<id>/items con clean, formato JSON y límite', async () => {
    const f = fetchFalso(json(JSON.parse(fixture('instagram-posts.json'))));
    const items = await crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }).leerItems('ds_sint_01', { limit: 110 });
    expect(items).toHaveLength(5);
    const url = new URL(f.pedidos[0].url);
    expect(url.pathname).toBe('/v2/datasets/ds_sint_01/items');
    expect(Object.fromEntries(url.searchParams)).toEqual({ clean: 'true', format: 'json', limit: '110' });
  });
  test('los ids van escapados en la ruta', async () => {
    const f = fetchFalso(json({ data: {} }));
    await crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }).leerCorrida('../users/me');
    expect(f.pedidos[0].url).toBe(`${BASE}/actor-runs/..%2Fusers%2Fme`);
  });
});

describe('probar', () => {
  test('el nombre del plan y, si el token deja, el límite y el uso del mes', async () => {
    const f = fetchFalso(json(JSON.parse(fixture('usuario-yo.json'))), json(JSON.parse(fixture('limites.json'))));
    const r = await crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }).probar();
    expect(r).toEqual({ plan: 'STARTER', limites: { maxMensualUsd: 25, usadoMesUsd: 3.2 } });
    expect(JSON.stringify(r)).not.toContain('cuenta_sintetica');   // ni el usuario ni el id de la cuenta
    expect(f.pedidos.map(p => new URL(p.url).pathname)).toEqual(['/v2/users/me', '/v2/users/me/limits']);
  });
  test('con un token limitado que no deja leer los límites: solo el plan', async () => {
    const f = fetchFalso(json(JSON.parse(fixture('usuario-yo.json'))), json({ error: {} }, 403));
    expect(await crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }).probar()).toEqual({ plan: 'STARTER', limites: null });
  });
});

// S109 (R6): un POST /runs que no se sabe si entró no se repite (podría quedar una segunda corrida pagada y sin fila),
// y ningún pedido a Apify espera para siempre.
describe('S109: POST /runs no se reintenta y todo pedido tiene tope de tiempo', () => {
  const iniciar = apify => apify.iniciarCorrida('apify/instagram-scraper', { directUrls: [] },
    { maxTotalChargeUsd: 2, maxItems: 2, timeout: 600, webhook: WEBHOOK });
  test('un POST /runs con 502 no se reintenta: falla con ErrorApify en el primer pedido', async () => {
    const f = fetchFalso(json({}, 502), json({ data: { id: 'run_doble' } }, 201));
    await expect(iniciar(crearApify({ token: TOKEN, fetch: f, esperar: sinEspera })))
      .rejects.toMatchObject({ name: 'ErrorApify', status: 502 });
    expect(f).toHaveBeenCalledTimes(1);
  });
  test('ni con 429 ni con la red cortada después de mandarlo', async () => {
    const f = fetchFalso(json({}, 429, { 'Retry-After': '1' }), json({ data: { id: 'run_doble' } }, 201));
    await expect(iniciar(crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }))).rejects.toMatchObject({ status: 429 });
    const g = fetchFalso(new TypeError('network'), json({ data: { id: 'run_doble' } }, 201));
    await expect(iniciar(crearApify({ token: TOKEN, fetch: g, esperar: sinEspera }))).rejects.toMatchObject({ status: 0 });
    expect(f).toHaveBeenCalledTimes(1);
    expect(g).toHaveBeenCalledTimes(1);
  });
  test('los GET sí se reintentan una vez (leer no cobra)', async () => {
    const f = fetchFalso(json({}, 502), json(JSON.parse(fixture('run-terminado.json'))));
    expect((await crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }).leerCorrida('run_sint_01')).status).toBe('SUCCEEDED');
    expect(f).toHaveBeenCalledTimes(2);
  });
  test('cada pedido lleva una señal para cortarlo; el tope por defecto es de 20 s', async () => {
    const senales = [];
    const f = vi.fn(async (url, init) => { senales.push(init.signal); return json({ data: {} }); });
    await crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }).leerCorrida('run_x');
    await iniciar(crearApify({ token: TOKEN, fetch: f, esperar: sinEspera }));
    expect(senales).toHaveLength(2);
    for (const s of senales) expect(s).toBeInstanceOf(AbortSignal);
    expect(PLAZO_MS).toBe(20_000);
  });
  test('un fetch a Apify que no responde se corta a los 20 s', async () => {
    vi.useFakeTimers();
    try {
      // no responde nunca: solo termina si lo abortan
      const f = vi.fn((url, init) => new Promise((_, mal) => init.signal.addEventListener('abort', () => mal(init.signal.reason))));
      const p = iniciar(crearApify({ token: TOKEN, fetch: f, esperar: sinEspera })).catch(e => e);
      await vi.advanceTimersByTimeAsync(19_999);
      expect(await Promise.race([p, Promise.resolve('sigue')])).toBe('sigue');
      await vi.advanceTimersByTimeAsync(1);
      const e = await p;
      expect(e).toMatchObject({ name: 'ErrorApify', status: 0 });
      expect(f).toHaveBeenCalledTimes(1);   // POST: tampoco se reintenta tras el corte
    } finally { vi.useRealTimers(); }
  });
});
