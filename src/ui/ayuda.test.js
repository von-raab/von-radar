// S75 · El panel "?" enlaza el manual dentro del Radar: la agencia no tiene acceso al repo privado.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { MANUAL_URL } from './ayuda.js';

test('el manual es /manual.html, no GitHub', () => {
  expect(MANUAL_URL).toBe('/manual.html');
});

test('el enlace del HTML ya trae esa dirección (antes de que montarAyuda la ponga)', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  expect(html).toMatch(/<a class="ay-manual" data-manual href="\/manual\.html"/);
  expect(html).not.toContain('github.com/von-raab/von-radar/blob/main/docs/manual-del-radar.md');
});

// Auditoría 2026-11-17 (hueco-rol-equipo-y-celular-6): en el celular la ayuda listaba ⌘K, /, ⌘\… sin decir que son
// del teclado. En táctil ((hover:none) and (pointer:coarse)) se agrega, arriba de la lista, una línea que manda a la
// lupa y al menú; la lista no se esconde (un iPad con teclado también da hover:none). En el computador, nada cambia.
// DOM de mentira: solo lo que toca montarAyuda.
describe('la ayuda en el celular', () => {
  const montar = async ({ tactil, menu = 'Más' }) => {
    vi.resetModules();
    vi.doMock('./version.js', () => ({ esB: () => true }));
    vi.doMock('./permisos.js', () => ({ nombreMenu: () => menu }));
    vi.stubGlobal('matchMedia', q => ({ matches: tactil && q === '(hover:none) and (pointer:coarse)' }));
    const antes = [];
    const lista = { before: el => { antes.push(el); } };
    const sueltos = new Set();
    const dlg = { open: false, showModal() { this.open = true; }, close() { this.open = false; },
      addEventListener() {}, querySelectorAll: () => [],
      querySelector: sel => (sel === '.ay-atajos' ? lista : sel === '[data-nota-tactil]' ? antes.find(e => !sueltos.has(e)) ?? null : null) };
    const crear = () => { const el = { dataset: {}, className: '', textContent: '', remove() { sueltos.add(el); } }; return el; };
    vi.stubGlobal('navigator', { platform: 'iPhone', userAgent: '' });
    vi.stubGlobal('document', { activeElement: null, getElementById: id => (id === 'ayuda' ? dlg : null),
      addEventListener() {}, createElement: crear, querySelector: () => null });
    const { montarAyuda } = await import('./ayuda.js');
    const abrir = montarAyuda({ abrirTutorial: () => {} });
    return { abrir, dlg, antes, sueltos };
  };
  afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock('./version.js'); vi.doUnmock('./permisos.js'); });

  test('en táctil, al abrir, una línea arriba de los atajos manda a la lupa y al menú', async () => {
    const { abrir, antes } = await montar({ tactil: true, menu: 'Mi cuenta' });
    abrir();
    expect(antes).toHaveLength(1);
    expect(antes[0].className).toBe('ay-nota');
    expect(antes[0].textContent).toBe('Los atajos son para el teclado; en el celular usa la lupa de arriba y el menú Mi cuenta.');
  });
  test('abrirla dos veces no repite la línea', async () => {
    const { abrir, dlg, antes } = await montar({ tactil: true });
    abrir(); dlg.close(); abrir();
    expect(antes).toHaveLength(1);
    expect(antes[0].textContent).toContain('el menú Más');
  });
  test('en el computador no se agrega nada', async () => {
    const { abrir, antes } = await montar({ tactil: false });
    abrir();
    expect(antes).toEqual([]);
  });
});

// S90: la hoja de "?" se arma desde el registro (calculo/atajos.js), agrupada; la tabla fija de index.html salió.
describe('la hoja de atajos', () => {
  afterEach(() => { vi.doUnmock('./version.js'); vi.doUnmock('./permisos.js'); });
  const hoja = async o => {
    vi.resetModules();
    vi.doMock('./version.js', () => ({ esB: () => true }));
    vi.doMock('./permisos.js', () => ({ nombreMenu: () => 'Más' }));
    const { hojaAtajos } = await import('./ayuda.js');
    const { ATAJOS } = await import('../calculo/atajos.js');
    return { html: hojaAtajos(o), ATAJOS };
  };
  test('tres grupos con sus títulos, en orden, y todos los atajos del registro', async () => {
    const { html, ATAJOS } = await hoja({ esMac: true, unaTecla: true });
    const titulos = [...html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map(m => m[1]);
    expect(titulos).toEqual(['En todo el Radar', 'En una lista', 'En una ficha']);
    for (const a of ATAJOS) expect(html).toContain(a.texto.replace(/«|»/g, ''));
    expect((html.match(/<dt>/g) || []).length).toBe(ATAJOS.length);
  });
  test('las teclas según el sistema, y la secuencia con "luego"', async () => {
    const mac = (await hoja({ esMac: true, unaTecla: true })).html;
    const win = (await hoja({ esMac: false, unaTecla: true })).html;
    expect(mac).toContain('<kbd>⌘</kbd> <kbd>K</kbd>');
    expect(win).toContain('<kbd>Ctrl</kbd> <kbd>K</kbd>');
    expect(win).toContain('<kbd>G</kbd> luego <kbd>D</kbd>');
    expect(win).toContain('<kbd>Shift</kbd> + clic');
  });
  test('con los de una tecla apagados, esos se marcan apagados; los de Ctrl/⌘ no', async () => {
    const { html } = await hoja({ esMac: false, unaTecla: false });
    expect(html).toMatch(/<div class="ay-off"><dt><kbd>X<\/kbd><\/dt>/);
    expect(html).toMatch(/<div><dt><kbd>Ctrl<\/kbd> <kbd>K<\/kbd><\/dt>/);
    expect((html.match(/class="ay-off"/g) || []).length).toBe(10);   // /, ?, las cuatro G, X, N, H y S
  });
});

// Revisión v5: la nota del interruptor nombra cada tecla suelta que apaga (S91 sumó la S de favoritos).
test('la nota de "Atajos de una sola tecla" nombra todas las teclas sueltas del registro', async () => {
  const { ATAJOS } = await import('../calculo/atajos.js');
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const nota = (html.match(/<p class="ay-nota" id="ayUnaNota">([\s\S]*?)<\/p>/) || [])[1] || '';
  const primeras = [...new Set(ATAJOS.filter(a => a.unaTecla).map(a => a.teclas[0]))];
  expect(primeras.length).toBeGreaterThan(5);
  for (const t of primeras) expect(nota, `falta ${t}`).toMatch(new RegExp(`(^|[\\s,])${t.replace(/[?/]/g, '\\$&')}([\\s,.]|$)`));
});
