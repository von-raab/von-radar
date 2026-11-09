// S64 · La base más cerrada (docs/slices/S64-base-mas-cerrada.md, PRD v4 §3).
//
//   * Los enlaces públicos se crean solo por la RPC crear_enlace_publico (security definer): un INSERT directo por la
//     Data API falla, y el enlace que crea la RPC abre la página pública.
//   * La lista pública muestra iniciales, nunca foto (lista_publica ya no la entrega).
//   * Confirmar la lista no sube la versión de la propuesta: el autoguardado del dueño sigue guardando.
// Datos sintéticos: una propuesta con nombre único por test, que se borra al final (los enlaces caen en cascada).
import { test, expect } from '@playwright/test';
import { bloquearRedExterna } from './radar.mjs';
import { escribirBase, leerBase, sesionDe, supabaseLocal } from './sesiones.mjs';

const SELECCION = ['ig:sintetica_01', 'ig:sintetica_02'];
const unico = () => `Prueba S64 ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const crearPropuesta = async () => {
  const { status, filas } = await escribirBase('propuestas', { cuerpo: { nombre: unico(), estado: 'enviada', seleccion: SELECCION } });
  expect(status).toBe(201);
  return filas[0];
};
const borrarPropuesta = id => escribirBase(`propuestas?id=eq.${id}`, { metodo: 'DELETE' });

const rpc = async (nombre, cuerpo, rol = null) => {
  const { url, clave } = supabaseLocal();
  return fetch(`${url}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json',
      ...(rol ? { Authorization: `Bearer ${sesionDe(rol).access_token}` } : {}) },
    body: JSON.stringify(cuerpo),
  });
};

test('64.1 · el enlace creado por la RPC abre la lista pública, que muestra iniciales y ninguna foto', async ({ page }) => {
  const propuesta = await crearPropuesta();
  try {
    // un INSERT directo ya no entra, ni con un hash inventado
    const directo = await escribirBase('enlaces_publicos', { cuerpo: {
      tipo: 'lista', token_hash: '\\x6464', propuesta_id: propuesta.id } });
    expect(directo.status).toBeGreaterThanOrEqual(400);
    expect(await leerBase(`enlaces_publicos?select=id&propuesta_id=eq.${propuesta.id}`)).toEqual([]);

    // la RPC sí, y lo deja a nombre de quien la llama
    const r = await rpc('crear_enlace_publico', { p_tipo: 'lista', p_propuesta_id: propuesta.id }, 'equipo');
    expect(r.status).toBe(200);
    const { token } = await r.json();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const errores = [];
    await bloquearRedExterna(page, errores);
    page.on('pageerror', e => errores.push(String(e)));
    await page.goto(`/p/lista/${token}`);
    await expect(page.locator('#pub')).toHaveAttribute('data-estado', 'valido');
    const tarjetas = page.locator('.pl-tarjeta');
    await expect(tarjetas).toHaveCount(SELECCION.length);

    const personas = await leerBase(`personas?select=id,usuario&id=in.(${SELECCION.map(encodeURIComponent).join(',')})`);
    for (const p of personas) {
      const ini = p.usuario.replace(/^@+/, '').slice(0, 2).toUpperCase();
      await expect(page.locator(`.pl-tarjeta[data-creador="${p.id}"] .pl-foto`)).toHaveText(ini);
    }
    await expect(page.locator('.pl-tarjeta img')).toHaveCount(0);

    // por la API, la lista tampoco trae foto
    const lista = await (await rpc('lista_publica', { p_token: token })).json();
    expect(lista.creadores.every(c => !('foto' in c))).toBe(true);
    expect(errores).toEqual([]);
  } finally {
    await borrarPropuesta(propuesta.id);
  }
});

test('64.2 · confirmar la lista aprueba la propuesta sin subirle la versión; el guardado del dueño sigue entrando', async () => {
  const propuesta = await crearPropuesta();
  try {
    const { token } = await (await rpc('crear_enlace_publico', { p_tipo: 'lista', p_propuesta_id: propuesta.id }, 'equipo')).json();
    expect((await rpc('confirmar_lista', { p_token: token })).status).toBe(200);
    const [despues] = await leerBase(`propuestas?select=estado,version&id=eq.${propuesta.id}`);
    expect(despues).toEqual({ estado: 'aprobada', version: propuesta.version });

    // el autoguardado del dueño, con la versión que había leído antes de la confirmación
    const guardado = await escribirBase(`propuestas?id=eq.${propuesta.id}&version=eq.${propuesta.version}`,
      { metodo: 'PATCH', cuerpo: { nombre: `${propuesta.nombre} (editada)` } });
    expect(guardado.status).toBe(200);
    expect(guardado.filas).toHaveLength(1);
    expect(guardado.filas[0]).toMatchObject({ estado: 'aprobada', version: propuesta.version + 1 });
  } finally {
    await borrarPropuesta(propuesta.id);
  }
});
