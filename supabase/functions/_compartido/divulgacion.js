// @ts-check
// Los hashtags que declaran publicidad si Ajustes no dice otros (cfg.divulgacion, S94). Los usan el cruce con el
// export (src/calculo/cruce.js, que lo reexporta) y la función `captura` (captura/mapeo.js): una sola lista para los dos.

/** Los hashtags que declaran publicidad, por defecto (Ajustes los cambia: `cfg.divulgacion`). */
export const DIVULGACION_DEF = Object.freeze(['ad', 'publicidad', 'publi', 'colaboracion', 'colab', 'patrocinado', 'sponsored']);
