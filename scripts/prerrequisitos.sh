#!/usr/bin/env bash
# Dice qué slices están HECHOS, cuáles están LISTOS para lanzar y cuáles están BLOQUEADOS.
# Todo se evalúa contra origin/main (lo que ya está mergeado en GitHub), no contra la carpeta local.
#
#   bash scripts/prerrequisitos.sh          → tabla con el estado de todos los slices
#   bash scripts/prerrequisitos.sh S12      → paso 0 de un slice: sale con 0 si se puede trabajar
#
# Códigos de salida (con un slice): 0 = listo · 1 = bloqueado · 2 = este workspace está desactualizado
# · 3 = el slice ya está hecho en main.
set -u
cd "$(cd "$(dirname "$0")" && git rev-parse --show-toplevel)" || { echo "No encuentro el repo de este script."; exit 1; }
git fetch -q origin main 2>/dev/null || echo "Aviso: no se pudo hacer git fetch; uso el origin/main que hay en local."
REF=origin/main

# --- utilidades: todo mira el árbol de origin/main ----------------------------------------------
existe()   { git ls-tree -r --name-only "$REF" | grep -qE "$1"; }          # algún archivo calza con la regex
contiene() { git grep -qE "$1" "$REF" -- "${@:2}" 2>/dev/null; }          # algún archivo (de las rutas) contiene la regex
config_ok(){ gh variable list -R von-raab/von-radar 2>/dev/null | grep -q "^VITE_SUPABASE_URL"; }   # el usuario creó el proyecto y cargó la variable

# --- cuándo está HECHO cada slice (evidencia en origin/main) -------------------------------------
hecho() {
  case "$1" in
    S9)   contiene 'PID = new Map' index.html src ;;
    S10)  contiene 'segFactor' index.html src ;;
    S11)  contiene 'expPaquete' index.html src ;;
    S22a) contiene 'X-Robots-Tag' vercel.json ;;
    S12)  existe '^vite\.config\.(js|mjs|ts)$' && existe '^src/main\.js$' ;;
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
    # v2 (docs/PRD-v2-opcion-b.md): S30 deja src/ui/version.js; cada uno de S31–S39 deja su E2E pruebas/sNN-*.spec.mjs
    S30)  existe '^src/ui/version\.js$' ;;
    S31|S32|S33|S34|S35|S36|S37|S38|S39) existe "^pruebas/$(echo "$1" | tr 'S' 's')-.+\.spec\.mjs$" ;;
    # v2.1 (docs/PRD-v2-1-opcion-b.md): S40–S48 dejan su E2E; S49–S52 dejan su workflow
    S40|S41|S42|S43|S44|S45|S46|S47|S48) existe "^pruebas/$(echo "$1" | tr 'S' 's')-.+\.spec\.mjs$" ;;
    S49)  existe '^\.github/workflows/supabase-sin-pausas\.yml$' ;;
    # v3 (docs/PRD-v3-tipo-lefty.md): cada slice deja su E2E
    S53|S54|S55|S56|S57|S58|S59) existe "^pruebas/$(echo "$1" | tr 'S' 's')-.+\.spec\.mjs$" ;;
    # v4 (docs/PRD-v4-entrega.md): la entrega. Casi todos dejan su E2E; S69, S70 y S74 dejan archivos o contenido
    S60|S61|S62|S63|S64|S65|S66|S67|S68|S71|S72|S73|S75|S76|S77|S79|S80|S81|S82) existe "^pruebas/$(echo "$1" | tr 'S' 's')-.+\.spec\.mjs$" ;;
    S69)  contiene 'schema=auth' .github/workflows/respaldo-semanal.yml ;;
    S70)  contiene 'immutable' vercel.json ;;
    S78)  contiene 'secretos:' .github/workflows/ci.yml ;;
    S74)  existe '^docs/manual-del-radar\.md$' && existe '^docs/runbook\.md$' ;;
    S50)  existe '^\.github/workflows/respaldo-semanal\.yml$' ;;
    S51)  existe '^\.github/workflows/vigilancia-produccion\.yml$' ;;
    S52)  existe '^\.github/workflows/merge-automatico\.yml$' ;;
    *)    return 1 ;;
  esac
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
      ab-mergeado) existe '^src/estilos/b/indice\.css$' || f="$f PR-#35-(prueba-A/B)-mergeado-en-main" ;;   # la parte 2 de S23 la aprueba el usuario por escrito; no bloquea la parte 1
      \?)         f="$f slice-desconocido" ;;
      *)          hecho "$r" || f="$f $r" ;;
    esac
  done
  echo "$f"
}

SLICES="S9 S10 S11 S22a S12 S13 S14 S15 S16 S17 S18 S19 S20 S21 S22 S23 S24 S30 S31 S32 S33 S34 S35 S36 S37 S38 S39 S40 S41 S42 S43 S44 S45 S46 S47 S48 S49 S50 S51 S52 S53 S54 S55 S56 S57 S58 S59 S60 S61 S62 S63 S64 S65 S66 S67 S68 S69 S70 S71 S72 S73 S74 S75 S76 S77 S78 S79 S80 S81 S82"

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
[ -n "$(git ls-tree -r --name-only "$REF" docs/slices | grep -E "^docs/slices/${S}-")" ] || {
  echo "BLOQUEADO: no existe docs/slices/${S}-*.md en origin/main. No lo crees tú: avisa al usuario."; exit 1; }
if hecho "$S"; then echo "HECHO: $S ya está mergeado en main. No hay nada que hacer en este workspace."; exit 3; fi
f=$(faltan "$S")
if [ -n "$f" ]; then
  echo "BLOQUEADO: $S necesita antes:$f"
  echo "No implementes nada ni crees archivos de otros slices. Reporta este mensaje al usuario y detente."
  exit 1
fi
if ! git merge-base --is-ancestor "$REF" HEAD; then
  echo "DESACTUALIZADO: este workspace no tiene lo último de main."
  echo "Corre: git pull --no-rebase origin main   y vuelve a ejecutar este script."
  exit 2
fi
echo "LISTO: $S se puede ejecutar. Tienes lo último de main y sus dependencias están mergeadas."
[ "$S" = "S23" ] && echo "Recuerda: la parte 2 de S23 (reescribir el historial) requiere la aprobación escrita del usuario."
exit 0
