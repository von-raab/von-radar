# `docs/`

Los documentos del Radar: el presente arriba, lo que ya salió en [historia/](historia/README.md).

## Qué hay aquí

| Documento | Para qué |
|---|---|
| [ESTADO.md](ESTADO.md) | **Lo primero:** qué está en producción, qué falta subir, cómo se empuja hoy |
| [EMPEZAR-AQUI.md](EMPEZAR-AQUI.md) | Para quien llega: qué leer, cómo probar, los flujos (migración, slice, salida) |
| [manual-del-radar.md](manual-del-radar.md) | El uso, pantalla por pantalla; el build lo publica en `/manual.html` |
| [runbook.md](runbook.md), [operacion.md](operacion.md) | Incidentes, usuarios, respaldos, costos; workflows y Auth |
| [despliegue.md](despliegue.md), [supabase.md](supabase.md) | Vercel, dominio y CAPTCHA; la base y el importador |
| [captura-automatica.md](captura-automatica.md), [formato-json.md](formato-json.md) | Apify (apagada); el JSON |
| [arquitectura/](arquitectura/README.md) | Cómo está armado el código, por área, y el glosario |
| [auditoria-2026-12-01.md](auditoria-2026-12-01.md) | Lo pendiente del código, con su id; lo hecho dice "Resuelto" |
| `PRD-*.md` | Los planes que aún no salen: el porqué, las decisiones (§5), lo que no se hace (§6) |
| `salida-*.md` | El paso a paso para llevar una rama a producción, con su vuelta atrás |
| [slices/](slices/) | Un doc por slice que aún no está en producción, con sus "Notas de ejecución" |

## Qué NO va aquí

- El estado (qué está dónde, qué rama sale cuándo, cómo se empuja) fuera de `ESTADO.md`: se contradicen.
- Lo que ya salió: el cierre de cada salida muda a `historia/` sus `salida-*.md`, sus PRD y sus slices.
- Cómo está armada un área del código: va a `arquitectura/`, no a un doc suelto. Datos personales o claves: nunca.

## Más

`CLAUDE.md`, "Mantener este archivo": el presente aquí, la historia en el doc del slice. Los enlaces y el largo de
las líneas los vigila `scripts/docs-enlaces.test.js`.
