// La función `captura` de mentira para los E2E de la captura (S99–S102): responde por page.route, así que nada sale del
// navegador ni llama a Apify. Las rutas propias de cada spec (historias, firmas, corridas…) usan CORS y responderJson.
export const FUNCION = /\/functions\/v1\/captura(\/|$|\?)/;
export const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
/** La captura configurada y encendida, con todos los tipos menos la base. */
export const ENCENDIDA = { configurado: true, encendida: true, tipos: { historias: true, posts: true, perfiles_activos: true, perfiles_base: false },
  mes: { gastado: 0, tope: 20 }, enfriar_horas: 6 };

/** Responde `cuerpo` como JSON, con CORS. */
export const responderJson = (route, cuerpo) => route.fulfill({ status: 200, headers: { ...CORS, 'Content-Type': 'application/json' },
  body: JSON.stringify(cuerpo) });

/**
 * La función: `estado`, `actualizar` y `probar` responden lo suyo; otra acción, {ok: false}. El preflight (OPTIONS)
 * responde 204. Devuelve la lista donde anota el cuerpo de cada pedido.
 */
export const simularCaptura = async (page, { estado, actualizar = { ok: false }, probar = { ok: false } }) => {
  const pedidos = [];
  await page.route(FUNCION, async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const cuerpo = route.request().postDataJSON() || {};
    pedidos.push(cuerpo);
    const { accion } = cuerpo;
    return responderJson(route, accion === 'estado' ? estado : accion === 'actualizar' ? actualizar : accion === 'probar' ? probar
      : { ok: false });
  });
  return pedidos;
};
