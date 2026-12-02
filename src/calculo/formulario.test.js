// S55 y S95 · Lógica pura del formulario para creadores. Todos los datos son sintéticos.
import { describe, it, expect } from 'vitest';
import {
  LIMITES, CAMPOS_ENVIO, validarCampo, validarEnvio, venceFormulario, respuestaFormulario, textoRespuesta,
  motivoEnvio, periodoTexto, telefonoCL, numeroCalle, resumenErrores, direccionEnvio, variantesRespuesta,
  ultimasAceptadas, filasEnvios, ENCABEZADO_ENVIOS, separarNumero, datosEnvio, origenEscritura,
} from './formulario.js';

// Providencia (13123) es de la Región Metropolitana (13); Concepción (08101), del Biobío (08).
const BUENOS = Object.freeze({
  nombre: 'Persona Sintética', region: '13', comuna: '13123', calle: 'Calle Ficticia', numero: '123',
  depto: 'Depto 4B', referencia: 'Portón verde', telefono: '+56 9 5555 0101',
});
const TALLA = Object.freeze([{ nombre: 'Talla', opciones: ['S', 'M', 'L'] }]);

describe('los campos', () => {
  it('en el orden del formulario', () => {
    expect(CAMPOS_ENVIO).toEqual(['nombre', 'region', 'comuna', 'calle', 'numero', 'depto', 'referencia', 'telefono']);
  });
});

describe('validarCampo', () => {
  it('acepta los datos sintéticos buenos', () => {
    for (const c of CAMPOS_ENVIO) expect(validarCampo(c, BUENOS[c], { region: '13' }), c).toBe('');
  });
  it('pide los obligatorios y deja depto y referencia opcionales', () => {
    expect(validarCampo('nombre', '   ')).toMatch(/nombre/i);
    expect(validarCampo('region', '')).toMatch(/región/i);
    expect(validarCampo('comuna', '', { region: '13' })).toBe('Elige la comuna de la lista.');
    expect(validarCampo('calle', '')).toMatch(/calle/i);
    expect(validarCampo('numero', '')).toMatch(/S\/N/);
    expect(validarCampo('telefono', '')).toMatch(/celular/i);
    expect(validarCampo('depto', '')).toBe('');
    expect(validarCampo('referencia', undefined)).toBe('');
  });
  it('rechaza lo que pasa del largo máximo de cada campo de texto', () => {
    for (const c of ['nombre', 'calle', 'depto', 'referencia']) {
      expect(validarCampo(c, 'a'.repeat(LIMITES[c].max + 1)), c).toMatch(/máximo/i);
    }
  });
  it('la región tiene que ser una de las 16', () => {
    expect(validarCampo('region', '99')).toMatch(/región/i);
    expect(validarCampo('region', '05')).toBe('');
  });
  it('la comuna: de la lista y de la región elegida', () => {
    expect(validarCampo('comuna', 'Providencia', { region: '13' })).toBe('Elige la comuna de la lista.');
    expect(validarCampo('comuna', '08101', { region: '13' })).toBe('Elige la comuna de la lista.');
    expect(validarCampo('comuna', '08101', { region: '08' })).toBe('');
    expect(validarCampo('comuna', '13123', {})).toBe('Elige la comuna de la lista.');
  });
  it('el número: solo dígitos o S/N', () => {
    expect(validarCampo('numero', '1234')).toBe('');
    expect(validarCampo('numero', 's/n')).toBe('');
    expect(validarCampo('numero', 'SN')).toBe('');
    expect(validarCampo('numero', '12B')).toBe('El número de la calle: solo dígitos o S/N.');
    expect(validarCampo('numero', 'Calle 1')).toBe('El número de la calle: solo dígitos o S/N.');
    expect(validarCampo('numero', '1234567')).not.toBe('');
  });
  it('el teléfono: un celular chileno (+56 9 y 8 dígitos), con o sin espacios y sin el +56', () => {
    for (const t of ['+56 9 5555 0101', '+56955550101', '56955550101', '9 5555 0101', '955550101', '+56 9 5555-0101']) {
      expect(validarCampo('telefono', t), t).toBe('');
    }
    for (const t of ['5555 0101', '+56 2 2555 0101', '+1 9 5555 0101', 'llámame', '9 5555 01011', '+56 9 5555 010']) {
      expect(validarCampo('telefono', t), t).toMatch(/\+56 9/);
    }
  });
  it('rechaza caracteres de control', () => {
    expect(validarCampo('nombre', 'Persona\u0000Uno')).not.toBe('');
    expect(validarCampo('referencia', 'Portón\nverde')).not.toBe('');
  });
  it('un campo desconocido no es válido', () => {
    expect(validarCampo('rut', 'x')).not.toBe('');
  });
});

describe('telefonoCL y numeroCalle', () => {
  it('el teléfono queda siempre igual escrito', () => {
    expect(telefonoCL('955550101')).toBe('+56 9 5555 0101');
    expect(telefonoCL(' +56 9 5555-0101 ')).toBe('+56 9 5555 0101');
    expect(telefonoCL('5555 0101')).toBeNull();
    expect(telefonoCL(null)).toBeNull();
  });
  it('el número: dígitos tal cual y S/N siempre igual', () => {
    expect(numeroCalle(' 0123 ')).toBe('0123');
    expect(numeroCalle('s / n')).toBe('S/N');
    expect(numeroCalle('sn')).toBe('S/N');
    expect(numeroCalle('12-B')).toBeNull();
  });
});

describe('separarNumero', () => {
  it('si el autocompletar dejó el número pegado a la calle, lo separa', () => {
    expect(separarNumero('Avenida Ficticia 1234')).toEqual({ calle: 'Avenida Ficticia', numero: '1234' });
    expect(separarNumero('  Pasaje Uno 5 ')).toEqual({ calle: 'Pasaje Uno', numero: '5' });
  });
  it('sin un número al final (o si la calle es solo un número), nada', () => {
    expect(separarNumero('Calle Ficticia')).toBeNull();
    expect(separarNumero('Calle 10 Norte')).toBeNull();
    expect(separarNumero('1234')).toBeNull();
    expect(separarNumero('Ruta 5 1234567')).toBeNull();
  });
  // P1 (S105): una calle cuyo nombre termina en número, escrita a mano, no se parte: "Pasaje 7" no es "Pasaje" + 7.
  it('P1: lo escrito a mano no se parte, aunque termine en número', () => {
    for (const calle of ['Pasaje 7', 'Calle 2', 'Ruta 68', 'Avenida Ficticia 1234']) {
      expect(separarNumero(calle, { aMano: true }), calle).toBeNull();
    }
  });
  it('P1: lo que llegó por el autocompletar se sigue partiendo', () => {
    expect(separarNumero('Avenida Ficticia 1234', { aMano: false })).toEqual({ calle: 'Avenida Ficticia', numero: '1234' });
  });
});

describe('origenEscritura (P1)', () => {
  it('el autocompletar: un reemplazo del navegador, o un input sin tecla antes ni tipo', () => {
    expect(origenEscritura('insertReplacementText', true)).toBe('autocompletar');
    expect(origenEscritura('insertReplacementText', false)).toBe('autocompletar');
    expect(origenEscritura(undefined, false)).toBe('autocompletar');
    expect(origenEscritura('', false)).toBe('autocompletar');
  });
  it('a mano: con teclas, pegado, dictado o borrando', () => {
    expect(origenEscritura('insertText', true)).toBe('mano');
    expect(origenEscritura('insertText', false)).toBe('mano');        // dictado o el teclado del celular sin keydown
    expect(origenEscritura('insertFromPaste', false)).toBe('mano');
    expect(origenEscritura('deleteContentBackward', true)).toBe('mano');
    expect(origenEscritura(undefined, true)).toBe('mano');
  });
  // BUG-7 (S116): el corrector del navegador cambia una palabra con el mismo insertReplacementText que el
  // autocompletar ("Psaje 7" → "Pasaje 7") y la calle se partía en "Pasaje" y "7". Si alguien ya tecleó en el campo,
  // un reemplazo es el corrector: se queda como escrito a mano.
  it('BUG-7: escribir y después aceptar la corrección no lo vuelve autocompletar', () => {
    let escribio = false;
    const entra = (/** @type {string | undefined} */ tipo, /** @type {boolean} */ tecla) => {
      const o = origenEscritura(tipo, tecla, escribio);
      if (o === 'mano') escribio = true;
      return o;
    };
    expect(entra('insertText', true)).toBe('mano');                  // "Psaje 7", tecla por tecla
    expect(entra('insertReplacementText', false)).toBe('mano');      // el corrector: "Pasaje 7"
    expect(origenEscritura('insertReplacementText', false, true)).toBe('mano');
  });
  it('BUG-7: un input sin tipo y sin tecla no es el corrector: sobre lo escrito sigue siendo el autocompletar', () => {
    expect(origenEscritura(undefined, false, true)).toBe('autocompletar');
    expect(origenEscritura('', false, true)).toBe('autocompletar');
    expect(origenEscritura(undefined, true, true)).toBe('mano');
  });
  it('BUG-7: sin nada escrito antes en el campo, el reemplazo sigue siendo el autocompletar', () => {
    expect(origenEscritura('insertReplacementText', false, false)).toBe('autocompletar');
    expect(origenEscritura(undefined, false, false)).toBe('autocompletar');
  });
});

describe('validarEnvio', () => {
  it('limpio: recorta, normaliza y deja los opcionales vacíos en null', () => {
    const r = validarEnvio({ ...BUENOS, nombre: '  Persona Sintética  ', numero: 's/n', depto: ' ', referencia: '',
      telefono: '9 5555 0101' });
    expect(r.ok).toBe(true);
    expect(r.errores).toEqual({});
    expect(r.datos).toEqual({ ...BUENOS, numero: 'S/N', depto: null, referencia: null, telefono: '+56 9 5555 0101' });
  });
  it('junta los errores por campo, sin perder lo escrito', () => {
    const r = validarEnvio({ ...BUENOS, comuna: '08101', numero: '' });
    expect(r.ok).toBe(false);
    expect(Object.keys(r.errores)).toEqual(['comuna', 'numero']);
  });
  it('ignora llaves que no son del formulario', () => {
    const r = validarEnvio({ ...BUENOS, rut: '1-9', email: 'x' });
    expect(Object.keys(r.datos).sort()).toEqual([...CAMPOS_ENVIO].sort());
  });
  it('con variantes: una opción de cada una, de la lista', () => {
    const v = [...TALLA, { nombre: 'Color', opciones: ['Rojo', 'Azul'] }];
    const bien = validarEnvio({ ...BUENOS, variantes: { Talla: 'M', Color: 'Azul' } }, { variantes: v });
    expect(bien.ok).toBe(true);
    expect(bien.datos.variantes).toEqual({ Talla: 'M', Color: 'Azul' });
    const mal = validarEnvio({ ...BUENOS, variantes: { Talla: 'XXL' } }, { variantes: v });
    expect(mal.errores).toEqual({ variante_0: 'Elige una opción de «Talla».', variante_1: 'Elige una opción de «Color».' });
  });
  it('sin variantes en la campaña, no manda ninguna', () => {
    expect(validarEnvio({ ...BUENOS, variantes: { Talla: 'M' } }).datos).not.toHaveProperty('variantes');
  });
  it('si la campaña pide aprobación, la casilla es obligatoria', () => {
    const sin = validarEnvio({ ...BUENOS }, { aprobacion: true });
    expect(sin.errores.aprobacion).toMatch(/aprobación/);
    const con = validarEnvio({ ...BUENOS, aprobacion: true }, { aprobacion: true });
    expect(con.ok).toBe(true);
    expect(con.datos.aprobacion).toBe(true);
    expect(validarEnvio({ ...BUENOS, aprobacion: true }).datos).not.toHaveProperty('aprobacion');
  });
});

describe('resumenErrores', () => {
  it('dice cuántos datos revisar y cuáles', () => {
    expect(resumenErrores(['Comuna'])).toBe('Revisa 1 dato: Comuna.');
    expect(resumenErrores(['Comuna', 'Número', 'Teléfono'])).toBe('Revisa 3 datos: Comuna, Número y Teléfono.');
    expect(resumenErrores([])).toBe('');
  });
});

describe('lo que ve el equipo', () => {
  const fila = (o) => ({ id: 1, persona_id: 'p1', acepta: true, created_at: '2026-11-10T12:00:00Z', nombre: 'Persona Uno',
    direccion: 'Calle Ficticia', numero: '123', depto: null, comuna: 'Providencia', region: 'Metropolitana de Santiago',
    comuna_cut: '13123', telefono: '+56 9 5555 0101', referencia: null, variantes: null, acepta_aprobacion: null, ...o });
  it('direccionEnvio: calle, número y depto (una respuesta de antes trae todo en la dirección)', () => {
    expect(direccionEnvio(fila({ depto: 'Depto 4B' }))).toBe('Calle Ficticia 123, Depto 4B');
    expect(direccionEnvio(fila({ numero: null, direccion: 'Calle Antigua 9, depto 2' }))).toBe('Calle Antigua 9, depto 2');
    expect(direccionEnvio(null)).toBe('');
  });
  it('variantesRespuesta', () => {
    expect(variantesRespuesta({ Talla: 'M', Color: 'Rojo' })).toBe('Talla: M · Color: Rojo');
    expect(variantesRespuesta(null)).toBe('');
    expect(variantesRespuesta({ Talla: 3 })).toBe('');
  });
  it('ultimasAceptadas: la última respuesta de cada persona, si aceptó', () => {
    const r = ultimasAceptadas([
      fila({ id: 1, persona_id: 'a', created_at: '2026-11-10T12:00:00Z' }),
      fila({ id: 2, persona_id: 'a', acepta: false, created_at: '2026-11-11T12:00:00Z' }),
      fila({ id: 3, persona_id: 'b', created_at: '2026-11-10T12:00:00Z' }),
      fila({ id: 4, persona_id: 'b2', created_at: '2026-11-12T12:00:00Z' }),
      fila({ id: 5, persona_id: 'c', created_at: '2026-11-09T12:00:00Z' }),
    ], id => (id === 'b2' ? 'b' : id));
    expect(r.map(x => x.id)).toEqual([4, 5]);
  });
  it('filasEnvios: la cabecera y una fila por envío, sin el RUT ni el correo', () => {
    const filas = filasEnvios([fila({ variantes: { Talla: 'M' }, referencia: 'Portón verde' })], { usuarioDe: () => 'creadora_1' });
    expect(filas[0].map(c => c.value)).toEqual([...ENCABEZADO_ENVIOS]);
    expect(filas[1].map(c => c.value)).toEqual(['@creadora_1', 'Persona Uno', 'Calle Ficticia 123', 'Providencia',
      'Metropolitana de Santiago', '+56 9 5555 0101', 'Talla: M', 'Portón verde']);
    expect(ENCABEZADO_ENVIOS).toEqual(['Creador', 'Nombre', 'Dirección', 'Comuna', 'Región', 'Teléfono', 'Variante',
      'Referencia']);
  });
});

describe('venceFormulario', () => {
  const ahora = new Date('2026-11-05T15:00:00Z');
  it('vence al terminar el día de fin de la campaña (hora de Chile)', () => {
    const v = venceFormulario('2026-12-20', ahora);
    expect(v).toBe(new Date('2026-12-21T03:00:00Z').toISOString());
  });
  it('sin fecha de fin, o si ya pasó, 30 días', () => {
    const treinta = new Date(ahora.getTime() + 30 * 86400000).toISOString();
    expect(venceFormulario(null, ahora)).toBe(treinta);
    expect(venceFormulario('2026-10-01', ahora)).toBe(treinta);
    expect(venceFormulario('no-es-fecha', ahora)).toBe(treinta);
  });
  it('nunca más allá de lo que acepta la base (S64: 90 días)', () => {
    const v = venceFormulario('2029-01-01', ahora);
    expect(Date.parse(v) - ahora.getTime()).toBe(90 * 86400000);
  });
  // BUG-11 (S116): el sábado en que termina el horario de verano, a las 24:00 (UTC−3) Chile vuelve a las 23:00
  // (UTC−4). El enlace vencía al primer "23:00", una hora antes: un creador que lo abría a las 23:30 lo encontraba
  // vencido. Vence a la medianoche de Chile de ese día: 00:00 del domingo, UTC−4.
  it('BUG-11: el último día del horario de verano vence a la medianoche de Chile, no una hora antes', () => {
    const marzo = new Date('2026-03-20T15:00:00Z');
    expect(venceFormulario('2026-04-04', marzo)).toBe('2026-04-05T04:00:00.000Z');
    expect(venceFormulario('2027-04-03', new Date('2027-03-20T15:00:00Z'))).toBe('2027-04-04T04:00:00.000Z');
    // a las 23:30 (UTC−4), la segunda vez, el enlace sigue abierto
    expect(Date.parse(venceFormulario('2026-04-04', marzo))).toBeGreaterThan(Date.parse('2026-04-05T03:30:00Z'));
  });
  it('BUG-11: el sábado en que empieza el horario de verano vence a las 24:00 (UTC−4), como antes', () => {
    expect(venceFormulario('2026-09-05', new Date('2026-08-20T15:00:00Z'))).toBe('2026-09-06T04:00:00.000Z');
  });
});

describe('respuestaFormulario y textoRespuesta', () => {
  it('sin respuesta: null y sin texto', () => {
    expect(respuestaFormulario({})).toBeNull();
    expect(respuestaFormulario(null)).toBeNull();
    expect(respuestaFormulario({ formulario: { respuesta: 'quizas' } })).toBeNull();
    expect(textoRespuesta(null)).toBe('');
  });
  it('lee lo que dejó enviar_formulario en campana_creadores.extra', () => {
    const r = respuestaFormulario({ formulario: { respuesta: 'si', en: '2026-11-05T15:00:00Z' } });
    expect(r).toEqual({ acepta: true, en: '2026-11-05T15:00:00Z' });
    expect(textoRespuesta(r)).toBe('Respondió: acepta');
    expect(textoRespuesta(respuestaFormulario({ formulario: { respuesta: 'no' } }))).toBe('Respondió: no acepta');
  });
});

describe('motivoEnvio', () => {
  it('traduce la respuesta de enviar_formulario a lo que ve el creador', () => {
    expect(motivoEnvio({ ok: true })).toBe('ok');
    expect(motivoEnvio({ ok: false, motivo: 'enlace' })).toBe('enlace');
    expect(motivoEnvio({ ok: false, motivo: 'datos', campos: ['telefono'] })).toBe('datos');
    expect(motivoEnvio({ ok: false, motivo: 'consentimiento' })).toBe('consentimiento');
    expect(motivoEnvio(null)).toBe('error');
    expect(motivoEnvio({ ok: false, motivo: 'raro' })).toBe('error');
  });
});

describe('periodoTexto', () => {
  it('las fechas de la campaña en palabras', () => {
    expect(periodoTexto('2026-11-01', '2026-12-20')).toBe('Del 1 de noviembre al 20 de diciembre de 2026');
    expect(periodoTexto('2026-12-15', '2027-01-10')).toBe('Del 15 de diciembre de 2026 al 10 de enero de 2027');
    expect(periodoTexto('2026-11-01', null)).toBe('Desde el 1 de noviembre de 2026');
    expect(periodoTexto(null, '2026-12-20')).toBe('Hasta el 20 de diciembre de 2026');
    expect(periodoTexto(null, null)).toBe('');
    expect(periodoTexto('mal', 'peor')).toBe('');
  });
});

// S95: lo que muestra el diálogo "Formulario" de la campaña de una respuesta que acepta.
describe('datosEnvio', () => {
  const r = { acepta: true, nombre: 'Persona Uno', direccion: 'Calle Ficticia', numero: '123', depto: 'Depto 4B',
    comuna: 'Providencia', region: 'Metropolitana de Santiago', telefono: '+56 9 5555 0101', referencia: 'Portón verde',
    variantes: { Talla: 'M' }, nota: null, acepta_aprobacion: true };
  it('la dirección completa, con comuna y región, la variante y la referencia', () => {
    expect(datosEnvio(r)).toEqual([['Nombre', 'Persona Uno'], ['Dirección', 'Calle Ficticia 123, Depto 4B'],
      ['Comuna', 'Providencia, Metropolitana de Santiago'], ['Teléfono', '+56 9 5555 0101'],
      ['Referencia', 'Portón verde'], ['Variante', 'Talla: M']]);
  });
  it('una respuesta de antes de S95: sin región, con su nota', () => {
    expect(datosEnvio({ acepta: true, nombre: 'Persona Dos', direccion: 'Calle Antigua 9', comuna: 'Comuna Inventada',
      telefono: '+56 9 5555 0102', nota: 'Talla S' })).toEqual([['Nombre', 'Persona Dos'], ['Dirección', 'Calle Antigua 9'],
      ['Comuna', 'Comuna Inventada'], ['Teléfono', '+56 9 5555 0102'], ['Talla o nota', 'Talla S']]);
  });
  it('si no aceptó, nada', () => {
    expect(datosEnvio({ acepta: false })).toEqual([]);
    expect(datosEnvio(null)).toEqual([]);
  });
});
