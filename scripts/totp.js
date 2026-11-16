// S76: códigos TOTP (RFC 6238: SHA-1, 6 dígitos, 30 segundos), los mismos que da una app como Google Authenticator.
// Solo para los E2E (pruebas/s76-*.spec.mjs): con la clave que entrega Supabase Auth al activar el código, el test
// calcula el código como lo haría el teléfono. Sin dependencias: node:crypto.
import { createHmac } from 'node:crypto';

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Base32 (RFC 4648) → bytes. Ignora espacios, mayúsculas/minúsculas y el relleno "=".
 * @param {string} texto
 * @returns {Buffer}
 */
export const base32 = (texto) => {
  const limpio = String(texto).toUpperCase().replace(/[\s=]/g, '');
  let bits = 0, valor = 0;
  const out = [];
  for (const c of limpio) {
    const i = ALFABETO.indexOf(c);
    if (i < 0) throw new Error('la clave no es base32');
    valor = (valor << 5) | i; bits += 5;
    if (bits >= 8) { out.push((valor >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Buffer.from(out);
};

/**
 * @param {string} secreto la clave en base32
 * @param {number} [ahora] ms
 * @returns {string} 6 dígitos
 */
export const codigoTotp = (secreto, ahora = Date.now()) => {
  const paso = Math.floor(ahora / 1000 / 30);
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(paso));
  const h = createHmac('sha1', base32(secreto)).update(contador).digest();
  const o = h[h.length - 1] & 0x0f;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
};
