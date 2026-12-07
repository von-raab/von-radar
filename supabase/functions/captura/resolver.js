// @ts-check
// S99 · Captura automática: resolver un link corto de TikTok (vm.tiktok.com, vt.tiktok.com, tiktok.com/t/) a su link
// largo, que es el que acepta el actor (docs/captura-automatica.md §5.4): un pedido sin seguir la redirección y se toma
// `Location`. Solo para esos hosts y por https: la función no sirve para pedir cualquier URL. Si no resuelve (5 s), null:
// la pieza queda en `detalle.sin_resolver` de la corrida y no se cobra.
//
// S109 (R5): resolverTodos los pide de a DE_A_LA_VEZ en paralelo y con un plazo total (PLAZO_TOTAL_MS): lo que no
// alcanzó queda sin resolver. Antes iban de a uno, y veinte links lentos pasaban el corte de 60 s del Radar.

const CORTO = /^https:\/\/(vm\.tiktok\.com|vt\.tiktok\.com|(www\.)?tiktok\.com\/t)\/[A-Za-z0-9_-]+\/?$/i;
const ESPERA_MS = 5000;
/** Cuántos links cortos se resuelven a la vez. */
export const DE_A_LA_VEZ = 8;
/** Cuánto se espera, en total, a que se resuelvan los links cortos de un pedido. */
export const PLAZO_TOTAL_MS = 20_000;

/**
 * @param {typeof fetch} [f]
 * @returns {(link: string) => Promise<string | null>}
 */
export const crearResolverCorto = (f = globalThis.fetch) => async link => {
  if (typeof link !== 'string' || !CORTO.test(link.trim())) return null;
  try {
    const r = await f(link.trim(), { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(ESPERA_MS) });
    try { await r.body?.cancel(); } catch { /* sin cuerpo */ }
    const loc = r.status >= 300 && r.status < 400 ? r.headers.get('Location') : null;
    return loc ? new URL(loc, link.trim()).toString() : null;
  } catch { return null; }
};

/**
 * Resuelve varios links cortos, de a `deA` a la vez y con un plazo total: cada link (sin repetir) → su largo, o null
 * si no resolvió, falló o no alcanzó.
 * @param {string[]} links
 * @param {(link: string) => Promise<string | null>} resolver
 * @param {{deA?: number, plazoMs?: number}} [o]
 * @returns {Promise<Map<string, string | null>>}
 */
export const resolverTodos = async (links, resolver, { deA = DE_A_LA_VEZ, plazoMs = PLAZO_TOTAL_MS } = {}) => {
  const unicos = [...new Set(links)];
  /** @type {Map<string, string | null>} */
  const hechos = new Map();
  let siguiente = 0, vencido = false;
  const trabajar = async () => {
    while (!vencido && siguiente < unicos.length) {
      const link = unicos[siguiente++];
      const largo = await Promise.resolve().then(() => resolver(link)).catch(() => null);
      if (!vencido) hechos.set(link, largo || null);
    }
  };
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let reloj;
  const plazo = new Promise(r => { reloj = setTimeout(r, plazoMs); });
  await Promise.race([Promise.all(Array.from({ length: Math.min(deA, unicos.length) }, trabajar)), plazo]);
  vencido = true;
  clearTimeout(reloj);
  return new Map(unicos.map(l => [l, hechos.get(l) ?? null]));
};
