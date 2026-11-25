// Las flechas de variación de seguidores y de engagement. Salen de datos reales: los campos d_seg / d_er que calcula
// datos_web.py cuando la base tiene dos capturas o más. Con una sola captura no hay flecha.
import { pf } from './formato.js';

export const tend = (p, campo) => {
  const real = campo === 'seg' ? p.d_seg : p.d_er;
  return real != null ? { v: real } : null;
};
const FL_UP = '<svg viewBox="0 0 10 10" fill="currentColor"><path d="M5 0 10 8H0z"/></svg>';
const FL_DN = '<svg viewBox="0 0 10 10" fill="currentColor"><path d="M5 10 0 2h10z"/></svg>';
export const flecha = t => {
  if (!t) return '';
  const k = t.v > 0.005 ? 'up' : t.v < -0.005 ? 'dn' : 'fl';
  const ic = k === 'up' ? FL_UP : k === 'dn' ? FL_DN : '';
  const sg = t.v > 0 ? '+' : '';
  return `<span class="tr ${k}" title="Variación real entre la primera y la última captura">${ic}${sg}${pf(t.v,1)}</span>`;
};
