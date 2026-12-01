#!/usr/bin/env bash
# Dice qué slices están HECHOS, cuáles están LISTOS para lanzar y cuáles están BLOQUEADOS.
# Todo se evalúa contra origin/main (lo que ya está mergeado en GitHub), no contra la carpeta local. Los de la v5
# (S83–S102, docs/PRD-v5-trabajo-diario.md) y los arreglos de la v5.1 (S103–S109, docs/PRD-v5-1-arreglos.md) se
# evalúan contra origin/v5, que sale de mejoras (v4 incluida; PRD v5 §8).
#
#   bash scripts/prerrequisitos.sh          → tabla con el estado de todos los slices
#   bash scripts/prerrequisitos.sh S12      → paso 0 de un slice: sale con 0 si se puede trabajar
#
# Códigos de salida (con un slice): 0 = listo · 1 = bloqueado · 2 = este workspace está desactualizado
# · 3 = el slice ya está hecho en su rama (main, o v5 para S83–S109).
set -u
cd "$(cd "$(dirname "$0")" && git rev-parse --show-toplevel)" || { echo "No encuentro el repo de este script."; exit 1; }
git fetch -q origin main 2>/dev/null || echo "Aviso: no se pudo hacer git fetch; uso el origin/main que hay en local."
git fetch -q origin v5 2>/dev/null || true   # la rama v5 sale de mejoras (PRD v5 §8, ajuste del 2026-11-18)
REF=origin/main
REF_V5=origin/v5

# --- utilidades: todo mira el árbol de origin/main ----------------------------------------------
existe()   { git ls-tree -r --name-only "$REF" | grep -qE "$1"; }          # algún archivo calza con la regex
contiene() { git grep -qE "$1" "$REF" -- "${@:2}" 2>/dev/null; }          # algún archivo (de las rutas) contiene la regex
config_ok(){ gh variable list -R von-raab/von-radar 2>/dev/null | grep -q "^VITE_SUPABASE_URL"; }   # el usuario creó el proyecto y cargó la variable
es_v5()    { case "$1" in S8[3-9]|S9[0-9]|S10[0-9]) return 0 ;; *) return 1 ;; esac; }   # la v5 y la v5.1
hay_v5()   { git rev-parse -q --verify "$REF_V5^{commit}" >/dev/null 2>&1; }             # ya existe origin/v5

# --- cuándo está HECHO cada slice (evidencia en origin/main; la v5, en origin/v5) ---------------------
hecho() {
  if es_v5 "$1"; then
    hay_v5 || return 1
    local REF="$REF_V5"   # existe y contiene la ven por alcance dinámico
  fi
  case "$1" in
    S9)   contiene 'PID = new Map' index.html src ;;
    S10)  contiene 'segFactor' index.html src ;;
    S11)  contiene 'expPaquete' index.html src ;;
    S22a) contiene 'X-Robots-Tag' vercel.json ;;
    S12)  existe '^vite\.config\.(js|mjs|ts)$' && existe '^src/(app/)?main\.js$' ;;
    S13)  existe '^src/calculo/.+\.js$' ;;
    S14)  existe '^src/vistas/home\.js$' ;;
    S15)  existe '^src/vistas/scouting\.js$' ;;
    S16)  existe '^supabase/migrations/.+\.sql$' && existe '^supabase/tests/' ;;
    S17)  existe '^importador/' ;;
    S18)  existe '^src/datos/cliente\.js$' ;;
    S19)  contiene "from\\(['\"]propuestas['\"]\\)" src ;;
    S20)  contiene "from\\(['\"]actividad['\"]\\)" src ;;
    S21)  contiene "storage[[:space:]]*\\.from\\(['\"]fotos['\"]\\)" src ;;
    S22)  contiene 'Content-Security-Policy' vercel.json ;;
    S24)  contiene "lefty-fotos" importador ;;
    S23)  ! existe '^src/datos/datos\.json$' && ! contiene '<script id="datos"' index.html ;;
    # v2 (docs/historia/PRD-v2-opcion-b.md): S30 deja src/ui/version.js; S31–S39 dejan su E2E pruebas/sNN-*.spec.mjs
    S30)  existe '^src/ui/version\.js$' ;;
    S31|S32|S33|S34|S35|S36|S37|S38|S39) existe "^pruebas/$(echo "$1" | tr 'S' 's')-.+\.spec\.mjs$" ;;
    # v2.1 (docs/historia/PRD-v2-1-opcion-b.md): S40–S48 dejan su E2E; S49–S52 dejan su workflow
    S40|S41|S42|S43|S44|S45|S46|S47|S48) existe "^pruebas/$(echo "$1" | tr 'S' 's')-.+\.spec\.mjs$" ;;
    S49)  existe '^\.github/workflows/supabase-sin-pausas\.yml$' ;;
    # v3 (docs/historia/PRD-v3-tipo-lefty.md): cada slice deja su E2E
    S53|S54|S55|S56|S57|S58|S59) existe "^pruebas/$(echo "$1" | tr 'S' 's')-.+\.spec\.mjs$" ;;
    # v4 (docs/PRD-v4-entrega.md): la entrega. Casi todos dejan su E2E; S69, S70 y S74 dejan archivos o contenido
    S60|S61|S62|S63|S64|S65|S66|S67|S68|S71|S72|S73|S75|S76|S77|S79|S80|S81|S82) existe "^pruebas/$(echo "$1" | tr 'S' 's')-.+\.spec\.mjs$" ;;
    S69)  contiene 'schema=auth' .github/workflows/respaldo-semanal.yml ;;
    S70)  contiene 'immutable' vercel.json ;;
    S78)  contiene 'gitleaks' .github/workflows/ci.yml ;;   # desde «mejoras» el job es chequeos, no secretos
    S74)  existe '^docs/manual-del-radar\.md$' && existe '^docs/runbook\.md$' ;;
    S50)  existe '^\.github/workflows/respaldo-semanal\.yml$' ;;
    S51)  existe '^\.github/workflows/vigilancia-produccion\.yml$' ;;
    S52)  existe '^\.github/workflows/merge-automatico\.yml$' ;;
    # v5 (docs/PRD-v5-trabajo-diario.md), en origin/v5: los de pantalla dejan su E2E; los de base, su pgTAP; Apify, su función
    S83|S84|S86|S87|S88|S89|S90|S91|S92|S93|S94|S95|S96|S97|S102) existe "^pruebas/$(echo "$1" | tr 'S' 's')-.+\.spec\.mjs$" ;;
    S85)  existe '^supabase/tests/database/.*historial.*\.test\.sql$' ;;
    S98)  existe '^supabase/tests/database/.*captura.*\.test\.sql$' ;;
    S99)  existe '^supabase/functions/captura/index\.ts$' ;;
    S100) existe '^supabase/functions/captura/fixtures/historias-.+\.json$' ;;
    S101) existe '^supabase/functions/captura/fixtures/.*perfiles.*\.json$' ;;
    # v5.1 (docs/PRD-v5-1-arreglos.md), en origin/v5: el E2E, el pgTAP o el test que cada slice nombra como evidencia
    S103|S105|S107) existe "^pruebas/$(echo "$1" | tr 'S' 's')-.+\.spec\.mjs$" ;;
    S104) existe '^supabase/tests/database/.*solo_admin.*\.test\.sql$' ;;
    S106) existe '^src/calculo/red\.test\.js$' ;;
    S108) existe '^supabase/tests/database/.*historial_familia.*\.test\.sql$' ;;
    S109) existe '^supabase/tests/database/.*captura_gasto_en_vuelo.*\.test\.sql$' ;;
    *)    return 1 ;;
  esac
}

# La v4 está en la base: sus últimos slices y la migración de "No aceptó" están en origin/main o, mientras la CI siga
# en pausa, en origin/v5 (que sale de mejoras; PRD v5 §8). REF es dinámico: hecho y existe lo ven.
v4_en_main() {
  local REF
  for REF in origin/main "$REF_V5"; do
    git rev-parse -q --verify "$REF^{commit}" >/dev/null 2>&1 || continue
    hecho S79 && hecho S80 && hecho S81 && hecho S82 && existe '^supabase/migrations/[0-9]+_no_acepto_y_quitar\.sql$' && return 0
  done
  return 1
}

# --- qué necesita cada slice antes de empezar ----------------------------------------------------
requiere() {
  case "$1" in
    S22a) echo "" ;;
    S12)  echo "S9 S10 S11 S22a" ;;
    S13)  echo "S12" ;;
    S14|S15) echo "S13" ;;
    S16)  echo "" ;;
    S17)  echo "S13 S16" ;;
    S18)  echo "S14 S15 S16 S17 config-supabase" ;;
    S19)  echo "S18" ;;
    S20|S21) echo "S19" ;;
    S22)  echo "S18" ;;
    S23)  echo "S17 S18 aprobacion" ;;
    S24)  echo "S21" ;;
    S30)  echo "ab-mergeado" ;;
    S31|S33|S34|S36|S39) echo "S30" ;;
    S32)  echo "S31 S36" ;;
    S35)  echo "S34" ;;
    S37)  echo "S36" ;;
    S38)  echo "S37" ;;
    S40|S41|S42|S45|S48|S49|S50|S51|S52) echo "S30" ;;
    S43)  echo "S42" ;;
    S44)  echo "S40" ;;
    S47)  echo "S45" ;;
    S46)  echo "S40 S41 S42 S43 S44 S45 S47 S48" ;;
    S53|S56|S58|S59) echo "S30" ;;
    S54|S55) echo "S53" ;;
    S57)  echo "S53 S56" ;;
    S60|S61|S62|S63|S64|S65|S66|S67|S69|S70) echo "S59" ;;
    S68|S72) echo "S60" ;;
    S71)  echo "S65" ;;
    S73)  echo "S61 confirmacion-s73" ;;
    S74)  echo "S60 S61 S62 S63 S64 S65 S66 S67 S68 S69 S70 S71 S72" ;;
    S75)  echo "S74" ;;
    S76|S77|S78) echo "S75" ;;
    S79|S80|S81|S82) echo "S76" ;;
    # v5: primero (S83–S91) → después (S92–S94) → al final (S95–S97); Apify (S98–S102) en paralelo
    S83|S85|S87|S98) echo "v4-en-main rama-v5" ;;
    S84)  echo "S83" ;;
    S86)  echo "S85" ;;
    S88)  echo "S84 S87" ;;
    S89)  echo "S88 S86" ;;
    S90)  echo "S89" ;;
    S91)  echo "S90" ;;
    S92|S93|S94) echo "S91" ;;
    S95|S96) echo "S92 S93 S94" ;;
    S97)  echo "S96" ;;
    S99)  echo "S98" ;;
    S100) echo "S99 S87" ;;
    S101) echo "S99" ;;
    S102) echo "S100 S101" ;;
    # v5.1: los arreglos de la revisión total, todos en paralelo sobre la v5 completa (PRD v5.1 §8)
    S103|S104|S105|S106|S107|S108|S109) echo "S97 S102" ;;
    S9|S10|S11) echo "" ;;
    *)    echo "?" ;;
  esac
}

faltan() {   # imprime lo que falta para el slice $1 (vacío = nada)
  local f=""
  for r in $(requiere "$1"); do
    case "$r" in
      config-supabase) config_ok || f="$f proyecto-Supabase+variable-VITE_SUPABASE_URL-en-GitHub(ver-docs/supabase.md)" ;;
      aprobacion) : ;;
      confirmacion-s73) f="$f eleccion-(a)-o-(b)-del-usuario-(docs/PRD-v4-entrega.md-§4.3)" ;;
      ab-mergeado) existe '^src/estilos/(b|pantallas)/indice\.css$' || f="$f PR-#35-(prueba-A/B)-mergeado-en-main" ;;   # la parte 2 de S23 la aprueba el usuario por escrito; no bloquea la parte 1
      v4-en-main) v4_en_main || f="$f integracion-v4-en-main-o-en-v5-(docs/salida-v4.md)" ;;
      rama-v5)    hay_v5 || f="$f rama-v5-creada-desde-mejoras-(docs/PRD-v5-trabajo-diario.md-§8)" ;;
      \?)         f="$f slice-desconocido" ;;
      *)          hecho "$r" || f="$f $r" ;;
    esac
  done
  echo "$f"
}

SLICES="S9 S10 S11 S22a S12 S13 S14 S15 S16 S17 S18 S19 S20 S21 S22 S23 S24 S30 S31 S32 S33 S34 S35 S36 S37 S38 S39 S40 S41 S42 S43 S44 S45 S46 S47 S48 S49 S50 S51 S52 S53 S54 S55 S56 S57 S58 S59 S60 S61 S62 S63 S64 S65 S66 S67 S68 S69 S70 S71 S72 S73 S74 S75 S76 S77 S78 S79 S80 S81 S82 S83 S84 S85 S86 S87 S88 S89 S90 S91 S92 S93 S94 S95 S96 S97 S98 S99 S100 S101 S102 S103 S104 S105 S106 S107 S108 S109"

if [ $# -eq 0 ]; then
  printf "%-5s %-10s %s\n" "Slice" "Estado" "Detalle"
  for s in $SLICES; do
    if hecho "$s"; then printf "%-5s %-10s\n" "$s" "HECHO"
    else
      f=$(faltan "$s")
      if [ -z "$f" ]; then printf "%-5s %-10s %s\n" "$s" "LISTO" "se puede lanzar"
      else printf "%-5s %-10s falta:%s\n" "$s" "BLOQUEADO" "$f"; fi
    fi
  done
  exit 0
fi

S="$1"
# La v5 se trabaja sobre la rama v5: su base, su doc y su evidencia están en origin/v5
RAMA=main; REF_S="$REF"
if es_v5 "$S"; then
  RAMA=v5
  if ! hay_v5; then
    f=$(faltan "$S"); [ -n "$f" ] || f=" rama-v5-creada-desde-main-(docs/PRD-v5-trabajo-diario.md-§8)"
    echo "BLOQUEADO: $S necesita antes:$f"
    echo "No implementes nada ni crees archivos de otros slices. Reporta este mensaje al usuario y detente."
    exit 1
  fi
  REF_S="$REF_V5"
fi
# El doc del slice: uno nuevo vive en docs/slices/ y, ya en producción, en docs/historia/slices/ (desde 2026-11-30). Se
# busca en las dos.
git ls-tree -r --name-only "$REF_S" docs | grep -E "^docs/(historia/)?slices/${S}-" >/dev/null || {
  echo "BLOQUEADO: no existe docs/slices/${S}-*.md (ni docs/historia/slices/${S}-*.md) en origin/$RAMA. No lo crees tú: avisa al usuario."; exit 1; }
if hecho "$S"; then echo "HECHO: $S ya está mergeado en $RAMA. No hay nada que hacer en este workspace."; exit 3; fi
f=$(faltan "$S")
if [ -n "$f" ]; then
  echo "BLOQUEADO: $S necesita antes:$f"
  echo "No implementes nada ni crees archivos de otros slices. Reporta este mensaje al usuario y detente."
  exit 1
fi
if ! git merge-base --is-ancestor "$REF_S" HEAD; then
  echo "DESACTUALIZADO: este workspace no tiene lo último de $RAMA."
  echo "Corre: git pull --no-rebase origin $RAMA   y vuelve a ejecutar este script."
  exit 2
fi
echo "LISTO: $S se puede ejecutar. Tienes lo último de $RAMA y sus dependencias están mergeadas."
[ "$S" = "S23" ] && echo "Recuerda: la parte 2 de S23 (reescribir el historial) requiere la aprobación escrita del usuario."
exit 0
