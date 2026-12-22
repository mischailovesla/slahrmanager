// v0.67.14: Shiftbase-API geeft de dag NA de laatste contractdag; het dashboard rekent met de laatste contractdag
const assert = require('assert');
const SB = require('../netlify/functions/_lib/shiftbase'), KT = require('../netlify/functions/_lib/contracten'), VL = require('../netlify/functions/_lib/verlenging');
const SG = require('../netlify/functions/_lib/signaleringen'), WM = require('../netlify/functions/_lib/winkelmail'), U = require('../netlify/functions/_lib/util');
// Aisa (echte Shiftbase-uitvoer 22-12-2026): scherm 31-12-2026 en 12-05-2027
const ruw = [{ Contract: { user_id: '1', startdate: '2026-07-14', enddate: '2027-01-01' } }, { Contract: { user_id: '1', startdate: '2027-01-01', enddate: '2027-05-13' } }, { Contract: { user_id: '2', startdate: '2024-01-01', enddate: '0000-00-00' } }, { Contract: { user_id: '3', startdate: '2024-01-01', enddate: null } }];
assert.deepStrictEqual(SB.laatsteDag(ruw).map(r => r.Contract.enddate), ['2026-12-31', '2027-05-12', '0000-00-00', null]);
assert.strictEqual(ruw[0].Contract.enddate, '2027-01-01', 'invoer blijft ongemoeid');
// Aanzegtermijn: 31-12 → 30-11, 31-03 → 28-02
const me = (j, m, d) => U.maandEerder(new Date(j, m - 1, d)).toLocaleDateString('sv-SE');
assert.deepStrictEqual([me(2026, 12, 31), me(2027, 3, 31), me(2028, 3, 31), me(2027, 5, 12), me(2027, 1, 31)], ['2026-11-30', '2027-02-28', '2028-02-29', '2027-04-12', '2026-12-31']);
// Precies 6 maanden: wel aanzegplichtig, geen proeftijd
const med = [{ id: '1', naam: 'Zes Maanden', email: 'z@x.nl', winkelNaam: 'AW' }], per = { 1: [{ start: '2027-01-01', eind: '2027-06-30', type: 'Nul uren' }] }, nu = new Date(2027, 4, 20);
let x = VL.overzicht(med, per, {}, [], nu, {}, {})[0];
assert.strictEqual(x.aanzegplichtig, true); assert.strictEqual(x.einddatum, '30-06-2027'); assert.strictEqual(x.wettelijkeDeadline, '30-05-2027'); assert.strictEqual(x.duurMnd, 5.9);
assert.strictEqual(KT.proeftijdEinde(per[1][0]), null);
// Besluit en advies onder de oude datum (dag erna) blijven gevonden; het nieuwe gaat voor
x = VL.overzicht(med, per, { '1|2027-07-01': { besluit: 'niet-verlengen' } }, [], nu, {}, { '1|2027-07-01': { advies: 'niet' } })[0];
assert.strictEqual(x.besluit.besluit, 'niet-verlengen'); assert.strictEqual(x.smAdvies.advies, 'niet');
x = VL.overzicht(med, per, { '1|2027-07-01': { besluit: 'niet-verlengen' }, '1|2027-06-30': { besluit: 'verlengen-vast' } }, [], nu, {}, {})[0];
assert.strictEqual(x.besluit.besluit, 'verlengen-vast');
// Aansluitend vervolg wordt herkend
x = VL.overzicht(med, { 1: [{ start: '2026-11-15', eind: '2027-06-14', type: 'Nul uren' }, { start: '2027-06-15', eind: '2028-06-14', type: 'Nul uren' }] }, {}, [], nu, {}, {})[0];
assert.strictEqual(x.vervolg.start, '15-06-2027'); assert.strictEqual(x.status, 'afgerond');
// Adviestoken: oude link (dag erna) wordt omgezet, nieuwe niet, proeftijd nooit
process.env.UPLOAD_SECRET = process.env.UPLOAD_SECRET || 'test-geheim-test-geheim-test-geheim';
const UP = require('../netlify/functions/_lib/uploads'), dg = new Date().toLocaleDateString('sv-SE');
const tk = o => WM.leesAdviesToken(UP.tekenToken(Object.assign({ s: 'advies', m: '1', n: 'Z', w: '', d: dg, e: '2027-07-01' }, o))).e;
assert.strictEqual(tk({ k: 'verlenging' }), '2027-06-30'); assert.strictEqual(tk({ k: 'verlenging', v: 2 }), '2027-07-01'); assert.strictEqual(tk({ k: 'proeftijd' }), '2027-06-30'); assert.strictEqual(tk({ k: 'proeftijd', v: 2 }), '2027-06-30'); assert.strictEqual(tk({ k: 'proeftijd', v: 3 }), '2027-07-01');
assert.strictEqual(WM.leesAdviesToken(WM.adviesToken({ soort: 'verlenging', mid: 1, eindIso: '2027-06-30', naam: 'Z' })).e, '2027-06-30');
// v0.68.2: laatste dag van de proeftijd
const pe = (start, eind) => { const d = KT.proeftijdEinde({ start, eind, type: 'Nul uren' }); return d && d.toLocaleDateString('sv-SE'); };
assert.deepStrictEqual([pe('2027-01-04', '2027-08-03'), pe('2026-11-29', '2027-06-28'), pe('2027-01-04', ''), pe('2027-02-01', '2027-08-31'), pe('2027-01-31', '2027-08-30'), pe('2027-01-04', '2027-06-30')], ['2027-02-03', '2026-12-28', '2027-03-03', '2027-02-28', '2027-02-27', null]);
const pm = [{ id: '7', naam: 'Proef Tijd', email: '', winkelNaam: 'AW' }], pc = { 7: [{ start: '2026-11-29', eind: '2027-06-28', type: 'Nul uren' }] }, pn = new Date(2026, 11, 22);
let pl = WM.proeftijdLijst(pm, pc, [], [{ medewerker_id: '7', contract_eind: '2026-12-29', advies: 'niet' }], pn)[0];
assert.strictEqual(pl.einddatum, '28-12-2026'); assert.strictEqual(pl.dagen, 6); assert.strictEqual(pl.advies.advies, 'niet');
assert.strictEqual(KT.contractSignalen(pm, pc, pn, {}).find(x => x.soort === 'proeftijd').proeftijdEinde, '28-12-2026');
console.log('contracteind: OK');
