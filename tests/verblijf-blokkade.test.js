// v0.67.8: verblijfsdocument blokkeert Contract op maat bij TWV / niet toegestaan / verlopen
const assert = require('assert');
const { verblijfBlokkadeUit } = require('../netlify/functions/_lib/indienstcontrole');
const nu = new Date('2026-12-18T12:00:00');
const form = (naam, email, verblijf, extra) => ({ naam, gegevens: Object.assign({ email, nationaliteit: 'JP', euer: false, datumIndienst: '11-01-2027', verblijf: Object.assign({ document: true }, verblijf) }, extra) });
const F = {
  'sb:1:indienst': form('Test Student', 'student@example.com', { type: 'vergunning', arbeid: 'twv', geldigTot: '06-09-2027', student: true }),
  'sb:2:indienst': form('Vrij Persoon', 'vrij@example.com', { type: 'vergunning', arbeid: 'vrij', geldigTot: '01-01-2028' }),
  'sb:3:indienst': form('Oud Document', 'oud@example.com', { type: 'vergunning', arbeid: 'vrij', geldigTot: '01-01-2026' }),
  'sb:4:indienst': { naam: 'Europeaan', gegevens: { email: 'eu@example.com', nationaliteit: 'NL', euer: true } },
  'sb:5:indienst': form('Niet Toegestaan', 'niet@example.com', { type: 'vergunning', arbeid: 'niet', geldigTot: '01-01-2028' })
};
const soorten = r => r.redenen.map(x => x.soort);
assert.deepStrictEqual(soorten(verblijfBlokkadeUit(F, 'Test Student', 'student@example.com', nu)), ['wav-twv'], 'TWV blokkeert');
assert.deepStrictEqual(soorten(verblijfBlokkadeUit(F, 'Anders Gespeld', 'niet@example.com', nu)), ['wav-niet'], 'match op e-mail, niet toegestaan');
assert.deepStrictEqual(soorten(verblijfBlokkadeUit(F, 'Oud Document', '', nu)), ['wav-verlopen'], 'match op naam, verlopen');
assert.strictEqual(verblijfBlokkadeUit(F, 'Vrij Persoon', 'vrij@example.com', nu).redenen.length, 0, 'vrij toegestaan: geen blokkade (wel controle-signaal)');
assert.strictEqual(verblijfBlokkadeUit(F, 'Europeaan', 'eu@example.com', nu).redenen.length, 0, 'EU: geen blokkade');
const onbekend = verblijfBlokkadeUit(F, 'Niemand', 'niemand@example.com', nu); assert.ok(!onbekend.bekend && !onbekend.redenen.length, 'geen formulier: geen blokkade, wel bekend=false');
// v0.67.9: startdatum uit het aanbod telt (document geldig tot 06-09-2027), en niet-blokkerende signalen in 'aandacht'
F['sb:6:indienst'] = form('Later Start', 'later@example.com', { type: 'vergunning', arbeid: 'vrij', geldigTot: '01-03-2027' });
assert.strictEqual(verblijfBlokkadeUit(F, 'Later Start', '', nu).redenen.length, 0); assert.deepStrictEqual(soorten(verblijfBlokkadeUit(F, 'Later Start', '', nu, '01-04-2027')), ['wav-verlopen']);
assert.ok(verblijfBlokkadeUit(F, 'Vrij Persoon', 'vrij@example.com', nu).aandacht.some(x => x.soort === 'wav-echt'));
console.log('verblijf-blokkade tests OK');
