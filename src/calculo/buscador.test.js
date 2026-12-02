// El índice del selector de creador de Audiencia (2026-11-17): el texto normalizado y el orden se arman una vez, y
// cada tecla recorre el índice hasta llenar el tope. Personas inventadas.
import { describe, it, expect } from 'vitest';
import { armarIndice, buscarEnIndice } from './buscador.js';

const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const gente = Array.from({ length: 300 }, (_, i) => ({ id: 'p' + i, u: `ficticia_${i}`, nom: i % 3 ? `María ${i}` : `Ana ${i}`,
  seg: (i * 37) % 50 }));   // seguidores repetidos a propósito: los empates quedan en el orden de la lista
const texto = p => norm([p.u, p.nom].join(' '));
const porSeg = (a, b) => (b.seg || 0) - (a.seg || 0);
// Lo que hacía el selector en cada tecla: normalizar todo, filtrar, ordenar y cortar.
const comoAntes = (lista, q, tope) => (q ? lista.filter(p => texto(p).includes(q)) : lista).slice().sort(porSeg).slice(0, tope);

describe('armarIndice y buscarEnIndice', () => {
  const indice = armarIndice(gente, texto, porSeg);
  it('da lo mismo que filtrar y ordenar todo en cada tecla, con los empates en el mismo orden', () => {
    ['', 'maria', 'ana', 'ficticia_1', 'a 2', 'nadie'].forEach(q =>
      expect(buscarEnIndice(indice, q, 60)).toEqual(comoAntes(gente, q, 60)));
  });
  it('sin consulta, las primeras del orden', () => {
    expect(buscarEnIndice(indice, '', 3)).toEqual(comoAntes(gente, '', 3));
  });
  it('se detiene al llenar el tope (no recorre el resto)', () => {
    let leidas = 0;
    const contado = indice.map(x => ({ p: x.p, get t() { leidas++; return x.t; } }));
    buscarEnIndice(contado, 'ficticia', 10);
    expect(leidas).toBe(10);
  });
  it('sin tope trae todas las que calzan', () => {
    expect(buscarEnIndice(indice, 'maria')).toHaveLength(gente.filter(p => p.nom.startsWith('María')).length);
  });
  it('sin orden deja el de la lista y no cambia la lista que recibe', () => {
    const copia = [...gente];
    expect(armarIndice(gente, texto).map(x => x.p)).toEqual(copia);
    expect(gente).toEqual(copia);
  });
});
