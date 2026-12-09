// v0.61.0 Winkelprestaties: KPI's per winkel, signalen en verbandenmonitor (puur rekenwerk, geen netwerk)
const assert = require('assert');
const WP = require('../netlify/functions/_lib/winkelprestaties');

const maanden = ['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
const codes = ['AW', 'AD', 'CB', 'HC', 'HD', 'KP', 'MW', 'US', 'VS', 'WS'];
let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// 1. Echt verband binnen winkels: in maanden met meer training is MG hoger (+0,6 per 10 punt) -> bevestigd
function maakData(sterkte, extra) {
  const acad = { winkels: codes.map(c => ({ code: c, naam: 'Winkel ' + c })), maanden, rijen: [] }, sla = { uitval_vanaf: '2026-10-10', urendata_vanaf: '2026-08-16', rijen: [] };
  codes.forEach((c, i) => maanden.forEach((m, j) => {
    const basis = 45 + i, tr = basis + (rnd() - 0.5) * 20;
    const mg = 7.8 + sterkte * (tr - basis) / 10 + (rnd() - 0.5) * 0.4;
    acad.rijen.push({ code: c, maand: m, mg: Math.round(mg * 10) / 10, mg_n: 2, tr: Math.round(tr * 10) / 10, tr_n: 100, wc: 82, gg: 4.3 });
    const uren = 700, ou = c === 'AD' ? 50 : 66, omzet = uren * ou, lk = c === 'AD' ? 44 : 32;
    sla.rijen.push({ code: c, maand: m, omzet, lk_eur: Math.round(omzet * lk / 100), uren, ziek_meld: c === 'MW' ? 8 : 2, ziek_dagen: 3, lang_mensen: c === 'KP' && m === '2026-11' ? 1 : 0, uitval_uren: m >= '2026-10' ? (c === 'US' ? 60 : 5) : null, uitval_eur: m >= '2026-10' ? (c === 'US' ? 1300 : 105) : null });
  }));
  if (extra) extra(acad, sla);
  return { acad, sla };
}
const d1 = maakData(0.6);
const r1 = WP.bereken(d1.acad, d1.sla, { vandaag: '2026-12-08', perms: 499 });
assert.strictEqual(r1.laatsteMaand, '2026-11', 'lopende maand telt niet mee');
assert.deepStrictEqual(r1.venster, ['2026-09', '2026-10', '2026-11']);
const v1 = r1.verbanden.find(v => v.key === 'tr|mg');
assert.strictEqual(v1.status, 'bevestigd', 'sterk verband binnen winkels -> bevestigd (' + v1.zin + ')');
assert.ok(v1.effect > 0.3 && v1.effect < 0.9, 'effect per 10 punt ±0,6: ' + v1.effect);
assert.strictEqual(r1.verbanden.find(v => v.key === 'tr|mg_binnenkomst').status, 'te_weinig', 'geen onderdelen -> te weinig');

// 2. Geen verband -> niet bevestigd
const d2 = maakData(0);
const r2 = WP.bereken(d2.acad, d2.sla, { vandaag: '2026-12-08', perms: 499 });
assert.notStrictEqual(r2.verbanden.find(v => v.key === 'tr|mg').status, 'bevestigd');

// 3. Signalen per winkel
const sig = (r, c, soort) => r.signalen.find(s => s.code === c && s.soort === soort);
assert.ok(sig(r2, 'AD', 'lk-hoog') && sig(r2, 'AD', 'lk-hoog').ernst === 'rood', 'Admiraal loonkosten 44% vs ~33%');
assert.ok(sig(r2, 'MW', 'verzuim'), 'Middenweg 8 meldingen/maand');
assert.ok(sig(r2, 'US', 'uitval'), 'Utrechtsestraat €1.300 uitval in november');
assert.ok(sig(r2, 'KP', 'langdurig') && sig(r2, 'KP', 'langdurig').ernst === 'grijs', 'langdurig = ter info');
assert.ok(!sig(r2, 'CB', 'lk-hoog') && !sig(r2, 'CB', 'verzuim'), 'gemiddelde winkel geen signalen');
assert.strictEqual(r2.winkels[0].code === 'AD' || r2.winkels[0].aandacht >= r2.winkels[r2.winkels.length - 1].aandacht, true, 'meeste aandacht bovenaan');

// 4. MG laag + MG daalt + combinatie (gast + kosten)
const d3 = maakData(0, (a) => a.rijen.forEach(r => { if (r.code === 'AD') r.mg = r.maand >= '2026-09' ? 6.6 : 8.2; }));
const r3 = WP.bereken(d3.acad, d3.sla, { vandaag: '2026-12-08', perms: 99 });
assert.ok(sig(r3, 'AD', 'mg-laag') && sig(r3, 'AD', 'mg-laag').ernst === 'rood', 'MG 6,6 vs ~7,7');
assert.ok(sig(r3, 'AD', 'mg-daalt'), 'MG 8,2 -> 6,6');
assert.ok(sig(r3, 'AD', 'combinatie'), 'gast + kosten tegelijk');
assert.strictEqual(r3.winkels.find(w => w.code === 'AD').signalen[0].soort, 'combinatie', 'combinatie bovenaan');

// 5. Te weinig bezoeken: MG met 1 bezoek in 3 maanden -> grijs (klein), geen signaal
const d4 = maakData(0, (a) => a.rijen.forEach(r => { if (r.code === 'VS' && r.maand >= '2026-09') { if (r.maand === '2026-11') { r.mg = 5.5; r.mg_n = 1; } else { delete r.mg; delete r.mg_n; } } }));
const r4 = WP.bereken(d4.acad, d4.sla, { vandaag: '2026-12-08', perms: 99 });
assert.strictEqual(r4.winkels.find(w => w.code === 'VS').waarden.mg.status, 'klein');
assert.ok(!sig(r4, 'VS', 'mg-laag'));

// 6. Bevestigd verband wordt per winkel toegepast: training én MG onder SLA
const d5 = maakData(0.6, (a) => a.rijen.forEach(r => { if (r.code === 'HC' && r.maand >= '2026-09') { r.tr = 20; r.mg = 6.9; } }));
const r5 = WP.bereken(d5.acad, d5.sla, { vandaag: '2026-12-08', perms: 499 });
assert.strictEqual(r5.verbanden.find(v => v.key === 'tr|mg').status, 'bevestigd');
assert.ok(sig(r5, 'HC', 'verband-tr-mg'), 'HC: training en MG allebei onder SLA bij bevestigd verband');
assert.ok(!sig(r2, 'HC', 'verband-tr-mg'), 'zonder bevestigd verband geen verbandsignaal');

// 7. Takenlijst: alleen rood/oranje
const t = WP.taken(r2);
assert.ok(t.length > 0 && t.every(x => x.urgentie !== 'grijs' && x.bron === 'winkelprestaties' && x.sleutel));

// 8. Alleen één bron beschikbaar (bv. SLA-koppeling ontbreekt) -> rekent door zonder kosten/verzuim
const r6 = WP.bereken(d2.acad, null, { vandaag: '2026-12-08', perms: 49 });
assert.ok(r6.winkels.length === codes.length && r6.winkels.every(w => w.waarden.lk === null));

console.log('✓ winkelprestaties');
