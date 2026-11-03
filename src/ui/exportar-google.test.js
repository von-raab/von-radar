// S39: los archivos de verdad, armados en Node con las mismas librerías que el navegador (pptxgenjs y
// write-excel-file) a partir de un Doc sintético: el .pptx es un zip de Office con una lámina por sección y
// el .xlsx se vuelve a leer con read-excel-file. Leer el reporte pintado (leerDoc) necesita el DOM: lo cubre
// pruebas/s39-reportes-google.spec.mjs.
import { describe, expect, test } from 'vitest';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';
import readXlsxFile from 'read-excel-file/node';
import writeXlsxFile from 'write-excel-file/node';
import { dibujarLaminas } from './exportar-google.js';
import { columnasSheet, filasSheet, laminas } from '../calculo/exportar-reporte.js';

const DOC = {
  titulo: 'Campaña Sintética Uno',
  sub: 'Ficticio A · tracking 2026-08-01 al 2026-08-31 · Instagram',
  cifras: [{ valor: '20', etiqueta: 'creadores invitados' }, { valor: '14', etiqueta: 'publicaron' },
    { valor: '70%', etiqueta: 'activación · 14 de 20 perfiles' }, { valor: '$7.772.001', etiqueta: 'EMV' }],
  secciones: [
    { titulo: 'Qué pasó', parrafos: ['De 20 perfiles publicaron 14 (70%).', 'Los 6 que no publicaron son el costo invisible.'] },
    { titulo: 'Top 5 por EMV', tabla: { cols: ['Creador', 'Red', 'Seguidores', 'EMV'], der: [false, false, true, true],
      filas: [['persona_01', 'Instagram', '12.500', '$1.200'], ['persona_02', 'TikTok', '—', '$900']] }, parrafos: [] },
  ],
};

describe('el .pptx', () => {
  test('una lámina por cada una de laminas(), con el título, las cifras y la tabla', async () => {
    const pres = new PptxGenJS();
    const ls = laminas(DOC);
    dibujarLaminas(pres, ls, DOC.titulo);
    const zip = await JSZip.loadAsync(await pres.write({ outputType: 'nodebuffer' }));
    const slides = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f))
      .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
    expect(slides.length).toBe(ls.length);
    expect(ls.map(l => l.tipo)).toEqual(['portada', 'cifras', 'texto', 'tabla']);
    const xml = await Promise.all(slides.map(f => zip.file(f).async('string')));
    expect(xml[0]).toContain('Campaña Sintética Uno');
    expect(xml[0]).toContain(DOC.sub);
    expect(xml[1]).toContain('En cifras');
    expect(xml[1]).toContain('$7.772.001');
    expect(xml[2]).toContain('Qué pasó');
    expect(xml[2]).toContain('costo invisible');
    expect(xml[3]).toContain('Top 5 por EMV');
    expect(xml[3]).toContain('persona_02');
    expect(xml[3]).toContain('<a:tbl>');
    // las láminas que no son portada llevan el nombre del reporte al pie
    expect(xml.slice(1).every(x => x.includes('Campaña Sintética Uno'))).toBe(true);
    expect(zip.file('[Content_Types].xml')).toBeTruthy();
  });
});

describe('el .xlsx', () => {
  test('se vuelve a leer con el título, las cifras como número y la tabla', async () => {
    const buffer = await writeXlsxFile(filasSheet(DOC), { columns: columnasSheet(DOC), sheet: 'Reporte' }).toBuffer();
    const [{ sheet, data: filas }] = await readXlsxFile(buffer);   // read-excel-file 9: todas las hojas
    expect(sheet).toBe('Reporte');
    expect(filas[0][0]).toBe('Campaña Sintética Uno');
    expect(filas[1][0]).toBe(DOC.sub);
    const cifra = filas.find(f => f[0] === 'creadores invitados');
    expect(cifra[1]).toBe(20);
    expect(filas.find(f => f[0] === 'EMV')[1]).toBe(7772001);
    expect(filas.find(f => f[0] === 'activación · 14 de 20 perfiles')[1]).toBeCloseTo(0.7);
    const cab = filas.findIndex(f => f[0] === 'Creador');
    expect(filas[cab]).toEqual(['Creador', 'Red', 'Seguidores', 'EMV']);
    expect(filas[cab + 1]).toEqual(['persona_01', 'Instagram', 12500, 1200]);
    expect(filas[cab + 2]).toEqual(['persona_02', 'TikTok', null, 900]);
  });
});
