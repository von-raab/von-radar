# S75 — Remates de la verificación

**Rama:** `s75-remates` · **Requiere:** S74

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S75`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v4-entrega.md`, `docs/runbook.md` y este archivo, y ejecuta S75. TDD; lo del equipo solo en B.

## Por qué
El 2026-11-10 se verificó contra `main` que los 79 hallazgos de la auditoría quedaron cerrados (57 cerrados con
evidencia). La verificación dejó estos cabos sueltos de código. Uno es de proceso: `main` nunca corre la CI después
de un merge automático, y el 2026-11-09 producción quedó sin cargar porque una migración no estaba aplicada.

## Qué hacer
1. **CI en `main` después de cada merge automático.** El merge de `merge-automatico.yml` usa `GITHUB_TOKEN`, y un
   push con ese token no dispara `ci.yml` ni `supabase.yml`. Agrega `workflow_dispatch` a `ci.yml` y, al final del
   job de merge, `gh workflow run ci.yml --ref main` y `gh workflow run supabase.yml --ref main` (los
   `workflow_dispatch` hechos con `GITHUB_TOKEN` sí crean corridas; permiso `actions: write` solo en ese job).
   Test en `scripts/workflows.test.js`.
2. **Un PR con migraciones no entra solo.** Si el PR toca `supabase/migrations/` o `supabase/functions/`, el merge
   automático no lo mergea salvo que también tenga la etiqueta `migraciones-aplicadas` (la pone quien aplicó
   `npx supabase db push` y, si cambió, desplegó la función). Si falta, comenta una vez en el PR qué hay que hacer.
   Test. Actualiza `docs/operacion.md` y `docs/runbook.md` §9 en una línea.
3. **Home:** los KPI "Campañas activas" y "Finalizadas" (`src/vistas/home.js`) excluyen las archivadas, como el resto.
4. **"No pudimos conectar con la base"** (`src/datos/cargar.js`): si Supabase no responde (no un error de red del
   aparato), di "El Radar no está respondiendo. Si sigue así, avísale a un admin (puede que la base esté en pausa)."
   Distingue `navigator.onLine === false` ("Revisa tu conexión") del resto. Test unitario de la elección del mensaje.
5. **Ayuda en el celular:** "Atajos y ayuda" y "Ver el tutorial" también en el menú Más de B (hoy `#bAyuda` se oculta
   bajo 700 px y no hay forma de abrirla en un teléfono).
6. **Manual dentro del Radar:** la agencia no tiene acceso al repo privado, así que el enlace del panel "?" a GitHub
   no le sirve. El build genera `manual.html` desde `docs/manual-del-radar.md` (script en `scripts/`, sin
   dependencias nuevas si un conversor mínimo de títulos, listas, negritas, código y tablas alcanza; si no, una
   dependencia fijada y dila en el PR), con los estilos de B, `noindex` y la CSP de siempre. Solo para quien tiene
   sesión no es posible (es estático): no pongas datos sensibles en el manual. El panel "?" enlaza `/manual.html`.
   Test del conversor con un fixture.
7. **`src/textos.test.js`** revisa también `src/publico/`, `src/arranque.js` y `src/datos/` (mensajes que ve la persona).
8. **Campaña importada:** si `c.origen !== 'radar'`, la vista explica en una línea por qué no se edita ("Viene del
   export de Lefty: se actualiza al importar").
9. **Copia local (S45):** sube la versión de esquema de `calculo/cache.js` para que una copia sin `archivada_en` se
   descarte. Test.
10. **Propuesta descartada:** `lista_publica`, `responder_lista` y `confirmar_lista` tratan el enlace de una
    propuesta `descartada` como cerrado: la página pública dice "Esta selección ya no está disponible". Migración
    nueva que solo reemplaza funciones (sin cambiar permisos), con pgTAP; E2E corto. `npx supabase migration new
    <nombre> < /dev/null`.
11. **La vigía con CAPTCHA:** si la pantalla de acceso muestra el CAPTCHA (`#accCaptcha` visible), la vigía no
    intenta entrar: comprueba que la página carga sin errores y que la API responde (como `supabase-sin-pausas`), y
    deja una `::notice` "CAPTCHA activo: la vigía no entra con sesión". `scripts/vigia.js errores` se salta igual,
    sin rojo. Tests en `scripts/vigia.test.js`. Actualiza el paso 6 de `docs/despliegue.md`.

## Criterios de aceptación
- [ ] Cada punto con su test (unitario, pgTAP o E2E) visto en rojo antes del arreglo. A no cambia.
- [ ] La evidencia de HECHO es `pruebas/s75-*.spec.mjs` en `main`. CI en verde (si relanzas, el workflow completo).
- [ ] La migración del punto 10 la aplica el usuario con `npx supabase db push` **antes** de mergear (regla del
  runbook §9): dilo en el PR. `CLAUDE.md` y las "Notas de ejecución" al día.
