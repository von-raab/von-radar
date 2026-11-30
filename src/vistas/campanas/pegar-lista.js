// Crear campaña (vistas/campanas.js): pegar una lista de cuentas en el paso 2 (S37). Los encontrados entran de una
// vez, los ambiguos se preguntan y los que no están se pueden agregar a mano.
import { esc, kf } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { RED } from '../../ui/redes.js';
import { sfx } from '../../ui/sonido.js';
import { resolverHandles } from '../../calculo/handles.js';
import { P, PID } from '../../app/estado.js';
import { abrirAlta } from '../alta-editor.js';
import { SEL, agregarInvitado, pintarSug, pintarSel, olvidarDestacado } from './invitados.js';

/* ---------- pegar una lista de cuentas (S37, B) ----------
   Lo pegado se resuelve contra la base (calculo/handles.js): los encontrados entran de una vez, los
   ambiguos se preguntan con sus candidatas y los que no están quedan con "Agregar a mano", que abre
   el alta de siempre con el usuario puesto; si se guarda, la persona nueva entra a la campaña. */
const personaTxt = p => `${esc(p.u)}${p.nom ? ` · ${esc(p.nom)}` : ''} · ${p.cuentas.map(c => RED[c.red] || c.red).join(' + ')} · ${kf(p.seg)} seg`;
const filaNo = (handle, red) => `<div class="pegaq no" data-h="${esc(handle)}"><span class="ph"><b>@${esc(handle)}</b> no está en la base.</span>
  <button type="button" class="pbtn sec chico" data-alta="${esc(handle)}" data-red="${esc(red || '')}">Agregar a mano</button></div>`;
const pintarPegaRes = (r, nuevos, yaEstaban) => {
  const partes = [];
  if (nuevos) partes.push(`<b>${nuevos}</b> ${nuevos === 1 ? 'entró' : 'entraron'} a la campaña`);
  if (yaEstaban) partes.push(`${yaEstaban} ya ${yaEstaban === 1 ? 'estaba' : 'estaban'}`);
  if (r.ambiguos.length) partes.push(`${r.ambiguos.length} por confirmar`);
  if (r.no.length) partes.push(`${r.no.length} no ${r.no.length === 1 ? 'está' : 'están'} en la base`);
  if (r.cortos.length) partes.push(`${r.cortos.length} ${r.cortos.length === 1 ? 'link corto' : 'links cortos'} sin usuario`);
  if (r.sinPerfil.length) partes.push(`${r.sinPerfil.length} ${r.sinPerfil.length === 1 ? 'link' : 'links'} que no ${r.sinPerfil.length === 1 ? 'es' : 'son'} de un perfil`);
  $('pegaRes').innerHTML = `<p class="pegasum">${r.total
    ? `De ${r.total} ${r.total === 1 ? 'cuenta' : 'cuentas'}: ${partes.join(' · ')}.`
    : 'No se entendió ninguna cuenta en lo pegado: una por línea, coma o espacio, con o sin @.'}</p>
    ${r.ambiguos.map(a => `<div class="pegaq amb" data-h="${esc(a.handle)}">
      <span class="ph"><b>@${esc(a.handle)}</b> puede ser más de una persona. ¿Cuál es?</span>
      <div class="cands">${a.candidatos.map(p => `<button type="button" class="tag" data-cand="${esc(p.id)}">${personaTxt(p)}</button>`).join('')}
        <button type="button" class="tag" data-ninguna="${esc(a.handle)}" data-red="${esc(a.red || '')}">Ninguna de estas</button></div></div>`).join('')}
    ${r.no.map(n => filaNo(n.handle, n.red)).join('')}
    ${r.cortos.map(c => `<div class="pegaq corto"><span class="ph"><b>${esc(c.crudo)}</b>: ese link corto no trae el usuario.
      Ábrelo y pega el link del perfil, o escribe el @.</span></div>`).join('')}
    ${r.sinPerfil.map(c => `<div class="pegaq sinperfil"><span class="ph"><b>${esc(c.crudo)}</b>: ese link no es de un perfil.
      Pega el link del perfil o escribe el @.</span></div>`).join('')}`;
};
export const pegarHandles = () => {
  const texto = $('pegaIn').value;
  if (!texto.trim()) { $('pegaIn').focus(); return; }
  const r = resolverHandles(texto, P);
  let nuevos = 0, yaEstaban = 0;
  r.encontrados.forEach(e => { if (SEL.has(e.persona.id)) yaEstaban++; else if (agregarInvitado(e.persona.id, null, false)) nuevos++; });
  olvidarDestacado();   // entraron varios: no se destaca uno
  $('pegaIn').value = '';
  pintarPegaRes(r, nuevos, yaEstaban);
  pintarSug(); pintarSel();
  if (!nuevos) sfx('nada');
};
// "Agregar a mano": el alta de vistas/alta-editor.js con el usuario (y la red, si venía de un link) ya
// puestos. Al guardar, el alta de siempre deja a la persona en PID: si está, entra a la campaña y la fila
// de "no está" se da por resuelta. Si el alta no pasó (faltaban datos), sigue abierta y no pasa nada.
const altaDesdeHandle = (handle, red, fila) => {
  abrirAlta();
  if ($('ma_u')) $('ma_u').value = handle;
  if (red && $('ma_red')) $('ma_red').value = red;
  const guardar = $('maGuardar'), original = guardar.onclick;
  guardar.onclick = ev => {
    const id = 'man:' + ($('ma_u')?.value || '').replace(/^@/, '').trim();
    original?.call(guardar, ev);
    if (!PID.has(id)) return;
    agregarInvitado(id);
    if (fila?.isConnected) fila.outerHTML = `<p class="pegaok">@${esc(handle)} se agregó a mano y entró a la campaña.</p>`;
  };
};
export const clicEnPegaRes = e => {
  const cand = e.target.closest('[data-cand]');
  if (cand) {
    const fila = cand.closest('.pegaq'), p = PID.get(cand.dataset.cand);
    agregarInvitado(cand.dataset.cand);
    if (p) fila.outerHTML = `<p class="pegaok">@${esc(fila.dataset.h)} entró como <b>${esc(p.u)}</b>.</p>`;
    return;
  }
  const ninguna = e.target.closest('[data-ninguna]');
  if (ninguna) { ninguna.closest('.pegaq').outerHTML = filaNo(ninguna.dataset.ninguna, ninguna.dataset.red); return; }
  const alta = e.target.closest('[data-alta]');
  if (alta) altaDesdeHandle(alta.dataset.alta, alta.dataset.red, alta.closest('.pegaq'));
};
