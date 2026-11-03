import { describe, it, expect } from 'vitest';
import { crearRegistro, engancharErrores, mensajeDeRechazo } from './errores.js';

// Un "enviar" de prueba que anota cada lote, y que puede fallar a pedido.
const espia = () => {
  const lotes = [];
  let fallar = null;
  const enviar = async lote => {
    if (fallar) throw fallar;
    lotes.push(lote.map(x => ({ ...x })));
  };
  return { lotes, enviar, falla: e => { fallar = e; } };
};

describe('crearRegistro', () => {
  it('no manda nada hasta que se activa (antes no hay sesión con que mandar)', async () => {
    const s = espia();
    const r = crearRegistro({ enviar: s.enviar });
    r.anotar({ mensaje: 'Error: uno' });
    expect(await r.vaciar()).toBe(false);
    expect(s.lotes).toEqual([]);
    r.activar();
    expect(await r.vaciar()).toBe(true);
    expect(s.lotes).toHaveLength(1);
    expect(s.lotes[0][0].mensaje).toBe('Error: uno');
  });

  it('manda los errores limpios, con la vista y la versión del momento y el navegador', async () => {
    const s = espia();
    let vista = 'home';
    const r = crearRegistro({ enviar: s.enviar, contexto: () => ({ vista, version: '1.0-b' }), navegador: 'Chrome/130' });
    r.activar();
    r.anotar({ mensaje: 'Error: falló para ficticio.uno@example.com', archivo: 'https://radar.example.com/assets/a.js?x=1', linea: 3 });
    vista = 'busca';
    r.anotar({ mensaje: 'Error: dos' });
    await r.vaciar();
    expect(s.lotes[0]).toEqual([
      { mensaje: 'Error: falló para [correo]', archivo: '/assets/a.js', linea: 3, vista: 'home', version: '1.0-b', navegador: 'Chrome/130' },
      { mensaje: 'Error: dos', archivo: null, linea: null, vista: 'busca', version: '1.0-b', navegador: 'Chrome/130' },
    ]);
  });

  it('el mismo mensaje se manda una sola vez y no más de 20 por sesión', async () => {
    const s = espia();
    const r = crearRegistro({ enviar: s.enviar });
    r.activar();
    for (let i = 0; i < 3; i++) r.anotar({ mensaje: 'Error: repetido' });
    for (let i = 0; i < 40; i++) r.anotar({ mensaje: 'Error: distinto ' + String.fromCharCode(97 + (i % 26)) + Math.floor(i / 26) });
    await r.vaciar();
    expect(s.lotes[0]).toHaveLength(20);
    expect(s.lotes[0].filter(f => f.mensaje === 'Error: repetido')).toHaveLength(1);
  });

  it('si el envío falla por la red, el lote vuelve a la cola; si la base lo rechaza, se descarta', async () => {
    const s = espia();
    const r = crearRegistro({ enviar: s.enviar });
    r.activar();
    r.anotar({ mensaje: 'Error: uno' });
    s.falla(new Error('sin red'));
    expect(await r.vaciar()).toBe(false);
    expect(r.pendientes()).toBe(1);
    s.falla(Object.assign(new Error('rechazado'), { descartar: true }));
    expect(await r.vaciar()).toBe(false);
    expect(r.pendientes()).toBe(0);
  });

  it('un mensaje vacío no entra a la cola', () => {
    const r = crearRegistro({ enviar: async () => {} });
    r.anotar({ mensaje: '   ' });
    r.anotar({});
    expect(r.pendientes()).toBe(0);
  });

  it('si el contexto lanza, igual anota el error (sin vista ni versión)', async () => {
    const s = espia();
    const r = crearRegistro({ enviar: s.enviar, contexto: () => { throw new Error('no'); } });
    r.activar();
    r.anotar({ mensaje: 'Error: uno' });
    await r.vaciar();
    expect(s.lotes[0][0]).toMatchObject({ mensaje: 'Error: uno', vista: null, version: null });
  });
});

describe('mensajeDeRechazo', () => {
  it('de un Error, su nombre y su mensaje', () => {
    expect(mensajeDeRechazo(new TypeError('x no es función'))).toBe('Promesa rechazada · TypeError: x no es función');
  });
  it('de otra cosa, un texto corto (nunca el contenido de un objeto)', () => {
    expect(mensajeDeRechazo('texto')).toBe('Promesa rechazada · texto');
    expect(mensajeDeRechazo({ datos: 'de alguien' })).toBe('Promesa rechazada · (objeto)');
    expect(mensajeDeRechazo(undefined)).toBe('Promesa rechazada · (sin motivo)');
  });
});

describe('engancharErrores', () => {
  const ventana = () => {
    const v = new EventTarget();
    const evento = (tipo, props) => v.dispatchEvent(Object.assign(new Event(tipo), props));
    return { v, evento };
  };

  it('anota los errores sin atrapar y las promesas rechazadas', () => {
    const anotados = [];
    const { v, evento } = ventana();
    engancharErrores({ anotar: e => anotados.push(e) }, v);
    evento('error', { message: 'Uncaught Error: boom', filename: 'https://radar.example.com/assets/a.js', lineno: 7 });
    evento('unhandledrejection', { reason: new Error('falló') });
    expect(anotados).toEqual([
      { mensaje: 'Uncaught Error: boom', archivo: 'https://radar.example.com/assets/a.js', linea: 7 },
      { mensaje: 'Promesa rechazada · Error: falló' },
    ]);
  });

  it('devuelve cómo soltarlos', () => {
    const anotados = [];
    const { v, evento } = ventana();
    const soltar = engancharErrores({ anotar: e => anotados.push(e) }, v);
    soltar();
    evento('error', { message: 'x' });
    expect(anotados).toEqual([]);
  });
});
