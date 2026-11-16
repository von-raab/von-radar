// El editor de la plantilla y la personalidad (alta-editor.js) sin navegador: el DOM es de mentira (solo los campos
// que se tocan) y la base, funciones de mentira. Las personas y los usuarios son sintéticos.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  P: [], PID: new Map(), T: { pers: {}, ediciones: {}, firmas: {} }, dom: new Map(), b: true,
  ediciones: [], cuentas: [], alGuardarCuentas: null, alSubirFoto: null,
}));
const nodo = id => {
  if (!h.dom.has(id)) h.dom.set(id, { id, value: '', innerHTML: '', disabled: false, onclick: null, onchange: null,
    oninput: null, classList: { add() {}, remove() {}, toggle() {} }, querySelectorAll: () => [],
    querySelector: () => null, insertAdjacentHTML() {}, focus() {} });
  return h.dom.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => nodo(id) }));
vi.mock('../datos/trabajo.js', () => ({
  guardarEdiciones: async filas => { h.ediciones.push(...filas); return filas.map(() => ({ autor: 'u-yo', creado: '2026-11-16' })); },
  guardarPersonalidad: async () => [], filasAlta: () => ({}), guardarAltas: async () => 0,
  guardarCuentas: async (id, redes) => { h.cuentas.push(redes); await h.alGuardarCuentas?.(); return 1; },
  subirFoto: async id => { await h.alSubirFoto?.(); return `personas/${id}.webp`; }, borrarFoto: async () => {},
}));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })) }));
vi.mock('../ui/fotos.js', () => ({ imgFoto: () => '', montarFotos: () => {} }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/version.js', () => ({ esB: () => h.b }));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../ui/modal.js', () => ({ cabeceraModal: () => '' }));
vi.mock('../ui/avisos.js', () => ({ avisar: () => {} }));
vi.mock('../datos/actividad.js', () => ({ registrar: () => {} }));
vi.mock('./creadores.js', () => ({ render: () => {}, primeraPagina: () => {} }));
vi.mock('./ficha.js', () => ({ abrir: () => {}, fichaAbierta: () => null }));
vi.mock('./duelo.js', () => ({ cerrarDuelo: () => {} }));
vi.mock('../estado.js', () => ({
  get P() { return h.P; }, get PID() { return h.PID; }, CFG: { er_tope: 0.25 }, F: {}, get T() { return h.T; },
  YO: { id: 'u-yo' }, prepararPersona: x => x, agregarPersona: x => x, quitarPersona: () => {},
  personasCambiaron: () => {}, esAdmin: () => false,
}));

const persona = () => ({ id: 'p1', u: 'ficticia_1', ini: 'FI', nom: null, seg: 1000, tramo: 'Nano', er: 0.05,
  redes: ['INSTA'], cuentas: [{ red: 'INSTA', u: 'ficticia_1', seg: 1000 }], contacto: {} });
/** Lo que hace aplicarDatos cuando llega un cambio en vivo o la carga real: personas nuevas en P y PID. */
const rearmar = (o = {}) => {
  const nueva = { ...persona(), ...o };
  h.P.splice(0, h.P.length, nueva); h.PID.clear(); h.PID.set(nueva.id, nueva);
  h.P.forEach(E.aplicarEdit);
  return nueva;
};

let E;
beforeAll(async () => {
  vi.stubGlobal('window', { setTimeout });
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
  E = await import('./alta-editor.js');
});
beforeEach(() => {
  h.dom.clear(); h.ediciones.length = 0; h.cuentas.length = 0; h.alGuardarCuentas = null; h.alSubirFoto = null;
  Object.keys(h.T.ediciones).forEach(k => delete h.T.ediciones[k]);
  const p = persona(); h.P.splice(0, h.P.length, p); h.PID.clear(); h.PID.set(p.id, p);
});

describe('el editor abierto durante un cambio en vivo (bug #9)', () => {
  it('la nota guardada se ve en la persona que pintan la grilla y la ficha (PID), no en la vieja', async () => {
    E.abrirEditor('p1');
    rearmar();                                   // llega un cambio de otra persona con el editor abierto
    nodo('ed_nota').value = 'Escribe solo por DM';
    await nodo('edGuardar').onclick();
    expect(h.ediciones).toEqual([{ persona_id: 'p1', campo: 'nota', valor: 'Escribe solo por DM' }]);
    expect(h.PID.get('p1').contacto.nota_equipo).toBe('Escribe solo por DM');
  });

  it('la red nueva queda una vez en la persona de PID, aunque el rearmado llegue mientras se guarda', async () => {
    E.abrirEditor('p1');
    const fila = { dataset: {}, querySelector: s => (s === '.edredu' ? { value: 'ficticia_tt' } : { value: 'TIK_TOK' }) };
    nodo('edRedLista').querySelectorAll = () => [fila];
    // El rearmado llega con la cuenta ya guardada (las filas de memoria quedaron al día al guardar).
    h.alGuardarCuentas = async () => { rearmar({ redes: ['INSTA', 'TIK_TOK'],
      cuentas: [...persona().cuentas, { red: 'TIK_TOK', u: 'ficticia_tt', seg: 0 }] }); };
    await nodo('edGuardar').onclick();
    const tt = h.PID.get('p1').cuentas.filter(c => c.red === 'TIK_TOK');
    expect(tt).toHaveLength(1);
    expect(h.PID.get('p1').redes).toContain('TIK_TOK');
  });

  it('la red nueva entra a la persona de PID si el rearmado llegó antes de guardar', async () => {
    E.abrirEditor('p1');
    rearmar();
    const fila = { dataset: {}, querySelector: s => (s === '.edredu' ? { value: 'ficticia_tt' } : { value: 'TIK_TOK' }) };
    nodo('edRedLista').querySelectorAll = () => [fila];
    await nodo('edGuardar').onclick();
    expect(h.PID.get('p1').cuentas.map(c => c.red)).toEqual(['INSTA', 'TIK_TOK']);
  });

  it('la foto nueva queda en la persona de PID aunque el rearmado llegue mientras sube', async () => {
    E.abrirEditor('p1');
    vi.stubGlobal('Image', class { set src(_) { setTimeout(() => this.onload(), 0); } });
    nodo('edFoto');   // el input existe
    // fotoABlob dibuja en un canvas: acá solo se salta, dejando la foto lista como si ya estuviera preparada.
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage() {} }),
      toBlob: f => f({ type: 'image/webp', size: 9000 }) }) });
    await nodo('edFoto').onchange({ target: { files: [{ name: 'a.png', type: 'image/png', size: 1000 }], value: '' } });
    h.alSubirFoto = async () => { rearmar(); };
    await nodo('edGuardar').onclick();
    expect(h.PID.get('p1').foto).toBe('personas/p1.webp');
    vi.unstubAllGlobals();
    vi.stubGlobal('window', { setTimeout });
  });
});
