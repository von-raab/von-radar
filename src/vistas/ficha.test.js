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
const { barraGenero } = await import('./ficha.js');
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
