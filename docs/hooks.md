# Hooks de Claude Code: la capa local de seguridad

Los hooks son comandos que Claude Code corre **antes** de cada herramienta (PreToolUse) y que pueden bloquearla. El
Radar trae dos, en `.claude/settings.json` (versionado: los recibe todo el que trabaja el repo con Claude Code), y un
solo script: `scripts/hooks/guardia.mjs`. Son la **capa local** de reglas que la CI revisa como **capa remota**: si
una falla o no corre (la CI sin minutos, un hook saltado), la otra lo ataja. El plan completo, con los 18 puntos:
[PRD-seguridad.md](PRD-seguridad.md).

## Qué hace cada hook

### 1. Bash: `git commit` y `git push` sin claves ni datos personales

- **Cuándo:** cada comando de Bash que trae `git commit` o `git push` (también `cd <dir> && git …` y `git -C <dir> …`).
  Cualquier otro comando pasa sin mirar nada (~50 ms).
- **Qué mira:** solo las **líneas agregadas** de lo que va a salir. En un commit, el staging (con `-a`/`--all`,
  también lo modificado sin agregar); en un push, los commits de `HEAD` que no están en ningún remoto. Y el texto del
  comando (un mensaje de commit con una clave).
- **Claves:** si `gitleaks` está instalado, `gitleaks stdin` con `.gitleaks.toml` (sus reglas por defecto más las seis
  del Radar), una sola vez por comando. Si no, las mismas reglas propias leídas de `.gitleaks.toml` (regex, entropía y
  excepciones) más un JWT (claves legacy `anon`/`service_role`) y una clave privada PEM. Respeta `gitleaks:allow`.
- **Datos personales:** `revisar()` de `scripts/chequeo-datos.js` (RUT, correos fuera de los dominios de ejemplo,
  `*.xlsx` y `datos.json`) sobre lo agregado de cada archivo.
- **Si encuentra algo:** salida 2 y un mensaje en español con el archivo, la regla y cuántas; **nunca el valor**.
  Claude Code no corre el comando y le muestra el mensaje al agente.
- **Por qué:** la CI encuentra la clave cuando ya está en GitHub, y ahí hay que rotarla. El hook la para antes de que
  salga del Mac. Y hoy se empuja directo a `orden-archivos` y `v5`, sin PR: `ci.yml` no revisa esos pushes.

### 2. Edit y Write: archivos que un agente no escribe

- **`.env` y `.env.*`** (salvo `.env.example`): las claves viven en el gestor de contraseñas y en los paneles
  (CLAUDE.md, "Secretos"). Un agente que "arregla" el `.env` termina con la clave en su contexto o en un commit.
- **Una migración de `supabase/migrations/` que ya está en origin** (cualquier rama remota la trae): puede estar
  aplicada en producción, y editarla deja la base y el repo distintos sin que nadie lo vea. Se crea otra con
  `npx supabase migration new <nombre> < /dev/null`. Una migración nueva (sin subir) se crea y se edita libre.

### Además: `permissions.deny`

`Read(**/.env)` y `Read(**/.env.local)`: la herramienta Read no abre esos archivos (las claves no entran al contexto
del agente ni a la transcripción). Para saber si una variable existe: `grep -c '^NOMBRE=' .env`.

## Cómo probarlo

- `npx vitest run scripts/hooks/`: repo y origin de mentira en una carpeta temporal; bloquea una clave (con y sin
  gitleaks), un RUT, un `datos.json`, `commit -a`, un push con la clave en un commit, `.env`, `.env.local` y una
  migración subida; deja pasar código normal, un correo de ejemplo, la URL de la base local, `.env.example`, una
  migración nueva y lo ya subido. Las claves de prueba se arman por partes.
- A mano, desde la raíz (salida 2 = bloqueado):

```bash
echo '{"tool_name":"Write","tool_input":{"file_path":"'$PWD'/.env"},"cwd":"'$PWD'"}' | node scripts/hooks/guardia.mjs
echo '{"tool_name":"Bash","tool_input":{"command":"git commit -m x"},"cwd":"'$PWD'"}' | node scripts/hooks/guardia.mjs
```

- En Claude Code, `/hooks` muestra los dos. Si se editó `.claude/settings.json` con la sesión abierta, `/hooks` una
  vez (o reiniciar) los recarga.

## Saltarlo en una emergencia (y que quede anotado)

Solo una persona, para un falso positivo que bloquea algo urgente:

```bash
RADAR_HOOK_SALTAR="falso positivo en scripts/x.test.js, ver PR #123" claude
```

- La variable va en el entorno con que **se abre** Claude Code: un agente no la puede poner (un `VAR=… git commit`
  dentro de Bash no llega al hook).
- Cada salto se anota en `.git/radar-hooks.log` (fecha, motivo y lo que habría bloqueado, sin valores; no se
  versiona) y Claude Code lo avisa en pantalla.
- **La CI lo sigue revisando** (abajo): saltar el hook no salta `chequeos`. Si era una clave real, rótala igual
  (runbook, anexo B).
- No se desactiva con `disableAllHooks` ni borrando la entrada de `.claude/settings.json`: eso apaga la capa para
  todos y no deja rastro.

## Lo que no ve (a propósito)

- Un `.env` escrito desde Bash (`echo … > .env`) o un push de otra rama desde otro `HEAD`: el hook mira la
  herramienta y el `HEAD`; la CI y `claves-historia.yml` siguen.
- Commits hechos fuera de Claude Code (la terminal de una persona): ahí la capa es la CI.
- Si el hook no puede correr (sin git, JSON roto) deja pasar: no bloquea el trabajo por un error suyo.

## La CI: la capa remota

| Riesgo | Capa local (este hook) | Capa remota (la CI) |
|---|---|---|
| Una clave en git | `guardia.mjs` en commit y push | `chequeos` (gitleaks: árbol y commits del PR o del push a `main`) y `claves-historia.yml` (toda la historia, cada lunes) |
| Un dato personal en git | `guardia.mjs` (`revisar()` de `chequeo-datos.js`) | `chequeos` (`node scripts/chequeo-datos.js`, todo lo versionado) |
| Una migración subida que cambia | `guardia.mjs` en Edit/Write | `merge-automatico.yml` pide `migraciones-aplicadas`; `supabase.yml` aplica todo desde cero |
| La clave secreta en el build | `vite.config.js` falla si una `VITE_` la trae (también en Vercel) | `pruebas/s18-login-datos.spec.mjs` revisa `dist/` |
| Una dependencia vulnerable | — | `chequeos`: `npm audit --omit=dev --audit-level=high`; Dependabot (mensual y alertas) |

**Si `chequeos` sale en rojo en "Dependencias de producción sin vulnerabilidades altas":** `npm audit --omit=dev` dice
el paquete y la versión que lo arregla. Si es un parche o una menor, `npm update <paquete>` (o `npm audit fix
--omit=dev`) en un PR propio con la lista de "Antes de empujar"; si pide una mayor, un PR aparte con sus cambios. Si
no hay arreglo y la vulnerabilidad no aplica al Radar (por ejemplo, solo Windows), anótalo en el PR y decide con el
dueño; no se baja el `--audit-level`. Las de desarrollo no entran al build: las actualiza Dependabot.

**Si sale en rojo "Claves en toda la historia":** como el detector de claves ([operacion.md](operacion.md),
"Detector de claves"): una clave real **se rota primero** (runbook, anexo B). Reescribir la historia de git es una
decisión aparte del dueño, por escrito.
