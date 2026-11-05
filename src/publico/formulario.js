// S55 · El formulario para creadores (/p/form/<token>): lo pinta src/publico/main.js en #pubContenido cuando el
// enlace es válido.
//
// El creador lo abre en el celular. Ve lo justo de la campaña (marca, nombre, fechas, plataformas, formatos,
// keywords y los do/don'ts: public.formulario_publico) y responde ¿aceptas? Sí / No. Si acepta, deja sus datos de
// envío —etiquetas siempre visibles, el teclado que corresponde y autocompletar del teléfono— con validación al
// salir de cada campo (y en vivo una vez que hubo un error), una casilla de consentimiento con para qué se usan los
// datos y un solo botón. Al enviar (public.enviar_formulario) queda "Recibido", que NO muestra lo enviado. Si algo
// falla, lo escrito se conserva. Los límites son los de calculo/formulario.js, que la base vuelve a revisar.
import { rpcPublica } from '../datos/cliente-publico.js';
import { CAMPOS_ENVIO, LIMITES, validarCampo, validarEnvio, motivoEnvio, periodoTexto } from '../calculo/formulario.js';
import '../estilos/formulario-publico.css';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const RED = { INSTA: 'Instagram', TIK_TOK: 'TikTok', YOUTUBE: 'YouTube', TWEET: 'X' };

/** Cómo se pide cada campo. */
const CAMPO = {
  nombre: { lbl: 'Nombre y apellido', auto: 'name', tipo: 'text', ayuda: 'Quien recibe el producto.' },
  direccion: { lbl: 'Dirección', auto: 'street-address', tipo: 'text', ayuda: 'Calle, número y depto o casa.' },
  comuna: { lbl: 'Comuna', auto: 'address-level2', tipo: 'text', ayuda: '' },
  telefono: { lbl: 'Teléfono', auto: 'tel', tipo: 'tel', ayuda: 'Para que el courier te ubique.' },
  nota: { lbl: 'Talla o nota', auto: 'off', tipo: 'area', ayuda: 'Por ejemplo, tu talla o un horario para recibir.' },
};

const CONSENTIMIENTO = 'Acepto que Von Raab use estos datos solo para enviarme el producto de esta campaña.';
const PRIVACIDAD = 'Los ve solo el equipo de Von Raab que coordina el envío. No se publican.';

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
  </article>`;

const campoHTML = c => {
  const d = CAMPO[c], id = `fc_${c}`, max = LIMITES[c].max;
  const ayuda = d.ayuda ? `<span class="fc-ayuda" id="${id}_ayuda">${esc(d.ayuda)}</span>` : '';
  const desc = `${d.ayuda ? `${id}_ayuda ` : ''}${id}_err`;
  const comun = `id="${id}" name="${c}" autocomplete="${d.auto}" maxlength="${max}" aria-describedby="${desc}"${c === 'nota' ? '' : ' required aria-required="true"'}`;
  const input = d.tipo === 'area'
    ? `<textarea ${comun} rows="2"></textarea>`
    : `<input ${comun} type="${d.tipo}"${d.tipo === 'tel' ? ' inputmode="tel"' : ''} autocapitalize="${c === 'telefono' ? 'off' : 'words'}">`;
  return `<div class="fc-campo" data-campo="${c}">
    <label for="${id}">${esc(d.lbl)}${c === 'nota' ? ' <span class="fc-opc">(opcional)</span>' : ''}</label>
    ${ayuda}${input}
    <span class="fc-err" id="${id}_err" aria-live="polite"></span>
  </div>`;
};

const pantallaHTML = f => `
  ${briefHTML(f)}
  <form class="fc-form" id="fcForm" novalidate>
    <fieldset class="fc-pregunta">
      <legend>¿Aceptas participar en esta campaña?</legend>
      <div class="fc-opciones">
        <label class="fc-opcion"><input type="radio" name="acepta" value="si"><span>Sí, acepto</span></label>
        <label class="fc-opcion"><input type="radio" name="acepta" value="no"><span>No, gracias</span></label>
      </div>
      <span class="fc-err" id="fc_acepta_err" aria-live="polite"></span>
    </fieldset>
    <section class="fc-envio" id="fcEnvio" hidden aria-labelledby="fcEnvioTit">
      <h3 id="fcEnvioTit">¿Dónde te mandamos el producto?</h3>
      ${CAMPOS_ENVIO.map(campoHTML).join('')}
      <div class="fc-campo fc-consiente" data-campo="consiente">
        <label class="fc-check"><input type="checkbox" id="fc_consiente" name="consiente" aria-describedby="fc_priv fc_consiente_err">
          <span>${esc(CONSENTIMIENTO)}</span></label>
        <span class="fc-ayuda" id="fc_priv">${esc(PRIVACIDAD)}</span>
        <span class="fc-err" id="fc_consiente_err" aria-live="polite"></span>
      </div>
    </section>
    <p class="fc-no" id="fcNo" hidden>Gracias por avisar. Si cambias de idea, escríbele a tu contacto en Von Raab.</p>
    <p class="fc-aviso" id="fcAviso" role="alert" hidden></p>
    <button class="pub-btn fc-enviar" type="submit" id="fcEnviar" hidden>Enviar</button>
  </form>`;

const recibidoHTML = acepta => `
  <div class="fc-recibido" id="fcRecibido" tabindex="-1">
    <span class="fc-ok" aria-hidden="true"></span>
    <h2>Recibido</h2>
    <p>${acepta
      ? 'Gracias. El equipo de Von Raab ya tiene tus datos para el envío y te escribirá si falta algo.'
      : 'Gracias por responder. Ya le avisamos al equipo de Von Raab.'}</p>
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
  enganchar(el, token);
};

const enganchar = (el, token) => {
  const form = /** @type {HTMLFormElement} */ (el.querySelector('#fcForm'));
  const envio = /** @type {HTMLElement} */ (el.querySelector('#fcEnvio'));
  const no = /** @type {HTMLElement} */ (el.querySelector('#fcNo'));
  const boton = /** @type {HTMLButtonElement} */ (el.querySelector('#fcEnviar'));
  const aviso = /** @type {HTMLElement} */ (el.querySelector('#fcAviso'));
  const campo = c => /** @type {HTMLInputElement} */ (form.elements.namedItem(c));
  const tocados = new Set();
  let enviando = false;

  const acepta = () => {
    const v = /** @type {RadioNodeList} */ (form.elements.namedItem('acepta')).value;
    return v === 'si' ? true : v === 'no' ? false : null;
  };
  const marcar = (c, msg) => {
    const caja = el.querySelector(`[data-campo="${c}"]`);
    const err = el.querySelector(`#fc_${c}_err`);
    if (err) err.textContent = msg;
    caja?.classList.toggle('mal', !!msg);
    const input = c === 'consiente' ? campo('consiente') : campo(c);
    if (input) input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  };
  const revisar = c => { const msg = validarCampo(c, campo(c).value); marcar(c, msg); return msg; };
  const ocultarAviso = () => { aviso.hidden = true; aviso.textContent = ''; };

  form.addEventListener('change', e => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t.name === 'acepta') {
      const si = acepta() === true;
      envio.hidden = !si; no.hidden = si; boton.hidden = false;
      boton.textContent = si ? 'Enviar mis datos' : 'Enviar respuesta';
      const errA = el.querySelector('#fc_acepta_err'); if (errA) errA.textContent = '';
      ocultarAviso();
      if (si) campo('nombre').focus({ preventScroll: false });
    } else if (t.name === 'consiente' && t.checked) marcar('consiente', '');
  });
  // validación al salir de cada campo; desde el primer error, en vivo mientras escribe
  form.addEventListener('focusout', e => {
    const c = /** @type {HTMLInputElement} */ (e.target).name;
    if (!CAMPOS_ENVIO.includes(c)) return;
    if (campo(c).value.trim() || tocados.has(c)) { tocados.add(c); revisar(c); }
  });
  form.addEventListener('input', e => {
    const c = /** @type {HTMLInputElement} */ (e.target).name;
    if (CAMPOS_ENVIO.includes(c) && tocados.has(c)) revisar(c);
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (enviando) return;
    ocultarAviso();
    const si = acepta();
    if (si === null) {
      const errA = el.querySelector('#fc_acepta_err');
      if (errA) errA.textContent = 'Elige Sí o No.';
      /** @type {HTMLInputElement} */ (form.querySelector('input[name="acepta"]')).focus();
      return;
    }
    /** @type {Record<string, unknown>} */ let datos = {};
    if (si) {
      const v = validarEnvio(Object.fromEntries(CAMPOS_ENVIO.map(c => [c, campo(c).value])));
      CAMPOS_ENVIO.forEach(c => { tocados.add(c); marcar(c, v.errores[c] || ''); });
      const consiente = campo('consiente').checked;
      marcar('consiente', consiente ? '' : 'Marca la casilla para que podamos usar tus datos en el envío.');
      const primero = CAMPOS_ENVIO.find(c => v.errores[c]) || (consiente ? null : 'consiente');
      if (primero) { campo(primero).focus(); return; }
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
      const campos = Array.isArray(r?.campos) ? r.campos.filter(c => CAMPOS_ENVIO.includes(c)) : [];
      campos.forEach(c => marcar(c, validarCampo(c, campo(c).value) || 'Revisa este dato.'));
      if (campos[0]) campo(campos[0]).focus();
      aviso.textContent = 'Revisa los datos marcados.';
    } else if (m === 'consentimiento') {
      marcar('consiente', 'Marca la casilla para que podamos usar tus datos en el envío.');
      campo('consiente').focus();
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
