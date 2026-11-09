# S65 — Claves y sesiones

**Rama:** `s65-claves-y-sesiones` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S65`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S18 y S59), `docs/PRD-v4-entrega.md` y este archivo, y ejecuta S65. Skills `supabase` y los criterios
> de `security-review`. **La política de clave no se toca:** 6 o más, sin caracteres obligatorios.

## Qué hacer (decisiones P2 y P4 del PRD)
1. **Sin "¿Olvidaste tu contraseña?"** (H-seg 4, U7). Las cuentas son `usuario@vonraab.com` sin buzón real: el correo
   no llega y, si alguien creara ese buzón en Workspace, tomaría la cuenta. En la pantalla de acceso, el enlace pasa a
   un texto: "¿Olvidaste tu contraseña? Pídele a un admin del equipo que te la cambie (Ajustes → Usuarios)". Las
   pantallas `accOlvido`/`accNueva` y `recuperarClave` de `src/datos/sesion.js` se retiran junto con sus tests; el
   flujo de "contraseña nueva" por link de correo deja de existir. Documenta en `docs/supabase.md` que el Redirect URL
   de recuperación ya no hace falta.
2. **"Cambiar mi contraseña"** dentro del Radar (U7): en el menú de la sesión o en Más (en A y en B, es de todos):
   clave actual (se verifica volviendo a entrar con `signInWithPassword`), clave nueva de 6 o más, "Mostrar";
   reutiliza `cambiarClave`. Mensajes claros; nunca se loguea la clave.
3. **Cambiar la clave de alguien cierra sus sesiones** (H-seg 1, P4): en `cambiar_clave` de la Edge Function
   (`manejador.js`/`repo.js`), además de `updateUserById`, borrar las sesiones del usuario. Hazlo con una función
   `private.cerrar_sesiones(uuid)` security definer, `search_path = ''`, EXECUTE solo para `service_role`, que hace
   `delete from auth.sessions where user_id = $1`; la función la llama por RPC con el cliente de la clave secreta.
   Cuando uno se cambia su propia clave (punto 2) la sesión actual se conserva. pgTAP: `authenticated` no puede
   ejecutarla. E2E: el admin cambia la clave de `pruebavonraab`; una segunda página con la sesión vieja de esa cuenta
   pierde el acceso al recargar.
4. **Cuenta de Auth sin fila en `miembros`** (H-bug 19): crear ese usuario responde "ya existe" pero no aparece en la
   lista. En `crear`, ante `email_exists` sin miembro, buscar el id en Auth y crear la fila de `miembros` con el rol
   pedido (y poner la clave que se escribió). Test unitario del manejador.
5. La función **no se despliega desde el slice**: quien administra Supabase corre
   `npx supabase functions deploy admin-usuarios`. Deja la nota en "Notas de ejecución".

## Criterios de aceptación
- [ ] Unitarios del manejador y de la pantalla; pgTAP de `private.cerrar_sesiones`; E2E de los puntos 2 y 3.
- [ ] `pruebas/s18-*` y `s59-*` ajustados (la recuperación por correo ya no existe) y en verde.
- [ ] La evidencia de HECHO es `pruebas/s65-*.spec.mjs` en `main`. Ninguna clave en logs. CI en verde. `CLAUDE.md` al día.

## Notas de ejecución

- **Cerrar sesiones (H-seg 1):** `private.cerrar_sesiones(uuid)` es como pedía el slice (security definer,
  `search_path = ''`, EXECUTE solo `service_role`, `delete from auth.sessions where user_id = $1`; devuelve cuántas
  borró). Como `private` no está expuesto en la Data API (y no debe estarlo), la Edge Function no la puede llamar por
  RPC directo: la puerta es `public.cerrar_sesiones(uuid)`, security invoker y también solo para `service_role`
  (la migración da `usage` en `private` a `service_role`). pgTAP: `11_cerrar_sesiones.test.sql` (permisos de anon,
  authenticated —aunque sea admin— y PUBLIC; borra solo las sesiones de esa cuenta y sus refresh tokens en cascada).
- **El access token ya emitido sigue firmado hasta que vence** (`jwt_expiry`, 1 h): ninguna función lo corta. Por eso
  `sesionActual` (al abrir o recargar) le pregunta a Auth con `getUser`; Auth responde `session_not_found` y la app
  borra la sesión del navegador y pide entrar. Una pestaña que sigue abierta sin recargar pierde el acceso cuando
  intenta renovar el token (como mucho, en una hora). Sin red no se bota a nadie (solo 401/403 o sesión inexistente).
- **La propia clave no se cambia desde Usuarios:** cerrar todas las sesiones cerraría también la del admin que la
  cambia. La función responde 400 ("se cambia en «Cambiar mi contraseña»") y el botón de la fila "tú" queda
  deshabilitado. "Cambiar mi contraseña" usa `updateUser`, que conserva la sesión en uso.
- **"Cambiar mi contraseña"** va en el menú Más (grupo "Tus datos", antes de Salir), en A y en B, como `<dialog>`
  modal (`showModal`: foco atrapado, Esc cierra). Verificar la actual con `signInWithPassword` reemplaza la sesión
  del navegador por una nueva de la misma cuenta (es transparente); además pide que la nueva sea distinta de la
  actual. La política no cambió: 6 o más, sin caracteres obligatorios. Ojo para **S71 (CAPTCHA)**: con Turnstile
  activo, ese `signInWithPassword` también necesitará el token del CAPTCHA.
- **Sin recuperación por correo:** además de las pantallas y funciones, `detectSessionInUrl` quedó en `false` (un
  enlace con tokens en el hash ya no inicia sesión). Los dos tests de recuperación de `s18-login-datos` se retiraron
  y los reemplazan los de s65. `docs/supabase.md` dice que las Redirect URLs y el SMTP ya no hacen falta.
  `docs/despliegue.md` todavía menciona "¿Olvidaste tu contraseña?" en dos líneas: no lo toqué porque S70 lo está
  editando en paralelo; lo cierra S74 (documentación de entrega).
- **Cuenta sin fila en `miembros` (H-bug 19):** `crear` ante `email_exists` busca el id con `repo.cuentaPorEmail`
  (paginando `listUsers`), le pone la clave escrita (`same_password` no es error acá), crea la fila con el rol pedido
  y cierra sus sesiones. Si la fila falla, no borra la cuenta: no la creó ese pedido.
- **E2E:** el slice nombraba la cuenta `pruebavonraab`, que no existe en el seed. Cambiarle la clave a un usuario del
  seed rompería los demás tests (todos comparten sus sesiones del globalSetup), así que el test crea cuentas
  sintéticas `e2e.s65.*` por la función y las elimina al final.
- **Despliegue (lo hace quien administra Supabase, no el slice):** aplicar la migración `cerrar_sesiones` y volver a
  desplegar la función con `npx supabase functions deploy admin-usuarios`. Hasta desplegarla, la función vieja no
  cierra sesiones ni recupera cuentas sin fila (el resto del slice funciona igual).
