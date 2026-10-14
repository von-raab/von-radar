// Mapeo del JSON actual (src/datos/datos.json) a las filas de las tablas de Supabase (S16).
//
// Es una función pura: no toca la red ni el disco, y no imprime nada. Recibe `{meta, personas}` con la
// forma del JSON real y devuelve las filas listas para escribir, tabla por tabla.
//
// Reglas (docs/supabase.md, "Importador"):
//   · Las personas salen igual que en la app: las plantillas de un mismo usuario se juntan con
//     fundirPersonas (calculo/personas.js) antes de repartir nada. Así la base queda con las mismas
//     6.504 personas que muestra el Radar, y no con las 6.513 plantillas del JSON.
//   · Lo que tiene columna propia va a su columna; lo demás va entero a `extra` (jsonb), sin perder nada.
//   · El ER ya viene en fracción en el JSON (0,05 = 5 %) y se guarda tal cual.
//   · Cada fila lleva TODAS las columnas que escribe el importador, siempre las mismas: un upsert en lote
//     de PostgREST pone en null las que falten. Las columnas del equipo (personas.personalidad, personas.foto,
//     cuentas.audiencia_manual, piezas.campana_id, despachos.fecha…) no aparecen: el importador no las toca.
import { fundirPersonas, normU0 } from '../src/calculo/personas.js';
import { ErrorImportador } from './errores.js';

/* ---------- helpers de tipos ---------- */
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const entero = v => (num(v) === null ? null : Math.round(v));
const texto = v => (v === undefined || v === null ? null : String(v));
const fecha = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/**
 * Deja un valor listo para una columna jsonb: sin `undefined` ni números que JSON no puede escribir.
 * @param {any} v
 * @returns {any} undefined solo si `v` era undefined
 */
export const limpiar = v => {
  if (v === undefined || v === null) return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (Array.isArray(v)) return v.map(x => { const l = limpiar(x); return l === undefined ? null : l; });
  if (typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) { const l = limpiar(x); if (l !== undefined) o[k] = l; }
    return o;
  }
  return v;
};
/** Lo que queda de un objeto sin las claves que ya tienen columna. @param {object} obj @param {Set<string>} columnas */
const resto = (obj, columnas) => limpiar(Object.fromEntries(Object.entries(obj || {}).filter(([k]) => !columnas.has(k))));

/* ---------- agrupar: lo mismo que hace main.js al armar P ---------- */
/**
 * Junta las plantillas de un mismo usuario con fundirPersonas, en el orden de la primera aparición.
 * Es el mismo agrupamiento que hace `P` en main.js (por normU0 del usuario, o por '#'+id si no tiene).
 * @param {any[]} plantillas `personas` del JSON
 * @returns {any[]} las personas, una por usuario
 */
export const agruparPersonas = plantillas => {
  const grupos = new Map();
  for (const p of plantillas) {
    const clave = normU0(p.u) || ('#' + p.id);
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(p);
  }
  return [...grupos.values()].map(g => (g.length === 1 ? g[0] : fundirPersonas(g)));
};

/* ---------- una persona → sus filas ---------- */
const NO_VA_A_EXTRA_PERSONA = new Set(['id', 'u', 'nom', 'seg', 'er', 'comuna', 'tramo', 'cuentas', 'contacto', 'hist', 'top_posts']);

/** @param {any} p persona ya fundida */
export const filaPersona = p => ({
  id: String(p.id),
  usuario: texto(p.u) ?? '',
  usuario_norm: normU0(p.u),
  nombre: texto(p.nom),
  tramo: texto(p.tramo),
  seg: entero(p.seg) ?? 0,
  er: num(p.er),
  comuna: texto(p.comuna),
  nicho: texto(p.contacto?.nicho),
  origen: 'import',
  extra: resto(p, NO_VA_A_EXTRA_PERSONA),
});

const NO_VA_A_EXTRA_CUENTA = new Set(['red', 'u', 'link', 'seg', 'er', 'tramo', 'edades', 'paises', 'ciudades', 'muj']);
/** La audiencia que trae la exportación: edades, países, ciudades y % de mujeres, solo lo que hay. */
const audienciaDe = c => {
  const a = {};
  for (const k of ['edades', 'paises', 'ciudades', 'muj']) if (c[k] !== undefined && c[k] !== null) a[k] = limpiar(c[k]);
  return a;
};
/** @param {any} p persona ya fundida */
export const filasCuentas = p => (p.cuentas || []).map(c => ({
  persona_id: String(p.id),
  red: String(c.red),
  usuario: texto(c.u) ?? '',
  usuario_norm: normU0(c.u),
  link: texto(c.link),
  seg: entero(c.seg) ?? 0,
  er: num(c.er),
  tramo: texto(c.tramo),
  audiencia: audienciaDe(c),
  extra: resto(c, NO_VA_A_EXTRA_CUENTA),
}));

const COLUMNAS_CONTACTO = new Set(['rut', 'telefono', 'direccion', 'email', 'tarifa']);
/** Una fila por persona con `contacto`. Son datos personales: tabla aparte, solo para miembros (RLS). */
export const filaContacto = p => {
  const c = p.contacto;
  if (!c || typeof c !== 'object' || !Object.keys(c).length) return null;
  return {
    persona_id: String(p.id),
    rut: texto(c.rut),
    telefono: texto(c.telefono),
    direccion: texto(c.direccion),
    email: texto(c.email),
    tarifa: num(c.tarifa),
    extra: resto(c, COLUMNAS_CONTACTO),
  };
};

/* ---------- campañas y lo que cada persona hizo en ellas ---------- */
const COLUMNAS_CAMPANA = new Set(['id', 'nombre', 'tipo', 'cliente', 'desde', 'hasta', 'redes', 'influencers',
  'perfiles', 'activos', 'piezas', 'impresiones', 'emv', 'archivo', 'carga']);
export const filaCampana = c => ({
  id: String(c.id),
  nombre: String(c.nombre),
  tipo: texto(c.tipo) ?? 'campana',
  cliente: texto(c.cliente),
  desde: fecha(c.desde),
  hasta: fecha(c.hasta),
  redes: texto(c.redes),
  origen: 'import',
  influencers: entero(c.influencers),
  perfiles: entero(c.perfiles),
  activos: entero(c.activos),
  piezas: entero(c.piezas),
  impresiones: num(c.impresiones),
  emv: num(c.emv),
  archivo: texto(c.archivo),
  carga: fecha(c.carga),
  extra: resto(c, COLUMNAS_CAMPANA),
});

const COLUMNAS_HIST = new Set(['c', 'act', 'pub', 'imp', 'emv']);
/**
 * `hist` (lo que la persona hizo en cada campaña) → campana_creadores. `act` es "publicó"; `pub`, cuántas
 * piezas publicó.
 * @param {any} p persona ya fundida
 * @param {Map<string, string>} campanaPorNombre nombre de la campaña → su id
 * @param {{sinCampana: number}} faltas se suma acá lo que apunta a una campaña que no está en meta.campanas
 */
export const filasHist = (p, campanaPorNombre, faltas) => (p.hist || []).flatMap(h => {
  const campana = campanaPorNombre.get(h.c);
  if (campana === undefined) { faltas.sinCampana += 1; return []; }
  const piezas = entero(h.pub);
  return [{
    campana_id: campana,
    persona_id: String(p.id),
    piezas,
    activado: Boolean(h.act),
    publico: (piezas ?? 0) > 0,
    impresiones: num(h.imp),
    emv: num(h.emv),
    extra: resto(h, COLUMNAS_HIST),
  }];
});

/* ---------- piezas (top_posts) ---------- */
const COLUMNAS_PIEZA = new Set(['network', 'tipo', 'fecha', 'link', 'impresiones', 'reach', 'likes', 'comentarios',
  'shares', 'er', 'emv_clp']);
/**
 * `top_posts` → piezas. La clave es (persona, link): una pieza sin link no se puede cargar de forma idempotente y
 * una repetida se carga una vez. Las dos se cuentan en `avisos`. `campana_id` no se escribe: el JSON no sabe de
 * qué campaña es cada pieza.
 */
export const filasPiezas = (p, avisos) => {
  const vistos = new Set();
  const filas = [];
  for (const t of p.top_posts || []) {
    const link = texto(t.link);
    if (!link) { avisos.piezas_sin_link += 1; continue; }
    if (vistos.has(link)) { avisos.piezas_repetidas += 1; continue; }
    vistos.add(link);
    filas.push({
      persona_id: String(p.id),
      red: texto(t.network),
      tipo: texto(t.tipo),
      fecha: fecha(t.fecha),
      link,
      impresiones: num(t.impresiones),
      alcance: num(t.reach),
      likes: num(t.likes),
      comentarios: num(t.comentarios),
      compartidos: num(t.shares),
      er: num(t.er),
      emv: num(t.emv_clp),
      extra: resto(t, COLUMNAS_PIEZA),
    });
  }
  return filas;
};

/* ---------- despachos ---------- */
const COLUMNAS_DESPACHO = new Set(['archivo', 'hoja', 'lote', 'nombre', 'rut', 'telefono', 'comuna', 'producto', 'bultos']);
/**
 * `meta.despachos.filas` → despachos. La tabla no tiene clave natural, así que la fila lleva la suya en
 * `extra.fila`: su posición dentro de su planilla (archivo + hoja), contando desde 1. Esa clave también marca
 * las filas que cargó el importador. Cada fila se cruza con su persona por `metaid` (el id de cualquiera de las
 * plantillas que se fundieron) o, si no, por `handle`.
 * @param {any[]} filas
 * @param {any[]} personas ya fundidas
 */
export const filasDespachos = (filas, personas) => {
  const porId = new Map();
  const porUsuario = new Map();
  for (const p of personas) {
    porId.set(String(p.id), String(p.id));
    for (const x of p.ids || []) porId.set(String(x), String(p.id));
    porUsuario.set(normU0(p.u), String(p.id));
  }
  const contador = new Map();
  return (filas || []).map(f => {
    const planilla = `${f.archivo ?? ''}\u001f${f.hoja ?? ''}`;
    const fila = (contador.get(planilla) || 0) + 1;
    contador.set(planilla, fila);
    const persona = (f.metaid != null && porId.get(String(f.metaid))) || (f.handle ? porUsuario.get(normU0(f.handle)) : undefined);
    return {
      persona_id: persona ?? null,
      archivo: texto(f.archivo),
      hoja: texto(f.hoja),
      lote: texto(f.lote),
      nombre: texto(f.nombre),
      rut: texto(f.rut),
      telefono: texto(f.telefono),
      comuna: texto(f.comuna),
      producto: texto(f.producto),
      bultos: num(f.bultos),
      extra: { fila, ...resto(f, COLUMNAS_DESPACHO) },
    };
  });
};

/* ---------- todo junto ---------- */
/**
 * @typedef {{personas: any[], cuentas: any[], contactos: any[], campanas: any[], campana_creadores: any[],
 *   piezas: any[], despachos: any[], config_equipo: any[]}} Tablas
 */
/**
 * El JSON actual → filas por tabla.
 * @param {{meta?: any, personas: any[]}} datos
 * @returns {{tablas: Tablas, avisos: {piezas_sin_link: number, piezas_repetidas: number}, plantillas: number}}
 * @throws {ErrorImportador} si los datos no se pueden cargar sin perder información (con conteos, nunca con datos)
 */
export const mapear = datos => {
  const meta = datos.meta || {};
  const plantillas = datos.personas || [];
  const personas = agruparPersonas(plantillas);
  const avisos = { piezas_sin_link: 0, piezas_repetidas: 0 };
  const faltas = { sinCampana: 0 };

  const campanas = (meta.campanas || []).map(filaCampana);
  const campanaPorNombre = new Map(campanas.map(c => [c.nombre, c.id]));

  /** @type {Tablas} */
  const tablas = {
    personas: personas.map(filaPersona),
    cuentas: personas.flatMap(filasCuentas),
    contactos: personas.map(filaContacto).filter(Boolean),
    campanas,
    campana_creadores: personas.flatMap(p => filasHist(p, campanaPorNombre, faltas)),
    piezas: personas.flatMap(p => filasPiezas(p, avisos)),
    despachos: filasDespachos(meta.despachos?.filas, personas),
    config_equipo: meta.bench && typeof meta.bench === 'object' ? [{ id: true, bench: limpiar(meta.bench) }] : [],
  };

  // Lo que no se puede cargar sin perder o pisar datos: se avisa con conteos, sin mostrar filas.
  const problemas = [];
  const repetidos = (filas, clave) => filas.length - new Set(filas.map(clave)).size;
  const idsRepetidos = repetidos(tablas.personas, f => f.id);
  if (idsRepetidos) problemas.push(`${idsRepetidos} personas comparten id (el id es la clave de personas)`);
  const cuentasRepetidas = repetidos(tablas.cuentas, f => `${f.red}\u001f${f.usuario_norm}`);
  if (cuentasRepetidas) problemas.push(`${cuentasRepetidas} cuentas repetidas entre personas distintas (la clave es red + usuario)`);
  const cuentasSinUsuario = tablas.cuentas.filter(f => !f.usuario_norm).length;
  if (cuentasSinUsuario) problemas.push(`${cuentasSinUsuario} cuentas sin usuario (la clave es red + usuario)`);
  const campanasRepetidas = repetidos(campanas, f => f.id) + repetidos(campanas, f => f.nombre);
  if (campanasRepetidas) problemas.push(`${campanasRepetidas} campañas repetidas en meta.campanas (por id o por nombre)`);
  if (faltas.sinCampana) problemas.push(`${faltas.sinCampana} filas de hist apuntan a una campaña que no está en meta.campanas`);
  if (problemas.length) throw new ErrorImportador(`El JSON no se puede cargar sin perder datos: ${problemas.join('; ')}.`);

  return { tablas, avisos, plantillas: plantillas.length };
};
