// S100 · Captura automática: lo que las historias leen y escriben en la base, con la clave secreta (solo DESPUÉS de que
// el manejador validó quién llama). index.ts lo junta con repo.js; en los tests, historias-corrida.test.js usa uno en
// memoria con la misma interfaz. Una lectura que falla lanza un error sin el mensaje de la base.
const PAGINA = 1000;
/** @param {any} consulta @param {string} que */
const leer = async (consulta, que) => {
  const { data, error } = await consulta;
  if (error) throw new Error(`lectura de ${que}`);
  return data;
};
/** @param {(desde: number, hasta: number) => any} consulta @param {string} que */
const todas = async (consulta, que) => {
  const out = [];
  for (let desde = 0; ; desde += PAGINA) {
    const filas = (await leer(consulta(desde, desde + PAGINA - 1), que)) || [];
    out.push(...filas);
    if (filas.length < PAGINA) return out;
  }
};
/** De a 200 ids por consulta (la URL de PostgREST tiene un largo máximo). @template T @param {T[]} l */
const trozos = l => Array.from({ length: Math.ceil(l.length / 200) }, (_, i) => l.slice(i * 200, i * 200 + 200));
/** @param {(t: any[]) => any} consulta @param {any[]} ids @param {string} que */
const porTrozos = async (consulta, ids, que) => {
  const out = [];
  for (const t of trozos(ids)) out.push(...((await leer(consulta(t), que)) || []));
  return out;
};
/** Las imágenes que borra `limpiar` en una pasada (la próxima semana sigue). */
const MAX_LIMPIAR = 1000;

/** @param {any} admin cliente con la clave secreta */
export const crearRepoHistorias = admin => ({
  // Quién está en las campañas: solo campaña, persona, `activado` (el export) y el estado que puso el equipo.
  creadoresDeCampanas: (/** @type {string[]} */ cids) => todas((d, h) => admin.from('campana_creadores')
    .select('campana_id, persona_id, activado, estado:extra->>estado').in('campana_id', cids)
    .order('campana_id').order('persona_id').range(d, h), 'campana_creadores'),
  cuentasDePersonas: (/** @type {string[]} */ pids) => porTrozos(t => admin.from('cuentas')
    .select('id, persona_id, red, usuario_norm').eq('red', 'INSTA').in('persona_id', t).order('id'), pids, 'cuentas'),
  cuentasPorIds: (/** @type {number[]} */ ids) => porTrozos(t => admin.from('cuentas')
    .select('id, persona_id, red, usuario_norm').in('id', t), ids, 'cuentas'),
  // De la campaña, solo lo que identifica a la marca (no todo el extra).
  campanasPorIds: async (/** @type {string[]} */ ids) => (await porTrozos(t => admin.from('campanas')
    .select('id, cliente, desde, keywords:extra->keywords, cuentas_marca:extra->cuentas_marca, dominios:extra->dominios')
    .in('id', t), ids, 'campanas')).map((/** @type {any} */ c) => ({ id: c.id, cliente: c.cliente, desde: c.desde,
    extra: { keywords: c.keywords, cuentas_marca: c.cuentas_marca, dominios: c.dominios } })),
  historiasGuardadas: (/** @type {number[]} */ ids) => porTrozos(t => admin.from('historias_capturadas')
    .select('cuenta_id, story_id').in('cuenta_id', t), ids, 'historias_capturadas'),
  // La pieza de una historia: la misma si ya está (única por persona y link), si no una nueva. El trigger de S87
  // (private.vincular_pieza) la vincula a una pieza comprometida Story pendiente.
  piezaHistoria: async (/** @type {Record<string, any>} */ fila) => {
    const ya = await leer(admin.from('piezas').select('id').eq('persona_id', fila.persona_id).eq('link', fila.link).maybeSingle(), 'piezas');
    if (ya?.id) return ya.id;
    return (await leer(admin.from('piezas').insert(fila).select('id').single(), 'piezas'))?.id ?? null;
  },
  // Sin pisar: si otra corrida ya la guardó (misma cuenta e historia), no hace nada. Responde si quedó nueva.
  guardarHistoria: async (/** @type {Record<string, unknown>} */ fila) => {
    const filas = await leer(admin.from('historias_capturadas').upsert(fila, { onConflict: 'cuenta_id,story_id', ignoreDuplicates: true })
      .select('id'), 'historias_capturadas');
    return Array.isArray(filas) && filas.length > 0;
  },
  // Retención (§10): las que tienen imagen y son de una campaña que terminó antes de `limite` (sin fin de campaña: las
  // capturadas antes de `limite`).
  historiasConImagenVieja: async (/** @type {string} */ limite) => {
    const terminadas = await leer(admin.from('historias_capturadas').select('id, imagen, campanas!inner(hasta)')
      .not('imagen', 'is', null).lt('campanas.hasta', limite).order('id').limit(MAX_LIMPIAR), 'historias_capturadas');
    const sinFin = await leer(admin.from('historias_capturadas').select('id, imagen, campanas!inner(hasta)')
      .not('imagen', 'is', null).is('campanas.hasta', null).lt('creada', limite).order('id').limit(MAX_LIMPIAR), 'historias_capturadas');
    const porId = new Map([...(terminadas || []), ...(sinFin || [])].map((/** @type {any} */ h) => [h.id, { id: h.id, imagen: h.imagen }]));
    return [...porId.values()].sort((a, b) => a.id - b.id);
  },
  quitarImagenes: async (/** @type {number[]} */ ids) => {
    for (const t of trozos(ids)) await leer(admin.from('historias_capturadas').update({ imagen: null }).in('id', t), 'historias_capturadas');
  },
});
