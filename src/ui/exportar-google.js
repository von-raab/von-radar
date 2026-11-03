// S39: los reportes a Google Slides y Google Sheets. Primera entrega: se descargan un .pptx y un .xlsx con el
// contenido del reporte, que Google abre tal cual (Archivo → Abrir, o arrastrarlos a Drive). La segunda
// (crear el archivo directo en Drive con las APIs de Slides y Sheets) requiere un cliente OAuth de la agencia
// y ampliar la CSP: queda documentada en docs/slices/S39-reportes-google.md.
//
// Lo puro (filas, láminas, nombre del archivo) está en calculo/exportar-reporte.js. Acá: leer el reporte ya
// pintado (#repSalida .doc), llamar a las librerías y descargar. Las dos librerías (write-excel-file y
// pptxgenjs, unos 700 KB entre las dos) se importan recién al apretar el botón: no cargan con el Radar.
// La descarga va por un blob: URL, que la CSP de S22 permite; ningún recurso sale a otro dominio.
import { RED } from './redes.js';
import { columnasSheet, filasSheet, laminas, nombreArchivo } from '../calculo/exportar-reporte.js';

/** Los dos botones, solo en B (reportes.js los pinta con esB()). */
export const botonesGoogle = () => `
  <button class="pbtn sec" data-accion="google-slides">Google Slides</button>
  <button class="pbtn sec" data-accion="google-sheets">Google Sheets</button>
  <span class="docnota">Se descargan y se abren en Google</span>`;

const limpio = s => String(s ?? '').replace(/\s+/g, ' ').trim();

/** El texto de una celda; el logo de una red (un svg sin texto) se vuelve el nombre de la red si la celda no dice nada más. */
const textoCelda = td => {
  const svgs = [...td.querySelectorAll('svg.redlogo')];
  const texto = limpio(td.textContent);
  if (texto || !svgs.length) return texto;
  return svgs.map(s => {
    const red = (s.querySelector('use')?.getAttribute('href') || '').replace(/^#l-/, '');
    return RED[red] || red;
  }).join(' ');
};

/**
 * Lee un reporte pintado (el .doc de #repSalida) y devuelve su contenido como datos: el Doc de
 * calculo/exportar-reporte.js. Los botones del pie no son contenido.
 * @param {Element} doc
 */
export const leerDoc = doc => {
  const out = { titulo: limpio(doc.querySelector('h2')?.textContent), sub: limpio(doc.querySelector('.sub')?.textContent),
    cifras: [...doc.querySelectorAll('.cf')].map(cf => ({
      valor: limpio(cf.querySelector('b')?.textContent), etiqueta: limpio(cf.querySelector('span')?.textContent) })),
    secciones: [] };
  let sec = null;
  const seccion = () => sec || (sec = { titulo: '', parrafos: [] }, out.secciones.push(sec), sec);
  for (const el of doc.children) {
    if (el.matches('h3')) { sec = { titulo: limpio(el.textContent), parrafos: [] }; out.secciones.push(sec); continue; }
    if (el.matches('p')) { const t = limpio(el.textContent); if (t) seccion().parrafos.push(t); continue; }
    const table = el.matches('table') ? el : el.querySelector(':scope > table');
    if (!table) continue;
    const ths = [...table.querySelectorAll('thead th')];
    seccion().tabla = { cols: ths.map(th => limpio(th.textContent)), der: ths.map(th => th.classList.contains('r')),
      filas: [...table.querySelectorAll('tbody tr')].map(tr => [...tr.children].map(textoCelda)) };
  }
  return out;
};

/** Descarga un blob con ese nombre (un <a download> a un blob: URL, que la CSP permite). */
export const descargar = (blob, nombre) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
};

/** El .xlsx del reporte (Google Sheets lo abre tal cual). */
export const exportarSheets = async doc => {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const blob = await writeXlsxFile(filasSheet(doc), { columns: columnasSheet(doc), sheet: 'Reporte' }).toBlob();
  descargar(blob, nombreArchivo(doc.titulo, 'xlsx'));
};

// La paleta de B (src/estilos/b/base.css), en hex sin # como pide pptxgenjs.
const TINTA = '141413', GRIS = '5A5D59', CLARO = 'F3F3EF', LINEA = 'E5E5DF', AMARILLO = 'F3DA28';
const TITULAR = 'Barlow Condensed', LETRA = 'Archivo';
const ANCHO = 10, ALTO = 5.625, MARGEN = 0.5;   // 16:9, en pulgadas

/**
 * Dibuja las láminas de calculo/exportar-reporte.js con pptxgenjs. Una por sección: título arriba, el
 * contenido abajo y, en las que no son portada, el nombre del reporte y el número al pie.
 * @param {import('pptxgenjs').default} pres
 * @param {ReturnType<typeof laminas>} ls
 * @param {string} nombre
 */
export const dibujarLaminas = (pres, ls, nombre) => {
  pres.layout = 'LAYOUT_16x9';
  const cuerpo = { fontFace: LETRA, color: TINTA, margin: 0 };
  const titulo = (slide, t) => slide.addText(t, { ...cuerpo, x: MARGEN, y: 0.4, w: ANCHO - 2 * MARGEN, h: 0.6,
    fontFace: TITULAR, fontSize: 26, bold: true, valign: 'top' });
  const pie = (slide, n) => {
    slide.addText(nombre, { ...cuerpo, x: MARGEN, y: ALTO - 0.45, w: ANCHO - 2 * MARGEN - 1, h: 0.3, fontSize: 9, color: GRIS });
    slide.addText(String(n), { ...cuerpo, x: ANCHO - MARGEN - 1, y: ALTO - 0.45, w: 1, h: 0.3, fontSize: 9, color: GRIS, align: 'right' });
  };
  ls.forEach((l, i) => {
    const slide = pres.addSlide();
    if (l.tipo === 'portada') {
      slide.addShape(pres.ShapeType.rect, { x: MARGEN, y: 1.2, w: 0.9, h: 0.18, fill: { color: AMARILLO }, line: { color: AMARILLO } });
      slide.addText(l.titulo, { ...cuerpo, x: MARGEN, y: 1.6, w: ANCHO - 2 * MARGEN, h: 1.6, fontFace: TITULAR, fontSize: 40,
        bold: true, valign: 'bottom', fit: 'shrink' });
      if (l.sub) slide.addText(l.sub, { ...cuerpo, x: MARGEN, y: 3.3, w: ANCHO - 2 * MARGEN, h: 0.6, fontSize: 14, color: GRIS, valign: 'top' });
      slide.addText('Radar Von-Raab', { ...cuerpo, x: MARGEN, y: ALTO - 0.45, w: 4, h: 0.3, fontSize: 9, color: GRIS });
      return;
    }
    titulo(slide, l.titulo);
    pie(slide, i + 1);
    if (l.tipo === 'cifras') {
      const cols = l.cifras.length > 4 ? 3 : Math.min(l.cifras.length, 4) || 1;
      const w = (ANCHO - 2 * MARGEN) / cols, h = 1.5;
      l.cifras.forEach((c, k) => {
        const x = MARGEN + (k % cols) * w, y = 1.3 + Math.floor(k / cols) * (h + 0.2);
        slide.addShape(pres.ShapeType.rect, { x, y, w: w - 0.15, h, fill: { color: CLARO }, line: { color: CLARO } });
        slide.addText(c.etiqueta, { ...cuerpo, x: x + 0.2, y: y + 0.15, w: w - 0.55, h: 0.4, fontSize: 11, color: GRIS, valign: 'top' });
        slide.addText(c.valor, { ...cuerpo, x: x + 0.2, y: y + 0.55, w: w - 0.55, h: 0.8, fontFace: TITULAR, fontSize: 30,
          bold: true, valign: 'bottom', fit: 'shrink' });
      });
    } else if (l.tipo === 'tabla') {
      const n = l.cols.length, ancho = ANCHO - 2 * MARGEN;
      const colW = l.cols.map((_, k) => k === 0 && n > 2 ? ancho * 0.3 : (ancho - (n > 2 ? ancho * 0.3 : 0)) / (n > 2 ? n - 1 : n));
      const celda = (t, k, cab) => ({ text: t, options: { align: l.der[k] ? 'right' : 'left', bold: cab,
        fill: { color: cab ? CLARO : 'FFFFFF' }, color: cab ? GRIS : TINTA } });
      slide.addTable([l.cols.map((c, k) => celda(c, k, true)), ...l.filas.map(f => f.map((v, k) => celda(v, k, false)))],
        { x: MARGEN, y: 1.3, w: ancho, colW, fontFace: LETRA, fontSize: 11, color: TINTA, valign: 'middle',
          border: { type: 'solid', pt: 0.5, color: LINEA }, margin: 0.06, rowH: 0.3, autoPage: false });
    } else if (l.tipo === 'texto') {
      slide.addText(l.parrafos.map((p, k) => ({ text: p, options: { breakLine: k < l.parrafos.length - 1, paraSpaceAfter: 8 } })),
        { ...cuerpo, x: MARGEN, y: 1.3, w: ANCHO - 2 * MARGEN, h: ALTO - 1.3 - 0.7, fontSize: 14, valign: 'top', fit: 'shrink' });
    }
  });
};

/** El .pptx del reporte (Google Slides lo abre tal cual). */
export const exportarSlides = async doc => {
  const { default: PptxGenJS } = await import('pptxgenjs');
  const pres = new PptxGenJS();
  pres.title = doc.titulo;
  dibujarLaminas(pres, laminas(doc), doc.titulo);
  const blob = await pres.write({ outputType: 'blob' });
  descargar(blob, nombreArchivo(doc.titulo, 'pptx'));
};
