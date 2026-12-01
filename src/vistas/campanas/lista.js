// Campañas (vistas/campanas.js): la lista de campañas, con sus filtros y las cifras de cada una.
import { esc, nf, kf, clpk } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { sfx } from '../../ui/sonido.js';
import { irA } from '../../ui/navegacion.js';
import { P, T, estadoCamp, todasCampanas } from '../../app/estado.js';
import { cifrasDeCampana } from '../../calculo/seguimiento.js';
import { FILTROS_LISTA, filtrarLista, estaArchivada } from '../../calculo/campanas.js';
import { pintarCalendarioCamps } from '../alertas.js';
import { abrirCampanaVista } from '../campana.js';

/* ---------- la lista de campañas ---------- */
const EST_LBL = {activa:'Activa', fin:'Finalizada', pool:'Pool de scouting'};
let cpsFiltro = '';
// S40: las cifras de cada campaña salen de lo mismo que su vista tipo Lefty (calculo/seguimiento.js,
// cifrasDeCampana): sus creadores en campana_creadores con el estado que les puso el equipo. El resumen del
// export (influencers, activos) contaba perfiles que no están en la base y no veía los estados a mano.
const cifrasTarjeta = (c, num) => {
  const k = cifrasDeCampana(P, c, T.plan);
  return `${num(nf(k.invitados), k.invitados === 1 ? 'invitado' : 'invitados')}
        ${num(nf(k.publicaron), 'publicaron')}
        ${num(k.piezas != null ? nf(k.piezas) : '—', 'piezas')}
        ${num(k.alcance ? kf(k.alcance) : '—', 'alcance')}
        ${num(k.emv ? clpk(k.emv) : '—', 'EMV')}`;
};
export const pintarCamps = () => {
  const todas = todasCampanas();
  const act = todas.filter(c => estadoCamp(c) === 'activa').length;
  const fin = todas.filter(c => estadoCamp(c) === 'fin').length;
  $('cpsSub').textContent = `${act} ${act===1?'activa':'activas'} · ${fin} ${fin===1?'finalizada':'finalizadas'} · ` +
    `${todas.filter(c => estadoCamp(c)==='pool').length} pools · ${todas.length} en total`;
  // S68: las archivadas solo con el filtro "Archivadas"
  $('cpsFiltros').innerHTML = FILTROS_LISTA
    .map(([v,l]) => `<button class="tag" aria-pressed="${cpsFiltro===v}" data-f="${v}">${l}</button>`).join('');
  $('cpsFiltros').querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    cpsFiltro = b.dataset.f; pintarCamps(); });
  const ver = filtrarLista(todas, cpsFiltro, estadoCamp);
  $('cpsLista').innerHTML = ver.length ? ver.map((c,i) => {
    const e = estadoCamp(c);
    const num = (b,l) => `<div><b>${b}</b><span>${l}</span></div>`;
    return `<div class="cpcard" data-camp="${esc(c.id)}" style="--i:${i}" role="link" tabindex="0">
      <div class="cpizq">
        <span class="cpest ${e}">${EST_LBL[e]}</span>
        ${estaArchivada(c) ? '<span class="cpest archivada">Archivada</span>' : ''}
        ${c.origen === 'radar' ? '<span class="cpest pool">armada en el Radar</span>' : ''}
        <h3>${esc(c.nombre)}</h3>
        <div class="meta">${c.cliente ? esc(c.cliente)+' · ' : ''}${
          c.desde ? esc(c.desde)+' al '+esc(c.hasta||'—') : 'sin periodo declarado'}${
          c.redes ? ' · '+esc(c.redes) : ''}</div>
      </div>
      <div class="cpnums">${c.tipo === 'campana' ? cifrasTarjeta(c, num) : `
        ${num(nf(c.influencers), 'creadores')}
        ${num(c.activos != null ? nf(c.activos) : '—', 'publicaron')}
        ${num(c.piezas ? nf(c.piezas) : '—', 'piezas')}
        ${num(c.impresiones ? kf(c.impresiones) : '—', 'impresiones')}
        ${num(c.emv ? clpk(c.emv) : '—', 'EMV')}`}
      </div></div>`;
  }).join('') : `<div class="vacia">${cpsFiltro === 'archivada' ? 'No hay campañas archivadas. Se archivan desde la vista de cada campaña.'
    : 'No hay campañas con ese filtro.'}</div>`;
  $('cpsLista').querySelectorAll('[data-camp]').forEach(el => el.onclick = () => {
    const c = todas.find(x => x.id === el.dataset.camp);
    // S38: una campaña se abre en su vista tipo Lefty; un pool, en Creadores
    if (c && c.tipo === 'campana') { sfx('nav'); abrirCampanaVista(c.id); return; }
    irA('busca');
  });
  $('pieCamps').innerHTML = PIE_CAMPS +
    '<br>Clic en una campaña abre su vista: los creadores invitados, en qué estado va cada uno y las tareas a mano.';
  pintarCalendarioCamps();   // S32: las pestañas Lista | Calendario
};
const PIE_CAMPS = `<b>Estado.</b> Una campaña está <b>activa</b> si su periodo de tracking
    todavía no terminó, y <b>finalizada</b> si ya pasó. Los <b>pools</b> son exports sin publicaciones:
    listas de candidatos, no campañas ejecutadas.`;
