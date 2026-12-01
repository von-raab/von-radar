// "Piezas comprometidas" (S87) sin navegador: el DOM es de mentira (solo lo que tocan las acciones) y la base,
// un datos/plan.js de mentira. Lo que importa acá: cada acción guarda con el indicador, avisa con un solo Deshacer y
// vuelve atrás si la base no acepta. Todo sintético.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ acciones: {}, avisos: [], guardados: [], plan: [], creados: [], borrados: [], editados: [],
  papelera: /** @type {Record<number, any>} */ ({}), restaurados: [], motivos: /** @type {Record<number, string>} */ ({}), vencida: false, fallar: false, oyentes: {}, sig: 100, html: '', dias: '', eventos: [] }));
// el campo de días de "Mover fechas…" es lo único que la sección busca adentro
const el = () => ({ get innerHTML() { return h.html; }, set innerHTML(v) { h.html = v; }, contains: () => false,
  addEventListener: (t, f) => { h.oyentes[t] = f; }, querySelectorAll: () => [], focus() {},
  querySelector: s => (s === '#plDias' ? { value: h.dias, focus() {} } : null) });
vi.mock('../ui/dom.js', () => ({ $: () => el() }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/fechas.js', () => ({ hoyISO: () => '2027-03-10' }));
vi.mock('../ui/guardado.js', () => ({ guardando: (p, que, o) => {
  h.guardados.push({ que, id: o?.id });
  return p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error }));
} }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../app/estado.js', () => ({ T: { plan: h.plan } }));
vi.mock('../datos/memoria.js', () => ({ filasActuales: () => ({ piezas: h.piezas || [] }) }));
vi.mock('./publicaciones.js', () => ({ piezasDeCampana: () => [] }));
// S96: el panel de la pieza tiene su propio test (vistas/pieza.test.js)
vi.mock('./pieza.js', () => ({ montarPieza: () => {} }));
// S97: "Copiar enlace" tiene su propio test (ui/enlace-publico.test.js)
vi.mock('../ui/enlace-publico.js', () => ({ montarEnlacePublico: async () => {} }));
vi.mock('../datos/plan.js', () => {
  const fallo = () => Promise.reject(Object.assign(new Error('sin red'), { tipo: 'red' }));
  return {
    crearPlan: async filas => {
      if (h.fallar) return fallo();
      const r = filas.map(f => ({ ...f, id: h.sig++, estado: 'pendiente', pieza_id: null }));
      h.creados.push(r);
      return r;
    },
    editarPlan: async (id, cambios) => {
      if (h.fallar) return fallo();
      h.editados.push({ id, cambios });
      return { ...h.plan.find(f => f.id === id), ...cambios };
    },
    borrarPlan: async ids => {
      if (h.fallar) return fallo();
      h.borrados.push([...ids]);
      return { ids: [...ids], papelera: ids.map(id => 500 + id) };
    },
    // S111 (BUG-1): el Deshacer de armar y agregar quita solo lo que sigue como se creó (h.motivos: por qué se queda)
    quitarCreadas: async ids => {
      if (h.fallar) return fallo();
      h.borrados.push([...ids]);
      return ids.map(id => ({ id, motivo: h.motivos[id] ?? null }));
    },
    // S103: la base devuelve lo que guardó en su papelera, tal cual (o dice por qué ya no)
    restaurarPlan: async papelera => {
      h.restaurados.push([...papelera]);
      if (h.vencida) return Promise.reject(Object.assign(new Error('Pasaron más de 24 horas: ya no se puede deshacer.'),
        { tipo: 'conflicto', motivo: 'vencida' }));
      if (h.fallar) return fallo();
      return papelera.map(k => ({ ...h.papelera[k] }));
    },
    leerPlan: async () => [],
  };
});

const enviarAgregar = (datos, pid) => {   // "Agregar pieza" del creador `pid`, con esos datos
  vi.stubGlobal('FormData', class { constructor() {} get(k) { return datos[k]; } });
  h.oyentes.submit({ target: Object.assign(new HTMLFormElement(), { dataset: { agregar: pid }, matches: () => true, querySelector: () => null }), preventDefault() {} });
};
const CAMP = { id: 'c1', nombre: 'Sintética', desde: '2027-03-01', hasta: '2027-03-31', plataformas: ['INSTA'], formatos: ['Reel'] };
const CRE = [
  { p: { id: 'p1', u: 'ana_sint' }, h: { estado: 'acepto', piezas_por_formato: { Reel: 2, Story: 1 } } },
  { p: { id: 'p2', u: 'beto_sint' }, h: { estado: 'invitado', piezas_por_formato: { Reel: 1 } } },
  { p: { id: 'p3', u: 'caro_sint' }, h: { estado: 'acepto', piezas_por_formato: { Post: 1 } } },
];
let V;
beforeAll(async () => {
  // S88: cada cambio de fecha avisa `radar:plan` (Mi día y el número de la barra se ponen al día)
  vi.stubGlobal('document', { activeElement: null, dispatchEvent: e => { h.eventos.push(e.type); return true; }, addEventListener() {} });
  vi.stubGlobal('CustomEvent', class { constructor(type) { this.type = type; } });
  vi.stubGlobal('CSS', { escape: s => s });
  vi.stubGlobal('HTMLInputElement', class {});
  vi.stubGlobal('HTMLSelectElement', class {});
  vi.stubGlobal('HTMLFormElement', class {});
  vi.stubGlobal('HTMLElement', class {});
  V = await import('./plan.js');
  V.montarPlan({ campana: () => CAMP, creadores: () => CRE, repintarCifras: () => {} });
});
beforeEach(() => {
  h.plan.length = 0; h.avisos.length = 0; h.guardados.length = 0; h.creados.length = 0; h.borrados.length = 0;
  h.editados.length = 0; h.restaurados.length = 0; h.motivos = {}; h.vencida = false; h.fallar = false; h.dias = ''; h.eventos.length = 0; V.cerrarPlan();
});
const esperar = () => new Promise(r => setTimeout(r, 5));

describe('Armar las piezas comprometidas', () => {
  it('sin plan ofrece armar las piezas pedidas en la invitación', () => {
    expect(V.planHTML()).toContain('Armar las piezas comprometidas');
    expect(V.planHTML()).toContain('5 piezas');
  });
  it('la vista previa dice cuántas va a crear y "Crear 5 piezas" las crea en un solo guardado, con un solo Deshacer', async () => {
    h.acciones['pl-armar']();
    expect(h.html).toContain('Crear 5 piezas');
    h.acciones['pl-crear']();
    await esperar();
    expect(h.creados).toHaveLength(1);
    expect(h.creados[0]).toHaveLength(5);
    expect(h.guardados).toEqual([{ que: 'las piezas comprometidas', id: 'c1' }]);
    expect(h.plan).toHaveLength(5);
    expect(h.avisos.map(a => [a.t, a.o.que])).toEqual([['Piezas comprometidas creadas: 5', 'armar 5 piezas comprometidas']]);
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(h.borrados).toEqual([h.creados[0].map(f => f.id)]);
    expect(h.plan).toHaveLength(0);
  });
  it('S111 (BUG-1): Deshacer no se lleva las piezas que ya tienen trabajo, y dice cuántas se quedan y por qué', async () => {
    h.acciones['pl-armar']();
    h.acciones['pl-crear']();
    await esperar();
    const [a, b, c] = h.creados[0].map(f => f.id);
    Object.assign(h.motivos, { [a]: 'revision', [b]: 'comentarios', [c]: 'publicada' });
    expect(await h.avisos[0].o.deshacer()).toEqual({ ok: true,
      nota: 'Se quitaron 2. Quedan 3 piezas: 1 publicada, 1 aprobada o en revisión y 1 con comentarios.' });
    expect(h.plan.map(f => f.id)).toEqual([a, b, c]);
  });
  it('S111 (BUG-1): si todas tienen trabajo, Deshacer no quita ninguna y dice por qué', async () => {
    h.plan.push({ id: 13, campana_id: 'c1', persona_id: 'p3', formato: 'Post', fecha: null, estado: 'pendiente' });
    enviarAgregar({ formato: 'Story', red: 'INSTA', fecha: '2027-03-20' }, 'p3');
    await esperar();
    const id = h.creados[0][0].id;
    h.motivos[id] = 'revision';
    expect(await h.avisos[0].o.deshacer()).toEqual({ ok: false, motivo: 'Queda la pieza aprobada o en revisión.' });
    expect(h.plan.map(f => f.id)).toEqual([13, id]);
  });
  it('si la base no acepta, no queda nada en memoria ni hay aviso', async () => {
    h.fallar = true;
    h.acciones['pl-armar']();
    h.acciones['pl-crear']();
    await esperar();
    expect(h.plan).toHaveLength(0);
    expect(h.avisos).toHaveLength(0);
  });
});

describe('La fecha de una pieza', () => {
  const inp = (id, value) => Object.assign(new HTMLInputElement(), { dataset: { planFecha: String(id) }, value,
    matches: s => s === 'input[data-plan-fecha]' });
  it('se guarda con su registro, avisa "Fecha cambiada" y Deshacer vuelve a la de antes', async () => {
    h.plan.push({ id: 7, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', fecha: '2027-03-09', estado: 'pendiente' });
    h.oyentes.change({ target: inp(7, '2027-03-12') });
    await esperar();
    expect(h.editados).toEqual([{ id: 7, cambios: { fecha: '2027-03-12' } }]);
    expect(h.guardados).toEqual([{ que: 'la fecha', id: 7 }]);
    expect(h.plan[0].fecha).toBe('2027-03-12');
    expect(h.avisos[0].o.que).toBe('fecha del Reel de @ana_sint');
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(h.editados[1]).toEqual({ id: 7, cambios: { fecha: '2027-03-09' } });
    expect(h.eventos).toContain('radar:plan');
  });
  it('S88: moverFechaPieza (Mi día) hace lo mismo desde afuera, con el usuario que le pasan', async () => {
    h.plan.push({ id: 17, campana_id: 'c9', persona_id: 'p9', formato: 'Story', fecha: '2027-03-09', estado: 'pendiente' });
    expect(await V.moverFechaPieza(17, '2027-03-15', 'otra_sint')).toBe(true);
    expect(h.plan[0].fecha).toBe('2027-03-15');
    expect(h.avisos[0].o.que).toBe('fecha del Story de @otra_sint');
    expect(await V.moverFechaPieza(99, '2027-03-15', 'x')).toBe(false);
  });
  it('si falla, la fecha vuelve a la de antes', async () => {
    h.plan.push({ id: 8, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', fecha: '2027-03-09', estado: 'pendiente' });
    h.fallar = true;
    h.oyentes.change({ target: inp(8, '2027-03-20') });
    await esperar();
    expect(h.plan[0].fecha).toBe('2027-03-09');
    expect(h.avisos).toHaveLength(0);
  });
  it('Deshacer no pisa una fecha que otra persona cambió después', async () => {
    h.plan.push({ id: 9, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', fecha: '2027-03-09', estado: 'pendiente' });
    h.oyentes.change({ target: inp(9, '2027-03-12') });
    await esperar();
    h.plan[0].fecha = '2027-03-15';
    expect(await h.avisos[0].o.deshacer()).toMatchObject({ ok: false });
  });
});

describe('Quitar y agregar una pieza', () => {
  it('quitar la saca al tiro; Deshacer la devuelve (S103: por la papelera, con los ids que devolvió quitar)', async () => {
    const fila = { id: 11, campana_id: 'c1', persona_id: 'p2', red: 'INSTA', formato: 'Reel', fecha: '2027-03-16', orden: 0,
      estado: 'aprobada', borrador_link: 'https://example.com/b', extra: {} };
    h.plan.push(fila);
    h.papelera[511] = { ...fila };   // lo que la base guardó al quitarla
    h.acciones['pl-quitar']({ dataset: { id: '11' } });
    expect(h.plan).toHaveLength(0);
    await esperar();
    expect(h.borrados).toEqual([[11]]);
    expect(h.avisos[0].t).toBe('Pieza quitada: Reel de @beto_sint');
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(h.restaurados).toEqual([[511]]);
    expect(h.creados).toEqual([]);   // ya no se vuelve a crear vacía
    expect(h.plan.map(f => [f.id, f.estado, f.borrador_link])).toEqual([[11, 'aprobada', 'https://example.com/b']]);
  });
  it('S103: si ya no se puede devolver (pasaron 24 h), Deshacer dice por qué y no la inventa', async () => {
    h.plan.push({ id: 14, campana_id: 'c1', persona_id: 'p2', formato: 'Reel', fecha: null, estado: 'pendiente' });
    h.acciones['pl-quitar']({ dataset: { id: '14' } });
    await esperar();
    h.vencida = true;
    expect(await h.avisos[0].o.deshacer()).toEqual({ ok: false, motivo: 'Pasaron más de 24 horas: ya no se puede deshacer.' });
    expect(h.plan).toHaveLength(0);
  });
  it('si la base no la borra, vuelve', async () => {
    h.plan.push({ id: 12, campana_id: 'c1', persona_id: 'p2', formato: 'Reel', fecha: null, estado: 'pendiente' });
    h.fallar = true;
    h.acciones['pl-quitar']({ dataset: { id: '12' } });
    await esperar();
    expect(h.plan.map(f => f.id)).toEqual([12]);
  });
  it('agregar crea la pieza del creador con su formato, red y fecha; Deshacer la quita', async () => {
    h.plan.push({ id: 13, campana_id: 'c1', persona_id: 'p3', formato: 'Post', fecha: null, estado: 'pendiente' });
    enviarAgregar({ formato: 'Story', red: 'INSTA', fecha: '2027-03-20' }, 'p3');
    await esperar();
    expect(h.creados[0]).toEqual([expect.objectContaining({ campana_id: 'c1', persona_id: 'p3', formato: 'Story', red: 'INSTA',
      fecha: '2027-03-20', orden: 1 })]);
    expect(h.avisos[0].o.que).toBe('agregar un Story a @caro_sint');
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(h.plan.map(f => f.id)).toEqual([13]);
  });
});

describe('Lo que se ve', () => {
  it('cada pieza dice su estado en palabras: vencida, para hoy, pendiente, publicada', () => {
    h.plan.push(
      { id: 21, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', fecha: '2027-03-07', estado: 'pendiente' },
      { id: 22, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', fecha: '2027-03-10', estado: 'pendiente' },
      { id: 23, campana_id: 'c1', persona_id: 'p1', formato: 'Story', fecha: '2027-03-20', estado: 'pendiente' },
      { id: 24, campana_id: 'c1', persona_id: 'p2', formato: 'Reel', fecha: '2027-03-05', estado: 'publicada', pieza_id: 3 },
    );
    const html = V.planHTML();
    expect(html).toContain('Vencida hace 3 días');
    expect(html).toContain('Vence hoy');
    expect(html).toContain('Pendiente');
    expect(html).toContain('Publicada');
    expect(html).toContain('aria-label="Fecha del Reel de @ana_sint"');
    expect(html).toContain('4 piezas · 1 publicada · 1 vencida');
  });
  // la casilla va dentro de su etiqueta .pl-selbox: el CSS le da 44×44 al tacto (estilos/celular-desborde.test.js)
  it('cada pieza trae su casilla de elegir dentro de la etiqueta .pl-selbox, con su nombre', () => {
    h.plan.push({ id: 31, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', fecha: '2027-03-07', estado: 'pendiente' });
    expect(V.planHTML()).toMatch(/<label class="pl-selbox"><input type="checkbox" class="pl-sel" data-plan-sel="31" aria-label="Elegir el Reel de @ana_sint"/);
  });
  it('S100: la Story que cumplió una historia capturada dice "Publicada · capturada automáticamente"', () => {
    h.piezas = [{ id: 7, link: 'https://www.instagram.com/stories/ana_sint/3500000000000000001/',
      extra: { captura: { historia: true, captura_id: 1 } } }, { id: 8, link: 'https://www.instagram.com/p/SINT02foto/', extra: {} }];
    h.plan.push(
      { id: 25, campana_id: 'c1', persona_id: 'p1', formato: 'Story', fecha: '2027-03-05', estado: 'publicada', pieza_id: 7 },
      { id: 26, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', fecha: '2027-03-05', estado: 'publicada', pieza_id: 8 },
    );
    const html = V.planHTML();
    h.piezas = [];
    expect(html).toContain('>Publicada · capturada automáticamente</a>');
    expect(html).toContain('aria-label="Publicada · capturada automáticamente: abrir la publicación del Story de @ana_sint"');
    expect((html.match(/>Publicada<\/a>/g) || []).length).toBe(1);
  });
});

describe('Mover fechas… (con la selección)', () => {
  const casilla = id => Object.assign(new HTMLInputElement(), { dataset: { planSel: String(id) }, checked: true,
    matches: s => s === 'input[data-plan-sel]' });
  const tres = () => h.plan.push(
    { id: 31, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', fecha: '2027-03-09', estado: 'pendiente' },
    { id: 32, campana_id: 'c1', persona_id: 'p2', formato: 'Reel', fecha: '2027-03-16', estado: 'pendiente' },
    { id: 33, campana_id: 'c1', persona_id: 'p3', formato: 'Post', fecha: null, estado: 'pendiente' },
  );
  it('mueve las fechas de las elegidas en un guardado, con un solo Deshacer que las devuelve', async () => {
    tres();
    for (const id of [31, 32, 33]) h.oyentes.click({ target: casilla(id), shiftKey: false });
    expect(V.planHTML()).toContain('3 piezas elegidas');
    h.dias = '2';
    h.acciones['pl-mover']();
    await esperar();
    expect(h.editados).toEqual([{ id: 31, cambios: { fecha: '2027-03-11' } }, { id: 32, cambios: { fecha: '2027-03-18' } }]);
    expect(h.guardados).toEqual([{ que: 'las fechas', id: 'c1' }]);
    expect(h.avisos.map(a => [a.t, a.o.que])).toEqual([['Fechas movidas: 2 piezas', 'mover 2 fechas 2 días después']]);
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(h.plan.map(f => f.fecha)).toEqual(['2027-03-09', '2027-03-16', null]);
  });
  it('sin días que mover, no guarda nada y lo dice', async () => {
    tres();
    h.oyentes.click({ target: casilla(31), shiftKey: false });
    h.acciones['pl-mover']();
    await esperar();
    expect(h.editados).toHaveLength(0);
    expect(h.avisos[0].t).toMatch(/cuántos días/);
  });
  it('Shift + clic elige el rango, y "Quitar la selección" la limpia', () => {
    tres();
    h.oyentes.click({ target: casilla(31), shiftKey: false });
    h.oyentes.click({ target: casilla(33), shiftKey: true });
    expect(V.planHTML()).toContain('3 piezas elegidas');
    h.acciones['pl-sel-no']();
    expect(V.planHTML()).not.toContain('elegidas');
  });
});

describe('radar:plan con cada cambio (Mi día y el número de la barra)', () => {
  it('armar, quitar, agregar, mover fechas y sus Deshacer avisan `radar:plan`', async () => {
    h.acciones['pl-armar']();
    h.acciones['pl-crear']();
    await esperar();
    expect(h.eventos).toEqual(['radar:plan']);
    h.eventos.length = 0;
    await h.avisos[0].o.deshacer();
    expect(h.eventos).toEqual(['radar:plan']);

    h.eventos.length = 0; h.avisos.length = 0;
    h.plan.push({ id: 41, campana_id: 'c1', persona_id: 'p2', red: 'INSTA', formato: 'Reel', fecha: '2027-03-08', orden: 0, estado: 'pendiente' });
    h.acciones['pl-quitar']({ dataset: { id: '41' } });
    expect(h.eventos).toEqual(['radar:plan']);
    await esperar();
    await h.avisos[0].o.deshacer();
    expect(h.eventos).toEqual(['radar:plan', 'radar:plan']);

    h.eventos.length = 0; h.avisos.length = 0;
    enviarAgregar({ formato: 'Story', red: 'INSTA', fecha: '2027-03-20' }, 'p3');
    await esperar();
    expect(h.eventos).toEqual(['radar:plan']);
  });
  it('si quitar falla y la pieza vuelve, también avisa (vuelve a contar)', async () => {
    h.plan.push({ id: 42, campana_id: 'c1', persona_id: 'p2', formato: 'Reel', fecha: '2027-03-08', estado: 'pendiente' });
    h.fallar = true;
    h.acciones['pl-quitar']({ dataset: { id: '42' } });
    await esperar();
    expect(h.eventos).toEqual(['radar:plan', 'radar:plan']);
  });
  it('mover las fechas de varias avisa', async () => {
    h.plan.push({ id: 43, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', fecha: '2027-03-09', estado: 'pendiente' });
    h.oyentes.click({ target: Object.assign(new HTMLInputElement(), { dataset: { planSel: '43' }, checked: true,
      matches: s => s === 'input[data-plan-sel]' }), shiftKey: false });
    h.dias = '3';
    h.acciones['pl-mover']();
    await esperar();
    expect(h.eventos).toContain('radar:plan');
  });
});

describe('S96: la aprobación en la sección', () => {
  const fila = (id, o = {}) => ({ id, campana_id: 'c1', persona_id: 'p1', red: 'INSTA', formato: 'Reel', fecha: '2027-03-12',
    estado: 'pendiente', pieza_id: null, orden: 0, extra: {}, ...o });
  it('en una campaña que pide aprobación, cada pieza trae su estado como un botón que abre el panel', () => {
    h.plan.push(fila(1), fila(2, { estado: 'por_revisar' }), fila(3, { estado: 'cambios' }));
    CAMP.aprobacion = true;
    try {
      const html = V.planHTML();
      expect(html).toMatch(/data-accion="pieza-abrir" data-id="1"[^>]*>Pendiente</);
      expect(html).toMatch(/data-accion="pieza-abrir" data-id="2"[^>]*>Por revisar</);
      expect(html).toMatch(/data-accion="pieza-abrir" data-id="3"[^>]*>Cambios pedidos</);
      expect(html).toContain('aria-label="Aprobación del Reel de @ana_sint: Por revisar. Abrir el panel"');
    } finally { delete CAMP.aprobacion; }
  });
  it('sin aprobación en la campaña, no hay chips de aprobación', () => {
    h.plan.push(fila(1));
    expect(V.planHTML()).not.toContain('pieza-abrir');
  });
  it('una publicada sin aprobación lo dice (texto y color)', () => {
    h.plan.push(fila(1, { estado: 'publicada', pieza_id: 9, extra: { sin_aprobar: true } }));
    const html = V.planHTML();
    expect(html).toContain('pl-aprob sin_aprobar');
    expect(html).toContain('Publicada sin aprobación');
  });
});

describe('S97: compartir la revisión con el cliente', () => {
  const fila = (id, o = {}) => ({ id, campana_id: 'c1', persona_id: 'p1', red: 'INSTA', formato: 'Reel', fecha: '2027-03-12',
    estado: 'por_revisar', pieza_id: null, orden: 0, extra: {}, ...o });
  it('en una campaña que pide aprobación, la sección ofrece "Compartir revisión con el cliente"', () => {
    h.plan.push(fila(1));
    CAMP.aprobacion = true;
    try {
      const html = V.planHTML();
      expect(html).toMatch(/<button[^>]*data-accion="pl-revision"[^>]*aria-expanded="false"[^>]*>Compartir revisión con el cliente</);
      expect(html).not.toContain('data-plan-revision');
    } finally { delete CAMP.aprobacion; }
  });
  it('sin aprobación en la campaña, no se ofrece', () => {
    h.plan.push(fila(1, { estado: 'pendiente' }));
    expect(V.planHTML()).not.toContain('pl-revision');
  });
  it('al apretarlo se abre el lugar del enlace (y se vuelve a cerrar)', () => {
    h.plan.push(fila(1));
    CAMP.aprobacion = true;
    try {
      h.acciones['pl-revision']();
      expect(h.html).toMatch(/data-accion="pl-revision"[^>]*aria-expanded="true"/);
      expect(h.html).toContain('data-plan-revision');
      h.acciones['pl-revision']();
      expect(h.html).not.toContain('data-plan-revision');
    } finally { delete CAMP.aprobacion; }
  });
});
