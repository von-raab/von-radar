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

**Corrección tras la revisión del PR #94 (2026-11-12).** Cuatro revisores, 14 hallazgos (con duplicados); cada uno
confirmado contra el código real (supabase-js 2.118, GoTrue en `master`: `FindUsersInAudience` sin `Eager`,
`adminUserDeleteFactor` → `DowngradeSessionsToAAL1`, `UserUpdate` → `insufficient_aal`, `UpdatePassword` →
`LogoutAllExceptMe`) y, lo de base, con un Postgres 17 local con pgTAP y una imitación mínima de Supabase (todas las
migraciones y los 26 pgTAP en verde; solo `pg_cron está instalada` falla, porque no está en el Mac). Lo corregido:

1. **La clave sola de quien tiene código no es nada (base).** `private.es_miembro()` ya no miraba el `aal`: una sesión
   aal1 de alguien con código seguía siendo miembro completo por la Data API (contactos, campañas, propuestas,
   Storage, Realtime, RPC). Ahora, con un factor TOTP verificado en `auth.mfa_factors`, exige `aal2` en el JWT; sin
   código, como siempre; un factor sin verificar no cuenta. `rol_actual()` sigue a `es_miembro()` (null si no es
   miembro). Sigue `stable` + `security definer` + `search_path = ''`, en las políticas va como `(select …)`: una
   consulta por sentencia, con índice en `auth.mfa_factors (user_id, created_at)`. La fila propia de `miembros` se ve
   igual con aal1 (la app la necesita para pedir el código). pgTAP: sección 5 de `14_segundo_factor.test.sql`.
2. **La migración deja `exigir_codigo_admins = false` en la fila existente** (el default de la columna sigue en
   `true`). Si la encendiera, entre el `db push` y el deploy ningún admin podría administrar. Orden en runbook §9:
   push, deploy, cada admin activa su código en Mi cuenta, un admin enciende la exigencia en Ajustes → Seguridad.
3. **`con_codigo` siempre era false:** `auth.admin.listUsers` no trae los factores. `repo.datosDeCuentas(ids)` los
   lee con `auth.admin.mfa.listFactors({userId})` por cada miembro con cuenta, en paralelo (`repo.test.js`, con la
   forma real de la respuesta). Sin eso, "Quitar código" no aparecía nunca.
4. **`quitar_factor` cierra las sesiones:** GoTrue solo las baja a aal1 al borrar el factor (el teléfono perdido
   seguía adentro). Ahora llama a `cerrar_sesiones` como `cambiar_clave`; si no puede, 500 que lo dice.
5. **"Cambiar mi contraseña" (S65) se rompía para quien tiene código:** el `signInWithPassword` de la verificación
   reemplazaba la sesión aal2 por una aal1 y `updateUser` fallaba con `insufficient_aal` (y la pestaña perdía lo de
   admin). La verificación va ahora en `clienteDesechable()` de `datos/cliente.js` (sin persistencia, otra
   `storageKey`), se cierra con `signOut({scope: 'local'})` y `updateUser` usa la sesión de siempre. Unitarios en
   `sesion-servidor.test.js`; E2E nuevo en `s76-segundo-factor-compartida` (admin con código cambia su clave y sigue
   en aal2).
6. **E2E que se rompían:** S18 "sin membresía" (ahora `arranque.js` lee la membresía primero y recién con ella
   `leerSeguridad()` y `estadoCodigo()`, en paralelo), S19 `localStorage` (`inactividad.js` es la segunda excepción,
   también en CLAUDE.md), `fill('100')` con `maxlength=2` quedaba en `10` (probado con Playwright: ahora `99`).
7. **"Exportar de este navegador" exportaba `radar_ultima_actividad`:** esa marca y `radar_cierre_inactividad` van a
   `EXP_DISPOSITIVO` (E2E de S11 ampliado).
8. **Secuestro del enrolamiento:** documentado en runbook §2 y manual cap. 2 y 12 (si alguien ve un código que no
   activó: primero Cambiar clave, después Quitar código; y activar el código apenas se entra, también tras crear un
   admin o quitar un código). No se agregó el trigger de auditoría sobre `auth.mfa_factors` (fuera del alcance).

Sin cambios en la política de claves. E2E sin correr (sin Docker, Actions en pausa); pgTAP corrido en local.
