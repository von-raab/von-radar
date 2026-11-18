// Las dos librerías del .pptx en un solo módulo, que va en el archivo de pptxgenjs (vite.config.js, grupo
// 'pptxgen') y se importa con import() al apretar el botón. jszip es la misma que trae pptxgenjs: no suma peso.
// Juntas acá porque jszip es CommonJS: si exportar-google.js la importara directo, Rolldown dejaría su runtime
// (__toESM) en ese archivo y main.js lo importaría al entrar.
export { default as PptxGenJS } from 'pptxgenjs';
export { default as JSZip } from 'jszip';
