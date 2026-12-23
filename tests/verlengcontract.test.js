// v0.69.0: verlengingscontract — 36 maanden, tekst, loon, status en plan voor Shiftbase
const assert = require('assert');
const VL = require('../netlify/functions/_lib/verlenging'), VC = require('../netlify/functions/_lib/verlengcontract'), CM = require('../netlify/functions/_lib/contractmaatwerk');
const vandaag = new Date(2026, 11, 23), med = [{ id: '7', naam: 'Fien Voorbeeld', email: 'f@x.nl', winkelNaam: 'De Pijp', winkelCode: 'CB', functie: 'Sla maker', adres: 'Straat 1, 1011 AA Amsterdam', gebDatum: '' }];
const cons = [{ start: '2025-06-30', eind: '2026-01-29', type: 'Nul uren' }, { start: '2026-01-30', eind: '2027-01-29', type: 'Nul uren' }];
const bes = x => ({ '7|2027-01-29': Object.assign({ id: 'b1', besluit: 'verlengen-tijdelijk', nieuwe_eind: '2028-05-29', besloten_op: '2026-12-22' }, x) });
const ov = (b, extra) => VL.overzicht(med, { 7: cons.concat(extra || []) }, b, [], vandaag)[0];

// 36 maanden vanaf het eerste contract
assert.strictEqual(VL.ketenGrens('2025-06-30'), '2028-06-29'); assert.strictEqual(VL.ketenGrens('2024-02-29'), '2027-02-27');
let it = ov(bes()); assert.strictEqual(it.keten.grens, '2028-06-29'); assert.strictEqual(it.status, 'wacht-shiftbase'); assert.strictEqual(it.contract, null);
const chk = (nieuweEind, x) => VL.controleer(Object.assign({ besluit: 'verlengen-tijdelijk', nieuweEind }, x), it);
chk('2028-06-29'); assert.throws(() => chk('2028-06-30'), e => e.ketenVol && /29-06-2028/.test(e.message)); chk('2028-07-28', { bevestigVol: 1 });
// te lang vervolgcontract dat al in Shiftbase staat
assert.strictEqual(ov(bes(), [{ start: '2027-01-30', eind: '2028-07-28', type: 'Nul uren' }]).status, 'van-rechtswege-vast');
assert.strictEqual(ov(bes(), [{ start: '2027-01-30', eind: '2028-05-29', type: 'Nul uren' }]).status, 'afgerond');

// status na versturen, tekenen, intrekken en plaatsen; geen bedrag naar de browser
const vs = { contract_verstuurd_op: '2026-12-23T10:00:00Z', contract_teken_id: 't', contract_gegevens: { start: '2027-01-30', eind: '2028-05-29', bedrag: '15.29' } };
assert.strictEqual(ov(bes(Object.assign({ _teken: { status: 'wacht' } }, vs))).status, 'wacht-tekenen');
it = ov(bes(Object.assign({ _teken: { status: 'getekend', op: '2026-12-24' } }, vs))); assert.strictEqual(it.status, 'zet-shiftbase'); assert.ok(!/15\.29/.test(JSON.stringify(it)));
assert.strictEqual(ov(bes(Object.assign({ _teken: { status: 'ingetrokken' } }, vs))).status, 'wacht-shiftbase');
it = ov(bes(Object.assign({ _teken: { status: 'getekend', op: '2026-12-24' }, shiftbase_contract_id: '9' }, vs)), [{ start: '2027-01-30', eind: '2028-05-29', type: 'Nul uren' }]);
VL.metHandtekening([it], {}, {}); assert.strictEqual(it.status, 'afgerond'); assert.ok(/getekend op 24-12-2026/.test(it.titel));

// formulier en tekst: oproep, tijdelijk
it = ov(bes());
const inv = { functie: 'SLA_MAKER', vorm: 'oproep', winkel: 'CB', geboortedatum: '2003-05-01', adres: 'Straat 1', postcodePlaats: '1011 AA Amsterdam', teken: 'jop' };
const F = (x, i, w) => VC.formulier({ item: i || it, uurloonNu: w == null ? 15.29 : w, invoer: Object.assign({}, inv, x) });
let f = F(); assert.deepStrictEqual(f.fouten, []); assert.deepStrictEqual([f.p.startdatum, f.p.einddatum, f.p.maanden, f.p.bedrag], ['2027-01-30', '2028-05-29', '16', '15.29']);
assert.ok(f.let_op.some(x => /7:628a/.test(x)));
let b = CM.bouw(f.p); assert.deepStrictEqual(b.fouten, []);
['VERLENGING ARBEIDSOVEREENKOMST', 'Artikel 1 Verlenging en duur', 'gaat in op 30-01-2027', 'van rechtswege op 29-05-2028', '16 maanden', 'artikel 7:672 BW', 'Artikel 3 Aanzegging', '9,6 procent', 'cao Horeca 2025-2026', '€ 15,29'].forEach(x => assert.ok(b.tekst.includes(x), x));
assert.ok(!/roeftijd|7:628 lid 5|\{\{ART/.test(b.tekst)); assert.ok(/^Verlenging arbeidsovereenkomst Sla maker/.test(b.titel)); assert.throws(() => CM.terugLezen(b.tekst), /Contractverlenging/);
assert.ok(F({ geboortedatum: '' }).fouten.length && F({ uurloon: '12' }).fouten.length && F({ winkel: '' }).fouten.length);
assert.strictEqual(F({}, null, 14.71).p.bedrag, '15.29', 'nooit onder het minimumloon'); assert.strictEqual(F({}, null, 16.1).p.bedrag, '16.10');
// Sla maker met vaste uren; Store Manager; vast contract
b = CM.bouw(F({ vorm: 'vast', uren: '24' }).p); assert.ok(/gemiddeld 24 uur per week\. Werknemer werkt volgens een rooster/.test(b.tekst) && !/indien opgeroepen/.test(b.tekst));
f = F({ functie: 'SM', uren: '32', bedrag: '3.250' }); assert.deepStrictEqual(f.fouten, []); assert.strictEqual(f.p.bedrag, '3250.00'); assert.ok(/€ 2\.736,84/.test(CM.bouw(f.p).tekst));
assert.ok(/minimumloon/.test(F({ functie: 'JUNIOR_SM', uren: '32', bedrag: '2500' }).fouten.join()));
const vastItem = ov(bes({ besluit: 'verlengen-vast', nieuwe_eind: '' })); f = F({}, vastItem); b = CM.bouw(f.p);
assert.ok(/voortgezet voor onbepaalde tijd/.test(b.tekst) && !/Aanzegging bij voorbaat|van rechtswege op/.test(b.tekst)); assert.strictEqual(f.gegevens.eind, '');
// nieuw contract (geen verlenging) blijft zoals het was
b = CM.bouw(Object.assign({}, F().p, { verlenging: false })); assert.ok(/^\*\*ARBEIDSOVEREENKOMST/.test(b.tekst) && /7:628 lid 5/.test(b.tekst));
// ketenfout bij versturen
assert.ok(/36 maanden/.test(VC.ketenFout(ov(bes({ nieuwe_eind: '2028-07-29' }))))); assert.strictEqual(VC.ketenFout(it), ''); assert.strictEqual(VC.ketenFout(vastItem), '');

// plan voor Shiftbase
const k = (id, uid, s, e, x) => ({ Contract: Object.assign({ id, user_id: uid, startdate: s, enddate: e, department_id: '100', contract_type_id: '1', function: 'SLA maker', wage: '15.29', wage_tax: true, contract_hours: '0', mo: '0', time_off_accrual: { abc: 0.09 } }, x) });
const types = [{ ContractType: { id: '1', name: 'Nul uren' } }, { ContractType: { id: '2', name: 'Vaste uren' } }], sb = { types, users: [{ User: { id: '7' } }], contracten: [k('1', '7', '2025-06-30', '2026-01-29'), k('2', '7', '2026-01-30', '2027-01-29'), k('3', '8', '2026-01-01', null, { contract_type_id: '2', time_off_accrual: { v: 1 } })] };
const g = F().gegevens, P = (x, s) => VC.plan({ item: it, gegevens: Object.assign({}, g, x), sb: Object.assign({}, sb, s), vandaag: '2026-12-23' });
let p = P(); assert.deepStrictEqual(p.fouten, []); assert.deepStrictEqual([p.payload.user_id, p.payload.startdate, p.payload.enddate, p.payload.contract_type_id, p.payload.wage, p.payload.mo], ['7', '2027-01-30', '2028-05-30', '1', '15.29', 0]); assert.deepStrictEqual(p.payload.time_off_accrual, { abc: 0.09 });
assert.strictEqual(P({ eind: '' }).payload.enddate, null);
p = P({ vorm: 'vast', uren: '24' }); assert.strictEqual(p.payload.contract_type_id, '2'); assert.deepStrictEqual(p.payload.time_off_accrual, { v: 1 }); assert.strictEqual(p.payload.mo, 4.8);
assert.ok(/al een contract/.test(P({}, { contracten: sb.contracten.concat(k('4', '7', '2027-01-30', '2028-07-28')) }).fouten[0])); assert.ok(P({ start: '2027-02-01' }).fouten.length); assert.ok(P({ functie: 'SM', vorm: 'vast', uren: '32' }).fouten.length);
// voorinvulling
const v = VC.voorstel({ item: it, m: med[0], rij: VC.huidigeRij(sb.contracten, '7', '2027-01-29'), types, gegevens: { geboortedatum: '01-05-2003' } });
assert.deepStrictEqual([v.functie, v.vorm, v.adres, v.postcodePlaats, v.geboortedatum, v.start], ['SLA_MAKER', 'oproep', 'Straat 1', '1011 AA Amsterdam', '2003-05-01', '2027-01-30']);
assert.ok(/tot en met 29-05-2028/.test(VC.mail('Fien Voorbeeld', g, 'SLA', 'https://x').text) && /vast contract/.test(VC.mail('Fien', Object.assign({}, g, { eind: '' }), 'SLA', 'https://x').text));
console.log('verlengcontract tests OK');
