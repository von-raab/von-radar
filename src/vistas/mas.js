// "Más": Configuración y fórmulas editables, glosario de métricas, auditoría y uso, despacho y
// exportar los datos locales. Lo configurable (CFG) vive en estado.js; acá se edita y se guarda.
// Este es el archivo de entrada de la pantalla (cargadores.js lo pide al abrir Ajustes, Despacho o Auditoría); cada
// parte vive en vistas/mas/:
//   * configuracion.js: Ajustes (los valores, la publicidad, el alcance por tamaño y las fórmulas);
//   * despacho.js: Despacho (y `bar`, la barra que usa también Auditoría);
//   * auditoria.js: Auditoría (quién hace qué, de dónde vienen los datos, la salud de la base y el uso);
//   * glosario.js: el glosario de métricas;
//   * migracion.js: Exportar de este navegador e Importar un archivo (la migración desde la versión sin login).
import { $ } from '../ui/dom.js';
import { montarAuditoria } from './mas/auditoria.js';
import { gloPintar } from './mas/glosario.js';

export { pintarCfg } from './mas/configuracion.js';
export { bar, pintarDesp, despTabla } from './mas/despacho.js';
export { pintarAudit } from './mas/auditoria.js';
export { gloPintar };
export { expPaquete, expTexto, expArchivo, expResumen, abrirExportar, abrirImportar } from './mas/migracion.js';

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
  montarAuditoria();   // "Quitar" de "Quién hace qué"
  $('gloQ').addEventListener('input', gloPintar);
};
