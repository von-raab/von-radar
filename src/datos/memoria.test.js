// S62: las filas en memoria con lo propio recién guardado (anotarFilas) y las cargas completas que corren mientras
// tanto (empezarCarga / terminarCarga). Filas sintéticas.
import { describe, it, expect, beforeEach } from 'vitest';
import { fijarFilas, filasActuales, anotarFilas, quitarFilas, avisoFilas, empezarCarga, terminarCarga, anotarCambio,
  releerComoCarga, marcarContactosPendientes, contactosPendientes } from './memoria.js';
import { readFileSync } from 'node:fs';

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
  it('2026-11-17: con las columnas de la clave (campana_creadores), saca solo esas filas', () => {
    fijarFilas({ campana_creadores: [{ campana_id: 'c1', persona_id: 'p1' }, { campana_id: 'c1', persona_id: 'p2' },
      { campana_id: 'c2', persona_id: 'p1' }] });
    quitarFilas('campana_creadores', [{ campana_id: 'c1', persona_id: 'p1', extra: {} }], ['campana_id', 'persona_id']);
    expect(filasActuales().campana_creadores).toEqual([{ campana_id: 'c1', persona_id: 'p2' }, { campana_id: 'c2', persona_id: 'p1' }]);
    expect(avisos).toBe(1);
  });
  it('una carga completa que corre mientras tanto tampoco la trae de vuelta', () => {
    fijarFilas({ responsables: [{ id: 1 }, { id: 2 }] });
    const diario = empezarCarga();
    quitarFilas('responsables', [2]);
    const frescas = terminarCarga(diario, { responsables: [{ id: 1 }, { id: 2 }] });
    expect(frescas.responsables).toEqual([{ id: 1 }]);
  });
});

// Bug #17: lo que llega en vivo mientras corre una carga completa (la real después de la copia local, una relectura).
describe('anotarCambio', () => {
  const cc = estado => ({ campana_id: 'c1', persona_id: 'p1', piezas: 1, extra: { estado } });
  const cambio = (nueva, tipo = 'UPDATE') => ({ tabla: 'campana_creadores', tipo, nueva, vieja: tipo === 'DELETE' ? nueva : null });
  it('un cambio en vivo que llega mientras corre la carga vuelve a aplicarse sobre lo que trajo (la leyó antes)', () => {
    const diario = empezarCarga();
    anotarCambio(cambio({ ...cc('publico'), updated_by: 'u-otra' }), ['campana_id', 'persona_id', 'piezas', 'extra']);
    const frescas = terminarCarga(diario, { campana_creadores: [cc('invitado')] });
    expect(frescas.campana_creadores).toEqual([cc('publico')]);
  });
  it('un DELETE en vivo también, y sin una carga corriendo no anota nada', () => {
    anotarCambio(cambio(cc('x'), 'DELETE'));
    const diario = empezarCarga();
    anotarCambio(cambio({ campana_id: 'c1', persona_id: 'p1' }, 'DELETE'));
    expect(terminarCarga(diario, { campana_creadores: [cc('invitado')] }).campana_creadores).toEqual([]);
  });
  it('no vuelve atrás una versión más nueva que ya trae la carga', () => {
    const diario = empezarCarga();
    anotarCambio({ tabla: 'campanas', tipo: 'UPDATE', nueva: { id: 'c1', nombre: 'vieja', version: 2 }, vieja: null });
    const frescas = terminarCarga(diario, { campanas: [{ id: 'c1', nombre: 'nueva', version: 3 }] });
    expect(frescas.campanas).toEqual([{ id: 'c1', nombre: 'nueva', version: 3 }]);
  });
});

describe('releerComoCarga', () => {
  const camp = (version, nombre = `v${version}`) => ({ id: 'c1', nombre, version });
  it('lo releído reemplaza esas tablas en la carga que corre, y lo que llega después vuelve a aplicarse encima', async () => {
    const carga = empezarCarga();
    let leer;
    const relectura = releerComoCarga(['campanas'], () => new Promise(r => { leer = r; }));
    leer({ campanas: [camp(2)] });
    expect(await relectura).toEqual({ campanas: [camp(2)] });
    anotarCambio({ tabla: 'campanas', tipo: 'UPDATE', nueva: camp(3), vieja: null });
    // la carga real había leído campanas antes de todo eso
    const frescas = terminarCarga(carga, { campanas: [camp(1)], personas: [{ id: 'p1' }] });
    expect(frescas).toEqual({ campanas: [camp(3)], personas: [{ id: 'p1' }] });
  });
  it('lo propio guardado y lo que llega en vivo mientras se relee vuelve a aplicarse sobre lo releído', async () => {
    let leer;
    const relectura = releerComoCarga(['campanas', 'propuestas'], () => new Promise(r => { leer = r; }));
    anotarFilas('propuestas', [{ id: 9, version: 2, nombre: 'mía' }]);
    anotarCambio({ tabla: 'campanas', tipo: 'INSERT', nueva: camp(1, 'de otra'), vieja: null });
    leer({ campanas: [], propuestas: [{ id: 9, version: 1, nombre: 'antes' }] });
    expect(await relectura).toEqual({ campanas: [camp(1, 'de otra')], propuestas: [{ id: 9, version: 2, nombre: 'mía' }] });
  });
  it('si la relectura falla, lanza y la carga que corre queda como estaba', async () => {
    const carga = empezarCarga();
    await expect(releerComoCarga(['campanas'], async () => { throw new Error('sin red'); })).rejects.toThrow('sin red');
    expect(terminarCarga(carga, { campanas: [camp(1)] })).toEqual({ campanas: [camp(1)] });
  });
});

// 2026-11-17: con la copia local abierta (S45) no hay contactos hasta que llega la carga de fondo. arranque.js lo marca
// al abrir con la copia y lo saca con las filas nuevas, ANTES de rearmar el Radar (que repinta la ficha con ellas).
describe('contactosPendientes', () => {
  it('por defecto no hay nada pendiente; se marca y se desmarca', () => {
    expect(contactosPendientes()).toBe(false);
    marcarContactosPendientes(true);
    expect(contactosPendientes()).toBe(true);
    marcarContactosPendientes(false);
    expect(contactosPendientes()).toBe(false);
  });
  it('arranque.js lo marca al abrir con la copia y lo saca con la carga real, antes de actualizar los datos', () => {
    const a = readFileSync(new URL('../arranque.js', import.meta.url), 'utf8');
    expect(a).toMatch(/fijarFilas\(copia\.filas\);\s*marcarContactosPendientes\(true\);/);
    expect(a).toMatch(/fijarFilas\(filas\);\s*marcarContactosPendientes\(false\);[^\n]*\n\s*await actualizarDatos\(/);
  });
});
