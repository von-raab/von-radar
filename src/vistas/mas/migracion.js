// La migración desde la versión sin login (vistas/mas.js, solo admin): "Exportar de este navegador" y "Importar un
// archivo", en el menú Más.
import { descargar } from '../../ui/descargar.js';
import { esc, nf } from '../../ui/formato.js';
import { hoyISO } from '../../ui/fechas.js';
import { store } from '../../ui/store.js';
import { copiarBtn } from '../../ui/copiar.js';
import { cabeceraModal } from '../../ui/modal.js';
import { $ } from '../../ui/dom.js';
import { sfx } from '../../ui/sonido.js';
import { guardando } from '../../ui/guardado.js';
import { normU0 } from '../../calculo/personas.js';
import { leerPaquete, planImportar, resumenPlan } from '../../calculo/trabajo.js';
import { filasAlta, importarTrabajo } from '../../datos/trabajo.js';
import { P, T, todasCampanas } from '../../app/estado.js';
import { abrirModal } from '../duelo.js';
import { manAPersona } from '../alta-editor.js';
import { scPropuestas } from '../scouting.js';

/* ================= EXPORTAR DE ESTE NAVEGADOR (migración) =================
   S66: en el menú está bajo "Migración desde la versión sin login" y solo lo ve un admin (data-solo-admin).
   Los textos lo dicen así: no es una función de todos los días, es para rescatar lo que quedó de antes de S18.
   Hasta S18 todo lo que el equipo trabajaba —ediciones de la plantilla, altas a mano, campañas,
   propuestas de scouting, análisis de audiencia— vivía en el almacenamiento del navegador, atado al
   dominio desde el que se abría el Radar. Acá sale en un JSON versionado, y "Importar mis datos" (S19,
   más abajo) lo sube a la base del equipo. Desde S19 lo nuevo ya no se guarda en el navegador. */
const EXP_FORMATO = 'radar-datos-locales';
const EXP_VERSION = 1;
// Lo único que no viaja: las preferencias de este aparato. El tema, el sonido y la entrada son de
// quien está sentado acá, no del trabajo, y cada navegador las vuelve a elegir.
// S76: la marca de inactividad y el aviso de cierre (src/sesion/inactividad.js) también son del aparato: no se exportan.
// S82: la casilla "Mantener mi sesión iniciada", desde cuándo corre esa sesión y su aviso de cierre (datos/cliente.js), también.
const EXP_DISPOSITIVO = ['radar_tema', 'radar_son', 'radar_intro', 'radar_intro_modo', 'radar_ultima_actividad', 'radar_cierre_inactividad',
  'radar_mantener_sesion', 'radar_sesion_desde', 'radar_cierre_vencida'];

// Las claves de trabajo que hay guardadas ahora mismo. La regla es el prefijo y no una lista
// escrita a mano: así entran solas las dinámicas (radar_aud_<id>|<red>) y las que se agreguen
// después, que es justo lo que no hay que olvidarse de exportar.
const expClaves = () => store.claves().filter(k => k.startsWith('radar_') && !EXP_DISPOSITIVO.includes(k));

// El valor va crudo, el string tal cual como está guardado: nada de JSON.parse acá. Si una clave
// quedó corrupta se exporta corrupta igual —perderla sería peor— y del otro lado se decide.
export const expPaquete = () => {
  const claves = {};
  expClaves().forEach(k => {
    const v = store.getTexto(k); if (v !== null) claves[k] = v;
  });
  return {formato: EXP_FORMATO, version: EXP_VERSION, exportado: new Date().toISOString(), claves};
};
export const expTexto = () => JSON.stringify(expPaquete(), null, 2);
export const expArchivo = () => `radar-mis-datos-${hoyISO()}.json`;

// Cuántas cosas hay de cada tipo, para mostrarlo antes de exportar. Lo que no se puede leer cuenta
// cero —el resumen es orientativo—, pero igual viaja entero en el paquete.
const expCuenta = k => { const v = store.get(k, null);
  return v && typeof v === 'object' ? Object.keys(v).length : 0; };
export const expResumen = () => ({
  ediciones:  expCuenta('radar_edits'),
  altas:      expCuenta('radar_manuales'),
  campanas:   expCuenta('radar_campanas'),
  propuestas: expCuenta('radar_propuestas'),
  audiencias: expClaves().filter(k => k.startsWith('radar_aud_')).length,
  claves:     expClaves().length,
});

// Las cuatro cifras que cuentan el trabajo. Son cuatro y no cinco a propósito: la grilla las
// acomoda en una fila o en dos pares, y una quinta dejaría siempre un hueco. Los análisis de
// audiencia se cuentan igual, pero en la línea de abajo.
const EXP_FILAS = [
  ['ediciones',  'Ediciones a la plantilla'],
  ['altas',      'Creadores dados de alta a mano'],
  ['campanas',   'Campañas armadas acá'],
  ['propuestas', 'Propuestas de scouting'],
];

export const abrirExportar = () => {
  const R = expResumen();
  $('cmpbox').innerHTML = `${cabeceraModal('Exportar de este navegador',
      'Migración desde la versión sin login', {ancho: false})}
    <div class="nfobody">
      <p class="nota">Antes de que el Radar pidiera usuario y contraseña, lo que hacía cada persona
        quedaba solo en su navegador. Si en este computador quedó algo de esa época, bájalo acá y
        súbelo con <b>Importar un archivo</b>. Lo de hoy ya está en la base del equipo: no hace falta
        exportarlo.</p>
      ${R.claves === 0
        ? `<p class="nota" style="margin-top:14px"><b>No hay nada guardado de la versión sin login en
             este navegador.</b> El archivo se genera igual, pero sale vacío.</p>`
        : `<div class="params">${EXP_FILAS.map(([k, lbl]) =>
             `<div class="pr"><b>${nf(R[k])}</b><span>${esc(lbl)}</span></div>`).join('')}</div>
           <p class="nota" id="expMas" style="margin-top:10px">Van también los
             <b>${nf(R.audiencias)} análisis de audiencia</b> que cargaste y todo lo demás que
             ajustaste acá: <b>${nf(R.claves)} claves</b> en total.</p>`}
      <p class="nota" style="margin-top:14px"><b>El archivo puede incluir datos de contacto que
        editaste: guárdalo en un lugar seguro y no lo compartas.</b></p>
      <div class="fbtns" style="margin-top:16px;margin-bottom:0">
        <button class="pbtn" id="expBajar">Descargar el archivo</button>
        <button class="pbtn sec" id="expCopiar">Copiar al portapapeles</button>
      </div>
      <p class="nota" style="margin-top:10px">Si la descarga no llega —hay lugares donde está
        bloqueada— copia el contenido y pégalo en un archivo de texto con ese mismo nombre.</p>
    </div>`;
  abrirModal();
  $('cmpbox').scrollTop = 0;
  $('expBajar').onclick = ev => {
    const b = ev.target;
    try {
      descargar(new Blob([expTexto()], {type: 'application/json'}), expArchivo());
      b.textContent = '✓ Descargado'; sfx('listo');
      setTimeout(() => b.textContent = 'Descargar el archivo', 1600);
    } catch { b.textContent = 'No se pudo descargar'; }
  };
  // sin sonido, como el resto de los botones de copiar del Radar
  $('expCopiar').onclick = ev => copiarBtn(ev.target, expTexto, {vuelta: 'Copiar al portapapeles'});
};

/* ================= IMPORTAR UN ARCHIVO (S19; migración, solo admin desde S66) =================
   El archivo de "Exportar mis datos" (S11) → la base del equipo. Primero una vista previa (qué entra, qué
   ya estaba y qué no tiene a quién aplicarse) y recién con "Importar" se guarda: una operación por tipo.
   Lo que ya está igual no se vuelve a guardar, así que importar dos veces no duplica nada. La lógica de
   qué entra es pura y tiene sus tests (calculo/trabajo.js). */
let IMP_PLAN = null, IMP_HECHO = false;
// Lo que ya hay en la base, tal como lo ve esta sesión.
const impExistente = () => {
  const ids = {}, usuarios = new Set();
  P.forEach(p => {
    (p.ids || []).forEach(v => { if (v !== p.id) ids[v] = p.id; });
    usuarios.add(normU0(p.u));
    (p.cuentas || []).forEach(c => usuarios.add(normU0(c.u)));
  });
  return {
    ediciones: T.ediciones, ids, usuarios,
    personaIds: new Set(P.map(p => p.id)),
    campanas: new Set(todasCampanas().map(c => String(c.id))),
    propuestas: scPropuestas().map(x => ({ brief: x.brief, seleccion: x.seleccion })),
    pers: T.pers, aud: T.aud,
  };
};
const impLista = (o, nombres) => Object.entries(nombres).filter(([k]) => o[k]).map(([k, n]) => `${nf(o[k])} ${n}`).join(', ');
const IMP_TIPOS = { ediciones: 'ediciones', altas: 'altas', campanas: 'campañas', propuestas: 'propuestas',
  pers: 'personalidades', aud: 'análisis de audiencia' };

const impRevisar = () => {
  IMP_PLAN = null; $('impConfirmar').disabled = true; $('impResultado').innerHTML = '';
  let leido;
  try { leido = leerPaquete($('impTexto').value); }
  catch (e) { $('impResumen').innerHTML = `<b style="color:var(--bad)">${esc(e.message)}</b>`; return; }
  const plan = planImportar(leido.trabajo, impExistente());
  const nuevos = plan.altas.length + plan.ediciones.length + plan.campanas.length + plan.propuestas.length +
    plan.pers.length + plan.aud.length;
  const repetidos = impLista(plan.repetidos, IMP_TIPOS);
  $('impResumen').innerHTML = `<p class="nota" style="margin:0">Entra: <b>${esc(resumenPlan(plan))}</b>${
      plan.pers.length || plan.aud.length ? `, más ${impLista({pers: plan.pers.length, aud: plan.aud.length}, IMP_TIPOS)}` : ''}.</p>
    ${repetidos ? `<p class="nota">Ya estaban en la base y no se repiten: ${esc(repetidos)}.</p>` : ''}
    ${plan.sinPersona ? `<p class="nota">${nf(plan.sinPersona)} ${plan.sinPersona === 1 ? 'cosa es' : 'cosas son'} de
      creadores que no están en la base: no se importan.</p>` : ''}
    ${leido.errores.length ? `<p class="nota"><b style="color:var(--bad)">No se pudo leer:</b>
      ${esc(leido.errores.join(', '))}. Lo demás sí.</p>` : ''}
    ${!nuevos ? '<p class="nota"><b>No hay nada nuevo que importar.</b></p>' : ''}`;
  IMP_PLAN = plan;
  $('impConfirmar').disabled = !nuevos || IMP_HECHO;
};

const impConfirmar = async () => {
  const plan = IMP_PLAN; if (!plan || IMP_HECHO) return;
  $('impConfirmar').disabled = true; $('impRevisar').disabled = true;
  $('impResultado').textContent = 'Importando…';
  let r;
  const g = await guardando((async () => {
    r = await importarTrabajo({ ...plan, altas: plan.altas.map(m => filasAlta(manAPersona(m))) });
    if (r.falla) throw r.error;
  })(), 'lo importado');
  const hecho = r?.hecho?.length ? `Entraron: ${esc(r.hecho.join(', '))}.` : '';
  if (g.ok) {
    IMP_HECHO = true;
    $('impResultado').innerHTML = `<b>Listo.</b> ${esc(resumenPlan(plan))} quedaron en la base del equipo, a tu
      nombre. Recarga para verlo todo en el Radar. <button class="pbtn sec" id="impRecargar">Recargar</button>`;
    $('impRecargar').onclick = () => location.reload();
    sfx('listo');
  } else {
    $('impResultado').innerHTML = `<b style="color:var(--bad)">Se detuvo en ${esc(r?.falla || 'la importación')}:</b>
      ${esc(g.error?.message || '')} ${hecho} Recarga y vuelve a importar: lo que ya entró no se repite.`;
    $('impRevisar').disabled = false;
  }
};

export const abrirImportar = () => {
  $('cmpbox').innerHTML = `${cabeceraModal('Importar un archivo',
      'Migración desde la versión sin login', {ancho: false})}
    <div class="nfobody">
      <p class="nota">Sube a la base del equipo lo que alguien bajó con <b>Exportar de este
        navegador</b> (<code>radar-mis-datos-….json</code>): elige el archivo o pega su contenido.
        Antes de guardar nada te mostramos qué entra y qué ya estaba. Queda todo a tu nombre.</p>
      <input type="file" id="impArchivo" accept="application/json,.json" style="margin-top:10px">
      <textarea id="impTexto" class="impcaja" placeholder="…o pega acá el contenido del archivo"></textarea>
      <div class="fbtns" style="margin-top:12px">
        <button class="pbtn sec" id="impRevisar">Revisar</button>
        <button class="pbtn" id="impConfirmar" disabled>Importar</button>
      </div>
      <div id="impResumen" style="margin-top:12px"></div>
      <p class="nota" id="impResultado" role="status" style="margin-top:12px"></p>
      ${IMP_HECHO ? '<p class="nota"><b>Ya importaste en esta sesión.</b> Recarga antes de importar otra vez.</p>' : ''}
    </div>`;
  abrirModal();
  $('cmpbox').scrollTop = 0;
  $('impArchivo').onchange = async ev => {
    const a = ev.target.files?.[0]; if (!a) return;
    $('impTexto').value = await a.text();
    impRevisar();
  };
  $('impRevisar').onclick = impRevisar;
  $('impConfirmar').onclick = impConfirmar;
};
