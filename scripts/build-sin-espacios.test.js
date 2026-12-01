// 2026-11-18 · El build de producción sale sin espacios ni comentarios en el JS, sin renombrar ni reordenar nada.
// El build de test queda igual que antes (sin minificar), así el puente de pruebas (window.__radar, eval directo en
// main.js) sigue viendo los nombres de siempre. El CSS sigue sin minificar en los dos (lightningcss puede juntar
// selectores en :is() y cambiar la especificidad: queda para otro paso, con un control del CSSOM); desde S115 (CAR-1)
// sale sin comentarios en los dos (el plugin css-sin-comentarios de vite.config.js).
//
// Se arma un bundle chico con la config de verdad (build.minify y rollupOptions.output de vite.config.js), para ver
// lo que hace Rolldown con esas opciones y no solo lo que dice la config.
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { build } from 'vite';
import viteConfig from '../vite.config.js';

const ENTRADA = `// comentario de línea que no tiene que llegar a producción
/* comentario de bloque, tampoco */
const umbralNano = 10000;
function tramoDe(seguidores) {
  if (seguidores < umbralNano) {
    return 'nano';
  }
  return 'otro';
}
const P = { nombre: 'Radar', tramo: tramoDe(5) };
globalThis.resultado = P;
`;
const CSS = `/* comentario del CSS */
.tarjeta {
  color: red;
}
`;

let carpeta;
const armar = async (mode) => {
  const { build: b, plugins } = viteConfig({ mode, command: 'build' });
  const salida = await build({
    configFile: false, root: carpeta, logLevel: 'silent',
    plugins: plugins.filter(p => p.name === 'css-sin-comentarios'),
    build: {
      write: false, minify: b.minify, cssMinify: b.cssMinify,
      rollupOptions: { input: join(carpeta, 'entrada.js'), output: b.rollupOptions.output },
    },
  });
  const archivos = (Array.isArray(salida) ? salida : [salida]).flatMap(s => s.output);
  return {
    js: archivos.filter(a => a.type === 'chunk').map(a => a.code).join('\n'),
    css: archivos.filter(a => a.fileName.endsWith('.css')).map(a => a.source).join('\n'),
  };
};

beforeAll(() => {
  carpeta = mkdtempSync(join(tmpdir(), 'radar-build-'));
  writeFileSync(join(carpeta, 'entrada.js'), `import './estilo.css';\n${ENTRADA}`);
  writeFileSync(join(carpeta, 'estilo.css'), CSS);
});
afterAll(() => { rmSync(carpeta, { recursive: true, force: true }); });

describe('build de producción: JS sin espacios ni comentarios, sin renombrar', () => {
  let prod;
  beforeAll(async () => { prod = await armar('production'); }, 60000);

  test('quita los comentarios y la sangría', () => {
    expect(prod.js).not.toContain('comentario');
    expect(prod.js).not.toContain('//#region');
    expect(prod.js).not.toMatch(/\n[ \t]+/);
  });

  test('no renombra: siguen tramoDe, P, umbralNano y hasta el parámetro seguidores', () => {
    for (const nombre of ['function tramoDe(seguidores)', 'umbralNano', 'P=', 'seguidores<umbralNano']) {
      expect(prod.js, nombre).toContain(nombre);
    }
  });

  test('no comprime: el if con su return sigue ahí (no lo pasa a un ternario) y los const no se vuelven var', () => {
    // (las comillas pueden salir como `nano`: el codegen elige el delimitador más corto, el valor es el mismo)
    expect(prod.js).toMatch(/if\(seguidores<umbralNano\)\{?return['"`]nano['"`]/);
    expect(prod.js).toMatch(/const umbralNano=/);
    expect(prod.js).not.toMatch(/\bvar\b/);
  });

  test('el CSS sigue sin minificar (con su sangría), pero sin comentarios (CAR-1)', () => {
    expect(prod.css).not.toContain('comentario del CSS');
    expect(prod.css).not.toContain('/*');
    expect(prod.css).toMatch(/\n {2}color: red;/);
  });
});

describe('build de test: igual que antes, sin minificar', () => {
  test('mantiene los comentarios //#region y la sangría: el puente de pruebas ve el mismo código', async () => {
    const t = await armar('test');
    expect(t.js).toContain('//#region');
    expect(t.css).not.toContain('/*');
    expect(t.js).toMatch(/\n\tif \(seguidores < umbralNano\) return "nano";/);
    expect(viteConfig({ mode: 'test', command: 'build' }).build.rollupOptions.output.minify).toBeUndefined();
  }, 60000);
});
