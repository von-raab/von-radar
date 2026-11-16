// S62: las filas en memoria con lo propio recién guardado (anotarFilas) y las cargas completas que corren mientras
// tanto (empezarCarga / terminarCarga). Filas sintéticas.
import { describe, it, expect, beforeEach } from 'vitest';
import { fijarFilas, filasActuales, anotarFilas, quitarFilas, avisoFilas, empezarCarga, terminarCarga } from './memoria.js';

let avisos;
beforeEach(() => {
  fijarFilas({ ediciones: [{ id: 1, persona_id: 'p1', campo: 'nota', valor: 'a' }], personas: [{ id: 'p1', foto: null }] });
  avisos = 0;
  avisoFilas(() => { avisos++; });
});

describe('anotarFilas', () => {
  it('junta las filas con las de memoria y avisa (la copia local se pone al día)', () => {
    anotarFilas('ediciones', [{ id: 2, persona_id: 'p1', campo: 'nota', valor: 'b' }]);
    anotarFilas('personas', [{ id: 'p1', foto: 'personas/p1.webp' }]);
    expect(filasActuales().ediciones.map(e => e.id)).toEqual([1, 2]);
    expect(filasActuales().personas).toEqual([{ id: 'p1', foto: 'personas/p1.webp' }]);
    expect(avisos).toBe(2);
  });
  it('sin filas o sin nada que anotar no hace nada', () => {
    anotarFilas('ediciones', []);
    expect(avisos).toBe(0);
    fijarFilas(null);
    anotarFilas('ediciones', [{ id: 2 }]);
    expect(filasActuales()).toBeNull();
  });
  it('si avisar falla, el guardado no se entera', () => {
    avisoFilas(() => { throw new Error('sin IndexedDB'); });
    expect(() => anotarFilas('ediciones', [{ id: 3 }])).not.toThrow();
  });
});

describe('una carga completa mientras se guarda', () => {
  it('lo guardado mientras corría vuelve a aplicarse sobre lo que trajo (la carga leyó la tabla antes)', () => {
    const diario = empezarCarga();
    anotarFilas('ediciones', [{ id: 2, persona_id: 'p1', campo: 'telefono', valor: 'S62-tel' }]);
    const frescas = terminarCarga(diario, { ediciones: [{ id: 1, persona_id: 'p1', campo: 'nota', valor: 'a' }], personas: [] });
    expect(frescas.ediciones.map(e => e.id)).toEqual([1, 2]);
    // Lo que se guarda después de terminar ya no va a ese diario.
    anotarFilas('ediciones', [{ id: 3 }]);
    expect(frescas.ediciones).toHaveLength(2);
  });
  it('solo en las tablas que trae la carga (la relectura al volver trae algunas)', () => {
    const diario = empezarCarga();
    anotarFilas('ediciones', [{ id: 2 }]);
    anotarFilas('propuestas', [{ id: 9, version: 2 }]);
    const releidas = terminarCarga(diario, { propuestas: [{ id: 9, version: 1 }] });
    expect(releidas).toEqual({ propuestas: [{ id: 9, version: 2 }] });
  });
  it('no vuelve atrás lo que otra persona guardó después (la carga ya trae una versión más nueva)', () => {
    const diario = empezarCarga();
    anotarFilas('propuestas', [{ id: 9, version: 2, nombre: 'mía' }]);
    const frescas = terminarCarga(diario, { propuestas: [{ id: 9, version: 3, nombre: 'de otro' }] });
    expect(frescas.propuestas).toEqual([{ id: 9, version: 3, nombre: 'de otro' }]);
  });
});

// S81: quitar a un responsable borra su fila; si quedara en memoria, el próximo rearmado en vivo la traería de vuelta.
describe('quitarFilas', () => {
  it('saca de memoria las filas con esos ids (como texto) y avisa', () => {
    fijarFilas({ responsables: [{ id: 1, user_id: 'a' }, { id: 2, user_id: 'b' }, { id: 3, user_id: 'c' }] });
    quitarFilas('responsables', [2, '3']);
    expect(filasActuales().responsables).toEqual([{ id: 1, user_id: 'a' }]);
    expect(avisos).toBe(1);
  });
  it('sin ids, sin esa tabla o sin filas en memoria no hace nada', () => {
    quitarFilas('responsables', [1]);
    quitarFilas('ediciones', []);
    expect(avisos).toBe(0);
    fijarFilas(null);
    expect(() => quitarFilas('responsables', [1])).not.toThrow();
  });
  it('una carga completa que corre mientras tanto tampoco la trae de vuelta', () => {
    fijarFilas({ responsables: [{ id: 1 }, { id: 2 }] });
    const diario = empezarCarga();
    quitarFilas('responsables', [2]);
    const frescas = terminarCarga(diario, { responsables: [{ id: 1 }, { id: 2 }] });
    expect(frescas.responsables).toEqual([{ id: 1 }]);
  });
});
