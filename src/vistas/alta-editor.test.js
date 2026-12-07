// El editor de la plantilla y la personalidad (alta-editor.js) sin navegador: el DOM es de mentira (solo los campos
// que se tocan) y la base, funciones de mentira. Las personas y los usuarios son sintéticos.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  P: [], PID: new Map(), T: { pers: {}, ediciones: {}, firmas: {} }, dom: new Map(), b: true,
  ediciones: [], cuentas: [], alGuardarCuentas: null, alSubirFoto: null,
  // bug #16: la personalidad en la "base" (cambiar_personalidad pone o quita una sobre esta lista) y lo que se mandó
  enBase: {}, enviadas: [], enviadasA: [], acciones: {}, avisos: [], agregadas: [], foco: null,
  // contactos a pedido: los ids ya leídos (datos/memoria.js de mentira), los pedidos y qué contesta la base
  leidos: new Set(), pedidosContacto: [], leerContactos: null, contactoBase: {},
  // SEG-1: lo que se mandó a guardar_contacto y, si se pone, qué contesta la base
  contactos: [], alGuardarContacto: null,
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
    h.enviadas.push([v, poner]); h.enviadasA.push(id);
    const l = h.enBase[id] || [];
    h.enBase[id] = poner ? (l.includes(v) ? l : [...l, v]) : l.filter(x => x !== v);
    return [{ id, personalidad: h.enBase[id] }];
  },
  filasAlta: () => ({}), guardarAltas: async () => 0,
  guardarCuentas: async (id, redes) => { h.cuentas.push(redes); await h.alGuardarCuentas?.(); return 1; },
  subirFoto: async id => { await h.alSubirFoto?.(); return `personas/${id}.webp`; }, borrarFoto: async () => {},
  guardarContacto: async (id, campos, esperado = null) => {
    h.contactos.push({ id, campos, esperado });
    if (h.alGuardarContacto) return h.alGuardarContacto(id, campos, esperado);
    const antes = Object.fromEntries(Object.keys(campos).map(k => [k, h.contactoBase[k] ?? null]));
    Object.assign(h.contactoBase, campos);
    return { fila: { persona_id: id, ...h.contactoBase }, antes };
  },
}));
vi.mock('../datos/contactos.js', () => ({
  leerContactos: async ids => { h.pedidosContacto.push(ids); return h.leerContactos ? h.leerContactos(ids) : []; },
}));
vi.mock('../datos/memoria.js', () => ({
  anotarContactos: ids => ids.forEach(id => h.leidos.add(String(id))),
  contactoLeido: id => h.leidos.has(String(id)),
}));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })),
  guardadosPendientes: () => h.pendientes || Promise.resolve() }));
vi.mock('../ui/fotos.js', () => ({ imgFoto: () => '', montarFotos: () => {} }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/modal.js', () => ({ cabeceraModal: () => '' }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../datos/actividad.js', () => ({ registrar: () => {} }));
vi.mock('./creadores.js', () => ({ render: () => {}, primeraPagina: () => {} }));
vi.mock('./ficha.js', () => ({ abrir: () => {}, fichaAbierta: () => null, abrirEnHistorial: id => { h.enHistorial = id; } }));
vi.mock('./duelo.js', () => ({ cerrarDuelo: () => {}, abrirModal: () => {} }));
vi.mock('../app/estado.js', () => ({
  get P() { return h.P; }, get PID() { return h.PID; }, CFG: { er_tope: 0.25 }, F: {}, get T() { return h.T; },
  YO: { id: 'u-yo' }, prepararPersona: x => x, agregarPersona: x => { h.agregadas.push(x); return x; }, quitarPersona: () => {},
  personasCambiaron: () => {}, esAdmin: () => false,
  // lo de la base va a `_orig` si hay algo editado (como estado.js): aplicarEdit pone lo editado encima
  ponerContactos: ids => h.P.filter(p => (p.ids || [p.id]).some(id => ids.includes(id))).map(p => {
    if (p._orig) p._orig.contacto = { ...h.contactoBase }; else p.contacto = { ...h.contactoBase };
    return p;
  }),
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
  h.leidos.clear(); h.pedidosContacto.length = 0; h.leerContactos = null; h.contactoBase = {}; h.pendientes = null;
  h.contactos.length = 0; h.alGuardarContacto = null; h.avisos.length = 0;
  h.dom.clear(); h.ediciones.length = 0; h.agregadas.length = 0; h.foco = null; h.cuentas.length = 0; h.alGuardarCuentas = null; h.alSubirFoto = null;
  Object.keys(h.T.ediciones).forEach(k => delete h.T.ediciones[k]);
  const p = persona(); h.P.splice(0, h.P.length, p); h.PID.clear(); h.PID.set(p.id, p);
});

describe('S86: en B la nota va al Historial, no al editor', () => {
  it('el editor de B no tiene "Nota del equipo": tiene el enlace al Historial, que abre la ficha ahí', () => {
    E.abrirEditor('p1');
    const html = nodo('cmpbox').innerHTML;
    expect(html).not.toContain('id="ed_nota"');
    expect(html).toContain('data-accion="ed-historial"');
    expect(html).toContain('Escribe notas en el Historial');
    E.montarAltaEditor();
    h.acciones['ed-historial']({ dataset: { id: 'p1' } });
    expect(h.enHistorial).toBe('p1');
  });
  it('guardar en B no toca la nota de antes (ni la borra ni la cambia)', async () => {
    h.T.ediciones.p1 = { nota: 'Nota vieja', comuna: 'Centro' };
    E.abrirEditor('p1');
    nodo('ed_nota').value = 'algo que no debería guardarse';
    nodo('ed_comuna').value = 'Costa';
    await nodo('edGuardar').onclick();
    expect(h.ediciones.map(f => f.campo)).toEqual(['comuna']);
    expect(h.T.ediciones.p1.nota).toBe('Nota vieja');
  });
  it('la nota vieja del editor no pisa la "Nota de la planilla"', () => {
    h.T.ediciones.p1 = { nota: 'Nota del editor' };
    const p = h.PID.get('p1');
    p.contacto = { nota_equipo: 'Nota de la planilla' };
    E.aplicarEdit(p);
    expect(p.contacto.nota_equipo).toBe('Nota de la planilla');
  });
});

describe('Editar plantilla: los campos', () => {
  it('S35: muestra los de contacto, en orden, y no los seguidores, el engagement ni el usuario (aunque tenga dos redes)', () => {
    rearmar({ cuentas: [{ red: 'INSTA', u: 'ficticia_1', seg: 1000 }, { red: 'TIK_TOK', u: 'ficticia_1', seg: 500 }] });
    E.abrirEditor('p1');
    const html = nodo('cmpbox').innerHTML;
    expect([...html.matchAll(/id="ed_(\w+)"/g)].map(m => m[1]))
      .toEqual(['nom', 'comuna', 'nicho', 'tarifa', 'telefono', 'email', 'rut', 'direccion']);
    expect(html).not.toContain('redes sumadas');
    expect(html).not.toContain('edErLee');
  });
});

describe('el editor abierto durante un cambio en vivo (bug #9)', () => {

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

// C3 (v5.1, S108): las etiquetas de un creador fundido viven en la fila de cada plantilla (personas.personalidad). La
// ficha las junta todas, con cualquiera de sus ids; las nuevas van al id de la persona y quitar una la saca de la fila
// donde está.
describe('C3: la personalidad de un creador fundido', () => {
  const fundida = () => {
    const p = { ...persona(), id: 'f1', ids: ['f1', 'f2'], fundida: 2 };
    h.P.splice(0, h.P.length, p); h.PID.clear(); h.PID.set('f1', p); h.PID.set('f2', p);
    return p;
  };
  beforeEach(() => {
    Object.keys(h.T.pers).forEach(k => delete h.T.pers[k]);
    Object.keys(h.enBase).forEach(k => delete h.enBase[k]);
    h.enviadas.length = 0; h.enviadasA.length = 0; h.avisos.length = 0;
  });
  it('junta las etiquetas de todas sus filas, sin repetir, con cualquiera de sus ids', () => {
    const p = fundida();
    h.T.pers.f1 = ['Gracioso']; h.T.pers.f2 = ['Serio', 'Gracioso'];
    expect(E.persDe('f1')).toEqual(['Gracioso', 'Serio']);
    expect(E.persDe('f2')).toEqual(['Gracioso', 'Serio']);
    expect(E.persChips(p, false)).toContain('Serio');
  });
  it('quitar una que está en la otra fila la saca de esa fila', async () => {
    fundida();
    h.T.pers.f2 = ['Serio']; h.enBase.f2 = ['Serio'];
    const r = await E.persToggle('f1', 'Serio');
    expect(r.ok).toBe(true);
    expect(h.enviadasA).toEqual(['f2']);
    expect(h.enviadas).toEqual([['Serio', false]]);
    expect(h.enBase.f2).toEqual([]);
    expect(E.persDe('f1')).toEqual([]);
  });
  it('poner una que no tiene va al id de la persona', async () => {
    fundida();
    h.T.pers.f2 = ['Serio']; h.enBase.f2 = ['Serio'];
    await E.persToggle('f1', 'Cercano');
    expect(h.enviadasA).toEqual(['f1']);
    expect(E.persDe('f1')).toEqual(['Cercano', 'Serio']);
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
});

// Mejoras (contactos a pedido): la carga ya no trae el celular, el mail, el RUT ni la dirección de nadie. La ficha y el
// editor piden la fila de la persona al abrirse (pedirContacto): un pedido por persona (los de una fundida juntos),
// compartido si se pide dos veces a la vez, y lo editado por el equipo sigue encima de lo que llega.
describe('pedirContacto y estadoContacto', () => {
  it('antes de leerla está "cargando"; un pedido para las dos llamadas juntas, y queda "listo" con lo de la base', async () => {
    h.contactoBase = { telefono: 'tel-base', rut: 'rut-base' };
    h.leerContactos = async () => [{ persona_id: 'p1', telefono: 'tel-base' }];
    const p = h.PID.get('p1');
    expect(E.estadoContacto(p)).toBe('cargando');
    const [a, b] = await Promise.all([E.pedirContacto('p1'), E.pedirContacto('p1')]);
    expect([a, b]).toEqual([true, true]);
    expect(h.pedidosContacto).toEqual([['p1']]);
    expect(E.estadoContacto(p)).toBe('listo');
    expect(p.contacto).toEqual({ telefono: 'tel-base', rut: 'rut-base' });
  });

  it('espera lo que se está guardando antes de leer (el alta recién hecha todavía no está en la base)', async () => {
    // E2E alta-editor-b en la CI de v5: la ficha se abre 260 ms después del alta y pedía la fila de contactos antes de
    // que el alta terminara de guardarse; llegaba vacía y la tarifa recién escrita desaparecía de la persona
    let soltar; h.pendientes = new Promise(r => { soltar = r; });
    const pedido = E.pedirContacto('p1');
    await new Promise(r => setTimeout(r, 0));
    expect(h.pedidosContacto).toEqual([]);
    soltar();
    expect(await pedido).toBe(true);
    expect(h.pedidosContacto).toEqual([['p1']]);
  });

  it('lo editado por el equipo queda encima de lo que llega de la base', async () => {
    h.T.ediciones.p1 = { telefono: 'tel-editado' };
    const p = h.PID.get('p1');
    E.aplicarEdit(p);
    h.contactoBase = { telefono: 'tel-base', direccion: 'dir-base' };
    await E.pedirContacto('p1');
    expect(p.contacto.telefono).toBe('tel-editado');
    expect(p.contacto.direccion).toBe('dir-base');
  });

  it('una persona fundida pide los ids de sus plantillas juntos', async () => {
    Object.assign(h.PID.get('p1'), { fundida: 2, ids: ['p1', 'p1b'] });
    await E.pedirContacto('p1');
    expect(h.pedidosContacto).toEqual([['p1', 'p1b']]);
    expect(E.estadoContacto(h.PID.get('p1'))).toBe('listo');
  });

  it('si la base falla queda en "error", y reintentar la vuelve a pedir', async () => {
    h.leerContactos = async () => { throw new Error('sin red'); };
    expect(await E.pedirContacto('p1')).toBe(false);
    expect(E.estadoContacto(h.PID.get('p1'))).toBe('error');
    h.leerContactos = null;
    expect(await E.pedirContacto('p1')).toBe(true);
    expect(h.pedidosContacto).toHaveLength(2);
    expect(E.estadoContacto(h.PID.get('p1'))).toBe('listo');
  });

  it('S119: si la base frenó por el tope de la hora queda en "tope" (otro aviso), y reintentar la vuelve a pedir', async () => {
    h.leerContactos = async () => { throw Object.assign(new Error('tope'), { motivo: 'tope-contactos' }); };
    expect(await E.pedirContacto('p1')).toBe(false);
    expect(E.estadoContacto(h.PID.get('p1'))).toBe('tope');
    h.leerContactos = null;
    expect(await E.pedirContacto('p1')).toBe(true);
    expect(E.estadoContacto(h.PID.get('p1'))).toBe('listo');
  });
});

describe('Editar plantilla con los contactos a pedido', () => {
  it('en B, sin la fila leída, "en la base" dice que la busca y se completa al llegar', async () => {
    h.contactoBase = { telefono: 'tel-base' };
    E.abrirEditor('p1');
    const html = nodo('cmpbox').innerHTML;
    for (const k of ['telefono', 'email', 'rut', 'direccion']) expect(html).toContain(`id="edo_${k}"`);
    expect(html).toContain('Buscando lo que tiene la base');
    await E.pedirContacto('p1');   // el mismo pedido que abrió el editor (después de lo que se esté guardando)
    expect(h.pedidosContacto).toEqual([['p1']]);
    expect(nodo('edo_telefono').innerHTML).toBe('en la base: tel-base');
    expect(nodo('edo_rut').innerHTML).toBe('la base no lo tiene');
  });

  it('en B, si no se pudo leer, lo dice en vez de "la base no lo tiene"', async () => {
    h.leerContactos = async () => { throw new Error('sin red'); };
    E.abrirEditor('p1');
    await E.pedirContacto('p1');
    expect(nodo('edo_telefono').innerHTML).toBe('No se pudo leer lo que tiene la base');
  });

  it('con la fila ya leída no la vuelve a pedir', () => {
    h.leidos.add('p1');
    E.abrirEditor('p1');
    expect(nodo('cmpbox').innerHTML).not.toContain('Buscando lo que tiene la base');
  });
});

describe('SEG-1: el editor guarda el contacto en contactos, nunca en ediciones', () => {
  const conBase = base => {
    h.contactoBase = { ...base }; h.leidos.add('p1');
    const p = h.PID.get('p1'); p.contacto = { ...base };
  };
  const ultimoAviso = () => h.avisos[h.avisos.length - 1];

  it('el teléfono y el RUT van a guardar_contacto; a ediciones solo lo demás, y nada sensible', async () => {
    conBase({ telefono: 'tel-base' });
    E.abrirEditor('p1');
    nodo('ed_telefono').value = 'tel-nuevo';
    nodo('ed_rut').value = '12.345.678-5';
    nodo('ed_comuna').value = 'Costa';
    await nodo('edGuardar').onclick();
    expect(h.contactos).toEqual([{ id: 'p1', campos: { telefono: 'tel-nuevo', rut: '12.345.678-5' }, esperado: null }]);
    expect(h.ediciones.map(f => f.campo)).toEqual(['comuna']);
    expect(h.T.ediciones.p1).toEqual({ comuna: 'Costa' });
    expect(h.PID.get('p1').contacto.telefono).toBe('tel-nuevo');
  });

  it('un dato igual al de la base no se manda (y sin cambios no hay pedido)', async () => {
    conBase({ telefono: 'tel-base' });
    E.abrirEditor('p1');
    nodo('ed_telefono').value = 'tel-base';
    await nodo('edGuardar').onclick();
    expect(h.contactos).toEqual([]);
    expect(h.ediciones).toEqual([]);
  });

  it('Deshacer vuelve el contacto a lo de antes, sin pisar lo que otro cambió (manda lo esperado)', async () => {
    conBase({ telefono: 'tel-base' });
    E.abrirEditor('p1');
    nodo('ed_telefono').value = 'tel-nuevo';
    nodo('ed_email').value = 'nuevo@example.com';
    await nodo('edGuardar').onclick();
    const { o } = ultimoAviso();
    expect(o.que).toBe('edición de @ficticia_1');
    expect(await o.deshacer()).toBe(true);
    expect(h.contactos[1]).toEqual({ id: 'p1', campos: { telefono: 'tel-base', email: null },
      esperado: { telefono: 'tel-nuevo', email: 'nuevo@example.com' } });
    expect(h.PID.get('p1').contacto.telefono).toBe('tel-base');
  });

  it('si otro lo cambió después, Deshacer no lo pisa y dice por qué', async () => {
    conBase({ telefono: 'tel-base' });
    E.abrirEditor('p1');
    nodo('ed_telefono').value = 'tel-nuevo';
    await nodo('edGuardar').onclick();
    h.alGuardarContacto = async () => ({ conflicto: ['telefono'] });
    expect(await ultimoAviso().o.deshacer()).toEqual({ ok: false,
      motivo: 'Los datos de contacto de @ficticia_1 se volvieron a editar después de este cambio.' });
  });

  it('si la base no acepta el contacto, el editor sigue abierto, dice por qué y no guarda lo demás', async () => {
    conBase({});
    h.alGuardarContacto = async () => { throw new Error('La base no te dejó guardar.'); };
    E.abrirEditor('p1');
    nodo('ed_telefono').value = 'tel-nuevo';
    nodo('ed_comuna').value = 'Costa';
    await nodo('edGuardar').onclick();
    expect(nodo('edAviso').innerHTML).toContain('No se pudieron guardar los datos de contacto.');
    expect(h.ediciones).toEqual([]);
    expect(h.T.ediciones.p1).toBeUndefined();
    expect(nodo('edGuardar').disabled).toBe(false);
  });
});
