// El error de un formulario (Agregar creador, Editar plantilla): se anuncia (el aviso es role="alert"), queda asociado
// al campo que falla (aria-invalid y aria-describedby) y el foco va a ese campo, como el brief de campaña.
import { describe, test, expect } from 'vitest';
import { avisarCampo } from './aviso-campo.js';

const crear = () => {
  const doc = { activeElement: null };
  const nodo = (id, attrs = {}) => {
    const a = new Map(Object.entries(attrs));
    return {
      id, innerHTML: '',
      setAttribute(k, v) { a.set(k, String(v)); },
      getAttribute: k => (a.has(k) ? a.get(k) : null),
      hasAttribute: k => a.has(k),
      removeAttribute(k) { a.delete(k); },
      focus() { doc.activeElement = this; },
    };
  };
  const aviso = nodo('maAviso');
  const usuario = nodo('ma_u'), seguidores = nodo('ma_seg', { 'aria-describedby': 'segAyuda' });
  const en = { querySelectorAll: s => (s === '[aria-invalid]' ? [usuario, seguidores].filter(c => c.hasAttribute('aria-invalid')) : []) };
  return { doc, aviso, usuario, seguidores, en };
};

describe('avisarCampo', () => {
  test('pone el texto, marca el campo, lo asocia al aviso y le da el foco', () => {
    const p = crear();
    avisarCampo({ aviso: p.aviso, html: '<b>Falta el usuario.</b>', campo: p.usuario, en: p.en });
    expect(p.aviso.innerHTML).toBe('<b>Falta el usuario.</b>');
    expect(p.usuario.getAttribute('aria-invalid')).toBe('true');
    expect(p.usuario.getAttribute('aria-describedby')).toBe('maAviso');
    expect(p.doc.activeElement).toBe(p.usuario);
  });
  test('conserva lo que el campo ya tenía en aria-describedby', () => {
    const p = crear();
    avisarCampo({ aviso: p.aviso, html: 'x', campo: p.seguidores, en: p.en });
    expect(p.seguidores.getAttribute('aria-describedby')).toBe('segAyuda maAviso');
  });
  test('el siguiente error saca la marca del campo anterior y lo desasocia del aviso', () => {
    const p = crear();
    avisarCampo({ aviso: p.aviso, html: 'x', campo: p.seguidores, en: p.en });
    avisarCampo({ aviso: p.aviso, html: 'y', campo: p.usuario, en: p.en });
    expect(p.seguidores.hasAttribute('aria-invalid')).toBe(false);
    expect(p.seguidores.getAttribute('aria-describedby')).toBe('segAyuda');
    expect(p.usuario.getAttribute('aria-invalid')).toBe('true');
  });
  test('sin campo (un error al guardar) solo pone el texto: el aviso lo anuncia y el foco no se mueve', () => {
    const p = crear();
    p.usuario.focus();
    avisarCampo({ aviso: p.aviso, html: 'No se pudo guardar.', en: p.en });
    expect(p.aviso.innerHTML).toBe('No se pudo guardar.');
    expect(p.doc.activeElement).toBe(p.usuario);
    expect(p.usuario.hasAttribute('aria-invalid')).toBe(false);
  });
  test('un campo que no existe (en B no está en pantalla) no rompe nada', () => {
    const p = crear();
    expect(() => avisarCampo({ aviso: p.aviso, html: 'x', campo: null, en: p.en })).not.toThrow();
  });
});
