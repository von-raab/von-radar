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
