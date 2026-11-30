#!/usr/bin/env bash
# Las ramas de origin que ya están enteras en main, para limpiar GitHub después de las salidas (docs/ESTADO.md).
#
#   bash scripts/limpiar-ramas.sh                    → solo LISTA las ramas de origin contenidas en origin/main
#   bash scripts/limpiar-ramas.sh v5 mejoras         → igual, sin contar esas ramas (protegidas)
#   bash scripts/limpiar-ramas.sh --borrar [prot…]   → las lista y, si escribes "si", las borra de origin
#
# Una rama cuenta si `git branch -r --merged origin/main` la trae (todos sus commits están en main; el merge
# automático usa merge commits, así que una rama mergeada aparece). Nunca cuenta main ni HEAD, ni las de otro remoto.
# Borra con `git push origin --delete refs/heads/<rama>`: nunca toca etiquetas, aunque una se llame igual que la rama.
# Códigos de salida: 0 = listó, o borró · 1 = no se escribió "si": no se borró nada · 2 = uso o repo mal.
set -euo pipefail

uso() {
  sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'
}

BORRAR=0
PROTEGIDAS=" main HEAD "
for arg in "$@"; do
  case "$arg" in
    --borrar) BORRAR=1 ;;
    -h|--ayuda|--help) uso; exit 0 ;;
    -*) echo "Opción desconocida: $arg" >&2; uso >&2; exit 2 ;;
    *) PROTEGIDAS="$PROTEGIDAS$arg " ;;
  esac
done

RAIZ=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "Esto no es un repo de git." >&2; exit 2; }
cd "$RAIZ"
git remote get-url origin >/dev/null 2>&1 || { echo "Este repo no tiene el remoto origin." >&2; exit 2; }

# --prune: que no aparezcan ramas que ya se borraron en GitHub
git fetch -q --prune origin || echo "Aviso: no se pudo hacer git fetch; uso lo que hay en local." >&2
git rev-parse -q --verify "refs/remotes/origin/main^{commit}" >/dev/null \
  || { echo "No existe origin/main." >&2; exit 2; }

RAMAS=()
while IFS= read -r ref; do
  nombre=${ref#refs/remotes/origin/}
  case "$PROTEGIDAS" in *" $nombre "*) continue ;; esac
  RAMAS+=("$nombre")
done < <(git for-each-ref --merged refs/remotes/origin/main --format='%(refname)' refs/remotes/origin/)

if [ "${#RAMAS[@]}" -eq 0 ]; then
  echo "No hay ramas de origin contenidas en origin/main para borrar (sin contar:${PROTEGIDAS% })."
  exit 0
fi

echo "Ramas de origin contenidas en origin/main (${#RAMAS[@]}; sin contar:${PROTEGIDAS% }):"
printf '  %s\n' "${RAMAS[@]}"

if [ "$BORRAR" -eq 0 ]; then
  echo "Solo se listaron. Para borrarlas de GitHub: bash scripts/limpiar-ramas.sh --borrar [ramas que se quedan]"
  exit 0
fi

printf 'Escribe si para borrar estas %s ramas de origin (las etiquetas no se tocan): ' "${#RAMAS[@]}"
respuesta=""
read -r respuesta || true
if [ "$respuesta" != "si" ] && [ "$respuesta" != "sí" ]; then
  echo
  echo "No se borró nada."
  exit 1
fi

REFS=()
for r in "${RAMAS[@]}"; do REFS+=("refs/heads/$r"); done
git push origin --delete "${REFS[@]}"
echo "Listo: ${#RAMAS[@]} ramas borradas de origin."
