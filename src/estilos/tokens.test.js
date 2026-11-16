// S77: cada token de B que se usa (var(--b-…)) tiene que existir en algún CSS de src/estilos. Un token que no existe
// no falla: el color se hereda y el diseño sale distinto sin que nadie lo note ("Vence pronto" salía con el color de
// texto normal porque usaba --b-am-ink, que no existe; el de la tinta ámbar es --b-am-tinta).
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const RAIZ = join(import.meta.dirname, '.');
const archivosCss = dir => readdirSync(dir).flatMap(n => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? archivosCss(p) : p.endsWith('.css') ? [p] : [];
});

describe('tokens de B', () => {
  test('todo var(--b-…) que se usa está definido en src/estilos', () => {
    const archivos = archivosCss(RAIZ);
    const definidos = new Set();
    for (const f of archivos) for (const m of readFileSync(f, 'utf8').matchAll(/(--b-[\w-]+)\s*:/g)) definidos.add(m[1]);
    expect(definidos.size).toBeGreaterThan(20);
    const faltan = [];
    for (const f of archivos) {
      for (const m of readFileSync(f, 'utf8').matchAll(/var\((--b-[\w-]+)/g)) {
        if (!definidos.has(m[1])) faltan.push(`${f.slice(RAIZ.length + 1)}: ${m[1]}`);
      }
    }
    expect([...new Set(faltan)]).toEqual([]);
  });
});
