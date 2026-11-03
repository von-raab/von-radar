# Operación del Radar: workflows programados y merge automático (S49–S52)

Cuatro workflows de GitHub Actions que cuidan el Radar solos. Ninguno sube datos personales sin cifrar, ni trazas, ni
capturas. Si falta un secreto, el workflow termina **en verde con un aviso** (amarillo en el resumen de la corrida) y
no hace nada.

| Workflow | Cuándo | Qué hace | Qué necesita |
|---|---|---|---|
| `supabase-sin-pausas.yml` (S49) | lunes 12:00 UTC | Una consulta liviana a la base con la clave pública, para que Supabase no pause el proyecto por inactividad | variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` |
| `respaldo-semanal.yml` (S50) | domingo 06:00 UTC | `pg_dump` (Postgres 17) de los esquemas `public` y `private`, cifrado con AES256, como artefacto privado de 90 días | secretos `SUPABASE_DB_URL` y `RESPALDO_CLAVE` |
| `vigilancia-produccion.yml` (S51) | todos los días 11:00 UTC | Entra a producción con un usuario de prueba, en la versión B, recorre 6 vistas sin escribir nada y abre un issue `vigia` si algo falla | secretos `RADAR_PROD_URL`, `VERCEL_BYPASS`, `VIGIA_USUARIO`, `VIGIA_CLAVE` |
| `merge-automatico.yml` (S52) | al terminar la CI, o al poner la etiqueta | Mergea a `main` los PR con la etiqueta `automerge` cuando toda la CI está en verde | nada (usa `GITHUB_TOKEN`) |

## Lo que tiene que crear el usuario

Todo en GitHub → el repo → **Settings → Secrets and variables → Actions**. Las **variables** (pestaña *Variables*) se
pueden leer; los **secretos** (pestaña *Secrets*) no se ven nunca más después de guardarlos.

### Variables (S49)

- [ ] `VITE_SUPABASE_URL`: ya existe.
- [ ] `VITE_SUPABASE_PUBLISHABLE_KEY` → **New repository variable**. Es la clave pública (`sb_publishable_…`), la
  misma que tiene Vercel: Supabase → el proyecto → **Project Settings → API Keys → Publishable key**. No es secreta
  (va dentro del build), por eso va como variable. Si prefieres guardarla como secreto con el mismo nombre, también
  funciona.

### Secretos del respaldo (S50)

- [ ] `SUPABASE_DB_URL`: Supabase → el proyecto → botón **Connect** (arriba) → **Connection String** → tipo **URI**,
  método **Session pooler** (no "Direct connection": los runners de GitHub no tienen IPv6 y la conexión directa sí lo
  necesita). Se ve así: `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-0-<región>.pooler.supabase.com:5432/postgres`.
  Cambia `[YOUR-PASSWORD]` por la contraseña de la base (si no la tienes: **Project Settings → Database → Reset
  database password**; ojo, cambia la de todo lo que la use). Si la contraseña tiene `@`, `:` o `/`, ponla
  codificada (`%40`, `%3A`, `%2F`).
- [ ] `RESPALDO_CLAVE`: una frase larga que inventes tú (por ejemplo 6 palabras al azar). **Guárdala también en tu
  gestor de contraseñas**: sin ella los respaldos no se pueden abrir, y GitHub no te la vuelve a mostrar.

### Secretos de la vigilancia (S51)

- [ ] `RADAR_PROD_URL`: `https://von-radar.vercel.app` (la URL de producción, sin `/` al final).
- [ ] `VERCEL_BYPASS`: mientras producción siga detrás de la protección de Vercel (hoy redirige a `vercel.com/sso-api`).
  Vercel → el proyecto → **Settings → Deployment Protection → Protection Bypass for Automation → Add Secret** → copia
  el valor. Va como cabecera `x-vercel-protection-bypass` solo en los pedidos a producción, nunca a Supabase. Si un día
  abres producción (paso 3b de `docs/despliegue.md`), borra este secreto y revoca el bypass en Vercel: la vigía sigue
  funcionando sin él.
- [ ] `VIGIA_USUARIO` y `VIGIA_CLAVE`: un usuario **de rol `equipo`** creado por el admin **solo para esto** (por
  ejemplo `vigia@vonraab.com`), con una contraseña larga que no se use en otro lado. Créalo como cualquier cuenta del
  equipo (ver `docs/supabase.md`). La vigía no escribe nada: todo lo que no sea leer (la actividad, guardados) se
  contesta en el navegador de prueba y nunca llega a la base.

### Etiquetas

`automerge` y `vigia` ya están creadas en el repo. Si se borran, el workflow de la vigía vuelve a crear la suya.

## Correr cada workflow a mano

GitHub → **Actions** → el workflow en la lista de la izquierda → **Run workflow** → rama `main` → **Run workflow**. O
desde la terminal:

```
gh workflow run supabase-sin-pausas.yml
gh workflow run respaldo-semanal.yml
gh workflow run vigilancia-produccion.yml
gh run watch
```

(`merge-automatico.yml` no se corre a mano: se dispara solo.) Los programados y los manuales solo existen una vez que
el workflow está en `main`.

## Restaurar un respaldo (S50)

1. GitHub → **Actions → Respaldo semanal** → la corrida → **Artifacts** → `respaldo-<n>` (un `.zip` con el `.gpg`).
   O `gh run download <id> -n respaldo-<id>`.
2. Descifra en tu máquina, **fuera del repo** (trae datos personales):
   `gpg --decrypt radar-AAAA-MM-DD.dump.gpg > ~/respaldos/radar.dump` (pide `RESPALDO_CLAVE`).
3. Mira qué trae: `pg_restore --list ~/respaldos/radar.dump`. Para restaurar en un proyecto nuevo o local:
   `pg_restore --no-owner --dbname "<url de destino>" ~/respaldos/radar.dump`. Los usuarios de Auth y las fotos de
   Storage no vienen en el respaldo (son de los esquemas `auth` y `storage`): solo las tablas del Radar.
4. Borra el `.dump` descifrado cuando termines.

## La vigilancia (S51)

- El test es `pruebas/vigia/vigia.spec.mjs`, con su propio config (`pruebas/vigia/playwright.vigia.config.mjs`); la CI
  normal no lo corre (`playwright.config.mjs` lo ignora). La lógica (qué es una escritura, cómo se limpia un mensaje,
  el texto del issue) está en `scripts/vigia.js`, con sus tests en `scripts/vigia.test.js`.
- Falla ante: un error de consola o de página, una violación de la CSP, una vista que no se muestra en 30 s, el login
  o el Home que no cargan, o producción que redirige a otro dominio.
- Si falla, abre un issue con la etiqueta `vigia` o, si ya hay uno abierto, le agrega un comentario. El issue trae solo
  la vista, el tipo de fallo y el mensaje sin correos, RUT, números largos, claves ni la consulta de las URLs. Cierra
  el issue cuando lo arregles: la próxima falla abre otro.
- Para correrla en tu máquina: `RADAR_PROD_URL=… VIGIA_USUARIO=… VIGIA_CLAVE=… VERCEL_BYPASS=… npx playwright test -c
  pruebas/vigia/playwright.vigia.config.mjs`. Usa producción de verdad: no agregues capturas ni trazas.

## Merge automático (S52)

- Ponle la etiqueta `automerge` al PR (`gh pr edit <n> --add-label automerge`). Se mergea solo (merge commit) cuando:
  apunta a `main`, no es draft, no tiene conflictos, y en su último commit `ci` y `datos-personales` están en verde, y
  también `Migraciones, seed y RLS` e `Importador (fixture sintético)` si corrieron, sin ningún otro check pendiente
  ni en rojo.
- Si llega un commit nuevo, espera a la CI de ese commit (`--match-head-commit`). Para que no se mergee, sácale la
  etiqueta o pásalo a draft.
- Se dispara al terminar los workflows `CI` y `supabase` y al poner la etiqueta. Los disparadores de "CI terminada"
  solo funcionan con el workflow que está en `main`.
- Un merge hecho por este workflow no dispara la CI del push a `main` (GitHub no encadena workflows con
  `GITHUB_TOKEN`); la del PR ya corrió sobre el mismo código. Vercel sí despliega.
