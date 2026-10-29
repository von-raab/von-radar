// La versión del Radar y la prueba A/B (S30). B dejó de ser solo CSS: lo nuevo de la v2 se pinta
// solo en B, y el JS lo decide acá con esB(). A no cambia (docs/PRD-v2-opcion-b.md §2).
// Al cambiar A ↔ B, main.js vuelve a pintar la vista visible: no guardes en el DOM nada que solo
// se pinte una vez.

/** La versión que se muestra en la app (S31 la pone en el Home de B). */
export const VERSION = '1.0';

/** true si la página está en la versión B de la prueba A/B (src/diseno.js pone el atributo). */
export const esB = () => document.documentElement.dataset.diseno === 'b';
