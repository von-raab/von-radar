// El adaptador de S18: las filas que trae la base → las mismas estructuras en memoria que usaban las
// vistas cuando los datos venían de src/datos/datos.json (`{meta, personas}`). Así las vistas casi no
// cambian: estado.js sigue armando P, M y B igual que antes.
//
// Es el camino inverso del importador (importador/mapeo.js): lo que allá se repartió en columnas y en
// `extra` acá se vuelve a juntar. Lo que el JSON traía calculado en `meta` y la base no guarda
// (eficiencia, universo, agregados de despachos, fuentes…) se calcula de las filas.
//
// Es una función pura: sin red, sin DOM y sin globales. Su test (adaptador.test.js) hace la vuelta
// completa con el fixture sintético del importador: JSON → filas (mapear) → adaptar → las mismas personas.
import { TRAMO_LBL, TRAMO_ORDEN } from '../calculo/personas.js';

/**
 * @typedef {{personas: any[], cuentas: any[], contactos: any[], campanas: any[], campana_creadores: any[],
 *   piezas: any[], despachos: any[], config_equipo: any[], propuestas?: any[], ediciones?: any[],
 *   responsables?: any[]}} Filas
 */

/* ---------- helpers ---------- */
// PostgREST entrega `numeric` como número, pero una columna puede venir como texto si cambia el tipo:
// se normaliza acá para que las vistas siempre reciban números.
const num = v => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
/** Solo las claves con valor (sin null ni undefined). @param {Record<string, any>} o */
const conValor = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));
const iniciales = u => (String(u || '').replace(/[^a-z0-9]/gi, '').slice(0, 2) || '?').toUpperCase();
/** @template T @param {T[]} filas @param {(f: T) => string} clave @returns {Map<string, T[]>} */
const agrupar = (filas, clave) => {
  const m = new Map();
  for (const f of filas || []) {
    const k = clave(f);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(f);
  }
  return m;
};
const suma = (lista, f) => lista.reduce((a, x) => a + (f(x) || 0), 0);
// [valor, cuántas] ordenado de más a menos (y por nombre si empatan), como venía en meta.despachos.
const contar = (lista, clave) => {
  const cuenta = new Map();
  lista.forEach(x => cuenta.set(clave(x), (cuenta.get(clave(x)) || 0) + 1));
  return [...cuenta.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
};

/* ---------- una cuenta, una participación, una pieza ---------- */
const cuentaDe = c => ({
  ...(c.extra || {}),
  red: c.red, u: c.usuario, link: c.link ?? null, seg: num(c.seg) ?? 0, er: num(c.er), tramo: c.tramo ?? null,
  // la fila de personas de esta cuenta: en un creador fundido no es la de la base (personaDeCuenta, revisión #3)
  persona_id: c.persona_id ?? null,
  // la audiencia que trajo la exportación: edades, países, ciudades y % de mujeres (solo lo que hay)
  ...(c.audiencia || {}),
});

const histDe = (f, camp) => {
  const x = f.extra || {};
  return {
    ...x,
    cid: camp.id,   // el id: dos campañas pueden llamarse igual (S38 busca a sus creadores por id)
    c: camp.nombre,
    cli: x.cli ?? camp.cliente ?? null,
    tipo: x.tipo ?? camp.tipo,
    desde: x.desde ?? camp.desde ?? null,
    act: f.activado ? 1 : 0,
    pub: num(f.piezas) ?? 0,
    imp: num(f.impresiones) ?? 0,
    emv: num(f.emv) ?? 0,
  };
};

export const piezaDe = t => ({
  ...(t.extra || {}),
  tipo: t.tipo ?? null, network: t.red ?? null, fecha: t.fecha ?? null, link: t.link ?? null,
  impresiones: num(t.impresiones), reach: num(t.alcance), likes: num(t.likes), comentarios: num(t.comentarios),
  shares: num(t.compartidos), er: num(t.er), emv_clp: num(t.emv),
  cid: t.campana_id ?? null,   // S58: la campaña de la pieza (el panel de Clientes la suma a su cliente)
});

const campanaDe = c => ({
  ...(c.extra || {}),
  id: c.id, nombre: c.nombre, tipo: c.tipo, cliente: c.cliente ?? null, desde: c.desde ?? null, hasta: c.hasta ?? null,
  redes: c.redes ?? null, influencers: num(c.influencers), perfiles: num(c.perfiles), activos: num(c.activos),
  piezas: num(c.piezas), impresiones: num(c.impresiones), emv: num(c.emv), archivo: c.archivo ?? null,
  carga: c.carga ?? null,
  // S68: la versión (para editar y archivar con la leída) y si está archivada
  version: c.version ?? undefined, archivada_en: c.archivada_en ?? null,
});

/**
 * Una fila de `campanas` con la forma de las campañas armadas en el Radar (la de `trabajo.campanas`): con su versión
 * y su firma. S68 la usa también para dejar en memoria la campaña recién editada o archivada.
 * @param {any} c
 */
export const campanaDeFila = c => ({
  ...campanaDe(c), version: c.version ?? 1, updated_at: c.updated_at ?? null,
  created_by: c.created_by ?? null, updated_by: c.updated_by ?? null,
});

/* ---------- despachos ---------- */
const despachosDe = filas => {
  const lista = (filas || []).map(d => {
    // `extra.fila` es la clave del importador (la posición en su planilla): las vistas no la usan.
    const x = { ...(d.extra || {}) };
    delete x.fila;
    return {
      ...x,
      archivo: d.archivo ?? null, hoja: d.hoja ?? null, lote: d.lote ?? null, nombre: d.nombre ?? null,
      rut: d.rut ?? null, telefono: d.telefono ?? null, comuna: d.comuna ?? null, producto: d.producto ?? null,
      bultos: num(d.bultos),
      // Con qué persona se cruzó. Lo que cargó el importador trae su metaid o su handle; lo que se cruzó en la
      // base (persona_id) sin ninguno de los dos se muestra como cruzado igual.
      metaid: x.metaid ?? (d.persona_id && !x.handle ? d.persona_id : null),
      handle: x.handle ?? null,
      persona_id: d.persona_id ?? null,
    };
  });
  return {
    filas: lista,
    n: lista.length,
    bultos: suma(lista, f => f.bultos),
    cruzados: lista.filter(f => f.persona_id || f.metaid || f.handle).length,
    rut_malos: lista.filter(f => f.rut && (f.rut_ok === 0 || f.rut_ok === false)).length,
    por_comuna: contar(lista.filter(f => f.comuna), f => f.comuna),
    por_planilla: contar(lista, f => f.hoja),
    por_producto: contar(lista.filter(f => f.producto), f => f.producto),
    archivos: [...new Set(lista.map(f => f.archivo).filter(Boolean))],
  };
};

/* ---------- el trabajo del equipo (S19) ---------- */
// Lo que antes vivía en el almacenamiento de cada navegador, ahora leído de la base con la forma que usan
// las vistas: las ediciones vigentes por persona (la última de cada campo; un valor null es "lo borró"),
// quién tocó cada plantilla por última vez, la personalidad, la audiencia manual por cuenta
// (`<persona>|<red>`), las campañas armadas en el Radar, las propuestas de scouting con su versión y, desde S81,
// los responsables de cada una.
const trabajoDe = filas => {
  const ediciones = {}, firmas = {};
  [...(filas.ediciones || [])].sort((a, b) => a.id - b.id).forEach(e => {
    const actual = ediciones[e.persona_id] || (ediciones[e.persona_id] = {});
    if (e.valor === null || e.valor === undefined) delete actual[e.campo];
    else actual[e.campo] = e.valor;
    firmas[e.persona_id] = { autor: e.autor ?? null, fecha: e.creado };
  });
  Object.keys(ediciones).forEach(id => { if (!Object.keys(ediciones[id]).length) delete ediciones[id]; });
  const pers = {};
  (filas.personas || []).forEach(f => { if (Array.isArray(f.personalidad) && f.personalidad.length) pers[f.id] = f.personalidad; });
  const aud = {};
  (filas.cuentas || []).forEach(c => {
    if (c.audiencia_manual && Object.keys(c.audiencia_manual).length) aud[c.persona_id + '|' + c.red] = c.audiencia_manual;
  });
  const campanas = (filas.campanas || []).filter(c => c.origen === 'radar').map(campanaDeFila);
  const propuestas = (filas.propuestas || []).map(x => ({ ...x }));
  // S81: quién está a cargo de cada campaña y propuesta (calculo/responsables.js las lee).
  const responsables = (filas.responsables || []).map(x => ({ ...x }));
  return { ediciones, firmas, pers, aud, campanas, propuestas, responsables };
};

/**
 * Las filas de la base → `{meta, personas}` con la forma del JSON de antes.
 * @param {Filas} filas
 * Desde S19 trae también `trabajo`: lo que el equipo guarda en la base (ver trabajoDe).
 * @returns {{meta: any, personas: any[], trabajo: ReturnType<typeof trabajoDe>, config: ReturnType<typeof configDe>}}
 */
export const adaptar = filas => {
  // Las campañas armadas en el Radar van en `trabajo`, no entre las cargadas (meta.campanas). Igual
  // cuentan para la historia de cada persona y para las fuentes: ahí van todas.
  const todas = (filas.campanas || []).map(campanaDe);
  const campanas = todas.filter((c, i) => filas.campanas[i].origen !== 'radar');
  const campPorId = new Map(todas.map(c => [c.id, c]));
  const cuentasPor = agrupar(filas.cuentas, c => c.persona_id);
  const contactoPor = new Map((filas.contactos || []).map(k => [k.persona_id, k]));
  const histPor = agrupar((filas.campana_creadores || []).filter(f => campPorId.has(f.campana_id)), f => f.persona_id);
  const piezasPor = agrupar(filas.piezas, t => t.persona_id);

  // Hasta S19 el editor guardaba la foto como data URL en las ediciones: se sigue mostrando hasta que
  // alguien la cambie (la importación de S21 las sube a Storage).
  const fotoLegada = trabajoDe(filas).ediciones;
  const personas = (filas.personas || []).map(f => {
    const p = { ...(f.extra || {}) };
    p.id = f.id;
    p.u = f.usuario;
    p.nom = f.nombre ?? null;
    p.seg = num(f.seg) ?? 0;
    p.tramo = f.tramo ?? null;
    // Como en el JSON: sin ER la clave no está, y la comuna solo está si hay una.
    const er = num(f.er);
    if (er !== null) p.er = er;
    if (f.comuna !== null && f.comuna !== undefined) p.comuna = f.comuna;
    p.cuentas = (cuentasPor.get(f.id) || []).map(cuentaDe);
    if (f.origen === 'manual') p.manual = 1;
    // La foto: la ruta en Storage (`personas/<id>.webp`); ui/fotos.js pide su URL firmada.
    const legada = fotoLegada[f.id]?.foto;
    if (f.foto) p.foto = f.foto;
    else if (typeof legada === 'string' && legada.startsWith('data:')) p.foto = legada;
    else delete p.foto;
    if (!p.ini) p.ini = iniciales(f.usuario);
    if (!Array.isArray(p.redes)) p.redes = [...new Set(p.cuentas.map(c => c.red))];
    if (!p.tramo_lbl) p.tramo_lbl = String(TRAMO_LBL[p.tramo] || p.tramo || '').toUpperCase();
    // Todas las personas traen `contacto` (las vistas lo dan por hecho), aunque esté vacío.
    const k = contactoPor.get(f.id);
    p.contacto = {
      ...(k?.extra || {}),
      ...conValor({ rut: k?.rut, telefono: k?.telefono, direccion: k?.direccion, email: k?.email, tarifa: num(k?.tarifa) }),
    };
    if (f.nicho !== null && f.nicho !== undefined) p.contacto.nicho = f.nicho;
    const hist = (histPor.get(f.id) || []).map(h => histDe(h, campPorId.get(h.campana_id)));
    if (hist.length) p.hist = hist;
    const piezas = (piezasPor.get(f.id) || []).map(piezaDe);
    if (piezas.length) p.top_posts = piezas;
    return p;
  });
  const personaPor = new Map(personas.map(p => [p.id, p]));

  /* ---------- lo que el JSON traía calculado en meta ---------- */
  const bench = (filas.config_equipo || [])[0]?.bench || {};
  const base = todas.find(c => c.nombre === bench.campana_base) || todas.find(c => c.id === bench.campana_base);

  // Eficiencia por tramo en la campaña base: invitados, cuántos publicaron, piezas, impresiones y EMV.
  const enBase = base ? (filas.campana_creadores || []).filter(f => f.campana_id === base.id) : [];
  const porTramo = agrupar(enBase, f => personaPor.get(f.persona_id)?.tramo || '');
  const eficiencia = TRAMO_ORDEN.filter(t => porTramo.has(t)).map(tramo => {
    const l = porTramo.get(tramo);
    return {
      tramo, invitados: l.length, publicaron: l.filter(f => f.publico).length,
      piezas: suma(l, f => num(f.piezas)), impresiones: suma(l, f => num(f.impresiones)), emv: suma(l, f => num(f.emv)),
      seguidores: suma(l, f => personaPor.get(f.persona_id)?.seg),
    };
  });

  // Cada pieza medida, con los seguidores de la cuenta que la publicó (Estadística la usa como universo).
  const cuentaDeLaPieza = (p, red) => (p?.cuentas || []).find(c => c.red === red);
  const universo = (filas.piezas || []).filter(t => num(t.impresiones) !== null).map(t => {
    const p = personaPor.get(t.persona_id);
    const c = cuentaDeLaPieza(p, t.red);
    return { red: t.red, quien: c?.u || p?.u || '', followers: c?.seg || p?.seg || 0,
      impresiones: num(t.impresiones), emv_clp: num(t.emv), er: num(t.er), tipo: t.tipo ?? null, fecha: t.fecha ?? null };
  });
  const porRed = agrupar(universo, x => x.red);
  const eficiencia_red = [...porRed.entries()].map(([red, l]) => ({
    red, piezas: l.length, impresiones: suma(l, x => x.impresiones), emv: suma(l, x => x.emv_clp),
    seguidores: suma(l, x => x.followers),
  }));

  const enCampanas = (filas.campana_creadores || []).filter(f => campPorId.get(f.campana_id)?.tipo === 'campana');
  const sin_publicar = new Set(enCampanas.filter(f => !f.publico).map(f => f.persona_id)).size;

  const despachos = despachosDe(filas.despachos);
  const fuentes = [
    ...todas.filter(c => c.archivo).map(c => ({
      archivo: c.archivo,
      tipo: c.tipo === 'pool_scouting' ? 'Export Lefty · pool de scouting' : 'Export Lefty · campaña',
      fecha_carga: c.carga || '' })),
    ...despachos.archivos.map(a => ({ archivo: a, tipo: 'Planilla de despacho', fecha_carga: '' })),
  ];

  // "Última carga": lo más nuevo que hay en la base (una persona actualizada o una campaña cargada).
  const fechas = [
    ...(filas.personas || []).map(f => String(f.updated_at || '').slice(0, 10)),
    ...todas.map(c => String(c.carga || '').slice(0, 10)),
  ].filter(Boolean).sort();

  const meta = {
    generado: fechas.length ? fechas[fechas.length - 1] : '',
    capturas: 1,
    historia: false,
    bench,
    campanas,
    eficiencia,
    eficiencia_red,
    universo,
    sin_publicar,
    fuentes,
    despachos,
  };
  return { meta, personas, trabajo: trabajoDe(filas), config: configDe((filas.config_equipo || [])[0]) };
};

// La configuración del equipo (S20): valores, fórmulas, noticias y la lista descriptiva del equipo, con la versión
// leída (guardar exige esa versión). Lo que no tiene la forma esperada queda vacío.
const objeto = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const lista = v => (Array.isArray(v) ? v : []);
const configDe = fila => ({
  cfg: objeto(fila?.cfg), formulas: objeto(fila?.formulas), noticias: lista(fila?.noticias), equipo: lista(fila?.equipo),
  version: fila?.version ?? null,
});
