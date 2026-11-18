// Mejoras (contactos a pedido): la fila completa de `contactos` de un creador se lee al abrir su ficha o su editor, en
// un pedido de esa persona (las de una fundida juntas), y los conteos de Auditoría y Kal.AI salen de la base con
// count=exact y sin filas (HEAD). Con el supabase-js de verdad y un fetch de mentira que anota cada pedido. Todo sintético.
import { describe, test, expect, vi, afterEach } from 'vitest';

const memoria = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
};
let pedidos;
/** datos/contactos.js con el cliente de verdad y `responder(pedido)` → {status, cuerpo, rango}. */
const cargarModulo = async (responder) => {
  pedidos = [];
  vi.stubGlobal('localStorage', memoria());
  vi.stubGlobal('sessionStorage', memoria());
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', async (url, opciones = {}) => {
    const u = new URL(String(url));
    const p = { metodo: opciones.method || 'GET', ruta: u.pathname, params: [...u.searchParams],
      prefer: new Headers(opciones.headers).get('prefer') || '' };
    pedidos.push(p);
    const r = responder(p);
    return new Response(p.metodo === 'HEAD' ? null : JSON.stringify(r.cuerpo ?? []), { status: r.status ?? 200,
      headers: { 'content-type': 'application/json', 'content-range': r.rango ?? '*/*' } });
  });
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'clave-publica-de-mentira');
  vi.resetModules();
  return import('./contactos.js');
};
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const valor = (p, k) => p.params.find(([x]) => x === k)?.[1];
const FILA = { persona_id: 'p-1', rut: null, telefono: null, direccion: null, email: null, tarifa: null, extra: {} };

describe('leerContactos: la fila completa de un creador, a pedido', () => {
  test('un solo pedido a contactos, con las columnas completas y solo los ids de esa persona', async () => {
    const { leerContactos } = await cargarModulo(() => ({ cuerpo: [FILA] }));
    const filas = await leerContactos(['p-1']);
    expect(filas).toEqual([FILA]);
    expect(pedidos).toHaveLength(1);
    const [p] = pedidos;
    expect(p.ruta).toBe('/rest/v1/contactos');
    expect(p.metodo).toBe('GET');
    expect(valor(p, 'select')).toBe('persona_id,rut,telefono,direccion,email,tarifa,extra');
    expect(valor(p, 'persona_id')).toBe('in.(p-1)');
  });

  test('una persona fundida pide sus ids juntos, sin repetir', async () => {
    const { leerContactos } = await cargarModulo(() => ({ cuerpo: [] }));
    expect(await leerContactos(['p-2a', 'p-2b', 'p-2a'])).toEqual([]);
    expect(pedidos).toHaveLength(1);
    expect(valor(pedidos[0], 'persona_id')).toBe('in.(p-2a,p-2b)');
  });

  test('sin ids no pide nada', async () => {
    const { leerContactos } = await cargarModulo(() => ({ cuerpo: [] }));
    expect(await leerContactos([])).toEqual([]);
    expect(pedidos).toEqual([]);
  });

  test('si la base falla, lanza (quien llama lo dice en la ficha)', async () => {
    const { leerContactos } = await cargarModulo(() => ({ status: 500, cuerpo: { code: 'XX000', message: 'falla de mentira' } }));
    await expect(leerContactos(['p-1'])).rejects.toThrow();
  });
});

describe('contarConDato: los conteos de Auditoría y Kal.AI, sin bajar filas', () => {
  test('un pedido HEAD con count=exact por campo, filtrado por ese campo no nulo', async () => {
    const cuenta = { telefono: 12, rut: 7 };
    const { contarConDato } = await cargarModulo(p => ({ rango: `*/${cuenta[valor(p, 'telefono') ? 'telefono' : 'rut']}` }));
    expect(await contarConDato(['telefono', 'rut'])).toEqual({ telefono: 12, rut: 7 });
    expect(pedidos).toHaveLength(2);
    for (const p of pedidos) {
      expect(p.metodo).toBe('HEAD');
      expect(p.ruta).toBe('/rest/v1/contactos');
      expect(p.prefer).toMatch(/count=exact/);
      expect(valor(p, 'select')).toBe('persona_id');
    }
    expect(valor(pedidos[0], 'telefono')).toBe('not.is.null');
    expect(valor(pedidos[1], 'rut')).toBe('not.is.null');
  });

  test('lo editado por el equipo cuenta una vez: fuera de la base esos ids, y suman los que lo tienen editado', async () => {
    const { contarConDato } = await cargarModulo(() => ({ rango: '*/10' }));
    const r = await contarConDato(['telefono'], { telefono: { fuera: ['p-1', 'p "2"'], suman: 2 } });
    expect(r).toEqual({ telefono: 12 });
    expect(valor(pedidos[0], 'persona_id')).toBe('not.in.("p-1","p \\"2\\"")');
  });

  test('si la base falla, lanza', async () => {
    const { contarConDato } = await cargarModulo(() => ({ status: 500 }));
    await expect(contarConDato(['telefono'])).rejects.toThrow();
  });
});
