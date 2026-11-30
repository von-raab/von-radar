// Crear campaña (vistas/campanas.js): proyectar lo que se está armando, crear la campaña (la pone en marcha con sus
// invitados y sus tareas, S38) y el texto de "Copiar el brief" de una campaña ya guardada (S68).
import { esc, nf, kf, p0, clp, clpk, fechaTxt, erCopia } from '../../ui/formato.js';
import { diaMas, hoyISO } from '../../ui/fechas.js';
import { cargar } from '../../ui/cargar.js';
import { $ } from '../../ui/dom.js';
import { RED } from '../../ui/redes.js';
import { SON, sfx } from '../../ui/sonido.js';
import { leerCampoNum } from '../../ui/campos-num.js';
import { TRAMO_LBL } from '../../calculo/personas.js';
import { proyectar as proyectarCon } from '../../calculo/proyeccion.js';
import { validarQue, validarVariantes } from '../../calculo/brief.js';
import { validarCuentasMarca } from '../../calculo/cruce.js';
import { extraInvitado } from '../../calculo/invitados.js';
import { notaComoSeCalcula, msgsProyectar } from '../proyeccion-textos.js';
import { referenciaDe, notaReferencia } from '../referencia.js';
import { M, B, P, PID, CFG, CFG_DEF, cpsAgregar, todasCampanas } from '../../app/estado.js';
import { registrar } from '../../datos/actividad.js';
import { crearCampanaCreadores, crearPasos } from '../../datos/trabajo.js';
import { pasosIniciales, creadoresDeCampana, piezasDe, noAcepto } from '../../calculo/seguimiento.js';
import { guardando } from '../../ui/guardado.js';
import { formCalc } from '../formulas.js';
import { sumarPasos } from '../alertas.js';
import { ponerEnMarcha, abrirCampanaVista } from '../campana.js';
import { BRIEF, redesBrief, redesTxt, avisarBrief, extraDeBrief, fechasBrief } from './brief.js';
import { SEL, INV, invitadoDe } from './invitados.js';

// Los números de la campaña que se está armando: los creadores elegidos, las plataformas y el costo del paso 1, la configuración y las fórmulas vigentes.
export const proyectar = () => proyectarCon(SEL, PID,
  {redes: redesBrief(), costo: leerCampoNum($('cCosto')) || 0}, CFG, formCalc);
// Los mensajes del cargador al proyectar: se arman al mostrarse, con los valores de Ajustes de ese momento (CFG, lo
// que usa proyectar), no con el benchmark medido (2026-11-18, vistas/proyeccion-textos.js).
const msgs = () => msgsProyectar({ n: P.length, cuentas: M.n_cuentas, b: B, cfg: CFG, def: CFG_DEF });
// hoyISO y diaMas (la fecha de Chile, sin el salto de día de toISOString) viven en ui/fechas.js.
export const fecha = n => diaMas(n).toLocaleDateString('es-CL', {day:'numeric', month:'long'});
const slugCamp = t => (t||'campana').normalize('NFD').replace(/[̀-ͯ]/g,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,34);

/* ---------- la campaña queda lista: las plantillas entran volando ---------- */
// Movimiento con sentido: cada creador elegido "vuela" a su lugar en el equipo. Rápido (bajo
// medio segundo por carta, todas encimadas) y una sola vez, para que no canse. La animación es
// de CSS: se dispara y listo, nadie espera a que termine para ver la proyección.
const volarPlantillas = ids => {
  const cont = $('proyVuelo');
  const gente = ids.map(id => PID.get(id)).filter(Boolean).slice(0, 12);
  if (!gente.length) return;
  cont.classList.remove('oculto');
  cont.innerHTML = `<div class="vtit"><b>El equipo quedó así</b>
      <span>${gente.length} ${gente.length === 1 ? 'creador' : 'creadores'} en cancha</span></div>
    <div class="vpista">${gente.map((p,i) => `
      <div class="vcarta" style="--i:${i};--gi:${(i%2?1:-1)*(18+i*4)}deg">
        <span class="av trchip ${p.tier}">${esc(p.ini)}</span>
        <b>${esc(p.u)}</b>
        <em>${kf(p.seg)} · ${esc(TRAMO_LBL[p.tramo]||'')}</em>
      </div>`).join('')}</div>`;
  if (SON) gente.forEach((_,i) => setTimeout(() => sfx('tick'), i*70));
};

/* ---------- el brief copiable ----------
   El texto de "Copiar el brief" (en la vista de la campaña, S38): el periodo, las plataformas, los invitados con lo
   que se sigue de cada uno, Qué sí y Qué no, la proyección y las fichas. */
// S68: `piezasDe(id)` y `detalle(id)` dicen las piezas y lo que se sigue de cada invitado (de la campaña guardada: su
// `extra` y sus filas de campana_creadores).
const lineasQue = (titulo, l) => l?.length ? ['', titulo, ...l.map(x => `  - ${x}`)] : [];
const textoBrief = ({ nom, cli, cod, desde, hasta, extra, enRedes, gente, r, pzIgual, conFicha, sinFicha,
  piezasDe: piezasDeId, detalle }) => [

        `CAMPAÑA: ${nom}`, `Cliente: ${cli}`, `Código: ${cod}`,
        desde ? `Periodo de tracking: ${fechaTxt(desde)} al ${hasta ? fechaTxt(hasta) : '—'} (${desde} al ${hasta || '—'})`
          : 'Periodo de tracking: sin periodo declarado',
        // S36: las plataformas, los formatos y las keywords
        `Plataformas: ${enRedes}`,
        `Formatos: ${extra.formatos.length ? extra.formatos.join(', ') : 'sin definir'}`,
        `Keywords: ${extra.keywords.length ? extra.keywords.join(', ') : 'sin keywords'}`,
        `Piezas por creador: ${pzIgual != null ? pzIgual : 'distintas por creador (ver INVITADOS)'}`,
        '', `INVITADOS (${gente.length})`,
        ...gente.map(p => `  ${p.u} · ${TRAMO_LBL[p.tramo]} · ${nf(p.seg)} seg · ER ${erCopia(p.er)} · ` +
          `${p.ficha_envio ? 'ficha lista' : 'FALTA FICHA'}${p.activado ? ' · ya trabajó con nosotros' : ''}` +
          `${pzIgual != null ? '' : ` · ${piezasDeId(p.id)} ${piezasDeId(p.id) === 1 ? 'pieza' : 'piezas'}`}` +
          detalle(p.id)),   // S37: qué se sigue y las piezas por formato
        ...lineasQue('QUÉ SÍ', extra.dos), ...lineasQue('QUÉ NO', extra.donts),
        // 2026-11-18: de dónde sale la referencia de alcance para estos invitados (vistas/referencia.js)
        '', 'PROYECCIÓN', '  ' + referenciaDe(gente),
        `  Alcance sumado: ${nf(r.seg)} seguidores (con superposición)`,
        `  Impresiones esperadas: ${nf(r.impR)}`,
        `  EMV esperado: ${clp(r.emvR)}`,
        `  Publicarían ${Math.round(r.n*r.act)} de ${r.n} (activación ${p0(r.act)})`,
        '', 'FICHAS', `  ${conFicha} con RUT y dirección · ${sinFicha} por capturar`,
      ].join('\n');

/* ---------- "Copiar el brief" de la vista de la campaña (S68, U6) ----------
   Se arma cada vez desde la campaña guardada (sus columnas y su `extra`) y sus creadores (campana_creadores en el
   historial de cada persona, con lo que se sigue de cada uno), no desde lo que había en memoria al crearla: el botón
   está siempre, también después de recargar o en otro computador. La proyección se vuelve a calcular con los
   benchmarks de hoy. */
const detalleDe = h => {
  const x = extraInvitado(h);
  const pz = Object.entries(x.piezas_por_formato).map(([f, n]) => `${n} ${f}`).join(' + ');
  return `${x.redes_seguir.length ? ` · sigue ${x.redes_seguir.map(r => RED[r] || r).join(' y ')}` : ''}` +
    `${pz ? ` · ${pz}` : ''}${x.canje ? ` · canje ${clp(x.canje)}` : ''}`;
};
/** El texto de "Copiar el brief" de una campaña (2026-11-17: sin quienes no aceptaron). @param {any} c */
export const briefDeCampana = c => {
  const filas = creadoresDeCampana(P, c).filter(f => !noAcepto(f.h));
  const gente = filas.map(f => f.p);
  const piezas = new Map(filas.map(({ p, h }) => [p.id, piezasDe(h).comprometidas ?? Math.floor(+h.pub || 0)]));
  const detalles = new Map(filas.map(({ p, h }) => [p.id, detalleDe(h)]));
  const redes = Array.isArray(c.plataformas) ? c.plataformas : [];
  const r = proyectarCon(new Map(gente.map(p => [p.id, piezas.get(p.id) || 1])), PID, { redes, costo: 0 }, CFG, formCalc);
  const pzs = [...piezas.values()], pzIgual = pzs.length && pzs.every(x => x === pzs[0]) ? pzs[0] : null;
  const conFicha = gente.filter(p => p.ficha_envio).length;
  const lista = v => Array.isArray(v) ? v : [];
  return textoBrief({ nom: c.nombre, cli: c.cliente || 'Sin cliente', cod: c.id, desde: c.desde, hasta: c.hasta,
    extra: { formatos: lista(c.formatos), keywords: lista(c.keywords), dos: lista(c.dos), donts: lista(c.donts) },
    enRedes: redes.length ? redesTxt(redes) : (c.redes || redesTxt([])), gente, r, pzIgual, conFicha,
    sinFicha: gente.length - conFicha, piezasDe: id => piezas.get(id), detalle: id => detalles.get(id) || '' });
};

/* ---------- poner en marcha (S38) ----------
   La campaña con su brief en campanas.extra, los invitados en campana_creadores (S37) y las tareas a mano con fecha (campana_pasos: seguimiento en Lefty y despacho, que
   S32 alerta si vencen). Mientras se guarda, "Armando tu campaña…"; después, la vista de la campaña. Los
   invitados entran al historial de cada persona en memoria, como quedan al recargar (adaptador, histDe), y
   así la vista los encuentra. Si la campaña no se guardó, no se abre nada: el aviso queda en "Poner en marcha". */
const ponerEnMarchaB = async ({ nom, cli, cod, desde, hasta, que, marca, variantes }) => {
  const r = proyectar();
  const gente = [...SEL.keys()].map(id => PID.get(id)).filter(Boolean);
  // S68: Qué sí / Qué no van a extra.dos / donts (el formulario público los lee); el brief copiable se arma después
  // desde la campaña guardada (briefDeCampana)
  const redes = redesBrief(), extra = { ...extraDeBrief(variantes), dos: que.dos, donts: que.donts, cuentas_marca: marca };
  const filasInv = gente.map(p => ({ campana_id: cod, persona_id: p.id, piezas: SEL.get(p.id) || 0,
    extra: extraInvitado(INV.get(p.id) || invitadoDe(p, SEL.get(p.id) || 1)) }));
  const hoy = hoyISO();     // la fecha de ahora: la pestaña puede llevar abierta desde antes de la medianoche
  const pasos = pasosIniciales({ desde, hasta }, hoy);
  registrar('campana');
  let fallo = null, aviso = '';
  await ponerEnMarcha({ nombre: nom, gente, lineas: ['Guardando la campaña',
    `Invitando a ${gente.length} ${gente.length === 1 ? 'creador' : 'creadores'}`,
    `Dejando ${pasos.length} tareas a mano con fecha`] }, async marcar => {
    const g = await cpsAgregar({ id: cod, nombre: nom, cliente: cli, tipo: 'campana', desde, hasta,
      redes: redes.length ? redes.map(x => RED[x] || x).join(', ') : 'Instagram, TikTok', influencers: gente.length,
      perfiles: r.cuentas, activos: null, piezas: null, impresiones: null, emv: null, carga: hoy, ...extra });
    if (!g.ok) { fallo = g.error; return; }
    marcar(0);
    const inv = await guardando(crearCampanaCreadores(filasInv), 'los invitados', { id: cod });
    if (inv.ok) {
      filasInv.forEach(f => {
        const p = PID.get(f.persona_id); if (!p) return;
        (p.hist ||= []).push({ ...f.extra, cid: cod, c: nom, cli, tipo: 'campana', desde, act: 0, pub: f.piezas, imp: 0, emv: 0 });
      });
      marcar(1);
    } else aviso = 'Los invitados no quedaron guardados en la base: la tabla de creadores queda vacía.';
    const ps = await guardando(crearPasos(cod, pasos), 'las tareas', { id: cod });
    if (ps.ok) { sumarPasos(ps.valor); marcar(2); }
    else aviso = (aviso ? aviso + ' ' : '') + 'Las tareas a mano no quedaron guardadas.';
  });
  if (fallo) {
    $('flujo').innerHTML = `<p class="nota aviso-guardado" role="alert">
      <b style="color:var(--bad)">La campaña no quedó guardada en la base.</b> ${esc(fallo?.message || '')}
      Revisa la conexión y vuelve a apretar <b>Crear campaña</b>.</p>`;
    sfx('nada');
    return;
  }
  await abrirCampanaVista(cod, aviso);
};

/** "Calcular proyección": los KPI de lo que se está armando, con cómo se calcula y la referencia de alcance. */
export const armarProyeccion = async () => {
  if (!SEL.size) { $('proyVacia').innerHTML = 'Primero agrega creadores en el paso 2.'; return; }
  volarPlantillas([...SEL.keys()]);      // la animación corre sola; los números no la esperan
  const r = await cargar(msgs(), proyectar);
  $('proyVacia').classList.add('oculto');
  $('proyKpis').classList.remove('oculto');
  $('proyNota').classList.remove('oculto');
  $('proyKpis').innerHTML = `
    <div class="kpi big"><b>${clpk(r.emvR)}</b><span>EMV esperado</span></div>
    <div class="kpi"><b>${kf(r.impR)}</b><span>impresiones esperadas</span></div>
    <div class="kpi"><b>${kf(r.seg)}</b><span>seguidores alcanzables</span></div>
    <div class="kpi"><b>${r.n}</b><span>creadores invitados</span></div>
    <div class="kpi"><b>${Math.round(r.n*r.act)}</b><span>publicarían</span></div>
    ${r.costoTot ? `<div class="kpi"><b>${clpk(r.costoTot)}</b><span>costo total</span></div>
      <div class="kpi"><b>${r.roi ? r.roi.toLocaleString('es-CL',{maximumFractionDigits:1})+'x' : '—'}</b>
      <span>retorno en EMV</span></div>` : ''}`;
  // Con los valores que usó el cálculo (CFG); si alguno es de Ajustes, lo dice con el medido al lado. Debajo, de dónde
  // sale la referencia de alcance para estos creadores (hallazgo datos-y-calculos-4, 2026-11-18).
  const gente = [...SEL.keys()].map(id => PID.get(id)).filter(Boolean);
  $('proyNota').innerHTML = notaComoSeCalcula(B, CFG, CFG_DEF, r, { kf, clpk }) + notaReferencia(gente);
};

/** "Crear campaña": con el brief completo y un código que no exista, la pone en marcha y abre su vista (S38). */
export const crearCampana = async () => {
  if (!SEL.size) {
    $('flujo').innerHTML = '<div class="vacia">Primero agrega creadores en el paso 2.</div>';
    return;
  }
  // S36: el brief tiene que estar completo antes de crear nada
  const fechas = fechasBrief();
  if (!fechas.ok) {
    avisarBrief(fechas.error, $(fechas.campo === 'desde' ? 'cDesde' : 'cHasta')); sfx('nada'); return;
  }
  if (!BRIEF.plataformas.size) {
    avisarBrief('Elige al menos una plataforma para la campaña.', $('cPlat').querySelector('button')); sfx('nada'); return;
  }
  // S68: Qué sí / Qué no, hasta 10 líneas de 120 caracteres cada una
  const que = validarQue($('cDos').value, $('cDonts').value);
  if (!que.ok) { avisarBrief(que.error, $(que.campo === 'dos' ? 'cDos' : 'cDonts')); sfx('nada'); return; }
  // S94: las cuentas de la marca, hasta 5
  const marca = validarCuentasMarca($('cMarca').value);
  if (!marca.ok) { avisarBrief(marca.error, $('cMarca')); sfx('nada'); return; }
  // S95: las variantes del producto, hasta 3
  const vars = validarVariantes($('cVar').value);
  if (!vars.ok) { avisarBrief(vars.error, $('cVar')); sfx('nada'); return; }
  const nom = $('cNom').value.trim() || 'Campaña sin nombre';
  const cli = $('cCli').value.trim() || 'Sin cliente';
  const cod = slugCamp(cli) + '-' + slugCamp(nom);
  // Si el código ya está tomado no se guarda nada: hay que avisarlo antes de armar el flujo,
  // o la pantalla diría que la campaña se creó cuando no se creó ninguna.
  if (todasCampanas().some(x => x.id === cod)) {
    $('flujo').innerHTML = `<div class="vacia">Ya existe una campaña con el código
      <b>${esc(cod)}</b>. Cambia el nombre o el cliente en el paso 1 y vuelve a apretar
      <b>Crear campaña</b>.</div>`;
    sfx('nada');
    return;
  }
  // S38: "Armando tu campaña…" y la vista de la campaña
  await ponerEnMarchaB({ nom, cli, cod, ...fechas, que, marca: marca.cuentas, variantes: vars.variantes });
};
