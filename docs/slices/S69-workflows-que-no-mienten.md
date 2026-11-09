# S69 — Workflows de operación que no mienten

**Rama:** `s69-workflows-que-no-mienten` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S69`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/operacion.md`, `docs/PRD-v4-entrega.md` y este archivo, y ejecuta S69. Skills
> `engineering:deploy-checklist`, `release-it`. No tienes secretos de producción: todo se prueba en la CI contra el
> Supabase local (`supabase.yml`) o con `act`-style dry runs; no toques la base real.

## Hallazgos que cierra
- **P2 (Crítico) y P5 (Alto).** `respaldo-semanal.yml` y `vigilancia-produccion.yml` terminan en **verde** con un
  warning cuando faltan secretos; el respaldo nunca se ha hecho y la vigía nunca vigiló. **Arreglo:** falta de secretos
  → `::error` y salida 1 (rojo). Mantén `workflow_dispatch`.
- **P3 (Alto) y H-seg 15.** El respaldo vuelca solo `public` y `private`: sin `auth` (19 FK a `auth.users`) ni Storage.
  **Arreglo:** agregar `--schema=auth` al `pg_dump` (sin `storage`: las fotos se recuperan con `lefty-fotos`), y un
  **script de restauración** `scripts/restaurar-respaldo.sh <archivo.gpg> <url>` que se prueba en la CI: un job nuevo en
  `supabase.yml` hace un respaldo del Supabase local con el mismo comando del workflow, lo cifra con una clave de
  prueba, lo restaura en una base limpia (`supabase db reset` + restore) y verifica conteos con el mismo chequeo del
  workflow. Documenta en `docs/operacion.md` "Restaurar un respaldo" con ese script y los pasos para Supabase.
- **P4 (Alto).** `supabase-sin-pausas.yml` nunca ha corrido y es semanal; GitHub atrasa los cron hasta 7 h y a veces
  los salta; la pausa es a los 7 días. **Arreglo:** cron lunes y jueves; y que la vigía diaria cuente como actividad
  real (ya hace login) una vez que producción esté abierta.
- **P10 (Medio).** `errores_cliente` crece sin fin y nadie la mira. **Arreglo:** en la vigía diaria, con la sesión del
  usuario vigía (es `equipo`: si la RLS solo deja a admin, agrega una RPC `errores_recientes()` security invoker que
  devuelva solo conteos para miembros), si hay más de 20 errores nuevos en 24 h, comenta en el issue `vigia` o abre uno
  `errores`. Y una migración con `pg_cron` (si la extensión está disponible en local y en el plan; si no, un paso en
  el workflow semanal) que borre los de más de 90 días.
- **P17 / H-seg 13 (Bajo).** `ci.yml` usa `actions/checkout@v7` y `setup-node@v7.1.0` por tag; los demás por SHA.
  Fija por SHA (Dependabot los mantiene). **P18:** `supabase.yml` tiene `node-version: 22` a mano; usa
  `node-version-file: .nvmrc`.
- **H-seg 16 (Bajo).** `npm audit`: 2 altas por `image-size` (vía `pptxgenjs`). Agrega `overrides` en `package.json`
  a una versión parchada y comprueba que el export a .pptx sigue funcionando (unitario de `exportar-reporte` y el E2E
  de S39).

## Criterios de aceptación
- [ ] Cada workflow cambiado pasa `actionlint` (instálalo en la CI o córrelo local) y la CI entera en verde, incluido
  el job nuevo de respaldo+restauración contra el Supabase local.
- [ ] `docs/operacion.md` al día: qué pasa si falta un secreto (rojo), cómo restaurar con el script, el aviso de errores.
- [ ] La evidencia de HECHO es que `.github/workflows/respaldo-semanal.yml` contiene `schema=auth`. Sin secretos ni
  datos en logs.
