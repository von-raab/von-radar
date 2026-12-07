#!/usr/bin/env bash
# Base local para probar las migraciones y los pgTAP sin Docker ni GitHub Actions.
#
# Levanta un Postgres temporal (el de Homebrew, con pgTAP) en una carpeta fuera del repo, sin red (psql entra por un
# socket Unix dentro de esa carpeta; si la ruta no cabe, solo en 127.0.0.1), le pone
# la imitación mínima de Supabase (supabase/tests/imitacion.sql: NO es Supabase), aplica supabase/migrations/*.sql en
# orden y corre supabase/tests/database/*.sql con psql. No instala nada. La CI con el Supabase de verdad
# (.github/workflows/supabase.yml) sigue siendo la que confirma; esto es para no esperarla.
#
#   bash scripts/base-local.sh todo                 # todo de una vez; siempre limpia al final
#   bash scripts/base-local.sh iniciar [--puerto N]
#   bash scripts/base-local.sh migrar [--seed]
#   bash scripts/base-local.sh probar [archivo.sql ...]
#   bash scripts/base-local.sh psql [argumentos de psql]
#   bash scripts/base-local.sh parar
#
# pg_cron y pg_net no vienen con el Postgres de Homebrew: si faltan, `migrar` salta la línea `create extension if not
# exists pg_cron` (o `pg_net`) de las migraciones (sin tocar los archivos) y cron.schedule y net.http_post van a los de
# mentira de la imitación (net.http_post solo anota el pedido). Los dos pgTAP que piden pg_cron instalada quedan en skip
# solo en ese caso.
#
# Bash 3.2 (el de macOS). Pasa shellcheck. Test: scripts/base-local.test.js.
set -euo pipefail

PG_BIN="${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}"
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRACIONES="$RAIZ/supabase/migrations"
PRUEBAS="$RAIZ/supabase/tests/database"
IMITACION="$RAIZ/supabase/tests/imitacion.sql"
SEED="$RAIZ/supabase/seed.sql"
MARCA=".base-local"
PUERTO=""
HOST=""
# Lo más larga que puede ser la ruta de un socket Unix (sun_path de macOS: 104 bytes con el NUL final).
MAX_SOCKET=103
# Que nada del entorno cambie a qué base o cómo se conecta psql.
unset PGOPTIONS PGSERVICE PGSERVICEFILE PGHOSTADDR PGPASSWORD PGTZ PGDATABASE PGUSER PGHOST PGPORT
export PGCLIENTENCODING=UTF8

temporal() { local t="${TMPDIR:-/tmp}"; printf '%s' "${t%/}"; }
# Una carpeta por copia del repo (cada worktree la suya), salvo que se pida otra con BASE_LOCAL_DIR.
DIR="${BASE_LOCAL_DIR:-$(temporal)/radar-base-local-$(printf '%s' "$RAIZ" | cksum | cut -d' ' -f1)}"

decir() { printf 'base-local: %s\n' "$*"; }
fallar() { printf 'base-local: %s\n' "$*" >&2; exit 1; }

uso() {
  cat <<EOF
Uso: bash scripts/base-local.sh <subcomando> [opciones]

  iniciar [--puerto N]  initdb en una carpeta temporal fuera del repo y Postgres sin red: psql entra por un
                        socket Unix en esa carpeta (si la ruta no cabe, solo 127.0.0.1), con un puerto
                        libre (o el N que pidas)
  migrar [--seed]       la imitación de Supabase (supabase/tests/imitacion.sql) y supabase/migrations/*.sql
                        en orden; con --seed, también supabase/seed.sql
  probar [archivo ...]  los pgTAP de supabase/tests/database/*.sql (o solo los que pases), con un resumen por
                        archivo; termina con error si algo falla
  parar                 detiene Postgres y borra la carpeta
  todo [--puerto N]     iniciar, migrar --seed, probar y parar, en una carpeta propia que se borra siempre al
                        final, aunque algo falle
  psql [argumentos]     psql contra la base levantada

Variables:
  PG_BIN          carpeta bin de un Postgres con pgTAP (hoy: $PG_BIN;
                  por defecto /opt/homebrew/opt/postgresql@17/bin). Este script no instala nada
  BASE_LOCAL_DIR  carpeta de la base, fuera del repo (hoy: $DIR)
EOF
}

ahora_ms() { node -e 'process.stdout.write(String(Date.now()))'; }
segundos() { awk -v ms="$1" 'BEGIN { printf "%.1f s", ms / 1000 }' | tr . ,; }
desde() { segundos "$(( $(ahora_ms) - $1 ))"; }

revisar_postgres() {
  local b ext
  for b in initdb pg_ctl postgres psql pg_config; do
    [ -x "$PG_BIN/$b" ] || fallar "no encuentro $b en PG_BIN=$PG_BIN. Apunta PG_BIN a la carpeta bin de un Postgres 17 con pgTAP (en el Mac del equipo, /opt/homebrew/opt/postgresql@17/bin). Este script no instala nada."
  done
  ext="$("$PG_BIN/pg_config" --sharedir)/extension"
  [ -f "$ext/pgtap.control" ] || fallar "falta pgTAP en el Postgres de PG_BIN=$PG_BIN: no está $ext/pgtap.control. Este script no instala nada: apunta PG_BIN a un Postgres que ya traiga pgTAP."
  [ -f "$ext/pgcrypto.control" ] || fallar "falta pgcrypto en el Postgres de PG_BIN=$PG_BIN: no está $ext/pgcrypto.control. Este script no instala nada."
}

revisar_dir() {
  case "$DIR" in
    /*) ;;
    *) fallar "BASE_LOCAL_DIR tiene que ser una ruta absoluta (es $DIR)" ;;
  esac
  case "$DIR/" in
    "$RAIZ"/*) fallar "BASE_LOCAL_DIR tiene que quedar fuera del repo ($RAIZ); es $DIR" ;;
  esac
}

cargar_estado() {
  revisar_dir
  if [ ! -f "$DIR/$MARCA" ] || [ ! -f "$DIR/puerto" ] || [ ! -f "$DIR/host" ]; then
    fallar "no hay una base local levantada en $DIR. Empieza con: bash scripts/base-local.sh iniciar (o usa todo)"
  fi
  PUERTO="$(cat "$DIR/puerto")"
  HOST="$(cat "$DIR/host")"
  PG_BIN="$(cat "$DIR/pg_bin")"
  export PGPASSFILE="$DIR/pgpass"
}

sql() {
  "$PG_BIN/psql" -X -q -h "$HOST" -p "$PUERTO" -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"
}

# ¿Va por socket Unix? Sí, si la ruta del socket (con el puerto más largo) cabe y la carpeta no tiene caracteres que
# haya que citar en las opciones de postgres (pg_ctl -o pasa por un shell). Si no, TCP solo en 127.0.0.1.
con_socket() {
  local ruta="$DIR/.s.PGSQL.65535"
  [ "${#ruta}" -le "$MAX_SOCKET" ] || return 1
  case "$DIR" in
    *[!A-Za-z0-9/._-]*) return 1 ;;
  esac
  return 0
}

puerto_libre() {
  node -e 'const s = require("net").createServer(); s.listen(0, "127.0.0.1", () => { process.stdout.write(String(s.address().port)); s.close(); })'
}

# ---------------------------------------------------------------------------------------------------------------------
iniciar() {
  local pedido="${1:-}" puerto intento opciones locale version host red
  revisar_dir
  revisar_postgres
  if [ -e "$DIR/datos" ] || [ -e "$DIR/puerto" ]; then
    fallar "ya hay una base local en $DIR. Párala con: bash scripts/base-local.sh parar"
  fi
  if [ -e "$DIR" ] && [ ! -f "$DIR/$MARCA" ] && [ -n "$(ls -A "$DIR")" ]; then
    fallar "$DIR no está vacía y no es de base-local: elige otra con BASE_LOCAL_DIR"
  fi
  (umask 077 && mkdir -p "$DIR")
  : > "$DIR/$MARCA"
  # Si algo falla de acá en adelante, no queda nada.
  trap 'parar >/dev/null 2>&1 || true' EXIT
  printf '%s\n' "$PG_BIN" > "$DIR/pg_bin"
  od -An -N24 -tx1 /dev/urandom | tr -d ' \n' > "$DIR/clave"
  chmod 600 "$DIR/clave"

  version="$("$PG_BIN/pg_config" --version | awk '{ print $2 }')"
  # Como Supabase (C.UTF-8): orden por código y mayúsculas/minúsculas de Unicode. El proveedor builtin es de PG 17.
  if [ "${version%%.*}" -ge 17 ] 2>/dev/null; then
    locale="--locale-provider=builtin --builtin-locale=C.UTF-8 --locale=C"
  else
    locale="--locale=C"
  fi
  # shellcheck disable=SC2086 # $locale son varias opciones
  if ! LC_ALL=C "$PG_BIN/initdb" -D "$DIR/datos" -U postgres --pwfile="$DIR/clave" --auth=scram-sha-256 -E UTF8 $locale \
      --no-sync --no-instructions > "$DIR/initdb.log" 2>&1; then
    cat "$DIR/initdb.log" >&2
    fallar "initdb falló"
  fi

  # Sin red: psql entra por un socket Unix dentro de la carpeta (que es 700). En este Mac hay filtros de red (antivirus,
  # VPN con proxy transparente) que a ratos colgaban unos 300 s una conexión TCP a 127.0.0.1. Si la ruta del socket no
  # cabe, TCP solo en 127.0.0.1. Sin fsync: es una base de usar y tirar. LC_ALL=C porque en macOS, sin un locale
  # válido en el entorno, el postmaster se cae al arrancar ("postmaster became multithreaded").
  if con_socket; then
    host="$DIR"
    red="sin red"
    opciones="-c listen_addresses='' -c unix_socket_directories=$DIR"
  else
    host=127.0.0.1
    red="TCP en 127.0.0.1: la ruta del socket no cabe en $MAX_SOCKET caracteres"
    opciones="-c listen_addresses=127.0.0.1 -c unix_socket_directories=''"
  fi
  opciones="$opciones -c fsync=off -c synchronous_commit=off"
  opciones="$opciones -c full_page_writes=off -c timezone=UTC -c log_timezone=UTC"
  if [ -f "$("$PG_BIN/pg_config" --sharedir)/extension/pg_cron.control" ]; then
    opciones="$opciones -c shared_preload_libraries=pg_cron -c cron.database_name=postgres"
  fi
  for intento in 1 2 3; do
    puerto="${pedido:-$(puerto_libre)}"
    if LC_ALL=C "$PG_BIN/pg_ctl" -D "$DIR/datos" -l "$DIR/postgres.log" -w -t 30 -s start -o "-p $puerto $opciones" >/dev/null 2>&1; then
      break
    fi
    if [ -n "$pedido" ] || [ "$intento" = 3 ]; then
      tail -n 20 "$DIR/postgres.log" >&2 || true
      fallar "Postgres no arrancó en el puerto $puerto"
    fi
  done
  printf '%s\n' "$puerto" > "$DIR/puerto"
  printf '%s\n' "$host" > "$DIR/host"
  # En .pgpass el host de un socket es la ruta de la carpeta (con \ y : escapados).
  printf '%s:%s:*:postgres:%s\n' "$(printf '%s' "$host" | sed 's/[\\:]/\\&/g')" "$puerto" "$(cat "$DIR/clave")" > "$DIR/pgpass"
  chmod 600 "$DIR/pgpass"
  trap - EXIT
  if [ "$host" = 127.0.0.1 ]; then
    decir "Postgres $version en 127.0.0.1:$puerto ($red), datos en $DIR (fuera del repo)"
  else
    decir "Postgres $version por el socket Unix de la carpeta (puerto $puerto, $red), datos en $DIR (fuera del repo)"
  fi
}

# ---------------------------------------------------------------------------------------------------------------------
# Las extensiones que la imitación reemplaza cuando este Postgres no las trae.
IMITADAS="pg_cron pg_net"
patron_extension() {
  printf '%s' '^[[:space:]]*create[[:space:]]+extension[[:space:]]+(if[[:space:]]+not[[:space:]]+exists[[:space:]]+)?"?'"$1"'"?([[:space:]]|;|$)'
}

# Las que se pasan, como una alternativa del patrón: (pg_cron|pg_net).
alternativa() { local l; l="$(printf '%s|' "$@")"; printf '(%s)' "${l%|}"; }

# ¿El archivo crea alguna de estas extensiones? (sale 0 si sí)
crea_extension() {
  local f="$1"
  shift
  awk -v p="$(patron_extension "$(alternativa "$@")")" 'tolower($0) ~ p { e = 1 } END { exit !e }' "$f"
}

# El SQL de una migración sin `create extension ...` de las extensiones que se pasan (las que este Postgres no trae).
# La línea queda como comentario, así los números de línea de los errores siguen siendo los del archivo.
sin_extensiones() {
  local f="$1"
  shift
  awk -v archivo="${f##*/}" -v patron="$(patron_extension "$(alternativa "$@")")" '
    tolower($0) ~ patron {
      ext = tolower($0)
      sub(/^[[:space:]]*create[[:space:]]+extension[[:space:]]+(if[[:space:]]+not[[:space:]]+exists[[:space:]]+)?"?/, "", ext)
      sub(/[^a-z0-9_].*$/, "", ext)
      if ($0 !~ /;[[:space:]]*(--.*)?$/) {
        print "base-local: " archivo ":" NR ": el create extension de " ext " sigue en otra línea; no sé saltarlo" > "/dev/stderr"
        exit 3
      }
      print "-- base-local: " ext " no está en este Postgres (lo imita supabase/tests/imitacion.sql): " $0
      next
    }
    { print }
  ' "$f"
}

migrar() {
  local con_seed="${1:-}" t0 t f e n=0 log faltan
  cargar_estado
  log="$DIR/migrar.log"
  if [ "$(sql -At -c "select exists (select 1 from pg_namespace where nspname = 'auth')")" = t ]; then
    fallar "la base de $DIR ya está migrada. Para empezar de cero: bash scripts/base-local.sh parar, iniciar y migrar (o todo)"
  fi
  t0="$(ahora_ms)"
  t="$t0"
  if ! sql -1 -f "$IMITACION" > "$log" 2>&1; then
    cat "$log" >&2
    fallar "la imitación de Supabase (supabase/tests/imitacion.sql) falló"
  fi
  decir "imitación de Supabase (supabase/tests/imitacion.sql) en $(desde "$t")"

  # Las de IMITADAS que este Postgres no trae: su create extension se salta (la imitación ya puso las de mentira).
  faltan=()
  for e in $IMITADAS; do
    if [ "$(sql -At -c "select not exists (select 1 from pg_available_extensions where name = '$e')")" = t ]; then
      faltan+=("$e")
    fi
  done
  t="$(ahora_ms)"
  for f in "$MIGRACIONES"/*.sql; do
    if [ "${#faltan[@]}" -gt 0 ] && crea_extension "$f" "${faltan[@]}"; then
      decir "sin ${faltan[*]} en este Postgres: en ${f##*/} se salta su create extension (las imita imitacion.sql)"
      if ! sin_extensiones "$f" "${faltan[@]}" | sql -1 -f - > "$log" 2>&1; then
        cat "$log" >&2
        fallar "falló la migración ${f##*/}"
      fi
    elif ! sql -1 -f "$f" > "$log" 2>&1; then
      cat "$log" >&2
      fallar "falló la migración ${f##*/}"
    fi
    n=$((n + 1))
  done
  decir "$n migraciones de supabase/migrations en $(desde "$t")"

  if [ "$con_seed" = "--seed" ]; then
    t="$(ahora_ms)"
    if ! sql -1 -f "$SEED" > "$log" 2>&1; then
      cat "$log" >&2
      fallar "falló supabase/seed.sql"
    fi
    decir "seed (supabase/seed.sql) en $(desde "$t")"
  fi
  rm -f "$log"
  decir "migrar en $(desde "$t0")"
}

# ---------------------------------------------------------------------------------------------------------------------
# Cuenta el TAP de un archivo: "ok no_ok skip plan" (plan -1 si no hubo).
contar_tap() {
  awk '
    /^ok [0-9]+/ { ok++; if (tolower($0) ~ /# skip/) skip++; next }
    /^not ok [0-9]+/ { if (tolower($0) ~ /# todo/) ok++; else mal++; next }
    /^1\.\.[0-9]+/ { sub(/^1\.\./, ""); plan = $0 + 0 }
    END { print ok + 0, mal + 0, skip + 0, (plan == "" ? -1 : plan) }
  ' "$1"
}

# Lo que explica una falla: cada `not ok` con su diagnóstico y los errores de psql.
detalle_falla() {
  awk '
    /^not ok [0-9]+/ && tolower($0) !~ /# todo/ { print; diag = 1; next }
    diag && /^#/ { print; next }
    { diag = 0 }
    /ERROR:|FATAL:/ { print }
  ' "$1" | head -n 40 | sed 's/^/         /'
}

probar() {
  local archivos=() f salida rc ok mal skip plan pasan=0 fallan=0 total=0 skips=0 t0 detalle
  cargar_estado
  if [ "$#" -gt 0 ]; then
    for f in "$@"; do
      [ -f "$f" ] || fallar "no existe $f"
      archivos+=("$f")
    done
  else
    for f in "$PRUEBAS"/*.sql; do archivos+=("$f"); done
  fi
  salida="$DIR/probar.tap"
  t0="$(ahora_ms)"
  for f in "${archivos[@]}"; do
    rc=0
    sql -At -f "$f" > "$salida" 2>&1 || rc=$?
    read -r ok mal skip plan < <(contar_tap "$salida")
    total=$((total + ok + mal))
    skips=$((skips + skip))
    if [ "$rc" = 0 ] && [ "$mal" = 0 ] && [ "$plan" -ge 0 ] && [ "$plan" = $((ok + mal)) ]; then
      pasan=$((pasan + 1))
      if [ "$skip" -gt 0 ]; then
        printf '  ok     %s  %s aserciones, %s skip\n' "${f##*/}" "$ok" "$skip"
      else
        printf '  ok     %s  %s aserciones\n' "${f##*/}" "$ok"
      fi
    else
      fallan=$((fallan + 1))
      if [ "$mal" -gt 0 ]; then
        detalle="$mal de $((ok + mal)) aserciones fallan"
      elif [ "$rc" != 0 ]; then
        detalle="psql terminó con error después de $ok aserciones"
      else
        detalle="el plan dice $plan y corrieron $((ok + mal))"
      fi
      printf '  FALLA  %s  %s\n' "${f##*/}" "$detalle"
      detalle_falla "$salida"
    fi
  done
  rm -f "$salida"
  printf 'Resultado: %s archivos, %s pasan, %s fallan · %s aserciones, %s skip · %s\n' \
    "${#archivos[@]}" "$pasan" "$fallan" "$total" "$skips" "$(desde "$t0")"
  [ "$fallan" = 0 ]
}

# ---------------------------------------------------------------------------------------------------------------------
parar() {
  local pid
  revisar_dir
  if [ ! -e "$DIR" ]; then
    decir "no hay base local en $DIR: nada que parar"
    return 0
  fi
  [ -f "$DIR/$MARCA" ] || fallar "$DIR no es una carpeta de base-local (le falta $MARCA): no la borro"
  if [ -f "$DIR/datos/postmaster.pid" ]; then
    if [ -f "$DIR/pg_bin" ]; then PG_BIN="$(cat "$DIR/pg_bin")"; fi
    if ! "$PG_BIN/pg_ctl" -D "$DIR/datos" -m fast -w -t 30 -s stop >/dev/null 2>&1; then
      pid="$(head -n 1 "$DIR/datos/postmaster.pid" 2>/dev/null || true)"
      if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then kill -9 "$pid" 2>/dev/null || true; fi
    fi
  fi
  rm -rf "$DIR"
  decir "Postgres detenido y $DIR borrada"
}

todo() {
  local t0
  t0="$(ahora_ms)"
  revisar_postgres
  DIR="$(mktemp -d "$(temporal)/radar-base-local-todo.XXXXXX")"
  : > "$DIR/$MARCA"
  # Pase lo que pase (también Ctrl-C), al final no queda ni el proceso ni la carpeta. parar escribe en la salida de
  # siempre (3 y 4): si la señal llega en medio de un comando con su salida a un log, el trap corre con esa salida.
  exec 3>&1 4>&2
  trap 'rc=$?; parar >&3 2>&4 || true; exit $rc' EXIT
  iniciar "$@"
  trap 'rc=$?; parar >&3 2>&4 || true; exit $rc' EXIT
  migrar --seed
  probar
  decir "todo en $(desde "$t0")"
}

# ---------------------------------------------------------------------------------------------------------------------
trap 'exit 130' INT TERM

sub="${1:-}"
[ "$#" -gt 0 ] && shift
case "$sub" in
  iniciar|todo)
    puerto=""
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --puerto)
          [ "$#" -ge 2 ] || fallar "--puerto pide un número"
          puerto="$2"
          shift 2
          ;;
        *) uso >&2; fallar "opción desconocida para $sub: $1" ;;
      esac
    done
    case "$puerto" in
      ''|*[!0-9]*) [ -z "$puerto" ] || fallar "--puerto pide un número (es $puerto)" ;;
    esac
    if [ "$sub" = todo ]; then todo "$puerto"; else iniciar "$puerto"; fi
    ;;
  migrar)
    seed=""
    if [ "$#" -gt 0 ]; then
      if [ "$1" != "--seed" ] || [ "$#" != 1 ]; then uso >&2; fallar "migrar acepta solo --seed"; fi
      seed="--seed"
    fi
    migrar "$seed"
    ;;
  probar) probar "$@" ;;
  # Solo para scripts/base-local.test.js: el SQL de un archivo sin el create extension de las que se pasan.
  _sin_extensiones) [ "$#" -ge 2 ] || fallar "_sin_extensiones pide un archivo y una o más extensiones"; sin_extensiones "$@" ;;
  parar) parar ;;
  psql) cargar_estado; sql "$@" ;;
  ''|-h|--help|ayuda) uso >&2; exit 2 ;;
  *) uso >&2; fallar "subcomando desconocido: $sub" ;;
esac
