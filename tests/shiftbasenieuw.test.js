// v0.67.11: nieuwe medewerker in Shiftbase zetten — plan (puur): team, rechten, loon, uren, dubbele accounts
const assert = require('assert');
const SN = require('../netlify/functions/_lib/shiftbasenieuw');
const dag = '2026-12-22', KP = SN.afdelingVan('KP'), CB = SN.afdelingVan('CB'); assert.ok(KP && CB); assert.strictEqual(SN.afdelingVan('HO'), '');
const u = (id, naam, dept, team, groep, x) => ({ User: Object.assign({ id, first_name: naam, last_name: 'Collega', email: naam.toLowerCase() + '@x.nl', enddate: null }, x), Team: [{ id: 'F1', department_id: dept, name: 'Flexpool' }, { id: team, department_id: dept, name: 'SLA team ' + team }], UsersGroup: [{ department_id: dept, group_id: groep }] });
const k = (user_id, dept, type, functie, x) => ({ Contract: Object.assign({ user_id, department_id: dept, contract_type_id: type, function: functie, startdate: '2026-01-01', enddate: null, wage_tax: true, time_off_accrual: type === '2' ? { abc: 0.0961 } : [] }, x) });
const sb = { types: [{ ContractType: { id: '1', name: 'Nul uren' } }, { ContractType: { id: '2', name: 'Vaste uren' } }],
  users: [u('10', 'An', KP, 'T1', 'G-maker'), u('11', 'Bo', KP, 'T1', 'G-maker'), u('12', 'Cis', KP, 'T1', 'G-sm'), u('13', 'Daan', CB, 'T2', 'G-sm'), u('14', 'Oud', KP, 'T1', 'G-admin', { enddate: '2025-01-01' })],
  contracten: [k('10', KP, '1', 'SLA maker'), k('11', KP, '1', 'Sla-maker'), k('12', KP, '2', 'Store Manager'), k('13', CB, '2', 'Store Manager'), k('14', KP, '1', 'Sla maker', { enddate: '2025-01-01' })] };
const g = { geboortedatum: '01-05-2000', adres: 'Straat 1', postcode: '1011 AA', woonplaats: 'Amsterdam', mobiel: '0612345678', bsn: '123456782', iban: 'NL00' };
const r = (c, x) => Object.assign({ voornaam: 'Test', tussenvoegsel: 'van', achternaam: 'Persoon', email: 'nieuw@x.nl', taal: 'NL', winkel_code: 'KP', contract_gegevens: Object.assign({ functie: 'SLA_MAKER', vorm: 'oproep', uren: '', loonsoort: 'uur', bedrag: '15.29', start: '2027-01-11', eind: '2027-08-10' }, c) }, x);
// Sla maker
let p = SN.plan(r(), g, sb, dag); assert.deepStrictEqual(p.fouten, [], p.fouten.join()); let c = p.payload.Contract[0];
assert.deepStrictEqual([c.contract_type_id, c.wage, c.startdate, c.enddate, c.mo, c.fr, c.department_id, c.wage_tax], ['1', '15.29', '2027-01-11', '2027-08-10', 0, 0, KP, true]); assert.ok(!('time_off_accrual' in c));
assert.deepStrictEqual(p.payload.Team, ['T1']); assert.deepStrictEqual(p.payload.UsersGroup, [{ department_id: KP, group_id: 'G-maker' }]); assert.strictEqual(p.payload.User.birthdate, '2000-05-01');
assert.ok(!/123456782|NL00/.test(JSON.stringify(p.payload)), 'geen BSN/IBAN'); assert.ok(!('ssn' in p.payload.User) && !('banknr' in p.payload.User));
// Store Manager: maandsalaris → uurloon zoals Shiftbase, uren verdeeld, onbepaald, rechten van store managers
p = SN.plan(r({ functie: 'SM', vorm: 'vast', uren: '32', loonsoort: 'maand', bedrag: '3000', eind: '' }), g, sb, dag); assert.deepStrictEqual(p.fouten, [], p.fouten.join()); c = p.payload.Contract[0];
assert.strictEqual(c.wage, '18.22'); assert.strictEqual(c.enddate, null); assert.strictEqual(Math.round((c.mo + c.tu + c.we + c.th + c.fr) * 100), 3200); assert.strictEqual(p.payload.UsersGroup[0].group_id, 'G-sm'); assert.deepStrictEqual(c.time_off_accrual, { abc: 0.0961 });
const d = SN.dagen(24.5); assert.strictEqual(Math.round((d.mo * 4 + d.fr) * 100), 2450);
// geen junior bekend: niet gokken
assert.ok(SN.plan(r({ functie: 'JUNIOR_SM', vorm: 'vast', uren: '32', loonsoort: 'maand', bedrag: '2600' }), g, sb, dag).fouten.some(f => /Geen collega/.test(f)));
// zonder rechten in de lijst: stoppen
assert.ok(SN.plan(r(), g, Object.assign({}, sb, { users: sb.users.map(x => ({ User: x.User, Team: x.Team })) }), dag).fouten.some(f => /toegangsrechten/.test(f)));
// dubbel: op e-mail, op naam + geboortedatum, en inactief account
p = SN.plan(r({}, { email: 'AN@x.nl' }), g, sb, dag); assert.ok(p.bestaat.actief && !p.payload && p.fouten.length === 1);
assert.strictEqual(SN.plan(r(), g, Object.assign({}, sb, { users: sb.users.concat({ User: { id: '99', first_name: 'test', prefix: 'van', last_name: 'persoon', email: 'oud@x.nl', birthdate: '2000-05-01' } }) }), dag).bestaat.id, '99');
p = SN.plan(r({}, { email: 'oud@x.nl' }), g, sb, dag); assert.ok(!p.bestaat.actief && /inactief/.test(p.fouten[0]));
// contract zonder bewaarde gegevens, en winkel zonder afdeling
assert.ok(SN.plan(r({}, { contract_gegevens: null }), g, sb, dag).fouten.length); assert.ok(SN.plan(r({}, { winkel_code: 'HO' }), g, sb, dag).fouten.length);
module.exports = { sb, g, r };
console.log('shiftbasenieuw tests OK');
