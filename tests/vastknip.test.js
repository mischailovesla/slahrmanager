// v0.68.4: loonknip per 01-01 in een vast contract is geen verlenging (patronen uit Shiftbase, 23-12-2026)
const assert = require('assert');
const KT = require('../netlify/functions/_lib/contracten'), VL = require('../netlify/functions/_lib/verlenging');
const nu = new Date(2026, 11, 23), r = s => s.split('|').map(x => { const [a, b] = x.trim().split(' '); return { start: a, eind: b || '', type: 'Nul uren' }; });
const G = {
  A: r('2024-01-31 2024-07-23|2024-07-24 2024-12-31|2025-01-01 2025-06-30|2025-07-01 2025-12-31|2026-01-01 2026-05-23|2026-05-24 2026-06-30|2026-07-01 2026-12-31|2027-01-01'),
  B: r('2024-01-31 2024-06-30|2024-07-01 2024-12-31|2025-01-01 2025-01-31|2025-02-01 2025-04-24|2025-04-25 2025-05-04|2025-05-05 2025-08-31|2025-09-01 2025-12-31|2026-01-01 2026-09-30|2026-10-01 2026-12-31|2027-01-01'), // oude deel = precies 16 maanden
  C: r('2025-05-19 2025-06-30|2025-07-01 2025-12-18|2025-12-19 2025-12-31|2026-01-01 2026-06-30|2026-07-01 2026-12-18|2026-12-19 2026-12-31|2027-01-01'),
  D: r('2024-01-01 2024-06-30|2024-07-01 2024-12-31|2025-01-01 2025-12-31|2026-01-01 2026-06-30|2026-07-01 2026-08-05|2026-08-06 2026-12-31|2027-01-01'), // oude deel = precies 12 maanden
  E: r('2024-01-31 2026-01-22|2026-08-03 2026-12-31|2027-01-01')
};
const med = o => Object.keys(o).map(id => ({ id, naam: 'Persoon ' + id, email: '', winkelNaam: 'AW' }));
for (const id in G) { const k = KT.bepaalKeten(G[id], nu, null, ''); assert.strictEqual(k.onbepaald, true, id); assert.strictEqual(k.volgende, null, id); }
assert.deepStrictEqual(VL.overzicht(med(G), G, {}, [], nu, {}, {}), []); assert.deepStrictEqual(KT.contractSignalen(med(G), G, nu, {}).filter(x => x.soort !== 'proeftijd'), []);
// met verlengbesluit op 31-12 blijft het een verlenging naar vast (ook onder de oude sleutel, dag erna)
for (const d of ['2026-12-31', '2027-01-01']) { const x = VL.overzicht(med({ B: 1 }), G, { ['B|' + d]: { besluit: 'verlengen-vast' } }, [], nu, {}, {}); assert.strictEqual(x.length, 1); assert.strictEqual(x[0].vervolg.vast, true); }
// echte verlengingen ongewijzigd: tijdelijk vervolg, en vast vervolg op een gewone datum
const T = { V: r('2026-06-26 2026-06-30|2026-07-01 2026-07-12|2026-07-13 2027-01-24|2027-01-25 2028-01-23'), W: r('2026-06-08 2027-01-07|2027-01-08') };
const t = VL.overzicht(med(T), T, {}, [], nu, {}, {}); assert.strictEqual(t.length, 2); assert.ok(t.every(x => x.vervolg)); assert.strictEqual(t.find(x => x.mid === 'W').vervolg.vast, true);
// loopt af op 31-12 zonder vervolg: blijft een melding
const Z = { Z: r('2026-06-01 2026-12-31') }; assert.strictEqual(VL.overzicht(med(Z), Z, {}, [], nu, {}, {})[0].status, 'besluit-nodig');
console.log('vastknip: OK');
