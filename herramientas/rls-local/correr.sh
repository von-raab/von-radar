#!/usr/bin/env bash
# Corre las pruebas de RLS sin Docker, sobre un Postgres 17 normal.
#
#   herramientas/rls-local/correr.sh [rutas de prueba...]   (por defecto, supabase/tests)
#
# Arma una base desechable (`radar_rls`), le aplica el remedo de Supabase
# (`supabase-minimo.sql`), después las migraciones y el seed en orden, y
# termina con el mismo `supabase test db` que corre la CI.
#
# Esto es una muleta para máquinas sin Docker. Donde manda es la CI, que usa
# `supabase start` + `supabase test db` con el stack de verdad.
#
# Necesita: postgresql@17 y la extensión pgTAP instalada en ese Postgres.
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
aqui="$raiz/herramientas/rls-local"
base="${RADAR_DB:-radar_rls}"
export PATH="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}:$PATH"

if ! command -v psql >/dev/null; then
  echo "No encuentro psql. Instálalo con: brew install postgresql@17" >&2
  exit 1
fi
if ! pg_isready -q 2>/dev/null; then
  echo "El servidor de Postgres no está corriendo. Levántalo con:" >&2
  echo "  brew services start postgresql@17" >&2
  exit 1
fi

echo "==> Rehaciendo la base $base"
dropdb --if-exists "$base"
createdb "$base"

echo "==> Remedo de Supabase (roles, auth, storage)"
psql -v ON_ERROR_STOP=1 -q -d "$base" -f "$aqui/supabase-minimo.sql"
# El rol `postgres` recién existe después del archivo anterior.
psql -v ON_ERROR_STOP=1 -q -d "$base" -c "alter database \"$base\" owner to postgres"

# Mismo search_path que una base de Supabase, para que pgTAP se vea sin prefijo.
psql -v ON_ERROR_STOP=1 -q -d "$base" \
  -c "alter database \"$base\" set search_path to \"\$user\", public, extensions"

# sslmode=disable: un Postgres de brew no habla TLS.
url="postgresql://postgres@localhost:5432/$base?sslmode=disable"

echo "==> Migraciones"
for m in "$raiz"/supabase/migrations/*.sql; do
  echo "    $(basename "$m")"
  psql -v ON_ERROR_STOP=1 -q -d "$url" -f "$m"
done

echo "==> Seed"
psql -v ON_ERROR_STOP=1 -q -d "$url" -f "$raiz/supabase/seed.sql"

echo "==> Pruebas de RLS"
cd "$raiz"
# `supabase test db` también necesita Docker (corre pg_prove en un contenedor),
# así que acá leemos la salida TAP con psql. Los archivos de prueba son los
# mismos que corre la CI.
python3 "$aqui/tap.py" "$url" "$@"

echo
echo "==> Advisors de seguridad"
./node_modules/.bin/supabase db advisors --db-url "$url" \
  --type security --level info --fail-on warn
