// v0.64.0: handtekeningstatus van een contractverlenging (gebaseerd op echte Shiftbase-uitvoer van Juana en Isaac)
const assert = require('assert');
const VL = require('../netlify/functions/_lib/verlenging');
const pdf = (titel, gemaakt) => ({ titel, type: 'application/pdf', gemaakt });

// Juana: huidig contract 2026-07-01 t/m 2027-01-31; alleen het PDF van het huidige contract (28-06) → ongetekend
const juana = [pdf('Arbeidscontract - Juana Buratovich', '2026-06-28 11:30:09'), { titel: 'x.jpeg', type: 'image/jpeg', gemaakt: '2026-06-28 11:30:10' }];
assert.strictEqual(VL.ondertekening(juana, '2026-07-01', '2027-01-31').getekend, false, 'Juana: wacht op handtekening');

// Isaac: huidig contract 2026-07-01 t/m 2026-12-21; PDF 16-11 is nieuw → getekend. PDF van 26-05 telt niet mee.
const isaac = [pdf('Arbeidscontract - isaac bibuku', '2026-05-26 11:30:18'), { titel: 'IMG.HEIC', type: 'image/heic', gemaakt: '2026-05-26 11:30:19' }, pdf('Arbeidscontract - Isaac Bibuku', '2026-11-16 10:49:02')];
const o = VL.ondertekening(isaac, '2026-07-01', '2026-12-21');
assert.strictEqual(o.getekend, true); assert.strictEqual(o.pdf.datum, '16-11-2026');

// Kort eerste contract: PDF binnen enkele dagen na de start hoort bij dat contract, niet bij de verlenging
assert.strictEqual(VL.ondertekening([pdf('Arbeidscontract - x', '2026-05-26 11:30:18')], '2026-05-22', '2026-07-01').getekend, false);
// Geen bestanden / ontbrekende data
assert.strictEqual(VL.ondertekening([], '2026-07-01', '2026-12-21').getekend, false);
assert.strictEqual(VL.ondertekening(null, '', '').getekend, false);

// metHandtekening: alleen "verlengd"-items veranderen
const mk = (mid, start, eind, dagen) => ({ mid, startIso: start, eindIso: eind, dagenTotEinde: dagen, status: 'afgerond', open: false, urgentie: 'grijs', titel: 'Verlengd t/m 2028', vervolg: { start: '', eind: '', vast: false } });
const lijst = [mk('1550459', '2026-07-01', '2027-01-31', 52), mk('1526817', '2026-07-01', '2026-12-21', 11), mk('9', '2026-07-01', '2026-12-12', 2), { mid: '5', status: 'besluit-nodig', open: true }];
VL.metHandtekening(lijst, { 1550459: juana, 1526817: isaac, 9: [] }, {});
assert.strictEqual(lijst[0].status, 'wacht-handtekening'); assert.strictEqual(lijst[0].open, true); assert.strictEqual(lijst[0].urgentie, 'oranje');
assert.strictEqual(lijst[1].status, 'afgerond'); assert.strictEqual(lijst[1].open, false); assert.ok(/getekend/.test(lijst[1].titel));
assert.strictEqual(lijst[2].urgentie, 'rood', 'rood als het nieuwe contract binnen 7 dagen ingaat');
assert.strictEqual(lijst[3].status, 'besluit-nodig');
// Fout bij ophalen bestanden: status blijft ongemoeid
const l2 = [mk('1', '2026-07-01', '2027-01-31', 52)]; VL.metHandtekening(l2, {}, { 1: 'HTTP 500' });
assert.strictEqual(l2[0].status, 'afgerond'); assert.strictEqual(l2[0].handtekening.onbekend, true);
console.log('verlenging-handtekening: OK');
