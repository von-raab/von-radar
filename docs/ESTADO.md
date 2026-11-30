# Estado del Radar

Una página: qué está en producción, qué falta subir y en qué orden, qué no se ha probado, qué está apagado y qué
espera una decisión del dueño. **Al 2026-11-30.** Quien cambie algo de esto, actualiza esta página.

## En producción hoy

- **App:** `https://von-radar.vercel.app`, que Vercel publica desde `main`. `main` está en `308f418` (2026-11-16): el
  Radar de **antes de la v4**.
- **Base** (Supabase `fxnohhtyhchxvjhpedzd`, consultada de solo lectura el 2026-11-23): **27 migraciones**, la última
  `20261110140035` (`propuesta_descartada_cierra_lista`); un job de pg_cron (`limpiar-errores-cliente`); sin `pg_net`;
  Realtime con `campanas`, `campana_creadores`, `campana_pasos`, `propuestas` y `respuestas_cliente`.
- **Edge Functions:** solo `admin-usuarios` (versión 2).
- **GitHub Actions en pausa desde el 2026-11-10** (sin minutos): no corre la CI ni la operación automática.

## Qué falta subir, en este orden

Cada paso empieza cuando el anterior está mergeado en `main` y con su prueba de humo hecha. Sin CI en verde no se
mergea: primero hay que recuperar GitHub Actions.

| # | Qué | Rama | Migraciones | Paso a paso | Producción después |
|---|---|---|---|---|---|
| 1 | v4: S76–S82, PR #92–#95 y arreglos | PR #107 (`integracion-v4`) | 11 | [salida-v4.md](salida-v4.md) | 38, última `20261117130347` |
| 2 | Mejoras de la auditoría | `mejoras` | 3 | [salida-mejoras.md](salida-mejoras.md) | 41, última `20261118133549` |
| 3 | v5: S83–S102, pulidos, revisión y v5.1 | `v5` | 23 | [salida-v5.md](salida-v5.md) | 64, última `20261130142846` |

- La v4 además despliega `admin-usuarios` y configura el correo de Auth; la v5 despliega la función `captura`, apagada,
  y otra vez `admin-usuarios` (S104).
- **v5.1, arreglos de la revisión total** (S103–S109, [PRD](PRD-v5-1-arreglos.md)): **los siete están en `v5`** y
  salen con ella (revisión final del 2026-11-30: PRD §12). Cinco migraciones (la quinta, `borrador_y_papelera`, de la
  revisión de S103) y `admin-usuarios` y `captura` cambiadas. Sus E2E (`pruebas/s103-*`, `s104-*`, `s105-*`, `s107-*`) no han corrido: esperan Docker o la CI.
- `v5` sigue recibiendo trabajo: la cuenta al día de sus migraciones está en "Datos fijos" de
  [salida-v5.md](salida-v5.md).
- Los PR de Dependabot (#96, #97, #98) van **después** de la v4; #98 (CLI de Supabase 3.0) nunca antes.

## Qué NO se ha probado

- **Los E2E de todo lo que no está en `main`:** se escribieron para la CI y nunca corrieron, porque aquí no hay Docker
  y Actions está en pausa (S76 en adelante, las mejoras y toda la v5).
- **La base contra un Supabase de verdad:** solo `scripts/base-local.sh` (Postgres local con una imitación de
  Supabase). El hook de registro, los advisors y la API los prueba solo `supabase.yml`, que no corre.
- **La función `captura` sin Deno:** `index.ts` nunca pasó `deno check` ni se sirvió; `repo.js` nunca habló con un
  Supabase real y nada habló con Apify. El candado y la reserva de S109 solo con base-local y dobles.
- **Las páginas públicas con un lector de pantalla de verdad (S105):** lo que se anuncia (`#pubEstado`, `#plVivo`, el
  aviso del combobox, el estado de cada tarjeta) se probó con tests y capturas, no con VoiceOver ni NVDA.
- **Realtime real:** cambios en vivo, avisos, notas y capturas se probaron con dobles, no con el Realtime de Supabase.
- **Auth en producción:** el CAPTCHA exigido por Auth (el Supabase local no lo tiene) y el correo por SMTP.
- **S106 contra el proyecto pausado de verdad:** el mensaje "puede que la base esté en pausa" se probó con Vitest y con
  `npm run dev` contra una URL de Supabase inventada (el host no existe); no contra el 540 real de un proyecto en
  pausa. El aviso "Hay una versión nueva del Radar" (R7) se probó con import() que rechazan, no tras un deploy real.
- **Medición de los 2 workers de la CI:** pendiente ([pruebas](arquitectura/pruebas.md), "Workers y proyectos").
- **Operación:** el respaldo semanal, la vigía y "Supabase sin pausas" no corren desde el 2026-11-10; la vigía todavía
  no tiene una corrida verde real ([runbook](runbook.md), §7).

## Qué está apagado

- **La captura con Apify (S98–S102):** construida; sin el secreto `APIFY_TOKEN` no llama a nada y el Radar se ve sin
  ella. Encenderla: [captura-automatica.md](captura-automatica.md), §11.
- **"Exigir código" a los admins:** llega apagado con la v4; se enciende cuando cada admin tenga su código
  ([salida-v4.md](salida-v4.md), paso 14).
- **Monitor externo:** no hay, por decisión del usuario (2026-11-24). Si el Radar se cae, avisa la vigía de
  GitHub Actions, cuando la CI tenga minutos.

## Decisiones pendientes del dueño

1. **Recuperar GitHub Actions** (minutos o plan): sin eso no sale nada de lo de arriba.
2. **Sacar un respaldo de producción desde el Mac** (SB-02): hoy no existe ninguno y ninguna salida toca la base sin
   uno. Copiar y pegar: [runbook.md](runbook.md) §6, "Respaldo sin GitHub Actions".
3. **Encender Apify:** contratar el plan y seguir el runbook de activación. Topes propuestos: US$20 al mes, US$6 por
   campaña y US$2 por corrida.
4. **El export de Lefty:** la fuente `lefty` del importador no está hecha (PRD v4 §4.3, S73); hoy solo existe
   `lefty-fotos`.
5. **Consentimiento del formulario (SB-06, urgente):** la Ley 21.719 rige desde el 2026-12-01. Dejar de copiar a
   `contactos` (A) o cambiar el texto (B), y en cuántos días se borran las respuestas
   ([PRD v5.1](PRD-v5-1-arreglos.md) §6). Conviene antes de la salida de la v5; después es un slice chico (S110).
6. **La pausa de Supabase (SB-03):** plan Pro o un ping externo. Mientras tanto, entrar al Radar una vez por semana.
7. **Opcional:** el respaldo con rol propio ([salida-mejoras.md](salida-mejoras.md), paso 10).

## Dónde está cada cosa

- **Uso del Radar:** [manual-del-radar.md](manual-del-radar.md) (también en `/manual.html`).
- **Si algo falla, usuarios, respaldos, costos:** [runbook.md](runbook.md); workflows y Auth: [operacion.md](operacion.md).
- **Vercel, dominio y CAPTCHA:** [despliegue.md](despliegue.md). **La base y el importador:** [supabase.md](supabase.md).
- **Cómo está armado el código:** [CLAUDE.md](../CLAUDE.md) (el mapa) y [arquitectura/](arquitectura/README.md)
  (un archivo por área).
- **Cómo se llegó aquí:** [historia/](historia/README.md) (slices, PRD viejos; no hace falta para trabajar).
- **Planes:** [PRD-v4-entrega.md](PRD-v4-entrega.md), [PRD-v5-trabajo-diario.md](PRD-v5-trabajo-diario.md) y
  [PRD-v5-1-arreglos.md](PRD-v5-1-arreglos.md).
