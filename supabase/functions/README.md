# `supabase/functions/`

Las Edge Functions: código que corre en Supabase (Deno), fuera de la base y del navegador. La lógica va en JS
probado con Vitest; el `index.ts` de cada una solo lee el entorno y la arma.

## Qué hay aquí

| Carpeta | Qué hace | Se despliega |
|---|---|---|
| `admin-usuarios` | Un admin crea, invita, cambia contraseña o rol, quita el código y elimina | Al cambiarla |
| `captura` | Las cifras con Apify. **Apagada:** sin el secreto `APIFY_TOKEN` no llama a nada | Al cambiarla |
| `_compartido` | ER, EMV, fórmulas y hashtags, iguales en la app (los reexporta) y en `captura` | Con `captura` |

`captura` se despliega también si cambia `admin-usuarios/reglas.js`, que importa.

## Qué NO va aquí

- Lógica que solo usa la app: en [`src/calculo/`](../../src/calculo/README.md). `_compartido` no importa `src/`
  (Deno no lo ve): `src/` importa de aquí.
- Secretos: viven en Supabase → Edge Functions, nunca en el repo, `.env`, `VITE_*` ni Vercel.
- El correo de Auth: lo mandan Supabase y [`../templates/`](../templates/invitacion.html), no una función.

## Más

- Desplegar (antes de mergear): [runbook.md](../../docs/runbook.md) §9. `admin-usuarios`:
  [acceso-y-sesion.md](../../docs/arquitectura/acceso-y-sesion.md); `captura`:
  [captura-apify.md](../../docs/arquitectura/captura-apify.md) y
  [captura-automatica.md](../../docs/captura-automatica.md).
