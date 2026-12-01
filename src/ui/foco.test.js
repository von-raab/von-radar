// ui/foco.js: un repintado en vivo (otra persona cambió algo) no deja el foco en el <body>. Elementos y documento de
// mentira: solo importa qué selector se arma y a quién se le devuelve el foco.
import { describe, it, expect } from 'vitest';
import { selectorDeFoco, conservarFoco } from './foco.js';

/** Un elemento con lo que mira selectorDeFoco. */
const el = (tag, { id = '', dataset = {} } = {}) => ({ tagName: tag.toUpperCase(), id, dataset, isConnected: true,
  enfocado: 0, focus(o) { this.enfocado++; this.opciones = o; doc.activeElement = this; } });
/** El documento: body, el elemento con foco y lo que devuelve querySelector. */
let doc;
const documento = (activo, nuevos = {}) => {
  const body = el('body');
  doc = { body, activeElement: activo || body, querySelector: sel => nuevos[sel] || null };
  return doc;
};

describe('selectorDeFoco', () => {
  it('por el id', () => {
    expect(selectorDeFoco(el('h1', { id: 'cvTit' }))).toBe('h1[id="cvTit"]');
  });
  it('sin id, por su acción y su id de datos; o por la persona de una tarjeta', () => {
    expect(selectorDeFoco(el('button', { dataset: { accion: 'tb-menu', id: 'ig:x_1' } })))
      .toBe('button[data-accion="tb-menu"][data-id="ig:x_1"]');
    expect(selectorDeFoco(el('li', { dataset: { pid: 'ig:x_1', selId: 'ig:x_1' } }))).toBe('li[data-pid="ig:x_1"]');
  });
  it('escapa las comillas y las barras del valor', () => {
    expect(selectorDeFoco(el('li', { dataset: { pid: 'a"b\\c' } }))).toBe('li[data-pid="a\\"b\\\\c"]');
  });
  it('sin nada con que volver a encontrarlo, o sin elemento, null', () => {
    expect(selectorDeFoco(el('div'))).toBeNull();
    expect(selectorDeFoco(null)).toBeNull();
  });
});

describe('conservarFoco', () => {
  it('si el repintado reemplazó el elemento con foco, el foco vuelve al nuevo, sin mover la pantalla', async () => {
    const viejo = el('h1', { id: 'cvTit' }), nuevo = el('h1', { id: 'cvTit' });
    const d = documento(viejo, { 'h1[id="cvTit"]': nuevo });
    await conservarFoco(async () => { viejo.isConnected = false; d.activeElement = d.body; }, d);
    expect(d.activeElement).toBe(nuevo);
    expect(nuevo.opciones).toEqual({ preventScroll: true });
  });
  it('si el repintado dejó el foco en otro lado a propósito, no lo toca', async () => {
    const viejo = el('h1', { id: 'cvTit' }), nuevo = el('h1', { id: 'cvTit' }), otro = el('button', { id: 'otro' });
    const d = documento(viejo, { 'h1[id="cvTit"]': nuevo });
    await conservarFoco(async () => { viejo.isConnected = false; d.activeElement = otro; }, d);
    expect(d.activeElement).toBe(otro);
    expect(nuevo.enfocado).toBe(0);
  });
  it('sin foco antes, o si el elemento ya no está, no enfoca nada; y devuelve lo que devuelve el repintado', async () => {
    const d = documento(null);
    expect(await conservarFoco(async () => 7, d)).toBe(7);
    expect(d.activeElement).toBe(d.body);
    const viejo = el('h1', { id: 'cvTit' });
    const d2 = documento(viejo, {});
    await conservarFoco(async () => { viejo.isConnected = false; d2.activeElement = d2.body; }, d2);
    expect(d2.activeElement).toBe(d2.body);
  });
});

describe('main.js', () => {
  it('repintarVista repinta con conservarFoco', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const main = readFileSync(join(import.meta.dirname, '../app/main.js'), 'utf8');
    expect(main).toMatch(/const repintarVista = [\s\S]{0,400}conservarFoco\(\(\) => irA\(vistaActual\)\)/);
  });
});
