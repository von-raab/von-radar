// S57 · La página pública del reporte final de una campaña: /p/reporte/<token>, de solo lectura.
//
// main.js ya validó el enlace (enlace_publico_estado) y pintó el título; acá se pide el reporte a la RPC pública
// reporte_publico (security definer: valida el token otra vez, suma un uso y devuelve solo el brief, los creadores
// con sus cifras y las piezas; nada de contacto ni tarifas) y se arma con la misma lógica pura y el mismo HTML que
// el Radar (calculo/reporte-final.js y ui/reporte-final.js): las cifras son las mismas que ve el equipo.
// "Imprimir / PDF" usa la impresión del navegador (los estilos de impresión dejan solo el documento).
import '../estilos/publico-reporte.css';
import { rpcPublica } from '../datos/cliente-publico.js';
import { reporteFinal, entradaPublica } from '../calculo/reporte-final.js';
import { reporteHTML } from '../ui/reporte-final.js';

const ESQUELETO = '<div class="pub-esq" aria-hidden="true"><span></span><span></span><span></span></div>';

/**
 * @param {HTMLElement} el el contenedor (#pubContenido)
 * @param {{token: string}} d
 */
export const pintar = async (el, { token }) => {
  el.innerHTML = ESQUELETO;
  el.setAttribute('aria-busy', 'true');
  let datos;
  try {
    datos = await rpcPublica('reporte_publico', { p_token: token });
  } catch {
    el.removeAttribute('aria-busy');
    el.innerHTML = `<p class="rf-pub-error" role="alert">No pudimos traer el reporte. Puede ser la conexión.</p>
      <button class="pub-btn" type="button" data-rf-reintentar>Reintentar</button>`;
    el.querySelector('[data-rf-reintentar]')?.addEventListener('click', () => { void pintar(el, { token }); });
    return;
  }
  el.removeAttribute('aria-busy');
  if (!datos) {
    el.innerHTML = '<p class="rf-pub-error" role="alert">Este reporte ya no está disponible. Pídele un enlace nuevo a tu contacto en Von Raab.</p>';
    return;
  }
  const r = reporteFinal(entradaPublica(datos));
  el.innerHTML = `<div class="rf-pub-acc"><button class="rf-pub-btn" type="button" data-rf-imprimir>Imprimir / PDF</button></div>
    ${reporteHTML(r, { h: 2 })}`;
  el.querySelector('[data-rf-imprimir]')?.addEventListener('click', () => window.print());
  document.title = `Reporte final · ${r.brief.nombre} · Von Raab`;
};
