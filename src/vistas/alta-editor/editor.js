// Alta y editor (vistas/alta-editor.js): el editor de la plantilla ("Editar plantilla"). La foto, los datos de
// contacto, la lista de redes (escribe `cuentas`) y "Borrar todo lo editado". Lo editado vive en ediciones.js (EDITS,
// aplicarEdit).
import { esc, avisoNumero } from '../../ui/formato.js';
import { guardando } from '../../ui/guardado.js';
import { guardarEdiciones, guardarCuentas, subirFoto, borrarFoto, guardarContacto } from '../../datos/trabajo.js';
import { filasEdicion, correccionesDe, textoBorrarCorrecciones, separarContacto } from '../../calculo/ediciones.js';
import { imgFoto } from '../../ui/fotos.js';
import { FOTO_LADO, validarEntrada, validarSalida } from '../../calculo/fotos.js';
import { cabeceraModal } from '../../ui/modal.js';
import { avisarCampo } from '../../ui/aviso-campo.js';
import { prepararCamposNum, leerCampoNum, revisarCampoNum } from '../../ui/campos-num.js';
import { $ } from '../../ui/dom.js';
import { RED, logo } from '../../ui/redes.js';
import { sfx } from '../../ui/sonido.js';
import { rutValido } from '../../calculo/rut.js';
import { normU0, personaDeCuenta } from '../../calculo/personas.js';
import { linkDeRed } from '../../calculo/alta-manual.js';
import { P, PID, T, YO, personasCambiaron, esAdmin, ponerContactos } from '../../app/estado.js';
import { registrar } from '../../datos/actividad.js';
import { render } from '../creadores.js';
import { abrir } from '../ficha.js';
import { avisar } from '../../ui/avisos.js';
import { textoAviso } from '../../calculo/avisos.js';
import { abrirModal, cerrarDuelo } from '../duelo.js';
import { EDITS, edOrig, aplicarEdit, estadoContacto, pedirContacto, ponerEdicion, volverEdicion, volverContacto }
  from './ediciones.js';

/* ================= EDITAR LA PLANTILLA ================= */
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
// Lo que el editor ya no edita (S35): el usuario pasa a la lista de redes, y los seguidores y el engagement los trae
// el importador. Una edición vieja de estos campos sigue valiendo (aplicarEdit) y se conserva al guardar.
const ED_NO_EDITA = new Set(['u','seg','erpct']);
// S86: lo que el editor no muestra y conserva al guardar: lo de arriba y la nota (las notas van al Historial)
const ED_NO_MUESTRA = new Set([...ED_NO_EDITA, 'nota']);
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
  const link = linkDeRed;   // calculo/alta-manual.js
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

// La confirmación de "Borrar todo lo editado": cuántas correcciones, cuáles y que se puede deshacer.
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
  const campos = ED_CAMPOS.filter(([k]) => !ED_NO_MUESTRA.has(k));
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
    ED_CAMPOS.forEach(([k]) => { if (ED_NO_MUESTRA.has(k)) return; const el = $('ed_'+k);
      if (el && el.value.trim()) nuevo[k] = el.value.trim(); });
    // esos campos no están en pantalla: lo editado antes se conserva tal cual
    ED_NO_MUESTRA.forEach(k => { if (e[k] != null && e[k] !== '') nuevo[k] = e[k]; });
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
