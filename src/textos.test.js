// S66 (U3, U22): los textos de la pantalla no pueden contradecir cómo funciona el Radar. Desde S19/S20 el trabajo se
// guarda en la base del equipo (Supabase) y lo ve todo el equipo: nada de "se guarda en este navegador", "cuando exista
// login" ni "cuando haya backend". Se revisa el HTML y el JS de las vistas y de ui/ (desde S75 también la entrada, las
// páginas públicas y datos/), sin los comentarios de código.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join(import.meta.dirname, '..');
const deCarpeta = c => readdirSync(join(raiz, c))
  .filter(f => f.endsWith('.js') && !f.endsWith('.test.js') && f !== 'kal.js')
  .map(f => join(c, f));
const ARCHIVOS = ['index.html', 'publico.html', 'crear-clave.html', 'src/crear-clave/main.js', 'src/main.js', 'src/arranque.js', ...deCarpeta('src/vistas'),
  ...deCarpeta('src/ui'), ...deCarpeta('src/publico'), ...deCarpeta('src/datos'), ...deCarpeta('src/datos/fuentes')];

// Sin comentarios (/* */, // al comienzo o después de un espacio, <!-- -->) y con los espacios juntados: una frase
// partida en dos líneas de un template string se lee entera.
const textoDe = ruta => readFileSync(join(raiz, ruta), 'utf8')
  .replace(/<!--[\s\S]*?-->/g, ' ')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/(^|\s)\/\/[^\n]*/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ');

const MENTIRAS = [
  /se guarda en (este|el) navegador/i,
  /quedan? guardad[oa]s? en (este|el) navegador/i,
  /lo que qued[oó] en este navegador/i,
  /no est[aá] en un servidor/i,
  /no ve tus ediciones/i,
  /cuando exista (el )?login/i,
  /cuando haya backend/i,
  /vienen dentro de esta p[aá]gina/i,
];

describe('los textos no mienten sobre dónde se guarda el trabajo', () => {
  test.each(ARCHIVOS)('%s', ruta => {
    const t = textoDe(ruta);
    expect(MENTIRAS.filter(r => r.test(t)).map(String)).toEqual([]);
  });
});

// 2026-11-16/17: para las personas solo existe B (el diseño clásico ya no se abre): ningún texto de la pantalla puede
// mandarlas a la versión A ni al "Diseño clásico" (la ficha de B decía que el RUT y la dirección "se ven en la versión A").
const MANDAN_A_A = [/versi[oó]n A\b/i, /dise[ñn]o cl[aá]sico/i, /prueba A\/B/i, /selector A \| B/i];
describe('ningún texto manda a la versión A', () => {
  test.each(ARCHIVOS)('%s', ruta => {
    const t = textoDe(ruta);
    expect(MANDAN_A_A.filter(r => r.test(t)).map(String)).toEqual([]);
  });
  test('el manual tampoco (se publica en /manual.html)', () => {
    const t = readFileSync(join(raiz, 'docs/manual-del-radar.md'), 'utf8').replace(/\s+/g, ' ');
    expect(t).not.toMatch(/versi[oó]n A\b/i);
    expect(t).not.toMatch(/interruptor[^.]*Dise[ñn]o cl[aá]sico/i);
  });
});

describe('la pantalla de configuración faltante', () => {
  test('no muestra nombres de variables: dice qué hacer', () => {
    const html = readFileSync(join(raiz, 'index.html'), 'utf8');
    const bloque = html.match(/<div class="accp" id="accConfig"[\s\S]*?<\/div>/)[0];
    expect(bloque).not.toMatch(/VITE_|SUPABASE|<code>/);
    expect(bloque.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain('El Radar no está bien instalado');
    expect(bloque).toContain('Avísale a quien lo administra.');
  });
});

describe('Eficiencia: el panel de errores dice qué hacer (U19)', () => {
  test('una línea de ayuda bajo "Errores de la app"', () => {
    const html = readFileSync(join(raiz, 'index.html'), 'utf8').replace(/\s+/g, ' ');
    const bloque = html.match(/<h4>Errores de la app<\/h4>.*?<div id="efErrores">/)[0];
    expect(bloque).toContain('Si un error se repite, copia la fila y mándala a quien dé soporte.');
  });
});

// S75: también los mensajes que ve la persona fuera de las vistas: la entrada, las páginas públicas y la capa de datos.
describe('qué archivos se revisan', () => {
  test('la entrada, src/publico/ y src/datos/ también', () => {
    expect(ARCHIVOS).toContain('src/arranque.js');
    expect(ARCHIVOS).toContain('publico.html');
    expect(ARCHIVOS).toContain(join('src/publico', 'main.js'));
    expect(ARCHIVOS).toContain(join('src/datos', 'cargar.js'));
    expect(ARCHIVOS).toContain(join('src/datos', 'trabajo.js'));
  });
});
