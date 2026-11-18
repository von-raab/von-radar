// "Copiar enlace" (S53): el link recién creado se muestra una sola vez (la base guarda solo el hash). Si la vista que
// lo tiene se vuelve a pintar —en el reporte final, un cambio en vivo de un compañero repinta la vista y vuelve a
// montar el componente sobre un contenedor nuevo—, el link no se puede perder antes de que alguien lo copie.
//
// Vitest corre sin DOM: el contenedor es de mentira (lo que se pinta queda en innerHTML) y la base es una lista en
// memoria detrás de datos/enlaces.js.
//
// 2026-11-18: desde S81 el responsable de una propuesta no suele ser quien creó su enlace, y la base solo deja renovar
// y revocar a su creador o a un admin. "Renovar" y "Revocar" se ofrecen solo a ellos; al resto, una nota dice quién.
import { describe, test, expect, vi, beforeEach } from 'vitest';

const ACCIONES = {};
vi.mock('./acciones.js', () => ({ acciones: m => Object.assign(ACCIONES, m) }));
vi.mock('./version.js', () => ({ esB: () => true }));
vi.mock('./avisos.js', () => ({ avisar: () => {} }));
vi.mock('./copiar.js', () => ({ copiarBtn: () => {} }));
vi.mock('./guardado.js', () => ({
  guardando: p => Promise.resolve(p).then(valor => ({ ok: true, valor }), error => ({ ok: false, error })),
}));
const BASE = { enlaces: [], siguiente: 1 };
// Quién usa el Radar (datos/memoria.js) y la lista del equipo si ya se leyó (datos/responsables.js). Todo sintético.
const SESION = { yo: { rol: 'equipo', nombre: 'Equipo Ficticio', id: 'u-yo' },
  equipo: /** @type {{user_id: string, nombre: string}[] | null} */ (null) };
vi.mock('../datos/memoria.js', () => ({ miembroActual: () => SESION.yo }));
vi.mock('../datos/responsables.js', () => ({ equipoYaLeido: () => SESION.equipo }));
vi.mock('../datos/enlaces.js', () => ({
  crearEnlace: async ({ tipo, campanaId, expiraEn }) => {
    const id = BASE.siguiente++;
    const fila = { id, tipo, campana_id: campanaId, expira_en: expiraEn, revocado_en: null, usos: 0, max_usos: 200,
      created_by: SESION.yo.id, created_at: new Date().toISOString() };
    BASE.enlaces.unshift(fila);
    return { id, token: String(id).padStart(43, 'T'), expira_en: expiraEn };
  },
  listarEnlaces: async ({ campanaId }) => BASE.enlaces.filter(e => e.campana_id === campanaId).map(e => ({ ...e })),
  revocarEnlace: async id => { const e = BASE.enlaces.find(x => x.id === id); e.revocado_en = new Date().toISOString(); return { ...e }; },
  renovarEnlace: async () => ({}),
}));

const { montarEnlacePublico, enlaceReciente } = await import('./enlace-publico.js');

const ORIGEN = 'https://radar.example';
const REPORTE = { tipo: 'reporte', campanaId: 'c1' };
const contenedor = () => ({ innerHTML: '', dataset: {}, classList: { add() {} }, addEventListener() {},
  removeAttribute() {}, querySelector: () => null });
const montar = async (recurso = REPORTE) => { const el = contenedor(); await montarEnlacePublico(el, recurso, { origen: ORIGEN }); return el; };
const boton = (el, dataset = {}) => ({ dataset, disabled: false, closest: () => el });
const linkDe = id => `${ORIGEN}/p/reporte/${String(id).padStart(43, 'T')}`;
const crear = async el => { await ACCIONES['enlace-crear'](boton(el)); return BASE.siguiente - 1; };

beforeEach(() => {
  BASE.enlaces.length = 0;
  SESION.yo = { rol: 'equipo', nombre: 'Equipo Ficticio', id: 'u-yo' };
  SESION.equipo = null;
});

describe('el link recién creado sobrevive a que la vista se vuelva a pintar', () => {
  test('S88: Mi día lo pide para "Copiar enlace": el de ese recurso mientras siga activo; si no, null', async () => {
    const id = await crear(await montar({ tipo: 'reporte', campanaId: 'c88' }));
    expect(enlaceReciente({ tipo: 'reporte', campanaId: 'c88' })).toBe(linkDe(id));
    expect(enlaceReciente({ tipo: 'reporte', campanaId: 'c89' })).toBe(null);
  });

  test('montado de nuevo sobre otro contenedor (el reporte final repintado), el link sigue a la vista', async () => {
    const id = await crear(await montar());
    const despues = await montar();
    expect(despues.innerHTML).toContain(linkDe(id));
    expect(despues.innerHTML).toContain('data-enlace-nuevo');
    expect(despues.innerHTML).toContain('Crear otro');
  });

  test('solo en el mismo recurso: otra campaña no lo muestra', async () => {
    const id = await crear(await montar());
    const otra = await montar({ tipo: 'reporte', campanaId: 'c2' });
    expect(otra.innerHTML).not.toContain(linkDe(id));
    expect(otra.innerHTML).not.toContain('data-enlace-nuevo');
  });

  test('"Crear otro" deja a la vista el nuevo, no el anterior', async () => {
    const el = await montar();
    const primero = await crear(el);
    const segundo = await crear(el);
    const despues = await montar();
    expect(despues.innerHTML).toContain(linkDe(segundo));
    expect(despues.innerHTML).not.toContain(linkDe(primero));
  });

  test('revocado (aquí o por otra persona), ya no se vuelve a mostrar', async () => {
    const el = await montar();
    const id = await crear(el);
    await ACCIONES['enlace-revocar'](boton(el, { id: String(id) }));      // primer toque: pide confirmar
    await ACCIONES['enlace-revocar'](boton(el, { id: String(id) }));      // segundo: revoca
    expect((await montar()).innerHTML).not.toContain('data-enlace-nuevo');

    const otro = await crear(await montar());
    BASE.enlaces.find(e => e.id === otro).revocado_en = new Date().toISOString();   // lo revocó un admin
    expect((await montar()).innerHTML).not.toContain('data-enlace-nuevo');
  });
});

describe('"Renovar" y "Revocar" solo para quien creó el enlace o un admin', () => {
  const DIA = 24 * 3600 * 1000;
  /** Un enlace del reporte c1 ya en la base, creado por `creador`, que vence en `dias` días. */
  const enlaceDe = (creador, { dias = 1, revocado = false } = {}) => {
    const id = BASE.siguiente++;
    BASE.enlaces.unshift({ id, tipo: 'reporte', campana_id: 'c1', expira_en: new Date(Date.now() + dias * DIA).toISOString(),
      revocado_en: revocado ? new Date().toISOString() : null, usos: 0, max_usos: 200, created_by: creador,
      created_at: new Date().toISOString() });
    return id;
  };
  const botones = html => ({
    renovar: html.includes('data-accion="enlace-renovar"'),
    revocar: html.includes('data-accion="enlace-revocar"'),
  });

  test('quien lo creó ve "Renovar" y "Revocar", sin nota', async () => {
    enlaceDe('u-yo');
    const html = (await montar()).innerHTML;
    expect(botones(html)).toEqual({ renovar: true, revocar: true });
    expect(html).not.toContain('data-enlace-otro');
  });

  test('un admin los ve también en el enlace de otra persona', async () => {
    SESION.yo = { ...SESION.yo, rol: 'admin' };
    enlaceDe('u-otra');
    const html = (await montar()).innerHTML;
    expect(botones(html)).toEqual({ renovar: true, revocar: true });
    expect(html).not.toContain('data-enlace-otro');
  });

  test('el equipo, en el enlace de otra persona: ningún botón; sigue el "Vence pronto" y una nota dice quién puede', async () => {
    enlaceDe('u-otra');
    const html = (await montar()).innerHTML;
    expect(botones(html)).toEqual({ renovar: false, revocar: false });
    expect(html).toContain('data-vence-pronto');
    expect(html).toContain('Lo creó otra persona del equipo: solo ella o un admin puede renovarlo o desactivarlo.');
  });

  test('si la lista del equipo ya se leyó, la nota dice su nombre', async () => {
    SESION.equipo = [{ user_id: 'u-yo', nombre: 'Equipo Ficticio' }, { user_id: 'u-otra', nombre: 'Ana <Ficticia>' }];
    enlaceDe('u-otra');
    const html = (await montar()).innerHTML;
    expect(html).toContain('Lo creó Ana &lt;Ficticia&gt;: solo Ana &lt;Ficticia&gt; o un admin puede renovarlo o desactivarlo.');
  });

  test('si no vence pronto, la nota habla solo de desactivarlo', async () => {
    enlaceDe('u-otra', { dias: 10 });
    const html = (await montar()).innerHTML;
    expect(botones(html)).toEqual({ renovar: false, revocar: false });
    expect(html).toContain('Lo creó otra persona del equipo: solo ella o un admin puede desactivarlo.');
  });

  test('sin creador (la cuenta ya no está), al equipo tampoco se le ofrecen', async () => {
    enlaceDe(null);
    const html = (await montar()).innerHTML;
    expect(botones(html)).toEqual({ renovar: false, revocar: false });
    expect(html).toContain('data-enlace-otro');
  });

  test('un enlace de otra persona que ya no sirve no lleva nota: no hay nada que hacer con él', async () => {
    enlaceDe('u-otra', { revocado: true });
    const html = (await montar()).innerHTML;
    expect(html).toContain('Desactivado');
    expect(html).not.toContain('data-enlace-otro');
  });

  test('en la misma lista, los propios con botones y los ajenos con nota', async () => {
    const ajeno = enlaceDe('u-otra');
    const propio = enlaceDe('u-yo');
    const html = (await montar()).innerHTML;
    const item = id => html.split(`data-enlace-id="${id}"`)[1].split('</li>')[0];
    expect(item(propio)).toContain('data-accion="enlace-revocar"');
    expect(item(ajeno)).not.toContain('data-accion="enlace-revocar"');
    expect(item(ajeno)).toContain('data-enlace-otro');
  });
});
