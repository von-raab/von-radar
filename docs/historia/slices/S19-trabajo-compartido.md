# S19 — Trabajo compartido: guardar y retomar

**Ola C · P0 · Rama:** `s19-trabajo-compartido` · **Requiere:** S18 · **Paralelo con:** S20, S21

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S19`. Si no dice `LISTO`, haz lo que indica (por ejemplo `git pull --no-rebase origin main`) o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**: no implementes nada ni crees archivos de otros slices.
> Lee `CLAUDE.md`, `docs/historia/PRD-fase2-solido-seguro-supabase.md` (§4, §5 y §7) y `docs/historia/slices/S19-trabajo-compartido.md`, y ejecuta el slice S19. Primero el test que falla, después la implementación. El plan ya está aprobado; no hace falta diseño previo. **Antes del PR:** `git pull --no-rebase origin main` y `npm test` en verde. Usa la rama que te asignó Conductor, sin renombrarla. No crees ni edites el PRD ni docs de otros slices: si falta un doc, detente y avisa.

## Qué hacer
Reemplaza `localStorage` por Supabase en todo lo que es **trabajo del equipo**. En `localStorage` quedan solo
`radar_tema`, `radar_son` y `radar_intro*`.

| Hoy (`localStorage`) | Pasa a |
|---|---|
| `radar_edits` (ediciones de fichas) | `ediciones`: con autor y fecha, se aplican sobre la persona y guardan historial |
| `radar_manuales` (altas manuales) | `personas` con `origen='manual'` + `cuentas` |
| `radar_campanas` | `campanas` |
| `radar_propuestas` (scouting) | `propuestas` |
| `radar_pers` (personalidad), `radar_aud_*` (audiencia manual) | columnas `jsonb` o tablas hijas de `personas` (decide y documenta) |
| `radar_noti`, `radar_cfg`, `radar_form` | `config_equipo` (escritura solo admin; esto lo hace S20) |

1. **Guardado automático de propuestas y campañas:**
   - debounce de 1 s, indicador "Guardado / Guardando… / Sin conexión";
   - **control de versión**: el UPDATE exige la `version` leída. Si otro la cambió, se avisa "Alguien más editó esta
     propuesta" con opción de recargar. Nunca se pisa en silencio.
2. **"Seguir donde quedé":** al entrar, ofrece la última propuesta o campaña que el usuario editó, ordenada por
   `updated_at` y `owner`.
3. **"Importar mis datos"** en "Más":
   - recibe el JSON de S11;
   - aplica primero la regla de migración `radar_er_v2` si el archivo no la trae aplicada;
   - muestra una vista previa ("12 ediciones, 3 altas, 2 campañas, 4 propuestas") y detecta duplicados contra lo que
     ya existe;
   - importa en una sola operación por tipo e informa el resultado.
4. Todo error de guardado se ve en pantalla; no hay fallas silenciosas.

## Criterios de aceptación
- [ ] Test (con 2 sesiones de Playwright, miembro A y miembro B):
  - lo que guarda A lo ve B al recargar;
  - si A y B editan la misma propuesta, el segundo recibe el aviso de conflicto.
- [ ] Test: el JSON de S11 (fixture sintético) se importa completo; una segunda importación no duplica nada.
- [ ] `grep -rn "localStorage" src` solo aparece en el `store` de preferencias de dispositivo.
- [ ] Un usuario sin membresía no puede leer ni guardar nada: la RLS lo rechaza (test).

## Riesgo de conflicto
Medio con S20 (los dos tocan "Más") y con S21 (el editor). Mergear en el orden S19 → S21 → S20.

## Notas de ejecución

- **Autor y fecha en cada guardado.** Migración `20261015200100_trabajo_compartido_firmas.sql`: `updated_by` en
  `propuestas` y `created_by`/`updated_by` en `campanas`, `personas` y `cuentas`, puestos por un trigger con
  `auth.uid()`; en `ediciones`, la fecha la fija la base (el autor ya lo exigía la RLS de S16). La creó
  `npx supabase migration new`, pero se renombró a `20261015200100` para que quede después de la última que ya está en
  `main` (`20261015200000`, con un timestamp escrito a mano); si no, `db push` la rechazaría por quedar antes. pgTAP en
  `supabase/tests/database/04_trabajo_compartido.test.sql`. Se aplica después del merge con `npx supabase db push`.
- **`radar_pers` y `radar_aud_*`:** columnas `jsonb` (`personas.personalidad`, `cuentas.audiencia_manual`), como decidió
  [S19-modelo-del-trabajo-del-equipo.md](S19-modelo-del-trabajo-del-equipo.md).
- **Campañas:** el Radar solo las crea (no hay editor de campañas), así que se guardan con un INSERT; el control de
  versión con guardado automático corre en las propuestas, que sí se editan. `crearCampanas` ya devuelve la `version`
  para cuando haya editor.
- **Altas manuales:** las filas salen del mismo mapeo que el importador (`importador/mapeo.js`) con `origen='manual'`, y
  vuelven por el adaptador como cualquier persona (`p.manual = 1`). La regla `radar_er_v2` y el paso de ids de personas
  fundidas dejaron de correr al cargar: corren al importar (`src/calculo/trabajo.js`, con los valores de los E2E de S3
  que salieron, I3 y 3.7, como tests unitarios).
- **Fotos:** siguen siendo una edición más (`campo = 'foto'`, data URL de ~10 KB) hasta que S21 las lleve a Storage.
- **Importar:** una operación por tipo (altas, ediciones, campañas, propuestas); personalidad y audiencia son un UPDATE
  por persona o cuenta, porque la tabla no deja INSERT de personas importadas. Después de importar se pide recargar.
- **E2E:** la base local es compartida por todos los tests en paralelo; lo que se crea lleva nombre único por corrida y
  lo que se edita es una persona del seed que nadie más toca (ver "Cómo probar" en CLAUDE.md). "Exportar mis datos" (S11)
  se queda: lee lo que quedó de antes en el navegador para subirlo con "Importar".
