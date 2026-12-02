# Estado del Radar

Una página: qué está en producción, qué falta subir y en qué orden, qué no se ha probado, qué está apagado y qué
espera una decisión del dueño. **Al 2026-12-02.** Quien cambie algo de esto, actualiza esta página.

## En producción hoy

- **App:** `https://von-radar.vercel.app` (Vercel publica `main`), en `308f418` (2026-11-16): el Radar antes de la v4.
- **Base** (Supabase `fxnohhtyhchxvjhpedzd`, consultada de solo lectura el 2026-11-23): **27 migraciones**, la última
  `20261110140035`; un job de pg_cron (`limpiar-errores-cliente`); sin `pg_net`; cinco tablas en Realtime.
- **Edge Functions:** solo `admin-usuarios` (versión 2).
- **GitHub Actions funciona de nuevo desde el 2026-12-01.** CI por PR: #107 (`integracion-v4` → `main`) y los
  borradores #111 (`mejoras`), #112 (`v5`) y #113 (`orden-archivos`), que solo corren la CI: no se mergean así.

## Qué falta subir, en este orden

Cada fila empieza cuando la anterior está mergeada en `main` y con su prueba de humo hecha. Sin CI en verde no se
mergea. Las ramas están apiladas: `main` → `integracion-v4` → `mejoras` → `v5` (cada una contiene a la anterior).

| # | Qué | Rama | Migraciones | Paso a paso | Producción después |
|---|---|---|---|---|---|
| 1 | v4: S76–S82, PR #92–#95 y arreglos | PR #107 (`integracion-v4`) | 11 | [salida-v4.md](salida-v4.md) | 38, última `20261117130347` |
| 2 | Mejoras de la auditoría | `mejoras` | 3 | [salida-mejoras.md](salida-mejoras.md) | 41, última `20261118133549` |
| 3 | v5: S83–S102, pulidos, revisión, v5.1, v5.2 (S110–S113), S118 y S119 | `v5` | 29 | [salida-v5.md](salida-v5.md) | 70, última `20261202132835` |

La v4 además despliega `admin-usuarios` y el correo de Auth; la v5, `captura` (apagada) y otra vez `admin-usuarios`.
S114–S117 ([PRD v5.2](PRD-v5-2.md) §7) van en `orden-archivos`. La cuenta al día: "Datos fijos" de cada salida.

## Paso a paso para subir todo

Lo hace el dev, en orden; un paso empieza cuando el anterior quedó en verde. **[Dueño]** = no se sigue sin el dueño.

1. **[Dueño] Supabase despierto ([runbook](runbook.md) §4) y un respaldo (SB-02).** Al 2026-12-02 está pausado y el
   plan gratis ya tiene sus 2 proyectos activos: pausar otro o pasar el Radar a Pro. Respaldo: runbook §6 o v4 paso 6.
2. **La CI de cada PR, en verde** (`gh pr checks <n>`; al 2026-12-02, los cuatro). Si algo falla: rama desde la suya.
3. **Los tres despliegues**, cada uno con su doc entero (CI, respaldo, migraciones con `--dry-run`, funciones, merge a
   mano con merge commit, prueba de humo): [v4](salida-v4.md) (27 → 38 migraciones), [mejoras](salida-mejoras.md)
   (→ 41) y [v5](salida-v5.md) (→ 70). El paso 1 de mejoras y de v5 trae lo que haya entrado a `main` desde la rama
   anterior. Los "Documentos al día" de los tres cierres se anotan y van juntos en un PR de docs al final (paso 7).
   **Antes de la v5**, tres arreglos de la revisión del 2026-12-02: el check `ediciones_sin_contacto` (S112) falla si
   alguien corrige un contacto con la v4 o `mejoras` publicadas (mover esas filas a `contactos` antes); `guardar_contacto`
   da la ficha sin tope ni registro (S119); `admin-usuarios`/`captura` no miran `sesion_dias` (S118). **[Dueño]** Auth: 9b.
4. **`orden-archivos` → `main`** (archivos partidos, typecheck y S114–S117; sin base ni funciones), desde el repo:
   `gh pr create --base main --head orden-archivos`, `gh pr checks <n> --watch` en verde y `gh pr merge <n> --merge`.
   Vercel publica solo: entrar, Home, Creadores, una ficha y una campaña, sin errores en la consola.
5. **Dependabot**, de a uno, con `@dependabot rebase`, la CI en verde y `gh pr merge <n> --merge`: #108 (Playwright,
   ESLint, Vite, Vitest), #109 (supabase-js 2.119.2) y #110 (read-excel-file). **#98** (CLI de Supabase 3.0.0, mayor):
   antes, leer sus notas de versión; no se mergea solo, va con su PR de adaptación ([salida-v4.md](salida-v4.md), 17).
6. **`bash scripts/limpiar-ramas.sh`** lista las ramas de origin ya contenidas en `main` (no borra nada). **[Dueño]**
   Con su sí: `bash scripts/limpiar-ramas.sh --borrar` (pide escribir `si`; nunca toca etiquetas).
7. **Solo `main`:** `integracion-v4`, `mejoras`, `v5` y `orden-archivos` salen en la lista del paso 6 y se borran ahí.
   **[Dueño]** Las cinco del 2026-10-14 que no están en `main` (con el `index.html` de antes de S23) se borran a mano
   con su sí: `git push origin --delete <rama>`. Al final, el PR de docs ([salida-v5.md](salida-v5.md), paso 10: ESTADO
   al día; `salida-*.md` y los PRD v4, v5 y v5.1 a [historia/](historia/README.md)) y, mergeado y borrada su rama,
   `git ls-remote --heads origin` muestra solo `main` (y la de #98, si sigue abierto).

## Qué NO se ha probado

- **Los E2E ya corrieron** (2026-12-02, CI de los cuatro PRs). A revisar: la línea de Mi día va bajo las alertas (S44).
- **La base contra un Supabase de verdad:** solo `scripts/base-local.sh`; el hook de registro, los advisors y la API,
  solo `supabase.yml`. **`captura`:** nunca pasó `deno check` ni habló con Supabase real ni con Apify.
- **Con lo real:** un lector de pantalla en las páginas públicas (S105), Realtime, el CAPTCHA y el SMTP de Auth, el
  proyecto pausado de verdad (S106) y el aviso "Hay una versión nueva del Radar" (R7) tras un deploy.
- **Operación:** el respaldo semanal, la vigía (sin corrida verde real, [runbook](runbook.md) §7) y "Supabase sin
  pausas"; y la medición de los 2 workers de la CI ([pruebas](arquitectura/pruebas.md)).

## Qué está apagado

- **La captura con Apify (S98–S102):** sin `APIFY_TOKEN` no llama a nada ([captura-automatica.md](captura-automatica.md)
  §11). **"Exigir código" a los admins:** cuando cada admin tenga su código ([salida-v4.md](salida-v4.md), 14).
- **Monitor externo:** no hay, por decisión del usuario (2026-11-24); avisa la vigía, cuando la CI tenga minutos.

## Decisiones pendientes del dueño

1. **Respaldo de producción** (SB-02): paso 1 de arriba. Ninguna salida toca la base sin uno.
2. **Consentimiento del formulario (SB-06): resuelto.** Decidido el 2026-12-01: opción A y las respuestas no se borran
   nunca. Hecho en `v5` por S110 (migración `formulario_sin_contactos`; sale con la v5).
3. **La pausa de Supabase (SB-03):** plan Pro o un ping externo. Mientras tanto, entrar al Radar una vez por semana.
4. **`contactos` por la API (SB-07): resuelto** el 2026-12-02: S119 en `v5`, con registro; sin tope en sus campañas.
5. **Borrar ramas** (pasos 6 y 7), **encender Apify** (topes: US$20 al mes, US$6 por campaña, US$2 por corrida), **el
   export de Lefty** (PRD v4 §4.3, S73) y, opcional, el respaldo con rol propio ([mejoras](salida-mejoras.md), 10).

## Dónde está cada cosa

- **Uso:** [manual-del-radar.md](manual-del-radar.md) (`/manual.html`). **Si algo falla, usuarios, respaldos, costos:**
  [runbook.md](runbook.md); workflows y Auth: [operacion.md](operacion.md). **Vercel:** [despliegue.md](despliegue.md).
- **Base e importador:** [supabase.md](supabase.md). **Código:** [CLAUDE.md](../CLAUDE.md), [arquitectura/](arquitectura/README.md)
  y lo pendiente, [auditoría del 2026-12-01](auditoria-2026-12-01.md). **Planes:** [v4](PRD-v4-entrega.md),
  [v5](PRD-v5-trabajo-diario.md), [v5.1](PRD-v5-1-arreglos.md), [v5.2](PRD-v5-2.md). **Historia:** [historia/](historia/README.md).
