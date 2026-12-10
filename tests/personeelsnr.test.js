// v0.63.0: personeelsnummer ontbreekt in Shiftbase
const assert = require('assert');
const P = require('../netlify/functions/_lib/personeelsnr');
const LR = require('../netlify/functions/_lib/loonronde');
const mw = (naam, indienst, pnr, extra) => { const m = Object.assign({ id: naam, naam, email: '', winkelNaam: 'Zuidas', indienst, contractEinde: '' }, extra || {}); Object.defineProperty(m, 'pnr', { value: pnr || '', enumerable: false }); return m; };
const v = new Date(2026, 11, 10);
const r = P.zonderNummer([
  mw('Oud Zonder', '01-09-2026', ''),          // 100 dagen, geen nummer → rood
  mw('Net Gestart', '08-12-2026', ''),         // 2 dagen: wachttijd
  mw('Week Oud', '03-12-2026', ''),            // 7 dagen → oranje
  mw('Heeft Nummer', '01-09-2026', '104201'),  // klaar
  mw('Zonder Start', '', ''),                  // geen startdatum
  mw('Contract Voorbij', '01-01-2026', '', { contractEinde: '30-11-2026' })
], v);
assert.deepStrictEqual(r.map(x => x.naam + ':' + x.dagen + ':' + x.laat), ['Oud Zonder:100:true', 'Week Oud:7:false']);
assert.strictEqual(LR.pnrVan({ employee_nr: ' 104201 ' }), '104201');
assert.strictEqual(LR.pnrVan({ employee_nr: '0', id: '5' }), '');
const CF = require('../netlify/functions/_lib/config');
assert.ok(CF.CHECKLIST_ONBOARDING.some(s => s.key === 'personeelsnr'), 'onboarding-stap personeelsnummer');
