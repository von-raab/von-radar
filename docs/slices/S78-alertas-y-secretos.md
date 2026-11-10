# S78 — Alerta de logins fallidos y detector de claves

**Rama:** `s78-alertas-y-secretos` · **Requiere:** S75

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S78`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/operacion.md`, `docs/runbook.md` §7 y este archivo. Skills `supabase`, `release-it`,
> `superpowers:test-driven-development`.

## Qué hacer
1. **Alerta de logins fallidos.** Primero averigua con la doc actual de Supabase (`search_docs` "auth audit logs") de
   dónde se pueden contar los intentos fallidos de un proyecto en plan gratis sin dar acceso amplio: la tabla
   `auth.audit_log_entries` (si Auth todavía escribe ahí) o la API de logs. Si es la tabla: una RPC `security
   definer` `logins_fallidos_recientes()` que devuelve solo un número (como `errores_recientes` de S69) y la vigía
   avisa si pasan de 30 en 24 h, comentando el issue `vigia` o abriendo uno `seguridad`. Si no hay una vía sin
   secretos nuevos, no lo implementes: documenta en el runbook §7 dónde mirarlo a mano y deja la razón en las notas.
2. **Detector de claves en la CI:** job `secretos` en `ci.yml` con gitleaks (acción fijada por SHA, sin subir
   reportes ni artefactos: pueden traer la clave). Reglas extra para `sb_secret_`, `sb_publishable_` reales y URLs de
   Postgres con contraseña. Agrega el check `secretos` a los exigidos por `merge-automatico.yml`. Test en
   `scripts/workflows.test.js`; comprueba con un commit de prueba en una rama aparte que una clave falsa con el
   formato real lo pone en rojo (y bórralo).

## Criterios de aceptación
- [ ] Tests de lo que se implemente; runbook §7 y `docs/operacion.md` al día.
- [ ] La evidencia de HECHO es el job `secretos` en `.github/workflows/ci.yml` en `main`.

## Notas de ejecución

**Punto 1 — alerta de logins fallidos: no se implementó (no hay vía sin secretos nuevos).**
- Doc actual de Supabase (`search_docs` "auth audit logs", 2026-11-10): `auth.audit_log_entries` guarda eventos como
  `login`, `logout`, `token_refreshed` o `user_modified`, pero **no hay una acción de login fallido**; los intentos con
  clave equivocada (`invalid_credentials`) quedan solo en los logs de Auth (`auth_logs`), que se leen con el Logs
  Explorer o con la API de gestión (`v1-get-project-logs`, rango máximo 24 h). La guía además permite apagar la
  escritura de la auditoría en la base.
- Base real, consulta de solo lectura con conteos agrupados por acción (sin filas ni correos): `auth.audit_log_entries`
  **no tiene ninguna fila**. Auth de este proyecto no escribe su auditoría en Postgres.
- Por eso una RPC `logins_fallidos_recientes()` devolvería siempre 0: una alerta que nunca suena. La vía que sí
  funciona (API de gestión) pide guardar en GitHub un token de acceso a la cuenta de Supabase, que es un secreto nuevo
  y amplio. Queda documentado en el runbook §7 ("Logins fallidos: se miran a mano"), con el umbral de 30 en 24 h.

**Punto 2 — detector de claves: hecho.**
- Job `secretos` en `ci.yml`. Se usó el **binario oficial de gitleaks 8.30.1 verificado con su SHA-256** en vez de
  `gitleaks-action` (fijada por SHA, v3.0.0 = `e0c47f4`): la acción pide licencia si el repo pasa a una organización
  (lo prevé el runbook §1; la CI quedaría en rojo de un día para otro) y por defecto sube un SARIF como artefacto y
  comenta el PR. Con el binario no hay nada que apagar: no se sube nada y `--redact` tapa el valor en el log.
- Alcance: `gitleaks dir .` (el árbol) y `gitleaks git --log-opts=BASE..HEAD` (los commits del PR; en `main`, los del
  push). La historia completa tarda ~8 min (los `index.html` de 4 MB de la fase 1, decenas de versiones), así que se
  revisó a mano una vez: con las reglas por defecto, 6 hallazgos `generic-api-key`, todos valores inventados de tests
  (`sb_secret_FALSA_0x`, un token de 43 caracteres de `errores.test.js`, la clave del seed en `supabase.yml`); con las
  reglas propias, 2 en `db293ba` (la versión anterior de las claves de prueba del importador, un texto legible tipo
  `sb_secret_CLAVE_DE_…`). Ninguna clave real.
- El árbol actual queda limpio: `gitleaks:allow` en las 4 líneas de tests con valores inventados y una entrada en
  `[[allowlists]]` acotada a `generic-api-key` y a la clave sintética del seed (está dentro de un bloque de shell).
- Reglas propias (`.gitleaks.toml`): `supabase-clave-secreta`, `supabase-clave-publishable` (20+ caracteres tras el
  prefijo: no marcan las claves cortas de los tests) y `postgres-url-con-clave` (con excepciones para `[YOUR-PASSWORD]`,
  `<…>`, `$VAR`, `***` y `postgres:postgres@127.0.0.1|localhost`). `scripts/workflows.test.js` prueba esas expresiones
  con claves armadas por partes, y el job.
- `merge-automatico.yml` exige `secretos` junto a `ci` y `datos-personales`.
- Prueba "pone en rojo": como GitHub Actions estaba en pausa (cuota del mes), en vez del commit en una rama remota se
  probó gitleaks 8.30.1 en local (brew) con esta configuración, fuera del repo y borrando los archivos después:
  un `.env` con `sb_secret_`, `sb_publishable_` y una URL de Postgres con clave falsos del formato real → 3 hallazgos
  (`postgres-url-con-clave`, `supabase-clave-secreta`, `supabase-clave-publishable`), exit 1; los ejemplos de la doc,
  la base local y `sb_secret_FALSA_01` → 0, exit 0; y en un repo temporal, una clave agregada y borrada en el commit
  siguiente → el árbol limpio pero `gitleaks git --log-opts=base..head` la encuentra, exit 1.
- La CI del PR no corrió (Actions en pausa): la evidencia de HECHO (el job verde en `main`) queda pendiente.
