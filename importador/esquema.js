/* ===== ESQUEMA QUE CARGA EL IMPORTADOR =====
   Contrato entre el importador y las tablas de S16: qué tabla, con qué clave natural y qué
   columnas escribe. Es lo único que hay que tocar si el esquema cambia de nombre o de forma.

   El importador solo escribe estas ocho tablas. `ediciones`, `propuestas`, `actividad` y
   `miembros` son del equipo: no las lee ni las toca.

   Columnas que este slice le pide a S16 además de las nombradas en su ficha, para no perder
   nada de lo que hoy muestra la app (quedan anotadas en el PR):
   - `personas.metricas jsonb`  — likes, comentarios, score, audiencia, marcas, clientes, labels…
   - `cuentas.usuario_norm text` — la clave natural de la cuenta; S16 ya pide el índice.
   - `contactos.datos jsonb`    — el resto de la ficha (nicho, estado, comentario, website…).
   - `campanas.resumen jsonb`, `campana_creadores.redes jsonb`, `piezas.datos jsonb`.
   - `origen text default 'import'` en todas las tablas que carga el importador: así la
     verificación cuenta solo lo importado y nunca pisa ni cuenta lo que creó el equipo. */

export const TABLAS = {
  personas: {
    clave: ['id'],
    columnas: ['id', 'usuario_norm', 'nombre', 'tramo', 'seg', 'er', 'medida', 'metricas', 'origen'],
  },
  cuentas: {
    clave: ['red', 'usuario_norm'],
    columnas: ['persona_id', 'red', 'usuario', 'usuario_norm', 'link', 'seg', 'er', 'audiencia',
               'origen'],
  },
  contactos: {
    clave: ['persona_id'],
    columnas: ['persona_id', 'rut', 'telefono', 'direccion', 'email', 'tarifa', 'datos', 'origen'],
  },
  campanas: {
    clave: ['id'],
    columnas: ['id', 'nombre', 'tipo', 'cliente', 'desde', 'hasta', 'redes', 'resumen', 'origen'],
  },
  campana_creadores: {
    clave: ['campana_id', 'persona_id'],
    columnas: ['campana_id', 'persona_id', 'activo', 'publicaciones', 'impresiones', 'emv',
               'redes', 'desde', 'origen'],
  },
  piezas: {
    clave: ['id'],
    columnas: ['id', 'persona_id', 'campana_id', 'red', 'tipo', 'fecha', 'link', 'impresiones',
               'reach', 'likes', 'comentarios', 'shares', 'er', 'emv_clp', 'datos', 'origen'],
  },
  despachos: {
    clave: ['id'],
    columnas: ['id', 'persona_id', 'archivo', 'hoja', 'lote', 'nombre', 'comuna', 'producto',
               'bultos', 'rut', 'rut_ok', 'metaid', 'handle', 'telefono', 'origen'],
  },
  config_equipo: {
    clave: ['id'],
    columnas: ['id', 'bench', 'meta', 'origen'],
  },
};

/* Orden de carga: primero las tablas a las que apuntan las llaves foráneas. */
export const ORDEN = ['personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores',
                      'piezas', 'despachos', 'config_equipo'];

/* Las tablas del equipo. Están acá para dejarlo escrito: el importador nunca las escribe. */
export const INTOCABLES = ['ediciones', 'propuestas', 'actividad', 'miembros'];

export const ORIGEN_IMPORT = 'import';
