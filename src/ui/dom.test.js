// ui/dom.js: ponerHTML no reemplaza los nodos si el HTML es el mismo de la última vez (2026-11-17). Elementos de
// mentira: solo importa qué se asigna a innerHTML.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ponerHTML, olvidarHTML, mensajeEn, verClave, focoAlCerrar } from './dom.js';

const elemento = () => {
  const el = { asignaciones: 0, _html: '' };
  Object.defineProperty(el, 'innerHTML', { get: () => el._html, set: v => { el.asignaciones++; el._html = v; } });
  return el;
};

describe('ponerHTML', () => {
  it('pone el HTML la primera vez y cuando cambia', () => {
    const el = elemento();
    expect(ponerHTML(el, '<b>a</b>')).toBe(true);
    expect(ponerHTML(el, '<b>b</b>')).toBe(true);
    expect(el.innerHTML).toBe('<b>b</b>');
    expect(el.asignaciones).toBe(2);
  });
  it('con el mismo HTML no lo vuelve a asignar (los nodos, las fotos cargadas y el foco se quedan)', () => {
    const el = elemento();
    ponerHTML(el, '<b>a</b>');
    expect(ponerHTML(el, '<b>a</b>')).toBe(false);
    expect(el.asignaciones).toBe(1);
  });
  it('cada elemento lleva su propia cuenta', () => {
    const a = elemento(), b = elemento();
    ponerHTML(a, 'x');
    expect(ponerHTML(b, 'x')).toBe(true);
  });
  it('olvidarHTML: quien cambió los nodos por su cuenta hace que el próximo se asigne igual', () => {
    const el = elemento();
    ponerHTML(el, 'x');
    olvidarHTML(el);
    expect(ponerHTML(el, 'x')).toBe(true);
    expect(el.asignaciones).toBe(2);
  });
});

// Auditoría (vistas D5): el mensaje de estado de un formulario (Mi cuenta, Cambiar mi contraseña, Usuarios, Seguridad).
describe('mensajeEn', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('muestra el texto con su tipo (error si no se dice) y lo esconde con texto vacío', () => {
    const m = { hidden: true, textContent: '', dataset: {} };
    vi.stubGlobal('document', { getElementById: id => (id === 'unMsg' ? m : null) });
    const mensaje = mensajeEn('unMsg');
    mensaje('No se guardó.');
    expect(m).toEqual({ hidden: false, textContent: 'No se guardó.', dataset: { tipo: 'error' } });
    mensaje('Listo.', 'ok');
    expect(m).toEqual({ hidden: false, textContent: 'Listo.', dataset: { tipo: 'ok' } });
    mensaje('');
    expect(m.hidden).toBe(true);
  });
  it('si el elemento no está, no hace nada', () => {
    vi.stubGlobal('document', { getElementById: () => null });
    expect(() => mensajeEn('noEsta')('Hola')).not.toThrow();
  });
});

// Auditoría (vistas D8): "Mostrar" / "Ocultar" de un campo de contraseña (Usuarios y Cambiar mi contraseña).
describe('verClave', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const conAtributos = (a = {}) => ({ a, getAttribute: k => a[k] ?? null, setAttribute(k, v) { a[k] = String(v); } });
  it('muestra la contraseña y vuelve a ocultarla, con el botón al día', () => {
    const campo = conAtributos({ type: 'password' });
    const btn = { ...conAtributos({ 'aria-controls': 'unaClave' }), textContent: 'Mostrar' };
    vi.stubGlobal('document', { getElementById: id => (id === 'unaClave' ? campo : null) });
    verClave(btn);
    expect(campo.a.type).toBe('text');
    expect(btn.a['aria-pressed']).toBe('true');
    expect(btn.textContent).toBe('Ocultar');
    verClave(btn);
    expect(campo.a.type).toBe('password');
    expect(btn.a['aria-pressed']).toBe('false');
    expect(btn.textContent).toBe('Mostrar');
  });
});

describe('focoAlCerrar', () => {
  const body = { isConnected: true }, boton = { isConnected: true }, campana = { isConnected: true };
  it('vuelve a quien abrió el diálogo si sigue en la página', () => {
    expect(focoAlCerrar(boton, campana, body)).toBe(boton);
  });
  it('si se abrió con un atajo desde la página (el foco estaba en el body), va al respaldo', () => {
    expect(focoAlCerrar(body, campana, body)).toBe(campana);
  });
  it('si quien lo abrió ya no está, o no hay nadie, también va al respaldo', () => {
    expect(focoAlCerrar({ isConnected: false }, campana, body)).toBe(campana);
    expect(focoAlCerrar(null, campana, body)).toBe(campana);
  });
});
