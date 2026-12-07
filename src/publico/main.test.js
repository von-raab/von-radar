// La entrada de las páginas públicas (/p/<tipo>/<token>): si el enlace es válido pero el archivo de la página no llega
// (mala red en el celular) o falla al pintar, la persona tiene que ver qué pasó y un "Reintentar", no el título solo.
//
// Vitest corre sin DOM: el documento es de mentira, con #pub, #pubContenido y el botón que pinta main.js.
import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../datos/cliente-publico.js', () => ({
  rpcPublica: async (nombre, { p_tipo }) => ({ tipo: p_tipo, valido: true, vence: '2026-12-01T12:00:00Z', motivo: null }),
}));
// el chunk de la lista no llega
vi.mock('./lista.js', () => { throw new TypeError('Failed to fetch dynamically imported module: /assets/lista-XXXX.js'); });
// el del reporte llega, pero falla al pintar
vi.mock('./reporte.js', () => ({ pintar: async () => { throw new Error('se cayó al pintar'); } }));
// S97: la revisión del cliente tiene su página
const pintoRevision = vi.fn(async () => {});
vi.mock('./revision.js', () => ({ pintar: pintoRevision }));
// S55: el formulario para creadores también tiene la suya
const pintoFormulario = vi.fn(async () => {});
vi.mock('./formulario.js', () => ({ pintar: pintoFormulario }));

const TOKEN = 'A'.repeat(43);
let pagina; let sinCapturar;
const oyente = e => sinCapturar.push(String(e?.message || e));

const documento = () => {
  const atributos = {};
  const raiz = { dataset: {}, innerHTML: '', setAttribute: (k, v) => { atributos[k] = v; } };
  const contenido = { innerHTML: '' };
  const estado = { textContent: '' };
  const boton = { oyentes: [], addEventListener(t, fn) { if (t === 'click') this.oyentes.push(fn); } };
  vi.stubGlobal('document', {
    title: '',
    getElementById: id => (id === 'pub' ? raiz : id === 'pubContenido' ? contenido : id === 'pubEstado' ? estado
      : id === 'pubReintentar' && /pubReintentar/.test(raiz.innerHTML) ? boton : null),
  });
  return { raiz, boton, estado, atributos };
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

test('S97: /p/revision/<token> abre la página de la revisión, con su título', async () => {
  pagina = await abrir(`/p/revision/${TOKEN}`);
  expect(pagina.raiz.dataset.estado).toBe('valido');
  expect(pagina.raiz.innerHTML).toContain('Revisión de contenido');
  expect(pintoRevision).toHaveBeenCalledTimes(1);
  expect(pintoRevision.mock.calls[0][1]).toMatchObject({ token: TOKEN });
});

test('S55: /p/form/<token> abre la página del formulario con su token', async () => {
  pagina = await abrir(`/p/form/${TOKEN}`);
  expect(pagina.raiz.dataset.estado).toBe('valido');
  expect(pintoFormulario).toHaveBeenCalledTimes(1);
  expect(pintoFormulario.mock.calls[0][1]).toMatchObject({ token: TOKEN });
});

// S105 (P4): el <main> no es una región viva: lo que se pinta adentro (la lista entera, el reporte) no se lee de corrido.
// Solo el cambio de estado se anuncia, en un role="status" aparte que está vacío desde el principio.
const HTML = readFileSync(join(import.meta.dirname, '..', '..', 'publico.html'), 'utf8');

test('P4: #pub sin aria-live ni aria-busy; el role="status" existe antes de pintar, vacío y fuera de #pub', () => {
  const main = HTML.match(/<main[^>]*id="pub"[^>]*>/)?.[0] ?? '';
  expect(main).not.toBe('');
  expect(main).not.toMatch(/aria-live|aria-busy/);
  const estado = HTML.match(/<p[^>]*id="pubEstado"[^>]*>([^<]*)<\/p>/);
  expect(estado?.[0]).toMatch(/role="status"/);
  expect(estado?.[1]).toBe('');
  expect(HTML.indexOf('id="pubEstado"')).toBeGreaterThan(HTML.indexOf('</main>'));
});

test('P4: al abrir, el estado dice "Enlace abierto" y #pub no se marca ocupado', async () => {
  pagina = await abrir(`/p/form/${TOKEN}`);
  expect(pagina.estado.textContent).toBe('Enlace abierto');
  expect(pagina.atributos).not.toHaveProperty('aria-busy');
  expect(pagina.atributos).not.toHaveProperty('aria-live');
});

test('P4: si no se pudo abrir, el estado lo dice', async () => {
  pagina = await abrir(`/p/lista/${TOKEN}`);
  expect(pagina.estado.textContent).toBe('No pudimos abrir el enlace');
});
