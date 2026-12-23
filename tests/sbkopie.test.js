// v0.72.0: de kopie van Shiftbase geeft dezelfde medewerkers als live, en bevat geen gevoelige velden
const assert = require('assert');
const K = require('../netlify/functions/_lib/sbkopie'), SB = require('../netlify/functions/_lib/shiftbase');
const dag = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), G = 'GEHEIM';
const u = (id, extra) => ({ User: Object.assign({ id, first_name: 'Anna', prefix: 'de', last_name: 'Test' + id, email: 't' + id + '@x.nl', startdate: dag(-300), enddate: '0000-00-00', birthdate: '2004-03-0' + id, street_address: 'Kade 1', post_code: '1000 AA', city: 'Amsterdam', employee_nr: '10' + id, phone_nr: G, mobile_nr: G, bsn: G, social_security_number: G, iban: G, bank_account: G }, extra), Team: [{ id: '5', name: 'SLA Zuidas', department_id: '1', manager: G }] });
const ruw = {
  users: [u('1'), u('2', { enddate: dag(-90) }), u('3', { anonymized: true }), u('4', { birthdate: undefined, date_of_birth: '2009-01-02' })],
  contracts: [['1', -300, -91], ['1', -90, 100], ['2', -300, -90], ['4', -10, 200]].map(([uid, a, b], i) => ({ Contract: { id: 'c' + i, user_id: uid, startdate: dag(a), enddate: dag(b), function: 'SLA maker', contract_type_id: '7', contract_hours: '12', department_id: '1', wage: G, salary: G, hourly_wage: G, ContractType: i ? undefined : { id: '7', name: 'Bepaalde tijd', x: G } } })),
  contract_types: [{ ContractType: { id: '7', name: 'Bepaalde tijd', x: G } }]
};
const s = JSON.parse(JSON.stringify(K.slank(ruw)));
assert.ok(!JSON.stringify(s).includes(G), 'geen loon, BSN, IBAN of telefoon in de kopie');
assert.strictEqual(s.users.length, 3, 'geanonimiseerde medewerkers niet bewaren');
const weg = s.users.find(x => x.User.id === '2').User; assert.ok(!weg.street_address && !weg.birthdate, 'uit dienst: geen adres of geboortedatum');
const lijst = b => SB.verwerk(b.users, b.contracts, { 7: 'Bepaalde tijd' }).map(m => Object.assign({}, m, { pnr: m.pnr, gebDatum: m.gebDatum }));
assert.ok(lijst(ruw).length >= 2); assert.deepStrictEqual(lijst(s), lijst(ruw), 'zelfde medewerkerslijst als live');
console.log('✓ sbkopie');
