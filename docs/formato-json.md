# El formato del JSON que carga el importador

Este es el archivo que lee `npm run importar` (la fuente `json`, `importador/fuentes/json-actual.js`). Sale del código
del importador (`importador/mapeo.js`, `importador/revision.js` e `importador/campana-de-pieza.js`), no de una
especificación aparte: si cambia el código, cambia este documento. Cómo correr la carga está en
[docs/supabase.md](supabase.md), "Cargar los datos".

Hoy el único que produce este JSON es la agencia, fuera del repo. El import directo desde el export de Lefty es S73
(PRD v4, §4.3), pendiente de un archivo de ejemplo.

## La forma general

```text
{
  "meta":     { campanas[], despachos{filas[]}, bench{}, ... },   opcional
  "personas": [ persona, persona, ... ]                           obligatorio (puede estar vacío)
}
```

Un archivo que no es JSON, o que no tiene `personas` como lista, se rechaza antes de mirar nada más (código de salida 2).

## Unidades y convenciones

| Qué | Cómo va | Ejemplo |
|---|---|---|
| ER (`er` de personas, cuentas y piezas) | **fracción**, no porcentaje | `0.045` es 4,5 %. Un `4` se lee como 400 % |
| Seguidores (`seg`) | número entero | `15000`. **No** `"15.000"` (texto): se carga como 0 |
| Cifras (impresiones, alcance, likes, EMV, tarifa, bultos…) | número, sin separador de miles | `12000.5` |
| Dinero (`emv`, `emv_clp`, `tarifa`) | pesos chilenos, número | `90000` |
| Fechas | texto `AAAA-MM-DD` (puede seguir una hora, que se descarta) | `"2026-08-10"` |
| Porcentajes de audiencia (`muj`, `edades`, `paises`, `ciudades`) | fracción de 0 a 1 | `0.62` |
| Red | una de `INSTA`, `TIK_TOK`, `YOUTUBE`, `TWEET` (las de `RED` en `src/ui/redes.js` y la restricción `cuentas_red_valida`) | `"INSTA"` |
| Tramo | `Nano`, `Micro`, `Macro` o `Celebrity` (`tramoDe` de `src/calculo/personas.js`) | `"Micro"` |

Un número escrito como texto, o una fecha que no es `AAAA-MM-DD` o no existe, **no detiene la carga**: se carga vacío
(o como 0 en seguidores) y el resumen lo cuenta como aviso. Ver "La revisión previa", al final.

## `personas[]`: una plantilla por persona y red

Cada elemento es una **plantilla**. Las plantillas de un mismo usuario (`normU0(u)`: sin `@`, sin `/` al final, en
minúsculas) se juntan en una persona con `fundirPersonas`, igual que en el Radar. La base de la fusión es la plantilla
medida con más seguidores; su `id` es el de la persona (y se mantiene entre exports, ver `idsEstables`).

| Campo | Tipo | Obligatorio | A dónde va |
|---|---|---|---|
| `id` | texto | **sí** (sin él la carga se detiene) | `personas.id`. Estable entre exports |
| `u` | texto | **sí** (sin él la carga se detiene) | `personas.usuario` y `usuario_norm` |
| `nom` | texto | no | `personas.nombre` |
| `seg` | entero | no (sin él, 0) | `personas.seg` |
| `er` | número, fracción | no (sin él, null) | `personas.er` |
| `tramo` | texto | no | `personas.tramo` |
| `comuna` | texto | no | `personas.comuna` |
| `sc` | 1 o nada | no | `extra`. 1 = plantilla de scouting (no medida): pesa menos al elegir la base de la fusión |
| `cuentas` | lista de cuentas | no | `cuentas` (abajo) |
| `contacto` | objeto | no | `contactos` (abajo); `contacto.nicho` va a `personas.nicho` |
| `hist` | lista | no | `campana_creadores` (abajo) |
| `top_posts` | lista | no | `piezas` (abajo) |
| cualquier otro (`ini`, `redes`, `tramo_lbl`, `likes`, `edades`, `marcas`…) | lo que sea | no | entero a `personas.extra` |

### `personas[].cuentas[]`

| Campo | Tipo | Obligatorio | A dónde va |
|---|---|---|---|
| `red` | texto, una de las cuatro redes | **sí** (sin red, o con otra, la carga se detiene) | `cuentas.red` |
| `u` | texto | **sí** (sin él la carga se detiene: la clave es red + usuario) | `cuentas.usuario` y `usuario_norm` |
| `link` | texto (URL) | no | `cuentas.link` |
| `seg` | entero | no (sin él, 0) | `cuentas.seg` |
| `er` | número, fracción | no | `cuentas.er` |
| `tramo` | texto | no | `cuentas.tramo` |
| `edades` | 6 fracciones (13-17, 18-24, 25-34, 35-44, 45-64, 65+) | no | `cuentas.audiencia` |
| `paises`, `ciudades` | lista de `[nombre, fracción]` | no | `cuentas.audiencia` |
| `muj` | fracción | no | `cuentas.audiencia` |
| cualquier otro (`sc`, `posts`, `likes`, `coms`, `score`) | lo que sea | no | `cuentas.extra` |

Una misma cuenta (red + usuario) no puede ser de dos personas distintas: la carga se detiene con el conteo.

### `personas[].contacto`

Datos personales: van a `contactos`, que solo lee el equipo (RLS). Un contacto vacío no crea fila.
`rut`, `telefono`, `direccion`, `email` (texto) y `tarifa` (número, pesos) tienen columna; el resto (`origen`, `nicho`,
`comuna`, `pais`, `website`, `rut_ok`, `estado`…) va a `contactos.extra`. Una de esas cinco columnas vacía (o que no
viene) no borra lo que ya está en la base: reimportar la deja como estaba (BUG-3, S110).

### `personas[].hist[]`: lo que hizo en cada campaña

| Campo | Tipo | Obligatorio | A dónde va |
|---|---|---|---|
| `c` | texto | **sí** | el **nombre** de una campaña de `meta.campanas`. Si no está, la carga se detiene |
| `act` | 1 o 0 | no | `campana_creadores.activado` ("publicó") |
| `pub` | entero | no | `campana_creadores.piezas`; `publico` = `pub > 0` |
| `imp` | número | no | `campana_creadores.impresiones` |
| `emv` | número, pesos | no | `campana_creadores.emv` |
| cualquier otro (`cli`, `tipo`, `desde`, `redes`) | lo que sea | no | `campana_creadores.extra` |

### `personas[].top_posts[]`: las piezas

| Campo | Tipo | Obligatorio | A dónde va |
|---|---|---|---|
| `link` | texto (URL) | **sí para cargarse**: sin link se omite y se cuenta | `piezas.link` (la clave es persona + link) |
| `network` | red | no | `piezas.red` |
| `tipo` | texto (`IG_VIDEO`, `TK_VIDEO`…) | no | `piezas.tipo` |
| `fecha` | `AAAA-MM-DD` | no, pero sin ella no se le asigna campaña | `piezas.fecha` |
| `impresiones`, `reach`, `likes`, `comentarios`, `shares` | número | no | `impresiones`, `alcance`, `likes`, `comentarios`, `compartidos` |
| `er` | número, fracción | no | `piezas.er` (una pieza viral puede pasar de 1) |
| `emv_clp` | número, pesos | no | `piezas.emv` |
| cualquier otro (`hashtags`, `menciones`, `caption`…) | lo que sea | no | `piezas.extra` |

**La campaña de una pieza.** `top_posts` no dice de qué campaña es cada pieza. Al **crear** una pieza, el importador le
asigna `campana_id` solo si no hay duda: de las campañas del creador (sus filas de `hist` y las que ya tiene en la base),
exactamente una tiene `desde` y `hasta` y su período incluye la fecha de la pieza, y ninguna otra de sus campañas está
sin período. Si no, queda sin campaña y el resumen la cuenta ("Piezas nuevas: N con su campaña y M sin asignar"); se
asigna desde "Publicaciones" de la campaña. Una pieza que ya está en la base no se toca: su campaña es del equipo.

## `meta`

| Campo | Tipo | A dónde va |
|---|---|---|
| `campanas[]` | lista (abajo) | `campanas` |
| `despachos.filas[]` | lista (abajo) | `despachos` |
| `bench` | objeto | `config_equipo.bench` (la fila única) |
| `sintetico` | `true` | marca de un fixture de prueba: solo se carga en un Supabase local. El JSON real no la lleva |
| lo demás (`generado`, `n_*`, `eficiencia`, `universo`, `fuentes`…) | lo que sea | no se carga: son derivados |

### `meta.campanas[]`

| Campo | Tipo | Obligatorio | A dónde va |
|---|---|---|---|
| `id` | texto | **sí**, único | `campanas.id` (estable entre exports) |
| `nombre` | texto | **sí**, único (`hist[].c` apunta a él) | `campanas.nombre` |
| `tipo` | `campana` o `pool_scouting` | no (sin él, `campana`) | `campanas.tipo` |
| `cliente`, `redes`, `archivo` | texto | no | su columna |
| `desde`, `hasta`, `carga` | `AAAA-MM-DD` | no | su columna. Sin `desde` y `hasta` la campaña no tiene período y sus creadores no reciben campaña en sus piezas nuevas |
| `influencers`, `perfiles`, `activos`, `piezas` | entero | no | su columna |
| `impresiones`, `emv` | número | no | su columna |

### `meta.despachos.filas[]`

`archivo`, `hoja`, `lote`, `nombre`, `rut`, `telefono`, `comuna`, `producto` (texto) y `bultos` (número) tienen columna.
`metaid` (el `id` de cualquier plantilla) o, si no, `handle` (el usuario) cruzan la fila con su persona. La clave de la
fila es su posición dentro de su planilla (archivo + hoja), que el importador guarda en `extra.fila`.

## Ejemplo mínimo (sintético)

Una persona con una cuenta, contacto, una campaña con su período, una pieza dentro de ese período y un despacho. Todo
inventado: `example.com` y `FICTICIO`. Se carga sin avisos, y la pieza queda con su campaña.

```json
{
  "meta": {
    "sintetico": true,
    "campanas": [
      { "id": "camp-ejemplo", "nombre": "Campaña de Ejemplo", "tipo": "campana", "cliente": "Cliente Ficticio",
        "desde": "2026-08-01", "hasta": "2026-08-31", "redes": "INSTA", "influencers": 1, "perfiles": 1, "activos": 1,
        "piezas": 1, "impresiones": 12000, "emv": 50400, "archivo": "campana_ejemplo.xlsx", "carga": "2026-09-01" }
    ],
    "despachos": { "filas": [
      { "archivo": "despacho_ejemplo.xlsx", "hoja": "HOJA 1", "lote": "LOTE-001", "nombre": "Persona Ficticia",
        "rut": "FICTICIO-00001", "telefono": "+00 0 0000 0001", "comuna": "Comuna Uno", "producto": "Kit de prueba",
        "bultos": 1, "metaid": "ej-0001", "handle": null }
    ] },
    "bench": { "er_INSTA": 0.031, "emv_imp": 4.2 }
  },
  "personas": [
    {
      "id": "ej-0001", "u": "creadora_ejemplo", "nom": "Creadora de Ejemplo", "seg": 15000, "er": 0.045,
      "tramo": "Micro", "comuna": "Comuna Uno",
      "cuentas": [
        { "red": "INSTA", "u": "creadora_ejemplo", "link": "https://example.com/instagram/creadora_ejemplo",
          "seg": 15000, "er": 0.045, "tramo": "Micro", "muj": 0.62,
          "edades": [0.05, 0.4, 0.35, 0.12, 0.07, 0.01], "paises": [["CL", 0.8]], "ciudades": [["Ciudad Uno", 0.4]] }
      ],
      "contacto": { "email": "creadora@example.com", "tarifa": 90000, "origen": "LISTA DE EJEMPLO" },
      "hist": [ { "c": "Campaña de Ejemplo", "act": 1, "pub": 1, "imp": 12000, "emv": 50400 } ],
      "top_posts": [
        { "network": "INSTA", "tipo": "IG_VIDEO", "fecha": "2026-08-10", "link": "https://example.com/post/ej-0001",
          "impresiones": 12000, "reach": 8400, "likes": 600, "comentarios": 24, "shares": 12, "er": 0.05,
          "emv_clp": 50400 }
      ]
    }
  ]
}
```

## La revisión previa

Antes de mapear nada, también con `--dry-run`, el importador revisa el archivo (`importador/revision.js`). Solo
imprime conteos, nunca datos.

**Se detiene** (código 1, sin escribir nada) solo si falta lo esencial:

- una persona sin `id` (antes quedaba con el id `"undefined"`);
- una persona sin `u`;
- una cuenta sin `red`, o con una red que no es una de las cuatro (la base la rechazaría a mitad de la carga).

Y, como antes: dos personas con el mismo `id`, una cuenta repetida entre personas distintas, una cuenta sin usuario, una
campaña repetida (por `id` o por `nombre`) o un `hist` que apunta a una campaña que no está en `meta.campanas`.

**Avisa y carga igual** (no bloquea cargas que hoy son válidas):

| Aviso | Por qué | Qué hacer |
|---|---|---|
| ER de 100 % o más (en una persona o una cuenta) | el ER va en fracción: un `4` se lee como 400 %. En producción hay ER sobre 1 de verdad (piezas virales) | si es un porcentaje, divídelo por 100 |
| 0 seguidores (o sin el dato) | se carga como 0 | revisa la plantilla |
| números escritos como texto (`"15.000"`, `"4,5"`) | se cargan vacíos, o como 0 en seguidores | escríbelos como número: `15000`, `0.045` |
| fechas raras (no `AAAA-MM-DD`, o que no existen como `2026-02-30`) | se cargan vacías | escríbelas como `2026-08-10` |
