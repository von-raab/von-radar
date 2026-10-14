# S11 — Exportar mis datos locales

**Ola A · P0 (bloquea la migración) · Rama:** `s11-exportar-datos` · **Requiere:** nada · **Paralelo con:** S9, S10

> **Prompt para Conductor:**
> Lee `CLAUDE.md`, `docs/PRD-fase2-solido-seguro-supabase.md` (§5 y §7) y `docs/slices/S11-exportar-datos-locales.md`, y ejecuta el slice S11. Primero el test que falla, después el arreglo. Los tests usan `abrirRadar` y `enRadar`. El plan ya está aprobado; no hace falta diseño previo.

## Por qué
Hoy el trabajo del equipo vive en `localStorage`, en el navegador de cada persona y **en el dominio del artifact**.
Cuando la app pase a Vercel (ola C), ese `localStorage` no viaja, porque es otro dominio. Sin esta exportación se
pierden las ediciones, las altas manuales, las campañas y las propuestas. Este slice tiene que estar **publicado en el
artifact antes de la ola C**.

## Qué hacer
1. En el menú "Más", agrega **"Exportar mis datos"**. Arma un JSON versionado:
   ```json
   { "formato": "radar-datos-locales", "version": 1, "exportado": "<ISO>", "claves": { "<radar_*>": "<valor crudo>" } }
   ```
   - Incluye todas las claves `radar_*` de trabajo. Lístalas con `grep -oE "'radar_[a-z_]+'" index.html | sort -u`; hoy
     son 17, más las dinámicas `radar_aud_<id>|<red>`.
   - Excluye solo las preferencias del dispositivo: `radar_tema`, `radar_son`, `radar_intro`, `radar_intro_modo`.
   - Valor crudo quiere decir el string tal cual, sin reinterpretar.
2. Entregar el JSON de dos maneras, porque el sandbox del artifact puede bloquear las descargas:
   - **Descargar** `radar-mis-datos-AAAA-MM-DD.json`, con `Blob` + `<a download>`;
   - **Copiar al portapapeles**, como respaldo, con el patrón de copiar que ya existe.
3. Mostrar un resumen antes de exportar: cuántas ediciones, altas, campañas y propuestas hay. Agrega un aviso: "El
   archivo puede incluir datos de contacto que editaste: guárdalo en un lugar seguro y no lo compartas".
4. Todo acceso a `localStorage` va dentro de `try/catch`.

## Criterios de aceptación
- [ ] Test: sembrar claves de cada tipo (con valores sintéticos), exportar y comprobar que el JSON trae todas las de
      trabajo, ninguna de dispositivo, y los valores byte a byte iguales.
- [ ] Test: el resumen cuenta bien cada tipo.
- [ ] Test: con `localStorage` vacío, exporta un JSON válido con `claves: {}` y lo dice.
- [ ] Verificación manual **en el artifact publicado**: la descarga o la copia funcionan. Quien publica (desde Claude
      Code, con la herramienta Artifact) lo comprueba y lo anota en el PR.
- [ ] `npm test` en verde.

## Riesgo de conflicto
Bajo: solo el menú "Más" y una función nueva.
