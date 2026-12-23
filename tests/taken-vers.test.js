// v0.69.1: contracttaken op het Overzicht komen vers uit Shiftbase, met terugval op de bewaarde uitslag
const assert = require('assert');
const SIG = require('../netlify/functions/_lib/signaleringen'), SB = require('../netlify/functions/_lib/shiftbase'), { verseContracten, voegVersToe } = require('../netlify/functions/taken')._test;
const oud = { sb: SB.sbGet, c: Object.assign({}, SIG.CHECKS) }, zet = (sb, f) => { SB.sbGet = sb; ['verlengingen', 'contractketen', 'aanzegtermijnen'].forEach(n => { SIG.CHECKS[n] = f(n); }); };
const oudeRuns = () => ({ verlengingen: { tijd: 'ochtend', gevonden: [1, 2, 3, 4, 5, 6] }, contractketen: { tijd: 'ochtend', gevonden: [1] }, verzuim: { tijd: 'ochtend', gevonden: [9] } });
let r = oudeRuns(); assert.strictEqual(voegVersToe(r, { verlengingen: [7], contractketen: [], aanzegtermijnen: [] }, 'nu'), true); assert.deepStrictEqual([r.verlengingen, r.contractketen.gevonden, r.verzuim.tijd], [{ tijd: 'nu', gevonden: [7] }, [], 'ochtend']);
r = oudeRuns(); assert.strictEqual(voegVersToe(r, null, 'nu'), false); assert.strictEqual(voegVersToe(r, { verlengingen: [], contractketen: [], aanzegtermijnen: [] }, 'nu'), false); assert.strictEqual(r.verlengingen.gevonden.length, 6);
(async () => {
  const droog = []; zet(async () => [1], n => async d => { droog.push(d); return { gevonden: [n] }; });
  assert.deepStrictEqual(await verseContracten(), { verlengingen: ['verlengingen'], contractketen: ['contractketen'], aanzegtermijnen: ['aanzegtermijnen'] }); assert.deepStrictEqual(droog, [true, true, true], 'altijd droogloop: geen mails');
  zet(async () => { throw new Error('502'); }, () => async () => ({ gevonden: [] })); assert.strictEqual(await verseContracten(), null);
  zet(async () => [], () => async () => ({ gevonden: [] })); assert.strictEqual(await verseContracten(), null);
  zet(async () => [1], () => () => new Promise(() => {})); assert.strictEqual(await verseContracten(20), null, 'te traag');
  SB.sbGet = oud.sb; Object.assign(SIG.CHECKS, oud.c);
  // gelijktijdige aanvragen delen één antwoord, daarna weer opnieuw
  const f = global.fetch, key = process.env.SHIFTBASE_KEY; let n = 0; process.env.SHIFTBASE_KEY = 'x'; global.fetch = async () => { n++; return { ok: true, status: 200, json: async () => ({ data: [n] }) }; };
  await Promise.all([SB.sbGet('users'), SB.sbGet('users')]); assert.strictEqual(n, 1); await SB.sbGet('users'); assert.strictEqual(n, 2); global.fetch = f; if (key === undefined) delete process.env.SHIFTBASE_KEY; else process.env.SHIFTBASE_KEY = key;
  console.log('taken-vers tests OK');
})().catch(e => { console.error('✗ taken-vers.test.js: ' + e.message); process.exitCode = 1; });
