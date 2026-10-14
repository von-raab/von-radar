// Las redes: su nombre para mostrar y su ícono (los <symbol id="l-…"> del esqueleto).

export const RED = {INSTA:'Instagram', TIK_TOK:'TikTok', YOUTUBE:'YouTube', TWEET:'X'};
export const logo = red => `<svg class="redlogo" aria-hidden="true"><use href="#l-${red}"/></svg>`;
