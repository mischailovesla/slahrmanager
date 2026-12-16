// v0.65.0: nieuwe medewerker + wizard — validatie, token met medewerker-id, bestandstype-controle, voortgang, herinneringen
const assert = require('assert');
const N = require('../netlify/functions/_lib/nieuwemw.js'), ID = require('../netlify/functions/_lib/identiteit.js'), U = require('../netlify/functions/_lib/uploads.js');
const nu = new Date(2026, 11, 16, 12);
const goed = { voornaam: ' Test ', tussenvoegsel: 'van', achternaam: 'Persoon', email: 'Test@Voorbeeld.NL ', winkel: 'kp', taal: 'en' };

// --- validatie ---
let v = N.valideer(goed, nu);
assert.ok(v.ok, JSON.stringify(v.fouten)); assert.strictEqual(v.schoon.email, 'test@voorbeeld.nl'); assert.strictEqual(v.schoon.winkel, 'KP'); assert.strictEqual(v.schoon.taal, 'EN'); assert.strictEqual(v.schoon.voornaam, 'Test');
assert.deepStrictEqual(v.schoon.aanbod, {}); assert.strictEqual(N.naamVan({ voornaam: 'Test', tussenvoegsel: 'van', achternaam: 'Persoon' }), 'Test van Persoon');
v = N.valideer({ voornaam: '', achternaam: 'X1', email: 'geen', winkel: 'ZZ', taal: 'FR' }, nu);
assert.deepStrictEqual(Object.keys(v.fouten).sort(), ['achternaam', 'email', 'taal', 'voornaam', 'winkel'].sort(), JSON.stringify(v.fouten));
// aanbod: oproep forceert 0 uren; vaste uren vereist uren; einddatum na start; onbepaald wist einddatum
v = N.valideer(Object.assign({}, goed, { aanbod: { functie: 'SLA_MAKER', startdatum: '2027-01-04', vorm: 'oproep', uren: '20', duur: 'bepaald', einddatum: '2027-07-31' } }), nu);
assert.ok(v.ok, JSON.stringify(v.fouten)); assert.strictEqual(v.schoon.aanbod.uren, '0'); assert.strictEqual(v.schoon.aanbod.einddatum, '2027-07-31');
v = N.valideer(Object.assign({}, goed, { aanbod: { functie: 'SM', startdatum: '04-01-2027', vorm: 'vaste_uren', uren: '38,5', duur: 'onbepaald', einddatum: '2020-01-01' } }), nu);
assert.ok(v.ok, JSON.stringify(v.fouten)); assert.strictEqual(v.schoon.aanbod.uren, '38.5'); assert.strictEqual(v.schoon.aanbod.einddatum === '', true); assert.strictEqual(v.schoon.aanbod.startdatum, '2027-01-04');
v = N.valideer(Object.assign({}, goed, { aanbod: { functie: 'SM', startdatum: '2027-01-04', vorm: 'vaste_uren', uren: '', duur: 'bepaald', einddatum: '2027-01-01' } }), nu);
assert.strictEqual(v.fouten['aanbod.uren'], 'leeg'); assert.strictEqual(v.fouten['aanbod.einddatum'], 'voor-start');
v = N.valideer(Object.assign({}, goed, { aanbod: { functie: 'DIRECTEUR', startdatum: '2031-01-01', vorm: 'vaste_uren', uren: '60' } }), nu);
assert.strictEqual(v.fouten['aanbod.functie'], 'ongeldig'); assert.strictEqual(v.fouten['aanbod.startdatum'], 'bereik'); assert.strictEqual(v.fouten['aanbod.uren'], 'uren');

// --- token: zelfde soort 'loon' als de losse links, plus m; oude pagina's lezen alleen s en n ---
const r = { id: 'abc-123', voornaam: 'Test', achternaam: 'Persoon', taal: 'NL', winkel_code: 'KP' };
const tok = U.leesToken(N.maakToken(r));
assert.strictEqual(tok.s, 'loon'); assert.strictEqual(tok.n, 'Test Persoon'); assert.strictEqual(tok.m, 'abc-123');
assert.ok(/\/wizard\.html\?t=/.test(N.wizardLink(r)));
assert.throws(() => U.leesToken(N.maakToken(r).slice(0, -2) + 'xx'));

// --- bestandstype: echte bytes tellen, niet het mimetype van de browser ---
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]), png = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(16)]);
const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(16)]), heic = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypheic'), Buffer.alloc(16)]), exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(40)]);
assert.strictEqual(ID.magic(jpg), 'jpeg'); assert.strictEqual(ID.magic(png), 'png'); assert.strictEqual(ID.magic(pdf), 'pdf'); assert.strictEqual(ID.magic(heic), 'heic'); assert.strictEqual(ID.magic(exe), ''); assert.strictEqual(ID.magic(Buffer.alloc(3)), '');
assert.ok(ID.mimeKlopt('image/jpeg', jpg)); assert.ok(ID.mimeKlopt('image/heif', heic)); assert.ok(!ID.mimeKlopt('image/jpeg', exe)); assert.ok(!ID.mimeKlopt('application/pdf', jpg)); assert.ok(!ID.mimeKlopt('application/zip', exe));
assert.throws(() => ID.controleer({ mime: 'image/jpeg', bytes: 0 })); assert.throws(() => ID.controleer({ mime: 'text/html', bytes: 10 })); assert.throws(() => ID.controleer({ mime: 'image/png', bytes: ID.MAX_BYTES + 1 }));
ID.controleer({ mime: 'application/pdf', bytes: 1000 });
assert.ok(!ID.SOORTEN.rijbewijs); assert.deepStrictEqual(Object.keys(ID.SOORTEN).sort(), ['kaart', 'paspoort']);
// compleet = beide kanten van het gekozen soort
assert.ok(!ID.compleet({ id_type: 'kaart', id_bestanden: [{ key: 'id1' }] })); assert.ok(ID.compleet({ id_type: 'kaart', id_bestanden: [{ key: 'id1' }, { key: 'id2' }] })); assert.ok(!ID.compleet({ id_type: null, id_bestanden: [] }));
// bewaartermijn: 31 december van het vijfde jaar na het jaar van uitdiensttreding
assert.strictEqual(ID.bewaarTot('2026-03-15'), '2031-12-31'); assert.strictEqual(ID.bewaarTot('2026-12-31'), '2031-12-31'); assert.strictEqual(ID.bewaarTot('onzin'), '');

// --- voortgang uit uploads en ID ---
const up = [{ bestanden: [{ key: 'indienst' }] }], idKlaar = { id_type: 'paspoort', id_bestanden: [{ key: 'id1' }, { key: 'id2' }] };
assert.deepStrictEqual(N.voortgangUit(idKlaar, up), { gegevens: true, id: true, loon: false });
assert.ok(!N.klaar(N.voortgangUit(idKlaar, up))); assert.ok(N.klaar(N.voortgangUit(idKlaar, up.concat([{ bestanden: [{ key: 'loon' }] }]))));
assert.deepStrictEqual(N.openStappen({ gegevens: true, id: false, loon: false }), ['s2', 's3']);

// --- herinneringen: dag 3, 7, 14; daarna stoppen; alleen status uitgenodigd ---
const dag = n => new Date(nu.getTime() - n * 864e5).toISOString();
const k = (u, n, laatste, status) => ({ status: status || 'uitgenodigd', email: 'a@b.nl', uitgenodigd_op: dag(u), aantal_herinneringen: n, laatste_herinnering: laatste ? dag(laatste) : null });
const wie = rijen => N.herinneringKandidaten(rijen, nu).filter(x => x.nu).length;
assert.strictEqual(wie([k(2, 0)]), 0); assert.strictEqual(wie([k(3, 0)]), 1); assert.strictEqual(wie([k(5, 1, 2)]), 0); assert.strictEqual(wie([k(8, 1, 5)]), 1); assert.strictEqual(wie([k(14, 2, 6)]), 1);
assert.strictEqual(wie([k(30, 3, 16)]), 0); assert.strictEqual(wie([k(10, 0, 0.2)]), 0); assert.strictEqual(wie([k(10, 0, null, 'gegevens_binnen')]), 0); assert.strictEqual(wie([k(10, 0, null, 'ingetrokken')]), 0);

// --- mails: NL en EN, geen rijbewijs-suggestie, link aanwezig, open stappen bij herinnering ---
const mn = N.uitnodigingMail(Object.assign({}, r, { taal: 'NL' }), 'https://x.test/wizard.html?t=1'), me = N.herinneringMail(Object.assign({}, r, { taal: 'EN' }), 'https://x.test/wizard.html?t=1', ['s2']);
assert.ok(/Welkom/.test(mn.subject) && mn.html.indexOf('https://x.test/wizard.html?t=1') > -1 && /rijbewijs is niet geldig/i.test(mn.text));
assert.ok(/Reminder/.test(me.subject) && /ID document/.test(me.text) && !/Persoonsgegevens/.test(me.text.split('Still to do:')[1].split('\n')[0]));
// aanbod vult het indienstformulier voor
assert.deepStrictEqual(N.aanbodVoorinvullen({ winkel_code: 'KP', aanbod: { functie: 'SM', startdatum: '2027-01-04', uren: '38' } }), { vestiging: 'KP', datumIndienst: '2027-01-04', uren: '38', functie: 'Store Manager' });

// --- v0.66.0: verloop, opruimen, retourmail, dag-1-token ---
assert.strictEqual(ID.verloopStatus('2026-12-01', nu), 'verlopen'); assert.strictEqual(ID.verloopStatus('2027-02-01', nu), 'binnenkort'); assert.strictEqual(ID.verloopStatus('2030-01-01', nu), 'ok'); assert.strictEqual(ID.verloopStatus('', nu), '');
assert.ok(ID.opruimenKan('2031-12-31', new Date(2032, 0, 2))); assert.ok(!ID.opruimenKan('2031-12-31', new Date(2031, 11, 31, 10))); assert.ok(!ID.opruimenKan(null, nu));
const rm = N.retourMail(Object.assign({}, r, { taal: 'NL' }), 'https://x.test/w', 'foto onscherp'); assert.ok(/opnieuw/.test(rm.subject) && rm.text.indexOf('foto onscherp') > -1 && rm.html.indexOf('https://x.test/w') > -1);
assert.ok(/new copy/.test(N.retourMail(Object.assign({}, r, { taal: 'EN' }), 'x', 'blurry').subject));
const d1 = N.leesDag1Token(N.maakDag1Token(r)); assert.strictEqual(d1.m, 'abc-123');
assert.throws(() => N.leesDag1Token(N.maakToken(r)));                       // wizardtoken werkt niet als dag-1-link
assert.throws(() => U.leesToken(N.maakDag1Token(r)));                       // dag-1-link werkt niet in de losse pagina's
assert.throws(() => N.leesDag1Token(N.maakDag1Token(r), new Date(Date.now() + 60 * 864e5)));  // verlopen na 45 dagen
console.log('nieuwemw tests OK');
