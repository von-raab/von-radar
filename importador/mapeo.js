// Mapeo del JSON actual (src/datos/datos.json) a las filas de las tablas de Supabase (S16).
//
// Es una función pura: no toca la red ni el disco, y no imprime nada. Recibe `{meta, personas}` con la
// forma del JSON real y devuelve las filas listas para escribir, tabla por tabla.
//
// Reglas (docs/supabase.md, "Importador"):
//   · Las personas salen igual que en la app: las plantillas de un mismo usuario se juntan con
//     agruparPersonas (calculo/personas.js, con fundirPersonas) antes de repartir nada. Así la base queda con las mismas
//     6.504 personas que muestra el Radar, y no con las 6.513 plantillas del JSON.
//   · Lo que tiene columna propia va a su columna; lo demás va entero a `extra` (jsonb), sin perder nada.
//   · El ER ya viene en fracción en el JSON (0,05 = 5 %) y se guarda tal cual.
//   · Cada fila lleva TODAS las columnas que escribe el importador, siempre las mismas: un upsert en lote
//     de PostgREST pone en null las que falten. Las columnas del equipo (personas.personalidad, personas.foto,
//     cuentas.audiencia_manual, piezas.campana_id, despachos.fecha…) no aparecen: el importador no las toca.
import { agruparPersonas, normU0 } from '../src/calculo/personas.js';
import { textoDe } from '../src/calculo/cruce.js';
import { ErrorImportador } from './errores.js';
import { revisar, textoBloqueos, fechaRara } from './revision.js';

// La función vive en calculo/personas.js (la misma que arma `P` en el Radar); se reexporta acá
// porque los tests del importador la piden por este módulo.
export { agruparPersonas };

/* ---------- helpers de tipos ---------- */
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const entero = v => (num(v) === null ? null : Math.round(v));
const texto = v => (v === undefined || v === null ? null : String(v));
/** AAAA-MM-DD o null. BUG-8: una fecha que no existe (2026-02-30) también es null; la revisión la cuenta. */
const fecha = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && !fechaRara(v) ? v.slice(0, 10) : null);
/** BUG-3: un texto vacío o solo espacios es "la fuente no lo trae". */
const lleno = v => { const t = texto(v); return t !== null && t.trim() !== '' ? t : null; };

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
/**
 * Una fila por persona con `contacto`. Son datos personales: tabla aparte, solo para miembros (RLS).
 * BUG-3: rut, teléfono, dirección, email y tarifa van solo si la fuente los trae. Lo que viene vacío no se manda, así
 * que reimportar no deja en null lo que ya está en la base (tablas.js, `siLasTrae`; plan.js no lo compara).
 */
export const filaContacto = p => {
  const c = p.contacto;
  if (!c || typeof c !== 'object' || !Object.keys(c).length) return null;
  const valores = { rut: lleno(c.rut), telefono: lleno(c.telefono), direccion: lleno(c.direccion), email: lleno(c.email),
    tarifa: num(c.tarifa) };
  return {
    persona_id: String(p.id),
    ...Object.fromEntries(Object.entries(valores).filter(([, v]) => v !== null)),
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
const conTexto = (extra, texto) => (texto ? { ...extra, texto } : extra);
const COLUMNAS_PIEZA = new Set(['network', 'tipo', 'fecha', 'link', 'impresiones', 'reach', 'likes', 'comentarios',
  'shares', 'er', 'emv_clp']);
/**
 * `top_posts` → piezas. La clave es (persona, link): una pieza sin link no se puede cargar de forma idempotente y
 * una repetida se carga una vez. Las dos se cuentan en `avisos`. `campana_id` no se escribe: el JSON no sabe de
 * qué campaña es cada pieza.
 * S94: `extra.texto` = lo que el cruce necesita del texto del post (calculo/cruce.js, textoDe): hashtags, menciones y
 * si el caption declara la publicidad. El caption no entra a `texto`; sin nada que leer, no hay `texto`.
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
      extra: conTexto(resto(t, COLUMNAS_PIEZA), textoDe(t)),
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

/* ---------- el id de una persona fundida, estable entre exports ---------- */
/**
 * Hasta S108 fundirPersonas tomaba como base la plantilla con más seguidores y su id pasaba a ser personas.id; desde
 * S108 (C3) la base es estable (la de menor id), pero las personas ya cargadas siguen con el id de la regla de antes.
 * Si la fusión diera otro id que el de la base, sus cuentas ya están ahí con el anterior: la carga contaría choques y
 * se detendría (o, sin esa barrera, dejaría una persona huérfana).
 *
 * Por eso el id se resuelve una vez por persona, ANTES de repartir filas, contra lo que ya está en la base. De los
 * `p.ids` de cada persona se miran los que ya son personas con origen 'import' (una persona manual nunca se adopta:
 * esa barrera es de tablas.js):
 *   · ninguno       → queda el id de la base de la fusión (una persona nueva, o la de siempre);
 *   · exactamente 1 → ese es el id de la persona;
 *   · más de uno    → el que ya es dueño de las cuentas de la persona. Si las cuentas están repartidas entre
 *                     varios, no se elige ninguno: se deja el id de la fusión (las cuentas siguen contando como
 *                     choque) y se suma a `repartidas`, para avisar. Nunca se elige uno en silencio.
 * Función pura: devuelve copias de las personas que cambian de id y no toca las que recibe.
 * @param {any[]} personas ya fundidas (agruparPersonas)
 * @param {{personas?: any[], cuentas?: any[]}} existentes filas de la base (personas con id y origen; cuentas con
 *   persona_id, red, usuario_norm y extra)
 * @returns {{personas: any[], adoptadas: number, repartidas: number}}
 */
export const idsEstables = (personas, existentes = {}) => {
  const importadas = new Set((existentes.personas || []).filter(e => e.origen === 'import').map(e => String(e.id)));
  // El dueño de cada cuenta de la base, por su clave (red + usuario) y por los handles anteriores (alias.js).
  const duenoDe = new Map();
  for (const c of existentes.cuentas || []) {
    duenoDe.set(`${c.red}\u001f${c.usuario_norm}`, String(c.persona_id));
    for (const a of Array.isArray(c.extra?.alias) ? c.extra.alias : []) {
      const k = `${c.red}\u001f${a}`;
      if (!duenoDe.has(k)) duenoDe.set(k, String(c.persona_id));
    }
  }
  let adoptadas = 0, repartidas = 0;
  const salida = personas.map(p => {
    const actual = String(p.id);
    const candidatos = [...new Set((p.ids || [p.id]).map(String))].filter(id => importadas.has(id));
    let elegido = actual;
    if (candidatos.length === 1) elegido = candidatos[0];
    else if (candidatos.length > 1) {
      const duenos = new Set((p.cuentas || []).map(c => duenoDe.get(`${c.red}\u001f${normU0(c.u)}`))
        .filter(d => d !== undefined && candidatos.includes(d)));
      if (duenos.size === 1) elegido = [...duenos][0];
      else if (duenos.size > 1) repartidas += 1;
    }
    if (elegido === actual) return p;
    adoptadas += 1;
    return { ...p, id: elegido };
  });
  return { personas: salida, adoptadas, repartidas };
};

/* ---------- todo junto ---------- */
/**
 * @typedef {{personas: any[], cuentas: any[], contactos: any[], campanas: any[], campana_creadores: any[],
 *   piezas: any[], despachos: any[], config_equipo: any[]}} Tablas
 */
/**
 * El JSON actual → filas por tabla.
 * @param {{meta?: any, personas: any[]}} datos
 * @param {{existentes?: {personas?: any[], cuentas?: any[]}}} [opciones] lo que ya está en la base: con eso, el id de
 *   cada persona fundida se mantiene entre exports (idsEstables). Sin eso, el id es el de la base de la fusión.
 * @returns {{tablas: Tablas, avisos: {piezas_sin_link: number, piezas_repetidas: number, er_100: number,
 *   seguidores_0: number, numeros_texto: number, fechas_raras: number}, plantillas: number,
 *   fusion: {adoptadas: number, repartidas: number}}}
 * @throws {ErrorImportador} si falta lo esencial (revision.js) o los datos no se pueden cargar sin perder información
 *   (con conteos, nunca con datos)
 */
export const mapear = (datos, { existentes } = {}) => {
  // La revisión previa (revision.js): sin lo esencial (id y usuario de cada persona, red de cada cuenta) se detiene
  // antes de fundir nada; lo que está raro pero se puede cargar sale como aviso, con conteos.
  const revision = revisar(datos);
  const bloqueo = textoBloqueos(revision.bloqueos);
  if (bloqueo) throw new ErrorImportador(bloqueo);

  const meta = datos.meta || {};
  const plantillas = datos.personas || [];
  const { personas, adoptadas, repartidas } = idsEstables(agruparPersonas(plantillas), existentes);
  const avisos = { piezas_sin_link: 0, piezas_repetidas: 0, ...revision.avisos };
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

  return { tablas, avisos, plantillas: plantillas.length, fusion: { adoptadas, repartidas } };
};
