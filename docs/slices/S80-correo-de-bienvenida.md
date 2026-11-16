# S80 — Correo de bienvenida para crear la contraseña

**Rama:** `s80-correo-de-bienvenida` · **Base:** `integracion-v4`

## Qué hacer (pedido del usuario, 2026-11-16; reemplaza la decisión P2 del PRD: ahora los buzones @vonraab.com son reales)
1. **Al crear un usuario** (Ajustes → Usuarios, solo admin) ya no se escribe la clave: se piden usuario (su correo
   `@vonraab.com`), nombre y rol, y la Edge Function `admin-usuarios` crea la cuenta sin clave utilizable, genera un
   enlace de un solo uso con `auth.admin.generateLink` y manda el correo. La opción "poner una clave a mano" queda
   como alternativa secundaria ("Sin correo: definir una clave ahora"), por si el correo falla.
2. **El enlace apunta al Radar**, no a Supabase: `https://<origen>/crear-clave?token_hash=…&type=…`. La página
   `crear-clave.html` (entrada aparte, como `publico.html`: sin la app, estilos de B, `noindex`, CSP de siempre) pide
   la contraseña dos veces (6 o más, sin reglas: política vigente) y recién al apretar "Crear contraseña" llama a
   `verifyOtp({ token_hash, type })` y `updateUser({ password })`; después lleva al login. Así un antivirus que abre
   el enlace no lo gasta. Estados: enlace vencido o usado ("Pídele a un admin que te lo reenvíe"), sin red.
3. **El correo** es HTML diseñado con la marca Von Raab (skill `anthropic-skills:diseno-vonraab`), con versión de
   texto plano, botón "Crear mi contraseña", el enlace escrito debajo, cuánto dura (24 h) y a quién avisar. HTML de
   correo de verdad: tablas, estilos en línea, sin imágenes externas ni fuentes web, se ve bien en Gmail claro y
   oscuro y a 360 px. La plantilla vive en `supabase/functions/admin-usuarios/correo.js` (pura, con test).
4. **Envío por Resend** desde la Edge Function (`fetch` a `https://api.resend.com/emails`), con los secretos
   `RESEND_API_KEY` y `CORREO_REMITENTE` (por ejemplo `Radar Von Raab <radar@vonraab.com>`) de Supabase. Sin clave
   configurada, la función responde claro ("El correo no está configurado") y la UI ofrece la clave a mano. Nunca se
   loguea el enlace ni el correo completo.
5. **Reenviar:** en la fila de cada usuario, "Enviar enlace para crear contraseña" (sirve también de "olvidé mi
   clave": lo pide la persona a un admin). Límite: 5 correos por usuario por hora.
6. `detectSessionInUrl` sigue en `false`; no vuelve "¿Olvidaste tu contraseña?" a la pantalla de acceso (solo cambia
   el texto: "Pídele a un admin que te reenvíe el enlace").
7. Con el segundo factor (S76): el enlace crea la clave, no salta el código; un admin con código lo sigue necesitando.

## Lo que hace el usuario (no el slice)
- En Resend: verificar el dominio `vonraab.com` (hoy figura "failed": faltan los registros DNS SPF/DKIM) y crear una
  API key solo de envío. En Supabase → Edge Functions → Secrets: `RESEND_API_KEY` y `CORREO_REMITENTE`.
- Desplegar la función y, en Auth → URL Configuration, confirmar el Site URL.

## Criterios
- [ ] Unitarios: plantilla (escapa el nombre, trae texto plano, sin recursos externos), manejador (crear con correo,
  reenviar, límite, sin clave configurada, falla de Resend no deja la cuenta a medias), página `crear-clave`.
- [ ] E2E `pruebas/s80-*.spec.mjs`: el admin crea un usuario; el test toma el enlace que la función devuelve solo en
  el Supabase local (`CORREO_MODO=prueba`), abre `/crear-clave`, crea la clave y entra. Enlace usado dos veces → mensaje.
- [ ] Runbook §2, manual cap. 1, 2 y 12, `docs/despliegue.md` (secretos y DNS) al día.
