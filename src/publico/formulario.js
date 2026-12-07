// S55 · El formulario para creadores (/p/form/<token>): lo pinta src/publico/main.js en #pubContenido cuando el
// enlace es válido.
//
// El creador lo abre en el celular. Ve lo justo de la campaña (marca, nombre, fechas, plataformas, formatos,
// keywords y los do/don'ts: public.formulario_publico) y responde ¿aceptas? Sí / No. Si acepta, deja sus datos de
// envío —etiquetas siempre visibles, el teclado que corresponde y autocompletar— con validación al salir de cada
// campo (y en vivo una vez que hubo un error), una casilla de consentimiento con para qué se usan los datos y un solo
// botón. Al enviar (public.enviar_formulario) queda "Recibido", que NO muestra lo enviado. Si algo falla, lo escrito
// se conserva. Los límites son los de calculo/formulario.js, que la base vuelve a revisar.
//
// S95: la dirección va por partes y validada: Región (select) → Comuna (combobox de ui/combobox.js con las comunas
// de esa región; "provi" encuentra Providencia, sin tildes) → Calle, Número, Depto / casa y Referencia para el
// courier (estas dos, opcionales) y un celular chileno. Si la campaña lo pide (formulario_publico: `variantes` y
// `aprobacion`), una pregunta por variante (Talla, Color…) y la casilla "Entiendo que no publico nada sin la
// aprobación de la marca". Cada error va junto a su campo (aria-describedby) y, si el envío no pasa, un resumen
// arriba dice cuántos datos revisar y cuáles.
//
// S105: la calle que el creador escribió a mano no se parte nunca ("Pasaje 7" es un nombre): solo lo que dejó el
// autocompletar se separa en Calle y Número (origenEscritura), en el mismo `input`: el de Chrome llena Calle desde
// otro campo, sin enfocarla. El corrector del navegador sobre lo ya escrito no cuenta como autocompletar (BUG-7, S116).
// Si lo escrito termina en número, bajo Calle se ofrece
// "¿El 1520 es el número? Pasarlo a Número" y nada cambia hasta que lo toque. "No, gracias" no agradece antes de
// enviar: eso lo dice Recibido. Los errores de campo no son regiones vivas (van en aria-describedby) y el resumen de
// arriba se escribe solo al enviar.
import { rpcPublica } from '../datos/cliente-publico.js';
import { CAMPOS_ENVIO, LIMITES, validarCampo, validarEnvio, motivoEnvio, periodoTexto, resumenErrores,
  separarNumero, origenEscritura } from '../calculo/formulario.js';
import { REGIONES_CL, comunasDeRegion } from '../calculo/comunas-cl.js';
import { combobox } from '../ui/combobox.js';
import '../estilos/formulario-publico.css';
import { esc } from '../ui/escape.js';

const RED = { INSTA: 'Instagram', TIK_TOK: 'TikTok', YOUTUBE: 'YouTube', TWEET: 'X' };

/** Cómo se pide cada campo de texto (la región y la comuna se arman aparte). */
const CAMPO = {
  nombre: { lbl: 'Nombre y apellido', auto: 'name', tipo: 'text', ayuda: 'De quien recibe el producto.' },
  calle: { lbl: 'Calle', auto: 'address-line1', tipo: 'text', ayuda: '' },
  numero: { lbl: 'Número', auto: 'off', tipo: 'text', ayuda: 'Si no tiene, escribe S/N.' },
  depto: { lbl: 'Depto / casa', auto: 'address-line2', tipo: 'text', ayuda: '' },
  referencia: { lbl: 'Referencia para el courier', auto: 'off', tipo: 'text',
    ayuda: 'Por ejemplo, el color del portón o a quién preguntar.' },
  telefono: { lbl: 'Celular', auto: 'tel', tipo: 'tel', ayuda: 'Para que el courier te ubique: +56 9 y 8 dígitos.' },
};
const OPCIONAL = new Set(['depto', 'referencia']);
/** Primer toque: si tras soltar el dedo no llega el clic (toque largo), lo que esperaba se pinta a este rato. */
const SOLTAR_MS = 600;

/** El nombre de cada dato en el resumen de errores. */
export const ETIQUETAS = Object.freeze({
  nombre: 'Nombre', region: 'Región', comuna: 'Comuna', calle: 'Calle', numero: 'Número', depto: 'Depto / casa',
  referencia: 'Referencia', telefono: 'Celular', aprobacion: 'Aprobación de la marca', consiente: 'Consentimiento',
});

/** La casilla de "no publico sin aprobación" (solo si la campaña la pide). */
export const TEXTO_APROBACION = 'Entiendo que no publico nada sin la aprobación de la marca';
const NOTA_APROBACION = 'Esta campaña pide aprobación: antes de publicar, la marca revisa tu contenido.';
const CONSENTIMIENTO = 'Acepto que Von Raab use estos datos solo para enviarme el producto de esta campaña.';
const PRIVACIDAD = 'Los ve solo el equipo de Von Raab que coordina el envío. No se publican.';
const SIN_CONSENTIMIENTO = 'Marca la casilla para que podamos usar tus datos en el envío.';

/** @typedef {{nombre: string, opciones: string[]}} Variante */

/**
 * Las comunas de una región como opciones del combobox, en orden alfabético.
 * @param {string} regionCut @returns {{v: string, l: string}[]}
 */
export const opcionesComuna = regionCut => comunasDeRegion(regionCut).map(c => ({ v: c.cut, l: c.comuna }));

/**
 * Los campos que la base dijo que no pasan, con los nombres de la página: `variantes` marca cada pregunta de
 * variante (`variante_<i>`); lo que la página no conoce, fuera.
 * @param {unknown} campos @param {readonly Variante[]} variantes
 * @returns {string[]}
 */
export const marcasDelServidor = (campos, variantes) => (Array.isArray(campos) ? campos : []).flatMap(c =>
  c === 'variantes' ? variantes.map((_, i) => `variante_${i}`)
    : CAMPOS_ENVIO.includes(c) || c === 'aprobacion' ? [c] : []);

const lista = (titulo, items, clase) => items?.length
  ? `<div class="fc-bloque ${clase}"><h3>${esc(titulo)}</h3><ul>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
const chips = (titulo, items) => items?.length
  ? `<div class="fc-fila"><span class="fc-lbl">${esc(titulo)}</span><span class="fc-chips">${items.map(x => `<span class="fc-chip">${esc(x)}</span>`).join('')}</span></div>` : '';

const briefHTML = f => `
  <article class="fc-brief" aria-labelledby="fcCamp">
    ${f.marca ? `<p class="fc-marca">${esc(f.marca)}</p>` : ''}
    <h2 class="fc-camp" id="fcCamp">${esc(f.campana)}</h2>
    ${periodoTexto(f.desde, f.hasta) ? `<p class="fc-fechas">${esc(periodoTexto(f.desde, f.hasta))}</p>` : ''}
    ${f.usuario ? `<p class="fc-para">Invitación para <b>@${esc(f.usuario)}</b></p>` : ''}
    ${chips('Dónde', (f.plataformas || []).map(r => RED[r] || r))}
    ${chips('Formatos', f.formatos)}
    ${chips('Keywords', f.keywords)}
    ${lista('Qué sí', f.dos, 'si')}
    ${lista('Qué no', f.donts, 'no')}
    ${f.aprobacion ? `<p class="fc-aprob-nota">${esc(NOTA_APROBACION)}</p>` : ''}
  </article>`;

// S105 (P4): sin aria-live: cada error ya está en el aria-describedby de su campo y se lee al llegar a él
const errHTML = c => `<span class="fc-err" id="fc_${c}_err"></span>`;

/** P1: lo que se ofrece bajo Calle si lo escrito a mano termina en número (vacío y escondido si no). */
const sugerenciaHTML = () => `<p class="fc-sug" id="fc_calle_sug" hidden><span id="fc_calle_sug_txt"></span>
    <button type="button" class="fc-sug-btn" data-accion="fc-pasar-numero">Pasarlo a Número</button></p>`;

const campoHTML = c => {
  const d = CAMPO[c], id = `fc_${c}`, max = LIMITES[c].max;
  const ayuda = d.ayuda ? `<span class="fc-ayuda" id="${id}_ayuda">${esc(d.ayuda)}</span>` : '';
  const desc = `${d.ayuda ? `${id}_ayuda ` : ''}${c === 'calle' ? `${id}_sug_txt ` : ''}${id}_err`;
  const teclado = c === 'telefono' ? ' inputmode="tel" autocapitalize="off" placeholder="+56 9 1234 5678"'
    : c === 'numero' ? ' autocapitalize="characters"' : ' autocapitalize="words"';
  return `<div class="fc-campo fc-c-${c}" data-campo="${c}">
    <label for="${id}">${esc(d.lbl)}${OPCIONAL.has(c) ? ' <span class="fc-opc">(opcional)</span>' : ''}</label>
    <input id="${id}" name="${c}" type="${d.tipo}" autocomplete="${d.auto}" maxlength="${max}"
      aria-describedby="${desc}"${OPCIONAL.has(c) ? '' : ' required aria-required="true"'}${teclado}>
    ${ayuda}${c === 'calle' ? sugerenciaHTML() : ''}${errHTML(c)}
  </div>`;
};

const regionHTML = () => `<div class="fc-campo" data-campo="region">
    <label for="fc_region">Región</label>
    <select id="fc_region" name="region" autocomplete="address-level1" required aria-required="true"
      aria-describedby="fc_region_err">
      <option value="">Elige tu región</option>
      ${REGIONES_CL.map(r => `<option value="${esc(r.cut)}">${esc(r.nombre)}</option>`).join('')}
    </select>
    ${errHTML('region')}
  </div>`;

// el combobox lo arma la página dentro de #fc_comuna_cbx (su input es #fc_comuna)
const comunaHTML = () => `<div class="fc-campo" data-campo="comuna">
    <label for="fc_comuna">Comuna</label>
    <div class="fc-cbx" id="fc_comuna_cbx"></div>
    <span class="fc-ayuda" id="fc_comuna_ayuda">Escribe las primeras letras y elígela de la lista.</span>
    ${errHTML('comuna')}
  </div>`;

/** Una pregunta por variante: botones de radio con sus opciones. @param {Variante} v @param {number} i */
const varianteHTML = (v, i) => `<fieldset class="fc-campo fc-variante" data-campo="variante_${i}"
    aria-describedby="fc_variante_${i}_err">
    <legend>${esc(v.nombre)}</legend>
    <div class="fc-vopciones">
      ${v.opciones.map(o => `<label class="fc-vop"><input type="radio" name="variante_${i}" value="${esc(o)}"><span>${esc(o)}</span></label>`).join('')}
    </div>
    ${errHTML(`variante_${i}`)}
  </fieldset>`;

const aprobacionHTML = () => `<div class="fc-campo fc-check-caja fc-aprob" data-campo="aprobacion">
    <label class="fc-check"><input type="checkbox" id="fc_aprobacion" name="aprobacion" aria-describedby="fc_aprobacion_err">
      <span>${esc(TEXTO_APROBACION)}</span></label>
    ${errHTML('aprobacion')}
  </div>`;

/**
 * El HTML de la página (el brief y el formulario) según lo que devolvió formulario_publico.
 * @param {any} f @returns {string}
 */
export const pantallaHTML = f => {
  const variantes = /** @type {Variante[]} */ (Array.isArray(f.variantes) ? f.variantes : []);
  return `
  ${briefHTML(f)}
  <form class="fc-form" id="fcForm" novalidate>
    <div class="fc-resumen" id="fcResumen" role="alert" tabindex="-1" hidden></div>
    <fieldset class="fc-pregunta" aria-describedby="fc_acepta_err">
      <legend>¿Aceptas participar en esta campaña?</legend>
      <div class="fc-opciones">
        <label class="fc-opcion"><input type="radio" name="acepta" value="si"><span>Sí, acepto</span></label>
        <label class="fc-opcion"><input type="radio" name="acepta" value="no"><span>No, gracias</span></label>
      </div>
      ${errHTML('acepta')}
    </fieldset>
    <section class="fc-envio" id="fcEnvio" hidden aria-labelledby="fcEnvioTit">
      <h3 id="fcEnvioTit">¿Dónde te mandamos el producto?</h3>
      ${campoHTML('nombre')}
      ${regionHTML()}
      ${comunaHTML()}
      ${campoHTML('calle')}
      <div class="fc-par">${campoHTML('numero')}${campoHTML('depto')}</div>
      ${campoHTML('referencia')}
      ${campoHTML('telefono')}
      ${variantes.length ? `<h3 class="fc-sub">Elige tu producto</h3>${variantes.map(varianteHTML).join('')}` : ''}
      ${f.aprobacion ? aprobacionHTML() : ''}
      <div class="fc-campo fc-check-caja fc-consiente" data-campo="consiente">
        <label class="fc-check"><input type="checkbox" id="fc_consiente" name="consiente" aria-describedby="fc_priv fc_consiente_err">
          <span>${esc(CONSENTIMIENTO)}</span></label>
        <span class="fc-ayuda" id="fc_priv">${esc(PRIVACIDAD)}</span>
        ${errHTML('consiente')}
      </div>
    </section>
    <p class="fc-no" id="fcNo" hidden>${esc(ANTES_DEL_NO)}</p>
    <p class="fc-aviso" id="fcAviso" role="alert" hidden></p>
    <button class="pub-btn fc-enviar" type="submit" id="fcEnviar" hidden>Enviar</button>
  </form>`;
};

/** P3: lo que dice "No, gracias" antes de enviar. El agradecimiento va en Recibido, cuando ya llegó. */
const ANTES_DEL_NO = 'Toca Enviar respuesta para avisarle al equipo.';

const recibidoHTML = acepta => `
  <div class="fc-recibido" id="fcRecibido" tabindex="-1">
    <span class="fc-ok" aria-hidden="true"></span>
    <h2>Recibido</h2>
    <p>${acepta
      ? 'Gracias. El equipo de Von Raab ya tiene tus datos para el envío y te escribirá si falta algo.'
      : 'Gracias por avisar. Ya le contamos al equipo de Von Raab. Si cambias de idea, escríbele a tu contacto.'}</p>
  </div>`;

/**
 * Pinta el formulario en `el`.
 * @param {HTMLElement} el @param {{token: string}} d
 */
export const pintar = async (el, { token }) => {
  el.setAttribute('aria-busy', 'true');
  el.innerHTML = '<div class="pub-esq" aria-hidden="true"><span></span><span></span><span></span></div>';
  let f;
  try { f = await rpcPublica('formulario_publico', { p_token: token }); }
  catch { f = undefined; }
  el.setAttribute('aria-busy', 'false');
  if (!f) {
    el.innerHTML = `<p class="fc-aviso" role="alert">${f === null
      ? 'Este formulario ya no está disponible. Pídele uno nuevo a tu contacto en Von Raab.'
      : 'No pudimos cargar el formulario. Revisa tu conexión y vuelve a abrir el enlace.'}</p>`;
    return;
  }
  el.innerHTML = pantallaHTML(f);
  enganchar(el, token, f);
};

const enganchar = (el, token, f) => {
  const variantes = /** @type {Variante[]} */ (Array.isArray(f.variantes) ? f.variantes : []);
  const campana = { variantes, aprobacion: f.aprobacion === true };
  const form = /** @type {HTMLFormElement} */ (el.querySelector('#fcForm'));
  const envio = /** @type {HTMLElement} */ (el.querySelector('#fcEnvio'));
  const no = /** @type {HTMLElement} */ (el.querySelector('#fcNo'));
  const boton = /** @type {HTMLButtonElement} */ (el.querySelector('#fcEnviar'));
  const aviso = /** @type {HTMLElement} */ (el.querySelector('#fcAviso'));
  const resumen = /** @type {HTMLElement} */ (el.querySelector('#fcResumen'));
  const region = /** @type {HTMLSelectElement} */ (el.querySelector('#fc_region'));
  const input = c => /** @type {HTMLInputElement} */ (el.querySelector(`#fc_${c}`));
  const tocados = new Set();
  let enviando = false;
  // P1: de dónde salió lo último que entró a la calle, y si hubo una tecla desde el input anterior
  let origenCalle = /** @type {'autocompletar'|'mano'} */ ('mano');
  let teclaCalle = false;
  let escritaCalle = false;   // BUG-7: algo ya entró a mano en Calle; un reemplazo después es el corrector
  const sug = /** @type {HTMLElement} */ (el.querySelector('#fc_calle_sug'));
  const sugTxt = /** @type {HTMLElement} */ (el.querySelector('#fc_calle_sug_txt'));
  const ocultarSugerencia = () => { sug.hidden = true; sugTxt.textContent = ''; };
  /** Lo escrito a mano termina en número y Número está vacío: se pregunta, sin mover nada. */
  const sugerir = () => {
    const s = origenCalle === 'mano' && !input('numero').value.trim() ? separarNumero(input('calle').value) : null;
    if (!s) { ocultarSugerencia(); return; }
    sugTxt.textContent = `¿El ${s.numero} es el número?`;
    sug.hidden = false;
  };

  /** Lo que dejó el autocompletar en Calle, con Número vacío, se parte: el número va a su campo. */
  const separarCalle = () => {
    const calle = input('calle'), numero = input('numero');
    if (numero.value.trim()) return false;
    const s = separarNumero(calle.value, { aMano: origenCalle === 'mano' });
    if (!s) return false;
    calle.value = s.calle; numero.value = s.numero; tocados.add('numero'); revisar('numero'); ocultarSugerencia();
    return true;
  };

  /** Lo que hay en cada campo de envío (de la comuna, su CUT). */
  const valor = c => c === 'comuna' ? comuna.valor() : c === 'region' ? region.value : input(c).value;
  /** El control al que va el foco de un campo. */
  const control = c => /** @type {HTMLElement | null} */ (c === 'comuna' ? comuna.input
    : c.startsWith('variante_') ? el.querySelector(`input[name="${c}"]`) : el.querySelector(`#fc_${c}`));
  const etiqueta = c => c.startsWith('variante_') ? variantes[+c.slice(9)]?.nombre || 'Variante' : ETIQUETAS[c] || c;

  const acepta = () => {
    const v = /** @type {RadioNodeList} */ (form.elements.namedItem('acepta')).value;
    return v === 'si' ? true : v === 'no' ? false : null;
  };
  const marcar = (c, msg) => {
    const caja = el.querySelector(`[data-campo="${c}"]`);
    const err = el.querySelector(`#fc_${c}_err`);
    if (err) err.textContent = msg;
    caja?.classList.toggle('mal', !!msg);
    const ctl = c.startsWith('variante_') ? caja : control(c);
    ctl?.setAttribute('aria-invalid', msg ? 'true' : 'false');
    // S105 (P4): el resumen de arriba (role=alert) se escribe solo al enviar: reescribirlo mientras se corrige lo vuelve
    // a anunciar encima de lo que se escribe. Cuando ya no queda nada que revisar, se va, sin cambiar su texto.
    if (!resumen.hidden && !el.querySelectorAll('#fcEnvio [data-campo].mal').length) resumen.hidden = true;
  };
  const revisar = c => { const msg = validarCampo(c, valor(c), { region: region.value }); marcar(c, msg); return msg; };
  const ocultarAvisos = () => { aviso.hidden = true; aviso.textContent = ''; resumen.hidden = true; resumen.textContent = ''; };
  const mostrarResumen = campos => {
    resumen.textContent = resumenErrores(campos.map(etiqueta));
    resumen.hidden = !campos.length;
  };

  // la comuna: un combobox con las comunas de la región elegida; sin región, apagado
  const comuna = combobox(/** @type {HTMLElement} */ (el.querySelector('#fc_comuna_cbx')), {
    id: 'fc_comuna', opciones: [], completar: true, nada: 'Ninguna comuna de esta región se llama así',
    unidad: ['comuna', 'comunas'],
    placeholder: 'Primero elige la región',
    alElegir: () => { tocados.add('comuna'); revisar('comuna'); },
  });
  comuna.input.setAttribute('aria-describedby', 'fc_comuna_ayuda fc_comuna_err');
  comuna.input.setAttribute('aria-required', 'true');
  comuna.input.setAttribute('autocomplete', 'address-level2');
  comuna.input.disabled = true;

  // la región elegida filtra las comunas; si cambia, la comuna se vuelve a elegir
  region.addEventListener('change', () => {
    tocados.add('region'); revisar('region');
    const ops = opcionesComuna(region.value);
    comuna.opciones(ops);
    comuna.input.disabled = !region.value;
    comuna.input.placeholder = region.value ? 'Escribe tu comuna' : 'Primero elige la región';
    if (comuna.valor() && !ops.some(o => o.v === comuna.valor())) comuna.fijar('');
    if (tocados.has('comuna')) revisar('comuna');
  });

  form.addEventListener('change', e => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t.name === 'acepta') {
      const si = acepta() === true;
      envio.hidden = !si; no.hidden = si; boton.hidden = false;
      boton.textContent = si ? 'Enviar mis datos' : 'Enviar respuesta';
      const errA = el.querySelector('#fc_acepta_err'); if (errA) errA.textContent = '';
      ocultarAvisos();
      if (si) input('nombre').focus({ preventScroll: false });
    } else if (t.name === 'consiente' && t.checked) marcar('consiente', '');
    else if (t.name === 'aprobacion' && t.checked) marcar('aprobacion', '');
    else if (t.name.startsWith('variante_')) marcar(t.name, '');
  });
  // Primer toque: lo que cambia al salir de un campo (su error, la pregunta bajo Calle) espera a que termine el toque
  // que sacó el foco. Con el dedo, el foco sale en el mousedown, cuando pointerdown y pointerup ya pasaron: si el error
  // se pinta ahí, lo de abajo baja (27 px a 390) antes del mouseup y el clic cae en la caja de al lado, no en la
  // casilla o en Enviar. Se pinta en el clic: su blanco ya quedó fijo en el mouseup (lo que sigue, marcar la casilla o
  // enviar, no vuelve a mirar dónde está el dedo). No con un setTimeout: tras un toque Chrome atrasa los timers mientras
  // llegan otras entradas. Si el toque era para desplazar, en el pointercancel; si tras soltar no llega el clic (toque
  // largo), al rato. Con teclado no hay toque: sale al salir, como siempre.
  const raiz = el.ownerDocument ?? el;
  let tocando = false, reloj = /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined);
  /** @type {(() => void)[]} */ const pendientes = [];
  const soltar = () => { tocando = false; clearTimeout(reloj); pendientes.splice(0).forEach(fn => fn()); };
  /** @param {() => void} fn */
  const trasElToque = fn => { if (tocando) pendientes.push(fn); else fn(); };
  raiz.addEventListener('pointerdown', () => { tocando = true; clearTimeout(reloj); }, true);
  raiz.addEventListener('pointerup', () => { clearTimeout(reloj); reloj = setTimeout(soltar, SOLTAR_MS); }, true);
  raiz.addEventListener('pointercancel', soltar, true);
  raiz.addEventListener('click', () => { if (tocando) soltar(); }, true);
  /** Si el formulario ya no está (llegó Recibido), lo pendiente no tiene dónde pintarse. */
  const enPagina = () => form.isConnected !== false;

  // validación al salir de cada campo; desde el primer error, en vivo mientras escribe
  form.addEventListener('focusout', e => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t === comuna.input) {
      // el combobox confirma lo escrito en su propio blur: se revisa después
      setTimeout(() => trasElToque(() => {
        if (enPagina() && (t.value.trim() || tocados.has('comuna'))) { tocados.add('comuna'); revisar('comuna'); }
      }));
      return;
    }
    const c = t.name;
    if (!CAMPOS_ENVIO.includes(c) || c === 'region') return;
    trasElToque(() => {
      if (!enPagina()) return;
      // el autocompletar del celular puede dejar "Calle Ficticia 123" en la calle: el número va a su campo. Lo escrito
      // a mano no se toca (P1: "Pasaje 7" es una calle); si termina en número, se pregunta.
      if (c === 'calle' && !separarCalle()) sugerir();
      if (t.value.trim() || tocados.has(c)) { tocados.add(c); revisar(c); }
    });
  });
  form.addEventListener('keydown', e => { if (e.target === input('calle')) teclaCalle = true; });
  form.addEventListener('input', e => {
    if (e.target === comuna.input) { tocados.add('comuna'); return; }   // escribió algo: al salir, se revisa
    const c = /** @type {HTMLInputElement} */ (e.target).name;
    if (c === 'calle') {
      origenCalle = origenEscritura(/** @type {InputEvent} */ (e).inputType, teclaCalle, escritaCalle);
      if (origenCalle === 'mano') escritaCalle = true;
      teclaCalle = false;
      ocultarSugerencia();
      // el autocompletar de Chrome llena Calle desde otro campo sin enfocarla: se separa aquí, sin esperar su focusout
      if (origenCalle === 'autocompletar') separarCalle();
    } else if (c === 'numero' && input('numero').value.trim()) ocultarSugerencia();
    if (CAMPOS_ENVIO.includes(c) && c !== 'region' && tocados.has(c)) revisar(c);
  });

  // P1: "Pasarlo a Número": el número final de la calle va a Número, y el foco ahí para seguir
  form.addEventListener('click', e => {
    const a = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest?.('[data-accion]') ?? null);
    if (a?.dataset.accion !== 'fc-pasar-numero') return;
    const s = separarNumero(input('calle').value);
    ocultarSugerencia();
    if (!s) return;
    input('calle').value = s.calle; input('numero').value = s.numero;
    tocados.add('numero'); revisar('numero');
    if (tocados.has('calle')) revisar('calle');
    input('numero').focus();
  });

  /** Lo que eligió en cada variante, {Talla: 'M'}. */
  const elegidas = () => Object.fromEntries(variantes.flatMap((v, i) => {
    const x = /** @type {HTMLInputElement | null} */ (el.querySelector(`input[name="variante_${i}"]:checked`));
    return x ? [[v.nombre, x.value]] : [];
  }));

  /** Lo escrito y elegido, como lo recibe validarEnvio. */
  const entrada = () => ({ ...Object.fromEntries(CAMPOS_ENVIO.map(c => [c, valor(c)])), variantes: elegidas(),
    aprobacion: input('aprobacion')?.checked === true });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (enviando) return;
    ocultarAvisos();
    const si = acepta();
    if (si === null) {
      const errA = el.querySelector('#fc_acepta_err');
      if (errA) errA.textContent = 'Elige Sí o No.';
      /** @type {HTMLInputElement} */ (form.querySelector('input[name="acepta"]')).focus();
      return;
    }
    /** @type {Record<string, unknown>} */ let datos = {};
    if (si) {
      const v = validarEnvio(entrada(), campana);
      const orden = [...CAMPOS_ENVIO, ...variantes.map((_, i) => `variante_${i}`),
        ...(campana.aprobacion ? ['aprobacion'] : [])];
      orden.forEach(c => { tocados.add(c); marcar(c, v.errores[c] || ''); });
      const consiente = input('consiente').checked;
      marcar('consiente', consiente ? '' : SIN_CONSENTIMIENTO);
      const malos = [...orden.filter(c => v.errores[c]), ...(consiente ? [] : ['consiente'])];
      if (malos.length) { mostrarResumen(malos); control(malos[0])?.focus(); return; }
      datos = { ...v.datos, consiente: true };
    }
    enviando = true;
    boton.disabled = true;
    const texto = boton.textContent;
    boton.textContent = 'Enviando…';
    form.setAttribute('aria-busy', 'true');
    let r;
    try { r = await rpcPublica('enviar_formulario', { p_token: token, p_acepta: si, p_datos: datos }); }
    catch { r = null; }
    enviando = false;
    boton.disabled = false;
    boton.textContent = texto;
    form.setAttribute('aria-busy', 'false');
    const m = motivoEnvio(r);
    if (m === 'ok') {
      // "Recibido": lo escrito se descarta de la página; no se muestra lo enviado
      form.reset();
      el.innerHTML = recibidoHTML(si);
      /** @type {HTMLElement} */ (el.querySelector('#fcRecibido')).focus();
      return;
    }
    if (m === 'datos') {
      const campos = marcasDelServidor(r?.campos, variantes);
      const errores = validarEnvio(entrada(), campana).errores;
      campos.forEach(c => marcar(c, errores[c] || 'Revisa este dato.'));
      if (campos.length) { mostrarResumen(campos); control(campos[0])?.focus(); return; }
      aviso.textContent = 'Revisa los datos marcados.';
    } else if (m === 'consentimiento') {
      marcar('consiente', SIN_CONSENTIMIENTO);
      input('consiente').focus();
      aviso.textContent = 'Falta marcar la casilla de consentimiento.';
    } else if (m === 'enlace') {
      aviso.textContent = 'Este enlace ya no recibe respuestas (venció, se desactivó o ya se usó 3 veces). Pídele uno nuevo a tu contacto en Von Raab.';
      boton.disabled = true;
    } else {
      aviso.textContent = 'No se pudo enviar. Revisa tu conexión y vuelve a intentarlo: lo que escribiste sigue acá.';
    }
    aviso.hidden = false;
  });
};
