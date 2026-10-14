// Errores esperados del importador. Su mensaje se imprime tal cual, así que nunca lleva datos de las
// filas: solo conteos, nombres de tablas y de columnas (el importador no imprime datos personales).
export class ErrorImportador extends Error {
  /**
   * @param {string} mensaje lo que se le muestra a quien corre el importador
   * @param {{codigo?: number}} [opciones] código de salida del proceso: 1 = falló la carga o la verificación,
   *   2 = uso incorrecto o una barrera de seguridad
   */
  constructor(mensaje, { codigo = 1 } = {}) {
    super(mensaje);
    this.name = 'ErrorImportador';
    this.codigo = codigo;
  }
}
