# `scripts/`

Las herramientas del repo: las corre una persona, la CI o un workflow. Ninguna instala nada: si falta algo, lo dice.

## Qué hay aquí

| Script | Qué hace y cuándo se corre |
|---|---|
| `base-local.sh` | La base sin Docker (Postgres 17 + pgTAP de Homebrew); `todo` al tocar `supabase/` |
| `tipos-de-la-base.mjs` | Rehace `src/datos/tipos-de-la-base.js` tras una migración; `--revisar` solo compara |
| `chequeo-datos.js`, `hooks/` | Datos personales, antes de empujar; `hooks/guardia.mjs`: el hook de Claude Code |
| `puente-libres.mjs` | Tras `npm run build:test`: los nombres que usan los E2E existen en el puente |
| `revision-visual/` | `npm run revision-visual -- <antes>`: las pantallas de dos versiones, sin Docker |
| `prerrequisitos.sh` | Paso 0 de un slice: `bash scripts/prerrequisitos.sh S<NN>` dice si está LISTO |
| `limpiar-ramas.sh` | Tras una salida: lista las ramas ya en `main`; con `--borrar` y un "si", las borra |
| `respaldo.sh`, `restaurar-respaldo.sh` | Vuelca la base cifrada y la restaura en una nueva (runbook §6) |
| `configurar-correo-produccion.sh`, `correo-produccion.js` | En una salida: el SMTP y las plantillas de Auth |
| `vigia.js` | La vigía diaria: arma el issue, cuenta los errores y avisa del CAPTCHA |
| `manual.js`, `cabeceras-vercel.js`, `css-sin-comentarios.js`, `archivos-del-radar.js` | Plugins y apoyo del build |
| `supabase-acceso-api.mjs`, `tap.mjs`, `totp.js` | CI y E2E: la API del Supabase local, la salida TAP, el 2FA |

## Qué NO va aquí

- Código de la app: en [`src/`](../src/README.md); el importador, en [`importador/`](../importador/README.md).
- Un script sin su fila en esta tabla (`docs-enlaces.test.js` lo exige).

## Más

[ci-y-operacion.md](../docs/arquitectura/ci-y-operacion.md) (workflows, producción), [hooks.md](../docs/hooks.md) y
[pruebas.md](../docs/arquitectura/pruebas.md) (sin Docker). Los `*.test.js` revisan scripts, workflows y docs.
