# Despliegue del Radar

Cómo se publica el Radar, qué protege cada cosa y qué pasos hay que hacer a mano en Vercel,
Supabase y GitHub. Lo que está en el repo ya funciona solo; lo que pide entrar a una cuenta
está marcado como **[lo haces tú]**.

- Proyecto de Vercel: equipo `vonraab`, repo `von-raab/von-radar`.
- Cada push a `main` despliega a producción; cada PR genera un preview.

## 1. Qué se publica

`vercel.json` manda construir con `npm run construir` y publicar la carpeta `dist/`.

```
npm run construir   → dist/index.html + dist/robots.txt
```

Dos cosas que esto cambia respecto de antes:

- **Solo se publica `dist/`**. Antes Vercel servía la raíz del repo, así que `docs/` y
  `pruebas/` también quedaban en internet. Ya no.
- **Los commits de documentación no despliegan.** El `ignoreCommand` de `vercel.json` salta el
  build cuando el commit solo toca `docs/` o archivos `.md`: así no se crean copias nuevas del
  bundle con datos personales dentro por cambiar un texto.

Hoy `npm run construir` solo copia, porque el Radar es un solo `index.html`. Cuando entre
**S12**, el mismo comando pasa a correr `vite build` y no hay que tocar nada más: `vercel.json`,
el servidor de pruebas y los tests miran `dist/`.

## 2. Las cabeceras de seguridad

No se escriben a mano en ningún lado. Salen de **`seguridad/politica.mjs`**:

```
npm run seguridad:generar     # reescribe vercel.json desde la política
npm run seguridad:verificar   # falla si vercel.json quedó viejo
```

`vercel.json` se commitea igual (es lo que Vercel lee), pero si lo editas a mano el test
`vercel.json está generado desde seguridad/politica.mjs` te lo marca.

Las cabeceras que van en todas las rutas:

| Cabecera | Para qué |
|---|---|
| `Content-Security-Policy` | La que se aplica hoy. Ver abajo |
| `Content-Security-Policy-Report-Only` | La estricta a la que vamos, en modo "solo informar" |
| `Strict-Transport-Security: max-age=63072000; includeSubDomains` | El navegador no vuelve a hablar por HTTP |
| `X-Content-Type-Options: nosniff` | Nada de adivinar el tipo de un archivo |
| `Referrer-Policy: strict-origin-when-cross-origin` | Al salir del Radar solo viaja el origen, no la URL |
| `X-Frame-Options: DENY` | Nadie enmarca el Radar (lo mismo que `frame-ancestors`, para navegadores viejos) |
| `Permissions-Policy` | Cámara, micrófono, ubicación y compañía, apagados |
| `X-Robots-Tag: noindex, nofollow, noarchive` | El Radar es interno: no se indexa |

### Por qué hay dos CSP

La CSP objetivo del slice S22 lleva `script-src 'self'`, y hoy el Radar todavía no la aguanta:
todo el JS es un `<script>` en línea, quedan 4 `onclick=` en el HTML y las fórmulas editables se
evalúan con `new Function()`. Esas tres deudas las pagan **S12** (bundle en `dist/`), **S13**
(evaluador propio en lugar de `new Function`) y **S14** (quitar los `onclick`).

Mientras tanto van las dos juntas, que es lo que el slice pide ("primero report-only, enforce
cuando los E2E pasen sin violaciones") sin dejar el sitio sin protección en el intervalo:

- **La que se aplica** permite `'unsafe-inline'` y `'unsafe-eval'` **solo en `script-src`**. Aun
  así ya bloquea lo que más importa teniendo datos personales adentro: mandar datos a un tercero
  (`connect-src 'self'`), cargar scripts de otro dominio y que alguien enmarque el Radar.
- **La estricta** viaja en `Report-Only`: no rompe nada y deja ver qué falta.

El test `lo que falta para la CSP estricta es solo el script en línea` es un trinquete: hoy la
única violación informada es el script en línea, y si aparece una de otra directiva —por ejemplo
una llamada a un tercero que nadie revisó— falla.

**Cómo se cierra, cuando estén S12–S14:** en `seguridad/politica.mjs`, dejar

```js
export const GUION_ACTUAL = GUION_ESTRICTO;
```

y correr `npm run seguridad:generar && npm test`. La cabecera `Report-Only` desaparece sola y el
test pasa a exigir 0 violaciones de cualquier tipo.

### Supabase en la CSP

`seguridad/politica.mjs` empieza con:

```js
export const SUPABASE_REF = null;
```

Es la parte `<ref>` de `https://<ref>.supabase.co`. Mientras sea `null`, la CSP no abre ningún
origen de Supabase. **S16** la define; al llenarla, `img-src`, `connect-src` (y `wss:` para el
realtime) se abren solos. Después hay que correr `npm run seguridad:generar`.

Esa referencia es pública —viaja en el bundle igual que la publishable key—, así que puede vivir
en el repo. La clave secreta **no**: ver §4.

### Probarlas en local

```
npm test                              # incluye el proyecto "cabeceras"
npx playwright test --project=cabeceras
```

El proyecto `cabeceras` levanta `pruebas/servidor-cabeceras.mjs`, que sirve `dist/` leyendo las
cabeceras del `vercel.json` real, recorre las 8 vistas y exige 0 violaciones de la CSP aplicada.

### Comprobarlas en el despliegue

```
curl -sI https://<url-del-despliegue>/ | grep -iE 'content-security|strict-transport|x-content-type|referrer|x-frame|permissions-policy|x-robots'
curl -s  https://<url-del-despliegue>/robots.txt
```

## 3. Protección de despliegue **[lo haces tú]**

> Mientras los datos personales sigan dentro del bundle (hasta **S18** + **S23**), producción
> **no puede quedar pública**. Las cabeceras no protegen de eso: solo el control de acceso.

En Vercel: **Project → Settings → Deployment Protection**.

1. Método: **Vercel Authentication** (entra solo quien tiene acceso al proyecto en Vercel).
2. Alcance: **All Deployments** — protege producción *y* previews.
   - Es gratis en todos los planes. "Standard Protection" **no** sirve acá: deja el dominio de
     producción abierto.
   - Password Protection es la alternativa si hay que dar acceso a alguien sin cuenta de Vercel,
     pero cuesta 20 USD al mes por proyecto en el plan Pro y no existe en Hobby.
3. Cuando **S18** traiga el login de la app y **S23** saque los datos del repo, se puede bajar a
   **Standard Protection** (previews protegidos por Vercel, producción protegida por el login).

Si por lo que sea no se puede dejar en "All Deployments", la alternativa es quitar el dominio de
producción o pausar el proyecto hasta S18.

### Revisar si alguien entró

El 2026-10-14 a las 13:09 UTC `https://von-radar.vercel.app` quedó público con el `index.html`
completo. Hay que mirar los logs de producción desde esa hora y ver si hubo accesos que no sean
del equipo:

```
vercel logs <url-de-produccion> --scope vonraab
```

o en el dashboard, **Project → Logs**, filtrando por fecha. Anota el resultado en el PR de S23.

## 4. Variables de entorno **[lo haces tú]**

En Vercel: **Project → Settings → Environment Variables**. Solo dos, y las dos son públicas:

| Nombre | Ambiente | Valor |
|---|---|---|
| `VITE_SUPABASE_URL` | Production y Preview | `https://<ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Production y Preview | la publishable key del proyecto |

Reglas:

- **Nunca** la `service_role` / clave secreta en Vercel: salta RLS. Vive solo en el `.env` local
  del importador y en los secrets de la CI (S17).
- Todo lo que empieza con `VITE_` termina dentro del bundle del navegador: solo valores que
  puedan ser públicos.
- Si el proyecto de Supabase de preview es distinto del de producción, cada ambiente lleva su
  valor; si es el mismo, se repite.
- Al cambiarlas hay que volver a desplegar: se leen en el build.

## 5. Supabase Auth **[lo haces tú]** (cuando entre S18)

En **Authentication → URL Configuration**:

- **Site URL:** el dominio de producción (`https://radar.vonraab.com` o el que quede).
- **Redirect URLs:** solo esos dos patrones, nada de comodines amplios:
  - `https://radar.vonraab.com/**`
  - `https://von-radar-*-vonraab.vercel.app/**` (los previews de este proyecto)

Un comodín más ancho (`https://**.vercel.app/**`) deja que cualquier proyecto de Vercel se lleve
el magic link: no se usa.

## 6. GitHub **[lo haces tú]**

Todo esto pide permisos de admin en `von-raab/von-radar`.

### Protección de `main`

**Settings → Branches → Add branch ruleset** (o Branch protection rules) sobre `main`:

- [ ] Pull request obligatorio antes de mergear (1 aprobación; con un solo dev, al menos exigir PR).
- [ ] "Require status checks to pass": el check de CI. **Hoy no hay CI**: el workflow lo crea
      **S12**. Hasta entonces esta casilla queda pendiente, con dueño: el PR de S12.
- [ ] "Require branches to be up to date before merging".
- [ ] Bloquear force-push y borrado de `main` (los admin pueden saltárselo solo para la purga del
      historial de S23, que es justamente un force-push aprobado a mano).

Con `gh` ya autenticado, el equivalente por línea de comandos (ajusta el nombre del check cuando
exista):

```bash
gh api -X PUT repos/von-raab/von-radar/branches/main/protection \
  --input - <<'JSON'
{
  "required_status_checks": null,
  "enforce_admins": false,
  "required_pull_request_reviews": {"required_approving_review_count": 1},
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
```

### Dependabot

`.github/dependabot.yml` ya está en el repo (npm + GitHub Actions, semanal). Para que funcione:

- [ ] **Settings → Code security → Dependabot alerts**: activado.
- [ ] **Dependabot security updates**: activado.

### Escaneo de secretos

- [ ] **Settings → Code security → Secret scanning**: activado.
- [ ] **Push protection**: activado (bloquea el push que trae una clave).

En repos privados esto es parte de GitHub Advanced Security; si el plan no lo incluye, queda
pendiente y se cubre con la regla de siempre: nada de secretos en el repo, `.env` en
`.gitignore`, `.env.example` sin valores.

## 7. El artifact de claude.ai **[lo decides tú]**

Hoy el Radar también vive publicado como artifact:
`https://claude.ai/artifact/NG6iAnCoWBfz1AeBpbzgzN`, con los datos personales dentro y sin
login. Según la §9.5 del PRD hay que elegir una de dos, y hacerlo cuando S18 esté en producción:

- **Retirarlo** (lo más simple y lo recomendado): el equipo pasa a entrar por el dominio de
  Vercel con login, y deja de existir una copia sin control de acceso.
- **Dejarlo como demo** sin datos personales: hay que generar un `index.html` con datos
  sintéticos. Es trabajo aparte, no está presupuestado en ningún slice.

Mientras no se decida, sigue vigente la regla de `CLAUDE.md`: lo que se publica en el artifact
sale del repo, nunca al revés.

## 8. Checklist corta

| | Qué | Quién | Cuándo |
|---|---|---|---|
| [ ] | Deployment Protection en **All Deployments** con Vercel Authentication | tú | ya |
| [ ] | Revisar los logs de producción desde el 2026-10-14 13:09 UTC | tú | ya |
| [ ] | Dependabot alerts + security updates | tú | ya |
| [ ] | Secret scanning + push protection | tú | ya |
| [ ] | Protección de `main`: PR obligatorio, sin force-push | tú | ya |
| [ ] | Protección de `main`: check de CI obligatorio | tú | con S12 |
| [ ] | `SUPABASE_REF` en `seguridad/politica.mjs` + `npm run seguridad:generar` | el slice | S16 |
| [ ] | `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en Vercel | tú | S18 |
| [ ] | Site URL y Redirect URLs en Supabase Auth | tú | S18 |
| [ ] | `GUION_ACTUAL = GUION_ESTRICTO` y CSP estricta aplicada | el slice | tras S14 |
| [ ] | Bajar a Standard Protection (producción detrás del login de la app) | tú | tras S18 + S23 |
| [ ] | Decidir qué pasa con el artifact de claude.ai | tú | tras S18 |
