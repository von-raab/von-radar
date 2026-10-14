# S21 — Fotos de influencers en Supabase Storage

**Ola C · P1 · Rama:** `s21-fotos` · **Requiere:** S18 · **Paralelo con:** S19, S20

> **Prompt para Conductor:**
> Lee `CLAUDE.md`, `docs/PRD-fase2-solido-seguro-supabase.md` (§4 y §7) y `docs/slices/S21-fotos-storage.md`, y ejecuta el slice S21. Revisa la documentación vigente de Storage (subida, URLs firmadas, políticas) antes de implementar. El plan ya está aprobado; no hace falta diseño previo.

## Qué hacer
1. **Subida desde el editor:**
   - Reutiliza el redimensionado actual (canvas a 256 px).
   - Exporta a `image/webp` y sube a `fotos/personas/<id>.webp` con upsert.
   - Guarda la ruta en `personas.foto`. Ya no se guarda la foto en base64 en ediciones ni en `localStorage`.
2. **Mostrar:**
   - URLs firmadas pedidas en lote para las cartas visibles, con caché en memoria hasta poco antes de que venzan.
   - `<img loading="lazy" decoding="async">`.
   - Las iniciales siguen apareciendo si no hay foto o si falla la carga.
3. **Migrar las fotos ya editadas:** las que vengan en `radar_edits` (base64) por el importador de S19 se suben a
   Storage.
4. **Límites:** tipo y tamaño validados en el cliente y por el bucket (S16). Error visible si no cumple.
5. **Borrar foto:** elimina el objeto y vuelve a las iniciales.

## Criterios de aceptación
- [ ] Test: un miembro sube una foto (imagen sintética) → la carta la muestra tras recargar, en otra sesión.
- [ ] Test: un usuario sin membresía no puede subir ni ver fotos (política de Storage).
- [ ] Test: un archivo de otro tipo o demasiado grande se rechaza con mensaje.
- [ ] La grilla de 40 cartas pide las URLs en ≤ 1 petición por página (verificado interceptando la red).

## Riesgo de conflicto
Medio con S19 en el editor: mergear después de S19.
