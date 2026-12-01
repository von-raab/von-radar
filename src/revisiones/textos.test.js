// S66 (U3, U22): los textos de la pantalla no pueden contradecir cómo funciona el Radar. Desde S19/S20 el trabajo se
// guarda en la base del equipo (Supabase) y lo ve todo el equipo: nada de "se guarda en este navegador", "cuando exista
// login" ni "cuando haya backend". Se revisa el HTML y el JS de las vistas y de ui/ (desde S75 también la entrada, las
// páginas públicas y datos/), sin los comentarios de código.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join(import.meta.dirname, '..', '..');
// Con las subcarpetas: las pantallas partidas (vistas/campanas/, vistas/mas/…) también se revisan.
const deCarpeta = c => readdirSync(join(raiz, c), { recursive: true })
  .filter(f => f.endsWith('.js') && !f.endsWith('.test.js') && f !== 'kal.js')
  .map(f => join(c, f));
const ARCHIVOS = ['index.html', 'publico.html', 'crear-clave.html', 'src/crear-clave/main.js', 'src/app/main.js',
  'src/app/arranque.js', 'src/app/entrada.js', ...deCarpeta('src/vistas'), ...deCarpeta('src/ui'),
  ...deCarpeta('src/publico'), ...deCarpeta('src/datos')];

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

// 2026-11-17: textos viejos o de prototipo en pantallas de uso diario. Cada uno dice algo que ya no es cierto.
const VIEJOS = [
  /\bmid\b[^.]*\bmega\b/i,          // Creadores: las categorías son Nano, Micro, Macro y Celebrity
  /(es lo|es el paso) que sigue/i,    // Scouting: "generar el .pptx es lo que sigue" (no hay .pptx de la propuesta)
  /ejemplo funcional/i, /no una maqueta/i,   // el pie de Crear campaña
  /las de todo el equipo/i,           // Propuestas guardadas: desde S81 el equipo ve las suyas y las que le asignaron
  /\bfase \d\b/i,                     // Eficiencia: jerga del plan
  /que te dio el admin/i,             // el login: desde S80 cada uno crea su contraseña con el enlace del correo
  /ve lo mismo que t[uú]/i,           // Kal.AI: desde S81 las campañas y propuestas no las ve todo el equipo
  // Kal.AI describía la versión A (auditoría 2026-11-17, hueco-vistas-secundarias-sin-dueno-6): hoy el menú está a la
  // izquierda (abajo en el celular), el botón de Creadores dice "Vista lista" y el duelo se limpia con "Limpiar".
  /barra de arriba/i,
  /Ver como lista/i,
  /panel de abajo/i,
];
describe('ningún texto viejo o de prototipo', () => {
  test.each(ARCHIVOS)('%s', ruta => {
    const t = textoDe(ruta);
    expect(VIEJOS.filter(r => r.test(t)).map(String)).toEqual([]);
  });
  test('"Publica la primera" (noticia) solo lo ve un admin: el equipo no tiene el botón', () => {
    const js = readFileSync(join(raiz, 'src/vistas/home.js'), 'utf8');
    const frases = [...js.matchAll(/Publica la primera/g)];
    expect(frases.length).toBeGreaterThan(0);
    for (const m of frases) expect(js.slice(Math.max(0, m.index - 80), m.index)).toMatch(/data-solo-admin[^<]*$/);
  });
});

// 2026-11-17: una palabra por concepto en el acceso y las cuentas, en todo lo que ve la persona (el Radar, las páginas de
// acceso, los mensajes de la función admin-usuarios que muestra Usuarios) y en el manual:
//   - la que se escribe para entrar es la "contraseña", nunca la "clave" (quedan "palabras clave" y la "clave de
//     configuración" de la app de códigos, que es otra cosa);
//   - el aparato donde queda la sesión es el "aparato": "este equipo" se confundía con el rol y el grupo de trabajo;
//   - el error del login habla del usuario (el campo es "Usuario o correo"), no solo del correo.
const ARCHIVOS_CUENTAS = [...ARCHIVOS, 'src/sesion/salida.js', 'src/sesion/inactividad.js', ...deCarpeta('src/calculo'),
  'supabase/functions/admin-usuarios/reglas.js', 'supabase/functions/admin-usuarios/manejador.js'];
const MEZCLADAS = [
  /\b(la|las|una|tu|su|sus|mi|otra|esa|nueva|propia|ninguna) claves?\b(?! de configuraci)/i,
  /\bclaves? (nueva|actual|temporal)\b/i,
  /\b(cambiar|guardar|definir|crear|escribe|cambiarle|c[aá]mbiale|ponle|p[aá]sale) (la |una |tu |su |mi |otra )?claves?\b/i,
  /\b(usuario|correo) o (la )?clave\b/i,
  /(^|[\s«"“(*])Claves?(?=[\s»"”.,:)*]|$)/,
  /\b(este|ese) equipo\b/i,
  /el correo o la contrase[ñn]a/i,
];
describe('una palabra por concepto en el acceso y las cuentas', () => {
  test.each(ARCHIVOS_CUENTAS)('%s', ruta => {
    const t = textoDe(ruta);
    expect(MEZCLADAS.filter(r => r.test(t)).map(r => `${r} → «${t.match(r)?.[0]}»`)).toEqual([]);
  });
  test('el manual también', () => {
    const t = readFileSync(join(raiz, 'docs/manual-del-radar.md'), 'utf8').replace(/\*\*/g, '').replace(/\s+/g, ' ');
    expect(MEZCLADAS.filter(r => r.test(t)).map(r => `${r} → «${t.match(r)?.[0]}»`)).toEqual([]);
  });
  test('quedan las palabras de siempre: contraseña, usuario y aparato', () => {
    const html = textoDe('index.html');
    expect(html).toContain('Usuario o correo');
    expect(html).toContain('Mantener mi sesión iniciada en este aparato');
    expect(html).toContain('Cambiar mi contraseña');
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
    expect(ARCHIVOS).toContain('src/app/arranque.js');
    expect(ARCHIVOS).toContain('publico.html');
    expect(ARCHIVOS).toContain(join('src/publico', 'main.js'));
    expect(ARCHIVOS).toContain(join('src/datos', 'cargar.js'));
    expect(ARCHIVOS).toContain(join('src/datos', 'trabajo.js'));
  });
});
