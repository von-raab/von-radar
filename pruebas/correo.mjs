// S80: el buzón de pruebas del Supabase local (Mailpit, puerto 54324): ahí caen los correos que manda Auth (la
// invitación y la recuperación, con las plantillas de supabase/templates/). Ningún correo sale de la máquina. Los E2E
// leen de acá el enlace, como haría la persona al abrir su correo. Corre en Node.
const MAILPIT = (process.env.MAILPIT_URL || 'http://127.0.0.1:54324').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(MAILPIT)) throw new Error('El buzón de pruebas tiene que ser local.');

const pedir = async (ruta) => {
  const r = await fetch(`${MAILPIT}${ruta}`).catch(() => null);
  if (!r?.ok) return null;
  return r.json().catch(() => null);
};

/**
 * Espera el próximo correo para `email` que no esté en `vistos` (los ID ya leídos) y devuelve su asunto, su HTML y
 * el enlace a /crear-clave que trae (token_hash y type). Falla con un mensaje claro si no llega.
 * @param {string} email @param {{vistos?: Set<string>, espera?: number}} [opciones]
 */
export const correoPara = async (email, { vistos = new Set(), espera = 30_000 } = {}) => {
  const hasta = Date.now() + espera;
  let respondio = false;
  while (Date.now() < hasta) {
    const lista = await pedir(`/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    if (lista) respondio = true;
    const nuevo = (lista?.messages || []).find(m => !vistos.has(m.ID));
    if (nuevo) {
      const m = await pedir(`/api/v1/message/${nuevo.ID}`);
      if (m) {
        vistos.add(nuevo.ID);
        const html = String(m.HTML || '');
        const e = html.match(/href="([^"]*\/crear-clave\?token_hash=([^&"]+)&(?:amp;)?type=(invite|recovery))"/);
        return { id: nuevo.ID, asunto: String(m.Subject || ''), html, texto: String(m.Text || ''),
          enlace: e ? { url: e[1].replace(/&amp;/g, '&'), token_hash: decodeURIComponent(e[2]), type: e[3] } : null };
      }
    }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(respondio ? 'no llegó el correo al buzón de pruebas (Mailpit)'
    : `el buzón de pruebas (Mailpit) no responde en ${MAILPIT}: ¿supabase start lo excluye?`);
};
