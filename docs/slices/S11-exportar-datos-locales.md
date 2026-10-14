# S11 — Exportar mis datos locales

**Ola A · P0 (bloquea la migración) · Rama:** `s11-exportar-datos` · **Requiere:** nada · **Paralelo con:** S9, S10

> **Prompt para Conductor:**
> Lee `CLAUDE.md`, `docs/PRD-fase2-solido-seguro-supabase.md` (§5 y §7) y `docs/slices/S11-exportar-datos-locales.md`, y ejecuta el slice S11. Primero el test que falla, después el arreglo. Los tests usan `abrirRadar` y `enRadar`. El plan ya está aprobado; no hace falta diseño previo.

## Por qué

Hoy el trabajo del equipo vive en `localStorage`, en el navegador de cada persona y **en el dominio del
artifact**. Cuando la app pase a Vercel (ola C), ese `localStorage` no viaja, porque es otro dominio. Sin
esta exportación se pierden las ediciones, las altas manuales, las campañas y las propuestas. Este slice
tiene que estar **publicado en el artifact antes de la ola C**.

## Qué hacer

1. En el menú "Más", agregar **"Exportar mis datos"**. Armar un JSON versionado:
   ```json
   { "formato": "radar-datos-locales", "version": 1, "exportado": "<ISO>", "claves": { "<radar_*>": "<valor crudo>" } }
   ```
   - Incluye todas las claves `radar_*` de trabajo. Listarlas con `grep -oE "'radar_[a-z_]+'" index.html | sort -u`;
     hoy son 17, más las dinámicas `radar_aud_<id>|<red>`.
   - Excluir solo las preferencias del dispositivo: `radar_tema`, `radar_son`, `radar_intro`, `radar_intro_modo`.
   - Valor crudo quiere decir el string tal cual, sin reinterpretar.
2. Entregar el JSON de dos maneras, porque el sandbox del artifact puede bloquear las descargas:
   - **Descargar** `radar-mis-datos-AAAA-MM-DD.json`, con `Blob` + `<a download>`;
   - **Copiar al portapapeles**, como respaldo, con el patrón de copiar que ya existe.
3. Mostrar un resumen antes de exportar: cuántas ediciones, altas, campañas y propuestas hay. Agregar un
   aviso: "El archivo puede incluir datos de contacto que editaste: guárdalo en un lugar seguro y no lo
   compartas".
4. Todo acceso a `localStorage` va dentro de `try/catch`.

## Fuera de alcance

- **Importar.** Entrar el archivo del otro lado es otro slice; esto solo saca los datos.
- Sacar los datos de contacto del repo (la "opción B" pendiente).
- Cualquier sincronización con un servidor.

## Lo que quedó hecho

Sección nueva en `index.html`, `/* ===== EXPORTAR MIS DATOS ===== */`, justo después del menú "Más":

| Función | Qué hace |
|---|---|
| `expClaves()` | Las claves de trabajo guardadas ahora, ordenadas. La regla es el **prefijo** `radar_` menos `EXP_DISPOSITIVO`, no una lista escrita a mano: así entran solas las dinámicas `radar_aud_<id>\|<red>` y las que se agreguen después. |
| `expPaquete()` | `{formato, version, exportado, claves}`. Los valores salen crudos, sin `JSON.parse`. |
| `expTexto()` / `expArchivo()` | El JSON indentado y `radar-mis-datos-AAAA-MM-DD.json` (con `hoyISO`). |
| `expResumen()` | `{ediciones, altas, campanas, propuestas, audiencias, claves}`. Lo que no se puede leer cuenta cero, pero igual viaja en el paquete. |
| `abrirExportar()` | El panel, sobre el modal genérico `cmpw`/`cmpbox`. Botones `#expBajar` y `#expCopiar`. |

Detalles que vale la pena recordar:

- **`radar_er_v2` viaja.** Es la marca de una migración vieja de ER, no una preferencia del aparato, y la
  regla del slice es excluir solo las cuatro de dispositivo. Como el Radar la escribe al cargar, el
  `localStorage` nunca está del todo vacío en la práctica: el caso "vacío" se prueba limpiándolo después
  de cargar.
- **El resumen muestra cuatro cifras y no cinco.** La grilla `.params` acomoda cuatro en una fila o en dos
  pares; una quinta dejaba siempre un hueco gris. Los análisis de audiencia y el total de claves van en la
  línea de abajo.
- **`URL.revokeObjectURL` va con un `setTimeout`:** soltarlo en el mismo tic cancela la descarga en algunos
  navegadores.

## Criterios de aceptación

- [x] Test: sembrar claves de cada tipo (con valores sintéticos), exportar y comprobar que el JSON trae
      todas las de trabajo, ninguna de dispositivo, y los valores byte a byte iguales.
- [x] Test: el resumen cuenta bien cada tipo.
- [x] Test: con `localStorage` vacío, exporta un JSON válido con `claves: {}` y lo dice.
- [ ] Verificación manual **en el artifact publicado**: la descarga o la copia funcionan. Quien publica
      (desde Claude Code, con la herramienta Artifact) lo comprueba y lo anota en el PR.
- [x] `npm test` en verde.

Los tests están en `pruebas/s11-exportar-datos.spec.mjs` (10 casos).

## Riesgo de conflicto

Bajo: solo el menú "Más" y una función nueva.
