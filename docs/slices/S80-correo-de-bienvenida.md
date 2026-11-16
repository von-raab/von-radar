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

## Notas de ejecución (2026-11-16)

**Cambio de decisión del usuario durante el slice: no se usa Resend.** Los correos salen del buzón real de la agencia
(Google Workspace) y **los manda Supabase Auth con el SMTP del proyecto**. Lo que cambia respecto de lo escrito arriba:

- **Punto 1 y 5.** La función no genera el enlace (`generateLink`) ni manda nada: al crear llama a
  `auth.admin.inviteUserByEmail` (Auth crea la cuenta sin clave y manda la invitación) y, para reenviar,
  `auth.resetPasswordForEmail` si la cuenta ya está confirmada o la invitación de nuevo si nunca la usó. El tope de 5
  por usuario por hora sigue en la función (filas `admin_enviar_enlace` de `actividad`, sin migración).
- **Punto 3.** El HTML de marca son **plantillas de Auth versionadas**: `supabase/templates/invitacion.html` y
  `recuperacion.html`, referenciadas en `supabase/config.toml`. No existe `correo.js`. **Sin versión de texto plano**
  (las plantillas de Auth son solo HTML) y **sin el nombre de la persona** (la plantilla solo conoce el correo:
  saluda "Hola" y muestra la cuenta). El enlace es `{{ .SiteURL }}/crear-clave?token_hash={{ .TokenHash }}&type=…`:
  sale del **Site URL** de Auth, no del origen desde donde lo pidió el admin.
- **Punto 4.** Sin `RESEND_API_KEY` ni `CORREO_REMITENTE`: no hay secretos nuevos. Sin SMTP configurado, Auth responde
  `email_address_not_authorized` y la función lo traduce a "El correo no está configurado en Supabase (falta el SMTP)";
  la pantalla abre "Sin correo: definir una clave ahora".
- **E2E.** No hay `CORREO_MODO=prueba`: los correos caen en el buzón de pruebas del Supabase local (Mailpit) y el test
  lee el enlace de ahí (`pruebas/correo.mjs`). La CI dejó de excluir `mailpit` de `supabase start`. Ningún modo de
  prueba en el código de producción.
- **"Lo que hace el usuario".** Ya no es Resend ni DNS de Resend: contraseña de aplicación del buzón, SMTP y plantillas
  en el panel de Auth, "Email OTP Expiration" = 86400, Site URL, y desplegar la función (`docs/despliegue.md`, paso 7).

Decisiones tomadas:

- La fila de `miembros` se guarda **antes** de invitar: el hook `before_user_created` solo deja crear cuentas de
  miembros. Si el correo falla se restaura lo que había (y se borra la cuenta sin confirmar que hubiera quedado).
- `cambiar_clave` ahora también confirma la cuenta: a una persona invitada que nunca abrió su correo se le puede poner
  una clave a mano y entra.
- Al crear la contraseña la página cierra todas las sesiones de la cuenta (`signOut` global) y muestra "Entrar al
  Radar" (un botón, sin redirección automática).
- Con código de verificación (S76) la página lo pide antes de cambiar la contraseña (y Auth rechaza el cambio sin él).
- `email_sent = 30` en `config.toml` (era 2), por si la CLI aplica el tope en local.

Sin verificar acá (no hay Docker; la CI está en pausa): los E2E (`s80-correo-de-bienvenida`, y los cambios en `s59`,
`s65` y `s12`). En particular quedan por confirmar en la primera corrida: que Mailpit responda en `127.0.0.1:54324` con
su API `/api/v1/search` y `/api/v1/message/<id>`, que Auth aplique las plantillas de `config.toml`, y que la invitación
pase el hook con la fila de `miembros` ya escrita. Sin cambios en la base: no hay migraciones ni pgTAP nuevos.

Por confirmar el día del despliegue: que con el CAPTCHA activo (S71) `resetPasswordForEmail` hecho con la clave secreta
no pida CAPTCHA (Auth lo omite para pedidos de admin), y el tope diario vigente de Gmail.

La skill `diseno-vonraab` pide leer el espacio de la marca con la herramienta `Projects`, que no estaba disponible en
esta sesión: el diseño usa la línea de la versión B del Radar (`publico.css`: hueso, tinta casi negra, amarillo solo en
la marca y el botón, esquinas redondas). **Pieza aprobada el 2026-11-16** (correo de bienvenida y de reenvío, tal como
están en `supabase/templates/`), sin correcciones. Falta su registro en el banco de aciertos del proyecto Design
(`diseno/03-banco-de-aciertos.md`, paso 6 de la skill `diseno-vonraab`), que necesita la herramienta `Projects` de claude.ai.
