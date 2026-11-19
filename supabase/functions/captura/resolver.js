// @ts-check
// S99 · Captura automática: resolver un link corto de TikTok (vm.tiktok.com, vt.tiktok.com, tiktok.com/t/) a su link
// largo, que es el que acepta el actor (docs/captura-automatica.md §5.4): un pedido sin seguir la redirección y se toma
// `Location`. Solo para esos hosts y por https: la función no sirve para pedir cualquier URL. Si no resuelve (5 s), null:
// la pieza queda en `detalle.sin_resolver` de la corrida y no se cobra.

const CORTO = /^https:\/\/(vm\.tiktok\.com|vt\.tiktok\.com|(www\.)?tiktok\.com\/t)\/[A-Za-z0-9_-]+\/?$/i;
const ESPERA_MS = 5000;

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
