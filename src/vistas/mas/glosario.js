// El glosario de métricas de Ajustes (vistas/mas.js): qué es cada número, cómo se calcula, de dónde sale y qué
// cuidado tener, con los valores de la configuración de hoy y un buscador.
import { esc, sinAc, pf, p0, clp } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { BENCH, CFG } from '../../app/estado.js';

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
    emvimp: clp(CFG.emv_imp), np: BENCH.n_posts, act: p0(CFG.activacion)};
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
