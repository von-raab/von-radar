// La carga de datos (datos/cargar.js) con las páginas de cada tabla en paralelo (rendimiento, 2026-11-16). Antes cada
// tabla pedía sus páginas de 1.000 filas una tras otra: con 6.504 personas eran 7 idas y vueltas seguidas a Supabase
// antes de abrir el Radar. Ahora la primera página trae el total (count=exact) y el resto sale junto, con tope.
//
// Con el supabase-js de verdad (el de package.json) y una base de mentira que contesta como PostgREST: hasta 1.000
// filas por pedido (max_rows), offset/limit, order, count=exact en Content-Range, latencia y abort. Las idas y vueltas
// se cuentan con un reloj lógico (qué pedido salió después de que otro contestó), no con milisegundos. Todo sintético.
import { describe, test, expect, afterEach, vi } from 'vitest';
import { entornoCliente, soltarEntorno } from '../sesion/almacen-falso.mjs';

const LATENCIA = 30;      // ms que tarda cada pedido en contestar
const MAX_FILAS = 1000;   // max_rows de PostgREST

const TAMANOS = {
  personas: 6504, cuentas: 6551, contactos: 6504, campanas: 40, campana_creadores: 2500, piezas: 1200, despachos: 300,
  config_equipo: 1, propuestas: 30, ediciones: 900, responsables: 10, piezas_plan: 60, recordatorios: 12, favoritos: 5, avisos: 8,
};
// El orden que pide la carga en cada tabla (su clave primaria), como lo arma postgrest-js.
const ORDEN = {
  personas: 'id.asc', cuentas: 'id.asc', contactos: 'persona_id.asc', campanas: 'id.asc',
  campana_creadores: 'campana_id.asc,persona_id.asc', piezas: 'id.asc', despachos: 'id.asc', config_equipo: 'id.asc',
  propuestas: 'id.asc', ediciones: 'id.asc', responsables: 'id.asc', piezas_plan: 'id.asc', recordatorios: 'id.asc',
  favoritos: 'owner.asc,tipo.asc,ref.asc', avisos: 'id.asc',
};

const id5 = (letra, i) => letra + String(i).padStart(5, '0');
// Filas sintéticas con las columnas de orden de cada tabla (lo que mira la carga) y `n` para seguirlas.
const generar = (tabla, cuantas) => Array.from({ length: cuantas }, (_, i) => {
  if (tabla === 'personas') return { id: id5('p', i), n: i };
  // contactos: una de cada 100 con tarifa declarada (66 de 6.504, como las 45 de producción)
  if (tabla === 'contactos') return { persona_id: id5('p', i), n: i, tarifa: i % 100 ? null : 100000 + i };
  if (tabla === 'campanas') return { id: id5('c', i), n: i };
  if (tabla === 'campana_creadores') return { campana_id: id5('c', Math.floor(i / 100)), persona_id: id5('p', i % 100), n: i };
  if (tabla === 'config_equipo') return { id: true, n: i };
  if (tabla === 'favoritos') return { owner: 'u-yo', tipo: 'persona', ref: id5('p', i), n: i };
  return { id: i + 1, n: i };
});

const comparar = cols => (a, b) => {
  for (const c of cols) { if (a[c] < b[c]) return -1; if (a[c] > b[c]) return 1; }
  return 0;
};
const abortado = () => new DOMException('This operation was aborted', 'AbortError');

/** Una base de mentira que contesta como PostgREST, con latencia, y anota cada pedido con un reloj lógico. */
const crearBase = (tamanos = TAMANOS) => {
  const tablas = Object.fromEntries(Object.entries(tamanos).map(([t, n]) => [t, generar(t, n)]));
  const base = {
    pedidos: [],
    reloj: 0,
    faltan: new Set(),           // tablas que la base no tiene (PGRST205)
    latencia: () => LATENCIA,
    fallar: () => null,          // (pedido) => {status, cuerpo} para contestar con error
    alContestar: () => {},       // (pedido) => cambios en la base después de contestar ese pedido
    salud: () => new Response('{}'),   // S106 (R1): lo que contesta /auth/v1/health a la sonda
    sondas: 0,
    ordenadas: t => [...tablas[t]].sort(comparar(ORDEN[t].split(',').map(o => o.split('.')[0]))),
    insertar: (t, fila) => { tablas[t].push(fila); },
    borrar: (t, id) => { tablas[t] = tablas[t].filter(f => f.id !== id); },
  };
  base.fetch = async (url, opciones = {}) => {
    const u = new URL(String(url));
    if (u.pathname === '/auth/v1/health') { base.sondas++; return base.salud(); }
    const tabla = /\/rest\/v1\/([a-z_]+)$/.exec(u.pathname)?.[1];
    const prefer = new Headers(opciones.headers).get('prefer') || '';
    // los filtros de columna (`tarifa=not.is.null`), como PostgREST
    const filtros = [...u.searchParams].filter(([k]) => !['select', 'order', 'offset', 'limit'].includes(k));
    const p = {
      tabla, desde: Number(u.searchParams.get('offset') || 0), limite: Number(u.searchParams.get('limit') || MAX_FILAS),
      contar: /count=exact/.test(prefer), select: u.searchParams.get('select'), order: u.searchParams.get('order'),
      filtros: Object.fromEntries(filtros),
      salio: ++base.reloj, termino: null, respondio: null, abortado: false, status: null,
    };
    base.pedidos.push(p);
    const { signal } = opciones;
    try {
      await new Promise((ok, mal) => {
        if (signal?.aborted) return mal(abortado());
        const t = setTimeout(ok, base.latencia(p));
        signal?.addEventListener('abort', () => { clearTimeout(t); mal(abortado()); }, { once: true });
      });
    } catch (e) {
      p.abortado = true;
      p.termino = ++base.reloj;
      throw e;
    }
    const falla = base.faltan.has(tabla)
      ? { status: 404, cuerpo: { code: 'PGRST205', details: null, hint: null, message: `Could not find the table 'public.${tabla}' in the schema cache` } }
      : base.fallar(p);
    let res;
    if (falla) {
      res = new Response(JSON.stringify(falla.cuerpo), { status: falla.status, headers: { 'content-type': 'application/json' } });
      p.status = falla.status;
    } else {
      const pasa = f => filtros.every(([k, v]) => {
        if (v === 'not.is.null') return f[k] !== null && f[k] !== undefined;
        if (v === 'is.null') return f[k] == null;
        // SEG-1: `campo=not.in.(rut,telefono,…)`
        const ni = /^not\.in\.\((.*)\)$/.exec(v);
        if (ni) return !ni[1].split(',').map(x => x.replace(/^"|"$/g, '')).includes(String(f[k]));
        // Revisión 2026-12-03: de `contactos`, la tarifa o las banderas calculadas (`or=(tarifa.not.is.null,…)`)
        if (k === 'or' && v === '(tarifa.not.is.null,ficha_envio.not.is.null)') return f.tarifa != null || f.ficha_envio != null;
        // S89: los recordatorios sin hacer o hechos desde una fecha (`or=(hecho_en.is.null,hecho_en.gte.<instante>)`)
        const o = k === 'or' && /^\(hecho_en\.is\.null,hecho_en\.gte\.(.+)\)$/.exec(v);
        if (o) return f.hecho_en == null || f.hecho_en >= o[1];
        throw new Error(`filtro sin imitar: ${k}=${v}`);
      });
      const todas = [...tablas[tabla]].filter(pasa).sort(comparar(p.order.split(',').map(o => o.split('.')[0])));
      const filas = todas.slice(p.desde, p.desde + Math.min(p.limite, MAX_FILAS));
      const rango = `${filas.length ? `${p.desde}-${p.desde + filas.length - 1}` : '*'}/${p.contar ? todas.length : '*'}`;
      p.status = p.contar && filas.length < todas.length ? 206 : 200;
      res = new Response(JSON.stringify(filas), { status: p.status, headers: { 'content-type': 'application/json', 'content-range': rango } });
    }
    base.alContestar(p);
    p.respondio = p.termino = ++base.reloj;
    return res;
  };
  return base;
};

let base;
/** datos/cargar.js con el cliente de verdad (datos/cliente.js) hablando con `base`. */
const cargarModulo = async (b = crearBase()) => {
  base = b;
  entornoCliente({ enLinea: true, fetch: base.fetch });
  return import('./cargar.js');
};
afterEach(soltarEntorno);

const de = tabla => base.pedidos.filter(p => p.tabla === tabla);
// Idas y vueltas en serie de una tabla: la cadena más larga de pedidos en que cada uno salió después de que el
// anterior contestó.
const idas = tabla => {
  const ps = de(tabla).filter(p => !p.abortado).sort((a, b) => a.salio - b.salio);
  const prof = new Map();
  for (const p of ps) prof.set(p, 1 + Math.max(0, ...ps.filter(q => q.respondio !== null && q.respondio < p.salio).map(q => prof.get(q))));
  return Math.max(0, ...prof.values());
};
// Cuántos pedidos de una tabla hubo en vuelo a la vez, como mucho.
const maxEnVuelo = tabla => {
  const eventos = de(tabla).flatMap(p => [[p.salio, 1], [p.termino, -1]]).sort((a, b) => a[0] - b[0]);
  let ahora = 0, max = 0;
  for (const [, d] of eventos) { ahora += d; max = Math.max(max, ahora); }
  return max;
};
const idsDe = filas => filas.map(f => f.id);
const suma = Object.values(TAMANOS).reduce((a, b) => a + b, 0);

describe('cargarFilas: las páginas de cada tabla en paralelo', () => {
  test('una tabla de 6.504 filas llega en 2 idas y vueltas (antes 7): la primera página y las otras seis juntas', async () => {
    const { cargarFilas } = await cargarModulo();
    await cargarFilas({ despachos: true });
    expect(idas('personas')).toBe(2);
    expect(idas('cuentas')).toBe(2);
    expect(idas('contactos')).toBe(1);   // solo las 66 filas con tarifa: cabe en una página
    expect(idas('campana_creadores')).toBe(2);
    expect(idas('config_equipo')).toBe(1);
    expect(de('personas')).toHaveLength(7);
    // solo la primera página de cada tabla pide el total
    expect(base.pedidos.filter(p => p.contar)).toHaveLength(Object.keys(TAMANOS).length);
    expect(base.pedidos.filter(p => p.contar).every(p => p.desde === 0)).toBe(true);
  });

  test('las filas llegan completas, sin repetir ninguna y en el orden de la base', async () => {
    const { cargarFilas } = await cargarModulo();
    const filas = await cargarFilas({ despachos: true });
    expect(Object.keys(filas).sort()).toEqual(Object.keys(TAMANOS).sort());
    for (const tabla of Object.keys(TAMANOS).filter(t => t !== 'contactos')) expect(filas[tabla], tabla).toEqual(base.ordenadas(tabla));
  });

  test('cada página pide las mismas columnas y el mismo orden que la primera', async () => {
    const { cargarFilas, COLUMNAS_CARGA } = await cargarModulo();
    await cargarFilas({ despachos: true });
    for (const p of base.pedidos) {
      const columnas = COLUMNAS_CARGA[p.tabla];
      expect(p.select, p.tabla).toBe(columnas.replace(/\s/g, ''));
      expect(p.order, p.tabla).toBe(ORDEN[p.tabla]);
    }
  });

  test('el progreso es real: filas recibidas sobre el total, sin pasarse ni retroceder, hasta el 100%', async () => {
    const { cargarFilas } = await cargarModulo();
    const avisos = [];
    await cargarFilas({ despachos: true, alProgreso: (hecho, total, tabla) => avisos.push({ hecho, total, tabla }) });
    expect(avisos.length).toBeGreaterThanOrEqual(base.pedidos.length);   // al menos uno por página
    avisos.forEach((a, i) => {
      expect(a.hecho).toBeLessThanOrEqual(a.total);
      if (i) expect(a.hecho).toBeGreaterThanOrEqual(avisos[i - 1].hecho);
      expect(Object.keys(TAMANOS)).toContain(a.tabla);
    });
    const total = suma - TAMANOS.contactos + 66;   // de contactos, solo las filas con tarifa
    expect(avisos.at(-1)).toMatchObject({ hecho: total, total });
  });

  test('si una página falla, se corta todo: lo que estaba en vuelo se aborta, no sale nada más y no devuelve nada', async () => {
    const b = crearBase();
    const esLaQueFalla = p => p.tabla === 'personas' && p.desde >= 2900 && p.desde < 3100;
    b.latencia = p => (esLaQueFalla(p) ? 5 : LATENCIA);
    b.fallar = p => (esLaQueFalla(p) ? { status: 500, cuerpo: { code: 'XX000', details: null, hint: null, message: 'falla de mentira' } } : null);
    const { cargarFilas } = await cargarModulo(b);
    const e = await cargarFilas().then(() => null, x => x);
    expect(e?.name).toBe('ErrorCarga');
    expect(e.tipo).toBe('sin-respuesta');
    const falla = base.pedidos.find(p => p.status === 500);
    const enVuelo = base.pedidos.filter(p => p !== falla && p.salio < falla.respondio && p.termino > falla.respondio);
    expect(enVuelo.length).toBeGreaterThan(0);
    expect(enVuelo.every(p => p.abortado)).toBe(true);
    expect(base.pedidos.filter(p => p.salio > falla.respondio)).toEqual([]);
  });

  test('pasado el tope de tiempo (15 s; acá, uno chico) se corta todo con el error de tiempo', async () => {
    const b = crearBase();
    b.latencia = () => 200;
    const { cargarFilas } = await cargarModulo(b);
    const e = await cargarFilas({ timeoutMs: 100 }).then(() => null, x => x);
    expect(e?.name).toBe('ErrorCarga');
    expect(e.tipo).toBe('tiempo');
    expect(base.pedidos.every(p => p.abortado)).toBe(true);
    expect(b.sondas).toBe(1);   // S106: la sonda llegó, así que la base solo tardó
  });

  // S106 (R1): con la base en pausa la carga tardaba y decía "La base tardó más de 15 segundos". Con el aparato en
  // línea, una sonda a /auth/v1/health decide si la base responde.
  test('R1: pasado el tope y si la sonda tampoco llega, dice que puede que la base esté en pausa', async () => {
    const b = crearBase();
    b.latencia = () => 200;
    b.salud = () => { throw new TypeError('Failed to fetch'); };
    const { cargarFilas } = await cargarModulo(b);
    const { MSJ_SIN_RESPUESTA } = await import('../calculo/carga.js');
    const e = await cargarFilas({ timeoutMs: 100 }).then(() => null, x => x);
    expect(e).toMatchObject({ name: 'ErrorCarga', tipo: 'sin-respuesta', message: MSJ_SIN_RESPUESTA });
    expect(b.sondas).toBe(1);
  });

  test('R1: pasado el tope con la sonda en 540 (proyecto en pausa): el mismo texto', async () => {
    const b = crearBase();
    b.latencia = () => 200;
    b.salud = () => new Response('', { status: 540 });
    const { cargarFilas } = await cargarModulo(b);
    expect((await cargarFilas({ timeoutMs: 100 }).then(() => null, x => x)).tipo).toBe('sin-respuesta');
  });

  test('S81: una tabla opcional que la base todavía no tiene se carga vacía y lo demás sigue', async () => {
    const b = crearBase();
    b.faltan.add('responsables');
    const { cargarFilas } = await cargarModulo(b);
    const filas = await cargarFilas();
    expect(filas.responsables).toEqual([]);
    expect(filas.personas).toHaveLength(6504);
  });

  test('S89: recordatorios trae los sin hacer y los hechos de los últimos 7 días; sin la tabla, vacía', async () => {
    const b = crearBase();
    const hace = d => new Date(Date.now() - d * 86400000).toISOString();
    b.ordenadas('recordatorios').forEach((f, i) => { f.hecho_en = i < 6 ? null : i < 9 ? hace(2) : hace(30); });
    const { cargarFilas } = await cargarModulo(b);
    expect((await cargarFilas()).recordatorios).toHaveLength(9);
    const p = b.pedidos.find(x => x.tabla === 'recordatorios');
    expect(p?.filtros.or).toMatch(/^\(hecho_en\.is\.null,hecho_en\.gte\./);
    const desde = Date.parse(/gte\.(.+)\)$/.exec(p?.filtros.or || '')?.[1] || '');
    expect(Math.abs(Date.now() - 7 * 86400000 - desde)).toBeLessThan(60000);
    const sin = crearBase();
    sin.faltan.add('recordatorios');
    const { cargarFilas: otra } = await cargarModulo(sin);
    expect((await otra()).recordatorios).toEqual([]);
  });

  test('S91: favoritos (los míos) se carga entera, por su clave, y si la base todavía no la tiene, vacía', async () => {
    const b = crearBase();
    const { cargarFilas } = await cargarModulo(b);
    expect((await cargarFilas()).favoritos).toHaveLength(5);
    expect(b.pedidos.find(x => x.tabla === 'favoritos')?.select).toBe('owner,tipo,ref,orden');
    const sin = crearBase();
    sin.faltan.add('favoritos');
    const { cargarFilas: otra } = await cargarModulo(sin);
    expect((await otra()).favoritos).toEqual([]);
  });

  test('S92: avisos trae solo los míos sin leer ni archivar; si la base todavía no la tiene, vacía', async () => {
    const b = crearBase();
    b.ordenadas('avisos').forEach((f, i) => { f.leido_en = i < 5 ? null : '2026-11-01T00:00:00Z'; f.archivado_en = i === 4 ? 'x' : null; });
    const { cargarFilas } = await cargarModulo(b);
    expect((await cargarFilas()).avisos).toHaveLength(4);
    const p = b.pedidos.find(x => x.tabla === 'avisos');
    expect(p?.filtros).toEqual({ leido_en: 'is.null', archivado_en: 'is.null' });
    expect(p?.select).toBe('id,para,tipo,de,persona_id,campana_id,propuesta_id,nota_id,detalle,leido_en,archivado_en,creado');
    const sin = crearBase();
    sin.faltan.add('avisos');
    const { cargarFilas: otra } = await cargarModulo(sin);
    expect((await otra()).avisos).toEqual([]);
  });

  test('S87: piezas_plan se carga entera y, si la base todavía no la tiene, vacía', async () => {
    const { cargarFilas } = await cargarModulo(crearBase());
    expect((await cargarFilas()).piezas_plan).toHaveLength(60);
    const b = crearBase();
    b.faltan.add('piezas_plan');
    const { cargarFilas: otra } = await cargarModulo(b);
    const filas = await otra();
    expect(filas.piezas_plan).toEqual([]);
    expect(filas.personas).toHaveLength(6504);
  });

  test('con una tabla más grande, no hay más de 6 páginas de esa tabla en vuelo a la vez', async () => {
    const { cargarFilas } = await cargarModulo(crearBase({ ...TAMANOS, personas: 15000 }));
    const filas = await cargarFilas();
    expect(maxEnVuelo('personas')).toBe(6);
    expect(idas('personas')).toBe(4);   // la primera y 15 más, de a 6
    expect(filas.personas).toEqual(base.ordenadas('personas'));
  });
});

// Filas que entran o salen mientras se piden las páginas. Las páginas se piden por posición (offset): una fila que
// entra antes de un corte corre todo una posición (la última de una página se repetiría en la siguiente) y una que sale
// lo corre al revés (la primera de la siguiente no se leería nunca). Por eso cada página empieza en la última fila de
// la anterior: si no calza, se vuelve a leer la tabla.
describe('cargarFilas: filas que entran o salen entre la primera página y el resto', () => {
  const unaVez = cambio => {
    let hecho = false;
    return p => { if (!hecho && p.tabla === 'personas' && p.desde === 0) { hecho = true; cambio(); } };
  };

  test('entra una fila en el medio: no queda ninguna repetida ni perdida', async () => {
    const b = crearBase();
    b.alContestar = unaVez(() => b.insertar('personas', { id: 'p00500x', n: -1 }));
    const { cargarFilas } = await cargarModulo(b);
    const ids = idsDe((await cargarFilas()).personas);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(idsDe(base.ordenadas('personas')));
  });

  test('sale una fila: no queda ningún hueco', async () => {
    const b = crearBase();
    b.alContestar = unaVez(() => b.borrar('personas', 'p00010'));
    const { cargarFilas } = await cargarModulo(b);
    const ids = idsDe((await cargarFilas()).personas);
    expect(ids).toEqual(idsDe(base.ordenadas('personas')));
    expect(ids).toContain('p01000');
  });

  test('entran filas al final después del conteo: se sigue pidiendo hasta la última', async () => {
    const b = crearBase();
    b.alContestar = unaVez(() => { for (let i = 0; i < 600; i++) b.insertar('personas', { id: id5('q', i), n: -1 }); });
    const { cargarFilas } = await cargarModulo(b);
    const ids = idsDe((await cargarFilas()).personas);
    expect(ids).toHaveLength(7104);
    expect(ids).toEqual(idsDe(base.ordenadas('personas')));
    expect(idas('personas')).toBe(3);
  });

  test('si la tabla no para de cambiar, a los 3 intentos se queda con la última lectura, sin filas repetidas', async () => {
    const b = crearBase();
    let k = 0;
    b.alContestar = p => { if (p.tabla === 'personas' && p.desde === 0) b.insertar('personas', { id: `p00500x${k++}`, n: -1 }); };
    const { cargarFilas } = await cargarModulo(b);
    const ids = idsDe((await cargarFilas()).personas);
    expect(de('personas').filter(p => p.desde === 0)).toHaveLength(3);
    expect(new Set(ids).size).toBe(ids.length);
    const leidas = new Set(ids);
    expect(generar('personas', 6504).every(f => leidas.has(f.id))).toBe(true);
  });
});

// 2026-11-18: los despachos (nombre, RUT y comuna de quien recibe) solo los usa Despacho, que en B es de admin. La
// carga los pide solo si se le dice (`despachos: true`, lo decide arranque.js con cargaDespachos de calculo/permisos.js)
// y nunca pide el teléfono: no se muestra en ninguna parte.
describe('cargarFilas: los despachos, solo para quien abre Despacho', () => {
  test('sin `despachos` (el equipo en B) no se pide la tabla y llega vacía', async () => {
    const { cargarFilas } = await cargarModulo();
    const filas = await cargarFilas();
    expect(de('despachos')).toEqual([]);
    expect(filas.despachos).toEqual([]);
    expect(filas.personas).toHaveLength(6504);
  });

  test('el progreso no cuenta las filas de despachos que no se piden', async () => {
    const { cargarFilas } = await cargarModulo();
    const avisos = [];
    await cargarFilas({ alProgreso: (hecho, total, tabla) => avisos.push({ hecho, total, tabla }) });
    expect(avisos.some(a => a.tabla === 'despachos')).toBe(false);
    const total = suma - TAMANOS.despachos - TAMANOS.contactos + 66;
    expect(avisos.at(-1)).toMatchObject({ hecho: total, total });
  });

  test('con `despachos: true` (un admin) llegan enteros, sin el teléfono', async () => {
    const { cargarFilas, COLUMNAS_CARGA } = await cargarModulo();
    const filas = await cargarFilas({ despachos: true });
    expect(filas.despachos).toEqual(base.ordenadas('despachos'));
    expect(de('despachos').length).toBeGreaterThan(0);
    for (const p of de('despachos')) expect(p.select.split(',')).not.toContain('telefono');
    expect(COLUMNAS_CARGA.despachos).not.toMatch(/telefono/);
  });

  test('S88: con la fecha del despacho (Mi día estima cuándo llegó)', async () => {
    const { COLUMNAS_CARGA } = await cargarModulo();
    expect(COLUMNAS_CARGA.despachos.split(',').map(c => c.trim())).toContain('fecha');
  });
});

// Mejoras (contactos a pedido): la carga ya no baja de `contactos` el RUT, el teléfono, la dirección, el correo ni
// `extra` de todos (6.504 filas, 7 páginas, 1,29 MB en producción): solo la tarifa de los que la declararon, que es lo
// único que se usa fuera de la ficha y el editor (el costo en Scouting y el canje de invitados). La fila completa de
// un creador se pide al abrir su ficha o su editor (datos/contactos.js).
describe('S84: campana_creadores trae el responsable de cada creador', () => {
  test('la carga (y los cambios en vivo, que usan las mismas columnas) piden responsable', async () => {
    const { COLUMNAS_CARGA } = await cargarModulo();
    expect(COLUMNAS_CARGA.campana_creadores.split(',').map(c => c.trim())).toContain('responsable');
  });
});

describe('SEG-1: de ediciones no baja ningún campo sensible', () => {
  test('el pedido de ediciones deja fuera CAMPOS_PERSONALES, y no llega ninguna fila de ellos', async () => {
    const b = crearBase();
    // filas de antes de que ediciones los rechazara: la carga no las pide
    ['telefono', 'rut', 'foto'].forEach((campo, i) => b.insertar('ediciones', { id: 90001 + i, n: 90001 + i, campo }));
    const { cargarFilas } = await cargarModulo(b);
    const { CAMPOS_PERSONALES } = await import('../calculo/cache.js');
    const filas = await cargarFilas();
    expect(de('ediciones').length).toBeGreaterThan(0);
    for (const p of de('ediciones')) expect(p.filtros).toEqual({ campo: `not.in.(${CAMPOS_PERSONALES.join(',')})` });
    expect(filas.ediciones.length).toBeGreaterThan(0);
    expect(filas.ediciones.some(e => CAMPOS_PERSONALES.includes(e.campo))).toBe(false);
  });
});

describe('cargarFilas: de contactos, solo la tarifa y las banderas calculadas de quien las tiene', () => {
  const conTarifa = () => base.ordenadas('contactos').filter(f => f.tarifa !== null)
    .map(f => ({ persona_id: f.persona_id, tarifa: f.tarifa }));

  test('un solo pedido chico: persona_id, tarifa y las dos banderas, con tarifa o con algo corregido', async () => {
    const { cargarFilas, COLUMNAS_CARGA } = await cargarModulo();
    await cargarFilas();
    expect(de('contactos')).toHaveLength(1);
    const [p] = de('contactos');
    expect(p.select.split(',')).toEqual(['persona_id', 'tarifa', 'ficha_envio', 'tiene_email']);
    expect(p.filtros).toEqual({ or: '(tarifa.not.is.null,ficha_envio.not.is.null)' });
    expect(COLUMNAS_CARGA.contactos.replace(/\s/g, '')).toBe('persona_id,tarifa,ficha_envio,tiene_email');
    // ningún dato de contacto: ni el RUT, ni el teléfono, ni la dirección, ni el correo, ni `extra`
    for (const c of ['rut', 'telefono', 'direccion', 'email', 'extra']) expect(p.select.split(',')).not.toContain(c);
  });

  test('revisión 2026-12-03: también llega quien tiene algo corregido (la base calcula las banderas), con o sin tarifa', async () => {
    const b = crearBase();
    b.insertar('contactos', { persona_id: 'p-corregida', n: 99999, tarifa: null, ficha_envio: false, tiene_email: true });
    const { cargarFilas } = await cargarModulo(b);
    const filas = await cargarFilas();
    expect(filas.contactos).toHaveLength(67);
    expect(filas.contactos.find(f => f.persona_id === 'p-corregida')).toMatchObject({ ficha_envio: false, tiene_email: true });
  });

  test('llegan solo las filas con tarifa (66 de 6.504), en orden', async () => {
    const { cargarFilas } = await cargarModulo();
    const filas = await cargarFilas();
    expect(filas.contactos).toHaveLength(66);
    expect(filas.contactos.map(f => f.persona_id)).toEqual(conTarifa().map(f => f.persona_id));
    expect(filas.contactos.every(f => f.tarifa !== null)).toBe(true);
  });

  test('el progreso cuenta solo esas filas', async () => {
    const { cargarFilas } = await cargarModulo();
    const avisos = [];
    await cargarFilas({ alProgreso: (hecho, total, tabla) => avisos.push({ hecho, total, tabla }) });
    const total = suma - TAMANOS.despachos - TAMANOS.contactos + 66;
    expect(avisos.at(-1)).toMatchObject({ hecho: total, total });
  });
});

describe('leerTablas (S47): la relectura de los cambios en vivo', () => {
  const VIVO = ['campanas', 'campana_creadores', 'propuestas', 'responsables'];

  test('también pide el resto en paralelo: 2 idas y vueltas por tabla, completas y en orden', async () => {
    const { leerTablas } = await cargarModulo(crearBase({ ...TAMANOS, campanas: 2100 }));
    const r = await leerTablas(VIVO);
    expect(Object.keys(r).sort()).toEqual([...VIVO].sort());
    for (const t of VIVO) expect(r[t], t).toEqual(base.ordenadas(t));
    expect(idas('campanas')).toBe(2);
    expect(idas('campana_creadores')).toBe(2);
    expect(base.pedidos.filter(p => !VIVO.includes(p.tabla))).toEqual([]);
  });

  test('si una tabla falla, lanza y corta lo que seguía en vuelo de las otras', async () => {
    const b = crearBase();
    b.latencia = p => (p.tabla === 'campanas' ? 5 : LATENCIA);
    b.fallar = p => (p.tabla === 'campanas' ? { status: 500, cuerpo: { code: 'XX000', details: null, hint: null, message: 'falla de mentira' } } : null);
    const { leerTablas } = await cargarModulo(b);
    await expect(leerTablas(VIVO)).rejects.toMatchObject({ status: 500 });
    const falla = base.pedidos.find(p => p.status === 500);
    const enVuelo = base.pedidos.filter(p => p !== falla && p.salio < falla.respondio && p.termino > falla.respondio);
    expect(enVuelo.length).toBeGreaterThan(0);
    expect(enVuelo.every(p => p.abortado)).toBe(true);
  });
});

// S113 (CAR-4a): con mala señal la carga se rendía a los 15 s aunque los datos vinieran llegando ("El Radar no está
// respondiendo" con la carga casi lista). El tope pasa a ser 15 s SIN AVANZAR: se reinicia cada vez que termina un
// pedido de la carga. Con reloj falso: los pedidos de verdad (con su tope de 20 s cada uno) y la base de mentira, en
// segundos simulados.
describe('S113 (CAR-4a): la carga solo se rinde tras 15 s sin avanzar', () => {
  afterEach(() => { vi.useRealTimers(); });
  // Una tabla por pedido (todas chicas) salvo personas y cuentas (3 páginas): así cada pedido termina cuando dice
  // `cuando`, en segundos desde el arranque.
  const CHICAS = Object.fromEntries(Object.keys(TAMANOS).map(t => [t, 3]));
  const conReloj = async (b, cargar) => {
    vi.useFakeTimers();
    const { cargarFilas } = await cargarModulo(b);
    const r = cargarFilas(cargar).then(f => ({ filas: f }), e => ({ e }));
    await vi.advanceTimersByTimeAsync(60_000);
    return r;
  };

  test('una carga cuyos pedidos terminan cada 5 s durante 30 s no da error', async () => {
    const b = crearBase({ ...CHICAS, personas: 2500, cuentas: 2500 });
    const otras = Object.keys(CHICAS).filter(t => !['personas', 'cuentas'].includes(t));
    // las chicas terminan a los 5, 10 y 15 s; personas: la primera a los 15 s y las otras a los 20 y 25 s;
    // cuentas: la primera a los 15 s y las otras dos a los 30 s (ningún pedido pasa de 15 s: el tope de cada uno es 20)
    b.latencia = p => {
      if (p.tabla === 'personas') return p.desde === 0 ? 15_000 : p.desde < 1500 ? 5_000 : 10_000;
      if (p.tabla === 'cuentas') return 15_000;
      return 5_000 * (1 + (otras.indexOf(p.tabla) % 3));
    };
    const { filas, e } = await conReloj(b, { despachos: true });
    expect(e).toBeUndefined();
    expect(filas.personas).toHaveLength(2500);
    expect(filas.cuentas).toHaveLength(2500);
    expect(b.pedidos.some(p => p.abortado)).toBe(false);
  });

  test('una carga que no termina ningún pedido en 15 s se rinde con el error de tiempo, sin cambiar el mensaje', async () => {
    const b = crearBase(CHICAS);
    b.latencia = () => 16_000;
    const { e } = await conReloj(b);
    expect(e).toMatchObject({ name: 'ErrorCarga', tipo: 'tiempo', message: 'La base tardó más de 15 segundos en responder.' });
    expect(b.pedidos.every(p => p.abortado)).toBe(true);
  });

  test('avanza y después se queda quieta: se rinde 15 s después del último pedido que terminó', async () => {
    const b = crearBase({ ...CHICAS, personas: 2500 });
    // todo termina a los 5 s salvo las dos últimas páginas de personas, que no contestan nunca (antes del tope de 20 s)
    b.latencia = p => (p.tabla === 'personas' && p.desde > 0 ? 19_000 : 5_000);
    vi.useFakeTimers();
    const { cargarFilas } = await cargarModulo(b);
    let fin = null;
    const r = cargarFilas().then(() => null, x => x).finally(() => { fin = Date.now(); });
    const t0 = Date.now();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await r).toMatchObject({ tipo: 'tiempo' });
    expect(fin - t0).toBeGreaterThanOrEqual(20_000);
    expect(fin - t0).toBeLessThan(20_000 + 1000);
  });
});
