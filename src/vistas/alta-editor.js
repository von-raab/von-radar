// Lo que pone el equipo a mano: la personalidad de cada creador, el alta de un creador que no está
// en ninguna planilla y el editor de la plantilla. Desde S19 todo se guarda en la base del equipo
// (datos/trabajo.js), firmado con quién lo hizo y cuándo: lo ve el resto al recargar.
// Desde S35, en B: la ficha deja agregar una etiqueta propia de personalidad, y el editor cambia
// "Usuario que se muestra" por la lista de redes (crea o corrige `cuentas`) y ya no edita los
// seguidores ni el engagement (los trae el importador; lo editado antes se conserva).
import { esc, pf, avisoNumero } from '../ui/formato.js';
import { guardando, guardadosPendientes } from '../ui/guardado.js';
import { filasAlta, guardarAltas, guardarEdiciones, leerEdiciones, cambiarPersonalidad, guardarCuentas, subirFoto,
  borrarFoto, guardarContacto } from '../datos/trabajo.js';
import { filasEdicion, correccionesDe, vigentesDe, cambiadosDesde, textoBorrarCorrecciones, separarContacto }
  from '../calculo/ediciones.js';
import { imgFoto, montarFotos } from '../ui/fotos.js';
import { FOTO_LADO, validarEntrada, validarSalida } from '../calculo/fotos.js';
import { cabeceraModal } from '../ui/modal.js';
import { avisarCampo } from '../ui/aviso-campo.js';
import { prepararCamposNum, leerCampoNum, revisarCampoNum } from '../ui/campos-num.js';
import { $ } from '../ui/dom.js';
import { RED, logo } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { rutValido } from '../calculo/rut.js';
import { normU0, tramoDe, TIER, personaDeCuenta } from '../calculo/personas.js';
import { erOkDe, erDesdePct } from '../calculo/engagement.js';
import { P, PID, CFG, F, T, YO, prepararPersona, agregarPersona, quitarPersona,
  personasCambiaron, esAdmin, invalidarFitER, ponerContactos } from '../app/estado.js';
import { registrar } from '../datos/actividad.js';
import { leerContactos } from '../datos/contactos.js';
import { anotarContactos, contactoLeido } from '../datos/memoria.js';
import { render, primeraPagina } from './creadores.js';
import { abrir, fichaAbierta, abrirEnHistorial } from './ficha.js';
import { avisar } from '../ui/avisos.js';
import { textoAviso } from '../calculo/avisos.js';
import { abrirModal, cerrarDuelo } from './duelo.js';

/* ================= PERSONALIDAD Y ALTA MANUAL ================= */
// La personalidad no viene en ningún export: la pone el equipo, que es quien conoce al creador.
// Vive en personas.personalidad (S19): la ve todo el equipo.
const PERS_OPC = ['Carismático','Serio','Gracioso','Elegante','Cercano','Provocador','Educativo',
  'Deportista','Familiar','Aspiracional','Auténtico','Técnico','Sofisticado','Irreverente'];
// Por fila de `personas`: en un creador fundido, cada plantilla tiene las suyas (C3, S108). persDe las junta (la del id
// de la persona primero, sin repetir) y se puede pedir con cualquiera de sus ids.
const PERS = T.pers;
/** Los ids de la persona de `id`, el suyo primero. @param {string} id @returns {string[]} */
const persIds = id => {
  const p = PID.get(id);
  return p ? [p.id, ...(Array.isArray(p.ids) ? p.ids : []).filter(x => x !== p.id)] : [id];
};
/** Las etiquetas de una sola fila. @param {string} id @returns {string[]} */
export const persDeFila = id => PERS[id] || [];
/** Las etiquetas de la persona, de todas sus filas. @param {string} id @returns {string[]} */
export const persDe = id => {
  const ids = persIds(id);
  return ids.length === 1 ? persDeFila(ids[0]) : [...new Set(ids.flatMap(persDeFila))];
};
const persPoner = (id, l) => { if (l.length) PERS[id] = l; else delete PERS[id]; };
// S83 ("Etiquetar…" de la barra de los elegidos): las etiquetas que existen, las fijas y las que el equipo puso a mano,
// y fijar la lista de un creador como quedó en la base tras el lote.
export const persTodas = () => [...new Set([...PERS_OPC, ...Object.values(PERS).flat()])];
/** @param {string} id @param {readonly string[]} lista */
export const persFijar = (id, lista) => persPoner(id, [...lista]);
// Pone o quita UNA etiqueta. Cambia en pantalla al tiro y se guarda solo esa (bug #16: la base la agrega o la saca
// de la lista que tiene ahora, así no se borra lo que otro miembro etiquetó después de que esta pestaña cargó); al
// volver, la lista queda como quedó en la base, con lo de los demás. Si la base no lo acepta, vuelve a como estaba y
// el indicador de guardado dice por qué. Si mientras tanto hubo otro cambio en esta pestaña, ese manda. Devuelve el
// resultado del guardado. C3 (S108): en un creador fundido se escribe en UNA fila: poner, en la del id de la persona;
// quitar, en la que la tiene (y si otra fila también la tiene, se quita de esa después).
const persCambiar = (id, v, poner, vueltas = persIds(id).length) => {
  const ids = persIds(id);
  const fila = poner ? ids[0] : ids.find(i => persDeFila(i).includes(v)) ?? ids[0];
  const antes = persDeFila(fila);
  const l = poner ? (persDe(id).includes(v) ? antes : [...antes, v]) : antes.filter(x => x !== v);
  persPoner(fila, l);
  // ¿la fila sigue como la dejó este cambio? (vacía, persPoner la borra)
  const sigue = () => (l.length ? PERS[fila] === l : PERS[fila] === undefined);
  return guardando(cambiarPersonalidad(fila, v, poner), 'la personalidad', { id: `${fila}|${v}` }).then(r => {
    if (!sigue()) return r;
    if (!r.ok) { persPoner(fila, antes); render(); return r; }
    const enBase = r.valor?.[0]?.personalidad;
    if (Array.isArray(enBase) && (enBase.length !== l.length || enBase.some((x, i) => x !== l[i]))) {
      persPoner(fila, [...enBase]); persRepintar(id);
    }
    if (!poner && vueltas > 1 && persDe(id).includes(v)) return persCambiar(id, v, false, vueltas - 1);
    return r;
  });
};
export const persToggle = (id, v) => persCambiar(id, v, !persDe(id).includes(v));
// S44 (B): "Deshacer" de quitar una etiqueta la vuelve a poner (solo esa: lo que cambió mientras tanto se queda); desde
// el 2026-11-17 también al revés, el de ponerla la saca.
const persVolver = (id, v, poner) => {
  const r = persCambiar(id, v, poner);
  persRepintar(id);
  return r.then(x => { if (!x.ok) persRepintar(id); return x.ok; });
};
// El aviso de poner o quitar una etiqueta, con su "Deshacer". Los de una misma persona se reemplazan (clave): tocar
// varias etiquetas seguidas no apila avisos, y cada una igual queda en el historial de la barra.
export const persAvisar = (id, v, puso) => {
  const u = PID.get(id)?.u || '';
  avisar(textoAviso(puso ? 'poner-personalidad' : 'quitar-personalidad', v), {
    clave: 'personalidad-' + id,
    que: `etiqueta «${v}» ${puso ? 'puesta a' : 'quitada a'} @${u}`,
    deshacer: () => persVolver(id, v, !puso),
  });
};
// Las casillas a la vista (la ficha abierta se vuelve a pintar: una etiqueta propia quitada ya no tenía casilla).
const persRepintar = id => {
  render();
  if (fichaAbierta() === id) { abrir(id, { repintar: true }); return; }
  document.querySelectorAll(`[data-accion="personalidad"][data-pers="${CSS.escape(id)}"]`).forEach(el => {
    const on = persDe(id).includes(/** @type {HTMLElement} */ (el).dataset.v || '');
    el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on));
  });
};
// Una etiqueta propia del equipo (S35, el "+" de la ficha en B): se suma a la lista de la persona y se
// guarda igual que las demás. Repetida (sin importar mayúsculas) no se duplica. Devuelve el resultado del guardado.
export const PERS_LARGO = 30;
export const persAgregar = (id, texto) => {
  const v = String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, PERS_LARGO);
  const antes = persDe(id);
  if (!v || antes.some(x => x.toLowerCase() === v.toLowerCase())) return Promise.resolve({ ok: true, valor: antes, igual: true });
  return persCambiar(id, v, true).then(r => { if (r.ok) persAvisar(id, v, true); return r; });
};
// Las etiquetas de una persona. Editables: las de la lista fija y, con `propias` (B, S35), también las que el
// equipo le puso a mano, más el "+" que abre el campo para otra. No editables: solo las que tiene.
export const persChips = (p, editable, { propias = false } = {}) => {
  const mias = persDe(p.id);
  const lista = !editable ? mias : propias ? [...PERS_OPC, ...mias.filter(v => !PERS_OPC.includes(v))] : PERS_OPC;
  return `<div class="perschips">
  ${lista.map(v => {
    const on = mias.includes(v);
    return editable
      ? `<button class="pchip2${on ? ' on' : ''}" data-accion="personalidad" data-pers="${esc(p.id)}" data-v="${esc(v)}"
           aria-pressed="${on}">${esc(v)}</button>`
      : `<span class="pchip2 on">${esc(v)}</span>`; }).join('')}
  ${editable && propias ? `<button class="pchip2 pmas" type="button" data-accion="personalidad-mas" data-pers="${esc(p.id)}"
      aria-label="Agregar una etiqueta propia" title="Agregar una etiqueta propia">+</button>` : ''}
</div>`;
};

/* ---------------- alta manual ---------------- */
// [campo, rótulo, ejemplo, obligatorio, opciones, tipo de input, data-num]. Los seguidores y la tarifa dicen su tipo
// (data-num, ui/campos-num.js): en B son de texto y "150.000" es ciento cincuenta mil (paquete alta-y-editor, 2026-11-18).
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
const LINK_RED = {TIK_TOK: u => `https://www.tiktok.com/@${u}`,
                  INSTA: u => `https://www.instagram.com/${u}/`,
                  YOUTUBE: u => `https://www.youtube.com/@${u}`,
                  TWEET: u => `https://x.com/${u}`};
// Lo que se guarda lleva siempre coma decimal: la migración radar_er_v2 solo convierte valores
// escritos con punto, así que un engagement nuevo no puede volver a reinterpretarse aunque la
// migración llegara a correr otra vez. Por eso "4" queda como "4,0".
const erGuardable = t => {
  const s = String(t ?? '').replace(/[\s%]/g, '').replace(',', '.');
  if (!/^\d*\.?\d+$/.test(s)) return String(t ?? '');
  const [ent, dec] = s.split('.');
  return (ent || '0') + ',' + (dec || '0');
};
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
export const manAPersona = m => {
  const seg = +m.seg || 0, tr = tramoDe(seg);
  const er = erDesdePct(m.er);
  const red = m.red || 'TIK_TOK';
  const u = (m.u || '').replace(/^@/, '').trim();
  const contacto = {};
  ['telefono','email','rut','direccion','comuna','nicho'].forEach(k => { if (m[k]) contacto[k] = m[k]; });
  if (m.nom) contacto.nombre_ficha = m.nom;
  if (m.tarifa) contacto.tarifa = +m.tarifa;
  if (m.rut) contacto.rut_ok = null;
  contacto.origen = 'Alta manual';
  return {id: 'man:' + u, u, nom: m.nom || null, manual: 1, sc: 1,
    ini: (u.replace(/[^a-z0-9]/gi,'')[0] || '?').toUpperCase() + (u.replace(/[^a-z0-9]/gi,'')[1] || '').toUpperCase(),
    cuentas: [{red, u, link: (LINK_RED[red] || LINK_RED.TIK_TOK)(u), seg, er, posts: null,
      likes: null, coms: null, score: null, muj: null, tramo: tr, sc: 1,
      edades: [null,null,null,null,null,null], paises: [], ciudades: []}],
    redes: [red], seg, tramo: tr,
    er, er_decl: er != null ? 1 : 0, likes: null, coms: null, score: null, muj: null,
    edades: [null,null,null,null,null,null], edad_top: null, paises: [], ciudades: [],
    comuna: m.comuna || null, posts_tot: null, n_camp: 0, emv_hist: null,
    activado: 0, invitada: 0, tiene_email: m.email ? 1 : 0,
    ficha_envio: (m.rut && m.direccion && m.telefono) ? 1 : 0, tiene_agente: 0,
    labels: null, d_seg: null, d_er: null,
    marcas: [], clientes: [], hist: [], top_posts: [], contacto};
};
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
  prepararCamposNum($('cmpbox'));   // los seguidores y la tarifa: en B, de texto con punto de miles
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

/* ================= EDITAR LA PLANTILLA ================= */
// El equipo conoce cosas que ningún export trae: la foto, el nombre real, el celular, la tarifa.
// Acá puede completarlas o corregirlas sin tocar lo cargado. Lo editado a mano gana sobre lo cargado
// y queda marcado, para que después se pueda distinguir qué es medido y qué es de la casa.
// Desde S19 cada cambio es una fila de `ediciones` (historial, con autor y fecha); EDITS es lo vigente:
// la última edición de cada campo, por persona.
export const EDITS = T.ediciones;
// Lo que cambió entre dos versiones de lo editado (una fila por campo, null = "volver a lo de la base") es
// filasEdicion de calculo/ediciones.js.
// Quién tocó la plantilla por última vez y cuándo, dicho para la pantalla.
const editFirma = id => {
  const f = T.firmas[id]; if (!f) return '';
  const cuando = new Date(f.fecha).toLocaleDateString('es-CL');
  return `Última edición: <b>${esc(cuando)}</b>, ${f.autor && f.autor === YO.id ? 'tuya' : 'de otra persona del equipo'}.`;
};
const ED_CAMPOS = [
  ['nom',       'Nombre real',            'texto',  'Nombre y apellido'],
  ['u',         'Usuario que se muestra', 'texto',  'sin el @'],
  ['seg',       'Seguidores totales',     'numero', '12000'],
  ['erpct',     'Engagement %',           'texto',  '4,5'],
  ['comuna',    'Comuna donde vive',      'texto',  'Las Condes'],
  ['nicho',     'Tipo de contenido',      'texto',  'Belleza, humor, deporte…'],
  ['tarifa',    'Tarifa base (CLP)',      'numero', '300000'],
  ['telefono',  'Teléfono',               'texto',  '56912345678'],
  ['email',     'Email',                  'texto',  'hola@correo.cl'],
  ['rut',       'RUT',                    'texto',  '12.345.678-9'],
  ['direccion', 'Dirección',              'texto',  'Calle 123, depto 45'],
  ['nota',      'Nota del equipo',        'area',   'Lo que hay que saber antes de escribirle'],
];
// El tipo de los campos de número del editor (data-num, ui/campos-num.js; paquete alta-y-editor, 2026-11-18).
const ED_NUM = /** @type {Record<string, string>} */ ({ seg: 'cantidad', tarifa: 'monto' });
const ED_CONTACTO = new Set(['telefono','email','rut','direccion','comuna','nicho','tarifa']);
// Lo que el editor ya no edita (S35): el usuario pasa a la lista de redes, y los seguidores y el engagement los trae
// el importador. Una edición vieja de estos campos sigue valiendo (aplicarEdit) y se conserva al guardar.
const ED_NO_EDITA = new Set(['u','seg','erpct']);
// S86: lo que el editor no muestra y conserva al guardar: lo de arriba y la nota (las notas van al Historial)
const ED_FUERA_B = new Set([...ED_NO_EDITA, 'nota']);
const REDES_OPC = ['INSTA','TIK_TOK','YOUTUBE','TWEET'];
// Una fila de la lista de redes del editor: la red que ya tiene (fija; su usuario lo corrige solo un admin,
// porque es la llave con que el importador reconoce la cuenta) o una nueva (se elige la red; la ✕ la saca antes
// de guardar). Al equipo el usuario de una red existente se le muestra de solo lectura.
const filaRed = c => c
  ? `<div class="edred" data-red="${esc(c.red)}" data-antes="${esc(c.u || '')}">
      <span class="edredred">${logo(c.red)} ${esc(RED[c.red] || c.red)}</span>
      <input class="edredu" type="text" value="${esc(c.u || '')}" placeholder="usuario, sin el @" aria-label="Usuario en ${esc(RED[c.red] || c.red)}"${esAdmin() ? '' : ' readonly title="Solo un admin corrige el usuario de una red"'}>
    </div>`
  : `<div class="edred nueva">
      <select class="edredsel" aria-label="Red">${REDES_OPC.map(r => `<option value="${r}">${esc(RED[r])}</option>`).join('')}</select>
      <input class="edredu" type="text" placeholder="usuario, sin el @" aria-label="Usuario">
      <button class="edredx" type="button" aria-label="Quitar esta red">✕</button>
    </div>`;
// Lo que la lista de redes cambia en `cuentas`: el usuario corregido de una red que ya tiene, y las redes
// nuevas con usuario. Una fila nueva vacía se ignora. Devuelve también la primera falla para avisarla.
const redesDelEditor = (p, lista) => {
  const cambios = [], nuevas = [], enForm = new Set(), campoDe = new Map();   // campo: el usuario que falla
  const link = (red, u) => (LINK_RED[red] || LINK_RED.TIK_TOK)(u);
  for (const fila of lista.querySelectorAll('.edred')) {
    const campo = fila.querySelector('.edredu');
    const u = campo.value.replace(/^@/, '').trim();
    const red = fila.dataset.red || fila.querySelector('.edredsel').value;
    const norm = normU0(u);
    if (fila.dataset.red) {
      if (!esAdmin() || !u || u === fila.dataset.antes) continue;   // corregir el usuario: solo admin
      if (enForm.has(red + '|' + norm)) return { error: `<i>${esc(u)}</i> está dos veces en ${esc(RED[red] || red)}.`, campo };
      enForm.add(red + '|' + norm);
      // en un creador fundido la cuenta puede ser de otra fila de personas que la base (revisión 2026-11-16, #3)
      const normAntes = normU0(fila.dataset.antes);
      const persona_id = personaDeCuenta(p, p.cuentas.find(c => c.red === red && normU0(c.u) === normAntes));
      cambios.push({ red, normAntes, usuario: u, usuario_norm: norm, link: link(red, u), persona_id });
      campoDe.set(cambios[cambios.length - 1], campo);
    } else {
      if (!u) continue;
      if (enForm.has(red + '|' + norm) || p.cuentas.some(c => c.red === red && normU0(c.u) === norm))
        return { error: `<i>${esc(u)}</i> ya está entre sus redes de ${esc(RED[red] || red)}.`, campo };
      enForm.add(red + '|' + norm);
      nuevas.push({ red, usuario: u, usuario_norm: norm, link: link(red, u) });
      campoDe.set(nuevas[nuevas.length - 1], campo);
    }
  }
  // la clave de una cuenta es red + usuario: si ya es de otra persona, se avisa en vez de chocar en la base
  const ajena = [...cambios, ...nuevas].find(c => P.some(q => q.id !== p.id
    && (q.cuentas || []).some(x => x.red === c.red && normU0(x.u) === c.usuario_norm)));
  if (ajena) return { error: `<i>${esc(ajena.usuario)}</i> en ${esc(RED[ajena.red] || ajena.red)} ya es de otro creador de la base.`,
    campo: campoDe.get(ajena) };
  return { cambios, nuevas };
};
// Lo guardado en `cuentas` se refleja en la persona en memoria (la ficha lo muestra al tiro). Una red que ya está
// no se repite: si un cambio en vivo rearmó a la persona después de guardar, ya viene con ella (de las filas).
const aplicarRedes = (p, { cambios, nuevas }) => {
  cambios.forEach(c => { const x = p.cuentas.find(y => y.red === c.red && normU0(y.u) === c.normAntes);
    if (x) { x.u = c.usuario; x.link = c.link; } });
  nuevas.filter(c => !p.cuentas.some(y => y.red === c.red && normU0(y.u) === c.usuario_norm))
    .forEach(c => p.cuentas.push({ red: c.red, u: c.usuario, link: c.link, seg: 0, er: null, tramo: null,
    posts: null, likes: null, coms: null, score: null, muj: null,
    edades: [null,null,null,null,null,null], paises: [], ciudades: [] }));
  p.redes = [...new Set(p.cuentas.map(c => c.red))];
  p._txt = null;
  personasCambiaron();
};
// Lo que la edición pisa en la persona. Se guarda una copia la primera vez que se edita a
// alguien, porque después p ya trae lo editado encima y el original se pierde: lo necesitan
// el "en la base:" del editor y la vuelta atrás cuando se vacía un campo. erOk no va en la
// copia: depende del tope de la configuración, que puede cambiar después, y se recalcula.
const ED_PISA = ['nom','u','ini','seg','tramo','tier','er','er_decl',
  'comuna','ficha_envio','tiene_email'];
const edOriginales = p => {
  if (!p._orig) {
    const o = {};
    ED_PISA.forEach(k => o[k] = p[k]);
    o.contacto = Object.assign({}, p.contacto || {});
    o.seg_cuenta = p.cuentas[0] ? p.cuentas[0].seg : null;
    p._orig = o;
  }
  return p._orig;
};
// el valor que trae la base para un campo del editor, sin lo editado encima
const edOrig = (p, k) => {
  const o = p._orig || p;
  if (k === 'nom') return o.nom;
  if (k === 'u') return o.u;
  if (k === 'seg') return o.seg;
  if (k === 'erpct') return o.er != null ? pf(o.er, 2) : null;
  if (k === 'comuna') return o.comuna;
  if (k === 'nota') return null;
  return (o.contacto || {})[k];
};

// aplica lo editado sobre la persona en memoria, y recalcula lo que dependa de eso
export const aplicarEdit = p => {
  const e = EDITS[p.id]; if (!e && !p._orig) return;
  personasCambiaron();
  p._txt = null;        // acá cambian el usuario, el nombre o la comuna: el texto de búsqueda se rearma
  // Se vuelve a la base y recién ahí se aplica lo editado: si el equipo vació un campo que
  // había editado, el valor cargado vuelve al tiro y no hay que recargar para verlo.
  const o = edOriginales(p);
  ED_PISA.forEach(k => p[k] = o[k]);
  p.contacto = Object.assign({}, o.contacto);
  if (p.cuentas[0] && o.seg_cuenta != null) p.cuentas[0].seg = o.seg_cuenta;
  p.erOk = erOkDe(p, CFG);   // con el tope vigente, no con el de cuando se sacó la copia
  if (!e) { delete p.editado; return; }
  p.editado = Object.keys(e).filter(k => k !== 'fecha');
  if (e.nom) { p.nom = e.nom; p.contacto.nombre_ficha = e.nom; }
  if (e.u) { p.u = e.u; p.ini = (e.u.replace(/[^a-z0-9]/gi,'').slice(0,2) || '?').toUpperCase(); }
  if (e.seg != null && e.seg !== '') {
    p.seg = +e.seg; p.tramo = tramoDe(p.seg);
    p.tier = TIER[p.tramo] || 'bronce';
    // Con una sola cuenta el valor editado es el de esa cuenta. Con varias redes sumadas no
    // hay cómo repartirlo, así que manda como total y cada red queda con lo que trae la base.
    if (p.cuentas.length === 1) p.cuentas[0].seg = +e.seg;
  }
  if (e.erpct != null && e.erpct !== '') {
    const er = erDesdePct(e.erpct);
    if (er != null) { p.er = er; p.erOk = erOkDe(p, CFG); p.er_decl = 1; }
  }
  if (e.comuna) p.comuna = e.comuna;
  ED_CONTACTO.forEach(k => { if (e[k]) p.contacto[k] = k === 'tarifa' ? +e[k] : e[k]; });
  if (e.rut) p.contacto.rut_ok = rutValido(e.rut);
  // S86: las notas van al Historial y `nota_equipo` es la "Nota de la planilla": una nota vieja del editor no la pisa
  p.ficha_envio = (p.contacto.rut && p.contacto.direccion && p.contacto.telefono) ? 1 : p.ficha_envio;
  if (e.email) p.tiene_email = 1;
};
/* ---------- los contactos a pedido (mejoras después de la v4) ----------
   La carga de B ya no trae de `contactos` el celular, el mail, el RUT, la dirección ni `extra` de nadie: solo la
   tarifa. La ficha y el editor piden la fila de la persona al abrirse (datos/contactos.js, un pedido; los ids de una
   fundida, juntos). Llega a las filas en memoria (anotarContactos) y a la persona (ponerContactos de estado.js), y
   aplicarEdit vuelve a poner encima lo que el equipo editó. Dos pedidos a la vez de la misma persona comparten uno. */
const CONT_PEDIDOS = new Map();   // los ids (juntos) → el pedido en vuelo
const CONT_FALLO = new Map();     // las personas cuya última lectura falló → 'error' o 'tope' (S119)
const idsContacto = p => (p.fundida > 1 && Array.isArray(p.ids) ? p.ids : [p.id]).map(String);
/**
 * 'listo' (ya está la fila de la persona), 'cargando', 'error' (la última lectura falló) o 'tope' (la base frenó:
 * más de 2000 personas en la hora fuera de sus campañas, S119).
 * @param {any} p @returns {'listo' | 'cargando' | 'error' | 'tope'}
 */
export const estadoContacto = p => (idsContacto(p).every(contactoLeido) ? 'listo'
  : CONT_FALLO.get(String(p.id)) || 'cargando');
/**
 * Lee la fila de contactos del creador `id` y la pone en la persona. true si llegó; false si falló (queda en 'error'
 * o 'tope').
 * @param {string} id @returns {Promise<boolean>}
 */
export const pedirContacto = id => {
  const p = PID.get(id); if (!p) return Promise.resolve(false);
  const ids = idsContacto(p), clave = ids.join('\u001f');
  if (CONT_PEDIDOS.has(clave)) return CONT_PEDIDOS.get(clave);
  CONT_FALLO.delete(String(p.id));
  // Primero lo que se está guardando: la ficha de un alta recién hecha se abre mientras el alta todavía se guarda, y la
  // fila leída antes de eso llega vacía y le borraba la tarifa (E2E alta-editor-b en la CI de v5).
  const pedido = guardadosPendientes().then(() => leerContactos(ids)).then(filas => {
    anotarContactos(ids, filas);
    ponerContactos(ids).forEach(aplicarEdit);
    return true;
  }, e => { CONT_FALLO.set(String(p.id), e?.motivo === 'tope-contactos' ? 'tope' : 'error'); return false; })
    .finally(() => CONT_PEDIDOS.delete(clave));
  CONT_PEDIDOS.set(clave, pedido);
  return pedido;
};
// Los campos del editor que salen de la fila de `contactos` (la comuna, el nicho y la tarifa vienen con la carga).
const ED_DE_CONTACTOS = new Set(['telefono', 'email', 'rut', 'direccion']);
let ED_ABIERTO = 0;   // cuál editor está abierto: lo que llega tarde no pinta en otro

// ---------- redimensionar la foto en el navegador ----------
// Una foto de teléfono son 3 MB. Se recorta a cuadrado y se baja a 256 px antes de subirla a Storage (S21):
// quedan unos 10 KB por creador. Sale como WebP; si el navegador no sabe escribirlo, como JPG.
const fotoABlob = archivo => new Promise((res, rej) => {
  const url = URL.createObjectURL(archivo);
  const im = new Image();
  im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('El archivo no es una imagen válida.')); };
  im.onload = () => {
    URL.revokeObjectURL(url);
    const cv = document.createElement('canvas');
    cv.width = cv.height = FOTO_LADO;
    const lado = Math.min(im.width, im.height);
    cv.getContext('2d').drawImage(im, (im.width-lado)/2, (im.height-lado)/2, lado, lado, 0, 0, FOTO_LADO, FOTO_LADO);
    cv.toBlob(w => {
      if (w && w.type === 'image/webp') return res(w);
      cv.toBlob(j => j ? res(j) : rej(new Error('No se pudo preparar la foto.')), 'image/jpeg', 0.68);
    }, 'image/webp', 0.72);
  };
  im.src = url;
});

/* ---------- deshacer lo editado (2026-11-17, B) ----------
   Deshacer una edición de la plantilla o "Borrar todo lo editado" escribe de nuevo, en el historial de ediciones,
   cómo estaban los campos que tocó la acción. Antes mira la base (leerEdiciones): si alguien volvió a editar esos
   campos después, no se pisa y "No se pudo deshacer" dice por qué. La foto y las redes no van acá (Storage y
   `cuentas`): un guardado que las tocó no ofrece "Deshacer". */
const fotoLegada = v => typeof v === 'string' && v.startsWith('data:');
// Lo editado de una persona pasa a ser `nuevo` (lo que quedó en la base), en memoria y en pantalla, sin recargar:
// aplicarEdit vuelve cada dato a lo que trae la base y pone encima lo editado.
const ponerEdicion = (id, nuevo, guardadas) => {
  const antes = EDITS[id] || {};
  if (Object.keys(nuevo).length) EDITS[id] = nuevo; else delete EDITS[id];
  const f = guardadas?.[guardadas.length - 1];
  T.firmas[id] = { autor: f?.autor ?? YO.id ?? null, fecha: f?.creado || new Date().toISOString() };
  const p = PID.get(id);
  if (p) {
    // la foto de antes de S21 (un data URL en las ediciones, adaptador.js) sale y vuelve con ellas
    if (fotoLegada(antes.foto) && p.foto === antes.foto && !fotoLegada(nuevo.foto)) delete p.foto;
    if (fotoLegada(nuevo.foto) && !p.foto) p.foto = nuevo.foto;
    aplicarEdit(p);
  }
  if (['seg', 'erpct'].some(k => String(antes[k] ?? '') !== String(nuevo[k] ?? ''))) invalidarFitER();
  render();
  if (fichaAbierta() === id) abrir(id, { repintar: true });
};
// Vuelve los campos que una acción cambió de `de` (cómo los dejó) a `a` (cómo estaban). Devuelve true, false (falló
// el guardado: el motivo lo da el indicador) o {ok: false, motivo}.
const volverEdicion = async (id, de, a) => {
  const filas = filasEdicion(id, de, a);
  if (!filas.length) return true;
  const u = PID.get(id)?.u || '';
  const lei = await guardando(leerEdiciones(id), 'la plantilla de ' + u, { id });
  if (!lei.ok) return false;
  const base = vigentesDe(lei.valor);
  if (cambiadosDesde(base, de, filas.map(f => f.campo)).length)
    return { ok: false, motivo: `La plantilla de @${u} se volvió a editar después de este cambio.` };
  const r = await guardando(guardarEdiciones(filas), 'la plantilla de ' + u, { id });
  if (!r.ok) return false;
  const nuevo = { ...base };
  filas.forEach(f => { if (f.valor == null) delete nuevo[f.campo]; else nuevo[f.campo] = f.valor; });
  ponerEdicion(id, nuevo, r.valor);
  return true;
};
// S112 (SEG-1): Deshacer una corrección de contacto la vuelve a lo de antes en `contactos`, mandando cómo la dejó el
// guardado: si alguien la cambió después, la base no la pisa ({conflicto}) y "No se pudo deshacer" dice por qué.
const volverContacto = async (id, { antes, despues }) => {
  const u = PID.get(id)?.u || '';
  const r = await guardando(guardarContacto(id, antes, despues), 'los datos de contacto de ' + u, { id });
  if (!r.ok) return false;
  if (r.valor?.conflicto)
    return { ok: false, motivo: `Los datos de contacto de @${u} se volvieron a editar después de este cambio.` };
  ponerContactos([id]).forEach(aplicarEdit);
  render();
  if (fichaAbierta() === id) abrir(id, { repintar: true });
  return true;
};
// La confirmación de "Borrar todo lo editado" en B: cuántas correcciones, cuáles y que se puede deshacer.
const etiquetaCampo = k => ED_CAMPOS.find(c => c[0] === k)?.[1] || (k === 'foto' ? 'La foto de antes' : k);
const confirmacionBorrado = (p, e) => {
  const t = textoBorrarCorrecciones(correccionesDe(e).map(etiquetaCampo), p.u);
  return `<div class="edconf" id="edBorrarConf" role="alertdialog" aria-labelledby="edBorrarPreg" aria-describedby="edBorrarDet" hidden>
      <p><b id="edBorrarPreg">${esc(t.pregunta)}</b> <span id="edBorrarDet">${esc(t.detalle)}</span></p>
      <div class="fbtns"><button class="pbtn" id="edBorrarSi" type="button">${esc(t.boton)}</button>
        <button class="pbtn sec" id="edBorrarNo" type="button">Cancelar</button></div>
    </div>`;
};

export const abrirEditor = id => {
  const p = PID.get(id); if (!p) return;
  const e = EDITS[id] || {};
  const val = k => e[k] != null ? e[k] : '';
  // "en la base:" de un campo de contactos, mientras se lee la fila de la persona
  const buscando = estadoContacto(p) !== 'listo';
  const enLaBase = (x, k) => { const v = edOrig(x, k); return v != null && v !== '' ? 'en la base: ' + esc(String(v)) : 'la base no lo tiene'; };
  const yo = ++ED_ABIERTO;
  const campos = ED_CAMPOS.filter(([k]) => !ED_FUERA_B.has(k));
  $('cmpbox').innerHTML = `
    ${cabeceraModal(`Editar la plantilla de ${esc(p.u)}`, `Lo que escribas acá manda sobre lo que trae la base, y queda marcado como
        dato del equipo. Vacío significa "no lo toques": se sigue usando el valor cargado.`)}
    <div class="nfobody">
      <div class="edfoto">
        <div class="edprev" id="edPrev">${p.foto ? imgFoto(p) : `<span class="ini">${esc(p.ini)}</span>`}</div>
        <div class="edfbtns">
          <span class="eyebrow">Foto</span>
          <p class="nota" style="margin:4px 0 9px">Se recorta a cuadrado y se guarda a 256 px,
            unos 10 KB. Se sube al almacenamiento del equipo (JPG, PNG o WebP, hasta 20 MB).</p>
          <div class="fbtns">
            <label class="pbtn sec" style="cursor:pointer">Elegir imagen
              <input type="file" id="edFoto" accept="image/*" style="display:none"></label>
            ${p.foto ? '<button class="pbtn sec" id="edQuitarFoto" type="button">Borrar la foto</button>' : ''}
          </div>
          <p class="nota" id="edFotoMsg" style="margin:9px 0 0"></p>
        </div>
      </div>
      <div class="campos alta" style="margin-top:20px">
        ${campos.map(([k,l,t,ph]) => `<label>
          <span class="eyebrow">${esc(l)}</span>
          <input id="ed_${k}" type="${t === 'numero' ? 'number' : 'text'}"${ED_NUM[k] ? ` data-num="${ED_NUM[k]}"` : ''}
            value="${esc(val(k))}" placeholder="${esc(ph)}">
          ${buscando && ED_DE_CONTACTOS.has(k)
            ? `<em class="edorig" id="edo_${k}" aria-live="polite">Buscando lo que tiene la base…</em>`
            : `<em class="edorig">${enLaBase(p, k)}</em>`}
        </label>`).join('')}
      </div>
      <div class="edredes">
        <span class="eyebrow">Sus redes</span>
        <p class="nota" style="margin:4px 0 10px">Cada red con su usuario, sin el @. Los seguidores y el engagement
          de cada una los trae el importador: acá no se escriben.${esAdmin() ? ''
            : ' El usuario de una red que ya tiene lo corrige un admin.'}</p>
        <div class="edredlista" id="edRedLista">${p.cuentas.map(filaRed).join('')}</div>
        <button class="pbtn sec chico" id="edRedMas" type="button">+ otra red</button>
      </div>
      <p class="ednotas">Las notas del equipo ahora van en la ficha, con autor y fecha.
          <button type="button" class="lnk" data-accion="ed-historial" data-id="${esc(p.id)}">Escribe notas en el Historial</button></p>
      <p class="nota" id="edAviso" role="alert" style="margin:14px 0 0"></p>
      <div class="fbtns" style="margin-top:16px">
        <button class="pbtn" id="edGuardar">Guardar cambios</button>
        <button class="pbtn sec" id="edCancelar">Cancelar</button>
        ${correccionesDe(e).length
          ? '<button class="pbtn sec" id="edBorrar" aria-expanded="false" aria-controls="edBorrarConf">Borrar todo lo editado</button>' : ''}
      </div>
      ${correccionesDe(e).length ? confirmacionBorrado(p, e) : ''}
      <p class="nota" style="margin:14px 0 0">Se guarda en la base del equipo, a tu nombre y con la
        fecha: lo ve el resto al recargar. ${editFirma(id)}</p>
    </div>`;
  prepararCamposNum($('cmpbox'));   // la tarifa: de texto con punto de miles
  abrirModal();
  if (buscando) pedirContacto(id).then(ok => {
    if (ED_ABIERTO !== yo) return;   // se abrió otro editor mientras tanto
    const x = PID.get(id) || p;
    ED_DE_CONTACTOS.forEach(k => { const em = $('edo_' + k);
      if (em) em.innerHTML = ok ? enLaBase(x, k) : 'No se pudo leer lo que tiene la base'; });
  });
  $('edCancelar').onclick = cerrarDuelo;
  $('edRedMas').onclick = () => { $('edRedLista').insertAdjacentHTML('beforeend', filaRed(null));
    $('edRedLista').querySelector('.edred:last-child .edredu').focus(); sfx('tick'); };
  $('edRedLista').onclick = ev => { const x = ev.target.closest('.edredx'); if (x) { x.closest('.edred').remove(); sfx('menos'); } };
  // La foto se sube al apretar Guardar cambios: acá solo se prepara y se muestra.
  let fotoNueva = null, quitarFoto = false, vistaPrevia = null;
  const msgFoto = (html, mal) => { $('edFotoMsg').innerHTML = mal ? `<b style="color:var(--bad)">${html}</b>` : html; };
  $('edFoto').onchange = async ev => {
    const a = ev.target.files?.[0]; if (!a) return;
    const rechazo = validarEntrada(a);
    if (rechazo) { msgFoto(esc(rechazo), true); ev.target.value = ''; return; }
    msgFoto('Procesando…');
    try {
      const blob = await fotoABlob(a);
      const mal = validarSalida(blob);
      if (mal) { msgFoto(esc(mal), true); return; }
      fotoNueva = blob; quitarFoto = false;
      if (vistaPrevia) URL.revokeObjectURL(vistaPrevia);
      vistaPrevia = URL.createObjectURL(blob);
      $('edPrev').innerHTML = `<img src="${vistaPrevia}" alt="">`;
      msgFoto(`Lista: <b>${Math.round(blob.size/1024)} KB</b>. Se sube al apretar Guardar cambios.`);
      sfx('tick');
    } catch(err) { msgFoto(esc(err.message), true); }
  };
  const bq = $('edQuitarFoto');
  if (bq) bq.onclick = () => { fotoNueva = null; quitarFoto = true;
    $('edPrev').innerHTML = `<span class="ini">${esc(p.ini)}</span>`;
    msgFoto('La foto se borra al apretar Guardar cambios.'); sfx('menos'); };
  const bb = $('edBorrar');
  // 2026-11-17: pide confirmación (cuántas y cuáles), no recarga y se puede deshacer.
  if (bb) {
    const conf = $('edBorrarConf'), si = $('edBorrarSi');
    const mostrar = on => { conf.hidden = !on; bb.setAttribute('aria-expanded', String(on)); (on ? si : bb).focus(); };
    bb.onclick = () => { sfx('click'); mostrar(conf.hidden); };
    $('edBorrarNo').onclick = () => { sfx('menos'); mostrar(false); };
    si.onclick = async () => {
      if (si.getAttribute('aria-busy') === 'true') return;
      const antes = { ...(EDITS[id] || {}) }, n = correccionesDe(antes).length, texto = si.textContent;
      si.setAttribute('aria-busy', 'true'); si.textContent = 'Borrando…';
      const r = await guardando(guardarEdiciones(filasEdicion(id, antes, {})), 'lo editado', { id });
      if (!r.ok) {
        si.removeAttribute('aria-busy'); si.textContent = texto;
        $('edAviso').innerHTML = `<b style="color:var(--bad)">No se pudo borrar.</b> ${esc(r.error?.message || '')}`;
        return;
      }
      // Sin recargar: cada dato vuelve a lo que trae la base en memoria (aplicarEdit, como al vaciar todos los campos
      // y guardar), y el deshacer guarda lo borrado para escribirlo de nuevo.
      ponerEdicion(id, {}, r.valor);
      cerrarDuelo(); sfx('menos');
      setTimeout(() => abrir(id), 200);
      const borradas = n === 1 ? 'corrección borrada' : `${n} correcciones borradas`;
      avisar(`${borradas[0].toUpperCase()}${borradas.slice(1)}: @${p.u}`,
        { que: `${borradas} de @${p.u}`, deshacer: () => volverEdicion(id, {}, antes) });
    };
  }
  // Mientras el editor está abierto (y mientras se guarda) un cambio en vivo o la carga real arman personas nuevas en
  // P y PID (aplicarDatos): lo guardado va a la que está ahora, la que pintan la grilla y la ficha, no a la de al abrir.
  const actual = () => PID.get(id) || p;
  $('edGuardar').onclick = async () => {
    const nuevo = {};
    ED_CAMPOS.forEach(([k]) => { if (ED_FUERA_B.has(k)) return; const el = $('ed_'+k);
      if (el && el.value.trim()) nuevo[k] = el.value.trim(); });
    // esos campos no están en pantalla: lo editado antes se conserva tal cual
    ED_FUERA_B.forEach(k => { if (e[k] != null && e[k] !== '') nuevo[k] = e[k]; });
    // 2026-11-17: el error se anuncia (role="alert"), queda en el campo que falla (aria-invalid) y el foco va ahí
    const errorEd = (html, campo) => avisarCampo({ aviso: $('edAviso'), html, campo, en: $('cmpbox') });
    const redes = redesDelEditor(p, $('edRedLista'));
    if (redes?.error) { errorEd(`<b style="color:var(--bad)">${redes.error}</b>`, redes.campo); return; }
    if (nuevo.rut && !rutValido(nuevo.rut)) {
      errorEd(`<b style="color:var(--bad)">El RUT no valida.</b>
        El dígito verificador no calza con el número. Revísalo antes de guardar.`, $('ed_rut'));
      return;
    }
    // La tarifa se guarda ya leída ("150.000" → "150000"): aplicarEdit (+e.tarifa), una pestaña con la versión
    // anterior y la copia local leen lo mismo. Lo que no se entiende no se guarda.
    if (nuevo.tarifa) {
      const el = $('ed_tarifa'), v = leerCampoNum(el);
      if (!(v >= 0)) {
        revisarCampoNum(el);
        errorEd(`<b style="color:var(--bad)">La tarifa no se entiende.</b> ${esc(avisoNumero(el.value, el.dataset.num) || '')}`, el);
        return;
      }
      nuevo.tarifa = String(v);
    }
    // Las redes van a `cuentas` (S35), no al historial de ediciones. Si la base no las acepta, el editor
    // sigue abierto y dice por qué; lo demás no se guarda hasta que eso pase.
    if (redes && (redes.cambios.length || redes.nuevas.length)) {
      $('edGuardar').disabled = true;
      const r = await guardando(guardarCuentas(id, redes), 'las redes de ' + p.u, { id });
      $('edGuardar').disabled = false;
      if (!r.ok) { $('edAviso').innerHTML = `<b style="color:var(--bad)">No se pudieron guardar las redes.</b> ${esc(r.error?.message || '')}`; return; }
      aplicarRedes(actual(), redes);
      $('edRedLista').innerHTML = actual().cuentas.map(filaRed).join('');   // por si la foto falla y se vuelve a guardar
    }
    // La foto va a Storage (y su ruta a personas.foto), no al historial de ediciones. Primero ella: si el
    // almacenamiento no la acepta, el editor sigue abierto y dice por qué. Una foto de antes de S21 (base64
    // en las ediciones) se queda como está salvo que se la reemplace o se la borre.
    if (fotoNueva || quitarFoto) {
      $('edGuardar').disabled = true;
      const r = await guardando(fotoNueva ? subirFoto(id, fotoNueva, actual().foto) : borrarFoto(id, actual().foto),
        'la foto de ' + p.u, { id });
      $('edGuardar').disabled = false;
      if (!r.ok) { $('edAviso').innerHTML = `<b style="color:var(--bad)">No se pudo guardar la foto.</b> ${esc(r.error?.message || '')}`; return; }
      if (fotoNueva) actual().foto = r.valor; else delete actual().foto;
      if (vistaPrevia) URL.revokeObjectURL(vistaPrevia);
    } else if (e.foto) nuevo.foto = e.foto;
    // S112 (SEG-1): el RUT, el teléfono, el correo y la dirección se corrigen en `contactos` (guardar_contacto), nunca
    // en el historial de ediciones; lo que ya es igual a lo de la base no se manda. Como las redes y la foto: si la
    // base no los acepta, el editor sigue abierto y dice por qué.
    const x = actual();
    const { contacto, resto } = separarContacto(nuevo, estadoContacto(x) === 'listo' ? (x._orig || x).contacto || {} : null);
    /** @type {{antes: Record<string, string | null>, despues: Record<string, string>} | null} */
    let contactoGuardado = null;
    if (Object.keys(contacto).length) {
      $('edGuardar').disabled = true;
      const r = await guardando(guardarContacto(id, contacto), 'los datos de contacto de ' + p.u, { id });
      $('edGuardar').disabled = false;
      if (!r.ok) { $('edAviso').innerHTML = `<b style="color:var(--bad)">No se pudieron guardar los datos de contacto.</b> ${esc(r.error?.message || '')}`; return; }
      contactoGuardado = { antes: r.valor.antes, despues: contacto };
      ponerContactos([id]).forEach(aplicarEdit);
    }
    const antes = EDITS[id];
    // 2026-11-17: la edición se deshace si este guardado tocó solo campos de la plantilla (la foto y las redes se
    // guardan aparte, en Storage y en `cuentas`, y no se deshacen)
    const tocoAparte = !!(fotoNueva || quitarFoto || (redes && (redes.cambios.length || redes.nuevas.length)));
    // Si no quedó ningún campo, no hay nada editado: se borra la edición (cada campo vuelve a lo de la
    // base) en vez de dejar a la persona contada como editada y con "Borrar todo lo editado".
    if (Object.keys(resto).length) EDITS[id] = resto;
    else delete EDITS[id];
    // Se ve al tiro y se guarda en la base: una fila por campo que cambió. Si la base no lo acepta,
    // vuelve lo de antes y el indicador de guardado dice por qué.
    const filas = filasEdicion(id, antes, resto);
    // Deshacer: primero el contacto (con lo que dejó este guardado como esperado), después la plantilla
    const deshacer = async () => {
      const c = contactoGuardado ? await volverContacto(id, contactoGuardado) : true;
      if (c !== true) return c;
      return filas.length ? volverEdicion(id, resto, antes || {}) : true;
    };
    const conDeshacer = !tocoAparte ? { que: `edición de @${p.u}`, deshacer } : {};
    if (filas.length) guardando(guardarEdiciones(filas), 'la edición de ' + p.u, { id }).then(r => {
      if (r.ok) { T.firmas[id] = { autor: r.valor[0]?.autor ?? YO.id ?? null, fecha: r.valor[0]?.creado || new Date().toISOString() };
        avisar(textoAviso('guardar'), conDeshacer);
        return; }
      if (EDITS[id] !== resto && !(EDITS[id] === undefined && !Object.keys(resto).length)) return;
      if (antes) EDITS[id] = antes; else delete EDITS[id];
      aplicarEdit(actual()); render();
    });
    else if (contactoGuardado) avisar(textoAviso('guardar'), conDeshacer);
    aplicarEdit(actual());
    registrar('edicion', {persona_id: id});
    cerrarDuelo(); sfx('listo');
    render();
    setTimeout(() => abrir(id), 200);
  };
};

// Las altas manuales ya llegan en P desde la base (son personas con origen 'manual'); acá se aplican
// las ediciones vigentes. La regla vieja del engagement (radar_er_v2) y el paso de ids de personas
// fundidas ahora corren al importar lo de antes (calculo/trabajo.js). main.js lo monta antes que
// Crear campaña, que ya ve a P completo.
export const montarAltaEditor = () => {
  montarFotos();
  $('bAlta').onclick = () => { sfx('abrir'); abrirAlta(); };
  P.forEach(aplicarEdit);
  acciones({
    // S86: "Escribe notas en el Historial" cierra el editor y abre la ficha en el Historial, con el foco en la nota
    'ed-historial': el => { cerrarDuelo(); abrirEnHistorial(el.dataset.id); },
    // las etiquetas de personalidad de la ficha
    personalidad: el => {
      const pinta = () => { const on = persDe(el.dataset.pers).includes(el.dataset.v);
        el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on)); };
      const id = el.dataset.pers, v = el.dataset.v, antes = persDe(id), quita = antes.includes(v);
      persToggle(id, v).then(r => {
        if (!r.ok) { pinta(); return; }
        persAvisar(id, v, !quita);
      });
      pinta(); sfx('tick'); render(); },
  });
};
