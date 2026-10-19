// Fuente del paso 2 (S17): los exports de Lefty. TODAVÍA NO ESTÁ IMPLEMENTADA, a propósito.
//
// La §9.3 del PRD deja esto para cuando haya archivos de ejemplo del "motor" actual: sin ellos, cualquier
// lectura sería inventar el formato. Lo que sí queda fijo es el contrato, para que, cuando lleguen, escribir
// esta fuente sea solo traducir los archivos y no tocar el mapeo, el plan, la carga ni la verificación.
//
// CONTRATO de una fuente
// ----------------------
//   export const fuente = {
//     nombre: string,                              // sale en el encabezado del importador
//     async leer(opciones): Promise<DatosFuente>,  // opciones: lo que traiga la línea de comandos (p. ej. `archivos`)
//   };
//
//   DatosFuente = { meta, personas }, con la forma de src/datos/datos.json:
//     personas  Plantillas: una por cada MetaId de Lefty (el importador junta las de un mismo usuario con
//               fundirPersonas). Cada una trae `id` (estable entre exports: es la clave de personas), `u`, `nom`,
//               `cuentas[{red, u, link, seg, er, …}]`, `seg`, `tramo`, `er` en FRACCIÓN, `contacto{}`, `hist[]` y
//               `top_posts[]`. Lo que no tenga columna propia pasa a `extra`.
//     meta      `campanas[]` (con `id` estable: es la clave de campanas; `hist[].c` apunta a su `nombre`),
//               `bench{}` y `despachos.filas[]`.
//
// Reglas que tiene que respetar cualquier fuente:
//   · Idempotente: el mismo archivo da siempre las mismas claves (ids, usuarios y links estables).
//   · Solo datos del export. Nada del trabajo del equipo: ediciones, propuestas, personalidad, foto ni
//     audiencia manual (la carga tampoco los toca).
//   · Sin efectos: leer no escribe en la base ni imprime datos. Si algo no cuadra, lanza ErrorImportador con
//     conteos, nunca con filas.
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { readSheet } from 'read-excel-file/node';
import { ErrorImportador } from '../errores.js';
import { normU0 } from '../../src/calculo/personas.js';

export const lefty = {
  nombre: 'lefty',
  /** @returns {Promise<{meta: any, personas: any[]}>} */
  async leer() {
    throw new ErrorImportador(
      'La fuente "lefty" (exports de Lefty) todavía no está implementada: espera los archivos de ejemplo del motor actual (PRD §9.3). '
      + 'Por ahora el importador solo carga el JSON actual: npm run importar.',
      { codigo: 2 });
  },
};

// ---------------------------------------------------------------------------------------------------------
// S24 · Fotos de perfil: lo único que se lee hoy del export de Lefty. La foto es de la cuenta exacta (red + usuario).
// El export real vive fuera del repo (LEFTY_EXPORT): nada de lo que se lee acá se imprime, solo conteos.
// ---------------------------------------------------------------------------------------------------------

const limpiar = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

// Por prioridad: el primer patrón que calza con algún encabezado manda ("Nombre de usuario" antes que "Cuenta").
const PATRONES = {
  foto: [/foto|photo|picture|avatar|imagen|image|pic\b/],
  usuario: [/usuario|username|user name|handle|^user$/, /cuenta|account|perfil|profile/],
  red: [/^red\b|network|plataforma|platform|^social/],
};

/**
 * Qué columna es cada cosa, por su encabezado (en español o en inglés).
 * @param {unknown[]} encabezados
 * @returns {{red: number, usuario: number, foto: number}}
 */
export const detectarColumnas = encabezados => {
  const limpios = encabezados.map(limpiar);
  const usadas = new Set();
  const buscar = campo => {
    for (const patron of PATRONES[campo]) {
      const i = limpios.findIndex((h, j) => !usadas.has(j) && patron.test(h));
      if (i >= 0) { usadas.add(i); return i; }
    }
    return -1;
  };
  const foto = buscar('foto');
  if (foto < 0) {
    throw new ErrorImportador('El export de Lefty no trae una columna de foto de perfil (se busca "Profile picture", "Avatar", "Picture" o "Foto"). Revisa el export en Lefty.', { codigo: 2 });
  }
  const usuario = buscar('usuario');
  const red = buscar('red');
  const faltan = [usuario < 0 && 'de usuario', red < 0 && 'de red'].filter(Boolean);
  if (faltan.length) {
    throw new ErrorImportador(`El export de Lefty no trae la columna ${faltan.join(' ni la columna ')} (se busca "Username", "Usuario", "Network", "Red"...).`, { codigo: 2 });
  }
  return { red, usuario, foto };
};

/** Parte un csv (coma, punto y coma o tabulador; comillas dobles; con o sin BOM) en filas de celdas. */
const leerCsv = texto => {
  const t = texto.replace(/^\uFEFF/, '');
  const primera = t.split(/\r?\n/, 1)[0];
  const sep = [',', ';', '\t'].map(c => [c, primera.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const filas = [];
  let fila = [];
  let celda = '';
  let entre = false;
  for (let i = 0; i < t.length; i += 1) {
    const c = t[i];
    if (entre) {
      if (c === '"' && t[i + 1] === '"') { celda += '"'; i += 1; }
      else if (c === '"') entre = false;
      else celda += c;
    } else if (c === '"') entre = true;
    else if (c === sep) { fila.push(celda); celda = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i += 1;
      fila.push(celda); celda = '';
      filas.push(fila); fila = [];
    } else celda += c;
  }
  if (celda !== '' || fila.length) { fila.push(celda); filas.push(fila); }
  return filas.filter(f => f.some(c => String(c).trim() !== ''));
};

const REDES = [[/insta|^ig$/, 'INSTA'], [/tik\s*-?tok|^tt$/, 'TIK_TOK']];
const redDe = texto => { const t = limpiar(texto); return REDES.find(([re]) => re.test(t))?.[1] ?? null; };

/** El usuario de la celda: tal cual, con @, o el primer tramo del link del perfil. */
const usuarioDe = texto => {
  const s = String(texto ?? '').trim();
  if (/^https?:\/\//i.test(s)) {
    try { return normU0(new URL(s).pathname.split('/').filter(Boolean)[0] ?? ''); } catch { return ''; }
  }
  return normU0(s);
};

const HOSTS_LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const esLoopback = url => { try { return HOSTS_LOOPBACK.has(new URL(url).hostname); } catch { return false; } };

/**
 * Lee el export de Lefty (xlsx o csv) y devuelve, por cada fila con foto de Instagram o TikTok, su red, su usuario
 * normalizado y la URL de la foto. `sintetico` es verdadero solo si TODAS las fotos viven en este mismo equipo (el
 * servidor de imágenes de la CI): un export real nunca lo cumple, y las barreras del entorno dependen de eso.
 * @param {string} archivo
 * @returns {Promise<{filas: {red: string, usuario: string, foto: string}[], resumen: {filas: number, sinFoto: number, otraRed: number}, sintetico: boolean}>}
 */
export const leerExportFotos = async archivo => {
  const ext = extname(String(archivo)).toLowerCase();
  if (ext !== '.xlsx' && ext !== '.csv') {
    throw new ErrorImportador('El export de Lefty tiene que ser un archivo xlsx o csv.', { codigo: 2 });
  }
  let celdas;
  try {
    celdas = ext === '.csv' ? leerCsv(readFileSync(archivo, 'utf8')) : await readSheet(archivo);
  } catch (error) {
    if (error?.code === 'ENOENT') throw new ErrorImportador('No encuentro el export de Lefty en la ruta indicada (LEFTY_EXPORT o --archivo).', { codigo: 2 });
    throw new ErrorImportador('No pude leer el export de Lefty: ¿está abierto en otro programa o dañado?', { codigo: 2 });
  }
  if (!celdas.length) throw new ErrorImportador('El export de Lefty está vacío.', { codigo: 2 });
  const col = detectarColumnas(celdas[0]);
  const resumen = { filas: 0, sinFoto: 0, otraRed: 0 };
  const filas = [];
  for (const celda of celdas.slice(1)) {
    resumen.filas += 1;
    const foto = String(celda[col.foto] ?? '').trim();
    const red = redDe(celda[col.red]);
    const usuario = usuarioDe(celda[col.usuario]);
    if (!red) { resumen.otraRed += 1; continue; }
    if (!foto || !usuario) { resumen.sinFoto += 1; continue; }
    filas.push({ red, usuario, foto });
  }
  return { filas, resumen, sintetico: filas.length > 0 && filas.every(f => esLoopback(f.foto)) };
};

/**
 * Une las filas del export con las cuentas del Radar por (red, usuario_norm).
 * @param {{red: string, usuario: string, foto: string}[]} filas
 * @param {{persona_id: string, red: string, usuario_norm: string}[]} cuentas
 * @param {number} totalPersonas
 */
export const calzar = (filas, cuentas, totalPersonas) => {
  const porCuenta = new Map(cuentas.map(c => [`${c.red}|${c.usuario_norm}`, c.persona_id]));
  const porPersona = new Map();
  let calzadas = 0;
  for (const f of filas) {
    const personaId = porCuenta.get(`${f.red}|${normU0(f.usuario)}`);
    if (personaId === undefined) continue;
    calzadas += 1;
    if (!porPersona.has(personaId)) porPersona.set(personaId, f.foto);
  }
  return {
    calzadas,
    sinCalce: filas.length - calzadas,
    personasConFoto: porPersona.size,
    personasSinFoto: totalPersonas - porPersona.size,
    porPersona: [...porPersona].map(([personaId, foto]) => ({ personaId, foto })),
  };
};
