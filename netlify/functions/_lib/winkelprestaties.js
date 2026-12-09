// ============================================================
// v0.61.0 Winkelprestaties: alle data per winkel naast elkaar + signalen + verbandenmonitor
//   Bronnen (alleen lezen):
//     Academy  hr_winkelprestaties(p_sleutel, p_maanden)  -> mystery guest (per bezoek), Google, Uber, Thuisbezorgd,
//              winkelcheck, % trainingen afgerond (supabase/academy/hr_winkelprestaties.sql, sleutel ACADEMY_HR_SLEUTEL)
//     SLA      hr_winkel_maand(p_maanden)                  -> omzet, loonkosten, uren, verzuim, uitgevallen uren
//              (supabase/sla/hr_winkel_maand.sql, OMZET_SUPABASE_URL/OMZET_SUPABASE_KEY, zelfde koppeling als de fooi)
//   bereken(acad, sla, opt)  puur rekenwerk (getest in tests/winkelprestaties.test.js)
//   laad(maanden, ververs)   haalt beide bronnen op (30 min cache) en roept bereken aan
//   taken(res)               rode/oranje winkelsignalen voor de takenlijst
//
//   KPI's: laatste 3 AFGESLOTEN maanden (de lopende maand telt niet mee), vergeleken met het SLA-totaal.
//   Signalen: per winkel, met cijfers in de tekst; "Meerdere signalen tegelijk" bij 2+ domeinen.
//   Verbandenmonitor: per paar (bv. training ↔ mystery guest) de samenhang BINNEN winkels (maand t.o.v. het eigen
//   gemiddelde) met een permutatietoets. Bevestigd = 3 afgesloten maanden op rij p < 0,05 met hetzelfde teken.
//   Pas dan gebruikt het systeem het verband om per winkel iets te zeggen. Samenhang, geen oorzaak.
// ============================================================
const C = require('./config');

const CACHE_MIN = 30;
const MIN_BEZOEKEN = 2;          // MG-gemiddelde over 3 mnd pas beoordelen vanaf 2 bezoeken
const VERBAND_MIN_N = 20;        // winkel-maanden
const VERBAND_MIN_WINKELS = 6;
const VERBAND_PERMS = 999;
const P_BEVESTIGD = 0.05, P_OPKOMEND = 0.10;

// kpi: richting 'hoog' = hoger is beter. grens: [oranje, rood] als afstand t.o.v. SLA (abs = punten, rel = factor)
const KPIS = [
  { key: 'mg', label: 'Mystery guest', kort: 'MG', eenheid: '', dec: 1, richting: 'hoog', domein: 'gast', grens: { abs: [0.3, 0.7] }, uitleg: 'Gemiddelde van alle bezoeken in de laatste 3 afgesloten maanden (norm bonus ≥ 8,5)' },
  { key: 'gg', label: 'Google-reviews', kort: 'Google', eenheid: '', dec: 1, richting: 'hoog', domein: 'gast', grens: { abs: [0.3, 0.6] }, uitleg: 'Gemiddelde Google-score per maand, laatste 3 afgesloten maanden (maanden zonder reviews tellen niet)' },
  { key: 'wc', label: 'Winkelcheck', kort: 'Winkelcheck', eenheid: '%', dec: 0, richting: 'hoog', domein: 'kwaliteit', grens: { abs: [3, 8] }, uitleg: 'Gemiddelde score maandelijkse winkelcheck (Academy), laatste 3 afgesloten maanden' },
  { key: 'tr', label: 'Trainingen afgerond', kort: 'Training', eenheid: '%', dec: 0, richting: 'hoog', domein: 'training', grens: { abs: [8, 15] }, uitleg: 'Nu: % verplichte trainingen afgerond (Academy, zelfde berekening als Kas)' },
  { key: 'lk', label: 'Loonkosten', kort: 'Loonk. %', eenheid: '%', dec: 1, richting: 'laag', domein: 'kosten', grens: { abs: [2, 5] }, uitleg: 'Loonkosten incl. werkgeverslasten ÷ netto omzet, laatste 3 afgesloten maanden (Shiftbase-uren; ziekte zit hier niet in)' },
  { key: 'ou', label: 'Omzet per gewerkt uur', kort: 'Omzet/uur', eenheid: '€', dec: 0, richting: 'hoog', domein: 'kosten', grens: { rel: [0.93, 0.85] }, uitleg: 'Netto omzet ÷ gewerkte uren, laatste 3 afgesloten maanden' },
  { key: 'zr', label: 'Ziekmeldingen per 1.000 uur', kort: 'Ziek/1000u', eenheid: '', dec: 1, richting: 'laag', domein: 'team', grens: { rel: [1.3, 1.8] }, uitleg: 'Nieuwe ziekmeldingen ÷ gewerkte uren × 1.000, laatste 3 afgesloten maanden (langdurig verzuim telt één keer)' },
  { key: 'ue', label: 'Uitgevallen uren door ziekte', kort: 'Uitval €', eenheid: '€', dec: 0, richting: 'laag', domein: 'team', grens: { rel: [1.5, 2.5], minWaarde: 500 }, uitleg: 'Geroosterde uren die door ziekte uitvielen × loonkosten per uur van de winkel, laatste 3 afgesloten maanden (schatting loondoorbetaling, zonder vervanging)' }
];
const DOMEIN = { gast: 'gast', kwaliteit: 'kwaliteit', training: 'training', kosten: 'kosten', team: 'team' };

// paren voor de verbandenmonitor: x verklaart (mogelijk) y. Afgeleide maandwaarden: zie maandWaarden().
const PAREN = [
  { x: 'tr', y: 'mg', label: 'Training ↔ mystery guest', xl: 'training', yl: 'MG', stap: 10, xe: ' procentpunt' },
  { x: 'tr', y: 'mg_binnenkomst', label: 'Training ↔ MG binnenkomst', xl: 'training', yl: 'MG binnenkomst', stap: 10, xe: ' procentpunt' },
  { x: 'tr', y: 'mg_afsluiting', label: 'Training ↔ MG afsluiting', xl: 'training', yl: 'MG afsluiting', stap: 10, xe: ' procentpunt' },
  { x: 'wc', y: 'mg', label: 'Winkelcheck ↔ mystery guest', xl: 'winkelcheck', yl: 'MG', stap: 10, xe: ' procentpunt' },
  { x: 'wc', y: 'mg_hygiene', label: 'Winkelcheck ↔ MG hygiëne', xl: 'winkelcheck', yl: 'MG hygiëne', stap: 10, xe: ' procentpunt' },
  { x: 'gg', y: 'mg', label: 'Google ↔ mystery guest', xl: 'Google-score', yl: 'MG', stap: 1, xe: ' punt' },
  { x: 'ou', y: 'mg', label: 'Omzet per uur ↔ mystery guest', xl: 'omzet per uur', yl: 'MG', stap: 10, xe: ' euro' },
  { x: 'zr', y: 'mg', label: 'Verzuim ↔ mystery guest', xl: 'ziekmeldingen per 1.000 uur', yl: 'MG', stap: 5, xe: '' },
  { x: 'zr', y: 'lk', label: 'Verzuim ↔ loonkosten %', xl: 'ziekmeldingen per 1.000 uur', yl: 'loonkosten %', stap: 5, xe: '' },
  { x: 'ur', y: 'lk', label: 'Uitgevallen uren ↔ loonkosten %', xl: 'uitgevallen uren per 1.000 uur', yl: 'loonkosten %', stap: 10, xe: '' },
  { x: 'zr', y: 'ou', label: 'Verzuim ↔ omzet per uur', xl: 'ziekmeldingen per 1.000 uur', yl: 'omzet per uur', stap: 5, xe: '' },
  { x: 'tr', y: 'gg', label: 'Training ↔ Google', xl: 'training', yl: 'Google-score', stap: 10, xe: ' procentpunt' }
];

const r1 = (x, d = 1) => x == null || !isFinite(x) ? null : Math.round(x * Math.pow(10, d)) / Math.pow(10, d);
const num = v => v == null || v === '' ? null : Number(v);
const som = a => a.reduce((s, x) => s + x, 0);
const gem = a => a.length ? som(a) / a.length : null;
const MND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const mndLabel = ym => { const [j, m] = String(ym).split('-'); return MND[+m - 1] + ' ' + j.slice(2); };
const plusMaand = (ym, n) => { const [j, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(j, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const fmt = (k, v) => {
  if (v == null) return '-';
  const s = (k.dec ? r1(v, k.dec).toFixed(k.dec) : String(Math.round(v))).replace('.', ',');
  return k.eenheid === '€' ? '€ ' + Number(Math.round(v)).toLocaleString('nl-NL') : k.eenheid === '%' ? s + '%' : s;
};
const KP = Object.fromEntries(KPIS.map(k => [k.key, k]));

// ---- statistiek ----
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function corr(x, y) {
  const n = x.length; if (n < 3) return null;
  const mx = gem(x), my = gem(y); let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
// obs: [{w, x, y}] -> samenhang binnen winkels (afwijking van het eigen gemiddelde), permutatie binnen winkel
function binnenWinkels(obs, perms, seed) {
  const per = {}; obs.forEach(o => (per[o.w] = per[o.w] || []).push(o));
  const groepen = Object.values(per).filter(g => g.length >= 2);
  const dx = [], dy = [], idx = [];
  groepen.forEach(g => { const mx = gem(g.map(o => o.x)), my = gem(g.map(o => o.y)); const start = dx.length; g.forEach(o => { dx.push(o.x - mx); dy.push(o.y - my); }); idx.push([start, dx.length]); });
  const r = corr(dx, dy); if (r == null) return { r: null, p: null, n: dx.length, winkels: groepen.length, helling: null };
  const sxx = som(dx.map(v => v * v)), helling = sxx ? som(dx.map((v, i) => v * dy[i])) / sxx : null;
  const rnd = mulberry(seed || 7); let groter = 0; const yy = dy.slice();
  for (let p = 0; p < perms; p++) {
    for (const [a, b] of idx) for (let i = b - 1; i > a; i--) { const j = a + Math.floor(rnd() * (i - a + 1)); const t = yy[i]; yy[i] = yy[j]; yy[j] = t; }
    const rp = corr(dx, yy); if (rp != null && Math.abs(rp) >= Math.abs(r) - 1e-12) groter++;
  }
  return { r, p: (groter + 1) / (perms + 1), n: dx.length, winkels: groepen.length, helling };
}

// ---- data samenvoegen ----
function maandWaarden(a, s) {
  const v = {};
  if (a) {
    if (a.mg != null) { v.mg = num(a.mg); v.mg_n = num(a.mg_n) || 1; v.mg_scores = a.mg_scores || []; }
    const o = a.mg_onderdelen || {}; ['binnenkomst', 'service', 'product', 'hygiene', 'medewerkers', 'afsluiting'].forEach(k => { if (o[k] != null) v['mg_' + k] = num(o[k]); });
    ['gg', 'uber', 'tb', 'wc', 'tr'].forEach(k => { if (a[k] != null) v[k] = num(a[k]); });
    if (v.gg === 0) v.gg = null;
    if (a.wc_n != null) v.wc_n = num(a.wc_n); if (a.tr_n != null) v.tr_n = num(a.tr_n);
  }
  if (s) {
    ['omzet', 'lk_eur', 'uren', 'lk_dagen', 'ziek_meld', 'ziek_mensen', 'ziek_dagen', 'lang_mensen', 'uitval_uren', 'uitval_eur'].forEach(k => { if (s[k] != null) v[k] = num(s[k]); });
    if (v.uren > 0 && v.omzet != null) { v.lk = v.omzet ? 100 * v.lk_eur / v.omzet : null; v.ou = v.omzet / v.uren; v.eur_uur = v.lk_eur / v.uren; v.zr = 1000 * (v.ziek_meld || 0) / v.uren; }
    if (v.uren > 0 && v.uitval_uren != null) v.ur = 1000 * v.uitval_uren / v.uren;
  }
  return v;
}

// KPI-waarde over een reeks maanden (sommen, geen gemiddelde van percentages)
function kpiOver(m, maanden, sla) {
  const rij = maanden.map(x => m[x] || {});
  const uit = {};
  const mgB = rij.filter(r => r.mg != null);
  if (mgB.length) { const n = som(mgB.map(r => r.mg_n)); uit.mg = { v: som(mgB.map(r => r.mg * r.mg_n)) / n, n }; }
  const g = rij.filter(r => r.gg != null).map(r => r.gg); if (g.length) uit.gg = { v: gem(g), n: g.length };
  const w = rij.filter(r => r.wc != null).map(r => r.wc); if (w.length) uit.wc = { v: gem(w), n: w.length };
  const f = rij.filter(r => r.uren > 0 && r.omzet != null);
  if (f.length) {
    const om = som(f.map(r => r.omzet)), lk = som(f.map(r => r.lk_eur)), ur = som(f.map(r => r.uren));
    uit.lk = { v: om ? 100 * lk / om : null, n: f.length }; uit.ou = { v: om / ur, n: f.length };
    uit.zr = { v: 1000 * som(f.map(r => r.ziek_meld || 0)) / ur, n: som(f.map(r => r.ziek_meld || 0)) };
    uit._uren = ur;
  }
  const u = rij.filter(r => r.uitval_eur != null || r.uitval_uren != null);
  if (sla && sla.uitvalVanaf && maanden[maanden.length - 1] >= sla.uitvalVanaf.slice(0, 7)) uit.ue = { v: som(u.map(r => r.uitval_eur || 0)), n: som(u.map(r => r.uitval_uren || 0)) };
  return uit;
}

function status(k, v, o, klein) {
  if (v == null) return 'geen';
  if (klein) return 'klein';
  if (o == null) return 'geen';
  const g = k.grens, slechter = k.richting === 'hoog' ? o - v : v - o;
  if (g.abs) return slechter >= g.abs[1] ? 'rood' : slechter >= g.abs[0] ? 'oranje' : 'groen';
  if (g.minWaarde != null && v < g.minWaarde) return 'groen';
  if (!o) return v ? 'oranje' : 'groen';
  const f = v / o;
  if (k.richting === 'laag') return f >= g.rel[1] ? 'rood' : f >= g.rel[0] ? 'oranje' : 'groen';
  return f <= g.rel[1] ? 'rood' : f <= g.rel[0] ? 'oranje' : 'groen';
}

function bereken(acad, sla, opt) {
  opt = opt || {};
  const vandaag = opt.vandaag || new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
  const lopend = vandaag.slice(0, 7);
  const namen = {};
  ((acad && acad.winkels) || []).forEach(w => { namen[w.code] = w.naam; });
  const data = {};
  const zet = (code, maand, bron, r) => { if (!code) return; ((data[code] = data[code] || {})[maand] = (data[code][maand] || { a: null, s: null }))[bron] = r; };
  ((acad && acad.rijen) || []).forEach(r => zet(r.code, r.maand, 'a', r));
  ((sla && sla.rijen) || []).forEach(r => zet(r.code, r.maand, 's', r));
  const codes = Object.keys(namen).length ? Object.keys(namen) : Object.keys(data);
  codes.forEach(c => { if (!namen[c]) namen[c] = (C.WINKEL_BV_MAP && C.WINKEL_BV_MAP[c] && C.WINKEL_BV_MAP[c].naam) || c; });

  const alleMaanden = [...new Set([].concat(...Object.values(data).map(d => Object.keys(d))).concat((acad && acad.maanden) || []))].sort();
  const afgesloten = alleMaanden.filter(m => m < lopend);
  const L = afgesloten[afgesloten.length - 1] || plusMaand(lopend, -1);
  const venster = [plusMaand(L, -2), plusMaand(L, -1), L];
  const vorigVenster = [plusMaand(L, -5), plusMaand(L, -4), plusMaand(L, -3)];
  const slaInfo = { uitvalVanaf: sla && sla.uitval_vanaf, urendataVanaf: sla && sla.urendata_vanaf };

  // maandwaarden per winkel
  const M = {};
  codes.forEach(c => { M[c] = {}; Object.keys(data[c] || {}).forEach(m => { M[c][m] = maandWaarden(data[c][m].a, data[c][m].s); }); });

  // SLA-totaal: alle winkel-maanden samen (sommen)
  const totM = {};
  alleMaanden.forEach(m => {
    const r = codes.map(c => M[c][m]).filter(Boolean), t = {};
    const mg = r.filter(x => x.mg != null); if (mg.length) { t.mg_n = som(mg.map(x => x.mg_n)); t.mg = som(mg.map(x => x.mg * x.mg_n)) / t.mg_n; }
    const gg = r.filter(x => x.gg != null); if (gg.length) t.gg = gem(gg.map(x => x.gg));
    const wc = r.filter(x => x.wc != null); if (wc.length) t.wc = gem(wc.map(x => x.wc));
    const tr = r.filter(x => x.tr != null && x.tr_n); if (tr.length) { t.tr_n = som(tr.map(x => x.tr_n)); t.tr = som(tr.map(x => x.tr * x.tr_n)) / t.tr_n; }
    const f = r.filter(x => x.uren > 0 && x.omzet != null);
    if (f.length) { t.omzet = som(f.map(x => x.omzet)); t.lk_eur = som(f.map(x => x.lk_eur)); t.uren = som(f.map(x => x.uren)); t.ziek_meld = som(f.map(x => x.ziek_meld || 0)); t.lk = 100 * t.lk_eur / t.omzet; t.ou = t.omzet / t.uren; t.zr = 1000 * t.ziek_meld / t.uren; }
    const u = r.filter(x => x.uitval_eur != null); if (u.length) { t.uitval_eur = som(u.map(x => x.uitval_eur)); t.uitval_uren = som(u.map(x => x.uitval_uren || 0)); }
    totM[m] = t;
  });
  const trNu = (mm) => { const ms = [lopend, L].filter(x => mm[x] && mm[x].tr != null); return ms.length ? { v: mm[ms[0]].tr, n: mm[ms[0]].tr_n || null, maand: ms[0] } : null; };

  const kpiW = c => { const k = kpiOver(M[c], venster, slaInfo); const t = trNu(M[c]); if (t) k.tr = t; return k; };
  const totaalK = (() => { const k = kpiOver(totM, venster, slaInfo); const t = trNu(totM); if (t) k.tr = t; if (k.ue) k.ue.v = k.ue.v / Math.max(1, codes.length); return k; })(); // uitval: per winkel gemiddeld
  const totaal = { naam: 'SLA totaal', waarden: {} };
  KPIS.forEach(k => { const x = totaalK[k.key]; totaal.waarden[k.key] = x ? { v: r1(x.v, 2), f: fmt(k, x.v), n: x.n } : null; });

  // ---- verbandenmonitor ----
  const evals = afgesloten.slice(-3);
  const verbanden = PAREN.map((p, i) => {
    const uitkomst = evals.map(e => {
      const obs = [];
      codes.forEach(c => afgesloten.filter(m => m <= e).forEach(m => { const v = M[c][m]; if (v && v[p.x] != null && v[p.y] != null) obs.push({ w: c, x: v[p.x], y: v[p.y] }); }));
      const b = binnenWinkels(obs, opt.perms || VERBAND_PERMS, 11 + i);
      const per = {}; obs.forEach(o => (per[o.w] = per[o.w] || []).push(o));
      const ws = Object.values(per), tussen = ws.length >= 3 ? corr(ws.map(g => gem(g.map(o => o.x))), ws.map(g => gem(g.map(o => o.y)))) : null;
      return Object.assign({ maand: e, tussen }, b);
    });
    const laatste = uitkomst[uitkomst.length - 1] || { n: 0, winkels: 0 };
    const genoeg = laatste.n >= VERBAND_MIN_N && laatste.winkels >= VERBAND_MIN_WINKELS && laatste.r != null;
    let st = !genoeg ? 'te_weinig' : 'geen';
    if (genoeg && uitkomst.length === 3 && uitkomst.every(u => u.p != null && u.p < P_BEVESTIGD && u.n >= VERBAND_MIN_N && Math.sign(u.r) === Math.sign(laatste.r))) st = 'bevestigd';
    else if (genoeg && laatste.p < P_OPKOMEND) st = 'opkomend';
    const effect = laatste.helling == null ? null : laatste.helling * p.stap;
    const yk = p.y.startsWith('mg') ? { dec: 1, eenheid: '' } : KP[p.y] || { dec: 1, eenheid: '' };
    const effDec = effect != null && Math.abs(effect) < 0.1 ? 2 : (yk.dec || 1);
    const eff = effect == null ? '' : (effect >= 0 ? '+' : '−') + String(r1(Math.abs(effect), effDec)).replace('.', ',') + (yk.eenheid === '%' ? ' procentpunt' : yk.eenheid === '€' ? ' euro' : '');
    const zin = st === 'te_weinig' ? 'Nog te weinig gegevens (' + laatste.n + ' winkel-maanden in ' + laatste.winkels + ' winkels; minimaal ' + VERBAND_MIN_N + ' in ' + VERBAND_MIN_WINKELS + ').'
      : 'Binnen dezelfde winkel: per ' + p.stap + p.xe + ' meer ' + p.xl + ' is ' + p.yl + ' gemiddeld ' + eff + ' (r = ' + String(r1(laatste.r, 2)).replace('.', ',') + ', p = ' + String(r1(laatste.p, 3)).replace('.', ',') + ', ' + laatste.n + ' winkel-maanden).';
    return { key: p.x + '|' + p.y, x: p.x, y: p.y, label: p.label, status: st, zin, effect: r1(effect, 2), stap: p.stap,
      r: r1(laatste.r, 2), p: r1(laatste.p, 3), n: laatste.n, winkels: laatste.winkels, tussen: r1(laatste.tussen, 2),
      reeks: uitkomst.map(u => ({ maand: u.maand, r: r1(u.r, 2), p: r1(u.p, 3), n: u.n })) };
  });

  // ---- per winkel: KPI's, status, signalen ----
  const signalen = [];
  const winkels = codes.map(c => {
    const k = kpiW(c), vorig = kpiOver(M[c], vorigVenster, slaInfo), w = { code: c, naam: namen[c], waarden: {}, signalen: [] };
    KPIS.forEach(kk => {
      const x = k[kk.key]; if (!x || x.v == null) { w.waarden[kk.key] = null; return; }
      const klein = kk.key === 'mg' ? x.n < MIN_BEZOEKEN : false;
      const o = totaalK[kk.key] ? totaalK[kk.key].v : null;
      w.waarden[kk.key] = { v: r1(x.v, 2), f: fmt(kk, x.v), n: x.n, status: status(kk, x.v, o, klein) };
    });
    // maandreeks voor de grafiek/tabel in het detail
    w.reeks = alleMaanden.filter(m => m >= plusMaand(L, -11)).map(m => { const v = M[c][m] || {}; return { maand: m, label: mndLabel(m), mg: r1(v.mg, 2), mg_n: v.mg_n || null, mg_scores: v.mg_scores || null, gg: r1(v.gg, 2), wc: r1(v.wc, 1), tr: r1(v.tr, 1), lk: r1(v.lk, 1), ou: r1(v.ou, 0), zr: r1(v.zr, 1), ziek_meld: v.ziek_meld == null ? null : v.ziek_meld, uitval_uren: v.uitval_uren == null ? null : v.uitval_uren, uitval_eur: v.uitval_eur == null ? null : v.uitval_eur, lang: v.lang_mensen || 0, lopend: m === lopend }; });

    const s = (ernst, domein, soort, titel, uitleg) => w.signalen.push({ code: c, winkel: namen[c], ernst, domein, soort, sleutel: 'winkelprestaties|' + soort + '|' + c + '|' + L, titel, uitleg });
    const W = w.waarden, T = totaal.waarden, lab = venster.map(mndLabel).join('–');
    // gast
    if (W.mg && ['rood', 'oranje'].includes(W.mg.status)) s(W.mg.status, 'gast', 'mg-laag', 'Mystery guest ' + W.mg.f + ' gemiddeld (' + lab + ')', W.mg.n + ' bezoek' + (W.mg.n === 1 ? '' : 'en') + ' · SLA ' + T.mg.f + ' · bonusnorm 8,5');
    if (k.mg && vorig.mg && k.mg.n >= MIN_BEZOEKEN && vorig.mg.n >= MIN_BEZOEKEN && k.mg.v - vorig.mg.v <= -0.7) s('oranje', 'gast', 'mg-daalt', 'Mystery guest daalt: ' + fmt(KP.mg, vorig.mg.v) + ' → ' + fmt(KP.mg, k.mg.v), 'Gemiddelde ' + vorigVenster.map(mndLabel).join('–') + ' t.o.v. ' + lab);
    if (W.gg && W.gg.status === 'rood' && W.gg.n >= 2) s('oranje', 'gast', 'google-laag', 'Google-score ' + W.gg.f + ' (' + lab + ')', 'SLA ' + T.gg.f);
    // kwaliteit / training
    if (W.wc && W.wc.status === 'rood') s('oranje', 'kwaliteit', 'wc-laag', 'Winkelcheck ' + W.wc.f + ' gemiddeld (' + lab + ')', 'SLA ' + T.wc.f);
    if (W.tr && W.tr.status === 'rood') s('oranje', 'training', 'tr-laag', 'Trainingen ' + W.tr.f + ' afgerond', 'SLA ' + T.tr.f + ' · per training en medewerker te zien in Kas → Rapportage');
    // kosten
    const lkL = (M[c][L] || {}).lk, lkTL = (totM[L] || {}).lk;
    const lkR = venster.map(m => (M[c][m] || {}).lk);
    if (lkL != null && lkTL != null && lkL - lkTL >= 5) s('rood', 'kosten', 'lk-hoog', 'Loonkosten ' + fmt(KP.lk, lkL) + ' van de omzet in ' + mndLabel(L), 'SLA ' + fmt(KP.lk, lkTL) + ' · omzet per uur ' + fmt(KP.ou, (M[c][L] || {}).ou) + ' (SLA ' + fmt(KP.ou, (totM[L] || {}).ou) + ')');
    else if (lkR.every(v => v != null) && lkR[0] < lkR[1] && lkR[1] < lkR[2] && lkR[2] - lkR[0] >= 3) {
      const ouR = venster.map(m => (M[c][m] || {}).ou);
      s('oranje', 'kosten', 'lk-stijgt', 'Loonkosten stijgen 3 maanden op rij: ' + lkR.map(v => fmt(KP.lk, v)).join(' → '), 'Omzet per gewerkt uur ' + ouR.map(v => fmt(KP.ou, v)).join(' → ') + (ouR[2] < ouR[0] ? ' · de uren dalen minder hard dan de omzet' : ''));
    }
    // team
    if (W.zr && W.zr.status === 'rood' && (W.zr.n || 0) >= 5) s('oranje', 'team', 'verzuim', 'Ziekmeldingen ' + W.zr.f + ' per 1.000 uur (' + W.zr.n + ' meldingen, ' + lab + ')', 'SLA ' + T.zr.f + ' per 1.000 uur');
    const uL = (M[c][L] || {}).uitval_eur;
    if (uL != null && uL >= 750) s('oranje', 'team', 'uitval', 'Ziekte kostte ±' + fmt(KP.ue, uL) + ' aan uitgevallen diensten in ' + mndLabel(L), r1((M[c][L] || {}).uitval_uren, 1).toString().replace('.', ',') + ' uur · schatting loondoorbetaling, vervanging niet meegerekend');
    if (((M[c][L] || {}).lang_mensen || 0) > 0) s('grijs', 'team', 'langdurig', 'Langdurig verzuim in ' + mndLabel(L), (M[c][L].lang_mensen) + ' medewerker(s) langer dan 4 weken ziek · begeleiding via arbodienst');
    // bevestigde verbanden toepassen: x én y in deze winkel slechter dan SLA
    verbanden.filter(v => v.status === 'bevestigd').forEach(v => {
      const xk = KP[v.x], yk = KP[v.y];      // onderdelen (mg_binnenkomst e.d.) hebben (nog) geen KPI-kolom: alleen ketenbreed
      const xs = W[v.x], ys = W[v.y];
      if (!xk || !yk || !xs || !ys) return;
      if (['rood', 'oranje'].includes(xs.status) && ['rood', 'oranje'].includes(ys.status)) s('oranje', yk.domein, 'verband-' + v.x + '-' + v.y, v.label + ': hier allebei onder het SLA-niveau', xk.label + ' ' + xs.f + ' (SLA ' + T[v.x].f + '), ' + yk.label + ' ' + ys.f + ' (SLA ' + T[v.y].f + '). ' + v.zin);
    });
    // combinatie
    const dom = [...new Set(w.signalen.filter(x => x.ernst !== 'grijs').map(x => x.domein))];
    if (dom.length >= 2) w.signalen.unshift({ code: c, winkel: namen[c], ernst: 'rood', domein: 'combinatie', soort: 'combinatie', sleutel: 'winkelprestaties|combinatie|' + c + '|' + L,
      titel: 'Meerdere signalen tegelijk: ' + dom.join(' + '), uitleg: w.signalen.filter(x => x.ernst !== 'grijs').map(x => x.titel).join(' · ') });
    const rang = { rood: 0, oranje: 1, grijs: 2 };
    w.signalen.sort((a, b) => rang[a.ernst] - rang[b.ernst]);
    signalen.push(...w.signalen);
    w.aandacht = w.signalen.filter(x => x.ernst === 'rood').length * 3 + w.signalen.filter(x => x.ernst === 'oranje').length;
    return w;
  }).sort((a, b) => b.aandacht - a.aandacht || String(a.naam).localeCompare(String(b.naam), 'nl'));

  return {
    vandaag, lopend, laatsteMaand: L, venster, periode: venster.map(mndLabel).join(' – '), vorigePeriode: vorigVenster.map(mndLabel).join(' – '),
    kpis: KPIS.map(k => ({ key: k.key, label: k.label, kort: k.kort, uitleg: k.uitleg, richting: k.richting, domein: k.domein })),
    totaal, winkels, signalen, verbanden,
    bronnen: { urendataVanaf: slaInfo.urendataVanaf || null, uitvalVanaf: slaInfo.uitvalVanaf || null, mgBezoeken: som(codes.map(c => som(venster.map(m => (M[c][m] || {}).mg_n || 0)))) }
  };
}

// ---- ophalen ----
let _cache = { t: 0, k: '', v: null };
async function rpc(url, key, fn, body, naam) {
  const r = await module.exports._fetch(url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const tekst = await r.text();
  if (!r.ok) {
    let msg = tekst; try { msg = JSON.parse(tekst).message || tekst; } catch (e) { /* tekst */ }
    if (r.status === 404 || new RegExp(fn).test(msg)) throw new Error(naam + ': functie ' + fn + ' ontbreekt (SQL nog niet gedraaid?)');
    if (/geen toegang/.test(msg) || r.status === 401 || r.status === 403) throw new Error(naam + ': sleutel geweigerd');
    throw new Error(naam + ': ' + r.status + ' ' + String(msg).slice(0, 160));
  }
  return JSON.parse(tekst);
}
async function laad(maanden, ververs) {
  const n = Math.max(6, Math.min(24, Number(maanden) || 12)), k = String(n);
  if (!ververs && _cache.v && _cache.k === k && _cache.t > Date.now()) return _cache.v;
  const fouten = [];
  const acadP = (async () => {
    const sleutel = process.env.ACADEMY_HR_SLEUTEL;
    if (!sleutel) { fouten.push('Academy: ACADEMY_HR_SLEUTEL ontbreekt'); return null; }
    try { return await rpc(C.ACADEMY_URL, C.ACADEMY_KEY, 'hr_winkelprestaties', { p_sleutel: sleutel, p_maanden: n }, 'Academy'); } catch (e) { fouten.push(e.message); return null; }
  })();
  const slaP = (async () => {
    const url = process.env.OMZET_SUPABASE_URL, key = process.env.OMZET_SUPABASE_KEY;
    if (!url || !key) { fouten.push('SLA-project: OMZET_SUPABASE_URL/OMZET_SUPABASE_KEY ontbreken'); return null; }
    try { return await rpc(url, key, 'hr_winkel_maand', { p_maanden: n }, 'SLA-project'); } catch (e) { fouten.push(e.message); return null; }
  })();
  const [acad, sla] = await Promise.all([acadP, slaP]);
  if (!acad && !sla) throw new Error('Geen gegevens: ' + fouten.join(' · '));
  const v = bereken(acad, sla);
  v.fouten = fouten; v.bijgewerkt = new Date().toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  _cache = { t: Date.now() + CACHE_MIN * 60000, k, v };
  return v;
}

// rode en oranje winkelsignalen voor de takenlijst (grijs = alleen in het tabblad)
function taken(res) {
  return (res.signalen || []).filter(s => s.ernst !== 'grijs').map(s => ({
    bron: 'winkelprestaties', soort: s.soort, urgentie: s.ernst, sleutel: s.sleutel, winkel: s.winkel, naam: '', email: '',
    titel: s.winkel + ': ' + s.titel, sub: s.uitleg + ' · ' + res.periode
  }));
}

module.exports = { bereken, laad, taken, binnenWinkels, corr, KPIS, PAREN, _fetch: (...a) => fetch(...a) };
