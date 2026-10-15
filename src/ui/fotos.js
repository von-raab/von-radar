// Mostrar las fotos de los creadores (S21). Las vistas pintan `<img data-foto="ruta">` sin `src` (imgFoto) y este
// módulo, con un MutationObserver, junta las que aparecen en la página y pide sus URLs firmadas todas juntas, en
// una sola petición (datos/fotos.js). Si no hay foto o falla la carga, la imagen se cambia por las iniciales.
import { esc } from './formato.js';
import { urlsFirmadas } from '../datos/fotos.js';

/**
 * El `<img>` de la foto de una persona, a la espera de su URL. Con data URL (las de antes de S21) lleva el src.
 * @param {{foto?: string, ini?: string}} p
 */
export const imgFoto = p => p.foto.startsWith('data:')
  ? `<img src="${esc(p.foto)}" alt="" decoding="async" data-ini="${esc(p.ini || '?')}">`
  : `<img data-foto="${esc(p.foto)}" data-ini="${esc(p.ini || '?')}" alt="" loading="lazy" decoding="async">`;

const aIniciales = img => {
  if (!img.isConnected) return;
  const ini = document.createElement('span');
  ini.className = 'ini';
  ini.textContent = img.dataset.ini || '?';
  img.replaceWith(ini);
};

const pintar = async imgs => {
  const urls = await urlsFirmadas(imgs.map(i => i.dataset.foto));
  imgs.forEach(img => {
    const url = urls.get(img.dataset.foto);
    if (!url) { aIniciales(img); return; }
    img.addEventListener('error', () => aIniciales(img), { once: true });
    img.src = url;
  });
};

/** Empieza a vigilar la página: toda `img[data-foto]` que aparezca recibe su URL. Se llama una vez. */
export const montarFotos = () => {
  let cola = new Set(), pendiente = false;
  const mirar = nodo => {
    if (nodo.nodeType !== 1) return;
    if (nodo.matches('img[data-foto]')) cola.add(nodo);
    nodo.querySelectorAll('img[data-foto]').forEach(i => cola.add(i));
  };
  const vaciar = () => {
    pendiente = false;
    const imgs = [...cola].filter(i => i.isConnected && !i.getAttribute('src'));
    cola = new Set();
    if (imgs.length) pintar(imgs);
  };
  new MutationObserver(muts => {
    muts.forEach(m => m.addedNodes.forEach(mirar));
    if (cola.size && !pendiente) { pendiente = true; setTimeout(vaciar, 0); }
  }).observe(document.body, { childList: true, subtree: true });
  mirar(document.body);
  if (cola.size) vaciar();
};
