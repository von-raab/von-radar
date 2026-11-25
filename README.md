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
| [`docs/manual-del-radar.md`](docs/manual-del-radar.md) | Todo el equipo | Cómo se usa el Radar, pantalla por pantalla, por capítulos |
| [`docs/runbook.md`](docs/runbook.md) | Quien administra las cuentas | Qué hacer cuando algo falla, usuarios, respaldos, costos y los anexos **"Día 1 de la entrega"** y **"Qué rotar cuando alguien se va"** |
| [`docs/operacion.md`](docs/operacion.md) | Quien administra las cuentas | Los procesos automáticos (respaldo, vigía, Supabase sin pausas, merge automático), los valores esperados de Supabase y dónde mirar los logs |

Para lo técnico: `docs/despliegue.md` (Vercel, dominio, CAPTCHA), `docs/supabase.md` (la base y el importador) y
`CLAUDE.md` (cómo está armado el código, con el detalle por área en
[`docs/arquitectura/`](docs/arquitectura/README.md)).

## Para desarrollar

Con Node 24 (`.nvmrc`, el de la CI), en la carpeta del repo. Con Node 25 también corre: `npm ci` avisa
`EBADENGINE` por vitest y se puede ignorar.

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
  cuesta minutos. La base (migraciones, RLS, pgTAP) se prueba sin Docker con `bash scripts/base-local.sh todo`, que
  necesita el Postgres 17 de Homebrew con pgTAP (`/opt/homebrew/opt/postgresql@17`; otro, con `PG_BIN=…`). El
  script no instala nada: si falta, dice qué.
- Cómo se ven las pantallas, sin Docker ni Supabase: `npm run revision-visual -- origin/v5` compara las de `origin/v5`
  con las de tu árbol (con una base de mentira); para después de una limpieza o un cambio de CSS que no debería verse.
  Detalle en `docs/arquitectura/pruebas.md`, "Revisión visual".
- Comandos, reglas y cómo probar: `CLAUDE.md`. Las palabras de la casa (B, S##, VRnnn, Kal.AI, el puente…): el
  glosario de [`docs/arquitectura/README.md`](docs/arquitectura/README.md#glosario).

### Un arreglo suelto (que no es un slice)

Mientras GitHub Actions esté en pausa (`docs/ESTADO.md`), un arreglo chico se hace sobre la rama `v5` y se empuja
directo a ella, como los slices de la v5 (PRD v5 §8). `main` es producción: le llega solo lo que sale por los pasos
de `docs/ESTADO.md`.

```bash
git fetch origin && git worktree add ../von-radar-arreglo -b arreglo origin/v5 && cd ../von-radar-arreglo && npm ci
# primero el test que muestra el problema, después el arreglo; commits de un solo propósito
npm run lint && npm run typecheck && npx vitest run && npm run build && npm run build:test \
  && node scripts/puente-libres.mjs && node scripts/chequeo-datos.js
bash scripts/base-local.sh todo                # solo si tocas supabase/
git fetch origin && git rebase origin/v5 && git push origin HEAD:v5
```

Si el rebase trajo cambios, corre la lista de nuevo antes del push. Después, `git worktree remove` y `git branch -D`
de la rama local. Si el arreglo cambia algo que la persona ve,
actualiza el manual en el mismo commit.

## Si algo falla

**Empieza por el runbook, sección 3: "Nadie puede entrar: diagnóstico en 5 minutos".** Ahí están las causas de
siempre y qué hacer con cada una. Si es un error dentro del Radar (algo que no se guarda, una pantalla que no carga),
un admin lo ve en **Eficiencia → Errores de la app**.
