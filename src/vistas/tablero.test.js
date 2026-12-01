// El tablero de la campaña (S93, solo en B) sin navegador: lo que pinta (las columnas, las tarjetas, el foco que recorre
// cada columna, "Mover a…" y el selector Tabla | Tablero). Sin DOM: se mira el HTML como texto. Arrastrar, el teclado y
// los guardados se prueban en el E2E (pruebas/s93-tablero-de-la-campana.spec.mjs). Todo sintético.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../ui/store.js', () => ({ store: { getTexto: () => null, setTexto: () => true } }));
vi.mock('../ui/redes.js', () => ({ RED: { INSTA: 'Instagram' }, logo: r => `<svg data-red="${r}"></svg>` }));
vi.mock('../ui/atajos.js', () => ({ attrsAtajo: () => '', unaTeclaActiva: () => true }));

const { tableroHTML, selectorModoHTML } = await import('./tablero.js');
const { columnasTablero } = await import('../calculo/tablero.js');

const HOY = '2026-11-19';
const fila = (id, h = {}, p = {}) => ({ p: { id, u: id, redes: ['INSTA'], contacto: {}, ...p }, h: { cid: 'C1', ...h } });
const EQUIPO = [{ user_id: 'u-1', nombre: 'Equipo Ficticio' }];
const cols = () => columnasTablero([
  fila('ana', { resp: 'u-1' }, { contacto: { tarifa: 120000 } }),
  fila('beto', { canje: 50000 }),
  fila('caro', { estado: 'acepto' }),
  fila('dani', { estado: 'rechazo' }),
], { plan: [{ id: 1, campana_id: 'C1', persona_id: 'ana', formato: 'Reel', fecha: '2026-11-12' },
  { id: 2, campana_id: 'C1', persona_id: 'beto', formato: 'Reel', fecha: '2026-11-25' }], hoy: HOY });

/** Las columnas del HTML, cada una con su texto. @param {string} html */
const columnas = html => html.split('<section class="tb-col').slice(1);
/** La tarjeta de `pid` (su `<li …>…</li>`), o ''. @param {string} html @param {string} pid */
const tarjeta = (html, pid) => (html.match(new RegExp(`<li class="tb-tarj[^"]*"[^>]*data-pid="${pid}"[\\s\\S]*?</li>`)) || [''])[0];
const sinEtiquetas = s => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

describe('tableroHTML', () => {
  // E2E s93 93.1 y 93.2 con la suite en paralelo: un repintado en vivo a mitad de un arrastre con el puntero borraba la
  // columna marcada, y uno después de mover con el teclado dejaba vacío lo que dijo #tbVivo
  it('repintado a mitad de un arrastre: la columna de destino sigue marcada; #tbVivo conserva lo último que dijo', () => {
    const html = tableroHTML(cols(), { equipo: EQUIPO, arrastre: { sobre: 'acepto', desde: 'invitado' }, vivo: 'Moviste a @ana' });
    const c = columnas(html);
    expect(c.map(x => / destino"/.test(x.split('>')[0] + '>'))).toEqual([false, true, false, false]);
    expect(sinEtiquetas((html.match(/id="tbVivo"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || '')).toBe('Moviste a @ana');
    const quieto = tableroHTML(cols(), { equipo: EQUIPO, arrastre: { sobre: 'invitado', desde: 'invitado' } });
    expect(quieto).not.toMatch(/tb-col \w+ destino/);
  });
  it('cuatro columnas con su título y su número; una tarjeta por creador, elegible (data-sel-id) y con su casilla', () => {
    const html = tableroHTML(cols(), { equipo: EQUIPO });
    const c = columnas(html);
    expect(c.map(x => (x.match(/data-col="(\w+)"/) || [])[1])).toEqual(['invitado', 'acepto', 'publico', 'rechazo']);
    expect(c.map(x => sinEtiquetas((x.match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || [])[1] || ''))).toEqual(['Invitado', 'Aceptó', 'Publicó', 'No aceptó']);
    expect(c.map(x => (x.match(/class="tb-n"[^>]*>(\d+)</) || [])[1])).toEqual(['2', '1', '0', '1']);
    const ana = tarjeta(html, 'ana');
    expect(ana).toMatch(/data-sel-id="ana"/);
    expect(ana).toMatch(/<input [^>]*type="checkbox"[^>]*data-sel="ana"/);
    expect(ana).toMatch(/aria-describedby="tbAyuda"/);
    expect(sinEtiquetas((html.match(/id="tbAyuda"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || '')).toMatch(/Espacio/);
    expect(html).toMatch(/id="tbVivo"[^>]*aria-live="assertive"|aria-live="assertive"[^>]*id="tbVivo"/);
  });

  it('una sola tarjeta por columna entra con Tab (roving tabindex): la que tuvo el foco o la primera', () => {
    const conTab = html => [...html.matchAll(/<li class="tb-tarj[^"]*"[^>]*>/g)].map(m => m[0])
      .filter(t => /tabindex="0"/.test(t)).map(t => (t.match(/data-pid="(\w+)"/) || [])[1]);
    expect(conTab(tableroHTML(cols(), { equipo: EQUIPO }))).toEqual(['ana', 'caro', 'dani']);
    expect(conTab(tableroHTML(cols(), { equipo: EQUIPO, foco: 'beto' }))).toEqual(['beto', 'caro', 'dani']);
    // sus controles (la casilla y "Mover a…") entran con Tab solo en esa tarjeta
    const html = tableroHTML(cols(), { equipo: EQUIPO, foco: 'beto' });
    expect(tarjeta(html, 'beto')).toMatch(/<input tabindex="0"[^>]*data-sel="beto"/);
    expect(tarjeta(html, 'beto')).toMatch(/class="pbtn sec chico tb-mover"[^>]*tabindex="0"/);
    expect(tarjeta(html, 'ana')).toMatch(/<input tabindex="-1"[^>]*data-sel="ana"/);
    expect(tarjeta(html, 'ana')).toMatch(/class="pbtn sec chico tb-mover"[^>]*tabindex="-1"/);
  });

  it('la tarjeta: tarifa (o canje), la fecha (vencida dicha en palabras) y el responsable', () => {
    const html = tableroHTML(cols(), { equipo: EQUIPO });
    const ana = tarjeta(html, 'ana'), beto = tarjeta(html, 'beto');
    expect(sinEtiquetas((ana.match(/class="tb-tarifa"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || '')).toBe('$120.000');
    expect(ana).toMatch(/class="tb-fecha vencida"/);
    expect(sinEtiquetas((ana.match(/class="tb-fecha[^"]*"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || '')).toMatch(/^Vencida · 12 nov/);
    expect(ana).toMatch(/class="tb-resp" title="Equipo Ficticio"[^>]*>EF</);
    expect(sinEtiquetas((beto.match(/class="tb-tarifa"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || '')).toBe('Canje');
    expect(sinEtiquetas((beto.match(/class="tb-fecha[^"]*"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || '')).toMatch(/^Próxima · 25 nov/);
    expect(beto).toMatch(/class="tb-resp nadie" title="Sin responsable"/);
  });

  it('"No aceptó" en gris, como en la tabla; la que se guarda, ocupada; las elegidas, marcadas', () => {
    const html = tableroHTML(cols(), { equipo: EQUIPO, ocupados: new Set(['caro']), elegidos: new Set(['beto']) });
    expect(tarjeta(html, 'dani')).toMatch(/^<li class="tb-tarj rechazo/);
    expect(tarjeta(html, 'caro')).toMatch(/aria-busy="true"/);
    expect(tarjeta(html, 'beto')).toMatch(/^<li class="tb-tarj[^"]*elegida/);
    expect(tarjeta(html, 'beto')).toMatch(/data-sel="beto"[^>]* checked/);
    expect(tarjeta(html, 'ana')).not.toMatch(/ checked/);
  });

  it('cada tarjeta trae "Mover a…" y la del menú abierto, las otras tres columnas', () => {
    let ana = tarjeta(tableroHTML(cols(), { equipo: EQUIPO }), 'ana');
    expect(ana).toMatch(/<button[^>]*data-accion="tb-menu"[^>]*aria-haspopup="menu"[^>]*aria-expanded="false"[^>]*>Mover a…<\/button>/);
    expect(ana).not.toMatch(/role="menu"/);
    ana = tarjeta(tableroHTML(cols(), { equipo: EQUIPO, menu: 'ana' }), 'ana');
    expect(ana).toMatch(/data-accion="tb-menu"[^>]*aria-expanded="true"/);
    const items = [...ana.matchAll(/<button[^>]*role="menuitem"[^>]*data-estado="(\w+)"[^>]*>([^<]*)</g)].map(m => [m[2], m[1]]);
    expect(items).toEqual([['Aceptó', 'acepto'], ['Publicó', 'publico'], ['No aceptó', 'rechazo']]);
  });

  it('una columna vacía lo dice y sigue recibiendo tarjetas', () => {
    const pub = columnas(tableroHTML(cols(), { equipo: EQUIPO }))[2];
    expect(sinEtiquetas((pub.match(/class="tb-vacia"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || '')).toBe('Nadie todavía');
    expect(pub).toMatch(/class="tb-lista"/);
  });

  it('con una tarjeta levantada con el teclado, se ve en la columna donde va y esa columna se marca', () => {
    const c = columnas(tableroHTML(cols(), { equipo: EQUIPO, levantada: { pid: 'ana', desde: 'invitado', sobre: 'publico' } }));
    expect(c[0]).not.toMatch(/data-pid="ana"/);
    expect(c[2]).toMatch(/^[^>]*destino/);
    expect(c[2]).toMatch(/<li class="tb-tarj[^"]*levantada[^"]*"[^>]*data-pid="ana"/);
  });
});

describe('selectorModoHTML', () => {
  it('Tabla | Tablero es un radiogroup: el elegido marcado y el único que entra con Tab', () => {
    const html = selectorModoHTML('tablero');
    expect(html).toMatch(/role="radiogroup" aria-label="Ver los creadores como"/);
    const r = [...html.matchAll(/<button[^>]*role="radio"[^>]*aria-checked="(\w+)"[^>]*tabindex="(-?\d)"[^>]*>([^<]*)</g)]
      .map(m => [m[3], m[1], m[2]]);
    expect(r).toEqual([['Tabla', 'false', '-1'], ['Tablero', 'true', '0']]);
  });
});

// Falla 40 de la CI de v5: un cambio en vivo de otra persona repinta la campaña entera (pintarCampana). Chrome avisa
// focusout de la tarjeta levantada que se va con el HTML viejo, y el tablero la soltaba: la flecha siguiente ya no la
// movía. Mientras se pinta la campaña entera, como mientras se repintan las columnas, ese foco perdido no suelta nada.
describe('pintar la campaña entera no suelta la tarjeta levantada', () => {
  it('pintarCampana pone su HTML dentro de pintandoCampana', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const js = readFileSync(join(import.meta.dirname, 'campana.js'), 'utf8');
    expect(js).toMatch(/export const pintarCampana = [\s\S]{0,8000}pintandoCampana\(\(\) => \{ cuerpo\.innerHTML = html; \}\)/);
  });
  it('pintandoCampana devuelve lo que pinta y, aunque falle, deja de pintar', async () => {
    const { pintandoCampana } = await import('./tablero.js');
    expect(pintandoCampana(() => 3)).toBe(3);
    expect(() => pintandoCampana(() => { throw new Error('x'); })).toThrow('x');
  });
});
