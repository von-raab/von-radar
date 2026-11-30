// Las vistas grandes que se partieron en una carpeta (orden de archivos, 2026-11-30): el archivo de entrada
// (vistas/creadores.js, …) sigue exportando lo mismo que antes, así nadie que lo importa (main.js, otras vistas, el
// puente de pruebas) tiene que cambiar; las partes de la carpeta no importan su propia entrada (sin ciclos nuevos) y
// ninguna pasa de 400 líneas. Se revisa el código, sin cargarlo: las vistas tocan el DOM al importarse.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import * as espree from 'espree';

const raiz = join(import.meta.dirname, '..', '..');
const vistas = join(raiz, 'src', 'vistas');

/** Los nombres que exporta un módulo, leídos del código (export const, export let, export { … } from). */
const exportados = ruta => {
  const ast = espree.parse(readFileSync(ruta, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
  const nombres = [];
  for (const n of ast.body) {
    if (n.type !== 'ExportNamedDeclaration') continue;
    if (n.declaration) n.declaration.declarations?.forEach(d => nombres.push(d.id.name));
    if (n.declaration?.id) nombres.push(n.declaration.id.name);
    n.specifiers.forEach(s => nombres.push(s.exported.name));
  }
  return nombres.sort();
};

// Lo que exportaba cada vista antes de partirla. Agregar un export está bien (súmalo acá); quitar o renombrar uno
// rompe a quien lo importa.
const ANTES = {
  creadores: ['armarEnCampana', 'badges', 'carta', 'ciudadesTop', 'd1', 'filtrar', 'montarCreadores', 'primeraPagina',
    'render', 'sincronizarTags'],
  'alta-editor': ['EDITS', 'PERS_LARGO', 'abrirAlta', 'abrirEditor', 'aplicarEdit', 'estadoContacto', 'manAPersona',
    'montarAltaEditor', 'pedirContacto', 'persAgregar', 'persAvisar', 'persChips', 'persDe', 'persDeFila', 'persFijar',
    'persTodas', 'persToggle'],
  scouting: ['SC_SEL', 'SC_TRAMOS', 'abrirPropuestaPorId', 'montarScouting', 'opcionesConConteo', 'pintarScout',
    'scAbrirPropuesta', 'scActual', 'scAlcance', 'scBrief', 'scCandidatos', 'scCosto', 'scFundir',
    'scGuardadoProgramado', 'scGuardarYa', 'scPintar', 'scProponer', 'scPropuestas', 'scSiAbiertaRecargar',
    'scSinGuardar', 'scUltimaMia', 'scVerPropuesta'],
  estadistica: ['EST_ST', 'NFO', 'N_BASE', 'VARS', 'Z', 'abrirNfo', 'invalidarUniversos', 'montarEstadistica',
    'pintarEst', 'teoriaHTML', 'universo', 'zDe'],
  historial: ['cuentaDe', 'enfocarNota', 'montarHistorial', 'montarHistoriales', 'soltarHistorial'],
};

describe('las vistas partidas en carpetas', () => {
  for (const [vista, antes] of Object.entries(ANTES)) {
    test(`vistas/${vista}.js sigue exportando lo de antes`, () => {
      expect(exportados(join(vistas, `${vista}.js`))).toEqual(expect.arrayContaining(antes));
    });

    const carpeta = join(vistas, vista);
    const partes = existsSync(carpeta) ? readdirSync(carpeta).filter(n => n.endsWith('.js') && !n.endsWith('.test.js')) : [];
    test.skipIf(!partes.length)(`las partes de vistas/${vista}/ no importan su entrada y tienen a lo más 400 líneas`, () => {
      for (const n of partes) {
        const texto = readFileSync(join(carpeta, n), 'utf8');
        expect(texto, `${vista}/${n} importa ../${vista}.js`).not.toMatch(new RegExp(`['"]\\.\\./${vista}\\.js['"]`));
        expect(texto.split('\n').length, `${vista}/${n}`).toBeLessThanOrEqual(400);
      }
    });
  }
});
