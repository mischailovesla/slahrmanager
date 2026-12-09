// v0.62.0: verjaardagen + vakantie van store managers op het Overzicht
const assert = require('assert');
const SM = require('../netlify/functions/_lib/storemanagers');
const C = require('../netlify/functions/_lib/config');
const managers = [
  { id: '1', naam: 'Anna Maeda', email: 'a@x.nl', winkelNaam: 'Zuidas', verjaardag: '2026-12-09' },
  { id: '2', naam: 'Puck Hermans', email: 'p@x.nl', winkelNaam: 'Voorstraat', verjaardag: '2026-12-24' },
  { id: '3', naam: 'Amber Tomas', email: 't@x.nl', winkelNaam: 'Ceintuurbaan', verjaardag: '2027-03-01' },
  { id: '4', naam: 'Zonder Datum', email: '', winkelNaam: '', verjaardag: '' }
];
const ab = (user, van, tot, status, optie, extra) => Object.assign({ Absentee: { user_id: user, startdate: van, enddate: tot, status, absentee_option_id: optie || C.VAKANTIE_OPTION_ID } }, extra || {});
const abs = [
  ab('1', '2026-12-07', '2026-12-11', 'Approved'),            // loopt nu
  ab('2', '2026-12-28', '2027-01-04', 'Pending'),             // aangevraagd
  ab('3', '2026-12-01', '2026-12-05', 'Approved'),            // voorbij
  ab('3', '2027-03-20', '2027-03-27', 'Approved'),            // te ver weg (>90 dagen)
  ab('2', '2026-12-15', '2026-12-16', 'Declined'),            // afgewezen
  ab('2', '2026-12-18', '2026-12-18', 'Approved', '1019458'), // ziek, geen vakantie
  ab('99', '2026-12-20', '2026-12-22', 'Approved'),           // geen store manager
  { Absentee: { user_id: '1', startdate: '2026-12-30', enddate: '2026-12-31', status: 'Approved', absentee_option_id: C.VAKANTIE_OPTION_ID, deleted: true } }
];
const r = SM.bereken(managers, abs, '2026-12-09');
assert.deepStrictEqual(r.verjaardagen.map(x => x.naam + ':' + x.over), ['Anna Maeda:0', 'Puck Hermans:15'], 'verjaardagen binnen 30 dagen, gesorteerd');
assert.strictEqual(r.vakantie.length, 2, 'alleen goedgekeurde/aangevraagde vakantie van store managers in het venster');
assert.deepStrictEqual(r.vakantie.map(x => x.naam + ':' + x.status), ['Anna Maeda:goedgekeurd', 'Puck Hermans:aangevraagd']);
assert.strictEqual(r.vakantie[0].nu, true, 'lopende vakantie = nu weg');
assert.strictEqual(r.vakantie[0].dagen, 5);
assert.strictEqual(r.vakantie[1].dagen, 8);
assert.ok(!('leeftijd' in r.verjaardagen[0]) && !('geboortedatum' in r.verjaardagen[0]), 'geen leeftijd/geboortedatum naar buiten');
assert.deepStrictEqual(SM.bereken([], [], '2026-12-09').vakantie, []);
