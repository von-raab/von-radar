// Contactos a pedido y, desde S119, de a uno por RPC: la fila completa de `contactos` de un creador se lee al abrir su
// ficha o su editor con contacto_de (las de una fundida juntas; la base anota la lectura y tiene un tope por hora), y
// los conteos de Auditoría y Kal.AI salen de contar_con_dato, sin filas. Con el supabase-js de verdad y un fetch de
// mentira que anota cada pedido. Todo sintético.
import { describe, test, expect, afterEach } from 'vitest';
import { entornoCliente, soltarEntorno } from '../sesion/almacen-falso.mjs';

let pedidos;
/** datos/contactos.js con el cliente de verdad y `responder(pedido)` → {status, cuerpo}. */
const cargarModulo = async (responder) => {
  pedidos = [];
  entornoCliente({ enLinea: true, fetch: async (url, opciones = {}) => {
    const u = new URL(String(url));
    const p = { metodo: opciones.method || 'GET', ruta: u.pathname, params: [...u.searchParams],
      cuerpo: opciones.body ? JSON.parse(String(opciones.body)) : null };
    pedidos.push(p);
    const r = responder(p);
    return new Response(JSON.stringify(r.cuerpo ?? []), { status: r.status ?? 200,
      headers: { 'content-type': 'application/json' } });
  } });
  return import('./contactos.js');
};
afterEach(soltarEntorno);

const FILA = { persona_id: 'p-1', rut: null, telefono: null, direccion: null, email: null, tarifa: null, extra: {} };

describe('leerContactos: la fila completa de un creador, a pedido (contacto_de)', () => {
  test('un solo pedido a la RPC, con los ids de esa persona; nunca a la tabla', async () => {
    const { leerContactos } = await cargarModulo(() => ({ cuerpo: [FILA] }));
    expect(await leerContactos(['p-1'])).toEqual([FILA]);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toMatchObject({ metodo: 'POST', ruta: '/rest/v1/rpc/contacto_de', cuerpo: { p_ids: ['p-1'] } });
  });

  test('una persona fundida pide sus ids juntos, sin repetir', async () => {
    const { leerContactos } = await cargarModulo(() => ({ cuerpo: [] }));
    expect(await leerContactos(['p-2a', 'p-2b', 'p-2a'])).toEqual([]);
    expect(pedidos.map(p => p.cuerpo)).toEqual([{ p_ids: ['p-2a', 'p-2b'] }]);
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

  test('pasado el tope de la hora (VR016) lanza con su motivo y lo que se le dice a la persona', async () => {
    const { leerContactos } = await cargarModulo(() => ({ status: 400, cuerpo: { code: 'VR016', message: 'tope_contactos' } }));
    await expect(leerContactos(['p-1'])).rejects.toMatchObject({ motivo: 'tope-contactos',
      message: 'Contactos fuera de tus campañas en pausa por seguridad (más de 2.000 en la última hora): se reanudan solos antes de una hora.' });
  });
});

describe('contarConDato: los conteos de Auditoría y Kal.AI, sin bajar filas (contar_con_dato)', () => {
  test('un pedido por campo a la RPC', async () => {
    const cuenta = { telefono: 12, rut: 7 };
    const { contarConDato } = await cargarModulo(p => ({ cuerpo: cuenta[p.cuerpo.p_campo] }));
    expect(await contarConDato(['telefono', 'rut'])).toEqual({ telefono: 12, rut: 7 });
    expect(pedidos.map(p => [p.metodo, p.ruta, p.cuerpo])).toEqual([
      ['POST', '/rest/v1/rpc/contar_con_dato', { p_campo: 'telefono', p_fuera: [] }],
      ['POST', '/rest/v1/rpc/contar_con_dato', { p_campo: 'rut', p_fuera: [] }]]);
  });

  test('lo editado por el equipo cuenta una vez: fuera de la base esos ids, y suman los que lo tienen editado', async () => {
    const { contarConDato } = await cargarModulo(() => ({ cuerpo: 10 }));
    expect(await contarConDato(['telefono'], { telefono: { fuera: ['p-1', 'p "2"'], suman: 2 } })).toEqual({ telefono: 12 });
    expect(pedidos[0].cuerpo).toEqual({ p_campo: 'telefono', p_fuera: ['p-1', 'p "2"'] });
  });

  test('si la base falla, lanza', async () => {
    const { contarConDato } = await cargarModulo(() => ({ status: 500 }));
    await expect(contarConDato(['telefono'])).rejects.toThrow();
  });
});

describe('leerContactosVistos: Auditoría, cuántos contactos vio alguien (contactos_vistos)', () => {
  test('pide a la RPC por persona y período y separa el total de los días', async () => {
    const { leerContactosVistos } = await cargarModulo(() => ({ cuerpo: [{ dia: null, personas: 5 },
      { dia: '2026-12-02', personas: 4 }, { dia: '2026-12-01', personas: 2 }] }));
    expect(await leerContactosVistos('u-1', '2026-11-02T03:00:00.000Z')).toEqual({ total: 5,
      dias: [['2026-12-02', 4], ['2026-12-01', 2]] });
    expect(pedidos[0]).toMatchObject({ metodo: 'POST', ruta: '/rest/v1/rpc/contactos_vistos',
      cuerpo: { p_user_id: 'u-1', p_desde: '2026-11-02T03:00:00.000Z' } });
  });

  test('sin lecturas: total 0 y ningún día', async () => {
    const { leerContactosVistos } = await cargarModulo(() => ({ cuerpo: [] }));
    expect(await leerContactosVistos('u-1', null)).toEqual({ total: 0, dias: [] });
  });
});
