// v0.67.8: aanzegging niet-verlengen op verzoek van de medewerker
const assert = require('assert');
const B = require('../netlify/functions/_lib/brieftemplates');
const T = require('../netlify/functions/_lib/sjablonen');
for (const [naam, tekst] of [['NL', B.AANZEGGING_VERZOEK_NL], ['EN', B.AANZEGGING_VERZOEK_EN]]) {
  assert.ok(tekst.includes('{{Einddatum}}') && tekst.includes('{{BV}}') && tekst.includes('7:668'), naam + ': einddatum, BV en art. 7:668 blijven staan');
  assert.ok(!/bedrijfseconomische|business and\/or organisational/.test(tekst), naam + ': geen "bedrijfseconomische overwegingen"');
  assert.ok(!/WW-uitkering|WW-traject|Unemployment benefit \(WW\)|supporting evidence|bewijsstuk/.test(tekst), naam + ': geen WW-belofte');
  assert.ok(/verzoek|request/.test(tekst), naam + ': noemt het verzoek van de medewerker');
}
assert.notStrictEqual(B.AANZEGGING_VERZOEK_NL, B.AANZEGGING_NL);
assert.ok(B.AANZEGGING_NL.includes('bedrijfseconomische'), 'standaard aanzegging is ongewijzigd');
const v = T.ONTSLAG_TEMPLATES.filter(t => t.variant === 'verzoek');
assert.deepStrictEqual(v.map(t => t.key).sort(), ['aanzegging-verzoek-en', 'aanzegging-verzoek-nl']);
v.forEach(t => { assert.strictEqual(t.type, 'aanzegging'); assert.ok(t.pdf); assert.ok(/^aanzegging/.test(t.key)); assert.ok(!/WW/.test(t.body('Test Persoon', 'SLA BV')), t.key + ': mail zonder WW'); assert.ok(/verzoek|request/.test(t.body('Test Persoon', 'SLA BV'))); });
const html = T.ontslagMailHtml(v[0], 'Test Persoon', 'SLA BV', '24-01-2027'); assert.ok(/op jouw verzoek/.test(html) && !/WW/.test(html) && /24-01-2027/.test(html));
const std = T.ontslagMailHtml(T.ONTSLAG_TEMPLATES.find(t => t.key === 'aanzegging-nl'), 'Test Persoon', 'SLA BV', '24-01-2027'); assert.ok(/WW-traject/.test(std), 'standaardmail ongewijzigd');
console.log('aanzegging-verzoek tests OK');
