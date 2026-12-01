// Qué escribe el importador en cada tabla de Supabase y cómo reconoce una fila que ya está.
//
//   columnas   las columnas que el importador es dueño de escribir (y compara para saber si una fila cambió).
//              Las que no aparecen —personas.personalidad y .foto, cuentas.audiencia_manual, piezas.campana_id,
//              despachos.fecha, config_equipo.cfg y demás— son del equipo: el importador no las toca.
//   numericas  columnas numéricas: se comparan como número, venga como número o como texto.
//   jsonb      columnas jsonb: se comparan sin importar el orden de las claves.
//   clave      la clave natural, como texto. Es la misma del lado del JSON y del lado de la base.
//   conflicto  las columnas del ON CONFLICT del upsert (una restricción UNIQUE o la clave primaria de la tabla).
//              Sin `conflicto` la tabla no tiene clave natural en la base (despachos): se inserta y se actualiza por id.
//   orden      cómo se lee la tabla completa, de a 1.000 filas: tiene que ser estable.
//   suya       (opcional) qué filas de la base son del importador. Las demás ni se comparan ni cuentan.
//   choque     (opcional) la fila existe pero es de otro dueño: no se pisa y el importador se detiene.
//   siLasTrae  (opcional, BUG-3) columnas que van solo si la fila del JSON las trae (lo vacío no se manda). Una que
//              no trae no se compara ni se escribe: queda como está en la base.
//   extraDelEquipo (opcional, S61) llaves de `extra` que escribe el equipo desde el Radar. Al actualizar una fila,
//              su `extra` es el de la base con lo del JSON encima, y estas llaves quedan siempre como están en la
//              base (plan.js, mezclarExtra): reimportar no borra el estado de un creador ni el origen de una pieza.
//   corregidas (opcional, S112) qué columnas de una fila corrigió el equipo (de su `extra` en la base): quedan como
//              están en la base. En contactos, extra.corregido, que escribe guardar_contacto (el editor): reimportar
//              no vuelve el teléfono corregido al de la planilla. Solo cuentan las de `columnasCorregibles`.
//
// El orden de este archivo es el orden de carga: respeta las claves foráneas.
const unir = (...partes) => partes.map(p => (p === null || p === undefined ? '' : String(p))).join('\u001f');

/** @type {Record<string, {columnas: string[], numericas?: string[], jsonb?: string[], clave: (f: any) => string,
 *   conflicto?: string, orden: string[], conId?: boolean, suya?: (f: any) => boolean,
 *   choque?: (nueva: any, existente: any) => boolean, extraDelEquipo?: string[], siLasTrae?: string[],
 *   corregidas?: (existente: any) => unknown, columnasCorregibles?: string[]}>} */
export const TABLAS = {
  personas: {
    columnas: ['id', 'usuario', 'usuario_norm', 'nombre', 'tramo', 'seg', 'er', 'comuna', 'nicho', 'origen', 'extra'],
    numericas: ['seg', 'er'],
    jsonb: ['extra'],
    clave: f => unir(f.id),
    conflicto: 'id',
    orden: ['id'],
    // Una persona dada de alta a mano por el equipo no se pisa, aunque el id coincida.
    choque: (nueva, existente) => existente.origen !== 'import',
  },
  cuentas: {
    columnas: ['persona_id', 'red', 'usuario', 'usuario_norm', 'link', 'seg', 'er', 'tramo', 'audiencia', 'extra'],
    numericas: ['seg', 'er'],
    jsonb: ['audiencia', 'extra'],
    clave: f => unir(f.red, f.usuario_norm),
    conflicto: 'red,usuario_norm',
    orden: ['id'],
    // La misma cuenta ya es de otra persona (por ejemplo, una dada de alta a mano): no se le quita.
    choque: (nueva, existente) => existente.persona_id !== nueva.persona_id,
  },
  contactos: {
    columnas: ['persona_id', 'rut', 'telefono', 'direccion', 'email', 'tarifa', 'extra'],
    numericas: ['tarifa'],
    jsonb: ['extra'],
    clave: f => unir(f.persona_id),
    conflicto: 'persona_id',
    orden: ['persona_id'],
    // BUG-3: lo que la fuente trae vacío no pisa lo que ya está (lo que dejó el equipo o, antes de S110, el formulario).
    siLasTrae: ['rut', 'telefono', 'direccion', 'email', 'tarifa'],
    // S112 (SEG-1): lo que el equipo corrigió en el editor (guardar_contacto) no se pisa con la planilla
    extraDelEquipo: ['corregido'],
    corregidas: existente => existente?.extra?.corregido,
    columnasCorregibles: ['rut', 'telefono', 'direccion', 'email'],
  },
  campanas: {
    columnas: ['id', 'nombre', 'tipo', 'cliente', 'desde', 'hasta', 'redes', 'origen', 'influencers', 'perfiles',
      'activos', 'piezas', 'impresiones', 'emv', 'archivo', 'carga', 'extra'],
    numericas: ['influencers', 'perfiles', 'activos', 'piezas', 'impresiones', 'emv'],
    jsonb: ['extra'],
    clave: f => unir(f.id),
    conflicto: 'id',
    orden: ['id'],
    // Una campaña creada en el Radar por el equipo (origen 'radar') no se pisa.
    choque: (nueva, existente) => existente.origen !== 'import',
    // S102: el tope de captura propio que le da un admin (Ajustes de la campaña). Con una llave del equipo, el extra
    // de una importada pasa a ser el de la base con el del JSON encima (antes, el del JSON tal cual).
    extraDelEquipo: ['tope_captura_usd'],
  },
  campana_creadores: {
    columnas: ['campana_id', 'persona_id', 'piezas', 'activado', 'publico', 'impresiones', 'emv', 'extra'],
    numericas: ['piezas', 'impresiones', 'emv'],
    jsonb: ['extra'],
    clave: f => unir(f.campana_id, f.persona_id),
    conflicto: 'campana_id,persona_id',
    orden: ['campana_id', 'persona_id'],
    // El estado del creador (S38, RPC guardar_estado_creador), la invitación (S37, extraInvitado) y la respuesta
    // del formulario (S55, enviar_formulario).
    extraDelEquipo: ['estado', 'piezas_por_formato', 'redes_seguir', 'canje', 'formulario'],
  },
  piezas: {
    columnas: ['persona_id', 'red', 'tipo', 'fecha', 'link', 'impresiones', 'alcance', 'likes', 'comentarios',
      'compartidos', 'er', 'emv', 'extra'],
    numericas: ['impresiones', 'alcance', 'likes', 'comentarios', 'compartidos', 'er', 'emv'],
    jsonb: ['extra'],
    clave: f => unir(f.persona_id, f.link),
    conflicto: 'persona_id,link',
    orden: ['id'],
    // Una pieza registrada en el Radar (S56, calculo/piezas.js filaNueva), lo que trae la captura de Apify (S98/S99) y
    // la revisión del cruce (S94, cruzar_publicaciones): una importación no los pisa.
    extraDelEquipo: ['origen', 'id_red', 'captura', 'chequeo'],
  },
  despachos: {
    columnas: ['persona_id', 'archivo', 'hoja', 'lote', 'nombre', 'rut', 'telefono', 'comuna', 'producto', 'bultos', 'extra'],
    numericas: ['bultos'],
    jsonb: ['extra'],
    // La tabla no tiene clave natural: la clave es (archivo, hoja, posición en la planilla), y esa posición
    // la guarda el importador en extra.fila. Las filas sin ella no son suyas (las carga otra cosa).
    clave: f => unir(f.archivo, f.hoja, f.extra?.fila),
    suya: f => Number.isInteger(f.extra?.fila),
    orden: ['id'],
    conId: true,
  },
  config_equipo: {
    // Fila única: el importador solo escribe `bench`. cfg, formulas, noticias y equipo son del equipo.
    columnas: ['id', 'bench'],
    jsonb: ['bench'],
    clave: f => unir(f.id),
    conflicto: 'id',
    orden: ['id'],
  },
};

/** El orden de carga: respeta las claves foráneas (personas y campañas antes de lo que las referencia). */
export const TABLAS_EN_ORDEN = Object.keys(TABLAS);

/** Las columnas que se leen de la base para comparar: las propias, más `id` donde se actualiza por id. */
export const columnasDeLectura = spec => (spec.conId ? ['id', ...spec.columnas] : spec.columnas);
