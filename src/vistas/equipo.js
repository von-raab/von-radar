// S81 · La vista "Equipo" (solo admin, solo en B; carga aparte): las responsabilidades de todas las personas. Por
// cada persona del equipo, sus campañas activas, sus propuestas abiertas y sus tareas pendientes, con acceso a
// cada una. Lo puro (quién tiene qué) es panelEquipo de calculo/responsables.js.
//
// De dónde sale: los responsables, las campañas y las propuestas ya están en memoria (un admin los ve todos: RLS);
// las tareas son los pasos que lee vistas/alertas.js; los nombres, la RPC equipo_asignable (datos/responsables.js).
// Un miembro equipo no llega acá (main.js lo manda al Home) y, si llegara, la base solo le daría lo suyo.
import { esc } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { esB } from '../ui/version.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { irA } from '../ui/navegacion.js';
import { hoyISO } from '../ui/fechas.js';
import { esqLineas, errorBloque, marcarBien } from '../ui/esqueleto.js';
import { T, esAdmin, todasCampanas } from '../estado.js';
import { panelEquipo } from '../calculo/responsables.js';
import { leerEquipo, olvidarEquipo } from '../datos/responsables.js';
import { pasosLeidos, estadoPasos, cargarPasos } from './alertas.js';
import { abrirCampanaVista } from './campana.js';
import { scPropuestas, scAbrirPropuesta } from './scouting.js';

/** @type {{user_id: string, nombre: string}[] | null} */
let EQ_GENTE = null;
let eqEstado = 'sin-leer';   // 'sin-leer' | 'leyendo' | 'ok' | 'error'

const EQ_ESTADO_PROP = { borrador: 'Borrador', enviada: 'Enviada' };
const eqFecha = iso => new Date(iso + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });
const eqCuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const eqResumen = t => [
  eqCuantos(t.campanas, 'campaña activa', 'campañas activas'),
  eqCuantos(t.propuestas, 'propuesta abierta', 'propuestas abiertas'),
  eqCuantos(t.tareas, 'tarea pendiente', 'tareas pendientes') + (t.vencidas ? ` (${eqCuantos(t.vencidas, 'vencida', 'vencidas')})` : ''),
].join(' · ');

const eqLista = (titulo, filas, vacio) => `<div class="eq-col"><h3>${titulo}</h3>
  ${filas.length ? `<ul>${filas.join('')}</ul>` : `<p class="eq-nada">${vacio}</p>`}</div>`;

const eqPersonaHTML = x => {
  const libre = !x.totales.campanas && !x.totales.propuestas && !x.totales.tareas;
  return `<section class="eq-persona" data-eq-persona="${esc(x.user_id)}" aria-label="${esc(x.nombre)}">
    <header class="eq-cab"><h2>${esc(x.nombre)}</h2>
      <p class="eq-res">${libre ? 'Sin nada a cargo por ahora.' : esc(eqResumen(x.totales))}</p></header>
    ${libre ? '' : `<div class="eq-cols">
      ${eqLista('Campañas activas', x.campanas.map(c => `<li>
        <button type="button" class="lnk" data-accion="eq-campana" data-id="${esc(c.id)}">${esc(c.nombre || 'Sin nombre')}</button>
        <span class="eq-det">${[c.cliente, c.hasta ? 'hasta el ' + eqFecha(c.hasta) : '', c.asignada ? 'asignada' : 'la creó']
          .filter(Boolean).map(esc).join(' · ')}</span></li>`), 'Ninguna.')}
      ${eqLista('Propuestas abiertas', x.propuestas.map(p => `<li>
        <button type="button" class="lnk" data-accion="eq-propuesta" data-id="${esc(p.id)}">${esc(p.nombre || 'Sin cliente')}</button>
        <span class="eq-det">${esc([EQ_ESTADO_PROP[p.estado] || p.estado, p.asignada ? 'asignada' : 'la creó'].join(' · '))}</span></li>`), 'Ninguna.')}
      ${eqLista('Tareas pendientes', x.tareas.map(t => `<li${t.vencida ? ' class="vencida"' : ''}>
        <button type="button" class="lnk" data-accion="eq-campana" data-id="${esc(t.campana_id)}">${esc(t.paso)}</button>
        <span class="eq-det">${esc([t.campana, t.vence ? (t.vencida ? 'venció el ' : 'vence el ') + eqFecha(t.vence) : 'sin fecha']
          .filter(Boolean).join(' · '))}</span></li>`),
        estadoPasos() === 'error' ? 'No pudimos leer las tareas.' : 'Ninguna.')}
    </div>`}
  </section>`;
};

const eqLeer = async () => {
  if (eqEstado === 'leyendo') return;
  eqEstado = 'leyendo';
  if (estadoPasos() === 'sin-leer' || estadoPasos() === 'error') void cargarPasos();
  try { EQ_GENTE = await leerEquipo(); eqEstado = 'ok'; marcarBien('equipo'); }
  catch { eqEstado = 'error'; }
  eqPintar();
};

const eqPintar = () => {
  const el = $('eqCuerpo');
  if (!el || $('vEquipo').classList.contains('oculto')) return;
  if (eqEstado === 'error') {
    el.innerHTML = errorBloque({ que: 'el equipo', clave: 'equipo', accion: 'eq-reintentar' });
    return;
  }
  if (!EQ_GENTE) { el.innerHTML = esqLineas({ que: 'Leyendo el equipo…', lineas: 6 }); return; }
  const panel = panelEquipo({ equipo: EQ_GENTE, responsables: T.responsables, campanas: todasCampanas(),
    propuestas: scPropuestas(), pasos: pasosLeidos(), hoy: hoyISO() });
  el.innerHTML = panel.length ? panel.map(eqPersonaHTML).join('')
    : '<p class="eq-nada">Todavía no hay nadie en el equipo. Crea los usuarios en Ajustes → Usuarios.</p>';
};

/** Pinta la vista (main.js la llama al entrar y al cambiar A ↔ B). */
export const pintarEquipo = () => {
  const el = $('eqCuerpo'); if (!el) return;
  if (!esB() || !esAdmin()) {
    el.innerHTML = `<p class="nota">${esAdmin()
      ? 'Equipo es parte de la <b>versión B</b> del diseño: apaga <b>Diseño clásico</b> en Ajustes para verla.'
      : 'Equipo es solo para quien administra el Radar.'}</p>`;
    return;
  }
  eqPintar();
  if (!EQ_GENTE) void eqLeer();
};

/** Los clics. Se llama una vez, al llegar el código de la vista. */
export const montarEquipo = () => {
  acciones({
    'eq-campana': el => { sfx('nav'); void abrirCampanaVista(el.dataset.id); },
    'eq-propuesta': async el => {
      sfx('nav');
      const x = scPropuestas().find(y => String(y.id) === String(el.dataset.id));
      await irA('scout');
      if (x) scAbrirPropuesta(x);
    },
    'eq-reintentar': () => { olvidarEquipo(); EQ_GENTE = null; eqEstado = 'sin-leer'; eqPintar(); void eqLeer(); },
  });
  // las tareas llegan aparte (y cambian en vivo): la vista se pone al día sola
  document.addEventListener('radar:pasos', () => { if (esB() && esAdmin()) eqPintar(); });
};
