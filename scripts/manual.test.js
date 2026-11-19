// S75 · El manual dentro del Radar: docs/manual-del-radar.md → manual.html en el build, con un conversor mínimo
// (títulos, párrafos, listas anidadas, negritas, código, tablas y la línea separadora), sin dependencias.
import { readFileSync } from 'node:fs';
import { describe, test, expect } from 'vitest';
import { mdAHtml, idDeTitulo, conManual, indiceHtml, MARCA_MANUAL, MARCA_INDICE } from './manual.js';

const fixture = readFileSync(new URL('./fixtures/manual-mini.md', import.meta.url), 'utf8');
const html = mdAHtml(fixture);
const plano = h => h.replace(/\s+/g, ' ').trim();

describe('mdAHtml', () => {
  test('títulos con id, para enlazar un capítulo', () => {
    expect(html).toContain('<h1 id="manual-de-prueba">Manual de prueba</h1>');
    expect(html).toContain('<h2 id="1-que-es-y-como-entrar">1. Qué es y cómo entrar</h2>');
    expect(html).toContain('<h3 id="un-subtitulo">Un subtítulo</h3>');
  });

  test('un párrafo junta sus líneas, con negrita y código', () => {
    expect(plano(html)).toContain('<p>Un párrafo con <strong>negrita</strong> y <code>código</code>, que sigue en la línea de abajo.');
  });

  test('escapa el HTML del texto: el manual nunca mete etiquetas', () => {
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; compañía.');
  });

  test('la línea separadora', () => {
    expect(html).toContain('<hr>');
  });

  test('lista numerada con continuación (la negrita cruza la línea) y una lista anidada', () => {
    const p = plano(html);
    expect(p).toContain('<ol><li>Abre el menú <strong>Más</strong>.</li>');
    expect(p).toContain('<li>Escribe la <strong>Contraseña nueva</strong> y aprieta <strong>Guardar</strong>.</li>');
    expect(p).toContain('<li><strong>Paso 3:</strong><ul><li><strong>Nombre</strong> y <strong>Cliente</strong>.</li>'
      + '<li><strong>Qué sí:</strong> una cosa por línea, hasta 10.</li></ul></li><li>Listo.</li></ol>');
  });

  test('lista con viñetas aparte, con su continuación', () => {
    expect(plano(html)).toContain('<ul><li>Un punto suelto.</li><li>Otro, con <code>vm.tiktok.com/…</code> y su continuación.</li></ul>');
  });

  test('tabla con cabecera y celdas con formato', () => {
    const p = plano(html);
    expect(p).toContain('<table><thead><tr><th>Atajo</th><th>Qué hace</th></tr></thead>');
    expect(p).toContain('<tr><td>Ctrl \\ (⌘ \\)</td><td>Ocultar o mostrar el <strong>menú</strong></td></tr>');
    expect(p).toContain('<tr><td>?</td><td>Atajos y ayuda</td></tr></tbody></table>');
  });

  test('el manual real se convierte sin dejar marcas de markdown sueltas', () => {
    const real = mdAHtml(readFileSync(new URL('../docs/manual-del-radar.md', import.meta.url), 'utf8'));
    const texto = real.replace(/<code>.*?<\/code>/g, '');
    expect(texto).not.toMatch(/\*\*|^#|^\s*\|/m);
    expect(real.match(/<h2 /g)?.length).toBe(14);   // S88: el capítulo 13, Mi día; S92: el 14, Avisos
  });
});

describe('idDeTitulo', () => {
  test('sin acentos, en minúsculas y con guiones', () => {
    expect(idDeTitulo('3. La pantalla: menú, buscador, atajos y el "?"')).toBe('3-la-pantalla-menu-buscador-atajos-y-el');
  });
});

describe('indiceHtml', () => {
  test('un enlace por capítulo (##), al id de su título', () => {
    expect(indiceHtml('# Manual\n\n## 1. Qué es\n\ntexto\n\n### Sub\n\n## 2. Otro <b>\n')).toBe(
      '<ol><li><a href="#1-que-es">1. Qué es</a></li><li><a href="#2-otro-b">2. Otro &lt;b&gt;</a></li></ol>');
  });
});

describe('conManual (lo que hace el build con manual.html)', () => {
  test('cambia la marca por el manual convertido, y la del índice por el índice', () => {
    const pagina = `<nav>${MARCA_INDICE}</nav><main>${MARCA_MANUAL}</main>`;
    expect(conManual(pagina, '# Hola\n\n## Uno')).toBe('<nav><ol><li><a href="#uno">Uno</a></li></ol></nav>'
      + '<main><h1 id="hola">Hola</h1>\n<h2 id="uno">Uno</h2></main>');
  });
  test('sin la marca falla: no se publica un manual vacío', () => {
    expect(() => conManual('<main></main>', '# Hola')).toThrow(/marca/);
  });
});
