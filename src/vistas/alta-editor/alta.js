// Alta y editor (vistas/alta-editor.js): agregar un creador a mano. El que llegó por Instagram, por un contacto o por
// scouting de la calle y todavía no está en ninguna planilla. El formulario y su validación; la persona que se arma con
// lo escrito (manAPersona) está en calculo/alta-manual.js. Se guarda en la base del equipo (datos/trabajo.js), a nombre
// de quien la agrega.
import { esc, pf, avisoNumero } from '../../ui/formato.js';
import { guardando } from '../../ui/guardado.js';
import { filasAlta, guardarAltas } from '../../datos/trabajo.js';
import { cabeceraModal } from '../../ui/modal.js';
import { avisarCampo } from '../../ui/aviso-campo.js';
import { prepararCamposNum, leerCampoNum, revisarCampoNum } from '../../ui/campos-num.js';
import { $ } from '../../ui/dom.js';
import { RED } from '../../ui/redes.js';
import { sfx } from '../../ui/sonido.js';
import { normU0 } from '../../calculo/personas.js';
import { erDesdePct } from '../../calculo/engagement.js';
import { manAPersona, erGuardable } from '../../calculo/alta-manual.js';
import { P, F, prepararPersona, agregarPersona, quitarPersona } from '../../app/estado.js';
import { registrar } from '../../datos/actividad.js';
import { render, primeraPagina } from '../creadores.js';
import { abrir } from '../ficha.js';
import { abrirModal, cerrarDuelo } from '../duelo.js';
import { PERS_OPC, PERS } from './personalidad.js';

/* ---------------- alta manual ---------------- */
// [campo, rótulo, ejemplo, obligatorio, opciones, tipo de input, data-num]. Los seguidores y la tarifa dicen su tipo
// (data-num, ui/campos-num.js): son de texto y "150.000" es ciento cincuenta mil (paquete alta-y-editor, 2026-11-18).
const MAN_CAMPOS = [
  ['u','Usuario', '@usuario', 1], ['nom','Nombre real','Nombre y apellido'],
  ['red','Red','', 0, ['TIK_TOK','INSTA','YOUTUBE','TWEET']],
  ['seg','Seguidores','12000', 1, null, 'number', 'cantidad'],
  ['er','Engagement %','4,5'],
  ['comuna','Comuna','Las Condes'], ['nicho','Tipo de contenido','Belleza, humor, deporte…'],
  ['telefono','Teléfono','56912345678'], ['email','Email','hola@correo.cl'],
  ['rut','RUT','12.345.678-9'], ['direccion','Dirección','Calle 123, depto 45'],
  ['tarifa','Tarifa base (CLP)','300000', 0, null, 'number', 'monto'],
];
// Bajo el campo de engagement se va mostrando cómo se lee lo escrito ("0.8" → 0,8%), con los
// decimales que se escribieron, para que nadie guarde un 80 % creyendo que puso 0,8 %.
const erLectura = t => {
  const s = String(t ?? '').trim(); if (!s) return '';
  const er = erDesdePct(s);
  if (er == null) return '<b style="color:var(--bad)">no se entiende como porcentaje</b>';
  const dec = (s.split(/[.,]/)[1] || '').replace(/\D/g, '').length;
  return 'se lee como <b>' + pf(er, Math.min(dec, 4)) + '</b>';
};
const ER_NO_SE_ENTIENDE = '<b style="color:var(--bad)">No se entiende el engagement.</b> ' +
  'Escríbelo como porcentaje: 4,5 para 4,5 %.';
export const abrirAlta = () => {
  $('cmpbox').innerHTML = `
    ${cabeceraModal('Agregar creador a mano', `Para el que llegó por Instagram, por un contacto o por scouting de la calle,
        y todavía no está en ninguna planilla. Queda en la base del equipo, a tu nombre: lo ve el
        resto al recargar.`)}
    <div class="nfobody">
      <div class="campos alta">
        ${MAN_CAMPOS.map(([k,l,ph,req,opts,tipo,num]) => `<label>
          <span class="eyebrow">${esc(l)}${req ? ' *' : ''}</span>
          ${opts ? `<select id="ma_${k}">${opts.map(o =>
              `<option value="${o}">${esc(RED[o]||o)}</option>`).join('')}</select>`
            : `<input id="ma_${k}" type="${tipo||'text'}"${num ? ` data-num="${num}"` : ''} placeholder="${esc(ph||'')}"${req ? ' aria-required="true"' : ''}>`}
          ${k === 'er' ? '<em class="edorig" id="maErLee"></em>' : ''}
        </label>`).join('')}
      </div>
      <div style="margin-top:18px">
        <span class="eyebrow" style="display:block;margin-bottom:8px">Personalidad</span>
        <div class="perschips" id="maPers">
          ${PERS_OPC.map(v => `<button type="button" class="pchip2" data-mapers="${esc(v)}" aria-pressed="false">${esc(v)}</button>`).join('')}
        </div>
      </div>
      <p class="nota" id="maAviso" role="alert" style="margin:16px 0 0"></p>
      <div class="fbtns" style="margin-top:16px">
        <button class="pbtn" id="maGuardar">Guardar creador</button>
        <button class="pbtn sec" id="maCancelar">Cancelar</button>
      </div>
    </div>`;
  prepararCamposNum($('cmpbox'));   // los seguidores y la tarifa: de texto con punto de miles
  abrirModal({ foco: $('ma_u') });
  $('maCancelar').onclick = cerrarDuelo;
  $('ma_er').oninput = ev => { $('maErLee').innerHTML = erLectura(ev.target.value); };
  const elegidas = new Set();
  $('maPers').onclick = e => {
    const b = e.target.closest('[data-mapers]'); if (!b) return;
    const v = b.dataset.mapers;
    elegidas.has(v) ? elegidas.delete(v) : elegidas.add(v);
    b.classList.toggle('on', elegidas.has(v)); b.setAttribute('aria-pressed', String(elegidas.has(v))); sfx('tick');
  };
  // 2026-11-17: el error se anuncia (role="alert"), queda en el campo que falla (aria-invalid) y el foco va ahí
  const errorAlta = (html, campo) => avisarCampo({ aviso: $('maAviso'), html, campo, en: $('cmpbox') });
  $('maGuardar').onclick = () => {
    const m = {};
    MAN_CAMPOS.forEach(([k]) => { const e = $('ma_'+k); if (e && e.value.trim()) m[k] = e.value.trim(); });
    if (!m.u || !m.seg) { errorAlta(
      '<b style="color:var(--bad)">Falta el usuario o los seguidores.</b> Son los dos mínimos para que la plantilla tenga sentido.',
      $(m.u ? 'ma_seg' : 'ma_u')); return; }
    // Los seguidores y la tarifa se leen con su tipo (leerCampoNum): "150.000" es ciento cincuenta mil, y lo que no
    // se entiende (o unos seguidores en cero) no se guarda. Va ya leído a manAPersona.
    for (const [k, minimo] of [['seg', 1], ['tarifa', 0]]) {
      if (!m[k]) continue;
      const el = $('ma_' + k), v = leerCampoNum(el);
      if (!(v >= minimo)) {
        revisarCampoNum(el);
        errorAlta(`<b style="color:var(--bad)">${k === 'seg' ? 'Los seguidores no se entienden.' : 'La tarifa no se entiende.'}</b> ` +
          esc(avisoNumero(el.value, el.dataset.num) || 'Tienen que ser más que cero.'), el);
        return;
      }
      m[k] = String(v);
    }
    if (m.er && erDesdePct(m.er) == null) { errorAlta(ER_NO_SE_ENTIENDE, $('ma_er')); return; }
    if (m.er) m.er = erGuardable(m.er);
    const u = m.u.replace(/^@/,'');
    // Se compara normalizado (igual que la fusión) y contra todas las redes: "Foo" ya está si
    // la base tiene "foo", y también si ese usuario solo aparece en otra de sus cuentas.
    const nu = normU0(u);
    if (P.some(p => normU0(p.u) === nu || (p.cuentas || []).some(c => normU0(c.u) === nu))) {
      errorAlta(`<b style="color:var(--bad)">Ya existe <i>${esc(u)}</i> en la base.</b> Búscalo en Creadores y complétalo ahí.`,
        $('ma_u')); return; }
    // Las filas salen antes de preparar a la persona (prepararPersona le suma derivados que no se guardan).
    const p = manAPersona(m);
    const filas = filasAlta(p);
    if (elegidas.size) { filas.persona.personalidad = [...elegidas]; PERS[p.id] = [...elegidas]; }
    agregarPersona(prepararPersona(p));
    // Entra al tiro y se guarda en la base. Si no se puede, sale de la lista y el indicador dice por qué.
    guardando(guardarAltas([filas]), 'el alta de ' + u).then(r => {
      if (r.ok) return;
      quitarPersona(p); delete PERS[p.id]; render();
    });
    registrar('alta', {persona_id: p.id});
    cerrarDuelo(); sfx('listo');
    F.q = u; $('q').value = u; primeraPagina(); render();
    setTimeout(() => abrir(p.id), 260);
  };
};
