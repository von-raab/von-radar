// S53 · Lo que dice la página pública en cada estado del enlace. Puro: lo pinta main.js.
// Los textos son para un cliente o un creador que abre el link en el celular: cortos, sin jerga y siempre con qué
// hacer. Nunca dicen más de lo que ya sabe quien tiene el link.

/** El título de la página válida de cada tipo (S54, S55 y S57 pintan el contenido debajo). */
export const TITULO_TIPO = Object.freeze({
  lista: 'Selección de creadores',
  formulario: 'Formulario de campaña',
  reporte: 'Reporte de campaña',
});

const PEDIR_OTRO = 'Pídele uno nuevo a tu contacto en Von Raab.';

const MALOS = {
  vencido: { titulo: 'Este enlace venció', texto: `Los enlaces duran un tiempo. ${PEDIR_OTRO}` },
  revocado: { titulo: 'Enlace no válido', texto: `Este enlace se desactivó. ${PEDIR_OTRO}` },
  agotado: { titulo: 'Este enlace ya se usó', texto: `Ya recibimos lo que había que mandar por acá. Si falta algo, escríbele a tu contacto en Von Raab.` },
  no_valido: { titulo: 'Enlace no válido', texto: `Revisa que lo hayas copiado completo. Si sigue igual, ${PEDIR_OTRO.charAt(0).toLowerCase()}${PEDIR_OTRO.slice(1)}` },
  error: { titulo: 'No pudimos abrir el enlace', texto: 'Puede ser la conexión. Vuelve a intentarlo en un momento; si sigue igual, avísale a tu contacto en Von Raab.' },
};

/**
 * @param {{estado: string, tipo?: string}} e lo de estadoPublico (calculo/enlaces.js), o {estado: 'error'}
 * @param {string} [vence] lo de venceTexto
 * @returns {{titulo: string, texto: string, reintentar: boolean}}
 */
export const contenidoEstado = (e, vence = '') => {
  if (e.estado === 'valido') {
    const titulo = (e.tipo && Object.hasOwn(TITULO_TIPO, e.tipo)) ? TITULO_TIPO[e.tipo] : 'Von Raab';
    return { titulo, texto: vence ? `Enlace activo. ${vence}.` : 'Enlace activo.', reintentar: false };
  }
  const m = Object.hasOwn(MALOS, e.estado) ? MALOS[e.estado] : MALOS.no_valido;
  return { ...m, reintentar: e.estado === 'error' };
};
