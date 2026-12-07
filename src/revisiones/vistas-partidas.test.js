// Las vistas grandes que se partieron en una carpeta (orden de archivos, 2026-11-30): el archivo de entrada
// (vistas/creadores.js, …) sigue exportando lo mismo que antes, así nadie que lo importa (main.js, otras vistas, el
// puente de pruebas) tiene que cambiar; las partes de la carpeta no importan su propia entrada, entre ellas no hay
// ciclos (nada de dependencias circulares nuevas) y ninguna pasa de 400 líneas. Se revisa el código, sin cargarlo: las vistas tocan el DOM al importarse.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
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
  mas: ['abrirExportar', 'abrirImportar', 'bar', 'despTabla', 'expArchivo', 'expPaquete', 'expResumen', 'expTexto',
    'gloPintar', 'montarMas', 'pintarAudit', 'pintarCfg', 'pintarDesp'],
  campanas: ['BRIEF', 'FIL', 'INV', 'SEL', 'agregarInvitado', 'briefDeCampana', 'editarBriefDeCampana', 'fecha',
    'montarCampanas', 'pintarBrief', 'pintarCamps', 'pintarSel', 'pintarSug', 'proyectar', 'terminarEdicion'],
  campana: ['abrirCampanaVista', 'abrirSiTieneVista', 'campanaVista', 'cerrarCampanaConAviso', 'montarCampana',
    'pintarCampana', 'ponerEnMarcha'],
  publicaciones: ['montarPublicaciones', 'piezasDeCampana', 'publicacionesHTML', 'releerPiezas', 'resaltarPiezas'],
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

// Los imports relativos de un archivo (import … from y export … from), como rutas absolutas.
const importsDe = ruta => {
  const ast = espree.parse(readFileSync(ruta, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
  return ast.body.filter(n => n.source?.value?.startsWith('.')).map(n => resolve(dirname(ruta), n.source.value));
};
// Un ciclo entre los módulos de una carpeta (solo cuenta lo que importan de la misma carpeta), o null.
const cicloEn = archivos => {
  const dentro = new Set(archivos), estado = new Map(), pila = [];
  const visitar = a => {
    estado.set(a, 'abierto'); pila.push(a);
    for (const b of importsDe(a).filter(x => dentro.has(x))) {
      if (estado.get(b) === 'abierto') return [...pila.slice(pila.indexOf(b)), b];
      if (!estado.has(b)) { const c = visitar(b); if (c) return c; }
    }
    pila.pop(); estado.set(a, 'cerrado');
    return null;
  };
  for (const a of archivos) if (!estado.has(a)) { const c = visitar(a); if (c) return c; }
  return null;
};

describe('sin ciclos entre las partes de una vista', () => {
  for (const vista of Object.keys(ANTES)) {
    const carpeta = join(vistas, vista);
    const partes = existsSync(carpeta)
      ? readdirSync(carpeta).filter(n => n.endsWith('.js') && !n.endsWith('.test.js')).map(n => join(carpeta, n)) : [];
    test.skipIf(!partes.length)(`vistas/${vista}/`, () => {
      const c = cicloEn(partes);
      expect(c && c.map(a => relative(raiz, a))).toBeNull();
    });
  }
});

// Todas las vistas partidas se leen igual: la cabecera de la entrada dice que es el archivo de entrada y lista cada
// parte de su carpeta ("//   * parte.js: qué tiene"), y la primera línea de cada parte nombra su entrada
// ("// Título (vistas/<vista>.js): …").
const cabecera = ruta => {
  const lineas = [];
  for (const l of readFileSync(ruta, 'utf8').split('\n')) { if (!l.startsWith('//')) break; lineas.push(l); }
  return lineas.join('\n');
};
describe('el mismo patrón de cabecera en todas las vistas partidas', () => {
  for (const vista of Object.keys(ANTES)) {
    const carpeta = join(vistas, vista);
    const partes = existsSync(carpeta) ? readdirSync(carpeta).filter(n => n.endsWith('.js') && !n.endsWith('.test.js')) : [];
    test.skipIf(!partes.length)(`vistas/${vista}.js dice que es la entrada y lista sus partes`, () => {
      const c = cabecera(join(vistas, `${vista}.js`));
      const texto = c.split('\n').map(l => l.replace(/^\/\/ ?/, '')).join(' ').replace(/\s+/g, ' ');
      expect(texto).toMatch(/Este es el archivo de entrada de la (vista|pantalla|sección)/);
      expect(texto).toContain(`cada parte vive en vistas/${vista}/:`);
      for (const n of partes) expect(c, n).toMatch(new RegExp(`^//   \\* ${n.replace('.', '\\.')}: `, 'm'));
    });
    test.skipIf(!partes.length)(`cada parte de vistas/${vista}/ nombra su entrada en la primera línea`, () => {
      for (const n of partes) {
        const primera = readFileSync(join(carpeta, n), 'utf8').split('\n')[0];
        expect(primera, `${vista}/${n}`).toMatch(new RegExp(`^// .+ \\(vistas/${vista}\\.js[),]`));
      }
    });
  }
});
