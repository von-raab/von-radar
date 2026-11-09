#!/usr/bin/env bash
# S69 · Restaura un respaldo de scripts/respaldo.sh (el .dump.gpg del workflow "Respaldo semanal") en una base de
# Supabase NUEVA y vacía que ya tiene el esquema del Radar (las migraciones aplicadas, sin seed).
#
#   RESPALDO_CLAVE=… bash scripts/restaurar-respaldo.sh <archivo.dump.gpg> <url de la base de destino>
#
# Qué hace:
#   1. Se niega si el destino ya tiene usuarios (auth.users) o creadores (public.personas): nunca pisa una base en uso.
#   2. Carga SOLO los datos (las tablas de public, private y auth, y los contadores de las secuencias), en una sola
#      transacción y con `session_replication_role = replica`, para que los triggers de firma, versión y tope no
#      reescriban lo que viene en el respaldo. auth.schema_migrations no se carga: es del Auth del destino.
#      Antes vacía las tablas que va a cargar (en una base nueva solo trae la fila inicial de config_equipo).
#   3. Imprime los conteos por tabla (bash scripts/respaldo.sh contar).
#
# El volcado sin cifrar no toca el disco: gpg → pg_restore → psql por tuberías. Lo único que se escribe es la lista de
# objetos (nombres de tablas, sin datos), en un archivo temporal que se borra al salir.
# Pasos completos para Supabase (proyecto nuevo, migraciones, URL): docs/operacion.md, "Restaurar un respaldo".
set -euo pipefail

PG_BIN="${PG_BIN:-/usr/lib/postgresql/17/bin}"
pg() { local b="$1"; shift; if [ -x "$PG_BIN/$b" ]; then "$PG_BIN/$b" "$@"; else "$b" "$@"; fi; }
aqui="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ $# -ne 2 ]; then
  echo "uso: RESPALDO_CLAVE=… bash scripts/restaurar-respaldo.sh <archivo.dump.gpg> <url de destino>" >&2
  exit 2
fi
archivo="$1"
url="$2"
if [ -z "${RESPALDO_CLAVE:-}" ]; then
  echo "Falta RESPALDO_CLAVE (la frase del respaldo) en el entorno." >&2
  exit 2
fi
[ -r "$archivo" ] || { echo "No encuentro el respaldo: $archivo" >&2; exit 2; }

# pg_restore puede cerrar la tubería antes del final (ya leyó lo que necesitaba): gpg recibe SIGPIPE. Por eso su
# salida no cuenta; un archivo que no se descifra llega vacío y el que falla es pg_restore.
descifrar() {
  gpg --batch --quiet --pinentry-mode loopback --decrypt \
    --passphrase-file <(printf '%s' "$RESPALDO_CLAVE") "$archivo"
}
sql() { pg psql --dbname="$url" -X -q -A -t -v ON_ERROR_STOP=1 "$@"; }

# 1. El destino tiene que estar vacío.
ocupado="$(sql -c "select (select count(*) from auth.users) + (select count(*) from public.personas)")"
if [ "$ocupado" != "0" ]; then
  echo "La base de destino ya tiene usuarios o creadores ($ocupado filas): restaura en un proyecto nuevo y vacío." >&2
  exit 1
fi

# 2. Qué se carga: datos de tablas y contadores de secuencias, salvo auth.schema_migrations.
umask 077
lista="$(mktemp)"
trap 'rm -f "$lista"' EXIT
(descifrar 2> /dev/null || true) | pg pg_restore --list \
  | grep -E '^[0-9]+; [0-9]+ [0-9]+ (TABLE DATA|SEQUENCE SET) ' \
  | grep -v -E ' (TABLE DATA|SEQUENCE SET) auth schema_migrations ' > "$lista" || true
tablas="$(awk '/ TABLE DATA /{for (i = 1; i <= NF; i++) if ($i == "DATA") { printf "%s\"%s\".\"%s\"", sep, $(i+1), $(i+2); sep = ", " }}' "$lista")"
if [ -z "$tablas" ]; then
  echo "El respaldo no trae datos de tablas." >&2
  exit 1
fi
echo "Cargando $(grep -c ' TABLE DATA ' "$lista") tablas…"

{
  echo "set session_replication_role = replica;"
  echo "truncate table $tablas;"
  (descifrar 2> /dev/null || true) | pg pg_restore --data-only --no-owner --use-list="$lista" --file=-
} | pg psql --dbname="$url" -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=terse --single-transaction --file=- > /dev/null

# 3. Conteos.
echo "Restaurado. Filas por tabla:"
bash "$aqui/respaldo.sh" contar "$url"
