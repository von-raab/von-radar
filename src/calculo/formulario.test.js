// S55 · Lógica pura del formulario para creadores. Todos los datos son sintéticos.
import { describe, it, expect } from 'vitest';
import {
  LIMITES, CAMPOS_ENVIO, validarCampo, validarEnvio, venceFormulario, respuestaFormulario, textoRespuesta,
  motivoEnvio, periodoTexto,
} from './formulario.js';

const BUENOS = Object.freeze({
  nombre: 'Persona Sintética', direccion: 'Calle Ficticia 123, depto 4', comuna: 'Comuna Inventada',
  telefono: '+56 9 5555 0101', nota: 'Talla M',
});

describe('validarCampo', () => {
  it('acepta los datos sintéticos buenos', () => {
    for (const c of CAMPOS_ENVIO) expect(validarCampo(c, BUENOS[c]), c).toBe('');
  });
  it('pide los obligatorios y deja la nota opcional', () => {
    expect(validarCampo('nombre', '   ')).toMatch(/nombre/i);
    expect(validarCampo('direccion', '')).toMatch(/dirección/i);
    expect(validarCampo('comuna', undefined)).toMatch(/comuna/i);
    expect(validarCampo('telefono', '')).toMatch(/teléfono/i);
    expect(validarCampo('nota', '')).toBe('');
  });
  it('rechaza lo que pasa del largo máximo de cada campo', () => {
    for (const c of CAMPOS_ENVIO) {
      expect(validarCampo(c, 'a'.repeat(LIMITES[c].max + 1)), c).toMatch(/máximo/i);
    }
  });
  it('rechaza lo demasiado corto', () => {
    expect(validarCampo('nombre', 'A')).not.toBe('');
    expect(validarCampo('direccion', 'Ca 1')).not.toBe('');
  });
  it('el teléfono: dígitos, espacios, +, guiones y paréntesis; entre 8 y 15 dígitos', () => {
    expect(validarCampo('telefono', '5555-0101')).toBe('');
    expect(validarCampo('telefono', '(2) 5555 0101')).toBe('');
    expect(validarCampo('telefono', 'llámame')).not.toBe('');
    expect(validarCampo('telefono', '555 0101')).not.toBe('');          // 7 dígitos
    expect(validarCampo('telefono', '+1234567890123456')).not.toBe(''); // 16 dígitos
  });
  it('rechaza caracteres de control (la nota sí admite saltos de línea)', () => {
    expect(validarCampo('nombre', 'Persona\u0000Uno')).not.toBe('');
    expect(validarCampo('comuna', 'Comuna\nOtra')).not.toBe('');
    expect(validarCampo('nota', 'Talla M\nZapatos 40')).toBe('');
  });
  it('un campo desconocido no es válido', () => {
    expect(validarCampo('rut', 'x')).not.toBe('');
  });
});

describe('validarEnvio', () => {
  it('limpio: recorta espacios y deja la nota vacía en null', () => {
    const r = validarEnvio({ ...BUENOS, nombre: '  Persona Sintética  ', nota: '  ' });
    expect(r.ok).toBe(true);
    expect(r.errores).toEqual({});
    expect(r.datos).toEqual({ ...BUENOS, nota: null });
  });
  it('junta los errores por campo, sin perder lo escrito', () => {
    const r = validarEnvio({ ...BUENOS, comuna: '', telefono: 'x' });
    expect(r.ok).toBe(false);
    expect(Object.keys(r.errores).sort()).toEqual(['comuna', 'telefono']);
  });
  it('ignora llaves que no son del formulario', () => {
    const r = validarEnvio({ ...BUENOS, rut: '1-9', email: 'x' });
    expect(Object.keys(r.datos).sort()).toEqual([...CAMPOS_ENVIO].sort());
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
  it('nunca más allá de lo que acepta la base (365 días)', () => {
    const v = venceFormulario('2029-01-01', ahora);
    expect(Date.parse(v) - ahora.getTime()).toBeLessThanOrEqual(365 * 86400000);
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
