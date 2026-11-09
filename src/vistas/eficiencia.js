// Eficiencia (S33): la pestaña del administrador, solo en B. Qué hizo cada persona del equipo por semana (sesiones,
// vistas, campañas y propuestas creadas), qué cargó el importador en el período (fecha, fuente, filas, cuentas,
// duración, si terminó bien) con su total, y el lugar para el costo del scraping de la fase 4 (Apify), sin cifras
// inventadas. Se lee de la base cada vez que cambia el período; cambiar la cifra que se muestra no vuelve a pedir.
// Desde S48, también los errores de la app de los últimos 7 días (errores_cliente), agrupados por mensaje; se leen
// aparte, y si fallan (por ejemplo, la tabla aún no existe) el resto de la pestaña sigue igual.
// esB() se decide acá, al pintar: al cambiar A ↔ B main.js vuelve a llamar a pintarEficiencia() (S30).
import { esc, nf } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { esB } from '../ui/version.js';
import { acciones } from '../ui/acciones.js';
import { barra, esqueleto, esqTabla, errorBloque, marcarBien } from '../ui/esqueleto.js';
import { esAdmin } from '../estado.js';
import { leerMiembros, vaciarActividad } from '../datos/actividad.js';
import { leerActividadEquipo, leerCampanasCreadas, leerPropuestasCreadas, leerImportaciones } from '../datos/eficiencia.js';
import { rangoPeriodo, PERIODOS } from '../calculo/actividad.js';
import { leerErrores, vaciarErrores } from '../datos/errores.js';
import { agruparErrores } from '../calculo/errores.js';
import { METRICAS, semanasDe, usoPorPersona, duracionSeg, fmtDuracion, resumirCargas } from '../calculo/eficiencia.js';

const FUENTE_LBL = { json: 'Export (JSON)', 'lefty-fotos': 'Fotos de Lefty', apify: 'Scraping (Apify)' };
const fuenteLbl = f => FUENTE_LBL[f] || f;
const fechaCorta = iso => new Date(iso).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const SEMANAS_MAX = 26;

// El período y la cifra elegidos, lo último leído y el número del último pedido: si llega una respuesta vieja (se
// cambió el período mientras tanto), no se pinta.
let EF_PERIODO = '30', EF_METRICA = 'sesiones', EF_PEDIDO = 0;
/** @type {null | {periodo: string, actividad: any[], campanas: any[], propuestas: any[], cargas: any[], miembros: any[]}} */
let EF_DATOS = null;

const controles = () => `
  <label><span class="eyebrow">Período</span><select id="efPeriodo">
    ${PERIODOS.map(([k, l]) => `<option value="${k}"${k === EF_PERIODO ? ' selected' : ''}>${esc(l)}</option>`).join('')}
  </select></label>
  <label><span class="eyebrow">Cifra por semana</span><select id="efMetrica">
    ${METRICAS.map(([k, l]) => `<option value="${k}"${k === EF_METRICA ? ' selected' : ''}>${esc(l)}</option>`).join('')}
  </select></label>`;

const kpi = (v, l, s2, i) => `<div class="kpi" style="--i:${i}"><b>${v}</b><span>${esc(l)}</span>${s2 ? `<em>${esc(s2)}</em>` : ''}</div>`;

/** La semana en que estamos, para marcarla en la tabla. */
const claveHoy = () => semanasDe({ desde: new Date(), maximo: 1 })[0].clave;

const tablaUso = (filas, semanas) => {
  if (!filas.length) return '<p class="nota">Nadie del equipo tiene cuenta todavía: no hay a quién medir.</p>';
  const hoy = claveHoy();
  const celda = (n, extra = '') => `<td class="num${n ? '' : ' cero'}${extra}">${nf(n)}</td>`;
  return `<div class="eftabla"><table class="lst" id="efUsoTabla"><thead><tr>
      <th>Persona</th>
      ${semanas.map(s => `<th class="num${s.clave === hoy ? ' actual' : ''}" title="Semana del ${esc(s.etiqueta)}">${esc(s.etiqueta)}</th>`).join('')}
      <th class="num total">Total</th></tr></thead><tbody>
    ${filas.map(f => `<tr data-uid="${esc(f.user_id || '')}"><td><b>${esc(f.nombre)}</b>${f.email && f.nombre !== f.email ? `<small>${esc(f.email)}</small>` : ''}</td>
      ${f.semanas.map((c, i) => celda(c[EF_METRICA], semanas[i].clave === hoy ? ' actual' : '')).join('')}
      ${celda(f.total[EF_METRICA], ' total')}</tr>`).join('')}
    </tbody></table></div>`;
};

const tablaCargas = (cargas, r) => {
  if (!cargas.length) return '<p class="nota">Ninguna carga en este período. Cada corrida de <code>npm run importar</code> queda registrada acá.</p>';
  return `<div class="eftabla"><table class="lst" id="efCargasTabla"><thead><tr>
      <th>Fecha</th><th>Fuente</th><th class="num">Filas</th><th class="num">Cuentas</th><th class="num">Duración</th><th>Estado</th>
    </tr></thead><tbody>
    ${cargas.map(c => `<tr data-id="${esc(String(c.id))}" data-ok="${c.ok ? '1' : '0'}">
      <td>${esc(fechaCorta(c.inicio))}</td>
      <td>${esc(fuenteLbl(c.fuente))}</td>
      <td class="num">${nf(c.filas)}</td>
      <td class="num">${nf(c.cuentas)}</td>
      <td class="num">${esc(fmtDuracion(duracionSeg(c)))}</td>
      <td><span class="e ${c.ok ? 'efok' : 'efmal'}">${c.ok ? 'Terminó bien' : 'Falló'}</span>${c.detalle?.error ? `<small> ${esc(String(c.detalle.error))}</small>` : ''}</td>
    </tr>`).join('')}
    </tbody><tfoot><tr>
      <td>Total del período</td><td>${nf(r.n)} ${r.n === 1 ? 'carga' : 'cargas'}</td>
      <td class="num" id="efCargasFilas">${nf(r.filas)}</td><td class="num" id="efCargasCuentas">${nf(r.cuentas)}</td>
      <td class="num">${esc(fmtDuracion(r.seg))}</td>
      <td>${r.fallidas ? `${nf(r.fallidas)} ${r.fallidas === 1 ? 'falló' : 'fallaron'}` : 'todas bien'}</td>
    </tr></tfoot></table></div>`;
};

const recursos = r => `
  <div class="efrec">
    <div class="cf"><b>${nf(r.n)}</b><span>cargas en el período</span><em>${esc(Object.entries(r.porFuente).map(([f, n]) => `${nf(n)} ${fuenteLbl(f).toLowerCase()}`).join(' · ') || 'ninguna')}</em></div>
    <div class="cf"><b>${esc(fmtDuracion(r.seg))}</b><span>tiempo de carga acumulado</span><em>lo que tardaron todas las corridas juntas</em></div>
    <div class="cf pendiente"><b>—</b><span>costo de scraping (Apify)</span><em>Pendiente de la fase 4: cuando exista el scraping, cada corrida registra acá sus unidades y su costo. No se inventa ninguna cifra.</em></div>
  </div>`;

const VISTA_LBL = { home: 'Home', busca: 'Creadores', camps: 'Campañas', camp: 'Campañas', campana: 'Campaña',
  aud: 'Audiencia', rep: 'Reportes', est: 'Estadística', scout: 'Scouting', efic: 'Eficiencia', acceso: 'Acceso' };
const vistaLbl = v => VISTA_LBL[v] || v;
const DIAS_ERRORES = 7;
let EF_ERR_PEDIDO = 0;

const tablaErrores = grupos => {
  if (!grupos.length) return '<p class="nota">Ningún error en los últimos 7 días.</p>';
  return `<div class="eftabla eferr"><table class="lst" id="efErroresTabla"><thead><tr>
      <th>Mensaje</th><th class="num">Veces</th><th>Vista</th><th>Versión</th><th>Último</th>
    </tr></thead><tbody>
    ${grupos.map(g => `<tr data-n="${g.n}">
      <td class="msg">${esc(g.mensaje)}</td>
      <td class="num">${nf(g.n)}</td>
      <td>${esc(g.vistas.map(vistaLbl).join(', ') || '—')}</td>
      <td>${esc(g.versiones.join(', ') || '—')}</td>
      <td>${esc(fechaCorta(g.ultimo))}</td>
    </tr>`).join('')}
    </tbody></table></div>`;
};

/** Lee y pinta los errores de la app de los últimos 7 días. Aparte del resto: si falla, solo avisa acá. */
const leerYPintarErrores = async () => {
  const pedido = ++EF_ERR_PEDIDO;
  const caja = $('efErrores'); if (!caja) return;
  caja.dataset.estado = 'leyendo';
  caja.innerHTML = esqTabla({ que: 'Leyendo los errores…', cabeza: ['Mensaje', 'Veces', 'Vista', 'Versión', 'Último'], filas: 3, num: [1] });
  try {
    await vaciarErrores();             // los de esta sesión también cuentan
    const filas = await leerErrores(new Date(Date.now() - DIAS_ERRORES * 864e5).toISOString());
    if (pedido !== EF_ERR_PEDIDO || !$('efErrores')) return;
    caja.innerHTML = tablaErrores(agruparErrores(filas));
    caja.dataset.estado = 'listo';
    marcarBien('ef-errores');
  } catch {
    if (pedido !== EF_ERR_PEDIDO || !$('efErrores')) return;
    caja.innerHTML = errorBloque({ que: 'los errores de la app', clave: 'ef-errores', accion: 'ef-errores-reintentar' });
    caja.dataset.estado = 'error';
  }
};

/** Pinta lo leído (o lo recién leído) con la cifra elegida. */
const pintarDatos = () => {
  const d = EF_DATOS; if (!d || !$('efUso')) return;
  const { desde } = rangoPeriodo(d.periodo);
  // Sin inicio ("Desde el principio") se parte en la primera fecha que haya, con un tope de semanas.
  const primera = desde || [...d.actividad.map(a => a.creado), ...d.campanas.map(c => c.created_at), ...d.propuestas.map(p => p.created_at)]
    .filter(Boolean).sort()[0] || null;
  const semanas = semanasDe({ desde: primera, maximo: SEMANAS_MAX });
  const filas = usoPorPersona({ actividad: d.actividad, campanas: d.campanas, propuestas: d.propuestas, miembros: d.miembros, semanas });
  const suma = k => filas.reduce((a, f) => a + f.total[k], 0);
  const r = resumirCargas(d.cargas);
  $('efKpis').innerHTML = [
    [nf(suma('sesiones')), 'sesiones del equipo', `${nf(filas.filter(f => f.user_id).length)} personas con cuenta`],
    [nf(suma('campanas')), 'campañas creadas', `${nf(suma('propuestas'))} propuestas de scouting`],
    [nf(r.n), r.n === 1 ? 'carga hecha' : 'cargas hechas', `${nf(r.filas)} filas · ${nf(r.cuentas)} cuentas`],
    [esc(fmtDuracion(r.seg)), 'tiempo de carga', r.fallidas ? `${nf(r.fallidas)} con error` : r.n ? 'todas terminaron bien' : 'sin cargas en el período'],
  ].map(([v, l, s2], i) => kpi(v, l, s2, i)).join('');
  $('efUso').innerHTML = tablaUso(filas, semanas)
    + (!desde && semanas.length >= SEMANAS_MAX ? `<p class="nota">Se muestran las últimas ${SEMANAS_MAX} semanas; los totales son de esas semanas.</p>` : '');
  $('efCargas').innerHTML = tablaCargas(d.cargas, r);
  $('efRecursos').innerHTML = recursos(r);
  $('vEfic').dataset.estado = 'listo';
  $('vEfic').dataset.periodo = d.periodo;
};

/** Lee todo lo del período en paralelo y pinta. */
const leerYPintar = async () => {
  const pedido = ++EF_PEDIDO, periodo = EF_PERIODO;
  const v = $('vEfic'); if (!v) return;
  v.dataset.estado = 'leyendo';
  // S44: el diseño final con barras grises (las cifras, la tabla de uso y la de cargas) hasta que llega el dato
  $('efKpis').innerHTML = esqueleto('Leyendo las cifras…', ['sesiones del equipo', 'campañas creadas', 'cargas hechas', 'tiempo de carga']
    .map((l, i) => `<div class="kpi" style="--i:${i}"><b>${barra([56, 40, 48, 64][i], 24)}</b><span>${esc(l)}</span><em>${barra('60%', 10)}</em></div>`).join(''), 'efkpis-esq');
  $('efUso').innerHTML = esqTabla({ que: 'Leyendo la actividad del equipo…', cabeza: ['Persona', 'Semanas', 'Total'], filas: 4, num: [1, 2] });
  $('efCargas').innerHTML = esqTabla({ que: 'Leyendo las cargas…', cabeza: ['Fecha', 'Fuente', 'Filas', 'Cuentas', 'Duración', 'Estado'], filas: 3, num: [2, 3, 4] });
  const { desde } = rangoPeriodo(periodo);
  try {
    await vaciarActividad();            // lo de esta sesión también cuenta
    const [actividad, campanas, propuestas, cargas, miembros] = await Promise.all([
      leerActividadEquipo(desde), leerCampanasCreadas(desde), leerPropuestasCreadas(desde), leerImportaciones(desde), leerMiembros(),
    ]);
    if (pedido !== EF_PEDIDO || !$('efUso')) return;
    EF_DATOS = { periodo, actividad, campanas, propuestas, cargas, miembros };
    marcarBien('ef-uso');
    pintarDatos();
  } catch {
    if (pedido !== EF_PEDIDO || !$('efUso')) return;
    v.dataset.estado = 'error';
    $('efKpis').innerHTML = '';
    $('efUso').innerHTML = errorBloque({ que: 'la actividad del equipo', clave: 'ef-uso', accion: 'ef-reintentar' });
    $('efCargas').innerHTML = errorBloque({ que: 'las cargas', clave: 'ef-uso', accion: 'ef-reintentar' });
  }
};

acciones({
  'ef-reintentar': () => leerYPintar(),
  'ef-errores-reintentar': () => leerYPintarErrores(),
});

/** Pinta la pestaña. En A (o sin ser admin) solo deja el aviso: Eficiencia es parte de la versión B. */
export const pintarEficiencia = () => {
  const v = $('vEfic'); if (!v) return;
  const activa = esB() && esAdmin();
  $('efSecciones').hidden = !activa;
  $('efControles').innerHTML = activa ? controles() : '';
  delete v.dataset.estado;
  if (!activa) {
    $('efKpis').innerHTML = `<p class="nota">${esAdmin()
      ? 'Eficiencia es parte de la <b>versión B</b> del diseño: apaga <b>Diseño clásico</b> en Ajustes para verla.'
      : 'Eficiencia es solo para quien administra el Radar.'}</p>`;
    $('pieEfic').innerHTML = '';
    return;
  }
  $('efPeriodo').onchange = e => { EF_PERIODO = e.target.value; leerYPintar(); };
  $('efMetrica').onchange = e => { EF_METRICA = e.target.value; pintarDatos(); };
  $('pieEfic').innerHTML = `<b>Qué mide esta pestaña.</b> El uso sale de la actividad que cada persona registra a su nombre
    (sesiones y vistas) y de lo que creó en el Radar (campañas y propuestas, con su autor y su fecha). Las cargas son las
    corridas del importador: cada una deja una fila con sus conteos, nunca con datos de personas. El costo de Supabase y
    Vercel no se lee desde el navegador (no hay una API segura para eso): acá va el uso, y el costo del scraping cuando exista.
    Los errores de la app los manda el navegador de cada persona, a lo más 20 distintos por sesión, sin correos, RUT,
    números largos ni datos de la pantalla.`;
  if (EF_DATOS && EF_DATOS.periodo === EF_PERIODO) pintarDatos();
  else leerYPintar();
  leerYPintarErrores();
};
