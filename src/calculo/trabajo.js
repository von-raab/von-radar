// "Importar mis datos" (S19): el JSON que sacó "Exportar mis datos" (S11) → lo que hay que guardar en
// Supabase. Lógica pura: no lee la base ni la página. Recibe el texto del archivo y lo que ya existe, y
// devuelve qué entra, qué está repetido y qué no tiene a quién aplicarse. Quien guarda es vistas/mas.js,
// con las funciones de datos/trabajo.js.
import { normU0 } from './personas.js';

const FORMATO = 'radar-datos-locales';
const VERSION = 1;

/**
 * @typedef {{ediciones: Record<string, Record<string, any>>, altas: any[], campanas: any[], propuestas: any[],
 *   pers: Record<string, string[]>, aud: Record<string, Record<string, any>>}} Trabajo
 * @typedef {{ediciones: Record<string, Record<string, any>>, ids: Record<string, string>, personaIds: Set<string>,
 *   usuarios: Set<string>, campanas: Set<string>, propuestas: {brief: any, seleccion: string[]}[],
 *   pers: Record<string, string[]>, aud: Record<string, Record<string, any>>}} Existente
 */

/* ---------- comparar sin importar el orden de las claves ---------- */
const canonico = v => Array.isArray(v) ? v.map(canonico)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonico(v[k])]))
  : v;
const igual = (a, b) => JSON.stringify(canonico(a)) === JSON.stringify(canonico(b));
/**
 * Dos briefs (o dos valores cualquiera) son el mismo aunque sus claves vengan en otro orden.
 * @param {any} a @param {any} b
 */
export const mismoBrief = igual;

/* ---------- la regla de radar_er_v2 ---------- */
// Hasta S3 el engagement del alta y del editor se guardaba como número ("0.05" se veía como 5 %). La
// regla vieja (vistas/alta-editor.js, hasta S18) lo reescribía una sola vez como el % que el equipo veía.
// Solo se toca lo que tiene la forma del campo numérico viejo: dígitos con punto y, a lo más, notación
// científica. Lo que trae coma o %, lo vacío y lo que no es un número queda igual.
const aPct = t => {
  const s = String(t).trim();
  if (!/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return t;
  const v = parseFloat(s);
  return isFinite(v) ? String(+(v <= 1 ? v * 100 : v).toPrecision(12)) : t;
};

/**
 * Aplica la regla de migración del engagement a las altas y a las ediciones. Devuelve una copia.
 * @template {{altas?: any[], ediciones?: Record<string, any>}} T
 * @param {T} t
 * @returns {T}
 */
export const migrarErV2 = t => ({
  ...t,
  altas: (t.altas || []).map(m => (m && m.er ? { ...m, er: aPct(m.er) } : m)),
  ediciones: Object.fromEntries(Object.entries(t.ediciones || {}).map(([id, e]) =>
    [id, e && e.erpct ? { ...e, erpct: aPct(e.erpct) } : e])),
});

/* ---------- leer el paquete ---------- */
const esObjeto = v => v && typeof v === 'object' && !Array.isArray(v);

/**
 * El texto del archivo de S11 → el trabajo que trae, ya con la regla de radar_er_v2 si no venía aplicada.
 * Lanza un Error con un mensaje para la persona si el archivo no es un paquete de "Exportar mis datos".
 * @param {string} texto
 * @returns {{trabajo: Trabajo, errores: string[]}} errores: las claves que no se pudieron leer
 */
export const leerPaquete = texto => {
  let p;
  try { p = JSON.parse(texto); } catch { p = null; }
  if (!esObjeto(p) || p.formato !== FORMATO || !esObjeto(p.claves))
    throw new Error('Ese no es un archivo de "Exportar de este navegador" del Radar.');
  if (p.version !== VERSION) throw new Error(`El archivo es de otra versión (${p.version}); esta importa la ${VERSION}.`);

  const errores = [];
  const leer = (k, porDefecto, valido) => {
    if (!(k in p.claves)) return porDefecto;
    try {
      const v = JSON.parse(p.claves[k]);
      if (valido(v)) return v;
    } catch {}
    errores.push(k);
    return porDefecto;
  };
  /** @type {Trabajo['aud']} */
  const aud = {};
  Object.keys(p.claves).filter(k => k.startsWith('radar_aud_')).sort().forEach(k => {
    const v = leer(k, null, esObjeto);
    if (v) aud[k.slice('radar_aud_'.length)] = v;
  });
  /** @type {Trabajo['ediciones']} */
  const ediciones = {};
  Object.entries(leer('radar_edits', {}, esObjeto)).forEach(([id, e]) => {
    if (!esObjeto(e)) return;
    const { fecha, ...campos } = e;   // la fecha de antes era la del navegador; ahora la pone la base
    void fecha;
    if (Object.keys(campos).length) ediciones[id] = campos;
  });
  const trabajo = {
    ediciones,
    altas: leer('radar_manuales', [], Array.isArray).filter(esObjeto),
    campanas: leer('radar_campanas', [], Array.isArray).filter(c => esObjeto(c) && c.id),
    propuestas: leer('radar_propuestas', [], Array.isArray).filter(esObjeto),
    pers: Object.fromEntries(Object.entries(leer('radar_pers', {}, esObjeto)).filter(([, l]) => Array.isArray(l))),
    aud,
  };
  return { trabajo: 'radar_er_v2' in p.claves ? trabajo : migrarErV2(trabajo), errores };
};

/* ---------- el plan ---------- */
const usuarioDe = m => String(m.u || '').replace(/^@/, '').trim();

/**
 * Qué hay que guardar del trabajo importado, contra lo que ya está en la base.
 * - Los ids de personas fundidas pasan al id vigente (`existente.ids`).
 * - Lo que ya está igual cuenta como repetido y no se vuelve a guardar: importar dos veces no duplica.
 * - Lo del equipo no se pisa: una audiencia ya cargada se deja como está.
 * @param {Trabajo} t
 * @param {Existente} ya
 */
export const planImportar = (t, ya) => {
  const vigente = id => ya.ids[id] || id;
  const repetidos = { altas: 0, ediciones: 0, campanas: 0, propuestas: 0, pers: 0, aud: 0 };

  // altas primero: las ediciones de un alta nueva necesitan que la persona exista
  const usuarios = new Set(ya.usuarios);
  const altas = [];
  t.altas.forEach(m => {
    const u = usuarioDe(m);
    if (!u) return;
    if (usuarios.has(normU0(u))) { repetidos.altas++; return; }
    usuarios.add(normU0(u));
    altas.push({ ...m, u });
  });
  const existe = new Set([...ya.personaIds, ...altas.map(m => 'man:' + m.u)]);

  let sinPersona = 0;
  const ediciones = [];
  Object.entries(t.ediciones).forEach(([idViejo, campos]) => {
    const id = vigente(idViejo);
    if (!existe.has(id)) { sinPersona++; return; }
    Object.entries(campos).forEach(([campo, valor]) => {
      if (valor === null || valor === undefined || valor === '') return;
      if (igual((ya.ediciones[id] || {})[campo], valor)) { repetidos.ediciones++; return; }
      ediciones.push({ persona_id: id, campo, valor });
    });
  });

  const campanas = t.campanas.filter(c => {
    if (ya.campanas.has(String(c.id))) { repetidos.campanas++; return false; }
    return true;
  });

  const propuestas = [];
  t.propuestas.forEach(x => {
    const { ids, fecha, ...brief } = x;
    void fecha;
    const seleccion = (Array.isArray(ids) ? ids : []).map(vigente);
    const nueva = { nombre: [brief.cli || 'Sin cliente', brief.camp].filter(Boolean).join(' · '), brief, seleccion };
    if ([...ya.propuestas, ...propuestas].some(p => igual(p.brief, brief) && igual(p.seleccion, seleccion))) {
      repetidos.propuestas++; return;
    }
    propuestas.push(nueva);
  });

  const pers = [];
  const persPor = {};
  Object.entries(t.pers).forEach(([idViejo, lista]) => {
    const id = vigente(idViejo);
    if (!existe.has(id)) { sinPersona++; return; }
    const antes = persPor[id] || ya.pers[id] || [];
    const junta = [...new Set([...antes, ...lista])];
    if (junta.length === antes.length) { repetidos.pers++; return; }
    persPor[id] = junta;
  });
  Object.entries(persPor).forEach(([persona_id, personalidad]) => pers.push({ persona_id, personalidad }));

  const aud = [];
  Object.entries(t.aud).forEach(([clave, datos]) => {
    const corte = clave.lastIndexOf('|');
    if (corte < 0) return;
    const id = vigente(clave.slice(0, corte)), red = clave.slice(corte + 1);
    if (!existe.has(id)) { sinPersona++; return; }
    const antes = ya.aud[id + '|' + red];
    if ((antes && Object.keys(antes).length) || aud.some(a => a.persona_id === id && a.red === red)) {
      repetidos.aud++; return;
    }
    aud.push({ persona_id: id, red, audiencia_manual: datos });
  });

  return { altas, ediciones, campanas, propuestas, pers, aud, repetidos, sinPersona };
};

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
/**
 * La línea de la vista previa: "12 ediciones, 3 altas, 2 campañas, 4 propuestas". Las ediciones se cuentan
 * por plantilla editada, como en "Exportar mis datos".
 * @param {{ediciones: {persona_id: string}[], altas: any[], campanas: any[], propuestas: any[]}} plan
 */
export const resumenPlan = plan => [
  plural(new Set(plan.ediciones.map(e => e.persona_id)).size, 'edición', 'ediciones'),
  plural(plan.altas.length, 'alta', 'altas'),
  plural(plan.campanas.length, 'campaña', 'campañas'),
  plural(plan.propuestas.length, 'propuesta', 'propuestas'),
].join(', ');
