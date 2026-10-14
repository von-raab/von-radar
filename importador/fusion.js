/* ===== FUSIÓN =====
   Equivalente de `normU0` y `fundirPersonas` del Radar (hoy en index.html; cuando S13 los mueva a
   `src/calculo/`, este archivo debe importarlos desde ahí en vez de repetirlos). La base tiene que
   quedar igual que lo que muestra la app: una persona por usuario, con todas sus cuentas. */

export const normU0 = s =>
  String(s ?? '').trim().toLowerCase().replace(/^@+/, '').replace(/\/+$/, '');

const EDADES0 = ['13-17', '18-24', '25-34', '35-44', '45-64', '65+'];
const TRAMO_LBL0 = { Nano: 'Nano-influencer', Micro: 'Micro-influencer',
                     Macro: 'Macro-influencer', Celebrity: 'Celebrity' };
export const corteTramo = s => s >= 1e6 ? 'Celebrity' : s >= 1e5 ? 'Macro' : s >= 1e4 ? 'Micro' : 'Nano';

/* Lefty entrega un MetaId distinto por red, así que alguien con Instagram y TikTok llega como dos
   plantillas separadas. Acá se juntan por usuario: los seguidores se suman y engagement, likes,
   comentarios y audiencia se ponderan por seguidores. Si una está medida y la otra es solo ficha,
   manda la medida: la ficha aporta contacto y seguidores, no métricas declaradas. */
export function fundirPersonas(g) {
  const or = [...g].sort((a, b) => ((a.sc ? 1 : 0) - (b.sc ? 1 : 0)) || ((b.seg || 0) - (a.seg || 0)));
  const base = or[0];
  const p = Object.assign({}, base);
  p.fundida = or.length;
  p.ids = or.map(x => x.id);

  const vistas = new Set(); p.cuentas = [];
  or.forEach(x => (x.cuentas || []).forEach(c => {
    const k = c.red + '|' + normU0(c.u);
    if (vistas.has(k)) return; vistas.add(k); p.cuentas.push(c);
  }));
  p.redes = [...new Set(p.cuentas.map(c => c.red))];
  p.seg = p.cuentas.reduce((a, c) => a + (c.seg || 0), 0) || null;
  p.tramo = corteTramo(p.seg || 0);
  p.tramo_lbl = (TRAMO_LBL0[p.tramo] || '').toUpperCase();

  const med = or.filter(x => !x.sc);
  const fu = med.length ? med : or;
  p.sc = med.length ? 0 : 1;
  p.er_decl = fu.every(x => x.er_decl) ? 1 : 0;

  const pond = campo => { let a = 0, w = 0;
    fu.forEach(x => { const v = x[campo], ww = x.seg || 0;
      if (v == null || !ww) return; a += v * ww; w += ww; });
    return w ? a / w : null; };
  ['er', 'likes', 'coms', 'score', 'muj'].forEach(c => { p[c] = pond(c); });
  p.er_dudoso = fu.some(x => x.er != null && x.er > 0.25) ? 1 : 0;

  const ed = [0, 0, 0, 0, 0, 0]; let we = 0;
  fu.forEach(x => { const a = x.edades, ww = x.seg || 0;
    if (!Array.isArray(a) || !ww || a.every(v => v == null)) return;
    we += ww; a.forEach((v, i) => ed[i] += (v || 0) * ww); });
  if (we) { p.edades = ed.map(v => v / we);
    p.edad_top = EDADES0[p.edades.indexOf(Math.max(...p.edades))]; }

  const mezcla = campo => { const m = new Map(); let w = 0;
    fu.forEach(x => { const arr = x[campo], ww = x.seg || 0;
      if (!Array.isArray(arr) || !arr.length || !ww) return; w += ww;
      arr.forEach(t => { if (!t) return; m.set(t[0], (m.get(t[0]) || 0) + (t[1] || 0) * ww); }); });
    return w ? [...m.entries()].map(([k, v]) => [k, v / w]).sort((a, b) => b[1] - a[1]).slice(0, 6) : []; };
  p.paises = mezcla('paises'); p.ciudades = mezcla('ciudades');

  p.posts_tot = or.reduce((a, x) => a + (x.posts_tot || 0), 0) || null;
  p.emv_hist = or.reduce((a, x) => a + (x.emv_hist || 0), 0) || null;
  ['activado', 'invitada', 'tiene_email', 'ficha_envio', 'tiene_agente'].forEach(k =>
    p[k] = or.reduce((a, x) => Math.max(a, x[k] || 0), 0));

  const hh = new Map();
  or.forEach(x => (x.hist || []).forEach(h => {
    const e = hh.get(h.c);
    if (!e) { hh.set(h.c, Object.assign({}, h, { redes: [...(h.redes || [])] })); return; }
    e.act = Math.max(e.act || 0, h.act || 0);
    e.pub = (e.pub || 0) + (h.pub || 0);
    e.imp = (e.imp || 0) + (h.imp || 0);
    e.emv = (e.emv || 0) + (h.emv || 0);
    (h.redes || []).forEach(r => { if (!e.redes.includes(r)) e.redes.push(r); });
  }));
  p.hist = [...hh.values()];
  p.n_camp = p.hist.filter(h => h.act).length;

  const mm = new Map();
  or.forEach(x => (x.marcas || []).forEach(b => {
    const e = mm.get(b.marca) || { marca: b.marca, piezas: 0, emv: 0, ultima: null };
    e.piezas += b.piezas || 0; e.emv += b.emv || 0;
    if (!e.ultima || (b.ultima || '') > e.ultima) e.ultima = b.ultima;
    mm.set(b.marca, e); }));
  p.marcas = [...mm.values()].sort((a, b) => (b.emv || 0) - (a.emv || 0));
  p.clientes = [...new Set(or.flatMap(x => x.clientes || []))];
  p.top_posts = or.flatMap(x => x.top_posts || [])
    .sort((a, b) => (b.impresiones || 0) - (a.impresiones || 0)).slice(0, 8);

  p.contacto = Object.assign({}, ...[...or].reverse().map(x => x.contacto || {}));
  ['nom', 'ini', 'comuna', 'fee', 'labels', 'd_seg', 'd_er'].forEach(k => {
    if (p[k] == null) { const h = or.find(x => x[k] != null); if (h) p[k] = h[k]; } });
  return p;
}

/* Misma agrupación que arma `P` en la app: por usuario normalizado, y las que no tienen usuario
   quedan solas. Una plantilla sola se devuelve tal cual, sin pasar por la fusión. */
export function agruparPersonas(personas) {
  const g = new Map(), orden = [];
  personas.forEach(p => {
    const k = normU0(p.u) || ('#' + p.id);
    if (!g.has(k)) { g.set(k, []); orden.push(k); }
    g.get(k).push(p);
  });
  return orden.map(k => { const gr = g.get(k); return gr.length === 1 ? gr[0] : fundirPersonas(gr); });
}
