// S102 · Ajustes → Captura automática (solo B y solo admin, como Usuarios y Seguridad): el estado con "Probar conexión",
// el gasto del mes, el interruptor maestro y uno por tipo (con su costo estimado del mes), el actor de historias, guardar
// la imagen de las historias, los topes y días, y las últimas 20 corridas. Sin el token de Apify, solo el estado
// "No configurada" y el enlace al manual: la UI oculta lo automático (docs/captura-automatica.md §6 y §11).
//
// Todo se guarda en la fila única captura_config con la versión leída (datos/captura.js, guardarCapturaConfig: un
// conflicto no pisa nada). Cada cambio es una entrada de Deshacer (un interruptor, el actor o el formulario de topes
// entero). Con "Exigir código" (S76), un admin que no entró con su código ve la sección en solo lectura con el mensaje
// de siempre (la base tampoco lo deja: private.rol_actual()). Lo puro, en calculo/captura.js; el CSS, en
// estilos/b/admin.css (bloque S102). pintarCfg() (mas.js) la llama al abrir Ajustes y al cambiar A ↔ B.
import { $ } from '../ui/dom.js';
import { esc } from '../ui/formato.js';
import { esB } from '../ui/version.js';
import { avisar } from '../ui/avisos.js';
import { acciones } from '../ui/acciones.js';
import { guardando } from '../ui/guardado.js';
import { avisarCampo } from '../ui/aviso-campo.js';
import { prepararCamposNum, leerCampoNum } from '../ui/campos-num.js';
import { esAdmin, P, todasCampanas, estadoCamp } from '../estado.js';
import { seguridadActual } from '../datos/seguridad.js';
import { estadoCodigo } from '../datos/codigo.js';
import { estadoCaptura, leerConfigCaptura, guardarCapturaConfig, leerCorridas, probarConexion } from '../datos/captura.js';
import { estadoTexto, resumenGasto, barraGasto, filaCorrida, textoProbar, textoLimitesApify, estimarCostos, textoEstimado,
  volumenCaptura, validarTopes, cambiosDeConfig, configPlana, textoMonto } from '../calculo/captura.js';
import { creadoresDeCampana, estadoDe } from '../calculo/seguimiento.js';
import { textoAviso } from '../calculo/avisos.js';
import { olvidarTopeGeneral } from './captura-campana.js';

/** Dónde se explica cómo activarla (el manual, capítulo 12). */
const MANUAL = '/manual.html#captura-automatica';
const SOLO_LECTURA = 'Para cambiar la configuración tienes que entrar con tu código de verificación. Sal y vuelve a '
  + 'entrar: si todavía no tienes uno, el Radar te pide activarlo.';

/** Los tipos con su interruptor (la columna de captura_config), lo que dicen y su costo (estimarCostos). */
const TIPOS = [
  { col: 'historias', costo: 'historias', titulo: 'Historias de Instagram',
    de: 'Todos los días a las 20:00, de los creadores en Aceptó o Publicó de campañas activas.' },
  { col: 'posts', costo: 'posts', titulo: 'Posts y videos',
    de: 'Las cifras de las publicaciones con link: los lunes y al cierre de cada campaña.' },
  { col: 'perfiles_activos', costo: 'perfiles_activos', titulo: 'Perfiles de campañas activas',
    de: 'Los seguidores de sus creadores y de las propuestas abiertas, los lunes.' },
  { col: 'perfiles_base', costo: 'perfiles_base', titulo: 'Toda la base',
    de: 'Los seguidores de todos los creadores, una vuelta cada 90 días. Corre solo si queda más del 20 % del tope del mes.' },
];
/** Lo que dice el aviso al encender [0] o apagar [1] cada interruptor ("Captura automática: historias apagadas"). */
const DICE = /** @type {Record<string, [string, string]>} */ ({ encendida: ['encendida', 'apagada'],
  historias: ['historias encendidas', 'historias apagadas'], posts: ['posts y videos encendidos', 'posts y videos apagados'],
  perfiles_activos: ['perfiles de campañas activas encendidos', 'perfiles de campañas activas apagados'],
  perfiles_base: ['toda la base encendida', 'toda la base apagada'],
  guardar_imagen_historias: ['se guarda la imagen de las historias', 'no se guarda la imagen de las historias'] });
const TOPES = [
  { col: 'tope_mes_usd', id: 'capTopeMes', lbl: 'Tope del mes', un: 'US$', num: 'monto' },
  { col: 'tope_campana_usd', id: 'capTopeCampana', lbl: 'Tope por campaña', un: 'US$ al mes', num: 'monto' },
  { col: 'tope_corrida_usd', id: 'capTopeCorrida', lbl: 'Tope por corrida', un: 'US$', num: 'monto' },
  { col: 'cierre_dias', id: 'capCierre', lbl: 'Lectura de cierre', un: 'días después del fin', num: 'cantidad' },
  { col: 'dias_imagen', id: 'capDiasImagen', lbl: 'Imágenes de historias', un: 'días que se guardan', num: 'cantidad' },
];

/**
 * Lo que se sabe: `estado` (la función: configurado o no), `c` (captura_config plana), las corridas, lo que dijo
 * "Probar conexión" y si es solo lectura.
 * @type {{fase: 'nada' | 'leyendo' | 'error' | 'ok', estado: any, c: import('../calculo/captura.js').ConfigCaptura | null,
 *   corridas: any[], probar: {ok: boolean, texto: string, limites?: any} | null, probando: boolean, soloLectura: boolean,
 *   guardando: boolean}}
 */
const S = { fase: 'nada', estado: null, c: null, corridas: [], probar: null, probando: false, soloLectura: false, guardando: false };
let montada = false;

const caja = () => $('cfgCaptura');

/** El volumen de hoy para el costo estimado: las campañas activas con sus creadores, y todas las cuentas. */
const volumenDeHoy = () => {
  const activas = todasCampanas().filter(c => c.tipo !== 'pool_scouting' && !c.archivada_en && estadoCamp(c) === 'activa');
  const cuentasDe = (/** @type {any} */ p) => (p.cuentas || []).map((/** @type {any} */ k) => ({ id: `${k.red}:${k.u}`, red: k.red }));
  return volumenCaptura({
    campanas: activas.map(c => ({ creadores: creadoresDeCampana(P, c).map(({ p, h }) => ({
      id: String(p.id), estado: estadoDe(h), piezas: h.pub, cuentas: cuentasDe(p) })) })),
    cuentas: P.flatMap(cuentasDe),
  });
};

const interruptor = (/** @type {string} */ id, /** @type {boolean} */ on, /** @type {string} */ col, dis = '') => `<button type="button" class="interruptor" id="${id}" role="switch"
  aria-checked="${on}" aria-labelledby="${id}Tit" aria-describedby="${id}De" data-accion="cap-interruptor" data-col="${col}"${dis}>
  <span class="perilla" aria-hidden="true"></span></button>`;

const filaTipo = (/** @type {typeof TIPOS[number]} */ t, /** @type {any} */ c, /** @type {any} */ costos, /** @type {string} */ dis) => `
  <li class="cap-tipo">
    <div class="cap-txt">
      <h5 id="capTipo-${t.col}Tit">${esc(t.titulo)}</h5>
      <p class="de" id="capTipo-${t.col}De">${esc(t.de)} <span class="cap-costo">${esc(textoEstimado(costos[t.costo]))}</span></p>
    </div>
    ${interruptor(`capTipo-${t.col}`, !!c[t.col], t.col, dis)}
  </li>`;

const corridasHTML = () => {
  if (!S.corridas.length) return '<p class="de">Todavía no hay corridas.</p>';
  const campanas = new Map(todasCampanas().map(c => [String(c.id), String(c.nombre || '')]));
  const ahora = new Date();
  return `<div class="cap-tabla-marco"><table class="cap-tabla">
    <caption class="usr-sr">Las últimas ${S.corridas.length} corridas, la más nueva primero</caption>
    <thead><tr><th scope="col">Tipo</th><th scope="col">Motivo</th><th scope="col">Campaña</th><th scope="col">Estado</th>
      <th scope="col" class="num">Ítems</th><th scope="col" class="num">Costo</th><th scope="col">Cuándo</th></tr></thead>
    <tbody>${S.corridas.map(k => {
      const f = filaCorrida(k, { campanas, ahora });
      return `<tr${f.aviso ? ` data-aviso="${f.aviso}"` : ''}><td data-col="Tipo">${esc(f.tipo)}</td><td data-col="Motivo">${esc(f.motivo)}</td>
        <td data-col="Campaña">${esc(f.campana)}</td><td data-col="Estado"><span class="cap-est">${esc(f.estado)}</span></td>
        <td data-col="Ítems" class="num">${esc(f.items)}</td><td data-col="Costo" class="num">${esc(f.costo)}</td>
        <td data-col="Cuándo">${esc(f.cuando)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
};

/** La sección entera, según lo que se sabe. */
const contenido = () => {
  const cab = `<div class="chead"><h4 id="capTit">Captura automática</h4></div>`;
  if (S.fase === 'leyendo' || S.fase === 'nada')
    return `${cab}<p class="de" role="status">Revisando la captura automática…</p>`;
  if (S.fase === 'error')
    return `${cab}<p class="usr-msg" role="alert">No pudimos leer la captura automática.
      <button type="button" class="pbtn sec chico" data-accion="cap-releer">Reintentar</button></p>`;
  if (!S.estado?.configurado || !S.c)
    return `${cab}<p class="cap-estado"><span class="cap-lbl">Estado</span> <b id="capEstado" data-estado="no">${esc(estadoTexto(null))}</b></p>
      <p class="de">Para activarla, sigue los pasos de <a href="${MANUAL}" target="_blank" rel="noopener">«Captura automática» en el manual</a>.</p>`;
  const c = S.c;
  const dis = S.soloLectura ? ' disabled' : '';
  const estado = { configurado: true, encendida: c.encendida, mes: { gastado: c.gastado_mes, tope: c.tope_mes_usd } };
  const barra = barraGasto({ gastado: c.gastado_mes, tope: c.tope_mes_usd });
  const costos = estimarCostos(volumenDeHoy(), { actorHistorias: c.actor_historias });
  const apify = S.probar?.ok ? textoLimitesApify(S.probar.limites) : '';
  return `${cab}
  <p class="de">Trae sola las cifras de las publicaciones, las historias de Instagram y los seguidores, con Apify. Cada
    corrida respeta los topes de abajo.</p>
  ${S.soloLectura ? `<p class="usr-msg" id="capSoloLectura" role="note">${esc(SOLO_LECTURA)}</p>` : ''}
  <div class="cap-estado">
    <span class="cap-lbl">Estado</span> <b id="capEstado" data-estado="${c.encendida ? 'on' : 'off'}">${esc(estadoTexto(estado))}</b>
    <button type="button" class="pbtn sec chico" id="capProbar" data-accion="cap-probar"${S.probando ? ' aria-busy="true" disabled' : dis}>Probar conexión</button>
    <span id="capProbarTxt" role="status" data-ok="${S.probar ? String(S.probar.ok) : ''}">${esc(S.probando ? 'Probando…' : S.probar?.texto || '')}</span>
  </div>

  <div class="cap-gasto" id="capGasto">
    <h5 id="capGastoTit">Gasto del mes</h5>
    <div class="cap-barra" data-nivel="${barra.nivel}" role="img" aria-labelledby="capGastoTit capGastoTxt">
      <span style="width:${barra.pct}%"></span></div>
    <p class="cap-gasto-txt"><b id="capGastoTxt">${esc(resumenGasto({ gastado: c.gastado_mes, tope: c.tope_mes_usd }))}</b>
      <span class="de">Lo que registró el Radar este mes (hora de Chile).</span>
      ${apify ? `<span class="de" id="capApify">${esc(apify)}.</span>` : ''}</p>
  </div>

  <div class="seg-fila cap-maestro">
    <div class="seg-txt">
      <h4 id="capMaestroTit">Captura automática</h4>
      <p class="de" id="capMaestroDe">Encendida, corre sola en el horario de cada tipo que esté encendido. Apagada, nada llama a Apify.</p>
    </div>
    ${interruptor('capMaestro', c.encendida, 'encendida', dis)}
  </div>
  <ul class="cap-tipos" data-apagada="${!c.encendida}" aria-label="Qué trae">${TIPOS.map(t => filaTipo(t, c, costos, dis)).join('')}</ul>
  <p class="de cap-nota">Los costos son aproximados, con lo que hay hoy en el Radar y los precios de referencia de Apify.</p>

  <div class="cap-historias">
    <label class="usr-campo" for="capActor"><span>Actor de historias</span>
      <select id="capActor" aria-describedby="capActorDe"${dis}>
        <option value="principal"${c.actor_historias === 'principal' ? ' selected' : ''}>Principal</option>
        <option value="respaldo"${c.actor_historias === 'respaldo' ? ' selected' : ''}>Respaldo</option>
      </select></label>
    <p class="de" id="capActorDe">Usa el respaldo solo si el principal falla varios días seguidos.</p>
    <div class="seg-fila">
      <div class="seg-txt"><h5 id="capImagenTit">Guardar la imagen de las historias</h5>
        <p class="de" id="capImagenDe">Sin imagen, la campaña muestra solo la fecha de cada historia.</p></div>
      ${interruptor('capImagen', c.guardar_imagen_historias, 'guardar_imagen_historias', dis)}
    </div>
  </div>

  <form id="capTopes" class="cap-topes" novalidate>
    <h5>Topes y días</h5>
    <div class="cap-campos">${TOPES.map(t => `<label class="usr-campo" for="${t.id}"><span>${esc(t.lbl)}</span>
      <span class="seg-horas"><input id="${t.id}" data-num="${t.num}" data-col="${t.col}" value="${esc(String(c[t.col]).replace('.', ','))}"
        autocomplete="off" aria-describedby="capTopesMsg"${dis}><span>${esc(t.un)}</span></span></label>`).join('')}</div>
    ${S.soloLectura ? '' : `<button class="pbtn chico" id="capGuardarTopes" type="submit"${S.guardando ? ' disabled' : ''}>Guardar topes</button>`}
    <p class="usr-msg" id="capTopesMsg" role="alert" hidden></p>
  </form>

  <div class="cap-corridas">
    <div class="cap-cab"><h5 id="capCorridasTit">Últimas corridas</h5>
      <button type="button" class="pbtn sec chico" data-accion="cap-releer">Actualizar</button></div>
    <div id="capCorridas">${corridasHTML()}</div>
  </div>`;
};

const repintar = () => {
  const el = caja(); if (!el || el.hidden) return;
  const foco = document.activeElement?.id || '';
  // lo que alguien está escribiendo en los topes no se pierde si otro guardado (un interruptor) repinta mientras tanto
  const escrito = new Map(TOPES.map(t => [t.id, /** @type {HTMLInputElement | null} */ ($(t.id))?.value])
    .filter(([id, v]) => v != null && /** @type {HTMLInputElement} */ ($(id)).defaultValue !== v));
  el.innerHTML = contenido();
  for (const [id, v] of escrito) { const i = /** @type {HTMLInputElement | null} */ ($(id)); if (i && !i.disabled) i.value = /** @type {string} */ (v); }
  prepararCamposNum(el);
  if (foco) /** @type {HTMLElement | null} */ (document.getElementById(foco))?.focus({ preventScroll: true });
};

/** Lee todo (estado de la función, configuración, corridas y si es solo lectura) y pinta. */
const leer = async () => {
  S.fase = 'leyendo'; repintar();
  try {
    S.estado = await estadoCaptura({ forzar: true });
    if (S.estado?.configurado) {
      const [cfg, corridas, soloLectura] = await Promise.all([leerConfigCaptura(), leerCorridas(20), sinCodigo()]);
      S.c = configPlana(cfg); S.corridas = corridas || []; S.soloLectura = soloLectura;
    }
    S.fase = 'ok';
  } catch { S.fase = 'error'; }
  repintar();
};

/** ¿Es un admin que no entró con su código, con "Exigir código" encendido? (entonces, solo lectura) */
const sinCodigo = async () => {
  if (!seguridadActual().exigir) return false;
  try { return (await estadoCodigo()).actual !== 'aal2'; } catch { return false; }
};

/**
 * Guarda `cambios` (con la versión leída). Devuelve si se guardó. Sin aviso: quien llama dice qué pasó.
 * @param {Record<string, unknown>} cambios
 */
const aplicar = async cambios => {
  if (!S.c) return false;
  const r = await guardando(guardarCapturaConfig(cambios, S.c.version), 'la captura automática');
  if (!r.ok) {
    if (r.error?.tipo === 'conflicto') await leer(); else repintar();
    return false;
  }
  S.c = /** @type {any} */ ({ ...S.c, ...cambios, version: r.valor.version });
  if ('tope_campana_usd' in cambios) olvidarTopeGeneral();   // la línea de cada campaña lo vuelve a leer
  repintar();
  // lo demás del Radar (Actualizar cifras, Historias capturadas) pregunta de nuevo
  estadoCaptura({ forzar: true }).then(e => { S.estado = e; }, () => {});
  return true;
};

/**
 * Guarda y deja una entrada de Deshacer que vuelve a lo de antes.
 * @param {Record<string, unknown>} despues @param {string} detalle lo que dice el aviso ("historias apagadas")
 */
const cambiarConAviso = async (despues, detalle) => {
  if (!S.c || S.guardando) return;
  const { cambios, antes } = cambiosDeConfig(/** @type {any} */ (S.c), despues);
  if (!Object.keys(cambios).length) return;
  S.guardando = true;
  const ok = await aplicar(cambios).finally(() => { S.guardando = false; repintar(); });
  if (!ok) return;
  avisar(textoAviso('ajustes-captura', detalle), { que: `captura automática (${detalle})`, deshacer: () => aplicar(antes) });
};

const cambiarInterruptor = (/** @type {HTMLElement} */ b) => {
  if (S.soloLectura || /** @type {HTMLButtonElement} */ (b).disabled || !S.c) return;
  const col = b.dataset.col || '';
  const nuevo = b.getAttribute('aria-checked') !== 'true';
  b.setAttribute('aria-checked', String(nuevo));
  cambiarConAviso({ [col]: nuevo }, (DICE[col] || [col, col])[nuevo ? 0 : 1]);
};

const guardarTopes = async (/** @type {Event} */ ev) => {
  ev.preventDefault();
  if (S.soloLectura || !S.c) return;
  const form = /** @type {HTMLFormElement} */ ($('capTopes'));
  const msg = /** @type {HTMLElement} */ ($('capTopesMsg'));
  /** @type {Record<string, number>} */
  const valores = {};
  for (const t of TOPES) valores[t.col] = leerCampoNum(/** @type {HTMLInputElement} */ ($(t.id)));
  const v = validarTopes(valores);
  if (!v.ok) {
    const primero = TOPES.find(t => v.errores[t.col]);
    msg.hidden = false;
    avisarCampo({ aviso: msg, en: form, campo: primero ? $(primero.id) : null,
      html: TOPES.filter(t => v.errores[t.col]).map(t => `${esc(t.lbl)}: ${esc(v.errores[t.col])}`).join('<br>') });
    return;
  }
  msg.hidden = true;
  avisarCampo({ aviso: msg, en: form, html: '' });
  const cambio = cambiosDeConfig(/** @type {any} */ (S.c), v.valores);
  if (!Object.keys(cambio.cambios).length) return;
  await cambiarConAviso(v.valores, Object.keys(cambio.cambios).length === 1 && cambio.cambios.tope_mes_usd != null
    ? `tope del mes en ${textoMonto(cambio.cambios.tope_mes_usd)}` : 'topes');
};

const probar = async () => {
  if (S.probando || S.soloLectura) return;
  S.probando = true; repintar();
  const r = await probarConexion();
  S.probando = false;
  S.probar = { ...textoProbar(r), limites: r.ok ? r.limites : null };
  repintar();
};

/** Pinta la sección (o la oculta en A y para quien no es admin). La primera vez la lee. */
export const pintarCapturaAjustes = () => {
  const el = caja(); if (!el) return;
  const ver = esB() && esAdmin();
  el.hidden = !ver;
  if (!ver) return;
  if (!montada) {
    montada = true;
    acciones({
      'cap-interruptor': b => cambiarInterruptor(/** @type {HTMLElement} */ (b)),
      'cap-probar': () => probar(),
      'cap-releer': () => leer(),
    });
    el.addEventListener('submit', e => { if (/** @type {HTMLElement} */ (e.target).id === 'capTopes') guardarTopes(e); });
    el.addEventListener('change', e => {
      const s = /** @type {HTMLSelectElement} */ (e.target);
      if (s.id === 'capActor' && !S.soloLectura)
        cambiarConAviso({ actor_historias: s.value }, s.value === 'respaldo' ? 'actor de respaldo' : 'actor principal');
    });
  }
  if (S.fase === 'nada' || S.fase === 'error') leer(); else repintar();
};
