// El menú «Más» (#menuMas): cerrado no se alcanza con Tab; al abrirlo el foco entra; Escape lo cierra y el foco vuelve
// al botón que lo abrió; las flechas recorren sus entradas.
//
// Vitest corre sin DOM: nodos de mentira con lo que usa el menú (clases, atributos, inert y foco).
import { describe, test, expect } from 'vitest';
import { crearMenu } from './menu.js';

const crear = () => {
  const doc = { activeElement: null };
  const nodo = (id, { oculto = false } = {}) => {
    const attrs = new Map(), clases = new Set();
    const n = {
      id, oculto, inert: false, parentElement: null, isConnected: true,
      classList: { contains: c => clases.has(c), add: c => clases.add(c), remove: c => clases.delete(c) },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute: k => (attrs.has(k) ? attrs.get(k) : null),
      focus() { for (let x = n; x; x = x.parentElement) if (x.inert) return; doc.activeElement = n; },
    };
    return n;
  };
  const items = [nodo('bTema'), nodo('efic', { oculto: true }), nodo('bClave'), nodo('bSalir')];
  const menu = nodo('menuMas');
  items.forEach(i => { i.parentElement = menu; });
  menu.contains = x => x === menu || items.includes(x);
  menu.querySelectorAll = () => items;
  menu.inert = true;
  const navMas = nodo('navMas'), quien = nodo('quien'), afuera = nodo('vHome'), filaBarra = nodo('navAud');
  const barra = { contains: x => x === navMas || x === filaBarra };
  const m = crearMenu({ doc, menu, botones: [navMas, quien], junto: [barra], visible: el => !el.oculto });
  return { doc, m, menu, items, navMas, quien, afuera, filaBarra };
};
const tecla = key => ({ key, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } });

describe('abrir', () => {
  test('se muestra, deja de ser inert, los botones dicen que está expandido y el foco va a la primera entrada', () => {
    const p = crear();
    p.navMas.focus();
    p.m.abrir(p.navMas);
    expect(p.menu.classList.contains('on')).toBe(true);
    expect(p.menu.inert).toBe(false);
    expect(p.navMas.getAttribute('aria-expanded')).toBe('true');
    expect(p.quien.getAttribute('aria-expanded')).toBe('true');
    expect(p.doc.activeElement).toBe(p.items[0]);
  });
  test('alternar lo abre y lo cierra', () => {
    const p = crear();
    p.m.alternar(p.navMas);
    expect(p.m.abierto()).toBe(true);
    p.m.alternar(p.navMas);
    expect(p.m.abierto()).toBe(false);
  });
});

describe('cerrar', () => {
  test('queda inert, sin .on y con aria-expanded="false"', () => {
    const p = crear();
    p.m.abrir(p.navMas);
    p.m.cerrar();
    expect(p.menu.inert).toBe(true);
    expect(p.menu.classList.contains('on')).toBe(false);
    expect(p.navMas.getAttribute('aria-expanded')).toBe('false');
    expect(p.quien.getAttribute('aria-expanded')).toBe('false');
  });
  test('con el foco adentro, vuelve al botón que lo abrió', () => {
    const p = crear();
    p.m.abrir(p.quien);
    p.items[2].focus();
    p.m.cerrar();
    expect(p.doc.activeElement).toBe(p.quien);
  });
  test('con el foco afuera (un clic en otra parte), no lo mueve', () => {
    const p = crear();
    p.m.abrir(p.navMas);
    p.afuera.focus();
    p.m.cerrar();
    expect(p.doc.activeElement).toBe(p.afuera);
  });
});

describe('teclado', () => {
  test('Escape lo cierra y el foco vuelve al botón', () => {
    const p = crear();
    p.m.abrir(p.navMas);
    p.m.tecla(tecla('Escape'));
    expect(p.m.abierto()).toBe(false);
    expect(p.doc.activeElement).toBe(p.navMas);
  });
  test('cerrado, Escape no hace nada', () => {
    const p = crear();
    p.afuera.focus();
    p.m.tecla(tecla('Escape'));
    expect(p.doc.activeElement).toBe(p.afuera);
  });
  test('las flechas recorren las entradas que se ven y dan la vuelta', () => {
    const p = crear();
    p.m.abrir(p.navMas);
    const abajo = tecla('ArrowDown');
    p.m.tecla(abajo);
    expect(abajo.defaultPrevented).toBe(true);
    expect(p.doc.activeElement).toBe(p.items[2]);   // salta la oculta
    p.m.tecla(tecla('ArrowDown'));
    p.m.tecla(tecla('ArrowDown'));
    expect(p.doc.activeElement).toBe(p.items[0]);
    p.m.tecla(tecla('ArrowUp'));
    expect(p.doc.activeElement).toBe(p.items[3]);
    p.m.tecla(tecla('Home'));
    expect(p.doc.activeElement).toBe(p.items[0]);
    p.m.tecla(tecla('End'));
    expect(p.doc.activeElement).toBe(p.items[3]);
  });
  test('las flechas no se adueñan de la página si el foco no está en el menú', () => {
    const p = crear();
    p.m.abrir(p.navMas);
    p.afuera.focus();
    const abajo = tecla('ArrowDown');
    p.m.tecla(abajo);
    expect(abajo.defaultPrevented).toBe(false);
    expect(p.doc.activeElement).toBe(p.afuera);
  });
});

describe('el foco sale del menú', () => {
  test('a otra parte de la página (Tab desde la última entrada): se cierra', () => {
    const p = crear();
    p.m.abrir(p.navMas);
    p.m.salida({ relatedTarget: p.afuera });
    expect(p.m.abierto()).toBe(false);
  });
  test('a la barra (en el celular, la fila que despliega «Más»): sigue abierto (el clic decide)', () => {
    const p = crear();
    p.m.abrir(p.navMas);
    p.m.salida({ relatedTarget: p.filaBarra });
    expect(p.m.abierto()).toBe(true);
  });
  test('al botón que lo abre: sigue abierto (el clic decide)', () => {
    const p = crear();
    p.m.abrir(p.navMas);
    p.m.salida({ relatedTarget: p.navMas });
    expect(p.m.abierto()).toBe(true);
  });
  test('a ninguna parte (se cambió de ventana): sigue abierto', () => {
    const p = crear();
    p.m.abrir(p.navMas);
    p.m.salida({ relatedTarget: null });
    expect(p.m.abierto()).toBe(true);
  });
});
