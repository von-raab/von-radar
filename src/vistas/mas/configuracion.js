// Ajustes (vistas/mas.js): los valores de la configuración del equipo (CFG), cómo se declara la publicidad, el alcance
// por pieza según tamaño y las fórmulas editables. Lo configurable (CFG) vive en estado.js; acá se pinta, se edita y se
// guarda. pintarCfg() también pinta las secciones de solo admin que viven aparte (Usuarios, Seguridad, la captura).
import { esc, numCL } from '../../ui/formato.js';
import { cargar } from '../../ui/cargar.js';
import { $ } from '../../ui/dom.js';
import { sfx } from '../../ui/sonido.js';
import { FORM_DEF, FORM, formDeLaBase, formEval } from '../formulas.js';
import { TRAMO_ORDEN } from '../../calculo/personas.js';
import { REF_REDES, ajusteDeTramo, origenReferencia, tramosMedidos, refDeCampos } from '../../calculo/referencia.js';
import { referenciaDe } from '../referencia.js';
import { M, BENCH, CFG, CFG_DEF, esAdmin, configGuardar, cfgGuardar, cfgEnRango, cfgRestablecer, cfgVolverAGuardada,
  recalcER } from '../../app/estado.js';
import { invalidarCachesER } from '../audiencia.js';
import { DIVULGACION_DEF, validarDivulgacion } from '../../calculo/cruce.js';
import { render } from '../creadores.js';
import { pintarHome } from '../home.js';
import { pintarUsuarios } from '../usuarios.js';
import { pintarSeguridad } from '../seguridad.js';
import { pintarCapturaAjustes } from '../captura-ajustes.js';

// Cómo se muestra cada valor en Configuración. CFG y sus valores medidos están en estado.js.
const CFG_META = {
  emv_imp:        ['EMV por impresión', 'CLP', `medido en ${BENCH.campana_base}: constante en las ${BENCH.n_posts} piezas. Es la tarifa estándar de la industria para EMV.`],
  imp_seg_INSTA:  ['Alcance por pieza · Instagram', 'del total de seguidores', `mediana de las piezas de Instagram en ${BENCH.campana_base}`],
  imp_seg_TIK_TOK:['Alcance por pieza · TikTok', 'del total de seguidores', `mediana de las piezas de TikTok en ${BENCH.campana_base}`],
  activacion:     ['Tasa de activación', 'de los invitados publica', 'perfiles que publicaron sobre invitados, en las campañas cargadas'],
  costo_creador:  ['Costo por creador', 'CLP', 'lo que se paga en promedio por creador. En cero si es canje puro.'],
  costo_producto: ['Costo del producto enviado', 'CLP', 'lo que cuesta el producto + envío. Se usa para calcular lo que se pierde con quien no publica.'],
  er_tope:        ['Tope de engagement confiable', 'sobre esto se marca con *', 'el engagement combinado se dispara cuando una pieza se viraliza'],
  // S88: los días de Mi día
  dias_sin_respuesta: ['Mi día: días sin respuesta del cliente', 'días', 'una propuesta enviada pasa a "Esperando a otros" si nadie responde su lista en estos días.'],
  dias_entrega:   ['Mi día: días que tarda un despacho', 'días', 'el Radar no sabe cuándo llega un envío: lo da por entregado estos días después de despacharlo.'],
  dias_publicar:  ['Mi día: días para publicar', 'días', 'un despacho entregado pasa a "Esperando" si el creador no publica en estos días.'],
  // S94: el cruce con el export
  dias_gracia_post: ['Días de gracia para publicar', 'días', 'una pieza comprometida queda "vencida sin post" si el export no trae su publicación en estos días después de su fecha.'],
};
const CFG_PCT = new Set(['imp_seg_INSTA','imp_seg_TIK_TOK','activacion','er_tope']);

/* ================= FÓRMULAS EDITABLES =================
   FORM_DEF, FORM, formEval y formCalc están en vistas/formulas.js (S46). */
const formGuardar = () => configGuardar({ formulas: Object.fromEntries(Object.keys(FORM_DEF)
  .filter(k => FORM[k] !== FORM_DEF[k].expr).map(k => [k, FORM[k]])) }, 'las fórmulas')
  .then(r => { if (!r.ok) { formDeLaBase(); if ($('cfgSalida')) pintarCfg(); } return r; });

/* ================= CONFIGURACIÓN ================= */
// Hallazgo datos-y-calculos-4 (2026-11-18): el alcance por pieza de cada red se puede ajustar por tamaño.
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

// S94: "Cómo se declara la publicidad", las palabras (hashtags) que el cruce con el export busca en cada post.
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
  pintarUsuarios();   // S59: la sección Usuarios (solo admin; si no, queda oculta)
  pintarSeguridad();  // S76: la sección Seguridad (código de los admins e inactividad; solo admin)
  pintarCapturaAjustes();  // S102: la captura automática (Apify): estado, topes y gasto; solo admin
  const admin = esAdmin(), dis = admin ? '' : ' disabled';
  $('cfgSalida').innerHTML = `<div class="cfgrid">
    ${Object.keys(CFG_DEF).map(k => {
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
  ${pintarDivulgacion(dis)}
  ${pintarRefTramo(dis)}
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
    // S67: un campo de porcentaje lee "0.230" como 0,23 (numCL decimal), no como 230, y lo que no es un
    // número o queda fuera de rango se avisa en su campo y no se guarda nada, en vez de descartarlo en silencio.
    const nuevos = {}, malos = [];
    $('cfgSalida').querySelectorAll('[data-cfg]').forEach(el => {
      const k = el.dataset.cfg;
      avisoCfg(el, '');
      // Un campo que nadie tocó no cambia: lo que muestra va redondeado y guardarlo pisaría el valor medido.
      if (el.value === el.defaultValue) return;
      let v = numCL(el.value, {decimal: CFG_PCT.has(k)});
      if (!isFinite(v)) { malos.push([el, 'No es un número.']); return; }
      v = CFG_PCT.has(k) ? v/100 : v;
      if (!cfgEnRango(k, v)) { malos.push([el, 'Fuera de rango: no se guardó.']); return; }   // un valor absurdo no se guarda
      nuevos[k] = v;
    });
    // 2026-11-18: el alcance por tamaño (vacío = el general; lo que nadie tocó queda como estaba)
    const camposRef = [...$('cfgSalida').querySelectorAll('[data-ref-tramo]')];
    camposRef.forEach(el => avisoCfg(el, ''));
    const ref = refDeCampos(camposRef.map(el => ({ tramo: el.dataset.refTramo, red: el.dataset.refRed, texto: el.value,
      tocado: el.value !== el.defaultValue })), CFG.ref_tramo, t => numCL(t, { decimal: true }));
    ref.malos.forEach(({ i, motivo }) => malos.push([camposRef[i], motivo]));
    // S94: las palabras de la publicidad (lo que nadie tocó queda como estaba)
    const campoDiv = /** @type {HTMLInputElement | null} */ ($('cfgDivulgacion'));
    let divulgacion = null;
    if (campoDiv) {
      avisoCfg(campoDiv, '');
      if (campoDiv.value !== campoDiv.defaultValue) {
        const v = validarDivulgacion(campoDiv.value);
        if (v.ok) divulgacion = v.palabras; else malos.push([campoDiv, v.error]);
      }
    }
    if (malos.length) { malos.forEach(([el, txt]) => avisoCfg(el, txt)); malos[0][0].focus(); sfx('nada'); return; }
    Object.assign(CFG, nuevos);
    CFG.ref_tramo = ref.ref;
    if (divulgacion) CFG.divulgacion = divulgacion;
    await cargar([['Aplicando los valores nuevos','proyecciones, reportes y estadística'],
                  ['Recalculando','']], () => { cfgAplicar(); cfgGuardarYa(); });
  };
  $('cfgReset').onclick = () => { cfgRestablecer(); cfgAplicar(); cfgGuardarYa(); };
};
// El aviso de un campo de Ajustes que no se pudo guardar (S67); con texto vacío lo saca.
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
