// El editor de la plantilla y la personalidad (alta-editor.js) sin navegador: el DOM es de mentira (solo los campos
// que se tocan) y la base, funciones de mentira. Las personas y los usuarios son sintéticos.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  P: [], PID: new Map(), T: { pers: {}, ediciones: {}, firmas: {} }, dom: new Map(), b: true,
  ediciones: [], cuentas: [], alGuardarCuentas: null, alSubirFoto: null,
  // bug #16: la personalidad en la "base" (cambiar_personalidad pone o quita una sobre esta lista) y lo que se mandó
  enBase: {}, enviadas: [], acciones: {}, avisos: [], agregadas: [], foco: null,
}));
const nodo = id => {
  if (!h.dom.has(id)) h.dom.set(id, { id, value: '', innerHTML: '', disabled: false, onclick: null, onchange: null,
    oninput: null, classList: { add() {}, remove() {}, toggle() {} }, querySelectorAll: () => [],
    querySelector: () => null, insertAdjacentHTML() {}, insertAdjacentElement() {}, focus() { h.foco = id; },
    dataset: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; },
    removeAttribute(k) { delete this.attrs[k]; } });
  return h.dom.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => nodo(id) }));
vi.mock('../datos/trabajo.js', () => ({
  guardarEdiciones: async filas => { h.ediciones.push(...filas); return filas.map(() => ({ autor: 'u-yo', creado: '2026-11-16' })); },
  guardarPersonalidad: async (id, lista) => { h.enviadas.push(lista); h.enBase[id] = lista; return [{ id, personalidad: lista }]; },
  cambiarPersonalidad: async (id, v, poner) => {
    h.enviadas.push([v, poner]);
    const l = h.enBase[id] || [];
    h.enBase[id] = poner ? (l.includes(v) ? l : [...l, v]) : l.filter(x => x !== v);
    return [{ id, personalidad: h.enBase[id] }];
  },
  filasAlta: () => ({}), guardarAltas: async () => 0,
  guardarCuentas: async (id, redes) => { h.cuentas.push(redes); await h.alGuardarCuentas?.(); return 1; },
  subirFoto: async id => { await h.alSubirFoto?.(); return `personas/${id}.webp`; }, borrarFoto: async () => {},
}));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })) }));
vi.mock('../ui/fotos.js', () => ({ imgFoto: () => '', montarFotos: () => {} }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/version.js', () => ({ esB: () => h.b }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/modal.js', () => ({ cabeceraModal: () => '' }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../datos/actividad.js', () => ({ registrar: () => {} }));
vi.mock('./creadores.js', () => ({ render: () => {}, primeraPagina: () => {} }));
vi.mock('./ficha.js', () => ({ abrir: () => {}, fichaAbierta: () => null }));
vi.mock('./duelo.js', () => ({ cerrarDuelo: () => {}, abrirModal: () => {} }));
vi.mock('../estado.js', () => ({
  get P() { return h.P; }, get PID() { return h.PID; }, CFG: { er_tope: 0.25 }, F: {}, get T() { return h.T; },
  YO: { id: 'u-yo' }, prepararPersona: x => x, agregarPersona: x => { h.agregadas.push(x); return x; }, quitarPersona: () => {},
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
const globales = () => {
  vi.stubGlobal('window', { setTimeout });
  vi.stubGlobal('document', { querySelectorAll: () => [], createElement: () => ({ classList: {}, setAttribute() {} }) });
  vi.stubGlobal('CSS', { escape: x => x });
};
beforeAll(async () => {
  globales();
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
  E = await import('./alta-editor.js');
});
beforeEach(() => {
  h.dom.clear(); h.ediciones.length = 0; h.agregadas.length = 0; h.foco = null; h.b = true; h.cuentas.length = 0; h.alGuardarCuentas = null; h.alSubirFoto = null;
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
    globales();
  });
});

describe('la personalidad (bug #16)', () => {
  beforeEach(() => {
    Object.keys(h.T.pers).forEach(k => delete h.T.pers[k]);
    Object.keys(h.enBase).forEach(k => delete h.enBase[k]);
    h.enviadas.length = 0; h.avisos.length = 0;
  });
  it('marcar una etiqueta no borra la que otro puso después de cargar, y se ve la de los dos', async () => {
    h.enBase.p1 = ['Gracioso'];                     // Bea la marcó a las 10:00; esta pestaña cargó a las 9:00
    const r = await E.persToggle('p1', 'Serio');
    expect(r.ok).toBe(true);
    expect(h.enviadas).toEqual([['Serio', true]]);
    expect(h.enBase.p1).toEqual(['Gracioso', 'Serio']);
    expect(E.persDe('p1')).toEqual(['Gracioso', 'Serio']);
  });
  it('"Deshacer" de quitar una etiqueta vuelve a poner solo esa (no borra lo que se puso mientras tanto)', async () => {
    h.enBase.p2 = ['Serio', 'Cercano']; h.T.pers.p2 = ['Serio', 'Cercano'];
    E.montarAltaEditor();
    const chip = v => ({ dataset: { pers: 'p2', v }, classList: { toggle() {} }, setAttribute() {} });
    h.acciones.personalidad(chip('Serio'));          // quita "Serio": aviso con Deshacer
    await new Promise(r => setTimeout(r, 0));
    const deshacer = h.avisos.at(-1).o.deshacer;
    await E.persToggle('p2', 'Gracioso');            // dentro de los 5 s, pone "Gracioso"
    expect(await deshacer()).toBe(true);
    expect([...h.enBase.p2].sort()).toEqual(['Cercano', 'Gracioso', 'Serio']);
    expect([...E.persDe('p2')].sort()).toEqual(['Cercano', 'Gracioso', 'Serio']);
  });
  it('una etiqueta propia (el "+" de la ficha) también se pone de a una', async () => {
    h.enBase.p1 = ['Gracioso'];
    const r = await E.persAgregar('p1', '  Muy  divertido ');
    expect(r.ok).toBe(true);
    expect(h.enviadas).toEqual([['Muy divertido', true]]);
    expect(E.persDe('p1')).toEqual(['Gracioso', 'Muy divertido']);
  });
});

// Paquete alta-y-editor-de-creador (2026-11-18): en "Agregar creador" y en "Editar plantilla" los seguidores y la tarifa
// eran <input type="number"> leídos con +valor, así que "150.000" quedaba en 150 y "12.000" en 12, sin aviso. Ahora
// cada campo dice su tipo (data-num) y se lee con él (leerCampoNum); en B, lo que no se entiende no se guarda.
// El DOM de mentira no lee el HTML: `desdePlantilla` le pasa a cada campo el data-num que trae la plantilla pintada.
const desdePlantilla = () => {
  for (const [, id, num] of nodo('cmpbox').innerHTML.matchAll(/<input id="([^"]+)"[^>]*?data-num="([^"]+)"/g))
    nodo(id).dataset = { num };
};
const llenar = campos => { for (const [id, v] of Object.entries(campos)) nodo(id).value = v; };

describe('Agregar creador: los seguidores y la tarifa se leen con su tipo', () => {
  it('en B, "12.000" seguidores y "150.000" de tarifa son doce mil y ciento cincuenta mil', () => {
    const box = nodo('cmpbox'); box.querySelectorAll = vi.fn(() => []);
    E.abrirAlta();
    expect(box.innerHTML).toMatch(/<input id="ma_seg"[^>]*data-num="cantidad"/);
    expect(box.innerHTML).toMatch(/<input id="ma_tarifa"[^>]*data-num="monto"/);
    expect(box.querySelectorAll).toHaveBeenCalledWith('input[data-num]');   // prepararCamposNum: en B, de texto
    desdePlantilla();
    llenar({ ma_u: 'ficticia_alta', ma_seg: '12.000', ma_tarifa: '150.000' });
    nodo('maGuardar').onclick();
    expect(h.agregadas).toHaveLength(1);
    const [p] = h.agregadas;
    expect([p.seg, p.cuentas[0].seg, p.tramo, p.contacto.tarifa]).toEqual([12000, 12000, 'Micro', 150000]);
  });
  it('en B, "150,000" de tarifa no se guarda: el aviso pregunta, y el campo queda marcado y con el foco', () => {
    E.abrirAlta(); desdePlantilla();
    llenar({ ma_u: 'ficticia_alta', ma_seg: '12000', ma_tarifa: '150,000' });
    nodo('maGuardar').onclick();
    expect(h.agregadas).toHaveLength(0);
    expect(nodo('maAviso').innerHTML).toContain('¿Son miles? Escríbelos con punto: 150.000.');
    expect(h.foco).toBe('ma_tarifa');
    expect(nodo('ma_tarifa').getAttribute('aria-invalid')).toBe('true');
  });
  it('en B, unos seguidores que no se entienden o en cero no se guardan y el foco va a los seguidores', () => {
    for (const seg of ['doce mil', '0']) {
      h.dom.clear(); h.foco = null;
      E.abrirAlta(); desdePlantilla();
      llenar({ ma_u: 'ficticia_alta', ma_seg: seg });
      nodo('maGuardar').onclick();
      expect(h.agregadas, seg).toHaveLength(0);
      expect(h.foco, seg).toBe('ma_seg');
      expect(nodo('ma_seg').getAttribute('aria-invalid'), seg).toBe('true');
    }
  });
  it('en A, como siempre: "12000" son doce mil', () => {
    h.b = false;
    E.abrirAlta(); desdePlantilla();
    llenar({ ma_u: 'ficticia_alta', ma_seg: '12000', ma_tarifa: '300000' });
    nodo('maGuardar').onclick();
    expect([h.agregadas[0].seg, h.agregadas[0].contacto.tarifa]).toEqual([12000, 300000]);
  });
});

describe('Editar plantilla: la tarifa se lee con su tipo y se guarda ya leída', () => {
  it('en B, "150.000" se guarda como 150000 y la ficha la muestra así', async () => {
    E.abrirEditor('p1');
    expect(nodo('cmpbox').innerHTML).toMatch(/<input id="ed_tarifa"[^>]*data-num="monto"/);
    desdePlantilla();
    nodo('ed_tarifa').value = '150.000';
    await nodo('edGuardar').onclick();
    await new Promise(r => setTimeout(r, 0));
    expect(h.ediciones.filter(f => f.campo === 'tarifa').map(f => f.valor)).toEqual(['150000']);
    expect(h.PID.get('p1').contacto.tarifa).toBe(150000);
  });
  it('en B, "150,000" no se guarda: el aviso pregunta y el foco va a la tarifa', async () => {
    E.abrirEditor('p1'); desdePlantilla();
    nodo('ed_tarifa').value = '150,000';
    await nodo('edGuardar').onclick();
    expect(h.ediciones).toHaveLength(0);
    expect(nodo('edAviso').innerHTML).toContain('¿Son miles? Escríbelos con punto: 150.000.');
    expect(h.foco).toBe('ed_tarifa');
    expect(nodo('ed_tarifa').getAttribute('aria-invalid')).toBe('true');
  });
  it('en A, lo escrito se guarda como siempre', async () => {
    h.b = false;
    E.abrirEditor('p1'); desdePlantilla();
    nodo('ed_tarifa').value = '300000';
    await nodo('edGuardar').onclick();
    await new Promise(r => setTimeout(r, 0));
    expect(h.ediciones.filter(f => f.campo === 'tarifa').map(f => f.valor)).toEqual(['300000']);
  });
});
