// v0.67.8: loonheffing zonder e-mail (ingevuld vóór het indienstformulier) hoort toch bij het dossier
const assert = require('assert');
const D = require('../netlify/functions/_lib/data');
const z = D.zoekDoc;
assert.ok(z, 'zoekDoc moet geëxporteerd zijn');
const dl = { byEmail: { 'a@x.nl': { loon: '', indienst: 'sb:1:indienst' } }, byNaam: { 'paula kubacka': { loon: 'sb:2:loon', indienst: 'sb:1:indienst' } } };
const r = z(dl, 'Paula Kubacka', 'a@x.nl');
assert.strictEqual(r.loon, 'sb:2:loon'); assert.strictEqual(r.indienst, 'sb:1:indienst');
assert.strictEqual(z({ byEmail: { 'a@x.nl': 'u1' }, byNaam: { 'p k': 'u2' } }, 'P K', 'a@x.nl'), 'u1');
assert.strictEqual(z({ byEmail: {}, byNaam: { 'p k': 'u2' } }, 'P K', 'a@x.nl'), 'u2');
assert.strictEqual(z({ byEmail: {}, byNaam: {} }, 'P K', ''), null);
console.log('zoekdoc tests OK');
