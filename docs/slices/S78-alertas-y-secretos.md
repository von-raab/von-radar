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
