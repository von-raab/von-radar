// La ficha sin navegador: la barra de género, que también pinta Audiencia. Las vistas que ficha.js importa van de
// mentira.
import { describe, test, expect, vi } from 'vitest';

vi.mock('../app/estado.js', () => ({ PID: new Map(), todasCampanas: () => [] }));
vi.mock('./creadores.js', () => ({}));
vi.mock('./duelo.js', () => ({}));
vi.mock('./alta-editor.js', () => ({}));
vi.mock('./historial.js', () => ({}));
vi.mock('./recordatorios.js', () => ({}));
vi.mock('./favoritos.js', () => ({}));
vi.stubGlobal('document', { getElementById: () => null });   // ficha.js busca #ficha al importarse
const { barraGenero, subFicha, saltosFicha } = await import('./ficha.js');
vi.unstubAllGlobals();

const texto = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('barraGenero', () => {
  test('las dos partes de la barra y los porcentajes de mujeres y hombres', () => {
    const html = barraGenero(62);
    expect(html).toContain('width:62%;background:var(--negro)');
    expect(html).toContain('width:38%;background:var(--vr)');
    expect(texto(html)).toBe('Mujeres 62% Hombres 38%');
  });
});

// UX-17 (S117): la línea de abajo del nombre ya no trae el id interno de Lefty ("MetaId ig:…"): va en "Más datos".
describe('UX-17: la cabecera de la ficha', () => {
  test('nombre, categoría, seguidores y cuentas, sin el id', () => {
    const t = texto(subFicha({ id: 'ig:123', u: 'sint', nom: 'Sintética', tramo: 'Micro', seg: 25000, cuentas: [{}, {}] }));
    expect(t).not.toMatch(/MetaId|ig:123/);
    expect(t).toMatch(/^Sintética · Micro-influencer · 25\.000 seguidores entre 2 cuentas$/);
  });
});

// UX-8 (S117): en el celular la ficha repetía la plantilla antes del nombre y Contacto quedaba a dos pantallas. Bajo
// 700 px la plantilla no sale (CSS) y arriba van dos saltos: a Contacto y al Historial.
describe('UX-8: los saltos de la ficha', () => {
  test('dos botones con nombre, a Contacto y al Historial', () => {
    const h = saltosFicha();
    expect(h).toMatch(/^<nav class="fsaltos" aria-label="Ir a una sección de la ficha">/);
    expect([...h.matchAll(/<button type="button" class="lnk" data-accion="ficha-ir" data-ir="([^"]+)">([^<]+)<\/button>/g)]
      .map(m => [m[1], m[2]])).toEqual([['fcontactosec', 'Contacto'], ['fhistsec', 'Historial']]);
  });
});
