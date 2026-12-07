// Scouting (vistas/scouting.js): la propuesta para el cliente. "Ver la propuesta" (la vista imprimible, una hoja por
// creador, que se imprime o se guarda como PDF) y "Copiar para PPT" (el mismo contenido como texto).
import { esc, urlSegura, nf, kf, p0, clp, clpk, erCopia } from '../../ui/formato.js';
import { imgFoto } from '../../ui/fotos.js';
import { $ } from '../../ui/dom.js';
import { RED } from '../../ui/redes.js';
import { sfx } from '../../ui/sonido.js';
import { TRAMO_LBL } from '../../calculo/personas.js';
import { erParaCliente } from '../../calculo/engagement.js';
import { CFG } from '../../app/estado.js';
import { referenciaDe } from '../referencia.js';
import { persDe } from '../alta-editor.js';
import { abrirCapa, cerrarCapa } from '../../ui/capa.js';
import { scAlcance, scEmv, scTotales } from './brief.js';

export const scTexto = () => {
  const { B2, ps, alc, emv } = scTotales();
  return [`PROPUESTA DE INFLUENCERS — ${B2.cli || 'cliente'}${B2.camp ? ' · '+B2.camp : ''}`,
    `${ps.length} creadores · ${kf(alc)} de alcance esperado · ${clp(emv)} de EMV esperado`,
    `Von-Raab · ${new Date().toLocaleDateString('es-CL')}`, '',
    ...ps.map((p,i) => [
      `${i+1}. @${p.u}${p.nom ? ' — '+p.nom : ''}`,
      `   ${TRAMO_LBL[p.tramo]} · ${nf(p.seg)} seguidores · ${p.redes.map(r=>RED[r]).join(' + ')}`,
      // mejoras (er-imposible-a-revisar): la propuesta va al cliente, así que un engagement imposible es «—», sin marca
      `   Engagement ${erCopia(p.er)}${p.er_decl && erParaCliente(p.er) != null ? ' (declarado)' : ''}${p.muj != null ? ' · '+p0(p.muj)+' mujeres' : ''}${p.comuna ? ' · '+p.comuna : ''}`,
      `   Alcance esperado ${kf(scAlcance(p)*B2.pz)} · EMV esperado ${clp(scEmv(p, B2.pz))}`,
      p.contacto?.nicho ? `   Contenido: ${p.contacto.nicho}` : '',
      persDe(p.id).length ? `   Personalidad: ${persDe(p.id).join(', ')}` : '',
      p.cuentas.filter(c=>c.link).map(c=>'   '+c.link).join('\n'),
    ].filter(Boolean).join('\n')),
    // 2026-11-18: de dónde sale la referencia de alcance de estos creadores, dicho para el cliente
    '', `${referenciaDe(ps, { paraCliente: true })} EMV: ${clp(CFG.emv_imp)} por impresión.`,
  ].join('\n');
};
export const scVerPropuesta = () => {
  const { B2, ps, alc, emv } = scTotales();
  if (!ps.length) { $('scNota').innerHTML = '<b>Primero arma la lista.</b>'; return; }
  $('propBox').innerHTML = `
    <div class="propbarra">
      <button class="pbtn" id="propImp">Imprimir o guardar como PDF</button>
      <button class="pbtn sec" id="propX">Volver</button>
    </div>
    <div class="prop">
      <div class="prophoja portada">
        <div class="propmarca"><span class="vr">VR</span><span>Von-Raab</span></div>
        <h1>Propuesta de influencers</h1>
        <p class="cli">${esc(B2.cli || 'Cliente')}${B2.camp ? ' · '+esc(B2.camp) : ''}</p>
        <div class="proptot">
          <div><b>${nf(ps.length)}</b><span>creadores</span></div>
          <div><b>${kf(ps.reduce((a,p)=>a+(p.seg||0),0))}</b><span>seguidores sumados</span></div>
          <div><b>${kf(alc)}</b><span>alcance esperado</span></div>
          <div><b>${clpk(emv)}</b><span>EMV esperado</span></div>
        </div>
        <p class="propnota">${esc(referenciaDe(ps, { paraCliente: true }))} EMV: ${clp(CFG.emv_imp)} por
          impresión.
          ${B2.pz} ${B2.pz===1?'pieza':'piezas'} por creador.</p>
        <p class="propfecha">${new Date().toLocaleDateString('es-CL',{day:'numeric',month:'long',year:'numeric'})}</p>
      </div>
      ${ps.map((p,i) => `<div class="prophoja">
        <div class="propcab"><span class="pn">${i+1}</span>
          <div><h2>@${esc(p.u)}</h2>
            ${p.nom ? `<p class="real">${esc(p.nom)}</p>` : ''}</div>
          <span class="trchip ${p.tier}">${esc(TRAMO_LBL[p.tramo]||'')}</span></div>
        <div class="propcuerpo">
          <div class="propfoto">${p.foto ? imgFoto(p)
            : `<span class="ini">${esc(p.ini)}</span>`}</div>
          <div class="propdatos">
            <div class="pd"><b>${nf(p.seg)}</b><span>seguidores</span></div>
            <div class="pd"><b>${erCopia(p.er)}${p.er_decl && erParaCliente(p.er) != null ? '*' : ''}</b><span>engagement</span></div>
            <div class="pd"><b>${p.muj != null ? p0(p.muj) : '—'}</b><span>mujeres</span></div>
            <div class="pd"><b>${p.edad_top ? esc(p.edad_top) : '—'}</b><span>edad principal</span></div>
            <div class="pd"><b>${kf(scAlcance(p)*B2.pz)}</b><span>alcance esperado</span></div>
            <div class="pd"><b>${clpk(scEmv(p, B2.pz))}</b><span>EMV esperado</span></div>
          </div>
        </div>
        <div class="propetq">
          ${p.redes.map(r => `<span class="e">${esc(RED[r]||r)}</span>`).join('')}
          ${p.comuna ? `<span class="e">${esc(p.comuna)}</span>` : ''}
          ${p.contacto?.nicho ? `<span class="e">${esc(p.contacto.nicho)}</span>` : ''}
          ${persDe(p.id).map(x => `<span class="e">${esc(x)}</span>`).join('')}
          ${p.activado ? '<span class="e g">ya trabajó con nosotros</span>' : ''}
        </div>
        ${(p.marcas||[]).length ? `<p class="propmarcas"><b>Ya publicó con:</b>
          ${p.marcas.slice(0,8).map(m => esc(m.marca)).join(' · ')}</p>` : ''}
        <p class="proplinks">${p.cuentas.filter(c=>c.link)
          .map(c => `<a href="${esc(urlSegura(c.link))}">${esc(c.link)}</a>`).join('<br>')}</p>
      </div>`).join('')}
    </div>`;
  $('propw').classList.add('on'); sfx('abrir');
  // 2026-11-17: capa modal (ui/capa.js): el foco entra al título, Tab no sale y "Volver" o Escape (S40) devuelven el
  // foco a "Ver la propuesta"
  abrirCapa($('propw'), { cerrar: cerrarPropuesta });
  $('propX').onclick = cerrarPropuesta;
  $('propImp').onclick = () => window.print();
};
const cerrarPropuesta = () => { $('propw').classList.remove('on'); sfx('cerrar'); cerrarCapa($('propw')); };
