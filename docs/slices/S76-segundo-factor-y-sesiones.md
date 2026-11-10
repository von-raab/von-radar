# S76 — Segundo factor para admins y sesiones

**Rama:** `s76-segundo-factor` · **Requiere:** S75

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S76`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S18, S59, S65), `docs/PRD-v4-entrega.md` §6 y este archivo. Skills `supabase` (MFA: `search_docs`
> "mfa totp aal2"), `superpowers:test-driven-development`, criterios de `security-review`, `design:ux-copy`.
> **La política de claves no cambia** (6 o más, sin reglas).

## Qué hacer
1. **Código de 6 dígitos (TOTP) para los admins.** Con Supabase Auth MFA (TOTP, incluido en el plan gratis):
   - Un admin sin factor, al entrar, ve "Activa tu código de verificación": QR + clave para copiar, y confirma con un
     código de la app (Google Authenticator, 1Password, etc.). Sin eso no pasa del login. `equipo` puede activarlo
     desde "Mi cuenta" en el menú Más, pero no se le exige.
   - Con factor activo, después de la clave se pide el código (sesión AAL2).
   - La Edge Function `admin-usuarios` exige `aal2` en el JWT de quien llama; si no, 403 con "Confirma tu código de
     verificación para administrar usuarios".
   - Ajustes → Usuarios: un admin puede **quitar el factor** de otra persona que perdió el teléfono (acción
     `quitar_factor` en la función, con `auth.admin.mfa.deleteFactor`). Nadie se queda afuera: siempre hay otro admin.
   - Un interruptor solo para admin en Ajustes, "Exigir código a los admins" (en `config_equipo`, por defecto
     encendido), para poder apagarlo si la agencia lo prefiere. Si se apaga, la función no exige `aal2`.
2. **Cierre por inactividad:** 12 horas sin uso (sin clics ni teclas en el Radar) → cierra la sesión en ese aparato
   con el aviso "Cerramos tu sesión por inactividad". Valor en `config_equipo`, editable por admin (entre 1 y 72 h).
3. **"Cerrar mis otras sesiones"** en "Mi cuenta": `signOut({ scope: 'others' })`.
4. **Registro de acciones de admin:** cada acción de `admin-usuarios` (crear, cambiar clave, cambiar rol, eliminar,
   quitar factor) deja una fila en `actividad` con tipo `admin_*`, quién la hizo y a qué usuario (solo el nombre de
   usuario, nunca la clave). Se ve en Auditoría (solo admin).

## Criterios de aceptación
- [ ] Unitarios de la lógica (cuándo exigir el código, inactividad) y del manejador (aal2, quitar factor, registro);
  pgTAP si hay migración; E2E con un factor TOTP sintético (generar el código con el secreto del enrolamiento).
- [ ] La función no se despliega desde el slice; la migración, si hay, la aplica quien administra antes del merge.
- [ ] Manual (`docs/manual-del-radar.md` cap. 1, 2 y 12) y runbook §2 actualizados: cómo activar el código, qué hacer
  si alguien pierde el teléfono.
- [ ] La evidencia de HECHO es `pruebas/s76-*.spec.mjs` en `main`.

## Notas de ejecución

**Rama `s76-segundo-factor`, 2026-11-10.** GitHub Actions estaba en pausa (cuota del mes agotada): la CI no corrió en
el PR. Verificado en local: `npm run lint` (0 errores), `npx vitest run`, `npm run build` y
`node scripts/chequeo-datos.js`. Sin Docker: los E2E y el pgTAP están escritos pero **no se corrieron**; corren en la
CI cuando vuelva.

Qué quedó:
1. **TOTP para admins.** Pantalla de acceso: `#accCodigo` (pedir el código) y `#accActivar` (QR + clave para copiar,
   admin sin código con la exigencia encendida); nada se carga hasta que la sesión es `aal2` (`pasoDeCodigo`).
   `equipo` lo activa por gusto en **Más → Mi cuenta**. API de supabase-js 2.118 consultada en la doc de Supabase:
   `mfa.enroll({factorType: 'totp', friendlyName, issuer})`, `mfa.challengeAndVerify`,
   `mfa.getAuthenticatorAssuranceLevel`, `mfa.listFactors` (`all` y `totp`), `auth.admin.mfa.listFactors/deleteFactor`.
   La función `admin-usuarios` lee el `aal` del JWT después de validarlo con `getUser` (`aalDelToken`) y responde 403
   "Confirma tu código de verificación para administrar usuarios" si se exige; `quitar_factor` borra los factores de
   otra persona (Auth cierra sus sesiones); `listar` suma `con_codigo`.
   **Más allá del slice, por correctitud:** con la exigencia encendida, `private.rol_actual()` cuenta como `equipo` a
   un admin sin `aal2`. Si no, la clave sola de un admin seguía sirviendo para todo lo de admin por la Data API (y para
   apagar la exigencia y luego usar la función). Así el interruptor solo lo apaga un admin con código.
2. **Inactividad:** `src/inactividad.js` (marca en `localStorage`, compartida entre pestañas) con las horas de
   `config_equipo.inactividad_horas` (Ajustes → Seguridad, 1–72). Se revisa al abrir, cada minuto y al volver a la
   pestaña. `auth.sessions.inactivity_timeout` de Supabase es de Pro: no se usa.
3. **"Cerrar mis otras sesiones"** en Mi cuenta (`signOut({scope: 'others'})`).
4. **Registro:** cada acción que cambia algo deja `admin_crear`, `admin_cambiar_clave`, `admin_cambiar_rol`,
   `admin_eliminar` o `admin_quitar_factor` en `actividad` (detalle: solo `usuario` y, si aplica, `rol`). Si el
   registro falla, la acción ya hecha no se deshace (queda un `console.error` sin datos). La API ya no acepta tipos
   `admin_*` de un miembro. Se ven en Auditoría (B) como "Acciones de admin" de la persona elegida.

Nadie se queda afuera: otro admin quita el código en Usuarios; si es el único admin, runbook §2 trae el SQL
(`auth.mfa_factors` y apagar la exigencia). El seed local deja la exigencia **apagada** (las sesiones de los E2E son
aal1); `pruebas/s76-segundo-factor-compartida.spec.mjs` la enciende en el proyecto `segundo-factor` (al final, en
serie) y la vuelve a apagar (con la clave secreta del stack local como último recurso). `supabase/config.toml`
enciende TOTP (estaba apagado en local; en el proyecto real viene encendido).

**Antes de mergear (quien administra Supabase):** `npx supabase db push` (migración `segundo_factor_admins`) y
`npx supabase functions deploy admin-usuarios`; revisar **Authentication → Multi-Factor → TOTP** habilitado. Ojo con
el orden: si la migración llega sin la función nueva, la función vieja sigue sin pedir `aal2` (no rompe); si llega la
función sin la migración, `exigirCodigo` no lee la columna y exige el código (falla cerrada). Apenas esté en
producción, **cada admin entra y activa su código** (runbook §2). La cuenta de la vigía tiene que ser `equipo`.

No hecho: E2E y pgTAP sin correr (Actions en pausa, sin Docker local). No se agregaron dependencias.
