// S80 · La entrada de /crear-clave (crear-clave.html). La persona llega desde el correo de invitación o de
// recuperación, escribe su contraseña dos veces y recién al apretar "Crear contraseña" se verifica el enlace
// (datos/crear-clave.js): abrir la página no lo gasta. No carga la app del Radar ni su sesión.
import { leerEnlace, validarClaves, TEXTOS } from '../calculo/crear-clave.js';
import { flujoClave } from '../datos/crear-clave.js';

const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));
const raiz = $('cc');
const campo = id => /** @type {HTMLInputElement} */ ($(id));
const enlace = leerEnlace(location.search);
/** La contraseña ya validada, mientras se pide el código (S76). Solo en memoria. */
let pendiente = '';

/** @param {'ccMsg' | 'ccCodigoMsg'} id @param {string} texto */
const mensaje = (id, texto) => { const m = $(id); m.hidden = !texto; m.textContent = texto; };

/** Muestra una sola de las tres partes y lleva el foco a su título (para quien usa lector de pantalla). */
const mostrar = (id, estado) => {
  for (const parte of ['ccForm', 'ccCodigo', 'ccFin']) $(parte).hidden = parte !== id;
  raiz.dataset.estado = estado;
  const titulo = /** @type {HTMLElement | null} */ ($(id).querySelector('h1'));
  if (titulo) { document.title = `${titulo.textContent} · Von Raab`; titulo.focus(); }
};

/** Un final: listo, o un enlace que no sirve. @param {'lista' | 'vencido' | 'incompleto' | 'sinConfig'} cual */
const terminar = (cual) => {
  const t = TEXTOS[cual];
  $('ccFinTit').textContent = t.titulo;
  $('ccFinTxt').textContent = t.texto;
  $('ccIr').textContent = cual === 'lista' ? 'Entrar al Radar' : 'Ir a la pantalla de acceso';
  $('ccIr').hidden = cual === 'sinConfig';
  // El token no queda en la barra de direcciones ni en el historial.
  try { history.replaceState(null, '', location.pathname); } catch { /* da igual */ }
  campo('ccClave').value = ''; campo('ccRepetir').value = ''; pendiente = '';
  mostrar('ccFin', cual);
};

/** @param {HTMLButtonElement} boton @param {string} haciendo @param {() => Promise<void>} hacer */
const ocupado = async (boton, haciendo, hacer) => {
  const texto = boton.textContent;
  boton.disabled = true; boton.textContent = haciendo;
  try { await hacer(); } finally { boton.disabled = false; boton.textContent = texto; }
};

/** @param {import('../datos/crear-clave.js').Resultado} r @param {'ccMsg' | 'ccCodigoMsg'} donde */
const atender = (r, donde) => {
  if (r.ok) return terminar('lista');
  if ('enlace' in r) return r.enlace === 'vencido' ? terminar('vencido') : mensaje(donde, TEXTOS[r.enlace]);
  if ('pedirCodigo' in r) { mensaje('ccCodigoMsg', ''); mostrar('ccCodigo', 'codigo'); return campo('ccCodigoIn').focus(); }
  mensaje(donde, r.mensaje);
};

$('ccVer').addEventListener('click', () => {
  const ver = campo('ccClave').type === 'password';
  campo('ccClave').type = campo('ccRepetir').type = ver ? 'text' : 'password';
  $('ccVer').setAttribute('aria-pressed', String(ver));
  $('ccVer').textContent = ver ? 'Ocultar' : 'Mostrar';
});

$('ccForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (!enlace || !flujoClave) return;
  const clave = campo('ccClave').value;
  const problema = validarClaves(clave, campo('ccRepetir').value);
  campo('ccClave').removeAttribute('aria-invalid'); campo('ccRepetir').removeAttribute('aria-invalid');
  if (problema) {
    const c = campo(problema.campo === 'clave' ? 'ccClave' : 'ccRepetir');
    c.setAttribute('aria-invalid', 'true'); c.focus();
    return mensaje('ccMsg', problema.mensaje);
  }
  mensaje('ccMsg', '');
  void ocupado(/** @type {HTMLButtonElement} */ ($('ccCrear')), 'Creando…', async () => {
    pendiente = clave;
    atender(await flujoClave.crear(enlace, clave), 'ccMsg');
  });
});

$('ccCodigo').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (!flujoClave || !pendiente) return;
  mensaje('ccCodigoMsg', '');
  void ocupado(/** @type {HTMLButtonElement} */ ($('ccConfirmar')), 'Confirmando…', async () => {
    const r = await flujoClave.conCodigo(campo('ccCodigoIn').value, pendiente);
    atender(r, 'ccCodigoMsg');
    if (!r.ok) { campo('ccCodigoIn').select(); campo('ccCodigoIn').focus(); }
  });
});

if (!flujoClave) terminar('sinConfig');
else if (!enlace) terminar('incompleto');
else campo('ccClave').focus();
