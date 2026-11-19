// S91: los favoritos (`favoritos`) desde el Radar. Son de cada uno: la RLS deja ver, marcar, ordenar y quitar solo los
// propios. El dueño lo pone la base; la clave es (owner, tipo, ref).
//
// - Cada guardado pide de vuelta la fila con las columnas de la carga y la deja en memoria (anotarFilas / quitarFilas,
//   por su clave), para que la copia local quede igual. T.favoritos lo pone al día vistas/favoritos.js.
// - Solo se mandan las columnas que el cliente escribe (la migración da GRANT de tipo, ref y orden al crear, y del
//   orden al editar).
import { supabase } from './cliente.js';
import { pedir, alMenosUna } from './trabajo.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { anotarFilas, quitarFilas } from './memoria.js';

/** @typedef {{owner?: string, tipo: 'persona' | 'campana' | 'propuesta', ref: string, orden: number}} Favorito */

const CLAVE = ['owner', 'tipo', 'ref'];

/**
 * Marca una ficha como favorita. Devuelve la fila como quedó.
 * @param {{tipo: string, ref: string | number, orden?: number}} f
 * @returns {Promise<Favorito>}
 */
export const marcarFavorito = async f => {
  const fila = { tipo: f.tipo, ref: String(f.ref), orden: Number(f.orden) || 0 };
  const filas = alMenosUna(await pedir(supabase.from('favoritos').insert(fila).select(COLUMNAS_CARGA.favoritos)));
  anotarFilas('favoritos', filas, CLAVE);
  return filas[0];
};

/**
 * Quita un favorito. Si la base no borra ninguno, es una falla de permiso.
 * @param {{tipo: string, ref: string | number}} f
 */
export const quitarFavorito = async f => {
  const fuera = alMenosUna(await pedir(supabase.from('favoritos').delete().eq('tipo', f.tipo).eq('ref', String(f.ref))
    .select(COLUMNAS_CARGA.favoritos)));
  quitarFilas('favoritos', fuera, CLAVE);
  return fuera.length;
};

/**
 * Deja cada favorito con su orden nuevo (uno por fila: son 50 como mucho y solo cambian los que se movieron).
 * @param {{tipo: string, ref: string | number, orden: number}[]} lista
 * @returns {Promise<Favorito[]>}
 */
export const ordenarFavoritos = async lista => {
  const filas = (await Promise.all(lista.map(async f => alMenosUna(await pedir(supabase.from('favoritos')
    .update({ orden: f.orden }).eq('tipo', f.tipo).eq('ref', String(f.ref)).select(COLUMNAS_CARGA.favoritos)))))).flat();
  anotarFilas('favoritos', filas, CLAVE);
  return filas;
};
