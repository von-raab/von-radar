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

## Notas de ejecución

- **Dónde queda la sesión.** `src/datos/cliente.js` le pasa a supabase-js el `storage` de `crearAlmacenSesion`
  (`src/calculo/sesion.js`): con la casilla marcada, localStorage; sin marcar, sessionStorage. La preferencia
  (`radar_mantener_sesion`, `'0'` = sin mantener) se lee antes de crear el cliente y `arranque.js` la cambia con
  `elegirMantener` justo antes de `entrar`. Guardar en un almacenamiento borra del otro: al entrar sin mantener no
  queda una sesión vieja en localStorage. Si el navegador no deja guardar, la sesión vive en memoria esa página.
- **Los 30 días** se cuentan en el aparato desde `radar_sesion_desde` (se anota al entrar con la clave). Una sesión
  que ya estaba abierta antes de S82 no tiene marca: se toma del `amr` del access token (cuándo se entró con la
  clave), así que no gana 30 días extra por el deploy. Se revisa al abrir y cada 10 minutos con el Radar abierto.
  Es un control del navegador (como la inactividad de S76), no del servidor: Supabase solo corta sesiones por tiempo
  en el plan Pro.
- **Sin mantener** no se guarda la copia local de S45 en ese aparato (más que borrarla al cerrar, que el navegador no
  garantiza): `borrarCopia()` al abrir, que además impide que la carga o los cambios en vivo la vuelvan a guardar.
- **sessionStorage es por pestaña:** sin mantener, una pestaña nueva pide entrar de nuevo. Es lo que se quiere en un
  computador compartido; está dicho en el manual.
- **La limpieza de la base** borra las sesiones sin uso hace más de `greatest(30, sesion_dias)` días: si un admin sube
  los días a 90, la limpieza espera 90 para no cortar una sesión mantenida antes de lo que promete Ajustes. Con 30 o
  menos, 30 como pide el slice. "Sin uso" = la última renovación del token (`refreshed_at`) o, si nunca renovó, su
  creación.
- **Los E2E de inactividad de S76** ahora abren con `mantener: false` (`pruebas/codigo.mjs`): con la casilla marcada
  ya no hay cierre por inactividad. Los demás E2E no cambian (siguen inyectando `radar-sesion` en localStorage, que
  es el caso "mantener").
- **Verificación local** (la CI está en pausa y no hay Docker): unitarios, lint, build y `chequeo-datos` en verde;
  pgTAP entero contra un Postgres 17 temporal con una imitación mínima de Supabase (todo verde salvo los dos
  `has_extension('pg_cron')`, el de S69 y el de este slice, porque la imitación no tiene la extensión); y la pantalla
  recorrida con Playwright contra un Supabase de mentira (casilla en A y en B a 1280 y 390 px, entrar marcada y sin
  marcar, vencida a los 31 días, vencida con el Radar abierto, inactividad sin mantener, base sin la columna y
  Ajustes → Seguridad). Los E2E de `pruebas/` **no corrieron**: necesitan el Supabase local.
