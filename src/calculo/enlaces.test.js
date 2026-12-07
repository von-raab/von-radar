// S53 · Enlaces públicos: la ruta /p/<tipo>/<token>, el link que se comparte y el estado que ve quien lo abre.
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import {
  RUTA_DE_TIPO, leerRutaPublica, urlEnlace, estadoPublico, venceTexto, esTokenValido, filasEnlaces,
  puedeGestionarEnlace, notaEnlaceAjeno,
  confirmarRevocar, DIAS_ENLACE, DIAS_POR_DEFECTO, MAX_USOS_REPORTE, pedidoEnlace, codigoError,
} from './enlaces.js';

// venceTexto cuenta días de calendario en la hora local: las fechas de este archivo se leen en hora de Chile, la de
// quien usa el Radar (y no la de la máquina que corre los tests).
const TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Santiago'; });
afterAll(() => { if (TZ === undefined) delete process.env.TZ; else process.env.TZ = TZ; });

// Un token sintético con la forma real: 32 bytes en base64url = 43 caracteres.
const TOKEN = 'A'.repeat(21) + '-_' + 'z9'.repeat(10);

describe('esTokenValido', () => {
  test('acepta 43 caracteres base64url, nada más', () => {
    expect(TOKEN).toHaveLength(43);
    expect(esTokenValido(TOKEN)).toBe(true);
    expect(esTokenValido(TOKEN.slice(1))).toBe(false);
    expect(esTokenValido(TOKEN + 'A')).toBe(false);
    expect(esTokenValido(TOKEN.slice(1) + '=')).toBe(false);
    expect(esTokenValido(TOKEN.slice(1) + '+')).toBe(false);
    expect(esTokenValido('')).toBe(false);
    expect(esTokenValido(null)).toBe(false);
  });
});

describe('leerRutaPublica', () => {
  test('lee el tipo de la base y el token de /p/<ruta>/<token>', () => {
    expect(leerRutaPublica(`/p/lista/${TOKEN}`)).toEqual({ tipo: 'lista', token: TOKEN });
    expect(leerRutaPublica(`/p/form/${TOKEN}`)).toEqual({ tipo: 'formulario', token: TOKEN });
    expect(leerRutaPublica(`/p/reporte/${TOKEN}/`)).toEqual({ tipo: 'reporte', token: TOKEN });
  });
  test('una ruta rara, un tipo que no existe o un token mal formado no es enlace', () => {
    expect(leerRutaPublica('/')).toBeNull();
    expect(leerRutaPublica('/p/lista')).toBeNull();
    expect(leerRutaPublica(`/p/otra/${TOKEN}`)).toBeNull();
    expect(leerRutaPublica(`/p/formulario/${TOKEN}`)).toBeNull();
    expect(leerRutaPublica('/p/lista/corto')).toBeNull();
    expect(leerRutaPublica(`/x/lista/${TOKEN}`)).toBeNull();
    expect(leerRutaPublica(`/p/lista/${TOKEN}/mas`)).toBeNull();
  });
});

describe('urlEnlace', () => {
  test('arma el link que se comparte, con la ruta corta de cada tipo', () => {
    expect(urlEnlace('https://von-radar.vercel.app', 'lista', TOKEN)).toBe(`https://von-radar.vercel.app/p/lista/${TOKEN}`);
    expect(urlEnlace('http://127.0.0.1:4173/', 'formulario', TOKEN)).toBe(`http://127.0.0.1:4173/p/form/${TOKEN}`);
    expect(urlEnlace('https://x.example', 'reporte', TOKEN)).toBe(`https://x.example/p/reporte/${TOKEN}`);
  });
  test('ida y vuelta con leerRutaPublica para cada tipo', () => {
    for (const tipo of Object.keys(RUTA_DE_TIPO)) {
      expect(leerRutaPublica(new URL(urlEnlace('https://x.example', tipo, TOKEN)).pathname)).toEqual({ tipo, token: TOKEN });
    }
  });
  test('S97: la revisión del cliente es /p/revision/<token>', () => {
    expect(RUTA_DE_TIPO).toHaveProperty('revision');
    expect(urlEnlace('https://x.example', 'revision', TOKEN)).toBe(`https://x.example/p/revision/${TOKEN}`);
    expect(leerRutaPublica(`/p/revision/${TOKEN}`)).toEqual({ tipo: 'revision', token: TOKEN });
    expect(confirmarRevocar('revision').consecuencia).toBe('El cliente ya no podrá abrirlo; no se puede deshacer.');
  });
  test('un tipo desconocido no arma link', () => {
    expect(() => urlEnlace('https://x.example', 'otro', TOKEN)).toThrow();
  });
});

describe('estadoPublico', () => {
  test('válido: lo que responde la RPC', () => {
    expect(estadoPublico({ tipo: 'lista', valido: true, vence: '2026-12-05T12:00:00Z', motivo: null }))
      .toEqual({ estado: 'valido', tipo: 'lista', vence: '2026-12-05T12:00:00Z' });
  });
  test('vencido, revocado y agotado tienen su estado; lo demás es no válido', () => {
    expect(estadoPublico({ valido: false, motivo: 'vencido' }).estado).toBe('vencido');
    expect(estadoPublico({ valido: false, motivo: 'revocado' }).estado).toBe('revocado');
    expect(estadoPublico({ valido: false, motivo: 'agotado' }).estado).toBe('agotado');
    expect(estadoPublico({ valido: false, motivo: 'no_existe' }).estado).toBe('no_valido');
    expect(estadoPublico({ valido: false, motivo: 'raro' }).estado).toBe('no_valido');
    expect(estadoPublico(null).estado).toBe('no_valido');
    expect(estadoPublico(undefined).estado).toBe('no_valido');
  });
  test('un "valido" que no es true no cuenta', () => {
    expect(estadoPublico({ tipo: 'lista', valido: 'true', motivo: null }).estado).toBe('no_valido');
  });
});

describe('venceTexto', () => {
  const AHORA = new Date('2026-11-05T12:00:00Z');
  test('dice cuánto falta, en días', () => {
    expect(venceTexto('2026-12-05T12:00:00Z', AHORA)).toBe('Vence en 30 días');
    expect(venceTexto('2026-11-06T12:00:00Z', AHORA)).toBe('Vence mañana');
    expect(venceTexto('2026-11-05T18:00:00Z', AHORA)).toBe('Vence hoy');
  });
  test('un enlace recién creado dice 30 días, aunque hayan pasado unos segundos', () => {
    expect(venceTexto('2026-12-05T11:59:57Z', AHORA)).toBe('Vence en 30 días');
    expect(venceTexto('2026-11-06T11:59:00Z', AHORA)).toBe('Vence mañana');
  });
  test('vencido, revocado o sin fecha', () => {
    expect(venceTexto('2026-11-01T12:00:00Z', AHORA)).toBe('Venció');
    expect(venceTexto('2026-12-05T12:00:00Z', AHORA, { revocado: true })).toBe('Desactivado');
    expect(venceTexto(null, AHORA)).toBe('');
    expect(venceTexto('no es fecha', AHORA)).toBe('');
  });

  // Días de calendario en la hora de quien mira, no bloques de 24 horas redondeados: "mañana" es el día siguiente.
  describe('en Chile', () => {
    // el formulario de una campaña que termina el 20 vence a las 00:00 del 21 (hora de Chile, UTC-3 en noviembre)
    const FIN_DEL_20 = '2026-11-21T03:00:00Z';

    test('el día que vence dice "Vence hoy", también en la mañana', () => {
      expect(venceTexto(FIN_DEL_20, new Date('2026-11-20T13:00:00Z'))).toBe('Vence hoy');      // 10:00 del 20
      expect(venceTexto(FIN_DEL_20, new Date('2026-11-20T16:00:00Z'))).toBe('Vence hoy');      // 13:00 del 20
      expect(venceTexto(FIN_DEL_20, new Date('2026-11-21T02:59:00Z'))).toBe('Vence hoy');      // 23:59 del 20
    });
    test('el día anterior dice "Vence mañana", no "en 2 días"', () => {
      expect(venceTexto(FIN_DEL_20, new Date('2026-11-19T13:00:00Z'))).toBe('Vence mañana');   // 10:00 del 19
      expect(venceTexto(FIN_DEL_20, new Date('2026-11-18T13:00:00Z'))).toBe('Vence en 2 días');
    });
    test('una lista creada a las 22:00 dice "Vence hoy" la mañana del día en que vence', () => {
      const vence = '2026-11-14T01:00:00Z';                                                    // 22:00 del 13
      expect(venceTexto(vence, new Date('2026-11-13T12:00:00Z'))).toBe('Vence hoy');           // 09:00 del 13
      expect(venceTexto(vence, new Date('2026-11-12T12:00:00Z'))).toBe('Vence mañana');
    });
    test('recién creado con 30 días sigue diciendo 30, a cualquier hora', () => {
      const creado = new Date('2026-11-06T01:30:00Z');                                         // 22:30 del 5
      const vence = new Date(creado.getTime() + 30 * 86400000 - 3000).toISOString();
      expect(venceTexto(vence, creado)).toBe('Vence en 30 días');
      expect(venceTexto('2026-12-05T11:59:57Z', new Date('2026-11-05T12:00:00Z'))).toBe('Vence en 30 días');
    });
  });
});

describe('filasEnlaces', () => {
  const AHORA = new Date('2026-11-05T12:00:00Z');
  const e = (id, extra = {}) => ({ id, expira_en: '2026-12-05T12:00:00Z', revocado_en: null, usos: 0, max_usos: null,
    created_at: '2026-11-05T11:00:00Z', ...extra });
  test('activos primero, cada uno con su vencimiento; los demás dicen por qué no sirven', () => {
    const filas = filasEnlaces([
      e(1, { revocado_en: '2026-11-05T11:30:00Z' }),
      e(2),
      e(3, { expira_en: '2026-11-01T12:00:00Z', created_at: '2026-10-20T12:00:00Z' }),
      e(4, { usos: 3, max_usos: 3 }),
      e(5, { expira_en: '2026-11-06T12:00:00Z' }),
    ], AHORA);
    expect(filas.map(f => [f.id, f.activo, f.estado])).toEqual([
      [2, true, 'Vence en 30 días'], [5, true, 'Vence mañana'],
      [1, false, 'Desactivado'], [3, false, 'Venció'], [4, false, 'Ya se usó'],
    ]);
  });
  test('sin enlaces, lista vacía', () => {
    expect(filasEnlaces([], AHORA)).toEqual([]);
    expect(filasEnlaces(null, AHORA)).toEqual([]);
  });
});

// 2026-11-18: la base deja renovar y revocar un enlace solo a quien lo creó o a un admin (renovar_enlace y la RLS de
// enlaces_publicos). Desde S81 el responsable de una propuesta no suele ser quien creó su enlace: la UI no le ofrece
// lo que la base le rechazaría y le dice quién puede.
describe('puedeGestionarEnlace', () => {
  const yo = { rol: 'equipo', id: 'u-yo' };
  test('quien lo creó, sí; otra persona del equipo, no; un admin, siempre', () => {
    expect(puedeGestionarEnlace({ creadoPor: 'u-yo' }, yo)).toBe(true);
    expect(puedeGestionarEnlace({ creadoPor: 'u-otra' }, yo)).toBe(false);
    expect(puedeGestionarEnlace({ creadoPor: 'u-otra' }, { rol: 'admin', id: 'u-yo' })).toBe(true);
  });
  test('sin creador (la cuenta ya no está), solo un admin', () => {
    expect(puedeGestionarEnlace({ creadoPor: null }, yo)).toBe(false);
    expect(puedeGestionarEnlace({ creadoPor: null }, { rol: 'admin', id: 'u-yo' })).toBe(true);
  });
  test('sin saber quién entró, se ofrecen y decide la base (sus avisos de permiso quedan de respaldo)', () => {
    expect(puedeGestionarEnlace({ creadoPor: 'u-otra' }, null)).toBe(true);
    expect(puedeGestionarEnlace({ creadoPor: 'u-otra' }, { rol: 'equipo' })).toBe(true);
  });
  test('filasEnlaces trae quién creó cada uno', () => {
    const filas = filasEnlaces([{ id: 1, expira_en: '2026-12-05T12:00:00Z', revocado_en: null, usos: 0, max_usos: null,
      created_at: '2026-11-05T11:00:00Z', created_by: 'u-otra' }, { id: 2, expira_en: '2026-12-05T12:00:00Z',
      revocado_en: null, usos: 0, max_usos: null, created_at: '2026-11-05T11:00:00Z' }], new Date('2026-11-05T12:00:00Z'));
    expect(filas.map(f => f.creadoPor)).toEqual(['u-otra', null]);
  });
});

describe('notaEnlaceAjeno', () => {
  test('con el nombre de quien lo creó, si se sabe', () => {
    expect(notaEnlaceAjeno('Ana', true)).toBe('Lo creó Ana: solo Ana o un admin puede renovarlo o desactivarlo.');
    expect(notaEnlaceAjeno('Ana', false)).toBe('Lo creó Ana: solo Ana o un admin puede desactivarlo.');
  });
  test('sin nombre (o en blanco), otra persona del equipo', () => {
    expect(notaEnlaceAjeno(null, true)).toBe('Lo creó otra persona del equipo: solo ella o un admin puede renovarlo o desactivarlo.');
    expect(notaEnlaceAjeno('  ', false)).toBe('Lo creó otra persona del equipo: solo ella o un admin puede desactivarlo.');
  });
});

// S66 (U20): desactivar un enlace no tiene vuelta atrás. El segundo toque dice qué hace y la consecuencia, con quién
// deja de poder abrirlo según el tipo.
describe('confirmarRevocar', () => {
  test('el botón dice la acción y la consecuencia nombra a quien lo recibió', () => {
    expect(confirmarRevocar('lista')).toEqual({
      boton: 'Sí, desactivar el enlace',
      consecuencia: 'El cliente ya no podrá abrirlo; no se puede deshacer.',
    });
    expect(confirmarRevocar('reporte').consecuencia).toBe('El cliente ya no podrá abrirlo; no se puede deshacer.');
    expect(confirmarRevocar('formulario').consecuencia).toBe('El creador ya no podrá abrirlo; no se puede deshacer.');
  });
  test('un tipo desconocido no deja la frase a medias', () => {
    expect(confirmarRevocar('otro').consecuencia).toBe('Quien lo tenga ya no podrá abrirlo; no se puede deshacer.');
  });
});

// S77: enlaces más cortos por defecto. Lista y reporte vencen a los 14 días (se puede elegir 7, 14, 30 o 90); el
// reporte nace con 200 usos; el formulario sigue con la fecha de la campaña.
describe('pedidoEnlace', () => {
  const AHORA = new Date('2026-11-10T12:00:00Z');
  test('las opciones del selector y el valor por defecto', () => {
    expect(DIAS_ENLACE).toEqual([7, 14, 30, 90]);
    expect(DIAS_POR_DEFECTO).toBe(14);
    expect(MAX_USOS_REPORTE).toBe(200);
  });
  test('lista: vence a los días elegidos, sin tope de usos', () => {
    expect(pedidoEnlace({ tipo: 'lista', propuestaId: 7 }, 7, AHORA))
      .toEqual({ tipo: 'lista', propuestaId: 7, expiraEn: '2026-11-17T12:00:00.000Z' });
    expect(pedidoEnlace({ tipo: 'lista', propuestaId: 7 }, 90, AHORA).expiraEn).toBe('2027-02-08T12:00:00.000Z');
  });
  test('reporte: los días elegidos y 200 usos', () => {
    expect(pedidoEnlace({ tipo: 'reporte', campanaId: 'c1' }, 30, AHORA))
      .toEqual({ tipo: 'reporte', campanaId: 'c1', expiraEn: '2026-12-10T12:00:00.000Z', maxUsos: 200 });
  });
  test('sin días o con días que no están en el selector: 14', () => {
    expect(pedidoEnlace({ tipo: 'lista', propuestaId: 7 }, undefined, AHORA).expiraEn).toBe('2026-11-24T12:00:00.000Z');
    expect(pedidoEnlace({ tipo: 'lista', propuestaId: 7 }, 365, AHORA).expiraEn).toBe('2026-11-24T12:00:00.000Z');
    expect(pedidoEnlace({ tipo: 'reporte', campanaId: 'c1' }, '30', AHORA).expiraEn).toBe('2026-12-10T12:00:00.000Z');
  });
  test('el formulario no cambia: su fecha (la de la campaña) y sus usos', () => {
    const r = { tipo: 'formulario', campanaId: 'c1', personaId: 'p1', expiraEn: '2026-12-01T03:00:00.000Z', maxUsos: 3 };
    expect(pedidoEnlace(r, 7, AHORA)).toEqual(r);
  });
  test('un reporte con otro tope lo conserva', () => {
    expect(pedidoEnlace({ tipo: 'reporte', campanaId: 'c1', maxUsos: 50 }, 14, AHORA).maxUsos).toBe(50);
  });
});

// S77: "Vence pronto": un enlace activo al que le quedan menos de 3 días.
describe('filasEnlaces · vence pronto', () => {
  const AHORA = new Date('2026-11-10T12:00:00Z');
  const e = (id, expira, extra = {}) => ({ id, expira_en: expira, revocado_en: null, usos: 0, max_usos: null,
    created_at: '2026-11-01T12:00:00Z', ...extra });
  test('activos con menos de 3 días: pronto; con 3 o más, no', () => {
    const filas = filasEnlaces([
      e(1, '2026-11-13T11:59:00Z'),
      e(2, '2026-11-13T12:00:00Z'),
      e(3, '2026-11-10T18:00:00Z'),
      e(4, '2026-11-24T12:00:00Z'),
    ], AHORA);
    expect(filas.map(f => [f.id, f.pronto])).toEqual([[1, true], [2, false], [3, true], [4, false]]);
  });
  test('los que ya no sirven nunca están "pronto"', () => {
    const filas = filasEnlaces([
      e(1, '2026-11-11T12:00:00Z', { revocado_en: '2026-11-09T12:00:00Z' }),
      e(2, '2026-11-09T12:00:00Z'),
      e(3, '2026-11-11T12:00:00Z', { usos: 200, max_usos: 200 }),
    ], AHORA);
    expect(filas.map(f => f.pronto)).toEqual([false, false, false]);
  });
  test('el formulario nunca está "pronto": vence con la campaña y no se renueva', () => {
    const filas = filasEnlaces([
      e(1, '2026-11-11T12:00:00Z', { tipo: 'formulario', max_usos: 3 }),
      e(2, '2026-11-11T12:00:00Z', { tipo: 'lista' }),
      e(3, '2026-11-11T12:00:00Z', { tipo: 'reporte', max_usos: 200 }),
    ], AHORA);
    expect(filas.map(f => [f.id, f.activo, f.pronto])).toEqual([[1, true, false], [2, true, true], [3, true, true]]);
  });
});

// S77: el código que lanza una RPC pública (raise exception '<código>'), sin el resto del mensaje técnico.
describe('codigoError', () => {
  test('reconoce los códigos de las RPC públicas', () => {
    for (const c of ['demasiadas_respuestas', 'enlace_no_valido', 'lista_no_disponible', 'lista_confirmada', 'persona_ajena']) {
      expect(codigoError({ message: c })).toBe(c);
    }
  });
  test('S97: también los de la revisión del cliente', () => {
    for (const c of ['revision_no_disponible', 'decision_no_valida', 'falta_comentario', 'comentario_largo', 'pieza_ajena',
      'pieza_no_por_revisar']) {
      expect(codigoError({ message: c })).toBe(c);
    }
  });
  test('S111: borrador_cambio (el equipo cambió el link con la página del cliente abierta)', () => {
    // sin él, la página decía "No se guardó · Reintentar" y Reintentar volvía a mandar el link viejo
    expect(codigoError({ message: 'borrador_cambio' })).toBe('borrador_cambio');
  });
  test('cualquier otro mensaje, o nada, es null', () => {
    expect(codigoError({ message: 'permission denied for table x' })).toBeNull();
    expect(codigoError({})).toBeNull();
    expect(codigoError(null)).toBeNull();
  });
});
