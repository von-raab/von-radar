// A quién invitamos, en Crear campaña v2 (S37, versión B): los filtros nuevos (ciudades, canje,
// género y edad de la audiencia, personalidad, buscador) y lo que se guarda por invitado en
// `campana_creadores.extra` (redes a seguir, piezas por formato, canje). Lógica pura.
import { EDADES } from './personas.js';
import { PLATAFORMAS } from './brief.js';

/** @typedef {import('./personas.js').Persona} Persona */
/** @typedef {{redes_seguir: string[], piezas_por_formato: Record<string, number>, canje: number | null}} Invitado */

const sinAcentos = (/** @type {unknown} */ s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* ---------- lo que se lee de cada persona ---------- */

/** El canje: la tarifa que declaró (contactos.tarifa), o null si no hay. @param {Persona} p */
export const canjeDe = p => {
  const t = Number(p?.contacto?.tarifa);
  return Number.isFinite(t) && t > 0 ? t : null;
};

/**
 * El género que predomina en la audiencia: 'muj' si la mitad o más son mujeres, 'hom' si no, null
 * sin dato.
 * @param {Persona} p
 * @returns {'muj' | 'hom' | null}
 */
export const generoAudiencia = p => {
  const m = p?.muj;
  if (m == null || !Number.isFinite(Number(m))) return null;
  return Number(m) >= 0.5 ? 'muj' : 'hom';
};

/**
 * El rango de edad ('18-24', '65+') como [desde, hasta]; null si no es uno de los seis.
 * @param {unknown} etiqueta
 * @returns {[number, number] | null}
 */
export const rangoEdad = etiqueta => {
  const e = String(etiqueta ?? '');
  if (!EDADES.includes(e)) return null;
  if (e.endsWith('+')) return [Number(e.slice(0, -1)), 99];
  const [a, b] = e.split('-').map(Number);
  return [a, b];
};

/**
 * Si el rango de edad principal de la audiencia (`edad_top`) toca el rango pedido. Sin mínimo ni
 * máximo pasa cualquiera; con alguno, quien no tiene dato de edad no pasa.
 * @param {Persona} p
 * @param {number | null | undefined} min
 * @param {number | null | undefined} max
 */
export const calzaEdad = (p, min, max) => {
  const hayMin = min != null && Number.isFinite(Number(min)), hayMax = max != null && Number.isFinite(Number(max));
  if (!hayMin && !hayMax) return true;
  const r = rangoEdad(p?.edad_top);
  if (!r) return false;
  return (!hayMin || r[1] >= Number(min)) && (!hayMax || r[0] <= Number(max));
};

/**
 * Si el canje de la persona cae en el rango. Sin mínimo ni máximo pasa cualquiera; con alguno, quien
 * no declaró tarifa no pasa.
 * @param {Persona} p
 * @param {number | null | undefined} min
 * @param {number | null | undefined} max
 */
export const calzaCanje = (p, min, max) => {
  const hayMin = min != null && Number(min) > 0, hayMax = max != null && Number(max) > 0;
  if (!hayMin && !hayMax) return true;
  const c = canjeDe(p);
  if (c == null) return false;
  return (!hayMin || c >= Number(min)) && (!hayMax || c <= Number(max));
};

/**
 * El buscador: por usuario (el de la persona o el de cualquiera de sus cuentas) o por nombre, sin
 * distinguir tildes ni mayúsculas. Vacío calza con todos.
 * @param {Persona} p
 * @param {unknown} texto
 */
export const coincideBusqueda = (p, texto) => {
  const q = sinAcentos(texto).replace(/^@/, '').trim();
  if (!q) return true;
  // Sin el nombre para la ficha (`contactos.extra`): la carga ya no lo trae, y era igual al nombre en casi todos.
  const campos = [p.u, p.nom, ...(p.cuentas || []).map(c => c.u)];
  return campos.some(v => v && sinAcentos(v).includes(q));
};

/**
 * @typedef {object} FiltrosSugerencias
 * @property {Iterable<string>} [ciudades] ciudades principales elegidas (vacío: todas)
 * @property {number | null} [canjeMin]
 * @property {number | null} [canjeMax]
 * @property {'' | 'muj' | 'hom'} [genero]
 * @property {number | null} [edadMin]
 * @property {number | null} [edadMax]
 * @property {string} [pers] una personalidad (vacío: cualquiera)
 * @property {string} [busca] nombre o usuario
 */
/**
 * Si una persona pasa los filtros de B. La personalidad se recibe por parámetro (vive en el trabajo
 * del equipo, no en la persona).
 * @param {Persona} p
 * @param {FiltrosSugerencias} f
 * @param {(id: string) => readonly string[]} [persDe]
 */
export const pasaFiltrosSugerencias = (p, f, persDe = () => []) => {
  const ciudades = new Set(f.ciudades || []);
  if (ciudades.size && !ciudades.has(p.ciudades?.[0]?.[0])) return false;
  if (!calzaCanje(p, f.canjeMin, f.canjeMax)) return false;
  if (f.genero && generoAudiencia(p) !== f.genero) return false;
  if (!calzaEdad(p, f.edadMin, f.edadMax)) return false;
  if (f.pers && !persDe(p.id).includes(f.pers)) return false;
  return coincideBusqueda(p, f.busca);
};

/** El canje promedio de quienes lo declararon; null si nadie. @param {readonly Persona[]} personas */
export const canjePromedio = personas => {
  const con = personas.map(canjeDe).filter(c => c != null);
  return con.length ? con.reduce((a, b) => a + b, 0) / con.length : null;
};

/* ---------- lo que se guarda por invitado ---------- */

/**
 * Las redes que se siguen (scrapean) de una persona al invitarla: sus cuentas en las plataformas del
 * brief; si no tiene ninguna ahí, todas sus cuentas.
 * @param {Persona} p
 * @param {Iterable<string>} plataformas
 * @returns {string[]}
 */
export const redesSeguirDe = (p, plataformas) => {
  const redes = [...new Set((p.cuentas || []).map(c => c.red).filter(Boolean))];
  const plat = new Set(plataformas);
  const enBrief = redes.filter(r => plat.has(r));
  return enBrief.length ? enBrief : redes;
};

/**
 * Las piezas por formato, ajustadas a los formatos del brief: se conservan las que ya tenían un
 * formato que sigue, los nuevos parten en 0 y, si todo queda en 0, el primero se lleva las piezas
 * por defecto. Sin formatos devuelve {} (se usa el número de piezas de siempre).
 * @param {Record<string, unknown> | null | undefined} actual
 * @param {readonly string[]} formatos
 * @param {number} porDefecto
 * @returns {Record<string, number>}
 */
export const piezasPorFormato = (actual, formatos, porDefecto = 1) => {
  /** @type {Record<string, number>} */
  const out = {};
  if (!formatos.length) return out;
  for (const f of formatos) {
    const n = Math.floor(Number(actual?.[f]));
    out[f] = Number.isFinite(n) && n > 0 ? n : 0;
  }
  if (!Object.values(out).some(n => n > 0)) out[formatos[0]] = Math.max(0, Math.floor(porDefecto) || 0);
  return out;
};

/** Cuántas piezas suman los formatos. @param {Record<string, number> | null | undefined} piezas */
export const totalPiezas = piezas => Object.values(piezas || {}).reduce((a, n) => a + (Number(n) > 0 ? Number(n) : 0), 0);

/**
 * Lo que va a `campana_creadores.extra` (S37): solo redes conocidas, piezas enteras por formato y el
 * canje como número o null. Las tres claves siempre están, para que lo que lo lea encuentre arrays y
 * objetos y no `undefined`.
 * @param {Partial<Invitado> | null | undefined} inv
 * @returns {Invitado}
 */
export const extraInvitado = inv => {
  const redes = new Set(inv?.redes_seguir || []);
  /** @type {Record<string, number>} */
  const piezas = {};
  for (const [f, n] of Object.entries(inv?.piezas_por_formato || {})) {
    const k = Math.floor(Number(n));
    if (Number.isFinite(k) && k > 0) piezas[f] = k;
  }
  const canje = Number(inv?.canje);
  return {
    redes_seguir: PLATAFORMAS.filter(r => redes.has(r)),
    piezas_por_formato: piezas,
    canje: Number.isFinite(canje) && canje > 0 ? canje : null,
  };
};

/**
 * La personalidad del paso 2 de Crear campaña: las etiquetas que el equipo ya le puso a alguien (personas.personalidad,
 * `pers` es id → etiquetas), de la más usada a la menos. Lo que nadie tiene no se ofrece: no filtraría a nadie.
 * @param {Record<string, unknown> | null | undefined} pers
 * @returns {string[]}
 */
export const personalidadesEnUso = pers => {
  /** @type {Map<string, number>} */
  const veces = new Map();
  Object.values(pers || {}).forEach(l => (Array.isArray(l) ? l : []).forEach(v => veces.set(v, (veces.get(v) || 0) + 1)));
  return [...veces].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).map(([v]) => v);
};
