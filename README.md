# Radar Von-Raab

El Radar es la herramienta interna de la agencia Von Raab para el marketing de influencers: buscar y comparar
creadores, armar propuestas de scouting para un cliente, crear y seguir campañas, y entregar el reporte final. Lo usa
solo el equipo de la agencia, cada persona con su usuario y su contraseña.

**Léelo primero: [`docs/ESTADO.md`](docs/ESTADO.md)**, una página con qué está en producción hoy, qué falta subir y en
qué orden, qué no se ha probado y qué decisiones esperan al dueño.

- **Dónde está:** `https://von-radar.vercel.app` (producción). Si la agencia agrega un dominio propio, ese pasa a ser
  la dirección: ver `docs/despliegue.md`, "Agregar un dominio propio".
- **Quién entra:** las personas que un admin crea en **Ajustes y fórmulas → Usuarios**. No hay registro abierto. Si
  alguien olvida su contraseña, un admin le manda un enlace con **Enviar enlace** (Usuarios) para que cree una nueva.
- **El código:** este repositorio, que es **privado y tiene que seguir privado**.

## Los tres documentos

| Documento | Para quién | Qué trae |
|---|---|---|
| [`docs/manual-del-radar.md`](docs/manual-del-radar.md) | Todo el equipo | Cómo se usa el Radar, pantalla por pantalla, en 12 capítulos |
| [`docs/runbook.md`](docs/runbook.md) | Quien administra las cuentas | Qué hacer cuando algo falla, usuarios, respaldos, costos y los anexos **"Día 1 de la entrega"** y **"Qué rotar cuando alguien se va"** |
| [`docs/operacion.md`](docs/operacion.md) | Quien administra las cuentas | Los procesos automáticos (respaldo, vigía, Supabase sin pausas, merge automático), los valores esperados de Supabase y dónde mirar los logs |

Para lo técnico: `docs/despliegue.md` (Vercel, dominio, CAPTCHA), `docs/supabase.md` (la base y el importador) y
`CLAUDE.md` (cómo está armado el código, con el detalle por área en
[`docs/arquitectura/`](docs/arquitectura/README.md)).

## Para desarrollar

Con Node 24 (`.nvmrc`), en la carpeta del repo:

```bash
npm ci               # las dependencias, tal cual el package-lock.json
npx vitest run       # tests unitarios
npm run lint         # ESLint: 0 errores
npm run build        # dist/, lo que publica Vercel
npm run preview      # sirve dist/ con las cabeceras de producción
```

- Para abrir la app (`npm run dev`, o el build con `npm run preview`) hacen falta `VITE_SUPABASE_URL` y
  `VITE_SUPABASE_PUBLISHABLE_KEY` en `.env` (copia `.env.example`); sin ellas dice "El Radar no está bien instalado".
  **Sin Docker no hay Supabase local, así que eso apunta a producción, con datos personales reales:** úsalo solo con
  tu propio usuario y para mirar.
- Los E2E (`npm test`) necesitan Docker (`npx supabase start`, pasos en `docs/supabase.md`) o la CI de GitHub, que
  cuesta minutos. La base (migraciones, RLS, pgTAP) se prueba sin Docker con `bash scripts/base-local.sh todo`.
- Comandos, reglas y cómo probar: `CLAUDE.md`.

## Si algo falla

**Empieza por el runbook, sección 3: "Nadie puede entrar: diagnóstico en 5 minutos".** Ahí están las causas de
siempre y qué hacer con cada una. Si es un error dentro del Radar (algo que no se guarda, una pantalla que no carga),
un admin lo ve en **Eficiencia → Errores de la app**.
