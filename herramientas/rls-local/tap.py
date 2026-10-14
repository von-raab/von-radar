#!/usr/bin/env python3
"""Corre los archivos de prueba pgTAP con psql y lee la salida TAP.

En la CI esto lo hace `supabase test db`, que por dentro usa pg_prove dentro de
un contenedor. Acá no hay Docker, así que leemos el TAP a mano: es un formato
de tres líneas ("1..N", "ok N - ...", "not ok N - ...") y no da para más.
"""
import pathlib
import re
import subprocess
import sys

PSQL = "psql"
RE_RESULTADO = re.compile(r"^(not )?ok (\d+)(?: - (.*))?$")
RE_PLAN = re.compile(r"^1\.\.(\d+)$")


def correr(url: str, archivo: pathlib.Path) -> tuple[int, int, list[str]]:
    proc = subprocess.run(
        [PSQL, "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-d", url, "-f", str(archivo)],
        capture_output=True,
        text=True,
    )
    plan = None
    pasaron = 0
    fallas: list[str] = []
    ultimo_fallo: str | None = None

    for linea in proc.stdout.splitlines():
        if m := RE_PLAN.match(linea):
            plan = int(m.group(1))
            continue
        if m := RE_RESULTADO.match(linea):
            if m.group(1):
                ultimo_fallo = f"{archivo.name}: not ok {m.group(2)} - {m.group(3) or ''}"
                fallas.append(ultimo_fallo)
            else:
                pasaron += 1
                ultimo_fallo = None
            continue
        if linea.startswith("#") and ultimo_fallo:
            fallas.append("    " + linea)

    if proc.returncode != 0:
        fallas.append(f"{archivo.name}: psql terminó con {proc.returncode}")
        fallas.extend("    " + l for l in proc.stderr.strip().splitlines()[-12:])
    total = pasaron + sum(1 for f in fallas if f.startswith(archivo.name + ": not ok"))
    if plan is None:
        fallas.append(f"{archivo.name}: no imprimió plan (¿falta select plan(N)?)")
    elif plan != total:
        fallas.append(f"{archivo.name}: el plan dice {plan} pruebas y corrieron {total}")
    return pasaron, total, fallas


def main() -> int:
    url = sys.argv[1]
    rutas = [pathlib.Path(a) for a in sys.argv[2:]] or [pathlib.Path("supabase/tests")]
    archivos: list[pathlib.Path] = []
    for r in rutas:
        archivos.extend(sorted(r.glob("*.sql")) if r.is_dir() else [r])

    total_ok = 0
    todas_las_fallas: list[str] = []
    for archivo in archivos:
        pasaron, total, fallas = correr(url, archivo)
        total_ok += pasaron
        todas_las_fallas.extend(fallas)
        estado = "ok  " if not fallas else "FALLA"
        print(f"{estado} {archivo.name}: {pasaron}/{total}")

    if todas_las_fallas:
        print("\n--- Fallas ---")
        for f in todas_las_fallas:
            print(f)
        return 1
    print(f"\nTodo en verde: {total_ok} pruebas.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
