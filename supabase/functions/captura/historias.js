// @ts-check
// S100 · Captura automática: las historias de Instagram (docs/captura-automatica.md §2.1, §5.4 y §10). Puro: sin red,
// sin Deno, sin DOM. Lo usan actores.js (el mapeo de cada actor) y historias-corrida.js (pedir y guardar); lo prueba
// historias.test.js con los fixtures sintéticos.
//
//   * Los dos actores (principal y respaldo) dan la MISMA forma interna (`Historia`). Menciones, hashtags y dominios de
//     los enlaces viven solo en memoria, para ver si coincide con una campaña: **no se guardan** (ni las otras cuentas
//     mencionadas ni ningún texto). Del enlace se mira solo el dominio.
//   * Una historia coincide con una campaña si menciona una cuenta de la marca (`extra.cuentas_marca` de S94 o, sin
//     eso, el nombre del cliente sin espacios), usa un hashtag de la campaña (sus `keywords`), enlaza al dominio de la
//     marca (`extra.dominios`, o un dominio con el nombre de la marca) o viene marcada como colaboración pagada.
//   * De la imagen se baja la más chica de al menos 480 px (la del video es su portada; el video no se baja).

/**
 * @typedef {{storyId: string, usuario: string, publicadaEn: string | null, venceEn: string | null,
 *   tipo: 'imagen' | 'video' | null, imagenUrl: string | null, menciones: string[], hashtags: string[],
 *   dominios: string[], pagada: boolean}} Historia
 * @typedef {{menciona_marca: boolean, hashtag_campana: boolean, enlace_campana: boolean, pagada: boolean}} Coincide
 * @typedef {{id: string, cliente?: string | null, extra?: Record<string, unknown> | null}} CampanaHistorias
 */

/** La imagen más chica que sirve para verla en el Radar. */
export const ANCHO_MINIMO = 480;
/** Un id que sirve para una ruta de Storage y un link (sin `/`, `..` ni espacios). */
const ID = /^[A-Za-z0-9_-]{1,100}$/;
/** Un segmento de la ruta en Storage: los ids de campañas y personas del Radar (`origen:usuario`, a veces con `.`). */
const SEGMENTO = /^[A-Za-z0-9_.:-]{1,100}$/;
/** Un usuario de Instagram. */
const USUARIO = /^[a-z0-9._]{1,30}$/;
/** Un nombre de marca más corto que esto no se busca en los dominios (calzaría con cualquier cosa). */
const MIN_MARCA = 4;

/** Sin tildes, en minúsculas y solo letras y números. @param {unknown} s */
const token = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** Un usuario normalizado (normU0: minúsculas, sin @ ni espacios). @param {unknown} s */
const usuarioDe = s => String(s ?? '').trim().toLowerCase().replace(/^@+/, '').replace(/\/+$/, '');
/** @template T @param {T[]} l */
const unicos = l => [...new Set(l)];

/** Un instante: segundos de Unix, milisegundos o ISO → ISO, o null. @param {unknown} v */
const instante = v => {
  const d = typeof v === 'number' && Number.isFinite(v) ? new Date(v < 1e12 ? v * 1000 : v)
    : typeof v === 'string' && v.trim() ? new Date(/^\d+$/.test(v.trim()) ? Number(v) * 1000 : v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
};

/** El dominio de un enlace (sin la ruta, ni la query, ni el usuario), o null. @param {unknown} v */
const dominioDe = v => {
  if (typeof v !== 'string' || !v.trim()) return null;
  let t = v.trim();
  if (!/^https?:\/\//i.test(t)) t = 'https://' + t;
  try { return new URL(t).hostname.toLowerCase().replace(/\.$/, '') || null; } catch { return null; }
};

/** Una URL https, o null. @param {unknown} v */
const https = v => (typeof v === 'string' && /^https:\/\//i.test(v.trim()) ? v.trim() : null);

/**
 * La imagen más chica de al menos 480 px de ancho; si ninguna llega, la más grande. Solo https.
 * @param {unknown} candidatas [{width, height, url}]
 * @returns {string | null}
 */
export const elegirImagen = candidatas => {
  if (!Array.isArray(candidatas)) return null;
  const ok = candidatas.map(c => ({ ancho: Number(c?.width) || 0, url: https(c?.url) })).filter(c => c.url);
  if (!ok.length) return null;
  const grandes = ok.filter(c => c.ancho >= ANCHO_MINIMO).sort((a, b) => a.ancho - b.ancho);
  return (grandes[0] || ok.sort((a, b) => b.ancho - a.ancho)[0]).url;
};

/** @param {unknown} item @returns {item is Record<string, any>} */
const esItem = item => !!item && typeof item === 'object' && !(/** @type {any} */ (item).error) && !(/** @type {any} */ (item).errorCode);

/**
 * La forma interna, o null si no sirve (sin id seguro o sin usuario).
 * @param {{storyId: unknown, usuario: unknown, publicadaEn: unknown, venceEn: unknown, tipo: Historia['tipo'],
 *   imagenUrl: string | null, menciones: unknown[], hashtags: unknown[], enlaces: unknown[], pagada: unknown}} x
 * @returns {Historia | null}
 */
const historia = x => {
  const storyId = x.storyId == null ? '' : String(x.storyId).trim();
  const usuario = usuarioDe(x.usuario);
  if (!ID.test(storyId) || !USUARIO.test(usuario)) return null;
  return {
    storyId, usuario, publicadaEn: instante(x.publicadaEn), venceEn: instante(x.venceEn), tipo: x.tipo, imagenUrl: x.imagenUrl,
    menciones: unicos(x.menciones.map(usuarioDe).filter(Boolean)),
    hashtags: unicos(x.hashtags.map(h => token(String(h ?? '').replace(/^#+/, ''))).filter(Boolean)),
    dominios: unicos(/** @type {string[]} */ (x.enlaces.map(dominioDe).filter(Boolean))),
    pagada: x.pagada === true,
  };
};
const lista = (/** @type {unknown} */ v) => (Array.isArray(v) ? v : []);

/**
 * Una historia de `datavoyantlab/advanced-instagram-stories-scraper` (los campos de la API de Instagram).
 * @param {unknown} item
 * @returns {Historia | null}
 */
export const mapearHistoriaPrincipal = item => {
  if (!esItem(item)) return null;
  const tipo = item.media_type === 2 || item.media_type === '2' ? 'video' : item.media_type === 1 || item.media_type === '1' ? 'imagen' : null;
  return historia({
    storyId: item.pk ?? (typeof item.id === 'string' ? item.id.split('_')[0] : item.id),
    usuario: item.user?.username ?? item.username ?? item.owner?.username,
    publicadaEn: item.taken_at, venceEn: item.expiring_at, tipo,
    imagenUrl: elegirImagen(item.image_versions2?.candidates),
    menciones: lista(item.reel_mentions).map(m => m?.user?.username ?? m?.username),
    hashtags: lista(item.story_hashtags).map(h => h?.hashtag?.name ?? h?.name),
    enlaces: lista(item.story_link_stickers).map(s => s?.story_link?.url ?? s?.url),
    pagada: item.is_paid_partnership,
  });
};

/**
 * Una historia de `dami_studio/instagram-stories-scraper` (el respaldo).
 * @param {unknown} item
 * @returns {Historia | null}
 */
export const mapearHistoriaRespaldo = item => {
  if (!esItem(item)) return null;
  const t = String(item.mediaType ?? '').toLowerCase();
  return historia({
    storyId: item.storyId, usuario: item.username, publicadaEn: item.takenAt, venceEn: item.expiresAt,
    tipo: t === 'video' ? 'video' : t === 'image' || t === 'imagen' || t === 'photo' ? 'imagen' : null,
    imagenUrl: https(item.imageUrl),
    menciones: lista(item.mentions), hashtags: lista(item.hashtags), enlaces: lista(item.linkUrls), pagada: item.isSponsored,
  });
};

/** Lo de la marca que se busca en una historia. @param {CampanaHistorias} c */
const marcaDe = c => {
  const extra = c.extra && typeof c.extra === 'object' ? c.extra : {};
  const cuentas = lista(extra.cuentas_marca).map(usuarioDe).filter(Boolean);
  const cliente = token(c.cliente);
  // los nombres que identifican a la marca: sus cuentas (sin puntos ni guiones bajos) y el cliente sin espacios
  const nombres = unicos([...cuentas.map(token), cliente].filter(n => n.length >= MIN_MARCA));
  return {
    cuentas, nombres,
    hashtags: unicos(lista(extra.keywords).map(k => token(String(k ?? '').replace(/^#+/, ''))).filter(Boolean)),
    dominios: /** @type {string[]} */ (lista(extra.dominios).map(dominioDe).filter(Boolean)).map(d => d.replace(/^www\./, '')),
  };
};

/**
 * ¿Coincide la historia con la campaña? Con qué, o null si con nada.
 * @param {Historia} h
 * @param {CampanaHistorias} c
 * @returns {Coincide | null}
 */
export const coincideCampana = (h, c) => {
  const m = marcaDe(c);
  const menciona_marca = h.menciones.some(x => m.cuentas.includes(x) || m.nombres.includes(token(x)));
  const hashtag_campana = h.hashtags.some(x => m.hashtags.includes(x));
  const enlace_campana = h.dominios.some(d => m.dominios.some(x => d === x || d.endsWith('.' + x))
    || d.split('.').some(parte => m.nombres.includes(token(parte))));
  const r = { menciona_marca, hashtag_campana, enlace_campana, pagada: h.pagada };
  return Object.values(r).some(Boolean) ? r : null;
};

/**
 * Con qué campaña se queda una historia (una sola: `historias_capturadas` es única por cuenta e historia): la de más
 * señales; con empate, la primera de la lista. null si no coincide con ninguna.
 * @template {CampanaHistorias} C
 * @param {Historia} h @param {readonly C[]} campanas
 * @returns {{campana: C, coincide: Coincide} | null}
 */
export const elegirCampana = (h, campanas) => {
  /** @type {{campana: C, coincide: Coincide, puntos: number} | null} */
  let mejor = null;
  for (const campana of campanas) {
    const coincide = coincideCampana(h, campana);
    if (!coincide) continue;
    const puntos = Object.values(coincide).filter(Boolean).length;
    if (!mejor || puntos > mejor.puntos) mejor = { campana, coincide, puntos };
  }
  return mejor ? { campana: mejor.campana, coincide: mejor.coincide } : null;
};

/** Los estados de un creador a quien se le capturan historias. */
const ESTADOS_HISTORIAS = new Set(['acepto', 'publico']);
const ESTADOS = new Set(['invitado', 'acepto', 'publico', 'rechazo']);

/**
 * A quién se le piden historias: los creadores en Aceptó o Publicó (el estado del equipo, o "publicó" según el export
 * si no tiene uno: `estadoDe` de src/calculo/seguimiento.js) de las campañas activas, con cuenta de Instagram, sin
 * repetir si están en dos campañas.
 * @param {{campanas: readonly {id: string}[], creadores: readonly {campana_id: string, persona_id: string,
 *   activado?: boolean | null, estado?: unknown}[], cuentas: readonly {id: number, persona_id: string, red: string,
 *   usuario_norm: string}[]}} o
 * @returns {{usuarios: string[], cuentas: Record<string, string[]>, porCampana: Record<string, number>}}
 */
export const pedidoHistorias = ({ campanas, creadores, cuentas }) => {
  const activas = new Set(campanas.map(c => c.id));
  /** @type {Map<string, string[]>} persona → sus campañas */
  const porPersona = new Map();
  for (const f of creadores) {
    if (!activas.has(f.campana_id)) continue;
    const estado = ESTADOS.has(/** @type {any} */ (f.estado)) ? f.estado : f.activado ? 'publico' : 'invitado';
    if (!ESTADOS_HISTORIAS.has(/** @type {string} */ (estado))) continue;
    const l = porPersona.get(f.persona_id) || [];
    if (!l.includes(f.campana_id)) l.push(f.campana_id);
    porPersona.set(f.persona_id, l);
  }
  /** @type {string[]} */
  const usuarios = [];
  /** @type {Record<string, string[]>} */
  const porCuenta = {};
  /** @type {Record<string, number>} */
  const porCampana = {};
  for (const k of cuentas) {
    const cs = porPersona.get(k.persona_id);
    const u = usuarioDe(k.usuario_norm);
    if (!cs || k.red !== 'INSTA' || !USUARIO.test(u) || usuarios.includes(u)) continue;
    usuarios.push(u);
    porCuenta[String(k.id)] = cs;
    for (const c of cs) porCampana[c] = (porCampana[c] || 0) + 1;
  }
  return { usuarios, cuentas: porCuenta, porCampana };
};

/**
 * Dónde va la imagen en el bucket `historias`: `<campana_id>/<persona_id>/<story_id>.jpg` (la política de Storage
 * mira el primer segmento). null si algún id no sirve para una ruta (sin `/`, sin `..`, sin empezar con punto).
 * @param {string} campanaId @param {string} personaId @param {string} storyId
 */
export const rutaImagen = (campanaId, personaId, storyId) =>
  [campanaId, personaId].every(x => typeof x === 'string' && SEGMENTO.test(x) && !x.startsWith('.') && !x.includes('..'))
    && typeof storyId === 'string' && ID.test(storyId) ? `${campanaId}/${personaId}/${storyId}.jpg` : null;

/** El link de la pieza de una historia. @param {string} usuario @param {string} storyId */
export const linkHistoria = (usuario, storyId) => `https://www.instagram.com/stories/${usuario}/${storyId}/`;
