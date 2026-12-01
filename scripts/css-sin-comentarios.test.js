// S115 (CAR-1): el CSS que bloquea el primer pintado traía 109 KB de comentarios (32 KB con brotli). El build los
// borra (vite.config.js, plugin css-sin-comentarios) sin minificar nada más: lo que está dentro de un string o de un
// url() se queda tal cual, aunque parezca un comentario.
import { describe, test, expect } from 'vitest';
import { sinComentariosCss } from './css-sin-comentarios.js';

describe('sinComentariosCss', () => {
  test('borra los comentarios de bloque, también los de varias líneas, y las líneas que quedan vacías', () => {
    const css = `/* ===== la barra =====\n   con su porqué */\n.barra{color:red} /* al lado */\n\n.b{margin:0}\n`;
    expect(sinComentariosCss(css)).toBe('.barra{color:red} \n.b{margin:0}\n');
  });

  test('no toca lo que va dentro de un string', () => {
    const css = `.a::before{content:"/* no es comentario */"}\n.b::after{content:'*/ tampoco /*'}`;
    expect(sinComentariosCss(css)).toBe(css);
  });

  test('ni un url() sin comillas, ni uno con comillas, ni un data: con /* adentro', () => {
    const css = '.a{background:url(/img/a/*b.png)}\n.b{mask:url("data:image/svg+xml,%3Csvg/*x*/%3E")}\n'
      + ".c{mask:url('data:x;/*y*/')}";
    expect(sinComentariosCss(css)).toBe(css);
  });

  test('respeta el escape dentro de un string', () => {
    const css = '.a::before{content:"\\"/*"}/* fuera */';
    expect(sinComentariosCss(css)).toBe('.a::before{content:"\\"/*"}');
  });

  test('entre dos nombres deja un comentario vacío, para no juntarlos en uno', () => {
    expect(sinComentariosCss('a/* x */b{color:red}')).toBe('a/**/b{color:red}');
    expect(sinComentariosCss('.a/* x */.b{color:red}')).toBe('.a.b{color:red}');
  });

  test('un comentario sin cerrar llega hasta el final, como en el navegador', () => {
    expect(sinComentariosCss('.a{color:red}\n/* sin cerrar')).toBe('.a{color:red}\n');
  });
});
