// S76: la sección "Seguridad" de Ajustes, solo en B y solo para un admin (como Usuarios): el interruptor "Exigir
// código a los admins" y las horas sin uso antes de cerrar la sesión de un aparato. Las dos van a config_equipo
// (configGuardar, con la versión leída); la RLS solo deja guardarlas a un admin con su código confirmado (o a
// cualquier admin si la exigencia está apagada). pintarCfg() (mas.js) la llama al abrir Ajustes y al cambiar A ↔ B.
import { $ } from '../ui/dom.js';
import { esB } from '../ui/version.js';
import { avisar } from '../ui/avisos.js';
import { esAdmin, configGuardar } from '../estado.js';
import { seguridadActual, anotarSeguridad } from '../datos/seguridad.js';
import { estadoCodigo } from '../datos/codigo.js';
import { cambiarHorasInactividad } from '../inactividad.js';
import { validarHoras, HORAS_MIN, HORAS_MAX } from '../calculo/inactividad.js';

const caja = () => $('cfgSeguridad');

const contenido = () => `
  <div class="chead"><h4 id="segTit">Seguridad</h4></div>
  <div class="cfgdiseno-fila seg-fila">
    <div class="cfgdiseno-txt">
      <h4 id="segExigirTit">Exigir código a los admins</h4>
      <p class="de" id="segExigirDe">Encendido, cada admin entra con su contraseña y un código de 6 números de una app
        de su teléfono, y solo así puede administrar usuarios y la configuración. Si alguien pierde el teléfono, otro
        admin le quita el código en Usuarios. Apágalo solo si la agencia lo decide.</p>
    </div>
    <button type="button" class="interruptor" id="cfgExigirCodigo" role="switch" aria-checked="true"
      aria-labelledby="segExigirTit" aria-describedby="segExigirDe"><span class="perilla" aria-hidden="true"></span></button>
  </div>
  <form id="segInactForm" class="seg-inact" novalidate>
    <label class="usr-campo" for="cfgInactividad"><span>Cerrar la sesión después de estas horas sin uso</span>
      <span class="seg-horas"><input id="cfgInactividad" type="text" inputmode="numeric" maxlength="2" aria-describedby="segInactDe segMsg"><span>horas</span></span></label>
    <button class="pbtn chico" id="segGuardar" type="submit">Guardar</button>
  </form>
  <p class="de" id="segInactDe">Sin clics ni teclas en el Radar durante ese tiempo, se cierra la sesión de ese
    computador o teléfono. Entre ${HORAS_MIN} y ${HORAS_MAX} horas.</p>
  <p class="usr-msg" id="segMsg" role="status" aria-live="polite" hidden></p>`;

const mensaje = (texto, tipo = 'error') => {
  const m = $('segMsg'); if (!m) return;
  m.hidden = !texto; m.textContent = texto; m.dataset.tipo = tipo;
};

const pintarValores = () => {
  const s = seguridadActual();
  $('cfgExigirCodigo').setAttribute('aria-checked', String(s.exigir));
  /** @type {HTMLInputElement} */ ($('cfgInactividad')).value = String(s.horas);
};

const cambiarExigir = async () => {
  const b = /** @type {HTMLButtonElement} */ ($('cfgExigirCodigo'));
  if (b.disabled) return;
  const nuevo = b.getAttribute('aria-checked') !== 'true';
  b.disabled = true; mensaje('');
  b.setAttribute('aria-checked', String(nuevo));
  const r = await configGuardar({ exigir_codigo_admins: nuevo }, 'la seguridad');
  b.disabled = false;
  if (!r.ok) { pintarValores(); return mensaje(r.error?.message || 'No se guardó. Vuelve a intentar.'); }
  anotarSeguridad({ exigir_codigo_admins: nuevo });
  if (!nuevo) return avisar('Los admins ya no necesitan código para entrar');
  avisar('Desde ahora los admins entran con su código');
  // Quien lo encendió sin haber entrado con código deja de poder administrar hasta activarlo.
  const e = await estadoCodigo().catch(() => null);
  if (e && e.actual !== 'aal2') mensaje('Encendido. Sal y vuelve a entrar para activar tu código: sin él ya no puedes administrar.', 'ok');
};

const guardarHoras = async (ev) => {
  ev.preventDefault();
  const v = validarHoras(/** @type {HTMLInputElement} */ ($('cfgInactividad')).value);
  if (!v.ok) { $('cfgInactividad').setAttribute('aria-invalid', 'true'); $('cfgInactividad').focus(); return mensaje(v.mensaje); }
  $('cfgInactividad').removeAttribute('aria-invalid');
  if (v.horas === seguridadActual().horas) return mensaje('');
  const b = /** @type {HTMLButtonElement} */ ($('segGuardar'));
  b.disabled = true; mensaje('');
  const r = await configGuardar({ inactividad_horas: v.horas }, 'la seguridad');
  b.disabled = false;
  if (!r.ok) { pintarValores(); return mensaje(r.error?.message || 'No se guardó. Vuelve a intentar.'); }
  anotarSeguridad({ inactividad_horas: v.horas });
  cambiarHorasInactividad(v.horas);
  mensaje(`Listo: una sesión sin uso se cierra a las ${v.horas} horas.`, 'ok');
};

/** Pinta la sección (o la oculta en A y para quien no es admin). */
export const pintarSeguridad = () => {
  const c = caja(); if (!c) return;
  const ver = esB() && esAdmin();
  c.hidden = !ver;
  if (!ver) return;
  if (!$('segInactForm')) {
    c.innerHTML = contenido();
    $('cfgExigirCodigo').addEventListener('click', cambiarExigir);
    $('segInactForm').addEventListener('submit', guardarHoras);
  }
  pintarValores();
};
