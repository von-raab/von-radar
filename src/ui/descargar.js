// Bajar un archivo armado en el navegador (S39; S46 lo separó de ui/exportar-google.js, que carga con
// Reportes, porque Creadores también descarga: Exportar a Excel de las acciones en lote).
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
