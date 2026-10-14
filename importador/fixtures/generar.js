// Escribe el fixture sintético a un archivo JSON con la forma de src/datos/datos.json.
//
//   node importador/fixtures/generar.js <ruta.json> [--variante 1]
//
// Lo usa el job `importador` de .github/workflows/supabase.yml para cargarlo con `npm run importar -- --archivo`.
// Solo imprime conteos. Todo lo que trae el fixture es inventado (ver sintetico.js).
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { crearFixture } from './sintetico.js';

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: { variante: { type: 'string', default: '0' } },
});
const [ruta] = positionals;
const variante = Number(values.variante);
if (!ruta || ![0, 1].includes(variante)) {
  console.error('Uso: node importador/fixtures/generar.js <ruta.json> [--variante 0|1]');
  process.exit(2);
}
const datos = crearFixture({ variante });
writeFileSync(ruta, JSON.stringify(datos));
console.log(`Fixture sintético (variante ${variante}): ${datos.personas.length} plantillas, ${datos.meta.campanas.length} campañas y ${datos.meta.despachos.filas.length} filas de despacho.`);
