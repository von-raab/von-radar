// S115 (CAR-2): precargarRadar pide los archivos del Radar con modulepreload (bajarlos sin ejecutarlos). Sin DOM: un
// documento de mentira que guarda los <link> que se agregan.
import { describe, test, expect } from 'vitest';
import { precargarRadar } from './precarga-radar.js';

const documento = (yaEstan = []) => {
  const links = yaEstan.map(href => ({ rel: 'modulepreload', href }));
  return {
    links,
    querySelector: sel => links.find(l => sel === `link[href="${l.href}"]`) || null,
    createElement: () => ({}),
    head: { appendChild: l => links.push(l) },
  };
};

describe('precargarRadar', () => {
  test('un modulepreload por archivo de la lista', () => {
    const doc = documento();
    expect(precargarRadar(['/assets/main-a.js', '/assets/esqueleto-b.js'], doc)).toBe(2);
    expect(doc.links).toEqual([{ rel: 'modulepreload', href: '/assets/main-a.js' },
      { rel: 'modulepreload', href: '/assets/esqueleto-b.js' }]);
  });
  test('no vuelve a pedir lo que ya está pedido', () => {
    const doc = documento(['/assets/main-a.js']);
    expect(precargarRadar(['/assets/main-a.js', '/assets/esqueleto-b.js'], doc)).toBe(1);
    expect(doc.links).toHaveLength(2);
  });
  test('sin build (la marca sin reemplazar) no pide nada', () => {
    const doc = documento();
    expect(precargarRadar(undefined, doc)).toBe(0);
    expect(doc.links).toEqual([]);
  });
});
