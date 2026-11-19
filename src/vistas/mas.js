// "Más": Configuración y fórmulas editables, glosario de métricas, auditoría y uso, despacho y
// exportar los datos locales. Lo configurable (CFG) vive en estado.js; acá se edita y se guarda.
import { esc, sinAc, nf, pf, p0, clp, numCL } from '../ui/formato.js';
import { hoyISO } from '../ui/fechas.js';
import { store } from '../ui/store.js';
import { copiarBtn } from '../ui/copiar.js';
import { cabeceraModal } from '../ui/modal.js';
import { cargar } from '../ui/cargar.js';
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { guardando } from '../ui/guardado.js';
import { esB } from '../ui/version.js';
import { acciones } from '../ui/acciones.js';
import { esqCifras, esqLineas, errorBloque, marcarBien } from '../ui/esqueleto.js';
import { FORM_DEF, FORM, formDeLaBase, formEval } from './formulas.js';
import { normU0, TRAMO_ORDEN } from '../calculo/personas.js';
import { REF_REDES, ajusteDeTramo, origenReferencia, tramosMedidos, refDeCampos } from '../calculo/referencia.js';
import { referenciaDe } from './referencia.js';
import { leerPaquete, planImportar, resumenPlan } from '../calculo/trabajo.js';
import { filasAlta, importarTrabajo } from '../datos/trabajo.js';
import { contarConDato } from '../datos/contactos.js';
import { editadosCon } from '../calculo/contacto.js';
import { vaciarActividad, leerActividad, leerMiembros } from '../datos/actividad.js';
import { resumirActividad, rangoPeriodo, PERIODOS, accionesAdmin } from '../calculo/actividad.js';
import { M, B, P, CFG, CFG_DEF, T, YO, CONF, esAdmin, configGuardar, cfgGuardar, cfgEnRango, cfgRestablecer,
  cfgVolverAGuardada, recalcER, todasCampanas } from '../estado.js';
import { invalidarCachesER } from './audiencia.js';
import { DIVULGACION_DEF, validarDivulgacion } from '../calculo/cruce.js';
import { render } from './creadores.js';
import { abrirModal, cerrarDuelo } from './duelo.js';
import { pintarHome } from './home.js';
import { manAPersona } from './alta-editor.js';
import { scPropuestas } from './scouting.js';
import { pintarUsuarios } from './usuarios.js';
import { pintarSeguridad } from './seguridad.js';
import { pintarCapturaAjustes } from './captura-ajustes.js';

// Cómo se muestra cada valor en Configuración. CFG y sus valores medidos están en estado.js.
const CFG_META = {
  emv_imp:        ['EMV por impresión', 'CLP', `medido en ${B.campana_base}: constante en las ${B.n_posts} piezas. Es la tarifa estándar de la industria para EMV.`],
  imp_seg_INSTA:  ['Alcance por pieza · Instagram', 'del total de seguidores', `mediana de las piezas de Instagram en ${B.campana_base}`],
  imp_seg_TIK_TOK:['Alcance por pieza · TikTok', 'del total de seguidores', `mediana de las piezas de TikTok en ${B.campana_base}`],
  activacion:     ['Tasa de activación', 'de los invitados publica', 'perfiles que publicaron sobre invitados, en las campañas cargadas'],
  costo_creador:  ['Costo por creador', 'CLP', 'lo que se paga en promedio por creador. En cero si es canje puro.'],
  costo_producto: ['Costo del producto enviado', 'CLP', 'lo que cuesta el producto + envío. Se usa para calcular lo que se pierde con quien no publica.'],
  er_tope:        ['Tope de engagement confiable', 'sobre esto se marca con *', 'el engagement combinado se dispara cuando una pieza se viraliza'],
  // S88 (solo en B): los días de Mi día
  dias_sin_respuesta: ['Mi día: días sin respuesta del cliente', 'días', 'una propuesta enviada pasa a "Esperando a otros" si nadie responde su lista en estos días.'],
  dias_entrega:   ['Mi día: días que tarda un despacho', 'días', 'el Radar no sabe cuándo llega un envío: lo da por entregado estos días después de despacharlo.'],
  dias_publicar:  ['Mi día: días para publicar', 'días', 'un despacho entregado pasa a "Esperando" si el creador no publica en estos días.'],
  // S94 (solo en B): el cruce con el export
  dias_gracia_post: ['Días de gracia para publicar', 'días', 'una pieza comprometida queda "vencida sin post" si el export no trae su publicación en estos días después de su fecha.'],
};
// S88: los días de Mi día existen solo en B (A no cambia); S94, los días de gracia
const CFG_SOLO_B = new Set(['dias_sin_respuesta', 'dias_entrega', 'dias_publicar', 'dias_gracia_post']);
const CFG_PCT = new Set(['imp_seg_INSTA','imp_seg_TIK_TOK','activacion','er_tope']);

/* ================= FÓRMULAS EDITABLES =================
   FORM_DEF, FORM, formEval y formCalc están en vistas/formulas.js (S46). */
const formGuardar = () => configGuardar({ formulas: Object.fromEntries(Object.keys(FORM_DEF)
  .filter(k => FORM[k] !== FORM_DEF[k].expr).map(k => [k, FORM[k]])) }, 'las fórmulas')
  .then(r => { if (!r.ok) { formDeLaBase(); if ($('cfgSalida')) pintarCfg(); } return r; });

/* ================= CONFIGURACIÓN ================= */
// Hallazgo datos-y-calculos-4 (2026-11-18, solo en B): el alcance por pieza de cada red se puede ajustar por tamaño.
// Un campo vacío sigue al alcance general (el de arriba); lo que se escribe queda en config_equipo.cfg.ref_tramo
// (calculo/referencia.js) y lo guarda el mismo "Guardar y aplicar". El equipo lo ve sin poder cambiarlo.
const REF_RED_LBL = { INSTA: 'Instagram', TIK_TOK: 'TikTok' };
const REF_ORIGEN_LBL = { medida: 'medido', prestada: 'sin medición propia: usa el general',
  ajustes: 'usa el general', tramo: 'ajustado por un admin' };
const pctCampo = v => v == null ? '' : (v*100).toLocaleString('es-CL',{maximumFractionDigits:2});
const pintarRefTramo = dis => {
  const medidos = tramosMedidos(M.eficiencia);
  return `<section class="cfgref" aria-labelledby="cfgRefTit">
    <h3 id="cfgRefTit">Alcance por pieza según tamaño</h3>
    <p class="de" data-ref-alcance>${esc(referenciaDe([]))}</p>
    <p class="de">Escribe un valor para que ese tamaño use su propio alcance. Vacío, usa el alcance general de arriba.</p>
    <div class="cfgreft-marco"><table class="cfgreft">
      <thead><tr><th scope="col">Tamaño</th>${REF_REDES.map(r => `<th scope="col">${REF_RED_LBL[r]}</th>`).join('')}</tr></thead>
      <tbody>${TRAMO_ORDEN.map(t => `<tr>
        <th scope="row">${t}<span class="orig">${esc(REF_ORIGEN_LBL[origenReferencia(t, CFG, CFG_DEF, medidos)])}</span></th>
        ${REF_REDES.map(r => `<td><div class="cfref${ajusteDeTramo(CFG, t, r) !== undefined ? ' cambiado' : ''}"><div class="fila">
          <input id="ref_${t}_${r}" data-ref-tramo="${t}" data-ref-red="${r}" value="${pctCampo(ajusteDeTramo(CFG, t, r))}"
            placeholder="${pctCampo(CFG['imp_seg_'+r])}" inputmode="decimal"
            aria-label="Alcance por pieza de ${t} en ${REF_RED_LBL[r]}, en porcentaje (vacío: el general)"${dis}>
          <span class="un">%</span></div></div></td>`).join('')}
      </tr>`).join('')}</tbody>
    </table></div>
  </section>`;
};

// S94, en B: "Cómo se declara la publicidad", las palabras (hashtags) que el cruce con el export busca en cada post.
// Se guarda con el mismo "Guardar y aplicar" en config_equipo.cfg.divulgacion (solo si no son las de siempre).
const pintarDivulgacion = dis => {
  const cambiada = CFG.divulgacion.join(',') !== DIVULGACION_DEF.join(',');
  return `<div class="cfgrid cfgdiv"><div class="cfitem${cambiada ? ' cambiado' : ''}">
    <label for="cfgDivulgacion">Cómo se declara la publicidad</label>
    <div class="de" id="cfgDivulgacionDe">Los hashtags que cuentan como aviso de publicidad, separados por coma. Un post de la campaña sin
      ninguno (ni "publicidad" o "colaboración pagada" en el texto) queda marcado "Sin #ad".</div>
    <div class="fila"><input id="cfgDivulgacion" data-cfg-div value="${esc(CFG.divulgacion.join(', '))}" autocomplete="off"
      spellcheck="false" aria-describedby="cfgDivulgacionDe"${dis}></div>
    <div class="orig">Por defecto: <b>${esc(DIVULGACION_DEF.join(', '))}</b>${cambiada ? ' · <b>modificado</b>' : ''}</div>
  </div></div>`;
};

// Un miembro `equipo` ve la configuración del equipo pero no la cambia: los campos quedan sin editar y sin botones.
const SOLO_ADMIN = `<p class="nota" style="margin:20px 0 0;max-width:70ch"><b>Solo un admin puede cambiar esto.</b>
  Es la configuración de todo el equipo: si algo no calza, pídeselo a un admin.</p>`;
export const pintarCfg = () => {
  pintarUsuarios();   // S59: la sección Usuarios (solo en B y solo admin; si no, queda oculta)
  pintarSeguridad();  // S76: la sección Seguridad (código de los admins e inactividad; solo en B y solo admin)
  pintarCapturaAjustes();  // S102: la captura automática (Apify): estado, topes y gasto; solo en B y solo admin
  const admin = esAdmin(), dis = admin ? '' : ' disabled';
  $('cfgSalida').innerHTML = `<div class="cfgrid">
    ${Object.keys(CFG_DEF).filter(k => esB() || !CFG_SOLO_B.has(k)).map(k => {
      const [lbl, un, de] = CFG_META[k];
      const pct = CFG_PCT.has(k);
      const val = pct ? (CFG[k]*100).toLocaleString('es-CL',{maximumFractionDigits:2})
                      : (CFG[k] ?? 0).toLocaleString('es-CL',{maximumFractionDigits:4});
      const cambiado = Math.abs((CFG[k]??0) - (CFG_DEF[k]??0)) > 1e-9;
      return `<div class="cfitem ${cambiado?'cambiado':''}">
        <label for="cfg_${k}">${esc(lbl)}</label>
        <div class="de">${esc(de)}</div>
        <div class="fila">
          <input id="cfg_${k}" data-cfg="${k}" value="${esc(val)}" inputmode="decimal"${dis}>
          <span class="un">${pct ? '%' : esc(un)}</span>
        </div>
        <div class="orig">Valor de referencia: <b>${pct
          ? (CFG_DEF[k]*100).toLocaleString('es-CL',{maximumFractionDigits:2})+'%'
          : esc(String(CFG_DEF[k]))}</b>${cambiado ? ' · <b>modificado</b>' : ''}</div>
      </div>`;
    }).join('')}
  </div>
  ${esB() ? pintarDivulgacion(dis) : ''}
  ${esB() ? pintarRefTramo(dis) : ''}
  ${admin ? `<div style="display:flex;gap:8px;margin-top:20px;flex-wrap:wrap">
    <button class="pbtn" id="cfgSave">Guardar y aplicar</button>
    <button class="pbtn sec" id="cfgReset">Volver a los valores medidos</button>
  </div>` : SOLO_ADMIN}

  <div class="titfila cfgtit">
    <div><h2 class="cfgh2">Fórmulas</h2>
      <p class="tit2">Acá se edita <b>cómo</b> se calcula, no solo con qué números. Escribe la
        fórmula con los nombres de variable que aparecen bajo cada campo.</p></div>
  </div>
  <div class="cfgrid">
    ${Object.entries(FORM_DEF).map(([k,F]) => {
      const expr = FORM[k];
      const cambiada = expr !== F.expr;
      let prev = '', err = '';
      try { prev = F.fmt(formEval(k, F.ej)); }
      catch(e) { err = e.message; }
      return `<div class="cfitem ${cambiada?'cambiado':''} ${err?'malo':''}">
        <label for="f_${k}">${esc(F.lbl)}</label>
        <div class="de">Variables: ${Object.entries(F.vars).map(([v,d]) =>
          `<code class="vchip" title="${esc(d)}">${v}</code>`).join(' ')}</div>
        <div class="fila"><input id="f_${k}" data-form="${k}" value="${esc(expr)}"
          spellcheck="false"${dis}></div>
        <div class="orig">${err
          ? `<span class="ferr">✕ ${esc(err)}</span>`
          : `Con el ejemplo ${Object.entries(F.ej).map(([v,n]) =>
              `${v}=${typeof n === 'number' ? n.toLocaleString('es-CL',{maximumFractionDigits:4}) : n}`).join(', ')}
             → <b>${esc(prev)}</b> ${esc(F.un)}`}
          ${cambiada ? ` · <b>modificada</b> (original: <code>${esc(F.expr)}</code>)` : ''}</div>
      </div>`;
    }).join('')}
  </div>
  ${admin ? `<div style="display:flex;gap:8px;margin-top:20px;flex-wrap:wrap">
    <button class="pbtn" id="formSave">Guardar fórmulas</button>
    <button class="pbtn sec" id="formReset">Volver a las fórmulas originales</button>
  </div>` : ''}
  <p class="nota" style="margin:16px 0 0;max-width:70ch">
    <b>Qué se puede escribir.</b> Números, las variables listadas, los operadores
    <code>+ - * / ( )</code> y las funciones <code>min max abs sqrt pow log round floor ceil</code>.
    Cualquier otra cosa se rechaza antes de calcular — no se ejecuta código arbitrario.
    <br><b>Si una fórmula queda mal escrita</b>, el campo se marca en rojo y el sistema sigue usando
    la original hasta que la corrijas. Nunca deja de calcular.</p>`;
  if (!admin) return;
  $('cfgSalida').querySelectorAll('[data-form]').forEach(el => {
    el.addEventListener('input', () => { FORM[el.dataset.form] = el.value; });
  });
  $('formSave').onclick = async () => {
    $('cfgSalida').querySelectorAll('[data-form]').forEach(el => FORM[el.dataset.form] = el.value);
    await cargar([['Guardando las fórmulas','se aplican a proyecciones y reportes'],
                  ['Verificando que calculen','']], () => { formGuardar(); pintarCfg(); });
  };
  $('formReset').onclick = () => {
    Object.keys(FORM_DEF).forEach(k => FORM[k] = FORM_DEF[k].expr);
    formGuardar(); sfx('click'); pintarCfg();
  };
  $('cfgSave').onclick = async () => {
    // S67, en B: un campo de porcentaje lee "0.230" como 0,23 (numCL decimal), no como 230, y lo que no es un
    // número o queda fuera de rango se avisa en su campo y no se guarda nada, en vez de descartarlo en silencio.
    const b = esB(), nuevos = {}, malos = [];
    $('cfgSalida').querySelectorAll('[data-cfg]').forEach(el => {
      const k = el.dataset.cfg;
      if (b) avisoCfg(el, '');
      // Un campo que nadie tocó no cambia: lo que muestra va redondeado y guardarlo pisaría el valor medido.
      if (el.value === el.defaultValue) return;
      let v = numCL(el.value, {decimal: b && CFG_PCT.has(k)});
      if (!isFinite(v)) { malos.push([el, 'No es un número.']); return; }
      v = CFG_PCT.has(k) ? v/100 : v;
      if (!cfgEnRango(k, v)) { malos.push([el, 'Fuera de rango: no se guardó.']); return; }   // un valor absurdo no se guarda
      nuevos[k] = v;
    });
    // 2026-11-18, en B: el alcance por tamaño (vacío = el general; lo que nadie tocó queda como estaba)
    const camposRef = b ? [...$('cfgSalida').querySelectorAll('[data-ref-tramo]')] : [];
    camposRef.forEach(el => avisoCfg(el, ''));
    const ref = refDeCampos(camposRef.map(el => ({ tramo: el.dataset.refTramo, red: el.dataset.refRed, texto: el.value,
      tocado: el.value !== el.defaultValue })), CFG.ref_tramo, t => numCL(t, { decimal: true }));
    ref.malos.forEach(({ i, motivo }) => malos.push([camposRef[i], motivo]));
    // S94, en B: las palabras de la publicidad (lo que nadie tocó queda como estaba)
    const campoDiv = b ? /** @type {HTMLInputElement | null} */ ($('cfgDivulgacion')) : null;
    let divulgacion = null;
    if (campoDiv) {
      avisoCfg(campoDiv, '');
      if (campoDiv.value !== campoDiv.defaultValue) {
        const v = validarDivulgacion(campoDiv.value);
        if (v.ok) divulgacion = v.palabras; else malos.push([campoDiv, v.error]);
      }
    }
    if (b && malos.length) { malos.forEach(([el, txt]) => avisoCfg(el, txt)); malos[0][0].focus(); sfx('nada'); return; }
    Object.assign(CFG, nuevos);
    if (b) CFG.ref_tramo = ref.ref;
    if (divulgacion) CFG.divulgacion = divulgacion;
    await cargar([['Aplicando los valores nuevos','proyecciones, reportes y estadística'],
                  ['Recalculando','']], () => { cfgAplicar(); cfgGuardarYa(); });
  };
  $('cfgReset').onclick = () => { cfgRestablecer(); cfgAplicar(); cfgGuardarYa(); };
};
// El aviso de un campo de Ajustes que no se pudo guardar (S67, B); con texto vacío lo saca.
const avisoCfg = (el, txt) => {
  const item = el.closest('.cfitem, .cfref'); if (!item) return;
  item.classList.toggle('malo', !!txt);
  el.setAttribute('aria-invalid', txt ? 'true' : 'false');
  item.querySelector('.ferr.cfgaviso')?.remove();
  if (txt) el.closest('.fila').insertAdjacentHTML('afterend', `<div class="ferr cfgaviso" role="alert">${esc(txt)}</div>`);
};
// Lo nuevo se aplica al tiro en esta sesión y se guarda para todo el equipo (lo ven al recargar). Si la base no
// lo acepta, vuelve lo último guardado.
const cfgAplicar = () => { recalcER(); invalidarCachesER(); pintarCfg(); render(); pintarHome(); };
const cfgGuardarYa = () => cfgGuardar().then(r => {
  if (!r.ok) { cfgVolverAGuardada(); cfgAplicar(); }
  return r;
});
/* ================= AUDITORÍA Y DESPACHO ================= */
// La actividad de cada persona (S20) la registra datos/actividad.js, con su cola: acá se cuenta la sesión al
// arrancar y Auditoría la lee por persona y período (solo admin).

export const bar = (lbl, v, tot, flojo) => `<div class="barfila">
  <span>${esc(lbl)}</span>
  <span class="via"><i class="${flojo ? 'flojo' : ''}" style="--w:${Math.min(100, tot ? v/tot*100 : 0)}%"></i></span>
  <span class="n">${nf(v)} · ${tot ? Math.round(v/tot*100) : 0}%</span></div>`;

/* ---------------- despacho ---------------- */
// Se lee al pintar, no al importar el módulo: M.despachos cambia de objeto con cada carga (reemplazarDatos), y un
// admin que abre con la copia local (sin despachos) los recibe con la carga de fondo. El equipo no los carga
// (cargaDespachos de calculo/permisos.js): queda en cero.
const desp = () => M.despachos || {filas: [], n: 0};
export const pintarDesp = () => {
  const D = desp();
  $('despKpis').innerHTML = [
    [nf(D.n), 'envíos cargados', ''],
    [nf(D.bultos), 'bultos', ''],
    [nf(D.cruzados), 'cruzados con la base', D.n ? Math.round(D.cruzados/D.n*100)+'% del total' : ''],
    [nf((D.por_comuna||[]).length), 'comunas distintas', (D.por_comuna||[])[0] ? 'la que más: '+D.por_comuna[0][0] : ''],
  ].map(([v,l,s2],i) => `<div class="kpi" style="--i:${i}"><b>${v}</b><span>${esc(l)}</span>
      ${s2 ? `<em>${esc(s2)}</em>` : ''}</div>`).join('');

  const maxC = Math.max(...(D.por_comuna||[]).map(x=>x[1]), 1);
  const maxP = Math.max(...(D.por_producto||[]).map(x=>x[1]), 1);
  $('despCols').innerHTML = `
    <div class="hcard"><h4>A qué comunas despachamos</h4>
      <div class="de">Concentración logística: dónde vive la gente a la que le mandamos producto</div>
      ${(D.por_comuna||[]).map(([c,n2]) => bar(c, n2, maxC)).join('')}</div>
    <div class="hcard"><h4>Qué producto sale</h4>
      <div class="de">Tal como viene escrito en la planilla del courier</div>
      ${(D.por_producto||[]).map(([c,n2]) => bar(c.length>34 ? c.slice(0,33)+'…' : c, n2, maxP)).join('')}</div>`;

  const hojas = [...new Set(D.filas.map(f => f.hoja))];
  const comunas = [...new Set(D.filas.map(f => f.comuna).filter(Boolean))].sort();
  // Las opciones se rearman si cambiaron las planillas o las comunas (llegaron los despachos después de pintar con la
  // copia local); lo elegido se mantiene si sigue estando.
  const opciones = (id, lista) => {
    const firma = JSON.stringify(lista);
    if ($(id).dataset.firma === firma) return;
    const elegido = $(id).value;
    $(id).innerHTML = '<option value="">Todas</option>' + lista.map(x => `<option>${esc(x)}</option>`).join('');
    $(id).value = lista.includes(elegido) ? elegido : '';
    $(id).dataset.firma = firma;
  };
  opciones('despHoja', hojas);
  opciones('despComuna', comunas);
  if (!$('despHoja').dataset.listo) {
    $('despHoja').dataset.listo = '1';
    ['despQ','despHoja','despComuna'].forEach(id => $(id).addEventListener('input', despTabla));
  }
  // El encabezado sin filtro es el de esta pintada (despTabla lo guarda de nuevo para volver a él al limpiar el filtro).
  delete $('despDe').dataset.orig;
  $('despDe').innerHTML = `${nf(D.n)} filas de ${ (D.archivos||[]).length } planillas ·
    <b>${nf(D.cruzados)}</b> personas reconocidas en la base
    ${D.rut_malos ? `· <b>${D.rut_malos}</b> con RUT que no valida` : ''}`;
  despTabla();
  $('pieDesp').innerHTML = `<b>De dónde sale esto.</b> Son las planillas de despacho que la
    agencia le entrega al courier: ${(D.archivos||[]).map(esc).join(' · ')}.
    <br>El cruce con la base se hace por <b>RUT</b> y, si no hay, por nombre exacto. Por eso
    ${nf(D.n - D.cruzados)} filas todavía figuran como personas sueltas: o no tienen RUT en la
    planilla, o su nombre está escrito distinto que en la base.
    <br><b>Lo que falta para que esto sea seguimiento de verdad:</b> el estado del envío, la fecha
    de entrega y el número de seguimiento del courier. Con eso la plataforma puede cerrar el
    círculo y avisar quién recibió producto y no publicó.`;
};
export const despTabla = () => {
  const q = sinAc($('despQ').value.trim()), h = $('despHoja').value, c = $('despComuna').value;
  const r = (desp().filas || []).filter(f =>
    (!h || f.hoja === h) && (!c || f.comuna === c) &&
    (!q || sinAc([f.nombre, f.comuna, f.producto, f.lote].join(' ')).includes(q)));
  $('despBody').innerHTML = r.slice(0, 120).map((f,i) => `<tr style="--i:${Math.min(i,12)}">
    <td><b>${esc(f.nombre||'—')}</b>${f.lote ? `<br><span style="color:var(--ink3);font-size:11.5px">${esc(f.lote)}</span>`:''}</td>
    <td>${esc(f.comuna||'—')}</td>
    <td style="font-size:12px;color:var(--ink2)">${esc(f.producto||'—')}</td>
    <td class="r">${nf(f.bultos)}</td>
    <td style="font-size:12px;color:var(--ink3)">${esc(f.hoja||'')}</td>
    <td>${f.metaid || f.handle
      ? `<span class="e g">${esc(f.handle || 'sí')}</span>`
      : '<span class="e">no reconocida</span>'}</td></tr>`).join('');
  $('despDe').dataset.n = r.length;
  const cab = $('despDe');
  // El encabezado se reemplaza mientras hay filtro, así que la primera vez se guarda el texto
  // de pintarDesp para poder devolverlo cuando el filtro se limpia.
  if (cab) {
    if (cab.dataset.orig === undefined) cab.dataset.orig = cab.innerHTML;
    cab.innerHTML = (q || h || c)
      ? `${nf(r.length)} filas con este filtro
         ${r.length > 120 ? '· mostrando las primeras 120' : ''}`
      : cab.dataset.orig;
  }
};

/* ---------------- auditoría ---------------- */
const EQUIPO_DEF = [
  {n:'Dirección', rol:'Dueño de la cuenta', acceso:'Total'},
  {n:'Equipo de campañas', rol:'Arma campañas y reportes', acceso:'Total menos ajustes'},
  {n:'Scouting', rol:'Carga y completa fichas', acceso:'Creadores y despacho'},
];
// Texto descriptivo de quién hace qué, del equipo (config_equipo.equipo, S20). No da acceso a nada: el acceso real
// es la lista de miembros. Mientras nadie la escriba, se muestra la de siempre.
let EQUIPO = CONF.equipo.length ? CONF.equipo : EQUIPO_DEF;
const equipoGuardar = nuevo => {
  const antes = EQUIPO;
  EQUIPO = nuevo; pintarAudit();
  configGuardar({ equipo: nuevo }, 'la lista del equipo').then(r => {
    if (!r.ok) { EQUIPO = antes; if ($('audKpis')) pintarAudit(); }
  });
};
const audKpis = () => {
  const conFicha = P.filter(p => p.ficha_envio).length;
  return [
    [nf(P.length), 'creadores en la base', `${nf(M.n_medidos || 0)} con métricas medidas`],
    [nf(conFicha), 'listos para despachar', `${Math.round(conFicha/P.length*100)}% de la base`],
    [nf(EQUIPO.length), 'perfiles descritos', 'definidos a mano'],
    [AUD_MIEMBROS ? nf(AUD_MIEMBROS.length) : '…', 'personas en el equipo', 'en la lista de miembros'],
  ].map(([v,l,s2],i) => `<div class="kpi" style="--i:${i}"><b>${v}</b><span>${esc(l)}</span>
      ${s2 ? `<em>${esc(s2)}</em>` : ''}</div>`).join('');
};
// Mejoras después de la v4 (contactos a pedido): en B la carga no trae el teléfono, el RUT ni la dirección de nadie.
// La salud de la base los cuenta con la base al pintarse (contarConDato: count=exact, sin filas; lo editado por el
// equipo se suma una vez, editadosCon): "Contando…" mientras tanto y, si no contesta, lo dice (no pone ceros). En A,
// como siempre, de lo que hay en memoria.
const CAMPOS_SALUD = ['telefono', 'rut', 'direccion'];
let AUD_CONTEO = 0;
const barEspera = (lbl, txt) => `<div class="barfila"><span>${esc(lbl)}</span><span class="via"><i style="--w:0%"></i></span>
  <span class="n">${esc(txt)}</span></div>`;
const saludHTML = cont => {
  const total = P.length || 1;
  const conFicha = P.filter(p => p.ficha_envio).length;
  const conMet = M.n_medidos || 0;
  const act = P.filter(p => p.activado).length;
  const conDato = (lbl, k, flojo) => (cont && typeof cont === 'object' ? bar(lbl, cont[k] ?? 0, total, flojo(cont[k] ?? 0))
    : barEspera(lbl, cont === 'error' ? 'No se pudo contar' : 'Contando…'));
  return bar('Con métricas medidas', conMet, total, conMet/total < .3) +
    conDato('Con teléfono', 'telefono', n => n/total < .3) +
    conDato('Con RUT', 'rut', () => true) +
    conDato('Con dirección', 'direccion', () => true) +
    bar('Ficha de envío completa', conFicha, total, conFicha/total < .3) +
    bar('Ya trabajó con nosotros', act, total) +
    bar('Con nicho declarado', P.filter(p => p.contacto?.nicho).length, total) +
    `<p class="nota" style="margin:14px 0 0"><b>Lo que hay que atacar.</b> La base tiene
     ${nf(P.length)} creadores pero solo <b>${nf(conFicha)}</b> se pueden despachar hoy. Completar
     RUT, teléfono y dirección de los que ya trabajaron con nosotros es el trabajo con mejor
     retorno: son gente que ya dijo que sí.</p>`;
};
const pintarSalud = () => {
  if (!esB()) {
    $('audSalud').innerHTML = saludHTML(Object.fromEntries(CAMPOS_SALUD.map(k => [k, P.filter(p => p.contacto?.[k]).length])));
    return;
  }
  const yo = ++AUD_CONTEO;
  $('audSalud').innerHTML = saludHTML(null);
  const pintar = cont => { if (yo === AUD_CONTEO && $('audSalud')) $('audSalud').innerHTML = saludHTML(cont); };
  contarConDato(CAMPOS_SALUD, editadosCon(P, T.ediciones, CAMPOS_SALUD)).then(pintar, () => pintar('error'));
};
export const pintarAudit = () => {
  $('audKpis').innerHTML = audKpis();

  $('audCols').innerHTML = `
    <div class="hcard"><h4>Quién hace qué</h4>
      <div class="de">Descripción de los perfiles del equipo, compartida. No da acceso: el acceso es la
        lista de miembros (personas en el equipo, arriba)</div>
      <table class="lst" style="margin-top:6px"><thead><tr><th>Perfil</th><th>Qué hace</th>
        <th>Alcance</th><th></th></tr></thead><tbody>
      ${EQUIPO.map((e,i) => `<tr><td><b>${esc(e.n)}</b></td>
        <td style="font-size:12.5px;color:var(--ink2)">${esc(e.rol)}</td>
        <td><span class="e">${esc(e.acceso)}</span></td>
        <td><button class="pbtn sec chico" data-quitaeq="${i}">Quitar</button></td></tr>`).join('')}
      </tbody></table>
      <div class="campos" style="margin-top:10px">
        <label><span class="eyebrow">Perfil</span><input id="eqN" placeholder="Nombre o rol"></label>
        <label><span class="eyebrow">Qué hace</span><input id="eqR" placeholder="Arma campañas"></label>
        <label><span class="eyebrow">Alcance</span><input id="eqA" placeholder="Total"></label>
      </div>
      <button class="pbtn" id="eqAdd" style="margin-top:10px">Agregar acceso</button></div>
    <div class="hcard"><h4>De dónde vienen los datos</h4>
      <div class="de">Cada archivo que entró a la base, con lo que aportó</div>
      <table class="lst" style="margin-top:6px"><thead><tr><th>Archivo</th><th>Tipo</th>
        <th>Cargado</th></tr></thead><tbody>
      ${(M.fuentes||[]).map(f => `<tr><td style="font-size:12.5px"><b>${esc(f.archivo)}</b></td>
        <td style="font-size:12px;color:var(--ink2)">${esc(f.tipo||'')}</td>
        <td style="font-size:12px;color:var(--ink3)">${esc(f.fecha_carga||'')}</td></tr>`).join('')}
      </tbody></table></div>`;

  pintarSalud();

  $('audUso').innerHTML = `
    <div class="campos" style="margin-bottom:6px">
      <label><span class="eyebrow">Persona</span><select id="audQuien">${audOpciones()}</select></label>
      <label><span class="eyebrow">Período</span><select id="audPeriodo">
        ${PERIODOS.map(([k, l]) => `<option value="${k}"${k === AUD_PERIODO ? ' selected' : ''}>${esc(l)}</option>`).join('')}
      </select></label>
    </div>
    <div id="audCifras" role="status"></div>`;
  $('audQuien').onchange = e => { AUD_QUIEN = e.target.value; pintarUso(); };
  $('audPeriodo').onchange = e => { AUD_PERIODO = e.target.value; pintarUso(); };
  pintarUso();
  if (!AUD_MIEMBROS) leerMiembros().then(l => {
    AUD_MIEMBROS = l;
    if ($('audQuien')) $('audQuien').innerHTML = audOpciones();
    if ($('audKpis')) $('audKpis').innerHTML = audKpis();
  }, () => { if ($('audQuien')) $('audQuien').innerHTML = audOpciones('No se pudo leer el equipo'); });
  $('pieAudit').innerHTML = `<b>Para qué sirve esta zona.</b> Dos cosas distintas: medir la
    <b>salud de la base</b> —qué está completo y qué falta, que es trabajo de equipo— y medir el
    <b>uso de la plataforma</b> —si la herramienta se usa o se abandonó.
    <br>El uso se registra por persona, a nombre de quien entró: sesiones, vistas, plantillas abiertas,
    búsquedas, duelos, campañas, altas y ediciones, más el tiempo con la pestaña a la vista. Solo se guardan
    ids y tipos: nunca lo que se escribió en la búsqueda ni datos de contacto. Solo un admin lo ve.`;
  $('eqAdd').onclick = () => {
    const n = $('eqN').value.trim(); if (!n) return;
    sfx('mas');
    equipoGuardar([...EQUIPO, {n, rol: $('eqR').value.trim() || '—', acceso: $('eqA').value.trim() || 'Total'}]);
  };
};
// La actividad de una persona en un período. Se pide de nuevo cada vez que cambia la persona o el período; si
// llega una respuesta vieja (se cambió mientras tanto), no se pinta.
let AUD_MIEMBROS = null, AUD_QUIEN = null, AUD_PERIODO = '30', AUD_PEDIDO = 0;
const audOpciones = (falla = '') => {
  const quien = AUD_QUIEN || YO.id || '';
  const lista = AUD_MIEMBROS || [{user_id: YO.id, email: YO.email, nombre: YO.nombre}];
  return lista.map(m => `<option value="${esc(m.user_id || '')}"${m.user_id ? '' : ' disabled'}${m.user_id === quien ? ' selected' : ''}>
      ${esc(m.nombre || m.email)}${m.nombre ? ' · ' + esc(m.email) : ''}${m.user_id ? '' : ' (todavía sin cuenta)'}</option>`).join('')
    + (falla ? `<option disabled>${esc(falla)}</option>` : '');
};
const pintarUso = async () => {
  const pedido = ++AUD_PEDIDO;
  const quien = AUD_QUIEN || YO.id, periodo = AUD_PERIODO;
  const caja = $('audCifras'); if (!caja) return;
  caja.removeAttribute('data-quien');
  // S44 (B): las ocho cifras con su etiqueta y una barra gris en el lugar del número; en A, el texto de siempre
  caja.innerHTML = esB() ? esqCifras({ que: 'Leyendo la actividad…', etiquetas: AUD_ETIQUETAS }) + esqLineas({ que: '', lineas: 3, alto: 12 })
    : '<p class="nota">Leyendo la actividad…</p>';
  let r, adm;
  try {
    await vaciarActividad();               // lo de esta sesión también cuenta
    const filas = await leerActividad(quien, rangoPeriodo(periodo).desde);
    r = resumirActividad(filas);
    adm = esB() ? accionesAdmin(filas) : [];   // S76: lo que hizo como admin en Usuarios (solo en B)
  } catch {
    if (pedido === AUD_PEDIDO && $('audCifras')) $('audCifras').innerHTML = esB()
      ? errorBloque({ que: 'la actividad', clave: 'aud', accion: 'aud-reintentar' })
      : '<p class="nota"><b style="color:var(--bad)">No se pudo leer la actividad.</b> Revisa la conexión y vuelve a abrir Auditoría.</p>';
    return;
  }
  if (pedido !== AUD_PEDIDO || !$('audCifras')) return;
  marcarBien('aud');
  const mins = Math.round(r.seg / 60);
  const vistas = Object.entries(r.vistas).sort((a,b)=>b[1]-a[1]);
  const maxV = Math.max(...vistas.map(x=>x[1]), 1);
  $('audCifras').innerHTML = `
    <div class="cifras3" style="margin-bottom:14px">
      <div class="cf"><b>${nf(r.sesiones)}</b><span>sesiones</span></div>
      <div class="cf"><b>${mins < 60 ? mins+' min' : (mins/60).toFixed(1)+' h'}</b><span>tiempo de uso</span></div>
      <div class="cf"><b>${nf(r.fichas)}</b><span>plantillas abiertas</span></div>
      <div class="cf"><b>${nf(r.busquedas)}</b><span>búsquedas</span></div>
      <div class="cf"><b>${nf(r.duelos)}</b><span>duelos comparados</span></div>
      <div class="cf"><b>${nf(r.campanas)}</b><span>campañas creadas</span></div>
      <div class="cf"><b>${nf(r.altas)}</b><span>creadores agregados a mano</span></div>
      <div class="cf"><b>${nf(r.ediciones)}</b><span>ediciones</span></div>
    </div>
    ${vistas.length ? vistas.map(([k,n2]) => bar(VISTA_LBL[k] || k, n2, maxV)).join('')
      : '<p class="nota">Sin navegación registrada en este período.</p>'}
    ${r.ultima ? `<p class="nota" style="margin:12px 0 0">Último movimiento: ${esc(new Date(r.ultima).toLocaleString('es-CL'))}.</p>` : ''}
    ${adm.length ? `<div class="aud-admin" id="audAdmin"><h4>Acciones de admin</h4>
      <p class="nota">Lo que hizo en Ajustes → Usuarios: crear, cambiar contraseñas o roles, eliminar y quitar códigos.</p>
      <ul>${adm.slice(0, 100).map(a => `<li data-tipo="${esc(a.tipo)}"><span>${esc(a.texto)}</span>
        <time datetime="${esc(a.creado)}">${esc(new Date(a.creado).toLocaleString('es-CL'))}</time></li>`).join('')}</ul></div>` : ''}`;
  $('audCifras').dataset.quien = quien;
};
const AUD_ETIQUETAS = ['sesiones', 'tiempo de uso', 'plantillas abiertas', 'búsquedas', 'duelos comparados',
  'campañas creadas', 'creadores agregados a mano', 'ediciones'];
acciones({ 'aud-reintentar': () => pintarUso() });
const VISTA_LBL = {home:'Home', busca:'Creadores', camps:'Campañas', camp:'Armar campaña',
  aud:'Audiencia', rep:'Reportes', est:'Estadística', cfg:'Ajustes', scout:'Scouting',
  desp:'Despacho', audit:'Auditoría'};
// Las etiquetas de personalidad de la ficha van por data-accion (vistas/alta-editor.js).

/* ================= GLOSARIO DE MÉTRICAS ================= */
// Una entrada por número que la plataforma muestra: qué es, cómo se calcula, de dónde sale el
// dato y qué cuidado hay que tener. Si alguien discute una cifra, se abre acá y se termina.
const GLOSARIO = [
  {n:'Seguidores totales', g:'tamaño',
   f:'Suma de los seguidores de <b>todas</b> las cuentas de la persona.',
   d:'De la medición de cada cuenta, o de la columna Followers de la planilla.',
   ojo:'No es alcance. Es cuánta gente lo sigue, no cuánta ve una publicación.'},
  {n:'Categoría', g:'tamaño',
   f:'Se decide por los seguidores totales: <b>Nano</b> hasta 10 mil · <b>Micro</b> 10 mil a 100 mil · <b>Macro</b> 100 mil a 1 millón · <b>Celebrity</b> sobre 1 millón.',
   d:'Los cortes son los de la agencia, verificados contra la planilla maestra.',
   ojo:'Una persona con dos cuentas puede subir de categoría por la suma, aunque ninguna cuenta sola llegue.'},
  {n:'Engagement rate medido', g:'rendimiento',
   f:'<code>(likes + comentarios) ÷ alcance</code> de cada publicación, promediado y ponderado por seguidores cuando hay varias cuentas.',
   d:'De las publicaciones que estuvieron bajo seguimiento nuestro.',
   ojo:'Es un <i>blended rate</i>: cuando una pieza se viraliza el alcance supera a los seguidores y el número se dispara. Sobre {TOPE} se marca y no encabeza rankings.'},
  {n:'Engagement declarado', g:'rendimiento',
   f:'Se toma tal cual viene en la columna Engagement de la planilla de scouting.',
   d:'Lo declara quien armó la lista, no lo medimos nosotros.',
   ojo:'No entra en ninguna estadística. Hay valores imposibles en la fuente, así que se lee como referencia y nada más.'},
  {n:'Likes y comentarios promedio', g:'rendimiento',
   f:'Promedio por publicación de la cuenta, ponderado por seguidores si hay varias.',
   d:'De la medición de cada cuenta.',
   ojo:'En la plantilla también aparecen por cada mil seguidores, que es la forma justa de comparar tamaños distintos.'},
  {n:'Audiencia femenina y Chile', g:'audiencia',
   f:'Porcentaje de la audiencia, ponderado por seguidores entre las cuentas de la persona.',
   d:'De la composición de audiencia medida.',
   ojo:'Solo existe para los perfiles medidos. Los de scouting van en blanco.'},
  {n:'Alcance esperado por pieza', g:'proyección',
   f:'<code>seguidores de cada red × alcance por pieza de esa red</code>, sumado.',
   d:'El alcance por pieza sale de nuestras campañas: {IG} de los seguidores en Instagram y {TT} en TikTok.',
   ojo:'Es una expectativa, no una promesa. Se puede cambiar arriba y todo se recalcula.'},
  {n:'EMV', g:'plata',
   f:'<code>impresiones × {EMVIMP}</code>.',
   d:'Ese valor por impresión salió constante en las {NP} piezas que tenemos medidas.',
   ojo:'EMV es valor equivalente en publicidad, no plata que entra a la caja. Sirve para comparar, no para facturar.'},
  {n:'EMV por seguidor', g:'plata',
   f:'<code>EMV generado ÷ seguidores de quienes participaron</code>, por categoría.',
   d:'De las campañas cargadas.',
   ojo:'Responde "cuánto rinde cada seguidor que contrato". Por eso un nano le gana a un celebrity aunque genere menos EMV total.'},
  {n:'Impresiones por seguidor', g:'proyección',
   f:'<code>impresiones de la pieza ÷ seguidores de la cuenta</code>.',
   d:'Una fila por publicación medida.',
   ojo:'Es la variable con la que se arma la campana: es lo único incierto, porque el EMV por impresión es constante.'},
  {n:'Tasa de activación', g:'operación',
   f:'<code>perfiles que publicaron ÷ perfiles invitados</code>.',
   d:'De las campañas cargadas: hoy {ACT}.',
   ojo:'Es la palanca más barata que tiene la agencia: subirla no cuesta plata, cuesta elegir mejor y hacer seguimiento.'},
  {n:'Rinde vs lo esperado para su tamaño', g:'rendimiento',
   f:'Se ajusta una recta entre <code>ln(seguidores)</code> y <code>ln(engagement)</code> de toda la base medida, y se divide el engagement real por el que esa recta predice.',
   d:'Las cuentas medidas con engagement confiable.',
   ojo:'×1 es "rinde lo normal para su tamaño". Es el indicador que decide el duelo, porque no premia al más grande.'},
  {n:'Centro y factor de dispersión', g:'estadística',
   f:'Se toma el <b>logaritmo</b> de los datos, se calculan su media (μ) y su desviación (σ), y se vuelve: centro = <code>e^μ</code>, factor = <code>e^σ</code>.',
   d:'El corte de datos que estés mirando en Estadística.',
   ojo:'Se usa el logaritmo porque los datos están torcidos a la derecha: una media normal daría un límite inferior negativo, que es imposible.'},
  {n:'68% del universo', g:'estadística',
   f:'<code>centro ÷ factor</code> hasta <code>centro × factor</code>. En logaritmos es μ±1σ.',
   d:'El mismo corte.',
   ojo:'En escala logarítmica las bandas se multiplican y se dividen, no se suman y se restan.'},
  {n:'Tarifario sugerido', g:'plata',
   f:'Se invierte la distribución: <code>alcance = e^(μ − z·σ)</code> con la z de la confianza elegida, y ese alcance se pasa a pesos con el EMV por impresión.',
   d:'Las piezas medidas de esa categoría.',
   ojo:'Subir la confianza baja el precio máximo. Eso es el precio de la certeza, no un error.'},
  {n:'Punto de equilibrio', g:'plata',
   f:'<code>costo ÷ (seguidores × piezas × {EMVIMP})</code>: el alcance mínimo, sobre los seguidores, para que el EMV cubra lo pagado.',
   d:'Lo que escribas como costo, más el benchmark.',
   ojo:'El percentil que aparece al lado es, directamente, la probabilidad de no recuperar el costo.'},
  {n:'Retorno esperado (ROI en EMV)', g:'plata',
   f:'<code>EMV esperado ÷ costo</code>.',
   d:'Proyección con el benchmark y el costo que escribas.',
   ojo:'Está en EMV, no en ventas. Un ×3 en EMV no es un ×3 en facturación.'},
  {n:'Ficha de envío lista', g:'operación',
   f:'Tiene <b>RUT y dirección</b> cargados.',
   d:'De la planilla de scouting o de lo que complete el equipo.',
   ojo:'Es el número que decide si podemos despachar sin escribirle a la persona. Hoy es el cuello de botella real.'},
];
export const gloPintar = () => {
  const q = sinAc(($('gloQ')?.value || '').trim());
  const T = {tope: pf(CFG.er_tope,0), ig: p0(CFG.imp_seg_INSTA), tt: p0(CFG.imp_seg_TIK_TOK),
    emvimp: clp(CFG.emv_imp), np: B.n_posts, act: p0(CFG.activacion)};
  const rell = t => t.replace('{TOPE}', T.tope).replace('{IG}', T.ig).replace('{TT}', T.tt)
    .replace(/\{EMVIMP\}/g, T.emvimp).replace('{NP}', T.np).replace('{ACT}', T.act);
  const ver = GLOSARIO.filter(g => !q ||
    sinAc([g.n, g.g, g.f, g.d, g.ojo].join(' ')).includes(q));
  $('gloSalida').innerHTML = ver.length ? `<div class="glo">
    ${ver.map((g,i) => `<div class="gloit" style="--i:${Math.min(i,10)}">
      <div class="glocab"><b>${esc(g.n)}</b><span class="e">${esc(g.g)}</span></div>
      <div class="glof">${rell(g.f)}</div>
      <div class="glod"><span>De dónde sale</span>${rell(g.d)}</div>
      <div class="gloojo"><span>Ojo</span>${rell(g.ojo)}</div>
    </div>`).join('')}</div>`
    : '<p class="nota" style="margin:8px 0 0">Ninguna métrica calza con eso.</p>';
};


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
// S76: la marca de inactividad y el aviso de cierre (src/inactividad.js) también son del aparato: no se exportan.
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
  $('cmpX').onclick = cerrarDuelo;
  $('expBajar').onclick = ev => {
    const b = ev.target;
    try {
      const url = URL.createObjectURL(new Blob([expTexto()], {type: 'application/json'}));
      const a = document.createElement('a');
      a.href = url; a.download = expArchivo();
      document.body.appendChild(a); a.click(); a.remove();
      // soltar el objeto en el mismo tic cancela la descarga en algunos navegadores
      setTimeout(() => URL.revokeObjectURL(url), 10000);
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
  $('cmpX').onclick = cerrarDuelo;
  $('impArchivo').onchange = async ev => {
    const a = ev.target.files?.[0]; if (!a) return;
    $('impTexto').value = await a.text();
    impRevisar();
  };
  $('impRevisar').onclick = impRevisar;
  $('impConfirmar').onclick = impConfirmar;
};

// Los listeners y lo fijo de la pantalla. S46: se llama al cargar este módulo (vistas/perezosas.js), la primera
// vez que se abre Ajustes, Despacho o Auditoría, o cuando el navegador queda libre.
export const montarMas = () => {
  $('pieCfg').innerHTML = `<b>Qué es "valor de referencia".</b> Es el número que sale medido de las
    campañas cargadas — no una suposición. Si lo cambias, el campo queda marcado en amarillo para que
    se sepa que ahí hay una decisión humana y no un dato.
    <br><b>Es la configuración de todo el equipo.</b> Se guarda en la base: los valores y las fórmulas son
    los mismos para todos, y solo un admin los cambia. Al guardar se aplican al tiro en esta pantalla; el
    resto del equipo los ve al recargar.
    <br><b>Los porcentajes se escriben como número:</b> 49 para 49%.
    <br><b>El sonido</b> se prende en el menú <b>Más</b> → <b>Efectos de sonido</b>. Está sintetizado en el
    navegador — no hay archivos de audio — y se recuerda en este aparato.`;
  document.body.addEventListener('click', e => {
    const b = e.target.closest('[data-quitaeq]');
    if (!b) return;
    sfx('menos');
    equipoGuardar(EQUIPO.filter((_,i) => i !== +b.dataset.quitaeq));
  });
  $('gloQ').addEventListener('input', gloPintar);
};
