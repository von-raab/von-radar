# PRD — Seguridad en capas: los 18 puntos del dueño, cada riesgo con dos defensas

**Fecha:** 2026-12-02 · **Estado:** plan pedido por el dueño ("para asegurar von radar": 18 puntos, más PRD, hooks,
`hooks.md` y `CLAUDE.md`, con prioridad a lo necesario para una arquitectura sólida "y que provoque un overlap") ·
**Slices:** S118–S119 (base, para `v5`) · **Lo de CI, scripts, docs y hooks:** hecho en `orden-archivos` con este doc ·
**Entrada:** [auditoría del 2026-12-01](auditoria-2026-12-01.md) (sección Seguridad), [PRD v5.2](PRD-v5-2.md) (S112) y
una verificación punto por punto sobre `origin/orden-archivos` (`3667153`).

> **Prompt para Conductor (en cada slice):** el paso 0 es el del doc del slice. `scripts/prerrequisitos.sh` no conoce
> S118–S119. Si el paso 0 no da lo esperado, detente y reporta.

## 1. Intención y por qué

"Overlap" es **defensa en capas**: cada riesgo importante tiene al menos **dos capas independientes**, de modo que si
una falla (un error en una política, una CI sin minutos, un agente que se equivoca) la otra lo ataja. El Radar ya
tenía la mayoría: la auditoría del 2026-12-01 no encontró nada crítico. Este plan revisa los 18 puntos con un caso
concreto cada uno, deja escrito qué capas cubren cada riesgo hoy y agrega **solo la capa que falta** donde un riesgo
dependía de una sola. Un punto cubierto no lleva código.

Lo proporcional para este tamaño (5–10 personas, un proyecto Supabase en plan gratis, sin backend propio): capas
baratas que se prueban solas (tests, CI, un hook local), nada que cambie cómo se trabaja ni que cueste por mes.

**Decisiones cerradas del dueño (no son hallazgos):** la contraseña es básica a propósito (6 o más, sin reglas;
"hashear" lo hace Supabase Auth); las respuestas del formulario no se borran nunca; la captura con Apify e "Importar
mis datos" se quedan; reescribir la historia de git (S23 parte 2) necesita su aprobación escrita.

## 2. La matriz: punto → capas de hoy → brecha → capa que se agrega

Evidencia en `archivo:línea` de `orden-archivos`. **Producción** (solo lectura, 2026-12-02): `get_advisors(security)`
devolvió 0 avisos; las consultas de catálogo respondieron "Database is possibly not accessible" (ver §9, riesgo R1).

| # | Punto | Capas de hoy | Caso concreto | Brecha | Capa que se agrega |
|---|---|---|---|---|---|
| 1 | Ocultar API keys | (a) al build solo va la publishable (`src/datos/cliente.js:25-26`); la secreta, solo en `.env` del importador y en las Edge Functions. (b) La RLS: la publishable sin sesión de miembro no lee nada. (c) `pruebas/s18-login-datos.spec.mjs:189`: `src/` sin `service_role` | Alguien pega la secreta en `VITE_SUPABASE_PUBLISHABLE_KEY` en Vercel: el build la publica en `assets/*.js` y salta toda la RLS. El E2E no corre en el build de Vercel | **Sí**: en Vercel, una sola capa (la persona) | **Hecho:** `vite.config.js` `variablesConClaveSecreta` hace fallar el build si una `VITE_` trae `sb_secret_` o un JWT `service_role` (`scripts/build-sin-claves.test.js`) |
| 2 | Eliminar secretos de Git | `.gitignore:6-8` (`.env`, `.env.*`); gitleaks en `chequeos` (`.github/workflows/ci.yml:61-96`) sobre el árbol y los commits de cada PR y del push a `main`; `.gitleaksignore` por huella exacta | Un `git push origin HEAD:orden-archivos` con una clave: `ci.yml` no corre en pushes a ramas que no son `main`. Escaneo completo del 2026-12-02: **1.380 commits, 0 hallazgos** | **Sí**: los pushes directos y la historia vieja sin revisión periódica | **Hecho:** hook local en `git commit`/`git push` ([hooks.md](hooks.md)) y `claves-historia.yml` (toda la historia, todas las ramas, cada lunes). Nada que rotar |
| 3 | Row-level security | RLS en las 34 tablas, una política por comando (S81); pgTAP `supabase/tests/database/01_estructura.test.sql:62-70` (toda tabla de `public` con RLS; `anon` sin ningún privilegio); `scripts/supabase-acceso-api.mjs:87-89` (por la API, una cuenta sin membresía recibe 0 filas); advisors en 0 | Una migración nueva con una tabla sin RLS: rojo en pgTAP (`supabase.yml`, `base-local.sh`) antes de llegar a producción | No | — |
| 4 | Encriptar datos sensibles | TLS en todo (HSTS `vercel.json:14`; CSP solo `https`/`wss` a Supabase, `vercel.json:25`); en reposo, el disco cifrado de Supabase (AES-256, plataforma); respaldos con gpg AES256 y `RESPALDO_CLAVE`, sin volcado en claro en disco (`scripts/respaldo.sh:11`) | Cifrar columnas (RUT, teléfono, dirección) con pgsodium o Vault: la búsqueda por RUT o correo, "Descargar envíos" y el importador idempotente dejan de andar, y la llave tiene que vivir en la base o en el navegador. Quien roba una sesión de miembro ve el texto ya descifrado: no lo frena | No en cifrado; **sí en exposición** (ver 6) | **No se cifran columnas** (§6). Lo proporcional: reducir cuánto lee una sesión (S119) y que una sesión robada muera en la base (S118) |
| 5 | Forzar la autenticación | Registro cerrado (`supabase/config.toml:181` y el hook `antes_de_crear_usuario`); `anon` sin privilegios (pgTAP 01); `private.es_miembro()` en cada política (`supabase/migrations/20261110154349_segundo_factor_admins.sql:45`); Edge Functions con JWT, admin y aal2 | Se elimina a alguien o se le cambia la clave: su pestaña abierta sigue leyendo hasta 1 h, lo que dura su JWT (`docs/operacion.md:374`) | **Sí**: el corte depende solo de que venza el JWT | **Hecho (S118):** `es_miembro()` exige que la sesión del JWT siga en `auth.sessions` (`supabase/tests/database/47_sesion_en_la_base.test.sql`) |
| 6 | Restringir acceso a registros | Políticas por rol; `despachos` solo admin (`20261130135510_solo_admin_borra_y_lee.sql:35`); páginas públicas solo por RPC con token de 32 bytes guardado como sha256 (`20261112145825_paginas_publicas_acotadas.sql:162`); aal2 para admins | `contactos` (RUT, teléfono, dirección y correo de ~6.500 creadores) lo lee entero cualquier miembro por la API (`20261014135548_esquema_base_y_rls.sql:524`), aunque la app pide de a una persona (`src/datos/contactos.js:21`): una sesión robada o alguien que se va baja todo en 7 pedidos de 1.000 | **Sí** (SB-07; el dueño dijo sí el 2026-12-02) | **Hecho (S119):** los campos de contacto solo por la RPC `contacto_de`, con registro en Auditoría ("Contactos vistos"); sin tope en los creadores de sus campañas, fuera de ellas 2000 personas por hora (`48_contactos_de_a_uno`, `49_contactos_sin_tope_en_campanas`) |
| 7 | Bloquear manipulación de campos | Grants por columna (35 `grant … (columnas)` en las migraciones; SB-01/05/08); triggers que firman autor y fecha (`private.firmar_*`, p. ej. `20261014135548_esquema_base_y_rls.sql:372-379`); 174 `check (…)`; RPC con candado | Un `equipo` manda `PATCH /rest/v1/miembros` con `rol: 'admin'`: sin el grant de esa columna, 42501; un `created_by` ajeno lo pisa el trigger | No | — |
| 8 | Proteger la sesión ("cookies") | No hay cookies: supabase-js guarda la sesión en `localStorage` ("Mantener sesión") o `sessionStorage` (`src/datos/cliente.js:211-216`). Contra el XSS que la leería: CSP sin inline en scripts y `connect-src` solo a Supabase (`vercel.json:25`), un solo `esc` con test (`src/ui/escape.js:12`, `src/revisiones/escape-y-formato.test.js`), `urlSegura` (`src/ui/formato.js:17`). Contra el token robado: JWT de 1 h (`config.toml:168`), rotación con reuso detectado (`config.toml:174-177`), inactividad de 12 h y `sesion_dias` (30) medidos en el navegador (`src/sesion/inactividad.js`, `src/datos/seguridad.js:25`), pg_cron borra las sesiones **sin uso** hace 30 días (`20261116125605_mantener_sesion.sql:28-44`), 2FA aal2 de admins, cambiar la clave cierra sesiones (pgTAP 11) | Un refresh token copiado se sigue renovando sin límite desde otro aparato: la inactividad y `sesion_dias` los mide el navegador de la víctima, pg_cron solo borra las que **nadie** usa (el ladrón la usa), y el Time-box de Auth es del plan Pro (`docs/operacion.md`, "Sessions") | **Sí**: del lado del servidor, una sesión en uso no vence | **Hecho (S118):** la base exige el mismo `sesion_dias`, contado desde que se creó la sesión, en el plan gratis (`47_sesion_en_la_base`). Cookies `httpOnly` necesitarían un backend propio: no (§6) |
| 9 | Hashear contraseñas | Supabase Auth guarda bcrypt (plataforma). Alrededor: tope de sign-in por IP (`config.toml:220`), CAPTCHA (punto 11), 2FA de admins | — | No (decisión cerrada: 6 o más, sin reglas) | — |
| 10 | Rate limiting | Auth (`config.toml:205-224`: 30 correos por hora, 30 sign-in cada 5 min por IP); páginas públicas: 60 respuestas por minuto y enlace (`20261112145825_paginas_publicas_acotadas.sql:6`), 60 decisiones por minuto en la revisión (`20261119152808_revision_publica.sql:335`), usos máximos y vencimiento a 14 días; topes de recordatorios (VR012) y de lotes (VR010, 500) | Un script con un enlace de lista responde 1.000 veces: la 61 del minuto recibe `demasiadas_respuestas` y no guarda | No (proporcional). La Data API de miembros no tiene tope general; el dato sensible lo tendrá con S119 | — |
| 11 | Protección contra bots | Turnstile en el login (`src/app/arranque.js:88-91`, si el build trae la site key); páginas públicas sin índice (`X-Robots-Tag`) y con tokens de 256 bits más los topes del 10 | Un bot llama `POST /auth/v1/token` directo, sin pasar por el widget: mientras el CAPTCHA de Auth esté apagado (SEG-3) el servidor no exige el token de Turnstile; solo lo frena el tope por IP | **Sí, de configuración** | **Paso del dueño:** encender el CAPTCHA de Auth (`docs/despliegue.md`, paso 6). La vigía ya avisa si está activo |
| 12 | Parametrizar queries | La app solo habla con supabase-js/PostgREST (parámetros, nunca SQL armado) y solo desde `src/datos/`; RPC en plpgsql con parámetros tipados; el único SQL dinámico usa `format('%I')` (`20261103194801_realtime_v2.sql:56`); tsc revisa tablas y RPC (`src/datos/tipos-de-la-base.js`) | Un nombre `'); drop table personas; --` se guarda y se muestra como texto | No | — |
| 13 | Validar inputs | En el navegador (`src/calculo/`, con tests: RUT, fechas, formulario) y en la base (174 checks, RPC que responden VRnnn o P0001, buckets con tamaño y tipo); las Edge Functions validan su cuerpo | Alguien llama `enviar_formulario` por la API con un RUT inválido: la RPC lo rechaza aunque no pase por la página | No | — |
| 14 | Sanitizar contenido | Un solo `esc` en las 1.529 interpolaciones (auditoría 2026-12-01) con su test; `urlSegura` en todo `href`; CSP sin `unsafe-inline` en scripts, `object-src 'none'`, `base-uri 'none'` | Un creador llamado `<img src=x onerror=alert(1)>` se ve como texto; si se colara, la CSP no ejecuta el inline | No | — |
| 15 | Restringir archivos | Buckets privados con tamaño y tipo (`fotos` 512 KB webp/jpeg, `20261014135553_storage_fotos.sql:6-7`; `historias` 2 MB, `20261119122547_captura_base.sql:291-292`); políticas solo de miembros y solo en `personas/` (`storage_fotos.sql:15-38`); URLs firmadas; en `historias` sube solo la Edge Function | Subir un `.html` a `fotos`: el bucket lo rechaza por tipo; a otra carpeta: la política | No | — |
| 16 | Devolver solo lo necesario | Selects con columnas fijas y tipadas; "sin `select *` hacia afuera" (CLAUDE.md); la carga trae de `contactos` solo la tarifa; `despachos` solo admin; las RPC públicas devuelven solo lo de su página; `max_rows = 1000` (`config.toml:18`) | La app pide de `contactos` lo justo, pero la API le da a un miembro todas las columnas de todas las filas | **Sí** (la misma del 6) | **Hecho (S119)**, con el 6 |
| 17 | Forzar HTTPS | Vercel redirige `http` a `https` (plataforma); HSTS de 2 años con subdominios (`vercel.json:14`, test `scripts/cabeceras-vercel.test.js:21`); la CSP solo permite `https`/`wss`; Supabase solo `https` | `http://von-radar.vercel.app` responde 308 a `https`; con HSTS el navegador ni lo intenta | No | — |
| 18 | Escanear dependencias | Dependabot mensual, agrupado, 7 días de espera (`.github/dependabot.yml`); alertas de Dependabot en Settings (`docs/despliegue.md` 4b, **a confirmar**); `npm ci` con lockfile | Sale una vulnerabilidad crítica en `@supabase/supabase-js`: ningún check la frena hasta el PR del mes | **Sí** | **Hecho:** `npm audit --omit=dev --audit-level=high` en `chequeos`. Hoy: producción 0; desarrollo 1 crítica (`cross-spawn`, solo Windows) y 3 moderadas (`minimatch` vía eslint), que no van al build |

**Además (fuera de los 18, pedido explícito):** el hook de Edit/Write impide que un agente escriba `.env` y edite una
migración que ya está en origin (la CI no ve lo segundo hasta el PR, y en producción puede estar aplicada), y
`permissions.deny` impide que lea `.env` con Read ([hooks.md](hooks.md)).

## 3. Objetivos

1. Cada fila "Sí" de §2 tiene su segunda capa hecha (orden-archivos) o en un slice escrito (v5) o en un paso del dueño.
2. Ninguna capa nueva sin su test o su prueba: el hook (`scripts/hooks/guardia.test.js`, 17 casos), el build
   (`scripts/build-sin-claves.test.js`), los workflows (`scripts/workflows.test.js` y `actionlint`).
3. Nada que cambie cómo trabaja el equipo hoy, salvo S118 (volver a entrar cada N días) y S119 (si el dueño lo pide).

## 4. Historias

- Como **agente** que trabaja el repo, si por error preparo un commit con una clave o un RUT, quiero que se pare
  antes de salir del Mac y me diga qué archivo y qué regla, sin mostrar el valor.
- Como **dueño**, si alguien deja la agencia, quiero que al eliminarlo deje de leer datos **al tiro**, no en una hora.
- Como **dueño**, si a alguien le roban la sesión, quiero que no pueda bajar todos los contactos en un minuto y que
  quede registrado quién miró qué.
- Como **quien llega**, quiero saber en una página qué protege a cada riesgo y qué hacer si una capa salta.

## 5. Lo que se hizo en `orden-archivos` (S, con su prueba)

| Id | Qué | Dónde | Prueba |
|---|---|---|---|
| S-HK-1 | Hook de Bash: `git commit`/`git push` sin claves ni datos personales | `.claude/settings.json`, `scripts/hooks/guardia.mjs` | `scripts/hooks/guardia.test.js` |
| S-HK-2 | Hook de Edit/Write: `.env` y migraciones ya en origin; `deny` de Read sobre `.env` | `.claude/settings.json`, `scripts/hooks/guardia.mjs` | ídem |
| S-CI-1 | `npm audit` de producción, altas y críticas, en `chequeos` | `.github/workflows/ci.yml` | `scripts/workflows.test.js`, `actionlint` |
| S-CI-2 | gitleaks sobre toda la historia, cada lunes y a mano | `.github/workflows/claves-historia.yml` | `scripts/workflows.test.js`, `actionlint`; corrida local: 0 hallazgos |
| S-CI-3 | El build falla si una `VITE_` trae la clave secreta | `vite.config.js` | `scripts/build-sin-claves.test.js` |
| S-DOC | Este PRD, [hooks.md](hooks.md), "Seguridad" en `CLAUDE.md`, operación y CI al día | `docs/`, `CLAUDE.md` | `scripts/docs-enlaces.test.js` |

## 6. Lo que NO se hace (y por qué)

- **Cifrar columnas** (pgsodium, Vault o en el navegador): rompe la búsqueda, el despacho y el importador, y la llave
  quedaría donde está el atacante probable (una sesión de miembro). Lo que protege de verdad es leer menos (S119) y
  que la sesión muera en la base (S118). En reposo y en tránsito ya cifra la plataforma; los respaldos, gpg.
- **Cookies `httpOnly`** (un backend propio o un proxy que guarde la sesión): otra pieza que operar para 5–10 personas.
  La CSP, el escape único y S118 cubren el robo por XSS en capas.
- **Reescribir la historia de git** (S23 parte 2): el escaneo completo da 0; si algún día aparece una clave, se
  **rota** (runbook, anexo B) y reescribir lo decide el dueño por escrito.
- **Reglas de contraseña, borrar respuestas del formulario, apagar Apify o "Importar mis datos":** decisiones cerradas.
- **WAF o rate limit de Vercel, Page Integrity, Secret scanning de GitHub:** de pago o no disponibles en el plan; las
  capas de §2 ya cubren esos riesgos para este tamaño.
- **Un tope general a la Data API de miembros:** equipo interno; el dato sensible lo acota S119.
- **Cerrar los avisos de desarrollo de `npm audit`** en este cambio: no van al build; los toma el PR de Dependabot o
  un `npm audit fix` aparte (§10).

## 7. Slices (para `v5`; salen a producción con la v5)

Tamaño: **S** ≈ 1 día de agente, **M** ≈ 2.

| Slice | Qué | Puntos | Rama | Tamaño | Base | Requiere | Evidencia de HECHO (en la rama) |
|---|---|---|---|---|---|---|---|
| [S118](slices/S118-sesion-en-la-base.md) | La sesión vive en la base: cerrada o vieja, no lee | 5, 8 | `v5` | M | Sí | — | `supabase/tests/database/47_sesion_en_la_base.test.sql` (hecho) |
| [S119](slices/S119-contactos-de-a-uno.md) | Contactos de a uno, con tope y registro | 4, 6, 16 | `v5` | M | Sí | **el sí del dueño en SB-07** | `supabase/tests/database/48_contactos_de_a_uno.test.sql` y `49_contactos_sin_tope_en_campanas.test.sql` (hecho) |

## 8. Orden por prioridad

1. **Ya (dueño, sin código):** confirmar que producción responde (§9, R1); encender el CAPTCHA de Auth (punto 11,
   `despliegue.md` paso 6) y borrar el comodín de Redirect URLs (SEG-2, `salida-v5.md` paso 9b); confirmar las
   alertas de Dependabot (`despliegue.md` 4b).
2. **Hecho en `orden-archivos`:** §5. Sale a `main` con el merge final de `orden-archivos`; `claves-historia.yml`
   empieza a correr cuando está en `main` (los programados solo corren desde la rama por defecto).
3. **S118 en `v5`**, antes de la salida de la v5: no depende de nada.
4. **SB-07 (decisión del dueño) y, si es sí, S119 en `v5`.** Si la v5 sale antes, S119 sale con la siguiente.
5. Los avisos de desarrollo de `npm audit` con el PR mensual de Dependabot.

## 9. Riesgos

| Id | Riesgo | Qué tan probable | Qué se hace |
|---|---|---|---|
| R1 | Producción no respondió a las consultas de solo lectura del 2026-12-02 ("Database is possibly not accessible"): puede estar **pausada** (plan gratis, SB-03, y "Supabase sin pausas" no corre sin minutos de Actions) | Media | El dueño entra al panel; si está pausada, la reactiva. Las consultas de catálogo de §2 se repiten entonces |
| R2 | El hook bloquea por un falso positivo y frena a un agente | Media | Mensaje con archivo y regla; `gitleaks:allow` para lo inventado; salto con `RADAR_HOOK_SALTAR` (anotado) |
| R3 | `npm audit` pone en rojo un PR que no tocó dependencias porque salió un aviso nuevo | Media | Es el objetivo (el aviso existe); qué hacer en [hooks.md](hooks.md), "La CI". No se baja el nivel |
| R4 | `claves-historia.yml` gasta ~35 min de Actions al mes | Alta | Aceptado; si faltan minutos, el `cron` pasa a mensual (no se borra) |
| R5 | S118 saca el día que sale a quien tiene una sesión creada hace más de `sesion_dias` (30) | Media | Es lo que Ajustes ya promete (el navegador la cierra a los 30 días); se avisa en la salida; un admin sube `sesion_dias` (hasta 90) sin migración |
| R6 | S118 depende de `auth.sessions` (tabla interna de Supabase) | Baja | Ya la usa `private.cerrar_sesiones` (S65); pgTAP en `base-local.sh` y `supabase.yml` |
| R7 | S119 rompe una pantalla que lee `contactos` directo | Media | `grep` de cada lectura antes de la migración; los conteos (`src/datos/contactos.js:36`) pasan a RPC en el mismo slice |

## 10. Criterios de aceptación

- [x] Los 18 puntos con evidencia, caso concreto, capas y brecha (§2).
- [x] Cada brecha de CI, scripts, docs y hooks, hecha con su test o prueba (§5); `actionlint` en verde.
- [x] El hook bloquea (salida 2, mensaje en español, sin el valor) una clave, un RUT, un archivo de datos, `.env`,
  `.env.local` y una migración subida; deja pasar lo legítimo; el salto queda anotado.
- [x] Escaneo de toda la historia: 0 hallazgos; nada que rotar.
- [x] S118 y S119 (el dueño dijo sí en SB-07 el 2026-12-02) con sus criterios, en `v5` (y en `orden-archivos` al juntarlas).
- [ ] Los pasos del dueño de §8.1.
- Todo cambio, con la lista de "Antes de empujar" de `CLAUDE.md` en verde, sin datos personales y con
  `Co-Authored-By`.

## 11. Preguntas para el dueño

1. **SB-07:** ¿los datos de contacto se leen solo de a uno (S119)? Cambia que un miembro ya no puede exportar
   contactos en masa por la API; la app no cambia para quien la usa. **Respondida: sí (2026-12-02)**, sin tope en los
   creadores de sus campañas (el ajuste de S119).
2. **S118:** ¿el tope de la base es el mismo `sesion_dias` de Ajustes → Seguridad (hoy 30) también para quien entra
   sin "Mantener sesión"? Propuesta: sí (esas sesiones ya mueren al cerrar la pestaña; en la base quedan vivas).
   **Respondida: sí (2026-12-02, S118).**
3. ¿Producción está pausada (R1)?
