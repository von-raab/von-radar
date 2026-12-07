// Comparar: el duelo.
// La mecánica, en tres pasos: (1) en la búsqueda, cada plantilla trae un chip "⇄ comparar";
// (2) al marcar el primero aparece el dock de abajo con el botón amarillo; (3) con dos o tres
// marcados se abre el duelo, una fila por medida real y un borde amarillo en quien gana.
// El veredicto NO usa un puntaje inventado: cuenta cuántos indicadores POR SEGUIDOR gana cada
// uno. El tamaño se muestra como contexto, porque tener más seguidores no es rendir mejor.
// El modal (#cmpw) es también el del alta, el editor, las noticias, exportar y las propuestas
// guardadas: abrirModal lo abre y cerrarDuelo lo cierra para todos.
import { esc, nf, kf, pf, p0, clp, clpk } from '../ui/formato.js';
import { leerCampoNum, prepararCamposNum, revisarCampoNum } from '../ui/campos-num.js';
import { cabeceraModal } from '../ui/modal.js';
import { $ } from '../ui/dom.js';
import { RED } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { abrirCapa, cerrarCapa } from '../ui/capa.js';
import { TRAMO_LBL } from '../calculo/personas.js';
import { CFG, PID, fitER, erEsperado, alcEsp } from '../app/estado.js';
import { referenciaDe } from './referencia.js';
import { registrar } from '../datos/actividad.js';

export let CMP = [];
const CMP_MAX = 3;
const CMP_COSTO = {};

// S107 (P14): el nombre del chip es fijo, "Comparar @usuario", y el estado va en aria-pressed: antes eran 50 "comparar"
// sin el creador, que pasaban a "elegido". Revisión v5.1: el texto a la vista también queda fijo, "comparar" (WCAG
// 2.5.3: lo que se ve está en el nombre, y "clic comparar" por voz sirve siempre); elegido, lo dicen el estilo .on y la ✓.
const cmpTexto = on => (on ? '<span aria-hidden="true">✓</span> comparar' : 'comparar');
export function cmpChip(p) {
  const on = CMP.includes(p.id);
  return `<button type="button" class="cmpchip${on ? ' on' : ''}" data-accion="comparar" data-cmp="${esc(p.id)}"
    aria-label="Comparar @${esc(p.u || p.id)}" aria-pressed="${on}"
    title="${on ? 'Quitar de la comparación' : 'Agregar a la comparación'}">${cmpTexto(on)}</button>`;
}
const cmpPintar = () => {
  document.querySelectorAll('.cmpchip[data-cmp]').forEach(b => {
    const on = CMP.includes(b.dataset.cmp);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Quitar de la comparación' : 'Agregar a la comparación';
    b.innerHTML = cmpTexto(on);
  });
  const n = CMP.length;
  $('bCmpN').textContent = n;
  $('bCmp').classList.toggle('listo', n >= 2);
  $('cmpdock').classList.toggle('on', n > 0);
  // UX-4 (S117): la barra se esconde (visibility:hidden) y no se puede quedar con el foco: vuelve a "Comparar"
  if (!n && $('cmpdock').contains?.(document.activeElement)) $('bCmp').focus({ preventScroll: true });
  $('cmpsel').innerHTML = CMP.map(id => { const p = PID.get(id);
    return `<span class="pill"><b>${esc(p ? (p.u || p.id) : id)}</b>
      <button type="button" data-accion="quitar-comparar" data-cmpq="${esc(id)}"
        aria-label="Quitar @${esc(p ? (p.u || p.id) : id)} de la comparación">✕</button></span>`; }).join('');
  $('cmpGo').disabled = n < 2;
  $('cmpHint').innerHTML = n < 2
    ? 'Marca <b>otro</b> creador con su chip ⇄ para verlos frente a frente'
    : `${n} perfiles listos${n < CMP_MAX ? ' · puedes sumar uno más' : ''}`;
  const fb = $('fcmp');
  if (fb) { const on = CMP.includes(fb.dataset.id);
    fb.textContent = on ? 'Quitar de la comparación' : 'Comparar con otro'; }
};
export const cmpToggle = id => {
  const i = CMP.indexOf(id);
  if (i >= 0) { CMP.splice(i,1); sfx('menos'); }
  else { if (CMP.length >= CMP_MAX) CMP.shift(); CMP.push(id); sfx('mas'); }
  cmpPintar();
};

// ---- las filas del duelo: cada una es una medida real de la base
const cmpFilas = ps => {
  const costos = ps.map(p => +CMP_COSTO[p.id] || 0);
  const f = fitER();
  const filas = [];
  const fila = (lab, nota, val, fmt, dir, grupo) => filas.push({lab, nota, val, fmt, dir, grupo});

  fila('Seguidores entre todas sus redes', 'tamaño: contexto, no rendimiento',
    p => p.seg, kf, null, 'ctx');
  fila('Engagement rate ponderado', 'likes + comentarios sobre alcance, ponderado por seguidores',
    p => p.erOk === false ? null : p.er, v => pf(v,2), 'alto', 'rend');
  if (f) fila('Rinde vs lo esperado para su tamaño',
    `su engagement dividido por el que anticipa la base para ese tamaño (r² ${pf(f.r2,0)})`,
    p => { const e = erEsperado(p);
      return (e && p.er && p.erOk !== false) ? p.er/e : null; },
    v => '×' + v.toLocaleString('es-CL',{maximumFractionDigits:2}), 'alto', 'rend');
  fila('Likes por cada 1.000 seguidores', 'promedio por publicación, normalizado por tamaño',
    p => (p.likes && p.seg) ? p.likes/p.seg*1000 : null, v => nf(v), 'alto', 'rend');
  fila('Comentarios por cada 1.000 seguidores', 'conversación, que cuesta más que un like',
    p => (p.coms && p.seg) ? p.coms/p.seg*1000 : null,
    v => v.toLocaleString('es-CL',{maximumFractionDigits:1}), 'alto', 'rend');
  fila('Alcance esperado por pieza',
    'seguidores de cada red × el alcance por pieza de su tamaño',
    alcEsp, kf, 'alto', 'ctx');
  fila('Alcance esperado por cada 1.000 seguidores', 'acá se ve si su mezcla de redes es eficiente',
    p => { const a = alcEsp(p); return (a && p.seg) ? a/p.seg*1000 : null; }, kf, 'alto', 'rend');
  fila('EMV esperado por pieza', `alcance esperado × ${clp(CFG.emv_imp)} de EMV por impresión`,
    p => { const a = alcEsp(p); return a ? a*CFG.emv_imp : null; }, clpk, 'alto', 'ctx');
  if (costos.some(c => c > 0)) {
    fila('Costo por cada 1.000 impresiones', 'lo que pagarías por mil impresiones esperadas · gana el más barato',
      (p,i) => { const a = alcEsp(p); return (a && costos[i] > 0) ? costos[i]/a*1000 : null; },
      clp, 'bajo', 'rend');
    fila('Retorno esperado sobre lo pagado', 'EMV esperado dividido por el costo que escribiste',
      (p,i) => { const a = alcEsp(p); return (a && costos[i] > 0) ? a*CFG.emv_imp/costos[i] : null; },
      v => '×' + v.toLocaleString('es-CL',{maximumFractionDigits:2}), 'alto', 'rend');
  }
  fila('Campañas con nosotros', 'historial real de nuestras campañas', p => p.n_camp || null,
    nf, 'alto', 'ctx');
  fila('EMV real generado', 'medido, no proyectado', p => p.emv_hist || null, clpk, 'alto', 'ctx');
  fila('EMV real por seguidor', 'solo aparece si ya trabajó con nosotros',
    p => (p.emv_hist && p.seg) ? p.emv_hist/p.seg : null, clp, 'alto', 'rend');
  fila('Audiencia femenina', 'no hay ganador: depende del brief', p => p.muj, p0, null, 'ctx');
  fila('Audiencia en Chile', 'no hay ganador: depende del brief', p => p.chl, p0, null, 'ctx');
  fila('Marcas con las que ya publicó', 'sirve para detectar conflicto de categoría',
    p => p.marcas ? p.marcas.length : null, nf, null, 'ctx');

  // ganador por fila + brecha contra el segundo
  const wins = ps.map(() => 0), winsRend = ps.map(() => 0);
  filas.forEach(fi => {
    fi.vs = ps.map((p,i) => { const v = fi.val(p,i);
      return (v == null || !isFinite(v)) ? null : v; });
    const hay = fi.vs.filter(v => v != null);
    fi.gan = -1;
    if (!fi.dir || hay.length < 2) return;
    const best = fi.dir === 'alto' ? Math.max(...hay) : Math.min(...hay);
    if (fi.vs.filter(v => v === best).length > 1) return;      // empate: nadie gana
    fi.gan = fi.vs.indexOf(best);
    const resto = hay.filter(v => v !== best);
    const seg2 = fi.dir === 'alto' ? Math.max(...resto) : Math.min(...resto);
    fi.brecha = (fi.dir === 'alto' ? best/seg2 : seg2/best);
    wins[fi.gan]++; if (fi.grupo === 'rend') winsRend[fi.gan]++;
  });
  return {filas, wins, winsRend, costos};
};

// "ana", "ana y beto", "ana, beto y caro"
const yLista = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1];
// "los dos", "los tres"… (el duelo es de dos o tres: CMP_MAX)
const losK = k => 'los ' + (['', 'uno', 'dos', 'tres', 'cuatro'][k] || String(k));
const mayus = t => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * El veredicto del duelo, en palabras. Pura: recibe lo que cmpFilas ya contó, sin DOM ni estado (duelo.test.js).
 * Auditoría 2026-11-17: dice "los dos" o "los tres" según cuántos son; sin indicadores de rendimiento con dato no
 * inventa un empate; y el "×N más alcance por cada mil seguidores" sale solo cuando de verdad es más.
 * @param {{nombres: string[], wins: number[], winsRend: number[], totRend: number, segs: number[],
 *   alc: (number | null)[]}} o alc: alcance esperado por cada mil seguidores de cada uno
 * @returns {{mejor: number, titulo: string, html: string}} título ya escapado; mejor es -1 si nadie gana
 */
export const veredictoDuelo = ({ nombres, wins, winsRend, totRend, segs, alc }) => {
  const k = nombres.length, u = nombres.map(n => esc(n || '—'));
  if (!totRend) return { mejor: -1, titulo: 'Sin indicadores para decidir',
    html: `<p>No hay indicadores de rendimiento con dato para comparar. Mira las filas de contexto y decide
      por audiencia, por ciudad o por precio.</p>` };
  const maxR = Math.max(...winsRend);
  const empatados = winsRend.map((v, i) => v === maxR ? i : -1).filter(i => i >= 0);
  if (empatados.length > 1) {
    const quienes = empatados.length === k ? mayus(losK(k)) : yLista(empatados.map(i => `<b>${u[i]}</b>`));
    return { mejor: -1, titulo: 'Empate técnico',
      html: `<p>Empate en ${maxR} de ${totRend} indicadores de rendimiento. ${quienes} rinden
        parecido para su tamaño: decide por audiencia, por ciudad o por precio.</p>` };
  }
  const mejor = empatados[0];
  const mayor = segs.indexOf(Math.max(...segs));
  let html = `<p><b>${u[mejor]}</b> gana en <b>${winsRend[mejor]} de ${totRend}</b> indicadores de
      rendimiento (los que están normalizados por seguidor), y en ${wins[mejor]} de todos los
      comparados.</p>`;
  const vecesSeg = (segs[mayor] > 0 && segs[mejor] > 0) ? segs[mayor]/segs[mejor] : 1;
  if (mejor !== mayor && vecesSeg < 1.15) {
    const ambos = k === 2 ? 'Los dos son' : `<b>${u[mejor]}</b> y <b>${u[mayor]}</b> son`;
    html += `<p>${ambos} casi del mismo tamaño (${kf(segs[mejor])} contra
        ${kf(segs[mayor])} seguidores), así que la diferencia es puro rendimiento.</p>`;
  } else if (mejor !== mayor && segs[mayor] > 0 && segs[mejor] > 0) {
    const extra = (alc[mejor] && alc[mayor]) ? alc[mejor]/alc[mayor] : null;
    // solo si es más: "×0,82 más alcance" era menos, y "×1 más" no dice nada
    const masAlc = extra && Math.round(extra * 100) > 100;
    html += `<p><b>Y acá está el punto:</b> ${u[mayor]} tiene
        ×${vecesSeg.toLocaleString('es-CL',{maximumFractionDigits:1})} más seguidores, pero
        ${u[mejor]} rinde mejor por seguidor${masAlc ? ` —entrega
        ×${extra.toLocaleString('es-CL',{maximumFractionDigits:2})} más alcance por cada mil
        seguidores—` : ''}. Si el presupuesto es fijo, el tamaño no es lo que decide.</p>`;
  } else if (mejor === mayor) {
    html += `<p>Además es el más grande de ${losK(k)}, así que en este caso tamaño y rendimiento
        apuntan al mismo lado: no hay que elegir.</p>`;
  }
  return { mejor, titulo: 'Rinde mejor: ' + u[mejor], html };
};

const cmpCuerpo = () => {
  const ps = CMP.map(id => PID.get(id)).filter(Boolean);
  if (ps.length < 2) return '<p class="nota">Marca al menos dos creadores.</p>';
  const {filas, wins, winsRend, costos} = cmpFilas(ps);
  const k = ps.length;
  const totRend = filas.filter(fi => fi.grupo === 'rend' && fi.gan >= 0).length;
  const segs = ps.map(p => p.seg || 0);
  const alc = ps.map(p => { const a = alcEsp(p); return (a && p.seg) ? a/p.seg*1000 : null; });

  // ---- el veredicto, en palabras
  const v = veredictoDuelo({ nombres: ps.map(p => p.u), wins, winsRend, totRend, segs, alc });
  const mejor = v.mejor;
  let ver = v.html;
  const sinPiezas = ps.filter(p => !p.n_camp).map(p => p.u);
  const dudoso = ps.filter(p => p.er != null && p.erOk === false).map(p => p.u);
  let aviso = [];
  if (sinPiezas.length) aviso.push(`${yLista(sinPiezas.map(esc))} todavía no
    ${sinPiezas.length > 1 ? 'tienen' : 'tiene'} piezas medidas con nosotros: su alcance y su EMV
    son proyección con el benchmark de la agencia, no medición`);
  if (dudoso.length) aviso.push(`el engagement de ${yLista(dudoso.map(esc))} está sobre el tope
    confiable (${pf(CFG.er_tope,0)}) y queda fuera de la comparación`);
  if (!costos.some(c => c > 0)) aviso.push(`escribe lo que costaría cada uno arriba y aparecen dos
    filas más: costo por mil impresiones y retorno esperado`);
  if (aviso.length) ver += `<p style="font-size:12.5px">Con cuidado: ${aviso.join('; ')}.</p>`;

  const cab = ps.map((p,i) => `<div class="dhcel${i === mejor ? ' mejor' : ''}">
    <h5>${esc(p.u || '—')}</h5>
    <div class="s">${esc(TRAMO_LBL[p.tramo] || '')} · ${kf(p.seg)} seguidores ·
      ${p.cuentas.map(c => esc(RED[c.red] || c.red)).join(' + ')}</div>
    <div class="s" style="margin-top:7px">Costo por pieza (CLP)</div>
    <input type="number" data-num="monto" min="0" step="10000" data-cmpc="${esc(p.id)}"
      value="${costos[i] || ''}" placeholder="escribe lo que te cobraría"
      aria-label="Costo por pieza de ${esc(p.u || '')}" style="margin-top:3px">
  </div>`).join('');

  const cuerpo = filas.map(fi => `<div class="dfila">
    <div class="dlab">${esc(fi.lab)}${fi.nota ? `<em>${esc(fi.nota)}</em>` : ''}</div>
    <div class="dcols" style="--k:${k}">
      ${fi.vs.map((v,i) => `<div class="dcel${fi.gan === i ? ' gana' : ''}${v == null ? ' vacio' : ''}"
        style="animation-delay:${i*40}ms">
        <b>${v == null ? '—' : esc(fi.fmt(v))}</b>
        ${fi.gan === i ? `<span class="g">gana${fi.brecha && isFinite(fi.brecha) && fi.brecha > 1.02
            ? ' ×' + fi.brecha.toLocaleString('es-CL',{maximumFractionDigits:fi.brecha < 10 ? 2 : 0}) : ''}</span>`
          : v == null ? '<span style="font-size:11.5px;color:var(--ink3)">sin dato</span>' : ''}
      </div>`).join('')}
    </div></div>`).join('');

  return `<div class="dhead" style="--k:${k}">${cab}</div>
    <div class="veredicto"><h4>${v.titulo}</h4>
      ${ver}</div>
    <div class="duelo">${cuerpo}</div>
    <p class="nota" style="margin:18px 0 0">
      <b>Cómo se decide.</b> No hay puntaje inventado: cada fila es una medida real de la base y
      gana quien tiene el mejor número. El veredicto cuenta solo las filas <b>normalizadas por
      seguidor</b>, porque un creador con diez veces más audiencia gana casi cualquier total
      absoluto sin rendir mejor. ${esc(referenciaDe(ps))}</p>`;
};
const cmpRedibujar = () => { const c = $('cmpbody'); if (c) { c.innerHTML = cmpCuerpo(); prepararCamposNum(c); } };
export const abrirDuelo = () => {
  if (CMP.length < 2) { cmpPintar(); sfx('nada'); return; }
  registrar('duelo', {personas: CMP.slice(0, 10)});
  $('cmpbox').innerHTML = `
    ${cabeceraModal('El duelo', `Fila por fila, con los números reales de la base. Gana quien tiene el mejor
        dato; el veredicto se decide con los indicadores por seguidor.`)}
    <div class="nfobody" id="cmpbody">${cmpCuerpo()}</div>`;
  prepararCamposNum($('cmpbody'));   // el costo: de texto con punto de miles (revisión 2026-11-16, #6)
  abrirModal();
};
/**
 * Abre el modal general (#cmpw) con lo que ya se pintó en #cmpbox. Desde el 2026-11-17 es una capa modal (ui/capa.js):
 * El foco entra (a `foco`, el primer campo de un formulario, o al título), Tab no sale, Escape lo cierra y el foco
 * vuelve al botón que lo abrió. La ✕ de cabeceraModal (#cmpX), si está, lo cierra.
 * @param {{foco?: HTMLElement | null}} [o]
 */
export const abrirModal = ({ foco = null } = {}) => {
  $('cmpw').classList.add('on'); sfx('abrir');
  const x = $('cmpX'); if (x) x.onclick = cerrarDuelo;
  abrirCapa($('cmpw'), { dialogo: $('cmpbox'), cerrar: cerrarDuelo, foco });
};
export const cerrarDuelo = () => { $('cmpw').classList.remove('on'); sfx('cerrar'); cerrarCapa($('cmpw')); };

// El dock, el modal y sus botones. main.js lo monta al arrancar.
export const montarDuelo = () => {
  $('cmpw').addEventListener('click', e => { if (e.target.id === 'cmpw') cerrarDuelo(); });
  $('cmpw').addEventListener('change', e => {
    const i = e.target.closest('input[data-cmpc]');
    if (!i) return;
    if (!revisarCampoNum(i)) return;   // lo que no es un número se dice en el campo y no se redibuja
    CMP_COSTO[i.dataset.cmpc] = leerCampoNum(i) || 0;
    cmpRedibujar(); sfx('tick');
  });
  // Escape lo cierra desde ui/capa.js (abrirModal le pasa cerrarDuelo)
  $('bCmp').onclick = () => {
    if (CMP.length >= 2) abrirDuelo();
    else { $('cmpdock').classList.add('on');
      $('cmpHint').innerHTML = CMP.length
        ? 'Marca <b>otro</b> creador con su chip ⇄ y se abre el duelo'
        : 'Marca <b>dos</b> creadores con el chip ⇄ de su plantilla';
      sfx('click'); }
  };
  $('cmpGo').onclick = abrirDuelo;
  $('cmpClr').onclick = () => { CMP = []; cmpPintar(); sfx('menos'); };
  acciones({
    // el chip "⇄ comparar" de cada plantilla
    comparar: (el, e) => { e.stopPropagation(); cmpToggle(el.dataset.cmp); },
    // la ✕ de cada elegido en el dock
    'quitar-comparar': (el, e) => { e.stopPropagation(); cmpToggle(el.dataset.cmpq);
      if (CMP.length < 2) cerrarDuelo(); else cmpRedibujar(); },
  });
};
