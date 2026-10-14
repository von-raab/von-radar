// Lo que pone el equipo a mano: la personalidad de cada creador, el alta de un creador que no está
// en ninguna planilla y el editor de la plantilla. Todo se guarda en este navegador.
import { esc, pf } from '../ui/formato.js';
import { store } from '../ui/store.js';
import { cabeceraModal } from '../ui/modal.js';
import { $ } from '../ui/dom.js';
import { RED } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { rutValido } from '../calculo/rut.js';
import { normU0, tramoDe, TIER } from '../calculo/personas.js';
import { erOkDe, erDesdePct } from '../calculo/engagement.js';
import { P, PID, CFG, F, USO, usoGuardar, prepararPersona, agregarPersona,
  personasCambiaron } from '../estado.js';
import { render, primeraPagina } from './creadores.js';
import { abrir } from './ficha.js';
import { cerrarDuelo } from './duelo.js';

/* ================= PERSONALIDAD Y ALTA MANUAL ================= */
// La personalidad no viene en ningún export: la pone el equipo, que es quien conoce al creador.
// Se guarda en este navegador por ahora; cuando haya backend, viaja igual.
const PERS_OPC = ['Carismático','Serio','Gracioso','Elegante','Cercano','Provocador','Educativo',
  'Deportista','Familiar','Aspiracional','Auténtico','Técnico','Sofisticado','Irreverente'];
const persLeer = () => store.get('radar_pers', {});
let PERS = persLeer();
const persGuardar = () => { store.set('radar_pers', PERS); };
export const persDe = id => PERS[id] || [];
export const persToggle = (id, v) => {
  const l = persDe(id);
  PERS[id] = l.includes(v) ? l.filter(x => x !== v) : [...l, v];
  if (!PERS[id].length) delete PERS[id];
  persGuardar();
};
export const persChips = (p, editable) => `<div class="perschips">
  ${(editable ? PERS_OPC : persDe(p.id)).map(v => {
    const on = persDe(p.id).includes(v);
    return editable
      ? `<button class="pchip2${on ? ' on' : ''}" data-accion="personalidad" data-pers="${esc(p.id)}" data-v="${esc(v)}"
           aria-pressed="${on}">${esc(v)}</button>`
      : `<span class="pchip2 on">${esc(v)}</span>`; }).join('')}
</div>`;

/* ---------------- alta manual ---------------- */
const MAN_CAMPOS = [
  ['u','Usuario', '@usuario', 1], ['nom','Nombre real','Nombre y apellido'],
  ['red','Red','', 0, ['TIK_TOK','INSTA','YOUTUBE','TWEET']],
  ['seg','Seguidores','12000', 1, null, 'number'],
  ['er','Engagement %','4,5'],
  ['comuna','Comuna','Las Condes'], ['nicho','Tipo de contenido','Belleza, humor, deporte…'],
  ['telefono','Teléfono','56912345678'], ['email','Email','hola@correo.cl'],
  ['rut','RUT','12.345.678-9'], ['direccion','Dirección','Calle 123, depto 45'],
  ['tarifa','Tarifa base (CLP)','300000', 0, null, 'number'],
];
export const manLeer = () => store.get('radar_manuales', []);
const manGuardar = l => { store.set('radar_manuales', l); };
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
// Hasta S3 el engagement del alta y el del editor eran campos numéricos con la regla "sobre 1 es
// %, hasta 1 es fracción": un "0.05" guardado se veía como 5 %. Ahora se leen siempre en %, así que
// lo guardado antes se reescribe una sola vez como el % que el equipo veía en pantalla ("0.8", que
// se veía como 80 %, queda en 80 y sigue a revisar). Corre antes de enchufar los manuales y de que
// el editor lea sus ediciones.
const migrarErV2 = () => {
  // La marca va primero: si no se puede escribir (cuota llena), no se migra nada y se reintenta en
  // la próxima carga. Al revés, un fallo a medias dejaría datos migrados sin marca y la carga
  // siguiente los volvería a multiplicar ("0.008" → "0.8" → "80"). Un fallo después de la marca a
  // lo más deja algún valor viejo sin migrar, pero ninguno multiplicado dos veces.
  try {
    if (localStorage.getItem('radar_er_v2') !== null) return;
    localStorage.setItem('radar_er_v2', '1');
  } catch { return; }
  // Solo se convierte lo que tiene la forma que guardaba el campo numérico viejo: dígitos con punto
  // decimal y, a lo más, notación científica. Lo que trae coma o % ya se escribió con la regla
  // nueva, y lo vacío o lo que no es un número queda como estaba.
  const aPct = t => { const s = String(t).trim();
    if (!/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return t;
    const v = parseFloat(s);
    return isFinite(v) ? String(+(v <= 1 ? v*100 : v).toPrecision(12)) : t; };
  try {
    const man = manLeer();
    if (man.some(m => m.er)) {
      man.forEach(m => { if (m.er) m.er = aPct(m.er); });
      localStorage.setItem('radar_manuales', JSON.stringify(man));
    }
  } catch {}
  try {
    const ed = JSON.parse(localStorage.getItem('radar_edits') || '{}') || {};
    const conEr = Object.keys(ed).filter(id => ed[id] && ed[id].erpct);
    if (conEr.length) {
      conEr.forEach(id => { ed[id].erpct = aPct(ed[id].erpct); });
      localStorage.setItem('radar_edits', JSON.stringify(ed));
    }
  } catch {}
};

export const abrirAlta = () => {
  $('cmpbox').innerHTML = `
    ${cabeceraModal('Agregar creador a mano', `Para el que llegó por Instagram, por un contacto o por scouting de la calle,
        y todavía no está en ninguna planilla. Queda guardado en este navegador y se puede
        exportar para subirlo a la base.`)}
    <div class="nfobody">
      <div class="campos alta">
        ${MAN_CAMPOS.map(([k,l,ph,req,opts,tipo]) => `<label>
          <span class="eyebrow">${esc(l)}${req ? ' *' : ''}</span>
          ${opts ? `<select id="ma_${k}">${opts.map(o =>
              `<option value="${o}">${esc(RED[o]||o)}</option>`).join('')}</select>`
            : `<input id="ma_${k}" type="${tipo||'text'}" placeholder="${esc(ph||'')}">`}
          ${k === 'er' ? '<em class="edorig" id="maErLee"></em>' : ''}
        </label>`).join('')}
      </div>
      <div style="margin-top:18px">
        <span class="eyebrow" style="display:block;margin-bottom:8px">Personalidad</span>
        <div class="perschips" id="maPers">
          ${PERS_OPC.map(v => `<button class="pchip2" data-mapers="${esc(v)}">${esc(v)}</button>`).join('')}
        </div>
      </div>
      <p class="nota" id="maAviso" style="margin:16px 0 0"></p>
      <div class="fbtns" style="margin-top:16px">
        <button class="pbtn" id="maGuardar">Guardar creador</button>
        <button class="pbtn sec" id="maCancelar">Cancelar</button>
      </div>
    </div>`;
  $('cmpw').classList.add('on'); sfx('abrir');
  $('cmpX').onclick = $('maCancelar').onclick = cerrarDuelo;
  $('ma_er').oninput = ev => { $('maErLee').innerHTML = erLectura(ev.target.value); };
  const elegidas = new Set();
  $('maPers').onclick = e => {
    const b = e.target.closest('[data-mapers]'); if (!b) return;
    const v = b.dataset.mapers;
    elegidas.has(v) ? elegidas.delete(v) : elegidas.add(v);
    b.classList.toggle('on', elegidas.has(v)); sfx('tick');
  };
  $('maGuardar').onclick = () => {
    const m = {};
    MAN_CAMPOS.forEach(([k]) => { const e = $('ma_'+k); if (e && e.value.trim()) m[k] = e.value.trim(); });
    if (!m.u || !m.seg) { $('maAviso').innerHTML =
      '<b style="color:var(--bad)">Falta el usuario o los seguidores.</b> Son los dos mínimos para que la plantilla tenga sentido.'; return; }
    if (m.er && erDesdePct(m.er) == null) { $('maAviso').innerHTML = ER_NO_SE_ENTIENDE; return; }
    if (m.er) m.er = erGuardable(m.er);
    const u = m.u.replace(/^@/,'');
    // Se compara normalizado (igual que la fusión) y contra todas las redes: "Foo" ya está si
    // la base tiene "foo", y también si ese usuario solo aparece en otra de sus cuentas.
    const nu = normU0(u);
    if (P.some(p => normU0(p.u) === nu || (p.cuentas || []).some(c => normU0(c.u) === nu))) {
      $('maAviso').innerHTML =
      `<b style="color:var(--bad)">Ya existe <i>${esc(u)}</i> en la base.</b> Búscalo en Creadores y complétalo ahí.`; return; }
    const lista = manLeer(); lista.push(m); manGuardar(lista);
    const p = prepararPersona(manAPersona(m));
    if (elegidas.size) { PERS[p.id] = [...elegidas]; persGuardar(); }
    agregarPersona(p);
    USO.altas = (USO.altas||0) + 1; usoGuardar();
    cerrarDuelo(); sfx('listo');
    F.q = u; $('q').value = u; primeraPagina(); render();
    setTimeout(() => abrir(p.id), 260);
  };
};

/* ================= EDITAR LA PLANTILLA ================= */
// El equipo conoce cosas que ningún export trae: la foto, el nombre real, el celular, la tarifa.
// Acá puede completarlas o corregirlas sin tocar la base. Lo editado a mano gana sobre lo cargado
// y queda marcado, para que después se pueda distinguir qué es medido y qué es de la casa.
export const editLeer = () => store.get('radar_edits', {});
// Se lee al montar (montarAltaEditor): antes tiene que correr la migración del engagement.
export let EDITS = {};
const editPeso = () => (store.getTexto('radar_edits') || '').length;
const editGuardar = () => store.set('radar_edits', EDITS);   // false con la cuota llena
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
const ED_CONTACTO = new Set(['telefono','email','rut','direccion','comuna','nicho','tarifa']);
// Lo que la edición pisa en la persona. Se guarda una copia la primera vez que se edita a
// alguien, porque después p ya trae lo editado encima y el original se pierde: lo necesitan
// el "en la base:" del editor y la vuelta atrás cuando se vacía un campo. erOk no va en la
// copia: depende del tope de la configuración, que puede cambiar después, y se recalcula.
const ED_PISA = ['foto','nom','u','ini','seg','tramo','tier','er','er_decl',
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
  if (e.foto) p.foto = e.foto;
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
  if (e.nota) p.contacto.nota_equipo = e.nota;
  p.ficha_envio = (p.contacto.rut && p.contacto.direccion && p.contacto.telefono) ? 1 : p.ficha_envio;
  if (e.email) p.tiene_email = 1;
};
// Las personas fusionadas heredan un solo id. Lo que el equipo guardó con el id de la otra red
// (ediciones, personalidad, análisis de audiencia, propuestas) se migra una vez al id vigente.
const migrarIdsFundidos = () => {
  const mapa = {};
  P.forEach(p => (p.ids || []).forEach(id => { if (id !== p.id) mapa[id] = p.id; }));
  const viejos = Object.keys(mapa); if (!viejos.length) return;
  let e = false, pr = false;
  viejos.forEach(v => {
    const n = mapa[v];
    if (EDITS[v]) { EDITS[n] = Object.assign({}, EDITS[v], EDITS[n] || {}); delete EDITS[v]; e = true; }
    if (PERS[v])  { PERS[n] = [...new Set([...(PERS[v] || []), ...(PERS[n] || [])])]; delete PERS[v]; pr = true; }
  });
  try {
    if (e) localStorage.setItem('radar_edits', JSON.stringify(EDITS));
    if (pr) localStorage.setItem('radar_pers', JSON.stringify(PERS));
    // Análisis de audiencia: radar_aud_<id>|<red>. Las claves se juntan antes de tocar nada:
    // guardar y borrar mientras se recorre localStorage por índice se salta claves.
    Object.keys(localStorage).filter(k => k.startsWith('radar_aud_')).forEach(k => {
      const [id, red] = k.slice(10).split('|'); if (!mapa[id]) return;
      const nk = 'radar_aud_' + mapa[id] + '|' + red;
      if (!localStorage.getItem(nk)) localStorage.setItem(nk, localStorage.getItem(k));
      localStorage.removeItem(k);
    });
    // propuestas: listas de ids
    const props = JSON.parse(localStorage.getItem('radar_propuestas') || '[]');
    let tocado = false;
    props.forEach(x => { if (Array.isArray(x.ids)) x.ids = x.ids.map(id => { if (mapa[id]) { tocado = true; return mapa[id]; } return id; }); });
    if (tocado) localStorage.setItem('radar_propuestas', JSON.stringify(props));
  } catch {}
};

// ---------- redimensionar la foto en el navegador ----------
// Una foto de teléfono son 3 MB y el almacenamiento del navegador tiene 5. Se recorta a
// cuadrado y se baja a 256 px antes de guardarla: quedan unos 10 KB por creador.
const fotoAData = archivo => new Promise((res, rej) => {
  const fr = new FileReader();
  fr.onerror = () => rej(new Error('no se pudo leer el archivo'));
  fr.onload = () => {
    const im = new Image();
    im.onerror = () => rej(new Error('el archivo no es una imagen válida'));
    im.onload = () => {
      const L = 256, cv = document.createElement('canvas');
      cv.width = cv.height = L;
      const cx = cv.getContext('2d');
      const lado = Math.min(im.width, im.height);
      cx.drawImage(im, (im.width-lado)/2, (im.height-lado)/2, lado, lado, 0, 0, L, L);
      let d = cv.toDataURL('image/webp', 0.72);
      if (d.length > 60000 || d.slice(0,15).indexOf('webp') < 0)
        d = cv.toDataURL('image/jpeg', 0.68);
      res(d);
    };
    im.src = fr.result;
  };
  fr.readAsDataURL(archivo);
});

export const abrirEditor = id => {
  const p = PID.get(id); if (!p) return;
  const e = EDITS[id] || {};
  const val = k => e[k] != null ? e[k] : '';
  const orig = k => edOrig(p, k);
  $('cmpbox').innerHTML = `
    ${cabeceraModal(`Editar la plantilla de ${esc(p.u)}`, `Lo que escribas acá manda sobre lo que trae la base, y queda marcado como
        dato del equipo. Vacío significa "no lo toques": se sigue usando el valor cargado.`)}
    <div class="nfobody">
      <div class="edfoto">
        <div class="edprev" id="edPrev">${(e.foto || p.foto)
          ? `<img src="${esc(e.foto || p.foto)}" alt="">`
          : `<span class="ini">${esc(p.ini)}</span>`}</div>
        <div class="edfbtns">
          <span class="eyebrow">Foto</span>
          <p class="nota" style="margin:4px 0 9px">Se recorta a cuadrado y se guarda a 256 px,
            unos 10 KB. Queda en este navegador.</p>
          <div class="fbtns">
            <label class="pbtn sec" style="cursor:pointer">Elegir imagen
              <input type="file" id="edFoto" accept="image/*" style="display:none"></label>
            ${(e.foto) ? '<button class="pbtn sec" id="edQuitarFoto">Quitar la foto</button>' : ''}
          </div>
          <p class="nota" id="edFotoMsg" style="margin:9px 0 0"></p>
        </div>
      </div>
      <div class="campos alta" style="margin-top:20px">
        ${ED_CAMPOS.filter(c => c[2] !== 'area').map(([k,l,t,ph]) => `<label>
          <span class="eyebrow">${esc(l)}</span>
          <input id="ed_${k}" type="${t === 'numero' ? 'number' : 'text'}"
            value="${esc(val(k))}" placeholder="${esc(ph)}">
          <em class="edorig">${orig(k) != null && orig(k) !== ''
            ? 'en la base: ' + esc(String(orig(k)))
            : 'la base no lo tiene'}</em>
          ${k === 'seg' && p.cuentas.length > 1
            ? `<em class="edorig">Son ${p.cuentas.length} redes sumadas: lo que escribas
                 reemplaza el total y no cambia los seguidores de cada red.</em>`
            : ''}
          ${k === 'erpct' ? `<em class="edorig" id="edErLee">${erLectura(val(k))}</em>` : ''}
        </label>`).join('')}
      </div>
      <label style="display:block;margin-top:14px"><span class="eyebrow">Nota del equipo</span>
        <textarea id="ed_nota" rows="3" style="width:100%;margin-top:4px"
          placeholder="Lo que hay que saber antes de escribirle">${esc(val('nota'))}</textarea></label>
      <p class="nota" id="edAviso" style="margin:14px 0 0"></p>
      <div class="fbtns" style="margin-top:16px">
        <button class="pbtn" id="edGuardar">Guardar cambios</button>
        <button class="pbtn sec" id="edCancelar">Cancelar</button>
        ${Object.keys(e).length ? '<button class="pbtn sec" id="edBorrar">Borrar todo lo editado</button>' : ''}
      </div>
      <p class="nota" style="margin:14px 0 0">Guardado en este navegador:
        <b>${Math.round(editPeso()/1024)} KB</b> de unos 5.000 disponibles ·
        ${Object.keys(EDITS).length} ${Object.keys(EDITS).length === 1 ? 'plantilla editada' : 'plantillas editadas'}.
        Cuando la plataforma tenga cuentas, esto se comparte con el equipo.</p>
    </div>`;
  $('cmpw').classList.add('on'); sfx('abrir');
  $('cmpX').onclick = $('edCancelar').onclick = cerrarDuelo;
  $('ed_erpct').oninput = ev => { $('edErLee').innerHTML = erLectura(ev.target.value); };
  let fotoNueva = e.foto || null;
  $('edFoto').onchange = async ev => {
    const a = ev.target.files?.[0]; if (!a) return;
    $('edFotoMsg').textContent = 'Procesando…';
    try {
      fotoNueva = await fotoAData(a);
      $('edPrev').innerHTML = `<img src="${fotoNueva}" alt="">`;
      $('edFotoMsg').innerHTML = `Lista: <b>${Math.round(fotoNueva.length/1024)} KB</b>.
        Se guarda al apretar Guardar cambios.`;
      sfx('tick');
    } catch(err) { $('edFotoMsg').innerHTML =
      `<b style="color:var(--bad)">${esc(err.message)}</b>`; }
  };
  const bq = $('edQuitarFoto');
  if (bq) bq.onclick = () => { fotoNueva = null;
    $('edPrev').innerHTML = `<span class="ini">${esc(p.ini)}</span>`;
    $('edFotoMsg').textContent = 'La foto se quita al guardar.'; sfx('menos'); };
  const bb = $('edBorrar');
  if (bb) bb.onclick = () => {
    delete EDITS[id]; editGuardar();
    sfx('menos'); cerrarDuelo();
    $('edAviso') && ($('edAviso').textContent = '');
    location.reload();   // lo más honesto: los derivados vuelven a su valor original
  };
  $('edGuardar').onclick = () => {
    const nuevo = {};
    ED_CAMPOS.forEach(([k]) => { const el = $('ed_'+k);
      if (el && el.value.trim()) nuevo[k] = el.value.trim(); });
    if (fotoNueva) nuevo.foto = fotoNueva;
    if (nuevo.rut && !rutValido(nuevo.rut)) {
      $('edAviso').innerHTML = `<b style="color:var(--bad)">El RUT no valida.</b>
        El dígito verificador no calza con el número. Revísalo antes de guardar.`;
      return;
    }
    if (nuevo.seg && +nuevo.seg <= 0) {
      $('edAviso').innerHTML = '<b style="color:var(--bad)">Los seguidores tienen que ser mayores que cero.</b>';
      return;
    }
    if (nuevo.erpct && erDesdePct(nuevo.erpct) == null) { $('edAviso').innerHTML = ER_NO_SE_ENTIENDE; return; }
    if (nuevo.erpct) nuevo.erpct = erGuardable(nuevo.erpct);
    const antes = EDITS[id];
    // Si no quedó ningún campo, no hay nada editado: se borra la edición en vez de guardar solo
    // la fecha, que dejaría a la persona contada como editada y con "Borrar todo lo editado".
    if (Object.keys(nuevo).length) {
      nuevo.fecha = new Date().toLocaleDateString('es-CL');
      EDITS[id] = nuevo;
    } else delete EDITS[id];
    if (!editGuardar()) {
      EDITS[id] = antes;
      $('edAviso').innerHTML = `<b style="color:var(--bad)">No cabe en el navegador.</b>
        El almacenamiento local está lleno. Quita fotos de otras plantillas o exporta lo editado
        antes de seguir.`;
      return;
    }
    aplicarEdit(p);
    USO.edits = (USO.edits||0) + 1; usoGuardar();
    cerrarDuelo(); sfx('listo');
    render();
    setTimeout(() => abrir(id), 200);
  };
};

// Lo guardado entra a P en el orden de siempre: se migra el engagement viejo, entran los
// manuales, se leen las ediciones, se migran los ids de las fusionadas y se aplican las
// ediciones. main.js lo monta antes que Crear campaña, que ya ve a P completo.
export const montarAltaEditor = () => {
  $('bAlta').onclick = () => { sfx('abrir'); abrirAlta(); };
  migrarErV2();
  // los manuales se enchufan a la base al arrancar
  manLeer().forEach(m => { if (!P.some(p => p.id === 'man:' + (m.u||'').replace(/^@/,''))) agregarPersona(prepararPersona(manAPersona(m))); });
  EDITS = editLeer();
  migrarIdsFundidos();
  P.forEach(aplicarEdit);
  acciones({
    // las etiquetas de personalidad de la ficha
    personalidad: el => { persToggle(el.dataset.pers, el.dataset.v);
      const on = persDe(el.dataset.pers).includes(el.dataset.v);
      el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on));
      sfx('tick'); render(); },
  });
};
