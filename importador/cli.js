/* ===== ARGUMENTOS Y LOGS =====
   Los logs del importador son solo nombres de tabla y números. Nunca un nombre, un RUT, un
   teléfono ni un correo: esta corrida se pega en PRs y en chats. */

export function parsearArgs(args) {
  const opciones = { dryRun: false, raiz: '..' };
  for (const arg of args) {
    if (arg === '--dry-run') { opciones.dryRun = true; continue; }
    if (arg.startsWith('--raiz=')) { opciones.raiz = arg.slice('--raiz='.length); continue; }
    throw new Error(`No conozco el argumento ${arg}. Uso: node importar.js [--dry-run] ` +
                    '[--raiz=<ruta del repo>]');
  }
  return opciones;
}

const rellenar = (s, n) => String(s).padEnd(n);

export function lineasInforme(informe, { dryRun = false } = {}) {
  const tablas = Object.keys(informe);
  const ancho = Math.max(...tablas.map(t => t.length));
  const lineas = tablas.map(t => {
    const { nuevas, actualizadas, iguales, total } = informe[t];
    return `  ${rellenar(t, ancho)}  nuevas ${nuevas}  ·  actualizadas ${actualizadas}` +
           `  ·  iguales ${iguales}  ·  total ${total}`;
  });
  const cambios = tablas.reduce((a, t) => a + informe[t].nuevas + informe[t].actualizadas, 0);
  lineas.push(dryRun
    ? `  ensayo: ${cambios} cambios pendientes, no se escribió nada`
    : `  ${cambios} cambios escritos`);
  return lineas;
}

export function lineasVerificacion(detalle) {
  const tablas = Object.keys(detalle);
  const ancho = Math.max(...tablas.map(t => t.length));
  return tablas.map(t => {
    const { json, base } = detalle[t];
    return `  ${rellenar(t, ancho)}  json ${json}  ·  base ${base}` +
           (json === base ? '' : '   ✗ no cuadra');
  });
}

/* El importador carga con la clave secreta, que salta RLS: corre en el computador de quien la
   tiene, nunca en CI ni en un PR. Un ensayo sí puede correr en cualquier parte. */
export function revisarDondeCorre(entorno, { dryRun }) {
  if (!dryRun && entorno.CI) {
    throw new Error('Esto parece CI y el importador escribe con la clave secreta. Córrelo en ' +
                    'local, o con --dry-run si solo quieres el informe.');
  }
}
