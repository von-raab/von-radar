// Estadística (vistas/estadistica.js): el panel del "?". La fórmula paso a paso, la teoría de la normal y las filas de
// atrás de la campana (NFO.campana, con lo que dejó pintarEst en EST_ST), y las explicaciones de otras cifras (el EMV
// por seguidor, el inventario, los despachos, la auditoría, el uso). abrirNfo lo abre; el clic en un [data-nfo] lo
// escucha main.js.
import { esc, nf, p0, clp } from '../../ui/formato.js';
import { cabeceraModal } from '../../ui/modal.js';
import { copiarBtn } from '../../ui/copiar.js';
import { $ } from '../../ui/dom.js';
import { RED } from '../../ui/redes.js';
import { sfx } from '../../ui/sonido.js';
import { percentilEmp } from '../../calculo/engagement.js';
import { TRAMO_LBL } from '../../calculo/personas.js';
import { mediana } from '../../calculo/estadistica.js';
import { BENCH, M, P, CFG } from '../../app/estado.js';
import { abrirCapa, cerrarCapa } from '../../ui/capa.js';

export const teoriaHTML = (S, fmt) => `    <div class="teoria">
      <div class="tcol">
        <span class="eyebrow">La distribución normal</span>
        <div class="formula">
          <span class="fx">f(x)&nbsp;=</span>
          <span class="frac"><span class="num">1</span><span class="den">σ√2π</span></span>
          <span class="fe">e</span><span class="fexp">−
            <span class="frac chico"><span class="num">(x − μ)²</span><span class="den">2σ²</span></span>
          </span>
        </div>
        <p class="nota" style="margin:10px 0 0">
          <b>μ</b> (mu) es la media: define <b>dónde</b> está el centro de la campana.<br>
          <b>σ</b> (sigma) es la desviación estándar: define <b>qué tan ancha</b> es.<br>
          <b>σ²</b> es la varianza, el cuadrado de sigma. En la fórmula aparece σ², pero lo que se
          usa para las bandas es σ.
        </p>
        <div class="params" style="margin-top:12px">
          <div class="pr"><b>μ = ${S.mu.toLocaleString('es-CL',{maximumFractionDigits:3})}</b>
            <span>la media, en logaritmos</span>
            <em>= ${fmt(S.gm)} en escala normal</em></div>
          <div class="pr"><b>σ = ${S.sg.toLocaleString('es-CL',{maximumFractionDigits:3})}</b>
            <span>la desviación estándar</span>
            <em>= factor ×${S.gsd.toLocaleString('es-CL',{maximumFractionDigits:2})}</em></div>
        </div>
      </div>
      <div class="tcol">
        <span class="eyebrow">Las tres propiedades, en nuestro caso</span>
        <div class="prop"><h5>Simétrica</h5>
          <p>Media, mediana y moda caen en el mismo punto, justo en el centro.
          <b>En nuestros datos eso se cumple en logaritmos</b>, no en la escala normal: ahí la
          media es ${fmt(S.media)} y la mediana ${fmt(mediana(S.datos))} — distintas,
          porque unas pocas piezas virales estiran el promedio. Es la razón de usar logaritmos.</p></div>
        <div class="prop"><h5>Regla 68 – 95 – 99,7</h5>
          <p>El 68% de los datos cae a ±1σ de la media, el 95% a ±2σ y el 99,7% a ±3σ. Son los tres
          corchetes bajo la curva. En nuestra escala las bandas se
          <b>multiplican y dividen</b> por el factor:
          <br>±1σ → ${fmt(S.gm/S.gsd)} a ${fmt(S.gm*S.gsd)}
          <br>±2σ → ${fmt(S.gm/S.gsd**2)} a ${fmt(S.gm*S.gsd**2)}
          <br>±3σ → ${fmt(S.gm/S.gsd**3)} a ${fmt(S.gm*S.gsd**3)}</p></div>
        <div class="prop"><h5>Aparece en todos lados</h5>
          <p>Estaturas, errores de medición, notas de pruebas. Cuando algo es la <b>suma</b> de
          muchos factores chicos e independientes, tiende a ser normal: es el Teorema del Límite
          Central. <b>Cuando es el producto en vez de la suma</b> —como el alcance de una
          publicación, que se multiplica por el algoritmo, la hora, el tema, los compartidos— la
          suma ocurre en los logaritmos, y el resultado es log-normal. Es el mismo teorema visto
          desde otro lado.</p></div>
      </div>
    </div>
`;

/* ================= EL PANEL DEL "?" ================= */
export let EST_ST = null;
/** Lo que pintó pintarEst, para el panel. Los E2E lo leen y asignan por el puente: no se renombra. @param {any} st */
export const guardarEstado = st => { EST_ST = st; };
export const zDe = (v, S) => (Math.log(v) - S.mu)/S.sg;
const filasTabla = (cols, filas) => `<div class="filastab"><table>
  <thead><tr>${cols.map(c => `<th${c[1]?' class="r"':''}>${esc(c[0])}</th>`).join('')}</tr></thead>
  <tbody>${filas.map(f => `<tr>${f.map((v,i) =>
    `<td${cols[i][1]?' class="r"':''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

export const NFO = {
  campana: () => {
    const {V, fmt, S, sel} = EST_ST;
    if (S.corto) return {tit:'Sin datos suficientes', de:'', body:
      '<p class="nota">Este corte tiene menos de 3 registros.</p>'};
    const ord = [...sel].sort((a,b) => b.v - a.v);
    return {
      tit: 'La lógica de la campana',
      de: `${esc(V.lbl)} · ${S.n} registros`,
      body: `
      <span class="eyebrow" style="display:block;margin-bottom:12px">Cómo se calcula, paso a paso</span>
      <div class="paso2"><span class="n">1</span><p>Se toman los <b>${S.n} valores</b> del universo
        elegido. Están todos listados más abajo.</p></div>
      <div class="paso2"><span class="n">2</span><p>Se les aplica <b>logaritmo natural</b>. Sin ese
        paso la campana no sirve: la asimetría cruda es
        <b>${S.asimCru.toLocaleString('es-CL',{maximumFractionDigits:2})}</b> y una normal daría un
        límite inferior de ${fmt(S.media - S.sd)}${S.media - S.sd < 0 ? ' — negativo, imposible' : ''}.
        En logaritmos la asimetría baja a
        <b>${S.asim.toLocaleString('es-CL',{maximumFractionDigits:2})}</b>.</p></div>
      <div class="paso2"><span class="n">3</span><p>De esos logaritmos se sacan la <b>media (μ)</b> y
        la <b>desviación estándar (σ)</b>. Eso define la campana:
        <code>ln(X) ~ N(μ = ${S.mu.toLocaleString('es-CL',{maximumFractionDigits:3})} ;
        σ² = ${(S.sg**2).toLocaleString('es-CL',{maximumFractionDigits:3})})</code></p></div>
      <div class="paso2"><span class="n">4</span><p>Para volver a la escala legible se eleva
        <i>e</i> a esos números: <b>e<sup>μ</sup> = ${fmt(S.gm)}</b> es el centro y
        <b>e<sup>σ</sup> = ×${S.gsd.toLocaleString('es-CL',{maximumFractionDigits:2})}</b> es el
        factor con el que se multiplican y dividen las bandas.</p></div>
      <div class="params">
        <div class="pr"><b>μ = ${S.mu.toLocaleString('es-CL',{maximumFractionDigits:3})}</b>
          <span>mu · la media, en logaritmos</span>
          <em>se lee como ${fmt(S.gm)} al volver a la escala normal (e<sup>μ</sup>)</em></div>
        <div class="pr"><b>σ = ${S.sg.toLocaleString('es-CL',{maximumFractionDigits:3})}</b>
          <span>sigma · la desviación estándar</span>
          <em>se lee como el factor ×${S.gsd.toLocaleString('es-CL',{maximumFractionDigits:2})} (e<sup>σ</sup>)</em></div>
        <div class="pr"><b>σ² = ${(S.sg**2).toLocaleString('es-CL',{maximumFractionDigits:3})}</b>
          <span>la varianza · sigma al cuadrado</span>
          <em>es σ multiplicado por sí mismo; no tiene lectura directa en la escala normal</em></div>
        <div class="pr"><b>n = ${S.n}</b><span>cuántos datos hay detrás</span>
          <em>${S.n < 8 ? 'pocos: las bandas son anchas por eso' : 'suficientes para leer la forma'}</em></div>
      </div>
      <p class="nota" style="margin:14px 0 0">
        <b>Cómo se lee la notación.</b> <code>ln(X) ~ N(μ, σ²)</code> se dice: <i>el logaritmo de
        la variable sigue una distribución normal con media μ y varianza σ²</i>. <b>σ es la
        desviación estándar</b> y <b>σ² es la varianza</b>. Si escribiéramos <code>X ~ N(μ, σ²)</code>
        estaríamos diciendo que la variable misma es normal, y no lo es: su asimetría cruda es
        ${S.asimCru.toLocaleString('es-CL',{maximumFractionDigits:2})}. Lo normal es su logaritmo,
        y a eso se le llama <b>log-normal</b>.</p>
      ${teoriaHTML(S, fmt)}
      <span class="eyebrow" style="display:block;margin:24px 0 4px">Las ${S.n} filas que hay detrás</span>
      <p class="nota" style="margin:0">Ordenadas de mayor a menor. <b>z</b> es a cuántas
        desviaciones está del centro; <b>percentil</b> es qué porcentaje del universo queda por
        debajo.</p>
      ${filasTabla([['#',1],['Quién'],['Red'],['Categoría'],[V.lbl,1],['ln(valor)',1],['z',1],['Percentil',1]],
        ord.map((x,i) => [i+1, esc(x.quien || '—'), esc(RED[x.red]||x.red||'—'),
          esc(TRAMO_LBL[x.tramo]||'—'), '<b>'+fmt(x.v)+'</b>',
          Math.log(x.v).toLocaleString('es-CL',{maximumFractionDigits:3}),
          (zDe(x.v,S) >= 0 ? '+' : '') + zDe(x.v,S).toLocaleString('es-CL',{maximumFractionDigits:2}),
          percentilEmp(x.v, S.datos) + '%']))}
      <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
        <button class="pbtn sec" id="nfoCopiar">Copiar las filas</button></div>`,
      copiar: () => [['#','quien','red','categoria',V.lbl,'valor','ln','z','percentil'].join('\t')]
        .concat(ord.map((x,i) => [i+1, x.quien||'', RED[x.red]||'', TRAMO_LBL[x.tramo]||'',
          fmt(x.v), x.v, Math.log(x.v).toFixed(4), zDe(x.v,S).toFixed(3),
          percentilEmp(x.v, S.datos)+'%'].join('\t'))).join('\n'),
    };
  },
  emvseg: () => ({
    tit: 'EMV por seguidor, explicado',
    de: 'Medido en nuestras campañas',
    body: `
      <div class="paso2"><span class="n">1</span><p>Se suma <b>todo el EMV</b> que generó cada
        categoría en las campañas cargadas, y se divide por la <b>suma de seguidores</b> de la
        gente de esa categoría que participó.</p></div>
      <div class="paso2"><span class="n">2</span><p>Es una razón, no un total: responde
        <i>¿cuánto valor entrega cada seguidor que contrato?</i> Por eso un nano puede ganarle a un
        celebrity aunque genere mucho menos EMV en total.</p></div>
      <div class="paso2"><span class="n">3</span><p>El EMV sale de multiplicar las impresiones por
        ${clp(CFG.emv_imp)}, que es la tarifa que usamos. Ese valor se puede cambiar en
        <b>Ajustes y fórmulas</b> y todo se recalcula.</p></div>
      <div class="paso2"><span class="n">4</span><p><b>Cuidado:</b> con
        ${BENCH.n_posts} piezas medidas esto es una señal fuerte pero temprana. Cada campaña que entre
        lo afina.</p></div>`
  }),
  noticias: () => ({
    tit: 'Para qué sirve este espacio',
    de: 'Lo que no sale en ningún export',
    body: `
      <div class="paso2"><span class="n">1</span><p>Hay cosas que deciden una campaña y no están en
        ningún dato: que a alguien lo estén funando, que cambió de agencia, que se le viralizó algo
        la semana pasada. Eso vive acá.</p></div>
      <div class="paso2"><span class="n">2</span><p>Las publica un admin. Se elige el tipo
        —<b>funa</b>, <b>la está rompiendo</b>, <b>ojo con esto</b> o <b>dato</b>— y se puede
        enlazar al creador para saltar a su plantilla.</p></div>
      <div class="paso2"><span class="n">3</span><p>Las primeras tres salen solas de la base: un
        engagement fuera de rango, quién más EMV generó y cuánta gente activada no tiene ficha de
        envío. Esas no se pueden borrar porque se recalculan.</p></div>
      <div class="paso2"><span class="n">4</span><p>Quedan en la base del equipo: las ve todo el
        equipo, en cualquier computador.</p></div>`
  }),
  inventario: () => ({
    tit: 'De dónde sale el inventario',
    de: `${nf(P.length)} creadores en la base`,
    body: `
      <div class="paso2"><span class="n">1</span><p>Se cuenta <b>una fila por persona</b>, no por
        cuenta: si alguien tiene Instagram y TikTok, cuenta una vez. Su categoría sale de la
        <b>suma</b> de seguidores de todas sus redes.</p></div>
      <div class="paso2"><span class="n">2</span><p>Los cortes son los de la agencia, verificados
        contra la planilla maestra: <b>Nano</b> hasta 10 mil, <b>Micro</b> de 10 mil a 100 mil,
        <b>Macro</b> de 100 mil a un millón y <b>Celebrity</b> sobre el millón.</p></div>
      <div class="paso2"><span class="n">3</span><p><b>Listos para despachar</b> son los que tienen
        RUT y dirección cargados. Es el cuello de botella real: la audiencia está, los datos de
        envío no.</p></div>
      <div class="paso2"><span class="n">4</span><p>La <b>audiencia sumada</b> no es alcance: es la
        suma de seguidores. El alcance real de una pieza es una fracción de eso —
        ${p0(CFG.imp_seg_INSTA)} en Instagram y ${p0(CFG.imp_seg_TIK_TOK)} en TikTok, según lo que
        medimos.</p></div>`
  }),
  despacho: () => ({
    tit: 'Qué trae la tabla de despachos',
    de: `${nf((M.despachos||{}).n || 0)} filas`,
    body: `
      <div class="paso2"><span class="n">1</span><p>Cada fila es <b>un envío</b> de una planilla de
        despacho: la que la agencia le entrega al courier.</p></div>
      <div class="paso2"><span class="n">2</span><p>El cruce con la base se intenta primero por
        <b>RUT</b> y, si no hay, por <b>nombre exacto</b>. Por eso hay filas marcadas como
        "no reconocida": o falta el RUT en la planilla, o el nombre está escrito distinto.</p></div>
      <div class="paso2"><span class="n">3</span><p>El <b>producto</b> es literal: se toma la
        columna de comentario de la planilla, sin interpretarla.</p></div>
      <div class="paso2"><span class="n">4</span><p>Lo que falta para que esto sea seguimiento:
        <b>estado del envío, fecha de entrega y número de seguimiento</b>. Con eso se puede cerrar
        el círculo contra las publicaciones.</p></div>`
  }),
  auditoria: () => ({
    tit: 'Cómo se mide la salud de la base',
    de: `${nf(P.length)} creadores`,
    body: `
      <div class="paso2"><span class="n">1</span><p>Cada barra es un campo dividido por el
        <b>total de creadores</b> de la base, no por los que tienen ese campo.</p></div>
      <div class="paso2"><span class="n">2</span><p><b>Con métricas medidas</b> son los que tienen
        medición nuestra. El resto tiene ficha de scouting: seguidores y engagement declarados.</p></div>
      <div class="paso2"><span class="n">3</span><p><b>Ficha de envío completa</b> exige RUT
        <i>y</i> dirección. Es el número que decide si podemos despachar sin escribirle a la
        persona.</p></div>
      <div class="paso2"><span class="n">4</span><p>Las barras en rojo son las que están bajo el
        30%: ahí está el trabajo pendiente del equipo.</p></div>`
  }),
  uso: () => ({
    tit: 'Cómo se mide el uso',
    de: 'Por persona, a nombre de quien entró',
    body: `
      <div class="paso2"><span class="n">1</span><p>Cada vez que alguien abre la plataforma se suma una
        <b>sesión</b>. El tiempo se cuenta en bloques de 30 segundos mientras la pestaña está
        a la vista: una pestaña de fondo no suma.</p></div>
      <div class="paso2"><span class="n">2</span><p>Se registran las <b>vistas</b> que se abren, las
        <b>plantillas</b> consultadas, las <b>búsquedas</b>, los <b>duelos</b> comparados, las
        <b>campañas</b> creadas, los creadores <b>agregados a mano</b> y las <b>ediciones</b>.</p></div>
      <div class="paso2"><span class="n">3</span><p>Queda en la base, a nombre de cada persona, y solo un
        admin lo ve. Se guardan ids y tipos: nunca lo que se escribió en la búsqueda ni datos de
        contacto. Los envíos se juntan cada 30 segundos y al dejar la pestaña.</p></div>`
  })
};
export const abrirNfo = tipo => {
  if (!NFO[tipo]) return;
  const D = NFO[tipo]();
  if (!D) return;
  $('nfobox').innerHTML = `${cabeceraModal(esc(D.tit), esc(D.de), {idCerrar: 'nfoX', ancho: false})}
    <div class="nfobody">${D.body}</div>`;
  $('nfow').classList.add('on'); sfx('abrir');
  // 2026-11-17: capa modal (ui/capa.js): el foco entra al título, Tab no sale y al cerrar vuelve al «?»
  abrirCapa($('nfow'), { dialogo: $('nfobox'), cerrar: cerrarNfo });
  $('nfobox').scrollTop = 0;
  $('nfobox').querySelector('#nfoX').onclick = cerrarNfo;
  const bc = $('nfobox').querySelector('#nfoCopiar');
  if (bc && D.copiar) bc.onclick = () =>
    copiarBtn(bc, () => D.copiar(), {ok: '✓ Copiadas', vuelta: 'Copiar las filas'});
};
export const cerrarNfo = () => { $('nfow').classList.remove('on'); sfx('cerrar'); cerrarCapa($('nfow')); };
