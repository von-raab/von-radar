#!/usr/bin/env bash
# S69 · El respaldo de la base, en un solo lugar: lo usan .github/workflows/respaldo-semanal.yml (contra producción)
# y la fase C ("Respaldo y restauración") de .github/workflows/supabase.yml (contra el Supabase local, con una clave
# de prueba). Así lo que se prueba en la CI es exactamente lo que corre cada domingo.
#
#   RESPALDO_CLAVE=… bash scripts/respaldo.sh volcar <url de la base> <salida.dump.gpg>
#   RESPALDO_CLAVE=… bash scripts/respaldo.sh verificar <archivo.dump.gpg>
#   bash scripts/respaldo.sh contar <url de la base>
#
# volcar     pg_dump (formato custom) de los esquemas public, private y auth (los usuarios: 19 FK de public apuntan a
#            auth.users; también sessions y refresh_tokens) directo a gpg (AES256). El volcado sin cifrar nunca toca
#            el disco. Storage NO va: el bucket `fotos` (las fotos de perfil) no está en el respaldo. Al restaurar,
#            personas.foto vuelve con la ruta de antes pero el archivo no existe en el proyecto nuevo (el Radar
#            muestra iniciales). Las que vinieron de Lefty se vuelven a subir con
#            `npm run importar -- --fuente lefty-fotos --reemplazar` (sin --reemplazar se salta a quien ya tiene
#            ruta: no sube ninguna); las que el equipo subió a mano desde el editor no están en ningún export y se
#            pierden. Ver docs/operacion.md, "Restaurar un respaldo".
# verificar  descifra a una tubería y solo cuenta entradas: que se abre con la frase, que no está casi vacío y que
#            trae los datos de auth.users.
# contar     una línea "esquema.tabla filas" por tabla de public, private y auth. Solo conteos, nunca filas.
#
# Usa el cliente de Postgres 17 de PG_BIN (por defecto el de apt en Ubuntu); si no está ahí, el del PATH.
# Nada de lo que imprime trae datos: solo nombres de tabla, tamaños y conteos.
set -euo pipefail

PG_BIN="${PG_BIN:-/usr/lib/postgresql/17/bin}"
pg() { local b="$1"; shift; if [ -x "$PG_BIN/$b" ]; then "$PG_BIN/$b" "$@"; else "$b" "$@"; fi; }

uso() {
  echo "uso: RESPALDO_CLAVE=… bash scripts/respaldo.sh volcar <url> <salida.dump.gpg>" >&2
  echo "     RESPALDO_CLAVE=… bash scripts/respaldo.sh verificar <archivo.dump.gpg>" >&2
  echo "     bash scripts/respaldo.sh contar <url>" >&2
  exit 2
}

clave() {
  if [ -z "${RESPALDO_CLAVE:-}" ]; then
    echo "Falta RESPALDO_CLAVE (la frase del respaldo) en el entorno." >&2
    exit 2
  fi
}

# pg_restore --list lee solo el índice y cierra la tubería: gpg recibe SIGPIPE. Por eso su salida no cuenta acá; un
# archivo que no se descifra (otra frase, roto) llega vacío y el que falla es pg_restore.
descifrar() {
  gpg --batch --quiet --pinentry-mode loopback --decrypt \
    --passphrase-file <(printf '%s' "$RESPALDO_CLAVE") "$1"
}

volcar() {
  [ $# -eq 2 ] || uso
  clave
  local url="$1" salida="$2"
  umask 077
  pg pg_dump --dbname="$url" --format=custom \
      --schema=public --schema=private --schema=auth --no-owner \
    | gpg --batch --yes --quiet --pinentry-mode loopback --symmetric --cipher-algo AES256 \
        --passphrase-file <(printf '%s' "$RESPALDO_CLAVE") \
        --output "$salida"
  echo "Cifrado: $(basename "$salida") ($(wc -c < "$salida" | tr -d ' ') bytes)"
}

verificar() {
  [ $# -eq 1 ] || uso
  clave
  local archivo="$1" lista entradas tablas usuarios
  lista="$( (descifrar "$archivo" 2> /dev/null || true) | pg pg_restore --list)" || {
    echo "::error title=Respaldo::No se pudo abrir el respaldo: ¿es la frase (RESPALDO_CLAVE) correcta?"
    exit 1
  }
  entradas="$(printf '%s\n' "$lista" | grep -c -v '^;' || true)"
  tablas="$(printf '%s\n' "$lista" | grep -c ' TABLE DATA ' || true)"
  usuarios="$(printf '%s\n' "$lista" | grep -c ' TABLE DATA auth users ' || true)"
  echo "El respaldo trae $entradas entradas, $tablas con datos de tablas (auth.users: $usuarios)."
  if [ "$entradas" -lt 10 ] || [ "$tablas" -lt 1 ]; then
    echo "::error title=Respaldo::El respaldo salió casi vacío ($entradas entradas)."
    exit 1
  fi
  if [ "$usuarios" -ne 1 ]; then
    echo "::error title=Respaldo::El respaldo no trae los usuarios (auth.users)."
    exit 1
  fi
}

contar() {
  [ $# -eq 1 ] || uso
  pg psql --dbname="$1" -X -q -A -t -F ' ' -v ON_ERROR_STOP=1 -c "
    select n.nspname || '.' || c.relname,
           (xpath('/row/c/text()',
                  query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')
           ))[1]::text
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and n.nspname in ('public', 'private', 'auth')
    order by 1"
}

orden="${1:-}"
[ -n "$orden" ] || uso
shift
case "$orden" in
  volcar) volcar "$@" ;;
  verificar) verificar "$@" ;;
  contar) contar "$@" ;;
  *) uso ;;
esac
