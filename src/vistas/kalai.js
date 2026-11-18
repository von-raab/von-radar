// Kal.AI: el recorrido guiado de la plataforma y las respuestas a las preguntas del equipo. Kal
// habla en primera persona y va señalando: cada paso ilumina el elemento del que habla y oscurece
// el resto. Las respuestas se calculan al abrirlas, con lo que hay cargado.
import { esc, sinAc, nf, kf, pf, p0, clp } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { irA } from '../ui/navegacion.js';
import { esB } from '../ui/version.js';
import { ve, preguntaQueVe, pasosQueVe, nombreMenu } from '../ui/permisos.js';
import { KAL, poseLista, precargarPoses } from '../ui/kal.js';
import { TRAMO_ORDEN, TRAMO_LBL } from '../calculo/personas.js';
import { logStats } from '../calculo/estadistica.js';
import { M, B, P, CFG, F, T, fitER, erEsperado } from '../estado.js';
import { contarConDato } from '../datos/contactos.js';
import { editadosCon } from '../calculo/contacto.js';
import { universo, Z } from './estadistica.js';
import { render, primeraPagina, sincronizarTags } from './creadores.js';

// Kal habla en primera persona y va SEÑALANDO: cada paso ilumina el elemento del que habla y
// oscurece el resto. La tarjeta se acomoda al lado, nunca encima.
/* ---------- Kal.AI también responde preguntas ---------- */
// No es un chat: son las preguntas que el equipo hace de verdad, respondidas con los datos que
// hay cargados en este momento. Cada respuesta se calcula al abrirla, así que nunca queda vieja.
// Mejoras después de la v4 (contactos a pedido): en B la carga no trae el teléfono, el RUT ni la dirección de nadie.
// "¿Qué me falta para poder despachar?" los cuenta con la base al mostrarse (contarConDato: count=exact, sin filas;
// lo editado por el equipo se suma una vez, editadosCon): "…" y después el número, o una raya si no contesta. En A,
// como siempre, de lo que hay en memoria. Devuelve, por campo, la cifra en negrita.
const CAMPOS_DESPACHO = ['telefono', 'rut', 'direccion'];
let KAL_CONTEO = 0;
const cuentaContactos = () => {
  if (!esB()) return k => `<b>${nf(P.filter(p => p.contacto?.[k]).length)}</b>`;
  const yo = ++KAL_CONTEO;
  const llenar = n => {
    if (yo !== KAL_CONTEO) return;   // otra respuesta ya pidió la suya
    $('tutCard')?.querySelectorAll('[data-kalcont]')
      .forEach(el => { el.textContent = n ? nf(n[el.dataset.kalcont] ?? 0) : '—'; });
  };
  contarConDato(CAMPOS_DESPACHO, editadosCon(P, T.ediciones, CAMPOS_DESPACHO)).then(llenar, () => llenar(null));
  return k => `<b data-kalcont="${k}">…</b>`;
};

export const PREG = [

  // ---------- cómo se usa la plataforma ----------
  {q:'¿Dónde veo mis campañas?', t:'uso', pose:'senala', ir:'camps',
   r: () => { const n = (M.campanas||[]).length;
     return `En <b>Campañas</b>, en el menú de la izquierda (en el celular, en la barra de abajo). Ahí están
       las que armaste en el Radar y las que la agencia ya midió con Lefty
       (${n ? `<b>${nf(n)}</b> ${n===1?'cargada':'cargadas'}` : 'por ahora, ninguna cargada'}), con cliente,
       fechas, creadores, piezas y EMV. Tus campañas también están en el <b>Home</b>.
       <br><br>Al abrir una campaña ves el detalle por creador: su estado, su formulario, sus publicaciones
       y el engagement que tuvo <b>en esa campaña</b> —no el de su perfil—.
       <br><br>Si una campaña no aparece: las que se arman en el Radar las ven sus <b>Responsables</b> y los
       admins, así que pídele a quien la creó que te sume. Las de Lefty aparecen cuando su export se carga a la
       base.`; }},

  {q:'¿Cómo creo una campaña?', t:'uso', pose:'pantalla', ir:'camps',
   r: () => `En <b>Campañas</b> → <b>+ Crear campaña</b> (o en el Home, <b>Nuevo</b> → <b>Nueva campaña</b>).
     Son cuatro pasos:
     <br><br><b>1 · El brief.</b> Nombre, cliente, plataformas, formatos, fechas de inicio y de término,
     keywords y el <b>Qué sí / Qué no</b> que el creador verá en su formulario. Si tienes las piezas y el
     costo por creador, ponlos: con eso calculo la proyección.
     <br><b>2 · A quién invitamos.</b> <b>Pega una lista de cuentas</b> (@usuarios o links) o búscalos con
     los filtros y agrégalos con el <b>+</b> de cada fila. Se pueden combinar.
     <br><b>3 · La campaña armada.</b> Aprieta <b>Calcular proyección</b> y te muestro el alcance, las
     impresiones, el EMV estimado y el costo por mil.
     <br><b>4 · Poner en marcha.</b> Aprieta <b>Crear campaña</b>: se guarda y se abre la campaña, contigo
     como responsable.
     <br><br>Ojo con una cosa: acá <b>proyectas</b>. Los resultados reales entran después, cuando pegas los
     links de lo que publicaron en <b>Publicaciones</b>, dentro de la campaña.`},

  {q:'¿Cómo busco un creador?', t:'uso', pose:'lupa', ir:'busca',
   r: () => `En <b>Creadores</b>, en el menú de la izquierda (o con la tecla <b>/</b> en el computador). El
     buscador encuentra por <b>@usuario, nombre o ciudad</b>, sin importar los acentos ni las mayúsculas.
     <br><br>Debajo están las <b>etiquetas</b> de las redes, <b>Seguidores desde / hasta</b> con los atajos de
     categoría —Nano, Micro, Macro, Celebrity—, y <b>Comuna</b>, <b>Contenido</b> y <b>Ordenar</b>. Se
     combinan: puedes pedir micro de TikTok en Providencia.
     <br><br>Muestro <b>40 plantillas por página</b> para que no se te ponga lento el computador. Con
     <b>Vista lista</b>, arriba, pasas a una tabla para marcar varios y agregarlos a una campaña o una
     propuesta.`},

  {q:'¿Cómo comparo dos creadores?', t:'uso', pose:'idea', ir:'busca',
   r: () => `En cada plantilla hay un chip <b>⇄ comparar</b> (y en la plantilla abierta, <b>Comparar con
     otro</b>). Marca a dos o tres creadores y aprieta <b>Ver el duelo</b> en la barra de abajo: seguidores,
     engagement, likes y comentarios por cada mil seguidores, alcance y EMV esperados, e historial con
     nosotros, lado a lado. Si escribes lo que cobraría cada uno, suma el costo por mil impresiones y el
     retorno esperado.
     <br><br>Marco quién gana cada fila. El veredicto lo decido con los indicadores <b>por seguidor</b>, así
     que no siempre gana el más grande: un micro con buen engagement suele rendir más por seguidor que un
     macro.
     <br><br>El duelo se cierra con la ✕ o con Esc, y <b>Limpiar</b> deja la comparación vacía para empezar de
     nuevo.`},

  {q:'¿Cómo saco un reporte para el cliente?', t:'uso', pose:'pantalla', ir:'rep', de:'rep',
   r: () => `En <b>Reportes</b>. Eliges el tipo y lo armo con lo que hay en la base <b>en ese
     momento</b>.
     <br><br>Sale en pantalla listo para <b>copiar y pegar</b> en un correo o una presentación,
     para <b>imprimir a PDF</b> desde el navegador (Ctrl+P / Cmd+P) o para bajarlo con
     <b>Google Slides</b> (.pptx) o <b>Google Sheets</b> (.xlsx). No hay que maquetar nada.
     <br><br>Un aviso: los reportes de cartera traen nombres y cifras internas. Antes de mandarlo,
     revisa que no vaya nada que el cliente no deba ver —tarifas de otros, contactos, notas del
     equipo.`},

  {q:'¿Dónde está el seguimiento de los despachos?', t:'uso', pose:'dato', ir:'desp', de:'desp',
   r: () => { const d = M.despachos || {};
     const nc = (d.por_comuna || []).length;
     return `En <b>Seguimiento de despacho</b>, en el menú de la izquierda (en el celular, dentro de
       <b>Más</b>). Ahí cargué las planillas que le
       pasamos al courier: <b>${nf(d.n||0)}</b> envíos, ${nf(d.bultos||0)} bultos, repartidos en
       ${nf(nc)} comunas.
       <br><br>Cruzo cada envío contra la base por <b>RUT</b> y, si no hay, por nombre exacto:
       <b>${nf(d.cruzados||0)}</b> quedaron reconocidos como creadores nuestros. El resto no lo puedo
       amarrar porque las planillas no traen el <b>@usuario</b> — si se agrega esa columna, el cruce
       sube de golpe.
       <br><br>Lo que todavía no tengo es el <b>estado</b> del envío ni el número de seguimiento. Eso
       lo tiene el courier; cuando llegue en la planilla, lo muestro acá.`; }},

  {q:'¿Cómo veo la audiencia de alguien?', t:'uso', pose:'explica', ir:'aud', de:'aud',
   r: () => `Abre la plantilla del creador y aprieta <b>Analizar audiencia</b>. Te muestro lo que
     tenemos de <b>su público</b>: reparto por género, por edad y las ciudades donde está.
     <br><br>Es el dato que decide si calza con el brief. Un creador de 300K con audiencia fuera de
     Chile sirve menos que uno de 40K con el 80% en Santiago, si la campaña es de retail local.
     <br><br>Esto solo existe para quien tenga un <b>informe de audiencia cargado</b>. Si no
     aparece, es que todavía no lo tenemos: hay que pedírselo o sacarlo de Lefty.`},

  {q:'¿Dónde veo qué datos nos faltan?', t:'uso', pose:'alerta', ir:'audit', de:'audit',
   r: () => `En <b>Auditoría</b>, en el menú de la izquierda (en el celular, dentro de <b>Más</b>). Te muestro
     campo por campo qué porcentaje de
     la base está completo: email, teléfono, RUT, dirección, comuna, tarifa, informe de audiencia.
     <br><br>Sirve para saber en qué vale la pena que el equipo invierta media hora. Hoy lo más
     urgente es el <b>contacto</b>: sin RUT ni dirección no se puede despachar, y eso frena
     campañas de verdad.
     <br><br>En la misma pantalla está el <b>uso de la plataforma</b> —sesiones, búsquedas,
     plantillas abiertas— y la lista de quién tiene acceso.`},

  {q:'¿Se guarda lo que hago acá?', t:'uso', pose:'piensa', ir:'cfg',
   r: () => `Sí. Lo que <b>tú</b> agregas —fotos, datos editados, creadores nuevos, campañas, propuestas
     de scouting— se guarda en la <b>base del equipo</b> apenas lo haces: arriba dice
     <b>Guardando…</b> y después <b>Guardado</b>. Si algo no se pudo guardar, ahí mismo lo dice.
     <br><br>Los creadores, sus fotos y sus datos los ve todo el equipo, desde cualquier
     computador, cada uno con su usuario. Tus <b>campañas y propuestas</b> las ves tú, quienes
     estén a cargo y los admins. Las noticias, los valores y las fórmulas son del equipo; esos los
     cambia un admin.
     <br><br>Lo único que queda solo en este aparato son tus <b>preferencias</b>, como el tema.
     Los datos que vienen de Lefty entran a la base con cada carga nueva.`},

  // 2026-11-16: el equipo también elige el tema (en su menú, "Mi cuenta"); el sonido y la entrada siguen siendo del admin
  {q:'¿Cómo cambio a modo claro u oscuro?', t:'uso', pose:'pulgar',
   r: () => `En tu menú, <b>${nombreMenu()}</b>: ahí está <b>Tema</b> —Claro, Oscuro o Automático—${ve('preferencias')
     ? `, el <b>sonido</b> de la interfaz, este <b>tutorial</b> y la <b>animación de entrada</b>, por si
     quieres verla otra vez o apagarla` : ''}.
     <br><br>Si lo dejas en "Automático", sigo lo que tenga configurado tu computador y cambio solo
     cuando anochece.
     <br><br>Es una preferencia tuya: se recuerda en este computador, así que la próxima vez abre
     como la dejaste.`},

  {q:'¿Qué significan Nano, Micro, Macro y Celebrity?', t:'uso', pose:'dato', ir:'cfg',
   r: () => { const c = {};
     // Las claves son las de corteTramo tal cual: Nano, Micro, Macro, Celebrity.
     P.forEach(p => { c[p.tramo] = (c[p.tramo]||0)+1; });
     return `Son los cuatro tramos con los que trabaja la agencia, por seguidores:
       <br><br><b>Nano</b> — menos de 10K · ${nf(c.Nano||0)} creadores
       <br><b>Micro</b> — 10K a 100K · ${nf(c.Micro||0)}
       <br><b>Macro</b> — 100K a 1M · ${nf(c.Macro||0)}
       <br><b>Celebrity</b> — 1M o más · ${nf(c.Celebrity||0)}
       <br><br>El corte importa porque el <b>engagement baja con el tamaño</b>: un 6% en un nano es
       normal y en un macro es excelente. Cada vez que comparo, comparo dentro del tramo.
       <br><br>${ve('cfg') ? `Están definidos en <b>Ajustes y fórmulas</b>, junto al glosario con el cálculo de
       cada métrica.` : 'Los cortes los fija la agencia: si crees que hay que moverlos, pídeselo a un admin.'}`; }},

  {q:'¿A quién le puedo mandar producto hoy?', pose:'pantalla', ir:'busca', accion:'ficha',
   r: () => { const l = P.filter(p => p.ficha_envio);
     return `Hoy puedes despachar a <b>${nf(l.length)}</b> de ${nf(P.length)} creadores: son los
       que tienen RUT, dirección y teléfono cargados. El resto hay que contactarlos primero.
       <br><br>Los primeros por alcance:
       ${l.sort((a,b)=>(b.seg||0)-(a.seg||0)).slice(0,5).map(p => `<b>@${esc(p.u)}</b> (${kf(p.seg)})`).join(' · ')}.
       <br><br>Te dejo el filtro puesto en Creadores.`; }},

  {q:'¿Quién rinde más de lo que su tamaño anticipa?', pose:'idea', ir:'est',
   r: () => { const f = fitER();
     if (!f) return 'Todavía no hay suficientes cuentas medidas para trazar la comparación.';
     const l = [];
     P.filter(p => !p.sc).forEach(p => { const e = erEsperado(p);
       if (e && p.er && p.erOk) l.push({p, r: p.er/e}); });
     l.sort((a,b) => b.r - a.r);
     return `El tamaño explica poco: la recta que ajusté sobre la base medida solo da cuenta del
       <b>${pf(f.r2,0)}</b> de la variación del engagement. O sea que <b>ser grande no predice
       rendir</b>.
       <br><br>Los que más rinden sobre lo esperado para su tamaño:
       ${l.slice(0,5).map(x => `<b>@${esc(x.p.u)}</b> ×${x.r.toFixed(1)}`).join(' · ')}.
       <br><br>Los que menos:
       ${l.slice(-3).reverse().map(x => `<b>@${esc(x.p.u)}</b> ×${x.r.toFixed(2)}`).join(' · ')} —
       a esos hay que mirarlos con lupa antes de proponerlos.`; }},

  {q:'¿Cuánto puedo pagarle a un micro?', pose:'lupa', ir:'est',
   r: () => { const st = logStats(universo('imp_seg').filter(x => x.tramo === 'Micro').map(x => x.v));
     if (st.corto) return `No tengo suficientes piezas medidas de micro-influencers para darte un
       número honesto. Con las que hay, cualquier precio sería una apuesta.`;
     const z = Z[0.75] ?? 0.6745, alc = Math.exp(st.mu - z*st.sg);
     return `Con las <b>${st.n} piezas de micro</b> que tenemos medidas: el alcance típico es
       <b>${pf(st.gm)}</b> de sus seguidores por pieza, y en el <b>75% de los casos</b> alcanza al
       menos ${pf(alc)}.
       <br><br>A ${clp(CFG.emv_imp)} de EMV por impresión, eso significa que puedes pagar hasta
       <b>${clp(1000*alc*CFG.emv_imp)} por cada mil seguidores</b> y el EMV cubre el costo tres de
       cada cuatro veces.
       <br><br>Para 30 mil seguidores serían <b>${clp(30000*alc*CFG.emv_imp)}</b>. Subir la
       exigencia de certeza baja ese techo: eso es el precio de estar seguro.`; }},

  {q:'¿Por qué un perfil dice 3.000% de engagement?', pose:'alerta',
   r: () => { // El texto habla del engagement declarado, así que el conteo deja fuera a los
     // medidos por nosotros que se viralizaron.
     const mal = P.filter(p => p.er && p.er > 0.5 && p.er_decl).length;
     return `Porque ese dato lo <b>declaró quien armó la planilla</b>, no lo medimos nosotros. Hay
       <b>${nf(mal)}</b> perfiles con engagement declarado sobre 50%, y algunos llegan a cuatro
       cifras: son errores de la fuente, no de la plataforma.
       <br><br>Por eso los perfiles de scouting <b>no entran en ninguna estadística</b> y su
       engagement aparece marcado como declarado. El que sí medimos nosotros lleva un asterisco
       cuando pasa de ${pf(CFG.er_tope,0)}, que es el punto donde una viralización lo distorsiona.
       <br><br>Desde 100 % ya no es posible: el Radar no lo muestra como cifra sino como <b>a revisar</b>
       (el porqué aparece al pasar el mouse y en su ficha), no entra en promedios ni rankings, y el
       cliente ve «—» en su lista, el Excel y la propuesta. Se corrige en la fuente de donde vino.`; }},

  {q:'¿Qué es exactamente el EMV?', t:'uso', pose:'explica', ir:'cfg',
   r: () => `<b>Earned Media Value</b>: cuánto habría costado comprar en publicidad el alcance que
     un creador consiguió gratis. Se calcula <code>impresiones × ${clp(CFG.emv_imp)}</code>.
     <br><br>Ese valor por impresión no lo inventé: salió <b>constante</b> en las ${B.n_posts}
     piezas que tenemos medidas${ve('cfg') ? ', y se puede cambiar en Ajustes si la agencia decide otra tarifa'
       : '. Si la agencia decide otra tarifa, pídele a un admin que la cambie'}.
     <br><br><b>Cuidado con una cosa:</b> el EMV no es plata que entra a la caja. Sirve para
     comparar creadores y campañas entre sí, y para justificarle a un cliente el valor de lo que
     recibió. No para facturar.`},

  {q:'¿Cuántos creadores tenemos y de qué tipo?', pose:'dato', ir:'est',
   r: () => `Tengo <b>${nf(P.length)}</b> personas en la base:
     ${TRAMO_ORDEN.map(t => `<b>${nf(P.filter(p => p.tramo === t).length)}</b> ${esc(TRAMO_LBL[t].toLowerCase())}`).join(' · ')}.
     <br><br>De todos ellos, solo <b>${nf(M.n_medidos)}</b> tienen métricas medidas por nosotros;
     los otros <b>${nf(M.n_scouting)}</b> tienen ficha de scouting con datos declarados. Sirven
     para buscar y para despachar, pero no para calcular.
     <br><br>La audiencia sumada de toda la cartera es
     <b>${kf(P.reduce((a,p)=>a+(p.seg||0),0))}</b> de seguidores.`},

  {q:'¿A quién le mandamos producto y no publicó?', pose:'alerta', ir:'rep',
   r: () => `De las campañas cargadas, <b>${nf(M.sin_publicar||0)}</b> personas fueron invitadas y
     no publicaron. La tasa de activación real es <b>${p0(CFG.activacion)}</b>: de cada diez
     invitados, ${Math.round((1-CFG.activacion)*10)} no publican.
     <br><br>Si a cada uno se le mandó producto, esa plata salió y no volvió. ${ve('cfg')
       ? 'Pon el <b>costo del producto</b> en Ajustes y te lo muestro en pesos.'
       : 'Para ponerle un monto en pesos falta el <b>costo del producto</b>: pídeselo a un admin.'}
     <br><br>Subir la activación no cuesta plata: cuesta elegir mejor a quién invitar y hacer
     seguimiento. Es la palanca más barata que tiene la agencia.`},

  {q:'¿Qué me falta para poder despachar?', pose:'piensa', ir:'audit',
   r: () => { const total = P.length || 1;
     const c = cuentaContactos();
     return `Sobre ${nf(total)} creadores: ${c('telefono')} con teléfono,
       ${c('rut')} con RUT y ${c('direccion')} con dirección. Con los tres
       juntos quedan <b>${nf(P.filter(p=>p.ficha_envio).length)}</b> despachables.
       <br><br>El trabajo con mejor retorno son los <b>${nf(P.filter(p=>p.activado).length)}</b>
       que ya trabajaron con nosotros: gente que ya dijo que sí y a la que hoy no le podemos
       enviar sin escribirle otra vez.
       <br><br>Cada plantilla dice exactamente qué le falta, y se completa desde
       <b>✎ Editar plantilla</b>.`; }},

  {q:'¿De dónde salen todos estos números?', t:'uso', pose:'lupa', ir:'audit',
   r: () => `De <b>${(M.fuentes||[]).length} archivos</b> cargados a la base, ninguno escrito a
     mano:<br><br>${(M.fuentes||[]).map(f => `· ${esc(f.archivo)}`).join('<br>')}
     <br><br>Los benchmarks con los que proyecto —alcance por pieza, EMV por impresión, tasa de
     activación— salen de <b>${B.n_posts} publicaciones medidas</b> en ${esc(B.campana_base)}.
     Es poco, y lo digo en pantalla: con más campañas cargadas se afinan solos.
     <br><br>Cada gráfico tiene un <b>?</b> que muestra la fórmula y las filas exactas que hay
     detrás.`},

  {q:'¿Cómo agrego un creador que no está?', t:'uso', pose:'senala', ir:'busca',
   r: () => `En <b>Creadores</b>, arriba a la derecha, está <b>＋ Agregar creador</b>. Con el usuario
     y los seguidores basta para que exista; el resto se completa después.
     <br><br>Queda en la base del equipo, a tu nombre, y aparece marcado como <b>solo ficha</b>, igual que
     los de scouting: sirve para buscarlo, proponerlo y despacharle, pero no entra en la
     estadística hasta que tengamos una medición suya.
     <br><br>Si la persona ya existe, no la dupliques: búscala y usa
     <b>✎ Editar plantilla</b> para completarle lo que falte.`},

  {q:'¿Cómo armo una propuesta para un cliente?', t:'uso', pose:'pantalla', ir:'scout',
   r: () => `En <b>Scouting</b>. Llenas el brief —cliente, categoría, comuna, tipo de contenido,
     presupuesto— y aprieto <b>Proponer creadores</b>: ordeno a los que calzan por alcance por peso
     y lleno hasta agotar la plata.
     <br><br>Después puedes agregar y quitar a mano, y de ahí sale la propuesta lista para
     <b>imprimir a PDF</b> o copiar y pegar en la plantilla de PowerPoint.
     <br><br>Un consejo: carga las <b>tarifas</b> de los creadores que uses seguido. Sin tarifa no
     puedo optimizar por presupuesto, solo por alcance.`},

  {q:'¿Quién ya trabajó con nosotros y rindió?', pose:'pulgar', ir:'home',
   r: () => { const l = P.filter(p => p.emv_hist).sort((a,b)=>b.emv_hist-a.emv_hist);
     if (!l.length) return 'Todavía no hay campañas cargadas con resultados.';
     return `<b>${nf(l.length)}</b> creadores tienen historial medido con la agencia. Los que más
       EMV generaron:<br><br>
       ${l.slice(0,6).map((p,i) => `${i+1}. <b>@${esc(p.u)}</b> — ${clp(p.emv_hist)} en
         ${p.n_camp} ${p.n_camp===1?'campaña':'campañas'}`).join('<br>')}
       <br><br>Son los primeros nombres que hay que poner sobre la mesa cuando el brief calza con
       su audiencia: ya sabemos que responden.`; }},

  {q:'¿Puedo cambiar las fórmulas?', t:'uso', pose:'explica', ir:'cfg', de:'cfg',
   r: () => `Sí, en <b>Ajustes y fórmulas</b>. Ahí viven las constantes con las que calculo todo:
     el EMV por impresión, el alcance por pieza de cada red, la tasa de activación, el costo por
     creador y el tope de engagement confiable.
     <br><br>Cambiar una recalcula al instante las proyecciones, el tarifario, los reportes y la
     estadística. Siempre te muestro al lado el <b>valor medido</b>, para que sepas cuánto te
     estás alejando de lo que dicen los datos.
     <br><br>En la misma pantalla dejé un <b>glosario</b> con cómo se calcula cada métrica de la
     plataforma. Si alguien discute una cifra, se abre ahí y se termina la discusión.`},

  {q:'¿Cómo le cambio la foto o los datos a alguien?', t:'uso', pose:'sorpresa', ir:'busca',
   r: () => `Abre su plantilla y aprieta <b>✎ Editar plantilla</b>. Puedes subirle una foto —la
     recorto y la comprimo sola—, corregirle el nombre, los seguidores, el engagement, la comuna,
     el tipo de contenido, la tarifa y todo el contacto.
     <br><br>Lo que escriba el equipo <b>manda sobre lo que trae la base</b>, y queda marcado en la
     plantilla como dato del equipo, para que después se sepa qué es medido y qué es de la casa.
     <br><br>El RUT lo valido en el momento: si el dígito verificador no calza, no te dejo
     guardarlo.`},
];
export let PREG_I = -1;

export const TUT = [
  {pose:'saluda', ir:'home', tit:'Hola, soy Kal.AI',
   txt:`Vivo acá adentro y me sé esta plataforma de memoria. Dame un minuto: te voy a ir
        <b>iluminando</b> cada parte mientras te la explico.`},
  {pose:'explica', ir:'home', sel:'#hKpis', tit:'La foto del día',
   txt:`Estos seis números son el estado de la agencia hoy: cuánta gente hay en la base, cuántos ya
        trabajaron con nosotros y cuántos tienen la ficha lista para despachar.`},
  {pose:'pulgar', ir:'home', sel:'.hcard.noti', tit:'Y esto lo escriben ustedes',
   txt:`Acá van las <b>noticias</b>: que a alguien lo están funando, que se le viralizó algo, que
        cambió de agencia. Cosas que deciden una campaña y no salen en ningún dato. Las tres
        primeras las saco yo de la base.`},
  {pose:'pantalla', ir:'busca', sel:'#vBusca .sbox', tit:'El buscador',
   txt:`Escribe un nombre, un @usuario, una comuna o un tipo de contenido. Tengo
        <b>{N}</b> creadores y te los filtro mientras escribes.`},
  {pose:'senala', ir:'busca', sel:'#tags', tit:'O usa las etiquetas',
   txt:`Red, categoría y si ya trabajó con nosotros. Dejamos solo las diez que se usan de verdad;
        comuna y tipo de contenido están en los selectores de más abajo, porque son cientos.`},
  {pose:'dato', ir:'busca', sel:'#grid .item', tit:'Esta es una plantilla',
   txt:`Una por <b>persona</b>, no por cuenta: si tiene Instagram y TikTok, los dos logos van
        arriba y el número grande es la suma. Haz clic y se abre expandida, con su contacto,
        su personalidad y sus publicaciones. <b>Ojo:</b> ahí adentro hay RUT y dirección, datos
        personales de verdad.`},
  {pose:'idea', ir:'busca', sel:'#bCmp', tit:'Mi truco favorito: el duelo',
   txt:`Marca dos creadores con su chip <b>⇄ comparar</b> y te los pongo frente a frente. El
        veredicto lo decido con los indicadores <b>por seguidor</b>: tener más audiencia no es
        rendir mejor.`},
  {pose:'lupa', ir:'est', sel:'#ePreg', tit:'La estadística, en tres preguntas',
   txt:`Cómo se reparte la cartera, cuánto alcance puedes prometer y si te conviene un precio.
        Eliges una y yo escondo todos los controles que no aplican.`},
  {pose:'piensa', ir:'est', sel:'#estSalida .nfo', tit:'Si algo no se entiende, aprieta el "?"',
   txt:`Ahí te muestro la fórmula, de dónde salió cada número y <b>las filas exactas</b> que están
        detrás. Nada de creerme porque sí.`},
  {pose:'celebra', ir:'home', sel:'#navMas', tit:'Lo demás vive acá, y listo',
   txt:`Scouting, despacho, auditoría, ajustes, el tema claro/oscuro y los sonidos. Vuelve a
        abrirme cuando quieras con el botón <b>Tutorial</b>. ¡A trabajar!`},
];
// S66 (U13): el recorrido de B. El de arriba (TUT) es el de A y sigue igual; este muestra el camino de trabajo de hoy:
// Home → buscar → propuesta y compartir → campaña e invitados → formulario → publicaciones → reporte final → Clientes.
// Los pasos de una campaña señalan la lista (no se abre ninguna: puede no haber) y lo cuentan.
export const TUT_B = [
  {pose:'saluda', ir:'home', sel:'#hMas', tit:'Hola, soy Kal.AI: este es tu Home',
   txt:`Acá ves <b>tus campañas</b> y las alertas de lo que vence. Con <b>Nuevo</b> armas una campaña,
        una propuesta o agregas un creador sin moverte de acá.`},
  {pose:'lupa', ir:'home', sel:'#bPaleta', tit:'Busca lo que sea con {ATAJO}',
   txt:`Creadores, campañas, propuestas o una vista: escribe y elige con Enter. La tecla <b>/</b> te
        lleva al buscador de Creadores y <b>?</b> te muestra todos los atajos.`,
   // en el celular no hay teclado (textoPaso): la lupa es lo que se ve arriba
   titTactil:'Busca lo que sea con la lupa de arriba',
   txtTactil:`Creadores, campañas, propuestas o una vista: escribe y toca el que buscas.`},
  {pose:'pantalla', ir:'scout', sel:'#vScout .titfila', tit:'Una propuesta para el cliente',
   txt:`En <b>Scouting</b> llenas el brief y te propongo creadores que calzan con el presupuesto.
        Después, <b>Compartir con el cliente</b> le manda un enlace donde marca sí, no o duda por cada
        uno, y lo ves acá apenas responde.`},
  {pose:'senala', ir:'camps', sel:'#bNueva', tit:'Crea la campaña e invita',
   txt:`Con <b>+ Crear campaña</b> armas el brief —fechas, redes y formatos— y eliges a quién
        invitamos: desde la búsqueda o pegando una lista de cuentas.`},
  {pose:'explica', ir:'camps', sel:'#cpsLista', tit:'El formulario para creadores',
   txt:`Abre una campaña y, en la columna <b>Formulario</b>, saca el enlace de cada creador: ahí
        acepta y deja sus datos de envío. Su respuesta aparece sola en la campaña.`},
  {pose:'dato', ir:'camps', sel:'#cpsLista', tit:'Las publicaciones',
   txt:`Cuando publican, pega los links en <b>Publicaciones</b>, dentro de la campaña. Reconozco de
        quién es cada uno, lo marco como «Publicó» y sumo sus cifras.`},
  {pose:'pulgar', ir:'camps', sel:'#cpsLista', tit:'El reporte final',
   txt:`Al cerrar, <b>Reporte final</b> arma el informe para el cliente: imprímelo a PDF, bájalo en
        Excel o Google Slides, o compártelo con un enlace.`},
  {pose:'celebra', ir:'clientes', sel:'#navClientes', tit:'Clientes, y listo',
   txt:`Acá ves cada cliente con sus campañas, el EMV por mes y sus mejores creadores. Vuelve a
        abrirme con <b>Kal.AI</b> o con <b>?</b> cuando quieras. ¡A trabajar!`,
   txtTactil:`Acá ves cada cliente con sus campañas, el EMV por mes y sus mejores creadores. Vuelve a
        abrirme con mi carita de arriba cuando quieras. ¡A trabajar!`},
];
// Los pasos de la versión que se ve. Se decide al pintar (esB), no al cargar el módulo.
// S79: sin los pasos de vistas que quien entró no tiene.
const pasos = () => pasosQueVe(esB() ? TUT_B : TUT);
// "Ctrl K" o "⌘ K", lo mismo que muestra el botón Buscar… (ui/paleta.js lo escribe al montar).
const atajoBuscar = () => document.querySelector('[data-atajo-paleta]')?.textContent?.trim() || 'Ctrl K';
// Auditoría 2026-11-17 (hueco-rol-equipo-y-celular-6): una pantalla táctil sin mouse (el celular) no tiene teclado
// para los atajos. Un iPad con teclado también da hover:none: ahí el recorrido habla de la lupa, que también tiene.
const esTactil = () => typeof matchMedia === 'function' && matchMedia('(hover:none) and (pointer:coarse)').matches;
/**
 * El título y el texto de un paso del recorrido, listos para pintar: en táctil, su versión sin teclas (titTactil,
 * txtTactil) si la tiene; {ATAJO} es el atajo del buscador (escapado acá) y {N}, cuántos creadores hay.
 * @param {{tit: string, txt: string, titTactil?: string, txtTactil?: string}} p
 * @param {{tactil: boolean, atajo: string, n: number}} o
 */
export const textoPaso = (p, { tactil, atajo, n }) => ({
  tit: ((tactil && p.titTactil) || p.tit).replace('{ATAJO}', esc(atajo)),
  txt: ((tactil && p.txtTactil) || p.txt).replace('{N}', nf(n)),
});
let TUT_I = 0, TUT_MODO = 'recorrido';
const tutTabs = () => `<div class="tuttabs">
  <button class="ttab${TUT_MODO==='recorrido'?' on':''}" data-tutmodo="recorrido">Tutorial</button>
  <button class="ttab${TUT_MODO==='pregunta'?' on':''}" data-tutmodo="pregunta">Pregúntame</button>
  <button class="tutcerrar" id="tutX" aria-label="Cerrar">✕</button></div>`;
const tutPintar = () => {
  if (TUT_MODO === 'pregunta') return pregPintar();
  const TUT_V = pasos(), p = TUT_V[TUT_I];
  const { tit, txt } = textoPaso(p, { tactil: esTactil(), atajo: atajoBuscar(), n: P.length });
  $('tutCard').innerHTML = `
    <div class="tutprog"><i style="width:${(TUT_I+1)/TUT_V.length*100}%"></i></div>
    <div class="tutin">
      <div class="tutkal"><img src="${KAL[p.pose] || KAL.saluda}" alt="Kal.AI" class="kalimg"></div>
      <div class="tutcont">
        ${tutTabs()}
        <span class="eyebrow" style="display:block;margin:2px 0 6px">Paso ${TUT_I+1} de ${TUT_V.length}</span>
        <h3>${tit}</h3>
        <p>${txt}</p>
        <div class="tutpies">
          <div class="tutpts">${TUT_V.map((_,i) =>
            `<button class="pt${i===TUT_I?' on':''}${i<TUT_I?' hecho':''}" data-tutir="${i}"
              aria-label="Paso ${i+1}"></button>`).join('')}</div>
          <div class="tutbtns">
            ${TUT_I > 0 ? '<button class="pbtn sec" id="tutAtras">Atrás</button>' : ''}
            <button class="pbtn" id="tutSig">${TUT_I === TUT_V.length-1 ? 'Listo' : 'Siguiente'}</button>
          </div>
        </div>
      </div>
    </div>`;
  $('tutX').onclick = tutCerrar;
  $('tutSig').onclick = () => { if (TUT_I === TUT_V.length-1) { tutCerrar(); sfx('listo'); }
                                else tutIr(TUT_I+1); };
  const a = $('tutAtras'); if (a) a.onclick = () => tutIr(TUT_I-1);
};
// ---------- modo asistente ----------
// La lista de preguntas filtrada, sola: se vuelve a pintar en cada tecla sin tocar el <input>.
// Antes se repintaba el panel completo y el cursor volvía al inicio: "campa" quedaba "apmac".
const pregListaHTML = (filtro = '') => {
  const q = sinAc(String(filtro).trim());
  // S79: fuera las que tratan de una pantalla que quien entró no tiene (`de`).
  const lista = PREG.map((x,i) => ({...x, i})).filter(preguntaQueVe)
    .filter(x => !q || sinAc(x.q).includes(q));
  return lista.length ? `<div class="preglw">${
    [['uso','Cómo se usa la plataforma'],['datos','Preguntas sobre los datos']]
    .map(([k,tit]) => { const g = lista.filter(x => (x.t||'datos') === k);
      return g.length ? `<div class="pregg">${esc(tit)}</div>
        <div class="pregl">${g.map(x =>
          `<button class="pregq" data-preg="${x.i}">${esc(x.q)}</button>`).join('')}</div>` : ''; }).join('')
    }</div>`
    : `<p class="nota" style="margin:0">No tengo una respuesta armada para eso. Prueba con otras palabras${ve('cfg') ? ', o mira el glosario en Ajustes' : ''}.</p>`;
};
const pregPintar = (filtro = '') => {
  const el = PREG_I >= 0 ? PREG[PREG_I] : null;
  $('tutCard').innerHTML = `
    <div class="tutprog"><i style="width:100%"></i></div>
    <div class="tutin ancho">
      <div class="tutkal"><img src="${KAL[el ? el.pose : 'piensa']}" alt="Kal.AI" class="kalimg"></div>
      <div class="tutcont">
        ${tutTabs()}
        ${el ? `
          <h3>${esc(el.q)}</h3>
          <div class="pregr">${el.r()}</div>
          <div class="tutpies">
            <button class="pbtn sec" id="pregVolver">← Otras preguntas</button>
            ${el.ir && ve(el.ir) ? `<button class="pbtn" id="pregIr">Llévame ahí</button>` : ''}
          </div>`
        : `<h3>¿Qué quieres saber?</h3>
          <p>Las de <b>plataforma</b> te explico cómo funciona y te llevo ahí. Las de <b>datos</b>
            las calculo en el momento, con lo que hay cargado ahora.</p>
          <input id="pregQ" placeholder="Buscar entre las preguntas…" value="${esc(filtro)}"
            aria-label="Buscar entre las preguntas" autocomplete="off"
            style="width:100%;margin:12px 0 10px">
          <div id="pregRes">${pregListaHTML(filtro)}</div>`}
      </div>
    </div>`;
  $('tutX').onclick = tutCerrar;
  const v = $('pregVolver'); if (v) v.onclick = () => { PREG_I = -1; pregPintar(); sfx('click'); };
  const ir = $('pregIr');
  if (ir) ir.onclick = async () => {
    const x = PREG[PREG_I]; tutCerrar();
    if (x.accion === 'ficha') { F.flag = new Set(['ficha']); primeraPagina(); sincronizarTags(); render(); }
    await irA(x.ir); sfx('nav');
  };
  const bq = $('pregQ');
  if (bq) { bq.oninput = () => { const r = $('pregRes'); if (r) r.innerHTML = pregListaHTML(bq.value); }; }
  // el asistente no ilumina nada: la tarjeta va al centro
  // el velo guarda en línea la posición del último paso (tutUbicar): se borra, o .full no gana
  $('tutDim').removeAttribute('style'); $('tutDim').classList.add('full'); $('tutRing').style.opacity = '0';
  const c = $('tutCard');
  c.style.left = '50%'; c.style.top = '50%'; c.style.transform = 'translate(-50%,-50%)';
};
// coloca el foco y la tarjeta: la tarjeta va debajo del elemento y, si no cabe, arriba
const tutUbicar = () => {
  const p = pasos()[TUT_I], dim = $('tutDim'), ring = $('tutRing'), card = $('tutCard');
  const el = p.sel ? document.querySelector(p.sel) : null;
  if (!el || !el.getClientRects().length) {
    dim.removeAttribute('style'); dim.classList.add('full'); ring.style.opacity = '0';
    card.style.left = '50%'; card.style.top = '50%'; card.style.transform = 'translate(-50%,-50%)';
    return;
  }
  const r = el.getBoundingClientRect(), pad = 8;
  const W = innerWidth, H = innerHeight, cw = card.offsetWidth, ch = card.offsetHeight;
  dim.classList.remove('full');
  const caja = {left: r.left-pad, top: r.top-pad, w: r.width+pad*2, h: r.height+pad*2};
  [dim, ring].forEach(e => {
    e.style.left = caja.left + 'px'; e.style.top = caja.top + 'px';
    e.style.width = caja.w + 'px'; e.style.height = caja.h + 'px';
  });
  ring.style.opacity = '1';
  // Primero se intenta debajo, después arriba; si el elemento es alto y no cabe en ninguna,
  // la tarjeta se va al costado con más espacio para no taparlo nunca.
  const cabeAbajo = r.bottom + 16 + ch <= H - 12;
  const cabeArriba = r.top - 16 - ch >= 12;
  let top, left;
  if (cabeAbajo || cabeArriba) {
    top = cabeAbajo ? r.bottom + 16 : r.top - ch - 16;
    left = Math.max(12, Math.min(W - cw - 12, r.left + r.width/2 - cw/2));
  } else {
    const derecha = W - r.right, izquierda = r.left;
    left = derecha >= izquierda ? Math.min(W - cw - 12, r.right + 16)
                                : Math.max(12, r.left - cw - 16);
    top = Math.max(12, Math.min(H - ch - 12, r.top + r.height/2 - ch/2));
  }
  card.style.transform = 'none';
  card.style.left = left + 'px'; card.style.top = top + 'px';
};
const tutIr = async i => {
  TUT_I = Math.max(0, Math.min(pasos().length-1, i));
  const p = pasos()[TUT_I];
  tutPintar(); sfx('tick');
  if (p.ir) {
    const yaEsta = !document.getElementById('v' + p.ir[0].toUpperCase() + p.ir.slice(1))
      ?.classList.contains('oculto');
    if (!yaEsta) { $('tutw').classList.add('esperando'); await irA(p.ir);
                   $('tutw').classList.remove('esperando'); }
  }
  const el = p.sel ? document.querySelector(p.sel) : null;
  if (el) { el.scrollIntoView({block:'center', behavior:'smooth'});
            await new Promise(r => setTimeout(r, 340)); }
  tutUbicar();
};
// Cerrado, el panel queda inert: su tarjeta tiene pointer-events:auto propio y, invisible, se comía los clics de
// lo que hay detrás (y sus botones seguían al alcance del Tab). Al cerrar, el foco vuelve a quien lo abrió.
let tutDesde = null;
export const tutAbrir = async (modo) => {
  // Las poses son archivos aparte (2026-11-16): Kal.AI espera solo la de su primer cuadro (la de "Pregúntame" o la del
  // primer paso del recorrido) y abre con ella completa; las otras se piden recién ahora, detrás, sin esperarlas.
  await poseLista(modo === 'recorrido' ? pasos()[0]?.pose || 'saluda' : 'piensa');
  precargarPoses();
  TUT_MODO = modo || 'pregunta'; PREG_I = -1;
  if (!$('tutw').classList.contains('on')) tutDesde = document.activeElement;
  $('tutw').inert = false; $('tutw').classList.add('on'); sfx('abrir');
  if (TUT_MODO === 'recorrido') { TUT_I = -1; await tutIr(0); } else pregPintar();
};
export const tutCerrar = () => {
  const w = $('tutw'), volver = w.contains(document.activeElement) || document.activeElement === document.body;
  w.classList.remove('on'); w.inert = true; sfx('cerrar');
  if (volver && tutDesde?.isConnected) tutDesde.focus();
  tutDesde = null;
};

// Los listeners del recorrido. S46: este módulo se carga recién al abrir Kal.AI (y sus poses, ui/kal/*.webp, también)
// (vistas/perezosas.js), y ahí se llama; el botón de la barra y su carita los pone main.js al arrancar.
export const montarKalai = () => {
  $('tutw').addEventListener('click', e => {
    const m = e.target.closest('[data-tutmodo]');
    if (m) { TUT_MODO = m.dataset.tutmodo; PREG_I = -1; sfx('tick');
      if (TUT_MODO === 'recorrido') tutIr(TUT_I); else pregPintar();
      return; }
    const p = e.target.closest('[data-preg]');
    if (p) { PREG_I = +p.dataset.preg; sfx('abrir'); pregPintar(); return; }
    const b = e.target.closest('[data-tutir]');
    if (b) { tutIr(+b.dataset.tutir); return; }
    if (e.target.id === 'tutDim') tutCerrar();
  });
  addEventListener('resize', () => { if ($('tutw').classList.contains('on')) tutUbicar(); });
  addEventListener('scroll', () => { if ($('tutw').classList.contains('on')) tutUbicar(); }, true);
  document.addEventListener('keydown', e => {
    if (!$('tutw').classList.contains('on')) return;
    if (e.key === 'Escape') { tutCerrar(); return; }
    // las flechas mueven el recorrido, nunca el cursor de un campo de texto
    if (TUT_MODO !== 'recorrido') return;
    if (e.target && e.target.matches && e.target.matches('input, textarea, select')) return;
    if (e.key === 'ArrowRight') tutIr(TUT_I+1);
    if (e.key === 'ArrowLeft') tutIr(TUT_I-1);
  });
};
