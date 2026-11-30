// Las lecturas que comparten repo.js y repo-historias.js. Una lectura que falla lanza "lectura de <tabla>", sin el
// mensaje de la base (el manejador responde 500 sin detalles).
export const PAGINA = 1000;

/** @param {any} consulta @param {string} que */
export const leer = async (consulta, que) => {
  const { data, error } = await consulta;
  if (error) throw new Error(`lectura de ${que}`);
  return data;
};
/** Todas las filas, de a PAGINA. @param {(desde: number, hasta: number) => any} consulta @param {string} que */
export const todas = async (consulta, que) => {
  const out = [];
  for (let desde = 0; ; desde += PAGINA) {
    const filas = (await leer(consulta(desde, desde + PAGINA - 1), que)) || [];
    out.push(...filas);
    if (filas.length < PAGINA) return out;
  }
};
/** De a 200 ids por consulta (la URL de PostgREST tiene un largo máximo). @template T @param {T[]} l */
export const trozos = l => Array.from({ length: Math.ceil(l.length / 200) }, (_, i) => l.slice(i * 200, i * 200 + 200));
/** Una consulta por trozo de ids, con las filas juntas. @param {(t: any[]) => any} consulta @param {any[]} ids @param {string} que */
export const porTrozos = async (consulta, ids, que) => {
  const out = [];
  for (const t of trozos(ids)) out.push(...((await leer(consulta(t), que)) || []));
  return out;
};

/**
 * S109 (R5): un segundo "Actualizar cifras" de una campaña que ya tiene uno en vuelo choca con el índice
 * capturas_manual_en_vuelo_uidx (23505). El manejador lo reconoce por el nombre y responde "muy seguido".
 */
export const enVuelo = () => Object.assign(new Error('captura en vuelo'), { name: 'CapturaEnVuelo' });
