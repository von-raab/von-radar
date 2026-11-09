// La entrada del Radar desde S18: el login, la revisión de la membresía y la carga de datos. El Radar
// (main.js, con sus vistas) se importa recién cuando los datos están en memoria; hasta entonces la
// página solo muestra la pantalla de acceso (#acceso) y el resto queda oculto (body.bloqueado).
//
// - Sin sesión no se pide ningún dato: solo la pantalla de entrar.
// - Con sesión pero sin fila en `miembros`: "No tienes acceso" y nada más (la RLS tampoco le daría filas).
// - Con membresía: la carga real (datos/cargar.js), con progreso, error con "Reintentar" y tope de 15 s.
//   Si falla a mitad, no se arma nada: el Radar no se importa hasta tener todo.
//
// - S45 (solo en B): si hay una copia local de la última carga (IndexedDB, del mismo usuario, de menos de 7 días
//   y sin datos de contacto), el Radar abre al tiro con ella, marcada "Datos de hace X min · actualizando…", y la
//   carga real corre detrás; al llegar reemplaza los datos y deja la copia al día. En A la carga es la de siempre.
//   La copia se borra al salir, con la sesión vencida y en "No tienes acceso".
//
// No usa ui/ ni estado.js a propósito: lo que se importa acá queda en el archivo de entrada, separado del
// Radar (ver "Puente de pruebas" en CLAUDE.md).
import { configurado } from './datos/cliente.js';
import { sesionActual, entrar, pedirRestablecer, cambiarClave, alRecuperarClave, alSalir, salir, miMembresia,
  faltaEnClave } from './datos/sesion.js';
import { cargarFilas } from './datos/cargar.js';
import { adaptar } from './datos/adaptador.js';
import { fijarDatos, prepararSalida, actualizarDatos, fijarFilas, filasActuales, empezarCarga, terminarCarga } from './datos/memoria.js';
import { dejarDeEscuchar } from './datos/vivo.js';
import { leerCopia, guardarCopia, descartarCopia, borrarCopia } from './datos/cache.js';
import { armarCopia, copiaValida, edadCopia, textoEdad } from './calculo/cache.js';
import { aplicarDiseno, disenoGuardado, montarInterruptorDiseno, aplicarTema, temaGuardado } from './diseno.js';
import { capturarErrores, activarErrores, vaciarErrores } from './datos/errores.js';

// S48: los errores que nadie atrapa se anotan desde ya (limpios, sin datos personales) y se mandan recién con
// sesión y membresía (activarErrores, abajo).
capturarErrores();

// El tema y la versión del diseño (desde S60, B salvo que se haya elegido el clásico) se aplican antes que nada, para que la pantalla de acceso ya
// salga como la eligió quien usa este aparato.
aplicarTema(temaGuardado());
aplicarDiseno(disenoGuardado());
montarInterruptorDiseno();

const el = id => document.getElementById(id);
const PANTALLAS = ['accConfig', 'accEntrar', 'accOlvido', 'accNueva', 'accSinAcceso', 'accCarga'];
const mostrar = id => {
  PANTALLAS.forEach(p => { el(p).hidden = p !== id; });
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

// El enlace de recuperación de contraseña llega con la sesión en el hash (#…type=recovery). Se mira antes
// de que supabase-js lo procese y lo borre de la URL; el evento PASSWORD_RECOVERY es el respaldo.
const RECUPERANDO = /(^|[#&])type=recovery(&|$)/.test(location.hash);
let radarAbierto = false;

/* ---------- la carga ---------- */
const NOMBRE_TABLA = {
  personas: 'creadores', cuentas: 'cuentas', contactos: 'contactos', campanas: 'campañas',
  campana_creadores: 'participaciones', piezas: 'publicaciones', despachos: 'despachos', config_equipo: 'configuración',
  propuestas: 'propuestas', ediciones: 'ediciones',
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

/* ---------- S45: abrir con la copia local (solo en B) ---------- */
const avisoCopia = (texto, conReintentar = false) => {
  el('copiaAvisoTxt').textContent = texto;
  el('copiaReintentar').hidden = !conReintentar;
  el('copiaAviso').hidden = !texto;
};
// Guarda lo recién cargado como la copia de este usuario (sin datos de contacto: calculo/cache.js). Sin espera.
const dejarCopia = (filas, userId) => { guardarCopia(armarCopia(filas, userId, Date.now())); };
// La carga real, detrás del Radar ya abierto con la copia. Los contactos llegan con ella.
let refrescando = false;
const refrescar = async (userId, edad) => {
  if (refrescando) return;
  refrescando = true;
  avisoCopia(`Datos de ${edad} · actualizando…`);
  // S62: lo que se guarde mientras carga vuelve a aplicarse sobre lo que traiga (pudo leer esa tabla antes), y el
  // Radar arma sus datos recién después de esperar lo que se esté guardando (por eso se le pasa una función).
  const diario = empezarCarga();
  try {
    const filas = terminarCarga(diario, await cargarFilas());
    fijarFilas(filas);
    await actualizarDatos(() => adaptar(filasActuales()));
    dejarCopia(filasActuales(), userId);
    avisoCopia('');
  } catch {
    avisoCopia(`Datos de ${edad} · no se pudieron actualizar`, true);
  } finally { terminarCarga(diario, {}); refrescando = false; }
};

const abrirConSesion = async sesion => {
  mostrar('accCarga');
  el('accCarga').dataset.estado = 'cargando';
  el('accReintentar').hidden = true;
  progreso(0.02, 'Revisando tu acceso', sesion.user?.email || '');

  // La copia se lee mientras se revisa el acceso, pero se usa solo si hay membresía.
  const conCopia = disenoGuardado() === 'b';
  const userId = sesion.user.id;
  const copiaP = conCopia ? leerCopia() : Promise.resolve(null);
  let miembro;
  try {
    miembro = await miMembresia(userId);
  } catch {
    return fallaCarga('No pudimos revisar tu acceso. Revisa tu conexión y vuelve a intentar.');
  }
  if (!miembro) {
    borrarCopia();
    el('accSinAccesoQuien').textContent = sesion.user?.email || '';
    return mostrar('accSinAcceso');
  }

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
      el('copiaReintentar').onclick = () => refrescar(userId, edad);
      refrescar(userId, edad);
      return;
    }
    descartarCopia();   // de otro usuario, vieja o de otro esquema: no sirve
  }

  let filas, datos;
  try {
    filas = await cargarFilas({
      alProgreso: (hecho, total, tabla) => progreso(total ? hecho / total : 0, 'Cargando los datos del equipo',
        `${nf(hecho)} de ${nf(total)} filas · ${NOMBRE_TABLA[tabla] || tabla}`),
    });
    datos = adaptar(filas);
  } catch (e) {
    return fallaCarga(e?.name === 'ErrorCarga' ? e.message : 'Algo falló al preparar los datos.');
  }
  fijarFilas(filas);
  if ((await abrirRadar(datos, miembro, sesion)) && conCopia) dejarCopia(filas, userId);
};

/* ---------- los formularios ---------- */
el('accEntrar').addEventListener('submit', async e => {
  e.preventDefault();
  aviso('accEntrarMsg', '');
  const email = el('accEmail').value, clave = el('accClave').value;
  if (!email.trim() || !clave) return aviso('accEntrarMsg', 'Escribe tu usuario y tu contraseña.');
  const r = await ocupado(el('accEntrarBtn'), () => entrar(email, clave));
  if (!r.ok) return aviso('accEntrarMsg', r.mensaje);
  el('accClave').value = '';
  await abrirConSesion(r.sesion);
});

el('accIrOlvido').addEventListener('click', () => {
  el('accOlvidoEmail').value = el('accEmail').value;
  aviso('accOlvidoMsg', '');
  mostrar('accOlvido');
});
el('accVolver').addEventListener('click', () => { aviso('accEntrarMsg', ''); mostrar('accEntrar'); });

el('accOlvido').addEventListener('submit', async e => {
  e.preventDefault();
  const email = el('accOlvidoEmail').value;
  if (!email.trim()) return aviso('accOlvidoMsg', 'Escribe tu usuario o el correo de tu cuenta.');
  const r = await ocupado(el('accOlvidoBtn'), () => pedirRestablecer(email));
  if (!r.ok) return aviso('accOlvidoMsg', r.mensaje);
  // Siempre la misma respuesta: no decimos si el correo tiene cuenta.
  aviso('accOlvidoMsg', 'Listo. Si ese correo tiene cuenta en el Radar, te llegará un enlace para elegir una contraseña nueva.', 'ok');
});

el('accNueva').addEventListener('submit', async e => {
  e.preventDefault();
  const clave = el('accNuevaClave').value, otra = el('accNuevaRepite').value;
  const falta = faltaEnClave(clave);
  if (falta) return aviso('accNuevaMsg', falta);
  if (clave !== otra) return aviso('accNuevaMsg', 'Las dos contraseñas no coinciden.');
  const r = await ocupado(el('accNuevaBtn'), () => cambiarClave(clave));
  if (!r.ok) return aviso('accNuevaMsg', r.mensaje);
  el('accNuevaClave').value = el('accNuevaRepite').value = '';
  history.replaceState(null, '', location.pathname + location.search);
  const s = await sesionActual();
  if (s) await abrirConSesion(s); else mostrar('accEntrar');
});

el('accReintentar').addEventListener('click', async () => {
  const s = await sesionActual();
  if (s) await abrirConSesion(s); else mostrar('accEntrar');
});

// "Salir": en la pantalla de acceso y en el menú Más. Se recarga la página para que no quede nada en memoria.
// Antes de salir se manda la actividad pendiente (S20): después ya no hay sesión con que registrarla.
const salirYRecargar = async () => {
  dejarDeEscuchar();   // S47: sin cambios en vivo después de salir
  try { await prepararSalida(); await vaciarErrores(); await borrarCopia(); await salir(); } finally { location.reload(); }
};
el('accSalirSinAcceso').addEventListener('click', salirYRecargar);
el('accSalirCarga').addEventListener('click', salirYRecargar);
el('bSalir').addEventListener('click', e => { e.stopPropagation(); salirYRecargar(); });

/* ---------- arranque ---------- */
(async () => {
  if (!configurado) return mostrar('accConfig');
  // Si la sesión se cierra en otra pestaña, esta tampoco se queda con los datos.
  // S45: la copia local tampoco (sesión vencida o cerrada en otra pestaña).
  alSalir(() => { dejarDeEscuchar(); borrarCopia().finally(() => { if (radarAbierto) location.reload(); }); });
  if (RECUPERANDO) return mostrar('accNueva');
  alRecuperarClave(() => { if (!radarAbierto) mostrar('accNueva'); });
  const s = await sesionActual();
  if (!s) { descartarCopia(); return mostrar('accEntrar'); }   // S45: la sesión venció: la copia no sirve
  await abrirConSesion(s);
})();
