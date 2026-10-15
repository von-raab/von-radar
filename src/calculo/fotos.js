// Las fotos de los creadores en Supabase Storage (S21). Lógica pura: las reglas de qué se acepta y dónde queda
// cada foto. Quien sube y pide las URLs es datos/trabajo.js y datos/fotos.js; quien dibuja, ui/fotos.js.

/** Lo más que se acepta de entrada, antes de achicarla: una foto de teléfono pesa unos MB. */
export const FOTO_MAX_ENTRADA = 20 * 1024 * 1024;
/** Lo que deja pasar el bucket `fotos` (S16): 512 KB y estos dos tipos. */
export const FOTO_MAX_SALIDA = 524288;
export const FOTO_TIPOS = ['image/webp', 'image/jpeg'];
/** Lado, en px, del cuadrado al que se achica. */
export const FOTO_LADO = 256;

const EXTENSION = { 'image/webp': 'webp', 'image/jpeg': 'jpg' };

/**
 * Dónde queda la foto de una persona: `personas/<id>.webp` (o `.jpg` si el navegador no sabe webp). Los ids con
 * caracteres que Storage pide evitar (`ig:uno`, espacios…) se escriben como `_` y su código en hexadecimal.
 * @param {string} id @param {string} [tipo]
 */
export const rutaFoto = (id, tipo = 'image/webp') =>
  `personas/${String(id).replace(/[^A-Za-z0-9._-]/g, c => '_' + c.charCodeAt(0).toString(16) + '_')}.${EXTENSION[tipo] || 'webp'}`;

/**
 * El archivo que eligió la persona, antes de procesarlo: ¿es una imagen y no es enorme? Devuelve el mensaje
 * para la persona, o null si sirve.
 * @param {{type: string, size: number}} archivo
 * @returns {string | null}
 */
export const validarEntrada = archivo => {
  if (!/^image\//.test(archivo.type || '')) return 'Ese archivo no es una imagen. Sube una foto (JPG, PNG o WebP).';
  if (archivo.size > FOTO_MAX_ENTRADA) return `La imagen pesa ${Math.ceil(archivo.size / 1048576)} MB y el máximo es ${FOTO_MAX_ENTRADA / 1048576} MB.`;
  return null;
};

/**
 * La foto ya achicada, lista para subir: tipo y tamaño que acepta el bucket.
 * @param {{type: string, size: number}} blob
 * @returns {string | null}
 */
export const validarSalida = blob => {
  if (!FOTO_TIPOS.includes(blob.type)) return 'Este navegador no pudo preparar la foto en WebP ni en JPG.';
  if (blob.size > FOTO_MAX_SALIDA) return `La foto pesa ${Math.ceil(blob.size / 1024)} KB y el máximo es ${FOTO_MAX_SALIDA / 1024} KB.`;
  return null;
};

/**
 * Una foto guardada como data URL (lo que dejaba el editor hasta S19) → su tipo y sus bytes en base64.
 * @param {unknown} data
 * @returns {{tipo: string, base64: string} | null}
 */
export const separarDataUrl = data => {
  const m = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(typeof data === 'string' ? data : '');
  return m ? { tipo: m[1].toLowerCase(), base64: m[2] } : null;
};
