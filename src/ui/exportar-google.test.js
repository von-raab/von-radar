// S39: los archivos de verdad, armados en Node con las mismas librerías que el navegador (pptxgenjs y
// write-excel-file) a partir de un Doc sintético: el .pptx es un zip de Office con una lámina por sección y
// el .xlsx se vuelve a leer con read-excel-file. Leer el reporte pintado (leerDoc) necesita el DOM: lo cubre
// pruebas/s39-reportes-google.spec.mjs.
import { describe, expect, test, vi } from 'vitest';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';
import readXlsxFile from 'read-excel-file/node';
import writeXlsxFile from 'write-excel-file/node';
import { dibujarLaminas, exportarSheets, exportarSlides, pptxDe } from './exportar-google.js';
import { descargar } from './descargar.js';
import { columnasSheet, filasSheet, laminas } from '../calculo/exportar-reporte.js';
import { docReporte, piezasDeCampanaEnMemoria, reporteFinal } from '../calculo/reporte-final.js';
import { creadoresDeCampana } from '../calculo/seguimiento.js';

// descargar necesita el DOM (un <a download>): acá solo se anota con qué nombre se pidió
vi.mock('./descargar.js', () => ({ descargar: vi.fn() }));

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

// Auditoría del 2026-11-17 (hueco-entregables-al-cliente-1): el .pptx del reporte final se salía de la lámina. Un
// reporte sintético del tamaño de una campaña real (40 creadores, 60 piezas, links de unos 62 caracteres) tiene que
// caber: ninguna figura bajo el pie, ninguna tabla que, con su texto partido en líneas, pase del pie; el zip
// comprimido y la portada con el título del reporte, no el nombre del archivo.
const EMU = 914400, ALTO_EMU = 5143500, PIE_EMU = Math.round((5.625 - 0.45) * EMU);
const NOMBRES = ['creadora_sintetica', 'creador.de.prueba', 'cuenta_ficticia_larga_x', 'perfil_sint'];
const reporteGrande = () => {
  const camp = { id: 'cg', nombre: 'Campaña Sintética Grande', cliente: 'Marca Ficticia', desde: '2026-10-01',
    hasta: '2026-10-31', objetivo: 'Dar a conocer el producto', plataformas: ['INSTA', 'TIK_TOK'], formatos: ['Reel'],
    keywords: ['otoño'] };
  const personas = Array.from({ length: 40 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    const piezas = i < 20 ? 2 : i < 40 ? 1 : 0;   // 20×2 + 20×1 = 60 piezas
    return { id: 'p' + n, u: `${NOMBRES[i % NOMBRES.length]}_${n}`, seg: 10000 + i * 1000,
      redes: i % 2 ? ['INSTA', 'TIK_TOK'] : ['INSTA'],
      hist: [{ cid: 'cg', c: camp.nombre, act: 0, pub: 0, imp: 0, emv: 0, estado: i % 5 ? 'publico' : 'acepto',
        piezas_por_formato: { Reel: 3 } }],
      top_posts: Array.from({ length: piezas }, (_, k) => ({ cid: 'cg', origen: 'radar', tipo: 'reel', network: 'INSTA',
        fecha: '2026-10-10', link: `https://www.instagram.com/reel/DAsint${n}${k}xYz/?igsh=${'q'.repeat(18)}${n}`,
        impresiones: 120000 + i * 3001 + k, reach: 90000 + i, er: 0.031 + i / 1000, emv_clp: 1250000 + i * 12345 + k })) };
  });
  return reporteFinal({ campana: camp, creadores: creadoresDeCampana(personas, camp),
    piezas: piezasDeCampanaEnMemoria(personas, camp.id) });
};

const laminasXml = async buf => {
  const zip = await JSZip.loadAsync(buf);
  const slides = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  return Promise.all(slides.map(f => zip.file(f).async('string')));
};

/** El método de compresión de cada archivo del zip (directorio central: 0 = Stored, 8 = Deflate); las carpetas no cuentan. */
const metodosZip = buf => {
  const out = [];
  for (let i = 0; i < buf.length - 46; i++) {
    if (buf.readUInt32LE(i) !== 0x02014b50) continue;
    const nombre = buf.subarray(i + 46, i + 46 + buf.readUInt16LE(i + 28)).toString();
    if (!nombre.endsWith('/')) out.push(buf.readUInt16LE(i + 10));
  }
  return out;
};

/**
 * El alto estimado de una tabla tal como se dibuja: cada fila mide lo que su celda más alta, con el texto partido en
 * líneas según el ancho de su columna (un carácter ≈ 0,55 em de Archivo, un poco más que el promedio real).
 */
const altoTabla = xml => {
  const anchos = [...xml.matchAll(/<a:gridCol w="(\d+)"/g)].map(m => Number(m[1]) / EMU);
  return [...xml.matchAll(/<a:tr h="(\d+)">([\s\S]*?)<\/a:tr>/g)].reduce((total, [, h, fila]) => {
    const celdas = [...fila.matchAll(/<a:tc[^>]*>([\s\S]*?)<\/a:tc>/g)].map(m => m[1]);
    const alto = Math.max(Number(h) / EMU, ...celdas.map((c, k) => {
      const texto = [...c.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => m[1]).join('');
      const pt = Number(c.match(/sz="(\d+)"/)?.[1] ?? 1100) / 100;
      const mar = ['marL', 'marR', 'marT', 'marB'].map(a => Number(c.match(new RegExp(`${a}="(\\d+)"`))?.[1] ?? 91440) / EMU);
      const lineas = Math.max(1, Math.ceil(texto.length * 0.55 * pt / 72 / Math.max(0.01, anchos[k] - mar[0] - mar[1])));
      return lineas * pt * 1.2 / 72 + mar[2] + mar[3];
    }));
    return total + alto;
  }, 0);
};

describe('el .pptx del reporte final (40 creadores, 60 piezas)', () => {
  test('todo cabe en su lámina, el zip va comprimido y la portada dice el título del reporte', async () => {
    const doc = { ...docReporte(reporteGrande()), archivo: 'Reporte final Campaña Sintética Grande 2026-11-17' };
    const blob = await pptxDe({ PptxGenJS, JSZip }, doc);   // lo mismo que baja el navegador
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.presentationml.presentation');
    const buf = Buffer.from(await blob.arrayBuffer());
    const xml = await laminasXml(buf);

    // ninguna figura (rectángulo, texto o tabla) pasa del pie, y el pie no pasa del borde de la lámina
    xml.forEach((x, n) => {
      for (const [, y, cy] of x.matchAll(/<a:off x="-?\d+" y="(\d+)"\/><a:ext cx="\d+" cy="(\d+)"\/>/g)) {
        const fin = Number(y) + Number(cy);
        expect(fin, `lámina ${n + 1}: una figura termina en ${(fin / EMU).toFixed(2)} in`)
          .toBeLessThanOrEqual(Number(y) >= PIE_EMU ? ALTO_EMU : PIE_EMU);
      }
    });
    // las tablas, con su texto partido en líneas, terminan antes del pie
    xml.filter(x => x.includes('<a:tbl>')).forEach(x => {
      const y = Number(x.match(/<p:graphicFrame>[\s\S]*?<a:off x="\d+" y="(\d+)"/)[1]) / EMU;
      const titulo = x.match(/<a:t>([^<]*)<\/a:t>/)[1];
      expect(y + altoTabla(x), `«${titulo}» termina en ${(y + altoTabla(x)).toFixed(2)} in`).toBeLessThanOrEqual(PIE_EMU / EMU);
    });
    // "Mejores contenidos": el link es un vínculo corto, no la URL entera
    const mejores = xml.find(x => x.includes('Mejores contenidos'));
    expect(mejores).not.toContain('https://www.instagram.com/reel/');
    expect(mejores).toContain('Ver publicación');
    expect(mejores).toContain('<a:hlinkClick');
    // las 8 cifras y los 40 creadores están
    const todo = xml.join('');
    for (const c of doc.cifras) expect(todo).toContain(c.etiqueta);
    for (const f of doc.secciones[2].tabla.filas) expect(todo).toContain(f[0]);

    // el zip va comprimido (antes, 67 archivos "Stored" y unos 800 KB)
    expect(metodosZip(buf).length).toBeGreaterThan(10);
    expect(metodosZip(buf).every(m => m === 8)).toBe(true);
    expect(buf.length).toBeLessThan(150 * 1024);

    // la portada y el pie dicen el título del reporte; la marca es Von Raab, no el nombre de la app
    expect(xml[0]).toContain('Reporte final · Campaña Sintética Grande');
    expect(xml[0]).toContain('Von Raab');
    expect(xml[0]).not.toContain('Radar Von-Raab');
    expect(todo).not.toContain('2026-11-17');
  });
});

describe('los nombres de los archivos', () => {
  test('con `archivo`, el archivo se llama así y el documento sigue con su título', async () => {
    descargar.mockClear();
    const doc = { ...DOC, titulo: 'Reporte final · Campaña Sintética Uno', archivo: 'Reporte final Campaña Sintética Uno 2026-11-17' };
    await exportarSlides(doc);
    await exportarSheets(doc);
    expect(descargar.mock.calls.map(c => c[1])).toEqual([
      'Reporte final Campaña Sintética Uno 2026-11-17.pptx', 'Reporte final Campaña Sintética Uno 2026-11-17.xlsx']);
  });
  test('sin `archivo`, el nombre es el título (Reportes, S39)', async () => {
    descargar.mockClear();
    await exportarSlides(DOC);
    expect(descargar.mock.calls[0][1]).toBe('Campaña Sintética Uno.pptx');
  });
});
