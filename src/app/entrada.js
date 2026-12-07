// La entrada animada del Radar: la marca, el nombre, dos líneas y las cifras de la base (no adorno), sobre el fondo de
// la app, y su preferencia en el menú Más. main.js la monta al arrancar y pinta el Home detrás de ella.
import { esc, nf } from '../ui/formato.js';
import { hoyISO } from '../ui/fechas.js';
import { store } from '../ui/store.js';
import { $ } from '../ui/dom.js';
import { SON, nota, sfx } from '../ui/sonido.js';
import { M, BENCH } from './estado.js';

/* La preferencia de la entrada: siempre, una vez al día o nunca. Se recuerda en este aparato. */
const INTRO_MODOS = ['siempre','dia','nunca'];
const INTRO_LBL = {siempre:'Siempre', dia:'Una vez al día', nunca:'Nunca'};
export let INTRO_MODO = store.getTexto('radar_intro_modo') || 'dia';
const pintarIntroModo = () => { const e = $('introVal');
  if (e) e.textContent = INTRO_LBL[INTRO_MODO] || INTRO_LBL.dia; };

// La marca, el nombre, dos líneas y las cifras de la base (no adorno), sobre el fondo de la app.
const introTexto = () => {
  $('iL1').innerHTML = `Bienvenido a <b>Von-Radar</b>, la plataforma oficial de Von-Raab para el
    seguimiento de influencers.`;
  $('iL2').innerHTML = `Una plantilla por creador, con sus números reales. Nada estimado a ojo:
    todo lo que ves acá sale de la base.`;
  const cif = [
    [nf(M.n_personas), 'creadores'],
    [nf(M.n_cuentas), 'cuentas'],
    [nf(BENCH.n_posts), 'piezas medidas'],
    [(M.campanas || []).filter(c => c.tipo === 'campana').length, 'campañas'],
  ];
  $('iCif').innerHTML = cif.map(([v, l]) =>
    `<div><b>${esc(String(v))}</b>
      <span>${esc(l)}</span></div>`).join('');
};
const INTRO_HTML = `  <div class="ibox">
    <div class="imarca">VR</div>
    <div class="iwm">Von<em>·</em>Radar</div>
    <p class="ilin" id="iL1"></p>
    <p class="ilin dos" id="iL2"></p>
    <div class="icifras" id="iCif"></div>
  </div>
  <button class="isaltar" id="iSaltar">Entrar ahora</button>`;
const repetirIntro = () => {
  const vieja = $('intro'); if (vieja) vieja.remove();
  const d = document.createElement('div');
  d.className = 'intro'; d.id = 'intro'; d.setAttribute('role','dialog');
  d.innerHTML = INTRO_HTML;
  document.body.appendChild(d);
  introTexto();
  const cerrar = () => { d.classList.add('fuera'); setTimeout(() => d.remove(), 1000); };
  $('iSaltar').onclick = cerrar;
  d.addEventListener('click', cerrar);
  if (SON) [523,659,784].forEach((f,k) => nota(f, k*0.13, 1.1, 0.035, 'sine'));
  setTimeout(cerrar, 4300);
};
// La intro ya no detiene nada: el Home se pinta detrás desde el primer momento, así que salir
// de ella es solo sacar el telón. Cualquier tecla o cualquier clic la cierra — quien ya la vio
// no tiene por qué buscar el botón.
const salirIntro = (() => { let hecho = false; return () => {
  if (hecho) return; hecho = true;
  document.removeEventListener('keydown', salirIntro);
  const i = $('intro'); if (!i) return;
  i.classList.add('fuera');
  setTimeout(() => i.remove(), 1000);
}; })();

/** "Ver la entrada" y su preferencia, en el menú Más. main.js lo llama donde estaban. @param {{cerrarMas: () => void}} o */
export const montarEntrada = ({ cerrarMas }) => {
  $('bIntro').onclick = e => { e.stopPropagation(); cerrarMas(); repetirIntro(); };
  $('bIntroModo').onclick = e => {
    e.stopPropagation();
    INTRO_MODO = INTRO_MODOS[(INTRO_MODOS.indexOf(INTRO_MODO) + 1) % 3];
    store.setTexto('radar_intro_modo', INTRO_MODO);
    pintarIntroModo(); sfx('tick');
  };
  pintarIntroModo();
};

/** La entrada al abrir el Radar, según la preferencia. main.js pinta el Home justo después, detrás de ella. */
export const mostrarEntrada = () => {
  // Por defecto la entrada se ve una vez al día: es la primera impresión, pero verla en cada
  // recarga cansa. Quien la quiera siempre, o no quiera verla nunca, lo elige desde el menú.
  const hoy = hoyISO();
  const vistoHoy = store.getTexto('radar_intro') === hoy;
  const vistoYa = INTRO_MODO === 'nunca' || (INTRO_MODO === 'dia' && vistoHoy);
  if (vistoYa) { const i = $('intro'); if (i) { i.style.transition = 'none'; i.remove(); } }
  else {
    introTexto();
    store.setTexto('radar_intro', hoy);
    if (SON) { [523,659,784].forEach((f,k) => nota(f, k*0.13, 1.1, 0.035, 'sine')); }
    $('iSaltar').onclick = salirIntro;
    $('intro').addEventListener('click', salirIntro);
    document.addEventListener('keydown', salirIntro);
    setTimeout(salirIntro, 4300);          // se va sola cuando termina la animación
  }
};
