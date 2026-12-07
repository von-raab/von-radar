import { describe, it, expect } from 'vitest';
import {
  DIVULGACION_DEF, DIAS_GRACIA_DEF, etiquetas, textoDe, divulgacionDe, diasGraciaDe, cuentasMarca, chequeoDe,
  validarCuentasMarca, textoCuentasMarca, validarDivulgacion,
  chipsChequeo, resumenCruce, textoResumenCruce, textoRevision,
} from './cruce.js';

describe('etiquetas', () => {
  it('lee el texto del export (con comas o espacios, con o sin # y @) y lo deja en minúsculas, sin repetir', () => {
    expect(etiquetas('#Sintetico #prueba #sintetico')).toEqual(['sintetico', 'prueba']);
    expect(etiquetas('marca, Otra Marca ,colab')).toEqual(['marca', 'otramarca', 'colab']);
    expect(etiquetas(['#Ad', 'ad', ''])).toEqual(['ad']);
  });
  it('las menciones quedan como las cuentas (sin @ ni / al final)', () => {
    expect(etiquetas('@Cuenta_Ficticia, @otra/', { menciones: true })).toEqual(['cuenta_ficticia', 'otra']);
  });
  it('sin nada, una lista vacía; con un tope, corta', () => {
    expect(etiquetas(null)).toEqual([]);
    expect(etiquetas(undefined)).toEqual([]);
    expect(etiquetas(Array.from({ length: 40 }, (_, i) => `h${i}`), { max: 30 })).toHaveLength(30);
  });
});

describe('textoDe (lo que el importador guarda de cada post: sin el caption)', () => {
  it('hashtags, menciones y si el caption declara la publicidad', () => {
    expect(textoDe({ hashtags: '#sintetico #prueba', menciones: '@cuenta_ficticia', caption: 'Texto inventado' }))
      .toEqual({ hashtags: ['sintetico', 'prueba'], menciones: ['cuenta_ficticia'], divulga: false });
    expect(textoDe({ hashtags: null, menciones: null, caption: 'Colaboración pagada con una marca' }))
      .toEqual({ hashtags: [], menciones: [], divulga: true });
    expect(textoDe({ caption: 'Esto es PUBLICIDAD' }).divulga).toBe(true);
  });
  it('nunca guarda el caption', () => {
    const t = textoDe({ hashtags: 'a', caption: 'Un texto que no se guarda' });
    expect(JSON.stringify(t)).not.toContain('no se guarda');
  });
  it('sin caption no se sabe si declaró la publicidad (null), y sin nada no hay texto', () => {
    expect(textoDe({ hashtags: 'a,b', menciones: null }).divulga).toBeNull();
    expect(textoDe({})).toBeNull();
    expect(textoDe({ hashtags: null, menciones: null, caption: '' })).toBeNull();
  });
  it('corta en 30 hashtags y 20 menciones', () => {
    const muchos = Array.from({ length: 50 }, (_, i) => `#h${i}`).join(' ');
    const t = textoDe({ hashtags: muchos, menciones: Array.from({ length: 50 }, (_, i) => `@m${i}`).join(' '), caption: 'x' });
    expect(t?.hashtags).toHaveLength(30);
    expect(t?.menciones).toHaveLength(20);
  });
});

describe('Ajustes del cruce', () => {
  it('por defecto: las palabras de la publicidad y un día de gracia', () => {
    expect(DIVULGACION_DEF).toEqual(['ad', 'publicidad', 'publi', 'colaboracion', 'colab', 'patrocinado', 'sponsored']);
    expect(DIAS_GRACIA_DEF).toBe(1);
    expect(divulgacionDe(null)).toEqual(DIVULGACION_DEF);
    expect(diasGraciaDe({})).toBe(1);
  });
  it('lo guardado manda, normalizado; lo inválido vuelve al valor por defecto', () => {
    expect(divulgacionDe({ divulgacion: ['#AD', 'Publi', 'ad'] })).toEqual(['ad', 'publi']);
    expect(divulgacionDe({ divulgacion: [] })).toEqual(DIVULGACION_DEF);
    expect(diasGraciaDe({ dias_gracia_post: 3 })).toBe(3);
    expect(diasGraciaDe({ dias_gracia_post: -1 })).toBe(1);
    expect(diasGraciaDe({ dias_gracia_post: 1.5 })).toBe(1);
  });
});

describe('cuentasMarca', () => {
  it('hasta 5 @usuario, normalizados y sin repetir', () => {
    expect(cuentasMarca('@MarcaFicticia, marcaficticia @otra_marca')).toEqual(['marcaficticia', 'otra_marca']);
    expect(cuentasMarca(['a', 'b', 'c', 'd', 'e', 'f'])).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(cuentasMarca('')).toEqual([]);
  });
});

describe('validarCuentasMarca (el campo del brief)', () => {
  it('acepta hasta 5 y las deja normalizadas', () => {
    expect(validarCuentasMarca(' @Marca_Ficticia, @otra ')).toEqual({ ok: true, cuentas: ['marca_ficticia', 'otra'] });
    expect(validarCuentasMarca('')).toEqual({ ok: true, cuentas: [] });
  });
  it('con más de 5, avisa y no guarda', () => {
    expect(validarCuentasMarca('a b c d e f')).toEqual({ ok: false, error: 'Hasta 5 cuentas de la marca: quita 1.' });
  });
  it('un link o algo que no es un usuario, avisa', () => {
    expect(validarCuentasMarca('https://instagram.com/marca').ok).toBe(false);
  });
  it('de vuelta al campo: "@a, @b"', () => {
    expect(textoCuentasMarca(['a', 'b'])).toBe('@a, @b');
    expect(textoCuentasMarca(undefined)).toBe('');
  });
});

describe('validarDivulgacion (Ajustes)', () => {
  it('lee la lista separada por comas, sin # y sin repetir', () => {
    expect(validarDivulgacion('#ad, Publi, ad')).toEqual({ ok: true, palabras: ['ad', 'publi'] });
  });
  it('vacía, avisa (sin palabras no se puede revisar)', () => {
    expect(validarDivulgacion(' , ')).toEqual({ ok: false, error: 'Escribe al menos una palabra, como ad.' });
  });
});

describe('chequeoDe', () => {
  const campana = { keywords: ['skin care', 'sintetico'], cuentas_marca: ['cuenta_ficticia'] };
  it('con todo: declara, usa el hashtag y menciona la marca', () => {
    const pieza = { texto: { hashtags: ['ad', 'skincare'], menciones: ['cuenta_ficticia'], divulga: false } };
    expect(chequeoDe(pieza, campana, null)).toEqual({ divulga: true, hashtag: true, mencion: true });
  });
  it('sin #ad, sin el hashtag ni la mención de la campaña', () => {
    const pieza = { texto: { hashtags: ['otra'], menciones: ['alguien'], divulga: false } };
    expect(chequeoDe(pieza, campana, null)).toEqual({ divulga: false, hashtag: false, mencion: false });
  });
  it('las palabras de Ajustes deciden qué hashtag declara la publicidad', () => {
    const pieza = { texto: { hashtags: ['publi'], menciones: [], divulga: false } };
    expect(chequeoDe(pieza, campana, { divulgacion: ['ad'] }).divulga).toBe(false);
    expect(chequeoDe(pieza, campana, null).divulga).toBe(true);
  });
  it('nunca falso por falta de datos: sin texto, sin keywords o sin cuentas de la marca, null', () => {
    expect(chequeoDe({}, campana, null)).toEqual({ divulga: null, hashtag: null, mencion: null });
    const pieza = { texto: { hashtags: ['x'], menciones: ['y'], divulga: null } };
    expect(chequeoDe(pieza, {}, null)).toEqual({ divulga: null, hashtag: null, mencion: null });
  });
  it('lee el texto también desde extra (la fila de la base)', () => {
    const fila = { extra: { texto: { hashtags: [], menciones: [], divulga: true } } };
    expect(chequeoDe(fila, campana, null)).toEqual({ divulga: true, hashtag: false, mencion: false });
  });
});

describe('chipsChequeo', () => {
  it('un chip por lo que falta, en texto', () => {
    expect(chipsChequeo({ divulga: false, hashtag: false, mencion: false })).toEqual(['Sin #ad', 'Sin hashtag', 'Sin mención']);
    expect(chipsChequeo({ divulga: true, hashtag: null, mencion: false })).toEqual(['Sin mención']);
    expect(chipsChequeo(null)).toEqual([]);
  });
});

describe('resumenCruce', () => {
  const hoy = '2026-11-17';
  const piezas = [
    { id: 1, campana_id: 'c1', extra: { chequeo: { divulga: false, hashtag: true, mencion: true } } },
    { id: 2, campana_id: 'c1', extra: { chequeo: { divulga: false, hashtag: false, mencion: null } } },
    { id: 3, campana_id: 'c1', extra: { origen: 'radar', chequeo: { divulga: true, hashtag: true, mencion: false } } },
    { id: 4, campana_id: 'otra', extra: { chequeo: { divulga: false } } },
  ];
  const plan = [
    { id: 10, campana_id: 'c1', estado: 'publicada', pieza_id: 1, fecha: '2026-11-01' },
    { id: 11, campana_id: 'c1', estado: 'publicada', pieza_id: 3, fecha: '2026-11-01' },
    { id: 12, campana_id: 'c1', estado: 'pendiente', pieza_id: null, fecha: '2026-11-10' },
    { id: 13, campana_id: 'c1', estado: 'pendiente', pieza_id: null, fecha: '2026-11-16' },
    { id: 14, campana_id: 'c1', estado: 'pendiente', pieza_id: null, fecha: null },
  ];
  it('cuenta lo que marcó el export, lo vencido sin post y lo que le falta a cada pieza', () => {
    const r = resumenCruce({ campanaId: 'c1', piezas, plan, cfg: null, hoy });
    expect(r).toEqual({ publicadas: 1, vencidas: 1, sinDivulgacion: 2, sinHashtag: 1, sinMencion: 1,
      ids: { publicadas: [1], vencidas: [12], sinDivulgacion: [1, 2], sinHashtag: [2], sinMencion: [3] } });
  });
  it('con el texto a mano, cuenta con el brief y los Ajustes de ahora (no con la revisión guardada)', () => {
    const conTexto = [{ id: 5, campana_id: 'c1', extra: { texto: { hashtags: ['ad'], menciones: ['otra'], divulga: false },
      chequeo: { divulga: false, hashtag: false, mencion: false } } }];
    const r = resumenCruce({ campanaId: 'c1', piezas: conTexto, plan: [], cfg: null, hoy,
      campana: { keywords: [], cuentas_marca: ['otra'] } });
    expect([r.sinDivulgacion, r.sinHashtag, r.sinMencion]).toEqual([0, 0, 0]);
  });
  it('los días de gracia corren la fecha', () => {
    expect(resumenCruce({ campanaId: 'c1', piezas, plan, cfg: { dias_gracia_post: 7 }, hoy }).vencidas).toBe(0);
    expect(resumenCruce({ campanaId: 'c1', piezas, plan, cfg: { dias_gracia_post: 0 }, hoy }).vencidas).toBe(2);
  });
  it('el texto: "El export del 12 nov marcó …", y nada si no hay nada que decir', () => {
    const r = resumenCruce({ campanaId: 'c1', piezas, plan, cfg: null, hoy });
    expect(textoResumenCruce(r, '2026-11-12')).toEqual([
      { grupo: 'publicadas', texto: 'El export del 12 nov marcó 1 pieza como publicada' },
      { grupo: 'vencidas', texto: '1 venció sin post' },
      { grupo: 'sinDivulgacion', texto: '2 sin #ad' },
      { grupo: 'sinHashtag', texto: '1 sin hashtag' },
      { grupo: 'sinMencion', texto: '1 sin mención' },
    ]);
    const vacio = resumenCruce({ campanaId: 'nada', piezas, plan, cfg: null, hoy });
    expect(textoResumenCruce(vacio, '2026-11-12')).toEqual([]);
  });
  it('sin publicadas, empieza por lo que sí hay y nombra el export igual', () => {
    const r = { publicadas: 0, vencidas: 3, sinDivulgacion: 0, sinHashtag: 0, sinMencion: 0, ids: {} };
    expect(textoResumenCruce(/** @type {any} */ (r), '2026-11-12'))
      .toEqual([{ grupo: 'vencidas', texto: 'Según el export del 12 nov, 3 vencieron sin post' }]);
  });
});

describe('textoRevision (lo que dice "Revisar publicaciones")', () => {
  it('nombra lo que asignó y lo que quedó publicado', () => {
    expect(textoRevision({ asignadas: 2, publicadas: 1, dudosas: 0 })).toBe('2 publicaciones asignadas a la campaña; 1 pieza quedó publicada.');
    expect(textoRevision({ asignadas: 1, publicadas: 0, dudosas: 1 }))
      .toBe('1 publicación asignada a la campaña; 1 calza con otra campaña también: asígnala a mano.');
    expect(textoRevision({ asignadas: 0, publicadas: 0, dudosas: 0 })).toBe('Revisadas: no hay publicaciones nuevas de esta campaña.');
  });
});
