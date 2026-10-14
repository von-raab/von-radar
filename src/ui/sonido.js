// Los sonidos de la interfaz.
// Sintetizado con Web Audio: nada de archivos externos, que la CSP del artifact bloquea.
// Apagado por defecto — una página que suena sin permiso es una página que se cierra.
import { store } from './store.js';
import { $ } from './dom.js';

export let SON = false;
SON = store.getTexto('radar_son') === '1';
let AC = null;
const ac = () => {
  if (!SON) return null;
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    return AC;
  } catch(e) { return null; }
};
// una nota con envolvente, para que no chasquee al empezar ni al cortar
export const nota = (f, t0, dur, vol = .06, tipo = 'sine') => {
  const A = ac(); if (!A) return;
  const o = A.createOscillator(), g = A.createGain();
  o.type = tipo; o.frequency.value = f;
  const t = A.currentTime + t0;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(A.destination);
  o.start(t); o.stop(t + dur + 0.02);
};
const SFX = {
  click: () => nota(620, 0, .055, .045, 'triangle'),
  nav:   () => { nota(430, 0, .07, .05, 'sine'); nota(660, .045, .09, .035, 'sine'); },
  abrir: () => { nota(523, 0, .09, .05); nota(784, .06, .13, .04); },
  cerrar:() => { nota(660, 0, .07, .035); nota(440, .05, .1, .03); },
  mas:   () => { nota(880, 0, .06, .05, 'triangle'); nota(1175, .05, .08, .035, 'triangle'); },
  menos: () => { nota(520, 0, .07, .04, 'triangle'); nota(340, .05, .09, .03, 'triangle'); },
  tick:  () => nota(1500, 0, .03, .022, 'square'),
  listo: () => { [523,659,784,1047].forEach((f,i) => nota(f, i*.075, .22, .05)); },
  nada:  () => { nota(300, 0, .12, .05, 'sawtooth'); },
};
export const sfx = k => { if (SON && SFX[k]) SFX[k](); };
const pintarSon = () => {
  $('bSon').setAttribute('aria-pressed', String(SON));
  const e = $('sonVal'); if (e) e.textContent = SON ? 'Encendidos' : 'Apagados';
};

// El parlante de la barra de arriba. main.js lo monta al arrancar.
export const montarSonido = () => {
  $('bSon').onclick = e => {
    e.stopPropagation();
    SON = !SON;
    store.setTexto('radar_son', SON ? '1' : '0');
    pintarSon();
    if (SON) { AC = null; sfx('listo'); }
  };
  pintarSon();
};
