# Radar Von-Raab

Plataforma interna de Von Raab para buscar creadores (influencers), compararlos, armar campañas y
propuestas de scouting, y leer estadística de rendimiento. La usa solo el equipo interno.

- Repo: github.com/von-raab/von-radar — **PRIVADO. Debe seguir privado** (ver "Datos personales").
- **Documentación de entrega (S74), para la agencia:** `README.md` (una pantalla), `docs/manual-del-radar.md` (uso,
  12 capítulos; desde S75 el build lo publica en `/manual.html` y lo enlaza el panel "?" de B), `docs/runbook.md` (incidentes, usuarios, respaldos, costos, anexos "Día 1
  de la entrega" y "Qué rotar cuando alguien se va") y `docs/operacion.md` (workflows, valores esperados de Auth,
  logs, Realtime, 2FA). **Un cambio que agregue, quite o renombre un botón o una pantalla de B actualiza el manual en
  el mismo PR.** Antes de mergear un PR con migraciones o con cambios en `admin-usuarios`, se aplican a producción
  (runbook §9). **La salida de `integracion-v4` a producción:** `docs/salida-v4.md` (el paso a paso del día).

## Estructura

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo de Vite, en http://localhost:5173 (en Conductor, el run script lo levanta en `$CONDUCTOR_PORT`) |
| `npm run build` | `dist/` (`index.html` + `assets/`): lo que publica Vercel. Toma `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` del entorno, y `VITE_TURNSTILE_SITE_KEY` si está (S71: vacía = sin CAPTCHA) |
| `npm run build:test` | `dist-test/`: igual, con el puente de pruebas |
| `npm test` | Arma los dos builds y corre los E2E de Playwright contra el de test. **Necesita un Supabase local** con seed y fixture (ver "Cómo probar"); sin Docker, corre en la CI |
| `npm run lint` | ESLint. Tiene que quedar en 0 errores; los avisos los atacan S13–S15 |
| `npx vitest run` | Tests unitarios (`src/**/*.test.js`: `calculo/`, `ui/` y el de humo). También `npm run test:unit` |
| `bash scripts/base-local.sh todo` | **La base sin Docker ni Actions:** el Postgres 17 de Homebrew con pgTAP (`PG_BIN`; no instala nada) en una carpeta temporal fuera del repo y solo en 127.0.0.1, la imitación mínima de Supabase (`supabase/tests/imitacion.sql`, **no es Supabase**), `supabase/migrations/*.sql` en orden, `seed.sql` y todos los pgTAP de `supabase/tests/database/`, con un resumen por archivo; ~10 s, borra todo al final aunque falle y sale con error si algo falla. Por partes: `iniciar [--puerto N]`, `migrar [--seed]`, `probar [archivo.sql…]`, `psql`, `parar`. Sin pg_cron en ese Postgres, salta su `create extension` y las 2 aserciones "pg_cron está instalada" quedan en skip. Ver `docs/supabase.md`, "Probar la base" |

## Reglas para trabajar el código

## Vistas que cargan aparte (S46)

## Datos personales

`personas[].contacto` trae RUT, teléfono, dirección y email reales (en B, desde las mejoras después de la v4, solo de
las personas cuya ficha o editor se abrió: la carga trae de `contactos` únicamente la tarifa), y `meta.despachos` nombre,
RUT y comuna de quien recibe (desde el 2026-11-18 sin el teléfono, y en B solo en el navegador de un admin:
`cargaDespachos`). Por eso:

- No copies esos valores a commits, PRs, issues, logs, tests ni mensajes. En los tests usa conteos o
  ids, no datos de contacto.
- No cambies la visibilidad del repo.
- Sacar estos datos del repo es un trabajo aparte (pendiente: "opción B").

## Importador (S17)

## Cómo probar

## Flujo de trabajo

- **Antes de lanzar o empezar un slice:** `bash scripts/prerrequisitos.sh` muestra qué slices están HECHOS, LISTOS o
  BLOQUEADOS, siempre contra `origin/main`. Con un slice, por ejemplo `bash scripts/prerrequisitos.sh S12`, es el
  **paso 0 obligatorio** de cada agente. Si no dice `LISTO`, el agente se detiene y lo reporta: no implementa, no
  inventa la base de otro slice y no crea docs.
- Cada workspace de Conductor se crea desde `origin/main` actualizado, un slice por workspace. Los docs deben estar
  en `main` **antes** de lanzar el slice.
- Ningún slice crea ni edita el PRD ni docs de otros slices. Solo puede agregar "Notas de ejecución" al final de su
  propio doc.
- Una rama y un PR por slice (`docs/slices/`). Nada directo a `main`, salvo los docs del plan.
- Commits de un solo propósito: un arreglo de bug no se mezcla con reordenar código.
- Por cada bug: primero un test que falle mostrando el bug, después el arreglo, y el test pasa.
- Antes de abrir el PR: `npm test`, `npm run lint` y `npx vitest run` en verde, y la consola del navegador sin
  errores al recorrer las 8 vistas. La CI (`.github/workflows/ci.yml`) corre lo mismo en cada PR y en `main`, y
  tiene que quedar en verde para mergear.
- Los commits van como `von-raab <digital@vonraab.com>`, que es la configuración global de git.
- Los fixtures de tests son **sintéticos**: nunca copies datos reales a `pruebas/`, `supabase/seed.sql` ni al importador.

## Publicar

El repo es la fuente. Desde S18 el destino es **Vercel** (con login); el artifact quedó congelado y no se republica.
Antes de mergear S18 o publicar, el proyecto de Supabase y Vercel tienen que estar configurados (`docs/supabase.md`).
Las cabeceras, la CSP y lo que hace quien administra Vercel, Supabase y GitHub (variables, URLs de Auth, abrir
producción, protección de `main`) están en `docs/despliegue.md` (S22). Lo de abajo describe cómo era hasta S17:

- **Vercel** despliega solo desde `main` (y un preview por PR): corre `npm run build` y sirve `dist/`
  (`buildCommand` y `outputDirectory` en `vercel.json`). Un commit que solo toca `docs/` o `*.md` no despliega, salvo `docs/manual-del-radar.md` (S75: de ahí sale `/manual.html`).
