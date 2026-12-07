# Radar Von-Raab

El Radar es la herramienta interna de la agencia Von Raab para el marketing de influencers: buscar y comparar
creadores, armar propuestas de scouting para un cliente, crear y seguir campañas, y entregar el reporte final. Lo usa
solo el equipo de la agencia, cada persona con su usuario y su contraseña.

**Léelo primero: [`docs/ESTADO.md`](docs/ESTADO.md)**, una página con qué está en producción hoy, qué falta subir y en
qué orden, cómo se empuja hoy, qué no se ha probado y qué decisiones esperan al dueño.

**Si vas a trabajar el código, después: [`docs/EMPEZAR-AQUI.md`](docs/EMPEZAR-AQUI.md)**: qué leer en los primeros 10
minutos, cómo instalar, correr y probar, y los pasos de una migración, un slice y una salida. Cada carpeta trae un
`README.md` corto con qué va en ella y qué no.

- **Dónde está:** `https://von-radar.vercel.app` (producción). Si la agencia agrega un dominio propio, ese pasa a ser
  la dirección: ver `docs/despliegue.md`, "Agregar un dominio propio".
- **Quién entra:** las personas que un admin crea en **Ajustes y fórmulas → Usuarios**. No hay registro abierto. Si
  alguien olvida su contraseña, un admin le manda un enlace con **Enviar enlace** (Usuarios) para que cree una nueva.
- **El código:** este repositorio, que es **privado y tiene que seguir privado**.

## Los tres documentos

| Documento | Para quién | Qué trae |
|---|---|---|
| [`docs/manual-del-radar.md`](docs/manual-del-radar.md) | Todo el equipo | Cómo se usa el Radar, pantalla por pantalla, por capítulos |
| [`docs/runbook.md`](docs/runbook.md) | Quien administra las cuentas | Qué hacer cuando algo falla, usuarios, respaldos, costos y los anexos **"Día 1 de la entrega"** y **"Qué rotar cuando alguien se va"** |
| [`docs/operacion.md`](docs/operacion.md) | Quien administra las cuentas | Los procesos automáticos (respaldo, vigía, Supabase sin pausas, merge automático), los valores esperados de Supabase y dónde mirar los logs |

Para lo técnico: `docs/despliegue.md` (Vercel, dominio, CAPTCHA), `docs/supabase.md` (la base y el importador) y
`CLAUDE.md` (cómo está armado el código, con el detalle por área en
[`docs/arquitectura/`](docs/arquitectura/README.md)).

## Para desarrollar

Instalar, probar, abrir la app y hacer un arreglo suelto, paso a paso: [`docs/EMPEZAR-AQUI.md`](docs/EMPEZAR-AQUI.md).
Cómo se empuja hoy (con PR o directo, y a qué rama): [`docs/ESTADO.md`](docs/ESTADO.md).

## Si algo falla

**Empieza por el runbook, sección 3: "Nadie puede entrar: diagnóstico en 5 minutos".** Ahí están las causas de
siempre y qué hacer con cada una. Si es un error dentro del Radar (algo que no se guarda, una pantalla que no carga),
un admin lo ve en **Eficiencia → Errores de la app**.
