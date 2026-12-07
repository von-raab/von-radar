# S24 — Fotos de perfil desde el export de Lefty

**Ola C · P1 · Rama:** `s24-fotos-lefty` · **Requiere:** S21 mergeado y un export de Lefty con la columna de foto de perfil

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S24`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/supabase.md` y `docs/historia/slices/S24-fotos-desde-lefty.md`, y ejecuta el slice S24. El export real vive **fuera del repo** (ruta en `.env`, variable `LEFTY_EXPORT`); nunca lo copies al repo, a los tests ni a los logs. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
Los datos del Radar traen el link de cada cuenta (4.451 de Instagram y 2.097 de TikTok), pero ninguna foto. Lefty sí exporta
la foto de perfil de cada cuenta. Es la fuente oficial que usa la agencia, y la foto corresponde a la **cuenta exacta**, no
a un parecido encontrado en un buscador.

Descartado: la API de imágenes de Google (Custom Search JSON API) no acepta clientes nuevos y se apaga el 2027-01-01, y
raspar Google viola sus términos. Además, buscar por nombre trae caras de otras personas.

## Qué hacer
1. **`importador/fuentes/lefty.js`** (hoy solo es el contrato):
   - Lee el export (xlsx o csv) desde la ruta de `LEFTY_EXPORT`.
   - Detecta las columnas de red, usuario y foto por su encabezado. Acepta variantes como "Profile picture", "Avatar",
     "Picture" o "Foto". Si no encuentra la columna de foto, termina con un error claro.
2. **Calce:** cada fila se une a una cuenta del Radar por `(red, usuario_norm)`, con `normU0` de `calculo/personas.js`.
   Reporta cuántas calzaron, cuántas no y cuántas personas quedan sin foto.
3. **Descarga inmediata:** las URLs de foto de Lefty o de las redes suelen **vencer en horas o días**.
   - Descarga cada imagen al correr, nunca guardes solo la URL.
   - Valida el tipo (`image/*`), redimensiona a 256 px y convierte a webp, con la misma regla de `calculo/fotos.js` de S21.
   - Concurrencia limitada (por ejemplo 4), reintentos con espera y un timeout por imagen.
4. **Subida:** sube a `fotos/personas/<id>.webp` con upsert usando la clave secreta (el importador nunca corre en el
   navegador) y guarda la ruta en `personas.foto`.
   - **No pises una foto subida a mano por el equipo:** si `personas.foto` ya tiene un valor puesto por un miembro
     (`updated_by` no nulo), se salta.
   - Con `--reemplazar`, se sobrescribe igual.
5. **Comando:** `npm run importar -- --fuente lefty-fotos`, con `--dry-run` (cuenta sin descargar ni subir) y
   `--limite N` para probar con pocas.
6. **Reporte final:** solo conteos (calzadas, subidas, saltadas, fallidas), nunca nombres ni URLs.

## Criterios de aceptación
- [ ] Tests (Vitest) con un export **sintético** de 5 filas: detección de columnas con encabezados en inglés y en
      español, calce por red y usuario, y fila sin calce.
- [ ] Test en la CI contra el Supabase local: con imágenes servidas por un servidor local del test, la carga sube 3 fotos.
      Una segunda corrida no vuelve a subir nada. Una foto puesta a mano no se pisa.
- [ ] `--dry-run` no descarga ni escribe nada.
- [ ] `docs/supabase.md` explica cómo exportar desde Lefty y cómo correr la carga.

## Riesgo de conflicto
Bajo: solo `importador/` y `docs/supabase.md`.
