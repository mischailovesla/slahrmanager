// v0.60.4: herintreder (nieuw contract na onderbreking, zelfde Shiftbase-account) telt als nieuwe medewerker
const assert = require('assert');
const SB = require('../netlify/functions/_lib/shiftbase');
const SG = require('../netlify/functions/_lib/signaleringen');
const vandaag = new Date(2026, 10, 10); // 10-11-2026
const user = (id, naam) => ({ User: { id, first_name: naam, last_name: 'Test', email: naam.toLowerCase() + '@x.nl', enddate: '0000-00-00' }, Team: [] });
const con = (uid, sd, ed) => ({ Contract: { user_id: uid, startdate: sd, enddate: ed || '0000-00-00', contract_type_id: '' } });
const med = SB.verwerk(
  [user('1', 'Herintreder'), user('2', 'Doorlopend'), user('3', 'Open'), user('4', 'Nieuw')],
  [con('1', '2024-01-31', '2024-12-17'), con('1', '2024-12-17', '2026-04-17'), con('1', '2026-11-02', '2027-06-01'),   // gap 199 dagen
   con('2', '2025-01-01', '2026-06-30'), con('2', '2026-07-01', '2027-06-30'),                                         // aansluitend: geen herstart
   con('3', '2024-01-01'), con('3', '2026-11-02', '2027-01-01'),                                                       // eerste contract onbepaald: geen herstart
   con('4', '2026-11-05', '2027-05-05')]);
const per = n => med.find(m => m.naam.startsWith(n));
assert.strictEqual(per('Herintreder').indienst, '31-01-2024');
assert.strictEqual(per('Herintreder').herstart, '02-11-2026');
assert.strictEqual(per('Doorlopend').herstart, '');
assert.strictEqual(per('Open').herstart, '');
assert.strictEqual(per('Nieuw').herstart, '');
// zonder uitnodiging: herintreder en echte nieuwe worden gevonden, doorlopende contracten niet
let n = SG.vindNieuweMedewerkers(med, {}, {}, vandaag).map(p => p.naam);
assert.deepStrictEqual(n.sort(), ['Herintreder Test', 'Nieuw Test']);
assert.strictEqual(SG.vindNieuweMedewerkers(med, {}, {}, vandaag).find(p => p.naam === 'Herintreder Test').start, '02-11-2026');
// oude loonheffingsrij (vorige dienstperiode) blokkeert de herintreder niet; een rij ná de herstart wel
n = SG.vindNieuweMedewerkers(med, { 'herintreder@x.nl': '15-02-2024 10:00' }, {}, vandaag).map(p => p.naam);
assert.ok(n.includes('Herintreder Test'));
n = SG.vindNieuweMedewerkers(med, { 'herintreder@x.nl': '07-11-2026 10:00' }, {}, vandaag).map(p => p.naam);
assert.ok(!n.includes('Herintreder Test'));
// zonder herstart blijft elke bestaande rij blokkeren (gedrag ongewijzigd, ook bij een datum)
n = SG.vindNieuweMedewerkers(med, { 'nieuw@x.nl': '06-11-2026 10:00' }, {}, vandaag).map(p => p.naam);
assert.ok(!n.includes('Nieuw Test'));
console.log('herintreder: OK');
