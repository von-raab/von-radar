# Operación del Radar: workflows programados y merge automático (S49–S52, S69)

Cuatro workflows de GitHub Actions que cuidan el Radar solos. Ninguno sube datos personales sin cifrar, ni trazas, ni
capturas. **Si falta un secreto o una variable, el workflow termina en ROJO** (S69) con un `::error` que dice cuáles
faltan, y no hace nada más. Antes terminaba en verde con un aviso: un respaldo que no existe o una vigía que no vigila
no pueden verse como un día sin problemas. Una corrida programada en rojo le llega por correo a quien tenga activadas
las notificaciones de Actions en GitHub.

| Workflow | Cuándo | Qué hace | Qué necesita |
|---|---|---|---|
| `supabase-sin-pausas.yml` (S49) | lunes y jueves 12:00 UTC (S69) | Una consulta liviana a la base con la clave pública, para que Supabase no pause el proyecto por inactividad | variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` |
| `respaldo-semanal.yml` (S50) | domingo 06:00 UTC | `pg_dump` (Postgres 17) de los esquemas `public`, `private` y `auth` (S69: los usuarios), cifrado con AES256, como artefacto privado de 90 días. El comando es `scripts/respaldo.sh`, el mismo que la CI respalda y restaura en cada cambio | secretos `SUPABASE_DB_URL` y `RESPALDO_CLAVE` |
| `vigilancia-produccion.yml` (S51) | todos los días 11:00 UTC | Entra a producción con un usuario de prueba, en la versión B, recorre 6 vistas sin escribir nada y abre un issue `vigia` si algo falla. S69: además cuenta los errores de la app de las últimas 24 h y avisa si pasan de 20 | secretos `RADAR_PROD_URL`, `VERCEL_BYPASS`, `VIGIA_USUARIO`, `VIGIA_CLAVE`; variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` |
| `merge-automatico.yml` (S52) | al terminar la CI, o al poner la etiqueta | Mergea a `main` los PR con la etiqueta `automerge` cuando toda la CI está en verde | nada (usa `GITHUB_TOKEN`) |

## Lo que tiene que crear el usuario

Todo en GitHub → el repo → **Settings → Secrets and variables → Actions**. Las **variables** (pestaña *Variables*) se
pueden leer; los **secretos** (pestaña *Secrets*) no se ven nunca más después de guardarlos.

### Variables (S49; S69: también las usa la vigía)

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

`automerge` y `vigia` ya están creadas en el repo. Si se borran, el workflow de la vigía vuelve a crear la suya; la
etiqueta `errores` (S69) la crea la vigía la primera vez que avisa.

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

## Restaurar un respaldo (S50, S69)

El respaldo trae las tablas del Radar (`public` y `private`) y los usuarios (`auth`: cuentas, contraseñas cifradas,
sesiones). No trae Storage: las fotos se vuelven a cargar con `npm run importar -- --fuente lefty-fotos`
(`docs/supabase.md`). Se restaura con **`scripts/restaurar-respaldo.sh`**, el mismo script que la CI prueba en cada
cambio de la base (`supabase.yml`, job "Respaldo y restauración": respalda el Supabase local, lo restaura en una base
limpia y compara los conteos de todas las tablas).

Necesitas: el cliente de Postgres 17 (`brew install postgresql@17` en Mac; en Ubuntu, `postgresql-client-17`), `gpg`,
la Supabase CLI del repo (`npm ci`) y la frase `RESPALDO_CLAVE` de tu gestor de contraseñas.

1. **Baja el respaldo.** GitHub → **Actions → Respaldo semanal** → la corrida → **Artifacts** → `respaldo-<n>` (un
   `.zip` con el `.gpg`). O `gh run download <id> -n respaldo-<id>`. Déjalo **fuera del repo**.
2. **Un proyecto nuevo y vacío.** Supabase → **New project** (Postgres 17, misma región). No restaures encima del
   proyecto en uso: el script se niega si el destino ya tiene usuarios o creadores.
3. **El esquema del Radar en el proyecto nuevo**, desde el repo (en `main`, la misma versión que el respaldo):
   `npx supabase link --project-ref <ref del nuevo>` y `npx supabase db push`. Sin seed. Esto crea las tablas, la RLS,
   las funciones y el job de `pg_cron`.
4. **La URL del destino:** el proyecto nuevo → **Connect → Connection String → URI, Session pooler** (como
   `SUPABASE_DB_URL`, ver arriba).
5. **Restaura** (el `.gpg` se descifra por una tubería: nunca queda un `.dump` sin cifrar en el disco):

   ```
   export RESPALDO_CLAVE='…'          # la frase; mejor pegarla con read -s RESPALDO_CLAVE
   PG_BIN=/opt/homebrew/opt/postgresql@17/bin \
     bash scripts/restaurar-respaldo.sh ~/respaldos/radar-AAAA-MM-DD.dump.gpg '<url del destino>'
   unset RESPALDO_CLAVE
   ```

   Carga solo los datos, en una sola transacción y sin disparar los triggers (las firmas, versiones y fechas quedan
   como en el respaldo), y al final imprime las filas por tabla. Si algo falla, no queda nada a medias.
6. **Revisa:** los conteos que imprime contra el log del respaldo (el paso "Verificar" dice cuántas entradas traía);
   entra al Radar apuntando al proyecto nuevo con tu usuario de siempre (la contraseña viajó en `auth`).
7. **Apunta todo al proyecto nuevo:** Vercel (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), las variables y
   secretos de GitHub de este documento, Auth → URL Configuration y el hook de registro como en `docs/supabase.md`, y
   las fotos con `lefty-fotos`. Las Edge Functions se despliegan de nuevo (`docs/supabase.md`).

Solo para mirar qué trae un respaldo, sin restaurar: `RESPALDO_CLAVE=… bash scripts/respaldo.sh verificar <archivo>`
(solo conteos).

## La vigilancia (S51)

- **Errores de la app (S69).** Después del recorrido, `node scripts/vigia.js errores` entra a Supabase con el usuario
  vigía y llama a la RPC `errores_recientes()`, que devuelve **solo un número**: cuántos errores mandó el navegador
  del equipo en las últimas 24 h (`errores_cliente`). Con **más de 20**, comenta el issue `vigia` abierto o, si no
  hay, abre uno con la etiqueta `errores`. El detalle (agrupado por mensaje) lo ve un admin en **Eficiencia**. Si el
  usuario vigía no puede entrar o la RPC falla, la corrida queda en rojo. Entrar y consultar la base cada día también
  es actividad real para Supabase (además de `supabase-sin-pausas.yml`).
- **Limpieza (S69).** `errores_cliente` ya no crece sin fin: `pg_cron` corre `private.limpiar_errores_cliente()` todos
  los días a las 03:30 UTC y borra los de más de 90 días (migración `errores_recientes_y_limpieza`). Se ve en Supabase
  → **Integrations → Cron** (job `limpiar-errores-cliente`).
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

## Revisar los workflows antes de cambiarlos (S69)

`actionlint` (con `shellcheck`) revisa la sintaxis, las expresiones y los scripts de `.github/workflows/`:
`brew install actionlint shellcheck` y `actionlint` en la raíz del repo. Los tests de `scripts/workflows.test.js`
(corren con `npx vitest run`) fijan lo que no puede volver atrás: rojo si falta un secreto, `--schema=auth`, el job de
restauración, el cron de lunes y jueves y las actions fijadas por SHA (Dependabot las actualiza).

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
