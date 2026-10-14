# Importador del Radar

Carga a Supabase los datos que hoy viajan dentro de `index.html`. Corre **en local**, con la clave
secreta del `.env`. Nunca en el navegador, nunca en un PR, nunca en CI (el importador se niega si
detecta `CI`, salvo que sea un ensayo).

## Cómo se usa

```bash
cd importador
npm install
cp .env.example .env     # y completar SUPABASE_URL y SUPABASE_CLAVE_SECRETA

node importar.js --dry-run   # cuenta qué crearía, actualizaría y dejaría igual. No escribe nada.
node importar.js             # carga de verdad y verifica los conteos al terminar
```

`importar.js` sale con código 1 si los conteos de la base no cuadran con los del JSON.

Otros comandos:

```bash
npm test          # Vitest: mapeo, fusión, carga idempotente y CLI (fixture sintético)
npm run ensayo    # pasa los datos de verdad por todo el camino, en memoria, dos veces
```

`npm run ensayo` es la prueba a escala completa sin levantar la base: lee el JSON del repo, lo
mapea, lo carga contra un repositorio en memoria con las mismas reglas que Postgres y lo vuelve a
correr para comprobar que la segunda vez no cambia nada. Imprime solo nombres de tabla y números.

## De dónde salen los datos

De `src/datos/datos.json` si existe (lo deja S12), y si no del `<script id="datos">` de
`index.html`. Antes de mapear, las plantillas se funden igual que en la app —Lefty entrega un
MetaId distinto por red, así que una misma persona llega partida en dos— y la base queda con las
mismas **6.504 personas y 6.551 cuentas** que muestra el Radar hoy.

| Del JSON | A la tabla |
|---|---|
| `personas[]` (ya fundidas) | `personas` |
| `personas[].cuentas[]` | `cuentas` |
| `personas[].contacto` | `contactos` (datos personales, tabla aparte) |
| `personas[].hist[]` | `campana_creadores` |
| `personas[].top_posts[]` | `piezas` |
| `meta.campanas` | `campanas` |
| `meta.despachos.filas` | `despachos` (datos personales) |
| `meta.bench` + el resto de `meta` | `config_equipo` (una sola fila) |

El engagement se guarda **en fracción**, tal como viene en el JSON; el `×100` lo hace la UI.

## Idempotencia

- Clave natural por tabla, declarada en `esquema.js`: `personas.id`, `cuentas (red, usuario_norm)`,
  `contactos.persona_id`, `campanas.id`, `campana_creadores (campana_id, persona_id)`, y un id
  estable y opaco (`sha256` de los campos de origen) para `piezas` y `despachos`.
- Antes de escribir, el importador lee lo que ya hay y compara columna por columna: solo escribe lo
  que cambió. Correrlo dos veces seguidas reporta cero cambios.
- Solo lee, cuenta y escribe filas con `origen = 'import'`. Lo que el equipo creó a mano no se
  cuenta, no se pisa y no desbalancea la verificación.
- Las tablas del equipo —`ediciones`, `propuestas`, `actividad`, `miembros`— no se tocan nunca.

## Archivos

| Archivo | Qué hace |
|---|---|
| `importar.js` | El comando: lee, mapea, carga y verifica |
| `ensayo.js` | La misma pasada, en memoria, sin Supabase |
| `esquema.js` | Qué tablas, con qué clave natural y qué columnas escribe el importador |
| `leer-datos.js` | Saca el JSON del repo |
| `fusion.js` | `normU0` y `fundirPersonas`, equivalentes a los de la app |
| `mapeo.js` | JSON → filas por tabla (puro, sin base) |
| `cargar.js` | Compara, escribe por lotes y verifica conteos |
| `supabase.js` | Lo único que sabe de supabase-js; revisa que la clave sea la secreta |
| `repositorio-memoria.js` | El mismo contrato, en memoria, para pruebas y ensayo |
| `fuentes/lefty.js` | Contrato del paso 2, todavía sin implementar |
| `esquema-referencia.sql` | **Temporal**: la forma de las tablas mientras S16 no esté |

## Lo que falta

- **Paso 2, exports de Lefty** (`fuentes/lefty.js`): el contrato está escrito, la implementación
  no. Espera lo de la §9.3 del PRD —el "motor" que hoy arma el JSON, o archivos de ejemplo.
- **Carga contra Supabase**: necesita las migraciones de S16. Mientras tanto,
  `esquema-referencia.sql` deja levantar las ocho tablas en una base local para probar el camino
  completo; cuando S16 mergee, ese archivo se borra y `esquema.js` se ajusta a las columnas reales.
- `esquema.js` lista, en su comentario de cabecera, las columnas que este importador le pide a S16
  además de las que ya nombra su ficha.
