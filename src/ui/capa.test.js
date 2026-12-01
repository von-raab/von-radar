// Las capas modales que no son <dialog> (la ficha, #cmpw, #nfow, #propw): el foco entra al abrir, Tab no sale,
// Escape cierra la de arriba y al cerrar el foco vuelve al botón que la abrió. Cerradas, nada de adentro se alcanza.
//
// Vitest corre sin DOM: estos nodos de mentira tienen lo que el ayudante usa (padre, hijos, inert, atributos, foco).
import { describe, test, expect } from 'vitest';
import { crearCapas, TITULO, TABULABLES, LIBRES } from './capa.js';

const crearDoc = () => {
  const doc = { activeElement: null, dialogoAbierto: null,
    querySelector: s => (s === 'dialog[open]' ? doc.dialogoAbierto : null) };
  const orden = n => [n, ...n.children.flatMap(orden)];
  const nodo = (id, { tipo = 'caja', hijos = [], libre = false } = {}) => {
    const attrs = new Map();
    const n = {
      id, tipo, libre, inert: false, oculto: false, parentElement: null, children: hijos, isConnected: true,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute: k => (attrs.has(k) ? attrs.get(k) : null),
      hasAttribute: k => attrs.has(k),
      removeAttribute(k) { attrs.delete(k); },
      get tabIndex() { return attrs.has('tabindex') ? Number(attrs.get('tabindex')) : (tipo === 'boton' ? 0 : -1); },
      contains: x => orden(n).includes(x),
      querySelector: s => (s === TITULO ? orden(n).slice(1).find(d => d.tipo === 'titulo') ?? null : null),
      querySelectorAll: s => (s === TABULABLES
        ? orden(n).slice(1).filter(d => d.tipo === 'boton' || d.hasAttribute('tabindex')) : []),
      focus() {
        for (let x = n; x; x = x.parentElement) if (x.inert) return;
        doc.activeElement = n;
      },
    };
    hijos.forEach(h => { h.parentElement = n; });
    return n;
  };
  return { doc, nodo };
};

// Una página como el Radar: la barra, una vista con una carta, el aviso, Kal.AI (que ya trae su inert) y dos capas.
const armar = ({ modal = true } = {}) => {
  const { doc, nodo } = crearDoc();
  const carta = nodo('carta', { tipo: 'boton' });
  const navHome = nodo('navHome', { tipo: 'boton' });
  const header = nodo('header', { hijos: [navHome] });
  const vista = nodo('vBusca', { hijos: [carta] });
  const avisos = nodo('avisos', { libre: true, hijos: [nodo('deshacer', { tipo: 'boton' })] });
  const tutw = nodo('tutw', { libre: true });
  tutw.inert = true;
  const fichaX = nodo('fc', { tipo: 'boton' }), fichaTit = nodo('', { tipo: 'titulo' });
  const fichaEditar = nodo('fedit', { tipo: 'boton' }), fichaCopiar = nodo('fcopy', { tipo: 'boton' });
  const ficha = nodo('ficha', { hijos: [fichaX, fichaTit, fichaEditar, fichaCopiar] });
  const cmpX = nodo('cmpX', { tipo: 'boton' }), campo = nodo('ma_u', { tipo: 'boton' });
  const cmpbox = nodo('cmpbox', { hijos: [nodo('', { tipo: 'titulo' }), cmpX, campo] });
  const cmpw = nodo('cmpw', { hijos: [cmpbox] });
  ficha.inert = true; cmpw.inert = true;   // así vienen en el HTML
  const body = nodo('body', { hijos: [header, vista, avisos, tutw, ficha, cmpw] });
  doc.body = body;
  const capas = crearCapas({ doc, modal: () => modal, libre: el => el.libre, visible: el => !el.oculto });
  return { doc, capas, carta, navHome, header, vista, avisos, tutw, ficha, fichaX, fichaTit, fichaEditar, fichaCopiar,
    cmpw, cmpbox, cmpX, campo };
};
/** La página armada con la ficha abierta; `desdeCarta`: el foco estaba en la carta al abrirla (vuelve ahí al cerrar). */
const conFicha = ({ desdeCarta = false } = {}) => {
  const p = armar();
  if (desdeCarta) p.carta.focus();
  p.capas.abrir(p.ficha, { cerrar: () => {} });
  return p;
};
const tecla = (key, extra = {}) => ({ key, shiftKey: false, defaultPrevented: false,
  preventDefault() { this.defaultPrevented = true; }, ...extra });

describe('abrir una capa', () => {
  test('el resto de la página queda inert, salvo los avisos; la capa deja de estarlo y es aria-modal', () => {
    const p = conFicha({ desdeCarta: true });
    expect(p.header.inert).toBe(true);
    expect(p.vista.inert).toBe(true);
    expect(p.cmpw.inert).toBe(true);
    expect(p.avisos.inert).toBe(false);
    expect(p.ficha.inert).toBe(false);
    expect(p.ficha.getAttribute('aria-modal')).toBe('true');
  });
  test('el foco va al título, que se puede enfocar sin entrar al orden de Tab', () => {
    const p = conFicha({ desdeCarta: true });
    expect(p.doc.activeElement).toBe(p.fichaTit);
    expect(p.fichaTit.getAttribute('tabindex')).toBe('-1');
  });
  test('con `foco`, va a ese campo (el primero de un formulario)', () => {
    const p = armar();
    p.capas.abrir(p.cmpw, { dialogo: p.cmpbox, foco: p.campo, cerrar: () => {} });
    expect(p.doc.activeElement).toBe(p.campo);
    expect(p.cmpbox.getAttribute('aria-modal')).toBe('true');
  });
  test('el diálogo se nombra con su título', () => {
    const p = armar();
    p.capas.abrir(p.cmpw, { dialogo: p.cmpbox, cerrar: () => {} });
    const tit = p.cmpbox.querySelector(TITULO);
    expect(tit.id).toBe('cmpboxTit');
    expect(p.cmpbox.getAttribute('aria-labelledby')).toBe('cmpboxTit');
  });
});

describe('cerrar una capa', () => {
  test('el foco vuelve a la carta que la abrió, la página se libera y la capa queda inert', () => {
    const p = conFicha({ desdeCarta: true });
    p.capas.cerrar(p.ficha);
    expect(p.doc.activeElement).toBe(p.carta);
    expect(p.header.inert).toBe(false);
    expect(p.vista.inert).toBe(false);
    expect(p.ficha.inert).toBe(true);
    expect(p.ficha.hasAttribute('aria-modal')).toBe(false);
  });
  test('lo que ya era inert antes de abrir (Kal.AI cerrado, otra capa cerrada) sigue inert', () => {
    const p = conFicha();
    p.capas.cerrar(p.ficha);
    expect(p.tutw.inert).toBe(true);
    expect(p.cmpw.inert).toBe(true);
  });
  test('si el foco ya está en otra parte (un <dialog> encima), no se lo quita', () => {
    const p = conFicha({ desdeCarta: true });
    p.avisos.children[0].focus();
    p.capas.cerrar(p.ficha);
    expect(p.doc.activeElement).toBe(p.avisos.children[0]);
  });
  test('cerrar una que no estaba abierta solo la deja inert', () => {
    const p = armar();
    p.cmpw.inert = false;
    p.capas.cerrar(p.cmpw);
    expect(p.cmpw.inert).toBe(true);
    expect(p.header.inert).toBe(false);
  });
});

describe('una capa sobre otra', () => {
  test('la de abajo queda inert mientras la de arriba está abierta, y vuelve al cerrar esta', () => {
    const p = conFicha({ desdeCarta: true });
    p.fichaEditar.focus();
    p.capas.abrir(p.cmpw, { dialogo: p.cmpbox, cerrar: () => {} });
    expect(p.ficha.inert).toBe(true);
    expect(p.cmpw.inert).toBe(false);
    p.capas.cerrar(p.cmpw);
    expect(p.ficha.inert).toBe(false);
    expect(p.header.inert).toBe(true);
    expect(p.doc.activeElement).toBe(p.fichaEditar);
  });
  test('si se cierra la de abajo, no revive cuando cierra la de arriba', () => {
    const p = conFicha();
    p.capas.abrir(p.cmpw, { dialogo: p.cmpbox, cerrar: () => {} });
    p.capas.cerrar(p.ficha);
    p.capas.cerrar(p.cmpw);
    expect(p.ficha.inert).toBe(true);
    expect(p.header.inert).toBe(false);
  });
  test('volver a abrir la que ya está abierta (otro contenido) conserva a quién devolverle el foco', () => {
    const p = conFicha({ desdeCarta: true });
    p.doc.activeElement = p.doc.body;          // el contenido se volvió a pintar y el foco se perdió
    p.capas.abrir(p.ficha, { cerrar: () => {} });
    expect(p.doc.activeElement).toBe(p.fichaTit);
    p.capas.cerrar(p.ficha);
    expect(p.doc.activeElement).toBe(p.carta);
  });
  test('volver a abrirla con el foco adentro no lo mueve', () => {
    const p = conFicha();
    p.fichaCopiar.focus();
    p.capas.abrir(p.ficha, { cerrar: () => {} });
    expect(p.doc.activeElement).toBe(p.fichaCopiar);
  });
});

describe('Escape', () => {
  test('cierra solo la capa de arriba', () => {
    const p = armar();
    const cerradas = [];
    p.capas.abrir(p.ficha, { cerrar: () => cerradas.push('ficha') });
    p.capas.abrir(p.cmpw, { dialogo: p.cmpbox, cerrar: () => cerradas.push('cmpw') });
    p.capas.tecla(tecla('Escape'));
    expect(cerradas).toEqual(['cmpw']);
  });
  test('con un <dialog> nativo abierto encima, lo maneja él', () => {
    const p = armar();
    const cerradas = [];
    p.capas.abrir(p.ficha, { cerrar: () => cerradas.push('ficha') });
    p.doc.dialogoAbierto = {};
    p.capas.tecla(tecla('Escape'));
    expect(cerradas).toEqual([]);
  });
  test('si otro ya usó la tecla (un desplegable adentro), no cierra', () => {
    const p = armar();
    const cerradas = [];
    p.capas.abrir(p.ficha, { cerrar: () => cerradas.push('ficha') });
    p.capas.tecla(tecla('Escape', { defaultPrevented: true }));
    expect(cerradas).toEqual([]);
  });
  test('sin capas abiertas no hace nada', () => {
    const p = armar();
    expect(() => p.capas.tecla(tecla('Escape'))).not.toThrow();
  });
});

describe('Tab no sale de la capa', () => {
  test('desde el último control vuelve al primero', () => {
    const p = conFicha();
    p.fichaCopiar.focus();
    const e = tecla('Tab');
    p.capas.tecla(e);
    expect(e.defaultPrevented).toBe(true);
    expect(p.doc.activeElement).toBe(p.fichaX);
  });
  test('Shift+Tab desde el primero va al último', () => {
    const p = conFicha();
    p.fichaX.focus();
    const e = tecla('Tab', { shiftKey: true });
    p.capas.tecla(e);
    expect(e.defaultPrevented).toBe(true);
    expect(p.doc.activeElement).toBe(p.fichaCopiar);
  });
  test('en el medio deja que el navegador avance solo', () => {
    const p = conFicha();
    p.fichaEditar.focus();
    const e = tecla('Tab');
    p.capas.tecla(e);
    expect(e.defaultPrevented).toBe(false);
  });
  test('desde el título (que no está en el orden de Tab), Shift+Tab va a lo que hay antes en la capa', () => {
    const p = conFicha();   // el foco queda en el título, después de la ✕
    const e = tecla('Tab', { shiftKey: true });
    p.capas.tecla(e);
    expect(e.defaultPrevented).toBe(false);          // la ✕ está antes: el navegador va ahí
  });
  test('lo oculto no cuenta: si el último está oculto, el penúltimo da la vuelta', () => {
    const p = conFicha();
    p.fichaCopiar.oculto = true;
    p.fichaEditar.focus();
    const e = tecla('Tab');
    p.capas.tecla(e);
    expect(p.doc.activeElement).toBe(p.fichaX);
  });
  test('si el foco quedó afuera (en un aviso), Tab lo trae al primero de la capa', () => {
    const p = conFicha();
    p.avisos.children[0].focus();
    const e = tecla('Tab');
    p.capas.tecla(e);
    expect(p.doc.activeElement).toBe(p.fichaX);
  });
});

describe('en A (sin modal)', () => {
  test('no aísla la página ni mueve el foco al abrir, pero cerrada queda inert y Escape la cierra', () => {
    const p = armar({ modal: false });
    p.carta.focus();
    const cerradas = [];
    p.capas.abrir(p.ficha, { cerrar: () => cerradas.push('ficha') });
    expect(p.header.inert).toBe(false);
    expect(p.ficha.inert).toBe(false);
    expect(p.ficha.hasAttribute('aria-modal')).toBe(false);
    expect(p.doc.activeElement).toBe(p.carta);
    p.capas.tecla(tecla('Escape'));
    expect(cerradas).toEqual(['ficha']);
    p.capas.cerrar(p.ficha);
    expect(p.ficha.inert).toBe(true);
  });
  test('Tab no se atrapa', () => {
    const p = armar({ modal: false });
    p.capas.abrir(p.ficha, { cerrar: () => {} });
    p.fichaCopiar.focus();
    const e = tecla('Tab');
    p.capas.tecla(e);
    expect(e.defaultPrevented).toBe(false);
  });
});

// S113 (UX-2): "Recordarme" desde la ficha (el <dialog> #recDlg, con showModal, encima de la ficha) no se usaba con
// teclado: el foco está en el diálogo, afuera de la ficha, y `tecla` lo tomaba por perdido. Tab se lo traía a la ficha
// (inert detrás del diálogo: no llegaba a ninguna parte) y no avanzaba. Con un <dialog> abierto, Tab y Enter son de él.
describe('S113: con un <dialog> nativo abierto encima, Tab y Enter son de él', () => {
  const conDialogo = () => {
    const p = conFicha();
    const { nodo } = crearDoc();
    const campo = nodo('recTexto', { tipo: 'boton' });   // el campo del diálogo: fuera de la ficha
    p.doc.dialogoAbierto = {};
    p.doc.activeElement = campo;
    return { p, campo };
  };
  test('Tab no se cancela ni se lleva el foco a la ficha', () => {
    const { p, campo } = conDialogo();
    const e = tecla('Tab');
    p.capas.tecla(e);
    expect(e.defaultPrevented).toBe(false);
    expect(p.doc.activeElement).toBe(campo);
  });
  test('Shift+Tab tampoco', () => {
    const { p, campo } = conDialogo();
    const e = tecla('Tab', { shiftKey: true });
    p.capas.tecla(e);
    expect(e.defaultPrevented).toBe(false);
    expect(p.doc.activeElement).toBe(campo);
  });
  test('Enter no se cancela', () => {
    const { p } = conDialogo();
    const e = tecla('Enter');
    p.capas.tecla(e);
    expect(e.defaultPrevented).toBe(false);
  });
  test('cerrado el diálogo, Tab vuelve a dar la vuelta dentro de la ficha', () => {
    const { p } = conDialogo();
    p.doc.dialogoAbierto = null;
    const e = tecla('Tab');
    p.capas.tecla(e);
    expect(e.defaultPrevented).toBe(true);
    expect(p.doc.activeElement).toBe(p.fichaX);
  });
});

// S113 (UX-1): la franja del error de guardado (#guardadoFranja, ui/guardado.js) va encima de las capas: con la ficha
// abierta en el celular, la barra de arriba queda detrás e inert, y Reintentar tiene que poder apretarse.
test('S113: la franja del error de guardado nunca queda inert detrás de una capa', () => {
  expect(LIBRES.split(',').map(x => x.trim())).toContain('#guardadoFranja');
});
