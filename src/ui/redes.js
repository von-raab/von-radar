// Las redes: su nombre para mostrar y su ícono (los <symbol id="l-…"> del esqueleto).
import { esc } from './formato.js';

export const RED = {INSTA:'Instagram', TIK_TOK:'TikTok', YOUTUBE:'YouTube', TWEET:'X'};
// S64: `red` viene de la base (cuentas.red); va escapada aunque la base ya solo acepte las llaves de RED.
export const usoRed = red => `<use href="#l-${esc(red)}"/>`;
export const logo = red => `<svg class="redlogo" aria-hidden="true">${usoRed(red)}</svg>`;
