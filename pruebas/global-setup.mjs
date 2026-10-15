// globalSetup de Playwright (S18): entra una vez por rol en el Supabase local y deja las sesiones para
// los workers (ver pruebas/sesiones.mjs). Si el Supabase local no está, falla acá con un mensaje claro.
import { USUARIOS, entrarPorApi, supabaseLocal } from './sesiones.mjs';

export default async () => {
  supabaseLocal();
  const sesiones = {};
  for (const [rol, email] of Object.entries(USUARIOS)) sesiones[rol] = await entrarPorApi(email);
  process.env.__RADAR_SESIONES = JSON.stringify(sesiones);
};
