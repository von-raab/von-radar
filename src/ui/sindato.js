// Un dato que falta se escribe como "—" dentro de un <b>, del tamaño de una cifra. Este observador le pone
// la clase `nd` al <b> y `sd` a su contenedor en cuanto se pinta, en cualquier vista (ficha, Home, Audiencia,
// Estadística, Campañas, Scouting), para que el CSS pueda mostrarlo como lo que es: una raya gris, no una
// cifra. A no trae reglas para esas clases, así que no cambia; B sí (estilos/pantallas/*).
const marcar = raiz => {
  const lista = raiz.matches?.('b') ? [raiz] : raiz.querySelectorAll?.('b') ?? [];
  for (const b of lista) {
    if (b.childElementCount === 0 && b.textContent.trim() === '—') {
      b.classList.add('nd');
      b.parentElement?.classList.add('sd');
    }
  }
};

/** Empieza a marcar los "—" que ya están y los que se pinten después. */
export const montarSinDato = () => {
  marcar(document.body);
  new MutationObserver(cambios => {
    for (const c of cambios) for (const n of c.addedNodes) if (n.nodeType === 1) marcar(n);
  }).observe(document.body, { childList: true, subtree: true });
};
