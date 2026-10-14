// El loader de la pantalla de carga.
import { $ } from './dom.js';
import { sfx } from './sonido.js';

const loader = $('loader');
// cargar() no carga nada: los datos están en memoria desde el arranque. Recibe el trabajo de
// verdad, lo corre sin esperar nada y devuelve lo que ese trabajo devuelva. Los mensajes son
// textos de estado, no pasos cronometrados: antes se mostraban uno cada 480 ms y eran segundos
// de espera inventada en cada clic. El loader solo se asoma si el trabajo pasa de 150 ms; si
// termina antes, mostrarlo sería un parpadeo que estorba más de lo que informa.
const LOADER_MS = 150;
export const cargar = async (MSGS, trabajo) => {
  let asomado = false;
  const asomar = setTimeout(() => {
    asomado = true;
    loader.classList.add('on');
    $('lmsg').textContent = MSGS[0][0];
    $('lsub').textContent = MSGS[0][1] || '';
    $('lbar').style.width = '0%';
    void $('lbar').offsetWidth;          // reinicia la transición de la barra
    $('lbar').style.width = '100%';
  }, LOADER_MS);
  try {
    return await trabajo();
  } finally {
    clearTimeout(asomar);
    if (asomado) {
      $('lmsg').textContent = 'Listo'; $('lsub').textContent = '';
      loader.classList.remove('on');
    }
    sfx('listo');
  }
};
