// S76 / S82: los guardados de "Seguridad" (Ajustes) sin navegador. El DOM es de mentira: cada id es un nodo fijo que
// guarda lo que la vista le escribe; configGuardar contesta lo que diga h.r.
import { describe, test, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ nodos: new Map(), armado: false, r: { ok: true }, guardados: [], anotados: [], horas: [], seg: { exigir: false, horas: 8, dias: 30 } }));
const nodo = () => {
  const a = {};
  return { a, value: '', hidden: true, textContent: '', dataset: {}, disabled: false, innerHTML: '', oyentes: {},
    getAttribute: k => a[k] ?? null, setAttribute(k, v) { a[k] = String(v); }, removeAttribute(k) { delete a[k]; },
    focus() {}, addEventListener(t, f) { this.oyentes[t] = f; } };
};
// Hasta que la sección pinta su HTML en #cfgSeguridad, sus nodos no existen (así pintarSeguridad engancha una vez).
const $ = id => {
  if (!h.nodos.has(id) && (h.armado || id === 'cfgSeguridad')) h.nodos.set(id, nodo());
  return h.nodos.get(id) ?? null;
};
vi.mock('../ui/dom.js', async (original) => ({ ...(await original()), $ }));
vi.mock('../ui/avisos.js', () => ({ avisar: () => {} }));
vi.mock('../app/estado.js', () => ({ esAdmin: () => true,
  configGuardar: async (cambios, que) => { h.guardados.push({ cambios, que }); return h.r; } }));
vi.mock('../datos/seguridad.js', () => ({ seguridadActual: () => h.seg, anotarSeguridad: c => { h.anotados.push(c); } }));
vi.mock('../datos/codigo.js', () => ({ estadoCodigo: async () => ({ actual: 'aal2' }) }));
vi.mock('../sesion/inactividad.js', () => ({ cambiarHorasInactividad: n => { h.horas.push(n); } }));

const { pintarSeguridad } = await import('./seguridad.js');
vi.stubGlobal('document', { getElementById: $ });
const enviar = id => $(id).oyentes.submit({ preventDefault() {} });

beforeEach(() => {
  h.nodos.clear(); h.armado = false; h.r = { ok: true }; h.guardados.length = 0; h.anotados.length = 0; h.horas.length = 0;
  Object.defineProperty($('cfgSeguridad'), 'innerHTML', { set: () => { h.armado = true; } });
  pintarSeguridad();
});

describe('Seguridad: guardar', () => {
  test('las horas: guarda, anota, cambia el reloj y dice el resultado', async () => {
    $('cfgInactividad').value = '12';
    await enviar('segInactForm');
    expect(h.guardados).toEqual([{ cambios: { inactividad_horas: 12 }, que: 'la seguridad' }]);
    expect(h.anotados).toEqual([{ inactividad_horas: 12 }]);
    expect(h.horas).toEqual([12]);
    expect($('segMsg')).toMatchObject({ hidden: false, textContent: 'Listo: una sesión sin uso se cierra a las 12 horas.', dataset: { tipo: 'ok' } });
    expect($('segGuardar').disabled).toBe(false);
  });

  test('las horas que no se guardan: vuelve a los valores guardados y explica', async () => {
    h.r = { ok: false, error: { message: 'Sin conexión.' } };
    $('cfgInactividad').value = '12';
    await enviar('segInactForm');
    expect(h.anotados).toEqual([]);
    expect($('cfgInactividad').value).toBe('8');
    expect($('segMsg')).toMatchObject({ hidden: false, textContent: 'Sin conexión.', dataset: { tipo: 'error' } });
    expect($('segGuardar').disabled).toBe(false);
  });

  test('horas inválidas: marca el campo y no guarda', async () => {
    $('cfgInactividad').value = 'muchas';
    await enviar('segInactForm');
    expect(h.guardados).toEqual([]);
    expect($('cfgInactividad').a['aria-invalid']).toBe('true');
    expect($('segMsg').hidden).toBe(false);
  });

  test('los días: guarda y anota; si falla, el error genérico va en su propio mensaje', async () => {
    $('cfgSesionDias').value = '1';
    await enviar('segDiasForm');
    expect(h.anotados).toEqual([{ sesion_dias: 1 }]);
    expect($('segDiasMsg').textContent).toBe('Listo: una sesión mantenida pide la contraseña de nuevo después de 1 día.');
    h.r = { ok: false };
    $('cfgSesionDias').value = '7';
    await enviar('segDiasForm');
    expect($('segDiasMsg')).toMatchObject({ textContent: 'No se guardó. Vuelve a intentar.', dataset: { tipo: 'error' } });
    expect($('cfgSesionDias').value).toBe('30');
  });

  test('exigir el código: lo enciende, guarda y anota; si falla, el interruptor vuelve', async () => {
    await $('cfgExigirCodigo').oyentes.click();
    expect(h.anotados).toEqual([{ exigir_codigo_admins: true }]);
    expect($('cfgExigirCodigo').a['aria-checked']).toBe('true');
    h.r = { ok: false };
    $('cfgExigirCodigo').setAttribute('aria-checked', 'false');
    await $('cfgExigirCodigo').oyentes.click();
    expect($('cfgExigirCodigo').a['aria-checked']).toBe('false');
    expect($('segMsg').textContent).toBe('No se guardó. Vuelve a intentar.');
    expect($('cfgExigirCodigo').disabled).toBe(false);
  });
});
