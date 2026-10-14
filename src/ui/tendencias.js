// Las flechas de variación de seguidores y de engagement.
// Cuando la base tenga dos capturas o más, las flechas salen de datos reales
// (campos d_seg / d_er que calcula datos_web.py). Mientras haya una sola captura,
// se muestra una variación de DEMOSTRACIÓN, estable por creador y marcada como tal.
// Apagadas por defecto: una flecha inventada en una carta o un PDF se lee como dato real.
// Se encienden desde el banner del Home, y cada una lleva su etiqueta "demo" al lado.
import { store } from './store.js';
import { pf } from './formato.js';
import { M } from '../estado.js';

export let DEMO_TR = false;
{ const g = store.getTexto('radar_tend');
  if (g !== null) DEMO_TR = g === '1' && !M.historia; }
const hashN = t => { let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0); };
export const demoD = (k, lo, hi) => lo + (hashN(k) % 997)/997 * (hi - lo);
export const tend = (p, campo) => {
  const real = campo === 'seg' ? p.d_seg : p.d_er;
  if (real != null) return {v: real, demo: false};
  if (!DEMO_TR) return null;
  return {v: campo === 'seg' ? demoD(p.id+campo, -0.06, 0.22) : demoD(p.id+campo, -0.28, 0.34),
          demo: true};
};
const FL_UP = '<svg viewBox="0 0 10 10" fill="currentColor"><path d="M5 0 10 8H0z"/></svg>';
const FL_DN = '<svg viewBox="0 0 10 10" fill="currentColor"><path d="M5 10 0 2h10z"/></svg>';
export const flecha = t => {
  if (!t) return '';
  const k = t.v > 0.005 ? 'up' : t.v < -0.005 ? 'dn' : 'fl';
  const ic = k === 'up' ? FL_UP : k === 'dn' ? FL_DN : '';
  const sg = t.v > 0 ? '+' : '';
  return `<span class="tr ${k}${t.demo ? ' demo' : ''}" title="${t.demo
    ? 'Variación de demostración: la base tiene una sola captura todavía'
    : 'Variación real entre la primera y la última captura'}">${ic}${sg}${pf(t.v,1)}${
    t.demo ? '<i class="trdemo" aria-label="de demostración">demo</i>' : ''}</span>`;
};
// Las prende y las apaga el banner del Home, y se recuerda.
export const alternarDemo = () => { DEMO_TR = !DEMO_TR;
  store.setTexto('radar_tend', DEMO_TR ? '1' : '0'); };
