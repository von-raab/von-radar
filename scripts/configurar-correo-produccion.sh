#!/usr/bin/env bash
# Salida de la v4 · Configura el correo de Supabase Auth en PRODUCCIÓN por la Management API (PATCH
# /v1/projects/{ref}/config/auth): el SMTP de Google Workspace con la casilla remitente, las plantillas de invitación,
# de recuperación y (SEG-2, v5) la del Magic Link sin enlace, del repo (supabase/templates/, asuntos de
# supabase/config.toml), y el enlace de 24 horas (86400 s).
# Es lo mismo que docs/despliegue.md, paso 7 (b, c y d), sin copiar y pegar en el panel. Se corre DESPUÉS de que Vercel
# publique la v4: la plantilla de recuperación apunta a /crear-clave (docs/salida-v4.md).
#
#   bash scripts/configurar-correo-produccion.sh --remitente <casilla>              simula (por defecto): no escribe
#   bash scripts/configurar-correo-produccion.sh --remitente <casilla> --aplicar    copia, aplica y verifica
#   bash scripts/configurar-correo-produccion.sh --restaurar <copia.json>           vuelve a lo que guardó la copia
#
# Opciones: --puerto 465|587 (465 por defecto: TLS directo; 587: STARTTLS), --ref <ref> (fxnohhtyhchxvjhpedzd),
# --site-url <url> (https://von-radar.vercel.app; solo si el Radar se mudó a un dominio propio).
#
# Pide (o toma de SUPABASE_ACCESS_TOKEN) un token de acceso de Supabase con Auth Config y Project Settings en lectura
# y escritura sobre el proyecto, y con --aplicar, la contraseña de aplicación de Google de la casilla, con `read -s`.
# Nunca imprime ni guarda el token ni la contraseña: el token va a curl por una cabecera leída de una tubería
# (`-H @<(printf …)`, no queda en la lista de procesos) y la contraseña solo existe en memoria y en la tubería hacia
# curl. Lo que imprime y lo que guarda pasa por scripts/correo-produccion.js, que solo deja los campos de correo.
#
# --aplicar guarda antes una copia de la config actual SIN secretos en RADAR_RESPALDO_DIR (por defecto
# ~/radar-respaldos, siempre fuera del repo) e imprime su ruta: con ella, --restaurar vuelve atrás (salvo la
# contraseña SMTP, que la copia no guarda). Solo curl y node; sin jq. SUPABASE_API_URL es solo para los tests
# (scripts/correo-produccion.test.js), que corren contra una API de mentira en 127.0.0.1.
set -euo pipefail
set +x # nunca mostrar los comandos: uno lleva el token

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
JS="$RAIZ/scripts/correo-produccion.js"
API="${SUPABASE_API_URL:-https://api.supabase.com}"
REF="fxnohhtyhchxvjhpedzd"
SITE_URL="https://von-radar.vercel.app"
MODO="simular"
REMITENTE=""
PUERTO="465"
COPIA=""
DIR_COPIAS="${RADAR_RESPALDO_DIR:-$HOME/radar-respaldos}"
TOKEN=""
CODIGO=""
CUERPO=""

uso() {
  cat >&2 <<'EOF'
uso: bash scripts/configurar-correo-produccion.sh --remitente <casilla> [--simular | --aplicar] [--puerto 465|587]
     bash scripts/configurar-correo-produccion.sh --restaurar <copia.json>
     opciones comunes: --ref <ref del proyecto> --site-url <url del Radar>
Paso a paso: docs/salida-v4.md (y docs/despliegue.md, paso 7).
EOF
  exit 2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --simular) MODO="simular"; shift ;;
    --aplicar) MODO="aplicar"; shift ;;
    --restaurar) [ $# -ge 2 ] || uso; MODO="restaurar"; COPIA="$2"; shift 2 ;;
    --remitente) [ $# -ge 2 ] || uso; REMITENTE="$2"; shift 2 ;;
    --puerto) [ $# -ge 2 ] || uso; PUERTO="$2"; shift 2 ;;
    --ref) [ $# -ge 2 ] || uso; REF="$2"; shift 2 ;;
    --site-url) [ $# -ge 2 ] || uso; SITE_URL="$2"; shift 2 ;;
    -h | --help) uso ;;
    *) echo "Opción desconocida: $1" >&2; uso ;;
  esac
done

for programa in curl node; do
  if ! command -v "$programa" >/dev/null 2>&1; then
    echo "Falta $programa. Este script usa solo curl y node (el de .nvmrc); no instala nada." >&2
    exit 2
  fi
done

case "$API" in
  https://api.supabase.com | http://127.0.0.1:* | http://localhost:*) ;;
  *) echo "SUPABASE_API_URL solo puede ser https://api.supabase.com (o 127.0.0.1 en los tests)." >&2; exit 2 ;;
esac

# Qué se compara y se manda: los campos armados con la casilla, o los de una copia.
if [ "$MODO" = "restaurar" ]; then
  [ -f "$COPIA" ] || { echo "No existe la copia: $COPIA" >&2; exit 2; }
  OBJETIVO=(--copia "$COPIA" --ref "$REF")
else
  if [ -z "$REMITENTE" ]; then
    echo "Falta --remitente <casilla>: la dirección de Google Workspace que manda los correos." >&2
    uso
  fi
  OBJETIVO=(--remitente "$REMITENTE" --puerto "$PUERTO")
fi
node "$JS" revisar "${OBJETIVO[@]}"

# La copia va fuera del repo (trae las plantillas de antes, pero es configuración de producción).
if [ "$MODO" != "simular" ]; then
  case "$DIR_COPIAS" in /*) ;; *) DIR_COPIAS="$PWD/$DIR_COPIAS" ;; esac
  umask 077
  creada=""
  [ -d "$DIR_COPIAS" ] || { mkdir -p "$DIR_COPIAS"; creada="si"; }
  real="$(cd "$DIR_COPIAS" && pwd -P)"
  case "$real/" in
    "$RAIZ"/*)
      [ -z "$creada" ] || rmdir "$DIR_COPIAS" 2>/dev/null || true
      echo "La copia tiene que quedar fuera del repo ($DIR_COPIAS está adentro). Usa RADAR_RESPALDO_DIR=<otra carpeta>." >&2
      exit 2
      ;;
  esac
fi

leer_token() {
  TOKEN="${SUPABASE_ACCESS_TOKEN:-}"
  if [ -z "$TOKEN" ]; then
    read -r -s -p "Token de acceso de Supabase (no se muestra): " TOKEN || true
    echo >&2
  fi
  if [ -z "$TOKEN" ]; then
    echo "Falta el token de acceso de Supabase (SUPABASE_ACCESS_TOKEN): docs/salida-v4.md, requisitos." >&2
    exit 2
  fi
}

# GET o PATCH a config/auth. Deja el código HTTP en CODIGO y la respuesta en CUERPO (en memoria, nunca en disco ni en
# pantalla: trae otros secretos de Auth). Con PATCH, el JSON llega por stdin.
pedir() {
  local metodo="$1" salida
  if [ "$metodo" = "PATCH" ]; then
    salida="$(curl -sS --max-time 60 -X PATCH -w '\n%{http_code}' \
      -H @<(printf 'Authorization: Bearer %s\n' "$TOKEN") \
      -H 'Accept: application/json' -H 'Content-Type: application/json' --data-binary @- \
      "$API/v1/projects/$REF/config/auth")" || { echo "No se pudo conectar con $API." >&2; exit 1; }
  else
    salida="$(curl -sS --max-time 60 -X GET -w '\n%{http_code}' \
      -H @<(printf 'Authorization: Bearer %s\n' "$TOKEN") \
      -H 'Accept: application/json' \
      "$API/v1/projects/$REF/config/auth")" || { echo "No se pudo conectar con $API." >&2; exit 1; }
  fi
  CODIGO="${salida##*$'\n'}"
  CUERPO="${salida%$'\n'*}"
  case "$CODIGO" in 2??) return 0 ;; esac
  {
    case "$CODIGO" in
      401) echo "La Management API respondió 401: el token no sirve (vencido, revocado o mal copiado)." ;;
      403) echo "La Management API respondió 403: al token le falta permiso. Necesita Auth Config y Project Settings en lectura y escritura sobre $REF." ;;
      404) echo "La Management API respondió 404: no encuentra el proyecto $REF (o el token no lo ve)." ;;
      429) echo "La Management API respondió 429: demasiados pedidos. Espera un minuto y vuelve a correrlo." ;;
      *) echo "La Management API respondió $CODIGO al $metodo." ;;
    esac
    echo "Detalle: $(printf '%s' "$CUERPO" | node "$JS" mensaje)"
    [ "$metodo" = "PATCH" ] && echo "No se aplicó nada (Supabase rechazó el cambio entero)."
  } >&2
  exit 1
}

guardar_copia() {
  local base archivo n=1
  # nunca pisa otra copia (dos corridas en el mismo segundo: --aplicar y al tiro --restaurar)
  base="$DIR_COPIAS/auth-correo-$REF-$(date -u +%Y%m%dT%H%M%SZ)"
  archivo="$base.json"
  while [ -e "$archivo" ]; do n=$((n + 1)); archivo="$base-$n.json"; done
  (set -C; printf '%s' "$ACTUAL" | node "$JS" copia --ref "$REF" >"$archivo")
  echo "Copia de la config de correo de ahora, sin secretos: $archivo"
  echo "  (para volver atrás: bash scripts/configurar-correo-produccion.sh --restaurar \"$archivo\")"
}

confirmar() {
  local palabra="$1" respuesta=""
  read -r -p "Escribe $palabra para cambiar el correo de Auth de producción ($REF): " respuesta || true
  if [ "$respuesta" != "$palabra" ]; then
    echo "No se cambió nada."
    exit 1
  fi
}

verificar() {
  pedir GET
  echo "Verificación, campo por campo (lo que quedó en Supabase):"
  if printf '%s' "$CUERPO" | node "$JS" comparar "${OBJETIVO[@]}"; then
    echo "$1"
  else
    echo "Algún campo no quedó como se mandó (arriba, DISTINTO). Revísalo en el panel o vuelve atrás con --restaurar." >&2
    exit 1
  fi
}

echo "Proyecto $REF · modo: $MODO"
leer_token
pedir GET
ACTUAL="$CUERPO"
printf '%s' "$ACTUAL" | node "$JS" mostrar "${OBJETIVO[@]}" --site-url "$SITE_URL"

case "$MODO" in
  simular)
    echo "Simulación: no se cambió nada. Para aplicarlo, lo mismo con --aplicar."
    ;;
  aplicar)
    confirmar APLICAR
    guardar_copia
    CLAVE=""
    read -r -s -p "Contraseña de aplicación de Google de $REMITENTE (16 letras, no se muestra): " CLAVE || true
    echo >&2
    # el JSON con la contraseña queda en memoria; si la contraseña no sirve, node falla y no se manda nada
    PEDIDO="$(printf '%s' "$CLAVE" | node "$JS" cuerpo "${OBJETIVO[@]}")"
    CLAVE=""
    printf '%s' "$PEDIDO" | pedir PATCH
    PEDIDO=""
    verificar "Listo: el correo de Auth quedó configurado. Sigue con la prueba de humo (docs/salida-v4.md)."
    ;;
  restaurar)
    confirmar RESTAURAR
    guardar_copia
    PEDIDO="$(node "$JS" cuerpo "${OBJETIVO[@]}" </dev/null)"
    printf '%s' "$PEDIDO" | pedir PATCH
    PEDIDO=""
    verificar "Listo: volvió a lo que guardó la copia. La contraseña SMTP no se tocó."
    ;;
esac
