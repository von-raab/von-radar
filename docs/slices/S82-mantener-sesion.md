# S82 — "Mantener mi sesión iniciada"

**Rama:** `s82-mantener-sesion` · **Base:** `integracion-v4`

## Qué hacer (pedido del usuario, 2026-11-16)
En la pantalla de acceso, una casilla **"Mantener mi sesión iniciada en este equipo"**, marcada por defecto.
- **Marcada:** la sesión se guarda como hoy (localStorage), no aplica el cierre por inactividad de S76 y dura como
  máximo **30 días** desde que se entró (después pide la clave de nuevo, con el aviso "Pasaron 30 días: vuelve a entrar").
- **Sin marcar:** la sesión vive en `sessionStorage` (se va al cerrar el navegador) y aplica el cierre por
  inactividad (12 h o lo que diga Ajustes → Seguridad). Texto de ayuda: "Desmárcala en un computador compartido".
- La elección se recuerda en el aparato. El segundo factor no cambia: quien tiene código lo sigue necesitando al entrar.
- El máximo de días es configurable por un admin en Ajustes → Seguridad (1 a 90, por defecto 30), en `config_equipo`.
- Implementación: el almacenamiento de la sesión lo decide `src/datos/cliente.js` (un `storage` propio que delega
  en localStorage o sessionStorage según la preferencia, leída antes de crear el cliente); lógica pura en
  `src/calculo/sesion.js` (cuándo vence, qué almacenamiento) con test. La copia local de IndexedDB (S45) se borra al
  cerrar una sesión "sin mantener". Los E2E existentes (que inyectan `radar-sesion` en localStorage) siguen pasando.
- Además, una vez: migración que borra las sesiones de Auth sin uso hace más de 30 días (función `private`, solo
  service_role; job diario de pg_cron), para que no se acumulen.

## Criterios
- [ ] Unitarios, pgTAP y E2E `pruebas/s82-*.spec.mjs`. Manual cap. 1 y 2 y runbook §2 al día.
