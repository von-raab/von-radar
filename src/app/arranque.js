// La entrada del Radar desde S18: el login (desde S65 sin recuperación por correo), la revisión de la membresía y la
// carga de datos. El Radar (main.js, con sus vistas) se importa recién cuando los datos están en memoria; hasta entonces la
// página solo muestra la pantalla de acceso (#acceso) y el resto queda oculto (body.bloqueado). Desde S115 sus archivos
// se bajan antes, sin ejecutarse, apenas hay sesión (precarga-radar.js).
//
// - Sin sesión no se pide ningún dato: solo la pantalla de entrar.
// - Con sesión pero sin fila en `miembros`: "No tienes acceso" y nada más (la RLS tampoco le daría filas).
// - Con membresía: la carga real (datos/cargar.js), con progreso, error con "Reintentar" y tope de 15 s.
//   Si falla a mitad, no se arma nada: el Radar no se importa hasta tener todo.
//
// - S45: si hay una copia local de la última carga (IndexedDB, del mismo usuario, de menos de 7 días
//   y sin datos de contacto), el Radar abre al tiro con ella, marcada "Datos de hace X min · actualizando…", y la
//   carga real corre detrás; al llegar reemplaza los datos y deja la copia al día.
//   La copia se borra al salir, con la sesión vencida y en "No tienes acceso".
//
// - S76: después de la membresía, el código de verificación (TOTP): con un código activo se pide el de 6 números
//   (#accCodigo); un admin sin código, con "Exigir código a los admins" encendido, lo activa con un QR (#accActivar).
//   Hasta que la sesión es aal2 no se carga nada. Y el cierre por inactividad (src/sesion/inactividad.js): una sesión sin
//   uso por más de las horas de config_equipo se cierra con "Cerramos tu sesión por inactividad".
//
// - S82: la casilla "Mantener mi sesión iniciada en este aparato" (#accMantener, marcada por defecto; el aparato la
//   recuerda). Marcada, la sesión queda guardada en el navegador, no se cierra por inactividad y dura los días de
//   config_equipo.sesion_dias (30) desde que se entró: después se cierra con "Pasaron 30 días: vuelve a entrar.".
//   Sin marcar, vive solo en la pestaña (lo decide datos/cliente.js), se cierra por inactividad y no deja copia
//   local (S45).
//
// No usa ui/ ni estado.js a propósito: lo que se importa acá queda en el archivo de entrada, separado del
// Radar (ver "Puente de pruebas" en CLAUDE.md).
import {
  configurado, mantenerSesion, elegirMantener, inicioGuardado, anotarInicio, olvidarInicio, anotarSesionVencida,
  tomarAvisoVencida,
} from '../datos/cliente.js';
import { sesionActual, entrar, alSalir, salir, mandarPendiente, miMembresia } from '../datos/sesion.js';
import { cargarFilas, conSonda } from '../datos/cargar.js';
import { adaptar } from '../datos/adaptador.js';
import { fijarDatos, prepararSalida, actualizarDatos, fijarFilas, filasActuales, empezarCarga, terminarCarga,
  marcarCargaCompleta } from '../datos/memoria.js';
import { dejarDeEscuchar } from '../datos/vivo.js';
import { leerCopia, guardarCopia, descartarCopia, borrarCopia } from '../datos/cache.js';
import { armarCopia, copiaValida, edadCopia, textoEdad } from '../calculo/cache.js';
import { limpiarDisenoViejo, aplicarTema, temaGuardado } from './tema-y-barra.js';
import { precargarRadar } from './precarga-radar.js';
import { capturarErrores, activarErrores, vaciarErrores } from '../datos/errores.js';
import { crearVerificacion } from '../sesion/captcha-perezoso.js';
import { estadoCodigo, empezarActivacion, confirmarCodigo } from '../datos/codigo.js';
import { leerSeguridad } from '../datos/seguridad.js';
import { pasoDeCodigo } from '../calculo/codigo.js';
import { cargaDespachos } from '../calculo/permisos.js';
import { AVISO_INACTIVIDAD } from '../calculo/inactividad.js';
import { vigiaInactividad, anotarCierrePorInactividad, tomarAvisoInactividad } from '../sesion/inactividad.js';
import { inicioSesion, vencioSesion, avisoVencida, sesionCerradaEnLaBase } from '../calculo/sesion.js';
import { crearSalida } from '../sesion/salida.js';
import { errorDeAcceso, limitarTiempo, TOPE_ACCESO_MS } from '../calculo/carga.js';

// S48: los errores que nadie atrapa se anotan desde ya (limpios, sin datos personales) y se mandan recién con
// sesión y membresía (activarErrores, abajo).
capturarErrores();

// El tema se aplica antes que nada, para que la pantalla de acceso ya salga como la eligió quien usa este aparato. Hay
// un solo diseño: la elección de diseño que guardaba la versión de antes se borra sin aviso (limpiarDisenoViejo).
aplicarTema(temaGuardado());
limpiarDisenoViejo();

const el = id => document.getElementById(id);
// S65: sin "¿Olvidaste tu contraseña?" ni "Contraseña nueva": la clave olvidada la cambia un admin.
const PANTALLAS = ['accConfig', 'accEntrar', 'accCodigo', 'accActivar', 'accSinAcceso', 'accCarga'];
const mostrar = id => {
  PANTALLAS.forEach(p => { el(p).hidden = p !== id; });
  if (id === 'accEntrar') captcha.preparar();
  const foco = el(id).querySelector('input, button');
  if (foco && id !== 'accCarga') foco.focus();
};
const aviso = (id, texto, tipo = 'error') => {
  const m = el(id);
  m.textContent = texto;
  m.dataset.tipo = tipo;
  m.hidden = !texto;
};
// Mientras una acción espera respuesta, su botón no se puede volver a apretar.
const ocupado = async (boton, trabajo) => {
  boton.disabled = true;
  try { return await trabajo(); } finally { boton.disabled = false; }
};

let radarAbierto = false;

/* ---------- S71: el CAPTCHA del login (Cloudflare Turnstile) ---------- */
// Solo si el build trae VITE_TURNSTILE_SITE_KEY (captcha-perezoso.js): sin la clave el login es el de siempre. Con ella,
// el widget va dentro del formulario. Si no carga, "Entrar" lo explica: "No se pudo cargar la verificación. Recarga la
// página.".
const captcha = crearVerificacion(() => el('accCaptcha'), texto => aviso('accEntrarMsg', texto));

/* ---------- la carga ---------- */
const NOMBRE_TABLA = {
  personas: 'creadores', cuentas: 'cuentas', contactos: 'contactos', campanas: 'campañas',
  campana_creadores: 'participaciones', piezas: 'publicaciones', despachos: 'despachos', config_equipo: 'configuración',
  propuestas: 'propuestas', ediciones: 'ediciones', responsables: 'responsables', piezas_plan: 'piezas comprometidas',
  recordatorios: 'recordatorios', favoritos: 'favoritos',
};
const nf = n => Number(n || 0).toLocaleString('es-CL');
const progreso = (fraccion, texto, sub = '') => {
  el('accBarra').style.width = Math.round(Math.max(0, Math.min(1, fraccion)) * 100) + '%';
  el('accCargaMsg').textContent = texto;
  el('accCargaSub').textContent = sub;
};

const fallaCarga = (texto) => {
  el('accCarga').dataset.estado = 'error';
  progreso(0, 'No se pudieron cargar los datos', texto);
  el('accReintentar').hidden = false;
  el('accReintentar').focus();
};

// Auditoría de fiabilidad (2026-11-18): revisar el acceso (la sesión, la membresía, la seguridad y el código) espera
// cada paso como mucho TOPE_ACCESO_MS y, si falla, dice por qué: sin red, la base que no responde (en pausa o caída),
// que tardó o, si la base contestó con un error propio, "No pudimos revisar tu acceso". Antes decía siempre "Revisa tu
// conexión", y con Auth o la base sin contestar la pantalla quedaba en blanco o en "Revisando tu acceso" sin botón.
// S106 (R1): si tardó (o no hay red) con el aparato en línea, antes de decirlo se sondea la base (conSonda, hasta 5 s):
// con la base en pausa dice "puede que la base esté en pausa" en vez de "tardó más de 15 segundos".
const conTopeDeAcceso = promesa => limitarTiempo(promesa, TOPE_ACCESO_MS);
const fallaAcceso = async (e) => fallaCarga((await conSonda(errorDeAcceso({
  porTiempo: e?.name === 'TopeDeTiempo', enLinea: navigator.onLine !== false, error: e,
}))).mensaje);
// La sesión guardada (sesionActual le pregunta a Auth si sigue viva), con tope: si Auth no contesta, la pantalla de
// carga con el error y "Reintentar". {s} con la sesión o null; undefined si falló (ya está el error en pantalla).
// S106 (R1): si Auth no pudo renovar el token por la red, sesionActual lanza (no devuelve null): Reintentar no manda a
// Entrar con la sesión todavía guardada.
const sesionConTope = async () => {
  try { return { s: await conTopeDeAcceso(sesionActual()) }; } catch (e) {
    mostrar('accCarga');
    await fallaAcceso(e);
    return undefined;
  }
};

// Lo de quien entró en la barra y el Radar en pantalla (main.js), con los datos ya en memoria.
const abrirRadar = async (datos, miembro, sesion) => {
  progreso(1, 'Preparando el Radar', `${nf(datos.personas.length)} creadores`);
  // El id de quien entró: el Radar lo usa para "Seguir donde quedé" y para decir qué es de cada uno.
  fijarDatos(datos, { ...miembro, id: sesion.user.id });
  activarErrores();
  document.body.dataset.rol = miembro.rol;
  el('salirVal').textContent = miembro.email;
  // Quién entró, siempre a la vista en la barra: nombre (o el usuario del correo), inicial y rol.
  const usuario = (miembro.nombre || '').trim() || String(miembro.email || '').split('@')[0];
  el('quienNom').textContent = usuario;
  el('quienIni').textContent = (usuario[0] || '?').toUpperCase();
  el('quienRol').textContent = miembro.rol === 'admin' ? 'admin' : 'equipo';
  el('quien').title = `Sesión iniciada como ${miembro.email}`;
  try {
    await import('./main.js');
  } catch {
    fallaCarga('No se pudo abrir el Radar. Recarga la página.');
    return false;
  }
  radarAbierto = true;
  el('acceso').hidden = true;
  document.body.classList.remove('bloqueado');
  return true;
};

/* ---------- S45: abrir con la copia local ---------- */
const avisoCopia = (texto, conReintentar = false) => {
  el('copiaAvisoTxt').textContent = texto;
  el('copiaReintentar').hidden = !conReintentar;
  el('copiaAviso').hidden = !texto;
};
// Guarda lo recién cargado como la copia de este usuario (sin datos de contacto: calculo/cache.js). Sin espera.
const dejarCopia = (filas, userId) => { guardarCopia(armarCopia(filas, userId, Date.now())); };
// La carga real, detrás del Radar ya abierto con la copia (y los despachos, si `despachos`: solo quien abre Despacho,
// ver abrirConSesion). de contactos trae la tarifa; la ficha y el editor piden la fila completa al abrir.
let refrescando = false;
const refrescar = async (userId, edad, despachos) => {
  if (refrescando) return;
  refrescando = true;
  avisoCopia(`Datos de ${edad} · actualizando…`);
  // S62: lo que se guarde mientras carga vuelve a aplicarse sobre lo que traiga (pudo leer esa tabla antes), y el
  // Radar arma sus datos recién después de esperar lo que se esté guardando (por eso se le pasa una función).
  const diario = empezarCarga();
  try {
    const filas = terminarCarga(diario, await cargarFilas({ despachos }));
    fijarFilas(filas);
    marcarCargaCompleta();   // S115 (CAR-6)
    await actualizarDatos(() => adaptar(filasActuales()));
    dejarCopia(filasActuales(), userId);
    avisoCopia('');
  } catch {
    avisoCopia(`Datos de ${edad} · no se pudieron actualizar`, true);
  } finally { terminarCarga(diario, {}); refrescando = false; }
};

/* ---------- S76: el código de verificación ---------- */
let factorNuevo = null;   // el factor que se está activando (sin verificar todavía)
const pedirCodigo = async (paso) => {
  if (paso === 'pedir') {
    el('accCodigoIn').value = '';
    aviso('accCodigoMsg', '');
    return mostrar('accCodigo');
  }
  factorNuevo = null;
  el('accActivarIn').value = '';
  el('accActivarClave').textContent = '';
  el('accActivarQr').hidden = true;
  el('accActivarQrCaja').setAttribute('aria-busy', 'true');
  aviso('accActivarMsg', '');
  mostrar('accActivar');
  const r = await empezarActivacion();
  if (!r.ok) return aviso('accActivarMsg', r.mensaje);
  factorNuevo = r.factorId;
  el('accActivarQr').src = r.qr;
  el('accActivarQr').hidden = false;
  el('accActivarQrCaja').setAttribute('aria-busy', 'false');
  el('accActivarClave').textContent = r.secreto;
};
// Con el código confirmado la sesión ya es aal2 (supabase-js la renovó): se sigue con la carga.
const conCodigoConfirmado = async () => {
  const r = await sesionConTope();   // S106: si Auth no responde, el error con "Reintentar"
  if (!r) return;
  if (r.s) await abrirConSesion(r.s); else mostrar('accEntrar');
};
el('accCodigo').addEventListener('submit', async e => {
  e.preventDefault();
  aviso('accCodigoMsg', '');
  const r = await ocupado(el('accCodigoBtn'), () => confirmarCodigo(null, el('accCodigoIn').value));
  if (!r.ok) { el('accCodigoIn').select(); return aviso('accCodigoMsg', r.mensaje); }
  el('accCodigoIn').value = '';
  await conCodigoConfirmado();
});
el('accActivar').addEventListener('submit', async e => {
  e.preventDefault();
  aviso('accActivarMsg', '');
  if (!factorNuevo) return aviso('accActivarMsg', 'Todavía no aparece el QR. Espera un momento o sal y vuelve a entrar.');
  const r = await ocupado(el('accActivarBtn'), () => confirmarCodigo(factorNuevo, el('accActivarIn').value));
  if (!r.ok) { el('accActivarIn').select(); return aviso('accActivarMsg', r.mensaje); }
  factorNuevo = null;
  el('accActivarIn').value = '';
  el('accActivarClave').textContent = '';
  await conCodigoConfirmado();
});

/* ---------- S76: cierre por inactividad ---------- */
const cerrarPorInactividad = () => { anotarCierrePorInactividad(); salirYRecargar(); };

/* ---------- S82: una sesión mantenida dura los días del equipo ---------- */
const REVISAR_VENCIDA_MS = 10 * 60_000;
let relojVencida = null;
// Anota desde cuándo corre (al entrar con la clave, o lo que ya había) y la cierra si pasó sus días; con el Radar
// abierto se vuelve a mirar cada 10 minutos. false si ya venció.
const vigilarVencimiento = (sesion, dias, recienEntrado) => {
  const inicio = inicioSesion({ recienEntrado, marca: inicioGuardado(), token: sesion.access_token, ahora: Date.now() });
  anotarInicio(inicio);
  const revisar = () => {
    if (!vencioSesion(inicio, Date.now(), dias)) return false;
    clearInterval(relojVencida);
    anotarSesionVencida(dias);
    salirYRecargar();
    return true;
  };
  if (revisar()) return false;
  clearInterval(relojVencida);
  relojVencida = setInterval(revisar, REVISAR_VENCIDA_MS);
  return true;
};

const abrirConSesion = async (sesion, { recienEntrado = false } = {}) => {
  // S115 (CAR-2): el Radar (main.js y sus trozos) se baja desde ya, sin ejecutarse, mientras se revisa el acceso y
  // llegan los datos; abrirRadar lo importa igual que antes, con los datos en memoria.
  precargarRadar();
  mostrar('accCarga');
  el('accCarga').dataset.estado = 'cargando';
  el('accReintentar').hidden = true;
  progreso(0.02, 'Revisando tu acceso', sesion.user?.email || '');

  // La copia se lee mientras se revisa el acceso, pero se usa solo si hay membresía.
  // S82: sin mantener la sesión (un computador compartido) no queda copia de los datos en el aparato.
  const mantener = mantenerSesion();
  const conCopia = mantener;
  if (!mantener) borrarCopia();
  const userId = sesion.user.id;
  const copiaP = conCopia ? leerCopia() : Promise.resolve(null);
  let miembro;
  try { miembro = await conTopeDeAcceso(miMembresia(userId)); } catch (e) { return fallaAcceso(e); }
  if (!miembro) {
    borrarCopia();
    el('accSinAccesoQuien').textContent = sesion.user?.email || '';
    return mostrar('accSinAcceso');
  }
  // S76: la seguridad del equipo y el estado del código, juntos y recién con la membresía confirmada: quien no es
  // miembro no pide nada más que su fila de miembros (S18).
  let seguridad, codigo;
  try { [seguridad, codigo] = await conTopeDeAcceso(Promise.all([leerSeguridad(), estadoCodigo()])); } catch (e) {
    return fallaAcceso(e);
  }
  // S118: la base ya no lo cuenta como miembro (sesión cerrada o más vieja que sesion_dias): sin esto vería el Radar
  // vacío. Fuera, con el aviso.
  if (sesionCerradaEnLaBase({ sinFila: seguridad.sinFila, actual: codigo.actual, siguiente: codigo.siguiente })) {
    anotarSesionVencida('cerrada');
    return salirYRecargar();
  }
  if (mantener) {
    // S82: manteniendo la sesión no hay cierre por inactividad; sí un máximo de días desde que se entró.
    if (!vigilarVencimiento(sesion, seguridad.dias, recienEntrado)) return;
  } else {
    olvidarInicio();
    // S76: una sesión que quedó sin uso más de las horas del equipo se cierra acá (pestaña cerrada y vuelta a abrir).
    const vigia = vigiaInactividad({ horas: seguridad.horas, alVencer: cerrarPorInactividad });
    if (recienEntrado) vigia.marcarAhora();
    if (!vigia.arrancar()) return;
  }
  // S76: el código de verificación, antes de cargar nada.
  const paso = pasoDeCodigo({ rol: miembro.rol, exigir: seguridad.exigir, actual: codigo.actual, siguiente: codigo.siguiente });
  if (paso !== 'listo') return pedirCodigo(paso);

  // 2026-11-18: los despachos (nombre, RUT y comuna de quien recibe) solo los baja quien puede abrir Despacho: un admin.
  const despachos = cargaDespachos(miembro.rol);
  // Mejoras después de la v4: de `contactos` solo la tarifa (la ficha y el editor piden la fila completa de quien
  // abren: datos/contactos.js).
  const copia = await copiaP;
  if (copia) {
    const ahora = Date.now();
    let datos = null;
    if (copiaValida(copia, userId, ahora)) { try { datos = adaptar(copia.filas); } catch { datos = null; } }
    if (datos) {
      fijarFilas(copia.filas);
      const edad = textoEdad(edadCopia(copia, ahora));
      avisoCopia(`Datos de ${edad} · actualizando…`);
      if (!(await abrirRadar(datos, miembro, sesion))) return avisoCopia('');
      el('copiaReintentar').onclick = () => refrescar(userId, edad, despachos);
      refrescar(userId, edad, despachos);
      return;
    }
    descartarCopia();   // de otro usuario, vieja o de otro esquema: no sirve
  }

  let filas, datos;
  try {
    filas = await cargarFilas({
      despachos,
      alProgreso: (hecho, total, tabla) => progreso(total ? hecho / total : 0, 'Cargando los datos del equipo',
        `${nf(hecho)} de ${nf(total)} filas · ${NOMBRE_TABLA[tabla] || tabla}`),
    });
    datos = adaptar(filas);
  } catch (e) {
    return fallaCarga(e?.name === 'ErrorCarga' ? e.message : 'Algo falló al preparar los datos.');
  }
  fijarFilas(filas);
  marcarCargaCompleta();   // S115 (CAR-6): la primera suscripción en vivo no relee lo que acaba de llegar
  if ((await abrirRadar(datos, miembro, sesion)) && conCopia) dejarCopia(filas, userId);
};

/* ---------- los formularios ---------- */
el('accEntrar').addEventListener('submit', async e => {
  e.preventDefault();
  aviso('accEntrarMsg', '');
  const email = el('accEmail').value, clave = el('accClave').value;
  if (!email.trim() || !clave) return aviso('accEntrarMsg', 'Escribe tu usuario y tu contraseña.');
  const { token, falta } = captcha.verificacion();
  if (falta) return aviso('accEntrarMsg', falta);
  elegirMantener(el('accMantener').checked);   // S82: antes de entrar, para que la sesión quede donde corresponde
  const r = await ocupado(el('accEntrarBtn'), () => (token ? entrar(email, clave, token) : entrar(email, clave)));
  if (token) captcha.reiniciar();   // el token es de un solo uso
  if (!r.ok) return aviso('accEntrarMsg', r.mensaje);
  el('accClave').value = '';
  await abrirConSesion(r.sesion, { recienEntrado: true });
});

el('accReintentar').addEventListener('click', async () => {
  // Mientras se revisa la sesión, la pantalla vuelve a "Revisando tu acceso" (sin el botón: un solo intento a la vez).
  el('accCarga').dataset.estado = 'cargando';
  el('accReintentar').hidden = true;
  progreso(0.02, 'Revisando tu acceso', '');
  const r = await sesionConTope();
  if (!r) return;
  if (r.s) await abrirConSesion(r.s); else mostrar('accEntrar');
});

// "Salir": en la pantalla de acceso y en el menú Más. Se recarga la página para que no quede nada en memoria.
// Antes de salir se manda la actividad pendiente (S20) y los errores (S48): después ya no hay sesión con que
// registrarlos. Sin red no se espera, y la sesión se borra de este navegador aunque Auth no conteste (datos/sesion.js).
// Lo que hace el aviso de sesión cerrada (alSalir, abajo) está en salida.js, junto con esto.
const salida = crearSalida({
  salir: async () => {
    dejarDeEscuchar();   // S47: sin cambios en vivo después de salir
    olvidarInicio();     // S82: la próxima sesión cuenta sus días desde que se entre
    await mandarPendiente([prepararSalida, vaciarErrores]); await borrarCopia(); await salir();
  },
  // La sesión se cerró (también en otra pestaña): sin cambios en vivo y, S45, sin la copia local.
  limpiar: () => { dejarDeEscuchar(); return borrarCopia(); },
  radarAbierto: () => radarAbierto,
  recargar: () => location.reload(),
});
const { salirYRecargar } = salida;
el('accSalirSinAcceso').addEventListener('click', salirYRecargar);
el('accSalirCarga').addEventListener('click', salirYRecargar);
el('bSalir').addEventListener('click', e => { e.stopPropagation(); salirYRecargar(); });
el('accSalirCodigo').addEventListener('click', salirYRecargar);
el('accSalirActivar').addEventListener('click', salirYRecargar);

/* ---------- arranque ---------- */
(async () => {
  if (!configurado) return mostrar('accConfig');
  el('accMantener').checked = mantenerSesion();   // S82: como se dejó la última vez en este aparato
  // Si la sesión se cierra en otra pestaña, esta tampoco se queda con los datos.
  // S45: la copia local tampoco (sesión vencida o cerrada en otra pestaña).
  alSalir(salida.alCerrarse);
  // S65: sesionActual le pregunta a Auth si la sesión sigue viva (un admin pudo cambiarle la clave y cerrarla).
  const r = await sesionConTope();
  if (!r) return;
  const { s } = r;
  if (!s) {
    descartarCopia();   // S45: la sesión venció: la copia no sirve
    mostrar('accEntrar');
    if (tomarAvisoInactividad()) aviso('accEntrarMsg', AVISO_INACTIVIDAD, 'info');   // S76
    const vencida = tomarAvisoVencida();                                              // S82
    if (vencida) aviso('accEntrarMsg', avisoVencida(vencida), 'info');
    return;
  }
  await abrirConSesion(s);
})();
