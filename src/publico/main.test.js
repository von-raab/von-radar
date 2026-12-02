// La entrada de las páginas públicas (/p/<tipo>/<token>): si el enlace es válido pero el archivo de la página no llega
// (mala red en el celular) o falla al pintar, la persona tiene que ver qué pasó y un "Reintentar", no el título solo.
//
// Vitest corre sin DOM: el documento es de mentira, con #pub, #pubContenido y el botón que pinta main.js.
import { test, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../datos/cliente-publico.js', () => ({
  rpcPublica: async (nombre, { p_tipo }) => ({ tipo: p_tipo, valido: true, vence: '2026-12-01T12:00:00Z', motivo: null }),
}));
// el chunk de la lista no llega
vi.mock('./lista.js', () => { throw new TypeError('Failed to fetch dynamically imported module: /assets/lista-XXXX.js'); });
// el del reporte llega, pero falla al pintar
vi.mock('./reporte.js', () => ({ pintar: async () => { throw new Error('se cayó al pintar'); } }));

const TOKEN = 'A'.repeat(43);
let pagina; let sinCapturar;
const oyente = e => sinCapturar.push(String(e?.message || e));

const documento = () => {
  const raiz = { dataset: {}, innerHTML: '', setAttribute() {} };
  const contenido = { innerHTML: '' };
  const boton = { oyentes: [], addEventListener(t, fn) { if (t === 'click') this.oyentes.push(fn); } };
  vi.stubGlobal('document', {
    title: '',
    getElementById: id => (id === 'pub' ? raiz : id === 'pubContenido' ? contenido : id === 'pubReintentar' && /pubReintentar/.test(raiz.innerHTML) ? boton : null),
  });
  return { raiz, boton };
};
const abrir = async ruta => {
  const recargar = vi.fn();
  vi.stubGlobal('location', { pathname: ruta, reload: recargar });
  const d = documento();
  vi.resetModules();
  await import('./main.js');
  await new Promise(r => setTimeout(r, 20));
  return { ...d, recargar };
};

beforeEach(() => { sinCapturar = []; process.on('unhandledRejection', oyente); });
afterEach(() => { process.off('unhandledRejection', oyente); vi.unstubAllGlobals(); pagina = null; });

test('si el archivo de la página no llega, dice que no se pudo abrir y "Reintentar" vuelve a cargar', async () => {
  pagina = await abrir(`/p/lista/${TOKEN}`);
  expect(pagina.raiz.dataset.estado).toBe('error');
  expect(pagina.raiz.innerHTML).toContain('No pudimos abrir el enlace');
  expect(pagina.raiz.innerHTML).toContain('Reintentar');
  expect(sinCapturar).toEqual([]);
  pagina.boton.oyentes.forEach(fn => fn());
  expect(pagina.recargar).toHaveBeenCalledTimes(1);
});

test('si la página falla al pintar, también queda "Reintentar"', async () => {
  pagina = await abrir(`/p/reporte/${TOKEN}`);
  expect(pagina.raiz.dataset.estado).toBe('error');
  expect(pagina.raiz.innerHTML).toContain('Reintentar');
  expect(sinCapturar).toEqual([]);
});
