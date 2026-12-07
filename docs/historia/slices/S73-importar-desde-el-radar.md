# S73 — Importar desde el Radar (solo admin)

**Rama:** `s73-importar-desde-el-radar` · **Requiere:** S61 y la confirmación del usuario (PRD §4.3)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S73`. Si no dice `LISTO`, detente y reporta el mensaje.
> **No empieces sin que el usuario haya elegido (a) o (b) de `docs/PRD-v4-entrega.md` §4.3.** Lee `CLAUDE.md`
> (Importador, S59), `docs/supabase.md` y este archivo.

## Qué hacer (U8, P9)
La operación más frecuente de la agencia (cargar datos nuevos) hoy solo se hace por terminal, con la clave secreta, en
la máquina del usuario.

1. Edge Function `supabase/functions/importar-datos/` con la misma forma que `admin-usuarios`: `index.ts` arma el
   cliente con la clave secreta que inyecta Supabase; la lógica en `.js` **reutiliza `importador/`** (mapeo, plan,
   tablas, carga, verificación, bitácora: son ESM puros; lo que use `node:` se adapta o se aísla). Exige sesión de admin.
   Acciones: `previsualizar` (el `--dry-run`: conteos por tabla) e `importar` (carga + verificación + fila en
   `importaciones`). Límite de tamaño y tiempo de la función documentados; si el archivo no cabe, dice cuánto es el tope.
2. Según lo que elija el usuario: (a) la función recibe el **export de Lefty** y la fuente `importador/fuentes/lefty.js`
   se implementa con el archivo de ejemplo que entregue (sintético); (b) recibe el **JSON** de siempre.
3. En Ajustes (B, solo admin): "Cargar datos nuevos": elegir archivo → vista previa (qué crea, actualiza, deja igual)
   → confirmar → resultado, con el indicador de S44 y el aviso de "la base está cargando: no edites campañas mientras
   tanto". Después, recargar datos (`cargarFilas` + `actualizarDatos`).
4. La fuente `lefty-fotos` sigue por terminal (sube a Storage, pesa).
5. La función no se despliega desde el slice. `docs/supabase.md` y `docs/runbook.md` (si S74 ya está) explican las
   dos vías.

## Criterios de aceptación
- [ ] Unitarios del manejador con la base en memoria del importador; la CI levanta el edge runtime y prueba la función
  con el fixture sintético (como `prueba-ci.mjs`).
- [ ] E2E en B: el admin previsualiza e importa el fixture sintético y ve los conteos y la fila en Eficiencia.
- [ ] La evidencia de HECHO es `pruebas/s73-*.spec.mjs` en `main`. Sin datos reales. CI en verde.
