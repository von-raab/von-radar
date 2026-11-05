# Captura automática de métricas de publicaciones

**Estado:** trabajo futuro. S56 deja el registro por link, las cifras a mano o por CSV y el enchufe
`src/datos/fuentes/`, con un solo proveedor: `manual`, que **no llama a nada externo**. El proveedor elegido por el
usuario para la captura automática es **Apify**, pero no se integra todavía: no hay dependencias, tokens ni llamadas
a Apify en el repo.

## El enchufe que ya existe

`src/datos/fuentes/fuente.js` define la forma de un proveedor:

```js
{ nombre: 'manual', disponible: () => true, traerMetricas: async links => [{ link, metricas: null }] }
```

- `traerMetricas(links)` recibe los links normalizados (los de `piezas.link`, sin parámetros de seguimiento, como los
  deja `src/calculo/links.js`) y devuelve, por link, `metricas` con `impresiones`, `alcance`, `likes`, `comentarios`,
  `compartidos` y `fecha` (o `null` si no hay).
- `fuenteActiva(nombre)` devuelve la pedida si existe y está disponible; si no, `manual`.
- Con las métricas, la vista (`src/vistas/publicaciones.js`) haría lo mismo que con un CSV: `cruzarImportacion` →
  `derivadas` (ER y EMV con la fórmula del equipo) → `editarPieza`.

## Cómo encajaría Apify

```
Radar (navegador) ──► Edge Function `metricas-piezas` (Supabase) ──► Apify (actor de Instagram / TikTok)
       ▲                     │  token de Apify = secreto de Supabase              │
       └──── métricas ◄──────┘  valida sesión y membresía; escribe en public.piezas ◄┘
```

1. **El token nunca va en el frontend.** Se guarda como secreto de Supabase (`APIFY_TOKEN`, con
   `supabase secrets set APIFY_TOKEN=…` o desde el panel → Edge Functions → Secrets). No va en `.env`, en
   `VITE_*`, en `vercel.json` ni en el repo.
2. **Una Edge Function** (`supabase/functions/metricas-piezas/`) recibe `{campana_id}` o una lista de ids de piezas
   con el JWT de quien la llama, revisa que sea miembro (`private.es_miembro()` con su sesión), lee los links de
   esas piezas y llama a Apify:
   - Instagram: un actor de publicaciones (por ejemplo `apify/instagram-scraper` o `apify/instagram-post-scraper`)
     con los links `/p/`, `/reel/`, `/tv/`. Las historias vencen a las 24 h y no se pueden leer después.
   - TikTok: un actor de videos (por ejemplo `clockworks/tiktok-scraper`) con los links largos; los cortos
     (`vm.tiktok.com`) se resuelven primero siguiendo la redirección, lo que además da el usuario.
   - Se usa la ejecución síncrona (`run-sync-get-dataset-items`) para pocos links, o una ejecución con webhook que
     llama de vuelta a la función cuando son muchos.
3. **Lo que se mapea a `public.piezas`** (la función escribe con la sesión del usuario, así la RLS de siempre
   decide; o con `service_role` dentro de la función, solo para las piezas que ya validó):

   | Campo de `piezas` | Instagram (actor de posts) | TikTok |
   |---|---|---|
   | `impresiones` | `videoPlayCount` / `videoViewCount` (reels); los posts de foto no traen vistas públicas | `playCount` |
   | `alcance` | no es público: queda como esté (a mano o por CSV) | no es público |
   | `likes` | `likesCount` | `diggCount` |
   | `comentarios` | `commentsCount` | `commentCount` |
   | `compartidos` | no es público | `shareCount` |
   | `fecha` | `timestamp` (día) | `createTimeISO` (día) |
   | `extra` | `{fuente: 'apify', leido_at, actor, run_id}` (sin textos del post ni datos del creador) | igual |
   | `er`, `emv` | se recalculan con `derivadas` (ER sobre seguidores; EMV con la fórmula `emv` del equipo) | igual |

   Los nombres de campo dependen del actor y su versión: se fijan al elegirlo y se cubren con un test con una
   respuesta sintética guardada.
4. **En el navegador**, un proveedor `apify` en `src/datos/fuentes/apify.js` con `disponible()` = la función existe
   y responde, y `traerMetricas` = `supabase.functions.invoke('metricas-piezas', …)`. Se suma a `PROVEEDORES` y se
   elige con `fuenteActiva('apify')`. La vista agrega un botón "Actualizar cifras" que solo se muestra con un
   proveedor automático.

## Otras opciones (descartadas por ahora)

- **API de Instagram Graph:** cifras completas (alcance e impresiones reales) pero exige que **cada creador**
  autorice la app (cuenta profesional + inicio de sesión con Facebook) y guardar sus tokens, que vencen. El token de
  la app iría también como secreto de Supabase.
- **API de TikTok (Display / Research):** requiere aprobación de la app y autorización del creador; la de
  investigación no es para uso comercial.
- **Otros proveedores pagados** (Phyllo, Modash, HypeAuditor, la propia API de Lefty si se contrata): misma forma,
  una Edge Function con su clave como secreto.

## Antes de activarlo

- Revisar costo por resultado del actor y poner un tope por campaña.
- Términos de uso de cada red y del actor elegido.
- Datos personales: guardar solo cifras y fecha; nada de textos, comentarios ni datos de seguidores.
- Es un slice aparte (PRD v3 §4.3), con su pgTAP si toca permisos y su E2E con la función simulada.
