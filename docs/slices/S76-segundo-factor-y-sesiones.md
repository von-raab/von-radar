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
