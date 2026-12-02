// Más (vistas/mas.js), sin navegador: el DOM es de mentira. Todo sintético.
// Auditoría (mejoras, contactos a pedido): la carga ya no trae el teléfono, el RUT ni la dirección de nadie, así que la
// "Salud de la base" los cuenta con la base al pintarse (contarConDato: count=exact, sin filas), con lo editado por el
// equipo sumado una vez.
// Despacho pinta lo que hay en M.despachos al momento de pintar, no lo que había cuando se importó el módulo.
// 2026-11-18: un admin abre con la copia local (que nunca trae despachos, calculo/cache.js) y los recibe con la carga
// de fondo, que reemplaza M.despachos (reemplazarDatos de estado.js); si Despacho ya se había cargado (la precarga en
// reposo lo trae), quedaba vacío hasta recargar.
import { describe, test, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ els: new Map(), llamadas: [], responder: null, descargas: [], vistos: null, pedidosVistos: [],
  P: [], M: { n_medidos: 0, fuentes: [], despachos: { filas: [], n: 0 } }, T: { ediciones: {} }, admin: true,
  CFG: { emv_imp: 2, er_tope: 0.3, divulgacion: ['#ad'], ref_tramo: {} }, CFG_DEF: { emv_imp: 2, er_tope: 0.25 } }));
const el = id => {
  if (!h.els.has(id)) {
    h.els.set(id, { id, innerHTML: '', value: '', dataset: {}, addEventListener() {}, removeAttribute() {},
      querySelectorAll: () => [] });
  }
  return h.els.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => el(id) }));
vi.mock('../ui/store.js', () => ({ store: { get: () => null, set() {}, claves: () => [] } }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p }));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../app/estado.js', () => ({ get M() { return h.M; }, BENCH: {}, get P() { return h.P; }, get CFG() { return h.CFG; },
  get CFG_DEF() { return h.CFG_DEF; }, get T() { return h.T; }, YO: { id: 'u-yo' }, CONF: { equipo: [] }, esAdmin: () => h.admin,
  configGuardar: async () => ({}), cfgGuardar: async () => ({}), cfgEnRango: () => true, cfgRestablecer: () => {},
  cfgVolverAGuardada: () => {}, recalcER: () => {}, todasCampanas: () => [] }));
vi.mock('./formulas.js', () => ({ FORM_DEF: {}, FORM: {}, formDeLaBase: () => ({}), formEval: () => 0 }));
vi.mock('../datos/trabajo.js', () => ({ filasAlta: () => [], importarTrabajo: async () => ({}) }));
vi.mock('../datos/actividad.js', () => ({ vaciarActividad: async () => {}, leerActividad: async () => [], leerMiembros: async () => [] }));
vi.mock('../datos/contactos.js', () => ({
  contarConDato: (campos, editados) => { h.llamadas.push({ campos, editados }); return h.responder(); },
  leerContactosVistos: async (quien, desde) => { h.pedidosVistos.push({ quien, desde }); return h.vistos; },
}));
vi.mock('./audiencia.js', () => ({ invalidarCachesER: () => {} }));
vi.mock('./creadores.js', () => ({ render: () => {} }));
vi.mock('./duelo.js', () => ({ abrirModal: () => {} }));
vi.mock('./home.js', () => ({ pintarHome: () => {} }));
vi.mock('./alta-editor.js', () => ({ manAPersona: () => ({}) }));
vi.mock('./scouting.js', () => ({ scPropuestas: () => [] }));
vi.mock('./usuarios.js', () => ({ pintarUsuarios: () => {} }));
vi.mock('./seguridad.js', () => ({ pintarSeguridad: () => {} }));
vi.mock('./captura-ajustes.js', () => ({ pintarCapturaAjustes: () => {} }));
vi.mock('./referencia.js', () => ({ referenciaDe: () => 'Referencia de alcance: sintética' }));
vi.mock('../ui/descargar.js', () => ({ descargar: (blob, nombre) => { h.descargas.push({ blob, nombre }); } }));

const texto = html => String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const fila = (html, rotulo) => texto(html).match(new RegExp(`${rotulo} ([^A-Z]*)`))?.[1].trim();
const espera = () => new Promise(ok => setTimeout(ok, 0));

beforeEach(() => {
  h.els.clear(); h.llamadas.length = 0; h.pedidosVistos.length = 0; h.vistos = { total: 0, dias: [] };
  // 4 creadores: en memoria solo la tarifa (lo que trae la carga de B); uno con el teléfono editado por el equipo
  h.P = [{ id: 'a', contacto: { tarifa: 1 } }, { id: 'b', contacto: {} }, { id: 'c', contacto: {} }, { id: 'd', contacto: {} }];
  h.T.ediciones = { b: { telefono: 'editado' } };
});

describe('Auditoría: la salud de la base con los contactos a pedido', () => {
  test('primero "Contando…", un conteo con la base (con lo editado) y, al llegar, las barras', async () => {
    const { pintarAudit } = await import('./mas.js');
    let soltar;
    h.responder = () => new Promise(ok => { soltar = ok; });
    pintarAudit();
    expect(texto(el('audSalud').innerHTML)).toContain('Contando');
    expect(h.llamadas).toHaveLength(1);
    expect(h.llamadas[0].campos).toEqual(['telefono', 'rut', 'direccion']);
    expect(h.llamadas[0].editados.telefono).toEqual({ fuera: ['b'], suman: 1 });
    soltar({ telefono: 3, rut: 2, direccion: 1 });
    await espera();
    const html = el('audSalud').innerHTML;
    expect(texto(html)).not.toContain('Contando');
    expect(fila(html, 'Con teléfono')).toBe('3 · 75%');
    expect(fila(html, 'Con RUT')).toBe('2 · 50%');
    expect(fila(html, 'Con dirección')).toBe('1 · 25%');
  });

  test('si la base no contesta, lo dice en vez de poner ceros', async () => {
    const { pintarAudit } = await import('./mas.js');
    h.responder = () => Promise.reject(new Error('sin red'));
    pintarAudit();
    await espera();
    const t = texto(el('audSalud').innerHTML);
    expect(t).toContain('No se pudo contar');
    expect(fila(el('audSalud').innerHTML, 'Con teléfono')).not.toMatch(/^0 /);
  });

});

// S119: las lecturas de contactos quedan en la base (contacto_de); el uso de una persona dice cuántos vio, por día.
describe('Auditoría: contactos vistos (S119)', () => {
  test('el uso de la persona elegida dice cuántos creadores distintos vio en el período y cuántos cada día', async () => {
    const { pintarAudit } = await import('./mas.js');
    h.responder = async () => ({ telefono: 0, rut: 0, direccion: 0 });
    h.vistos = { total: 3, dias: [['2026-12-02', 2], ['2026-12-01', 1]] };
    pintarAudit();
    await espera(); await espera();
    expect(h.pedidosVistos).toEqual([{ quien: 'u-yo', desde: expect.any(String) }]);
    const t = texto(el('audCifras').innerHTML);
    expect(t).toContain('Contactos vistos');
    expect(t).toContain('3 creadores distintos en el período');
    expect(t).toMatch(/2 · 100%/);
    expect(t).not.toContain('No abrió el contacto');
  });

  test('sin lecturas lo dice', async () => {
    const { pintarAudit } = await import('./mas.js');
    h.responder = async () => ({ telefono: 0, rut: 0, direccion: 0 });
    pintarAudit();
    await espera(); await espera();
    expect(texto(el('audCifras').innerHTML)).toContain('No abrió el contacto de ningún creador en este período.');
  });
});

const filaDesp = i => ({ nombre: `Persona ${i}`, comuna: 'Comuna A', producto: 'Caja', bultos: 1, hoja: 'H1', lote: null,
  metaid: null, handle: null });

describe('Despacho: pinta los despachos que hay al pintar', () => {
  test('con el módulo ya cargado y los despachos llegados después, la tabla los muestra', async () => {
    const { pintarDesp } = await import('./mas.js');
    // llega la carga de fondo: M.despachos es otro objeto (vaciarEn de reemplazarDatos)
    const filas = [filaDesp(1), filaDesp(2), filaDesp(3)];
    h.M.despachos = { filas, n: 3, bultos: 3, cruzados: 0, rut_malos: 0, por_comuna: [['Comuna A', 3]],
      por_planilla: [['H1', 3]], por_producto: [['Caja', 3]], archivos: ['planilla.xlsx'] };
    pintarDesp();
    expect(el('despDe').innerHTML).toContain('3 filas de 1 planillas');
    expect((el('despBody').innerHTML.match(/<tr/g) || []).length).toBe(3);
  });

  test('pintada primero vacía (la copia local) y después con los despachos: encabezado y filtros al día', async () => {
    const { pintarDesp } = await import('./mas.js');
    ['despDe', 'despHoja', 'despComuna'].forEach(id => { el(id).dataset = {}; el(id).innerHTML = ''; });
    h.M.despachos = { filas: [], n: 0, archivos: [] };
    pintarDesp();
    expect(el('despDe').innerHTML).toContain('0 filas de 0 planillas');
    h.M.despachos = { filas: [filaDesp(1), filaDesp(2)], n: 2, bultos: 2, cruzados: 0, rut_malos: 0,
      por_comuna: [['Comuna A', 2]], por_planilla: [['H1', 2]], por_producto: [['Caja', 2]], archivos: ['planilla.xlsx'] };
    pintarDesp();
    expect(el('despDe').innerHTML).toContain('2 filas de 1 planillas');
    expect(el('despHoja').innerHTML).toContain('<option>H1</option>');
    expect(el('despComuna').innerHTML).toContain('<option>Comuna A</option>');
  });

  test('sin despachos (el equipo no los carga) pinta en cero sin romperse', async () => {
    const { pintarDesp } = await import('./mas.js');
    h.M.despachos = undefined;
    el('despDe').dataset = {};
    expect(() => pintarDesp()).not.toThrow();
    expect(el('despDe').innerHTML).toContain('0 filas de 0 planillas');
    expect(el('despBody').innerHTML).toBe('');
  });
});

// Auditoría (vistas D6): "Descargar el archivo" de Exportar baja con descargar() de ui/descargar.js.
describe('Exportar', () => {
  test('"Descargar el archivo" baja el JSON con su nombre y lo confirma en el botón', async () => {
    const { abrirExportar, expArchivo } = await import('./mas.js');
    abrirExportar();
    const b = { textContent: 'Descargar el archivo' };
    el('expBajar').onclick({ target: b });
    expect(h.descargas).toHaveLength(1);
    expect(h.descargas[0].nombre).toBe(expArchivo());
    expect(h.descargas[0].blob.type).toBe('application/json');
    expect(JSON.parse(await h.descargas[0].blob.text())).toBeTypeOf('object');
    expect(b.textContent).toBe('✓ Descargado');
  });
});

// Ajustes (resguardo para partir mas.js, 2026-11-30): los valores, la publicidad, el alcance por tamaño y las fórmulas.
describe('Ajustes', () => {
  test('un admin ve los campos con su valor, lo modificado marcado y los botones', async () => {
    const { pintarCfg } = await import('./mas.js');
    h.admin = true;
    pintarCfg();
    const html = el('cfgSalida').innerHTML;
    expect(html).toMatch(/<input id="cfg_emv_imp" data-cfg="emv_imp" value="2" inputmode="decimal">/);
    expect(html).toMatch(/<input id="cfg_er_tope" data-cfg="er_tope" value="30" inputmode="decimal">/);
    expect(texto(html)).toContain('Valor de referencia: 25% · modificado');
    expect(html).toContain('id="cfgDivulgacion"');
    expect(html).toContain('Alcance por pieza según tamaño');
    expect(html).toContain('Guardar y aplicar');
    expect(html).not.toContain('Solo un admin puede cambiar esto');
    expect(typeof el('cfgSave').onclick).toBe('function');
  });

  test('el equipo los ve sin poder cambiarlos', async () => {
    const { pintarCfg } = await import('./mas.js');
    h.admin = false;
    pintarCfg();
    const html = el('cfgSalida').innerHTML;
    expect(html).toMatch(/data-cfg="emv_imp" value="2" inputmode="decimal" disabled>/);
    expect(html).toContain('Solo un admin puede cambiar esto');
    expect(html).not.toContain('Guardar y aplicar');
    h.admin = true;
  });
});

describe('Glosario', () => {
  test('filtra por lo escrito y, sin nada que calce, lo dice', async () => {
    const { gloPintar } = await import('./mas.js');
    el('gloQ').value = '';
    gloPintar();
    const todas = (el('gloSalida').innerHTML.match(/class="gloit"/g) || []).length;
    expect(todas).toBe(18);
    el('gloQ').value = 'emv';
    gloPintar();
    const pocas = (el('gloSalida').innerHTML.match(/class="gloit"/g) || []).length;
    expect(pocas).toBeGreaterThan(0);
    expect(pocas).toBeLessThan(todas);
    expect(el('gloSalida').innerHTML).toContain('<b>EMV</b>');
    el('gloQ').value = 'nada que calce';
    gloPintar();
    expect(el('gloSalida').innerHTML).toContain('Ninguna métrica calza con eso.');
  });
});

describe('Importar un archivo', () => {
  test('"Revisar" con algo que no es el archivo lo dice y no deja importar', async () => {
    const { abrirImportar } = await import('./mas.js');
    abrirImportar();
    expect(el('cmpbox').innerHTML).toContain('Importar un archivo');
    el('impTexto').value = 'esto no es json';
    el('impRevisar').onclick();
    expect(el('impResumen').innerHTML).toMatch(/<b style="color:var\(--bad\)">.+<\/b>/);
    expect(el('impConfirmar').disabled).toBe(true);
  });
});
