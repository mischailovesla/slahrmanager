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

// --- v0.67.0: contract uit de nieuwe-medewerker-flow ---
const NC = require('../netlify/functions/_lib/nieuwcontract.js'), CM = require('../netlify/functions/_lib/contractmaatwerk.js');
const gv = { adres: 'Teststraat 1', postcode: '1234 AB', woonplaats: 'Amsterdam', geboortedatum: '11-06-2001' };
const rec = (aanbod, extra) => Object.assign({ voornaam: 'Test', achternaam: 'Persoon', email: 't@x.nl', taal: 'NL', winkel_code: 'KP', aanbod }, extra);
// CAO-uurloon naar leeftijd (21+ = 100%, 18 = 65%, 14 bestaat niet)
assert.strictEqual(NC.caoUurloon('11-06-2001', new Date(2027, 0, 4)).bedrag, 15.29); assert.strictEqual(NC.caoUurloon('11-06-2001', new Date(2026, 11, 28)).bedrag, 14.99); assert.strictEqual(NC.caoUurloon('11-06-2008', new Date(2027, 0, 4)).pct, 65); assert.strictEqual(NC.caoUurloon('11-06-2013', new Date(2027, 0, 4)).bedrag, 0);
assert.strictEqual(NC.leeftijdOp('04-01-2006', new Date(2027, 0, 4, 12)), 21); assert.strictEqual(NC.leeftijdOp('05-01-2006', new Date(2027, 0, 4, 12)), 20);
// proeftijd wettelijk
assert.strictEqual(NC.proeftijdVoor('bepaald', new Date(2027, 0, 4), new Date(2027, 5, 30)), 0); assert.strictEqual(NC.proeftijdVoor('bepaald', new Date(2027, 0, 4), new Date(2027, 7, 3)), 1); assert.strictEqual(NC.proeftijdVoor('onbepaald'), 2);
// Sla maker: oproep, CAO-uurloon, bouwt zonder fouten, naam/adres uit de wizard
let f = NC.formulier(rec({ functie: 'SLA_MAKER', startdatum: '2027-01-04', vorm: 'oproep', duur: 'bepaald', uren: '0' }), gv, {});
assert.deepStrictEqual(f.fouten, []); assert.strictEqual(f.p.bedrag, '15.29'); assert.strictEqual(f.p.loonsoort, 'uur'); assert.strictEqual(f.p.basis, 'slamaker'); assert.strictEqual(f.proeftijd, 1);
let b = CM.bouw(f.p); assert.deepStrictEqual(b.fouten, [], JSON.stringify(b.fouten)); assert.ok(/15,29/.test(b.samenvatting) && /Test Persoon/.test(b.tekst) && /Teststraat 1/.test(b.tekst));
// Store Manager: maandbedrag verplicht, vaste uren
f = NC.formulier(rec({ functie: 'SM', startdatum: '2027-01-04', vorm: 'vaste_uren', duur: 'onbepaald', uren: '38' }), gv, {});
assert.ok(f.fouten.some(x => /maandsalaris/.test(x)));
f = NC.formulier(rec({ functie: 'SM', startdatum: '2027-01-04', vorm: 'vaste_uren', duur: 'onbepaald', uren: '38' }), gv, { bedrag: '3250', teken: 'uit' });
assert.deepStrictEqual(f.fouten, []); assert.strictEqual(f.p.soort, 'onbepaald'); assert.strictEqual(f.p.werkgeverTekent, false); assert.strictEqual(f.proeftijd, 2);
b = CM.bouw(f.p); assert.deepStrictEqual(b.fouten, [], JSON.stringify(b.fouten));
// bepaalde tijd zonder einddatum: standaardlooptijd 7 maanden; handmatige proeftijd wint
f = NC.formulier(rec({ functie: 'JUNIOR_SM', startdatum: '2027-01-04', vorm: 'vaste_uren', duur: 'bepaald', uren: '32' }), gv, { bedrag: '2900', proeftijd: '0' });
assert.strictEqual(f.p.maanden, '7'); assert.strictEqual(f.einddatum, '2027-08-03'); assert.strictEqual(f.proeftijd, 0);
// ontbrekende input geeft uitleg, geen crash
assert.ok(NC.formulier(rec({}), gv, {}).fouten.length >= 3); assert.ok(NC.formulier(rec({ functie: 'SM', startdatum: '2027-01-04', vorm: 'oproep' }), null, {}).fouten.some(x => /indienstformulier/.test(x)));
// v0.67.1: einddatum standaard 7 maanden (dag ervoor); onbepaald houdt geen einddatum
v = N.valideer(Object.assign({}, goed, { aanbod: { functie: 'SLA_MAKER', startdatum: '2026-12-21', vorm: 'oproep', duur: 'bepaald' } }), nu); assert.strictEqual(v.schoon.aanbod.einddatum, '2027-07-20');
v = N.valideer(Object.assign({}, goed, { aanbod: { functie: 'SLA_MAKER', startdatum: '2027-01-31', vorm: 'oproep', duur: 'bepaald' } }), nu); assert.strictEqual(v.schoon.aanbod.einddatum, '2027-08-30');
v = N.valideer(Object.assign({}, goed, { aanbod: { functie: 'SM', startdatum: '2026-12-21', vorm: 'vaste_uren', uren: '38', duur: 'onbepaald' } }), nu); assert.strictEqual(v.schoon.aanbod.einddatum, '');
v = N.valideer(Object.assign({}, goed, { aanbod: { functie: 'SLA_MAKER', startdatum: '2026-12-21', vorm: 'oproep', duur: 'bepaald', einddatum: '2027-03-31' } }), nu); assert.strictEqual(v.schoon.aanbod.einddatum, '2027-03-31');
// v0.67.9: minimumloon op de startdatum, per leeftijd; te laag handmatig bedrag geweigerd; tabel na 30-6-2027 onbekend
const ub = (jaar, start) => NC.caoUurloon('01-01-' + jaar, start || new Date(2027, 0, 4, 12)).bedrag;
assert.deepStrictEqual([2007, 2008, 2009, 2010].map(j => ub(j)), [13.38, 11.47, 9.74, 8.24]);
const oproep = { functie: 'SLA_MAKER', startdatum: '2027-01-11', vorm: 'oproep', duur: 'bepaald', uren: '0', einddatum: '2027-08-10' };
assert.ok(NC.formulier(rec(oproep), gv, { uurloon: '14,99' }).fouten.some(x => /minimumloon/.test(x))); assert.deepStrictEqual(NC.formulier(rec(oproep), gv, { uurloon: '15,50' }).fouten, []); assert.ok(NC.formulier(rec(oproep), gv, { uurloon: 'abc' }).fouten.length);
assert.ok(NC.formulier(rec(Object.assign({}, oproep, { startdatum: '2027-07-01', einddatum: '' })), gv, {}).let_op.length); assert.strictEqual(NC.formulier(rec(oproep), gv, {}).let_op.length, 0);
// v0.67.9: duur en einddatum altijd gelijk
const duur = (a, o) => { const x = NC.formulier(rec(Object.assign({}, oproep, a)), gv, o || {}); return (CM.bouw(x.p).tekst.match(/bepaalde tijd( voor de duur van \d+ maanden)? en eindigt derhalve van rechtswege op ([\d-]+)/) || []).slice(1).map(s => (s || '').trim()); };
assert.deepStrictEqual(duur({}), ['voor de duur van 7 maanden', '10-08-2027']); assert.deepStrictEqual(duur({}, { maanden: '12' }), ['voor de duur van 12 maanden', '10-01-2028']); assert.deepStrictEqual(duur({}, { maanden: '16' }), ['voor de duur van 16 maanden', '10-05-2028']);
assert.deepStrictEqual(duur({ einddatum: '2028-01-10' }), ['voor de duur van 12 maanden', '10-01-2028']); assert.deepStrictEqual(duur({ einddatum: '2027-09-15' }), ['', '15-09-2027']);
// v0.68.0: volgende stap voor het Overzicht
const vs = (x, vb) => { const s = N.volgendeStap(Object.assign({ aanbod: { startdatum: '2027-01-04' }, voortgang: { gegevens: true, id: true, loon: true } }, x), vb, '2026-12-22'); return s && [s.wie, s.tekst, s.urgentie]; };
assert.deepStrictEqual(vs({ status: 'uitgenodigd', voortgang: { gegevens: true } }), ['medewerker', 'Wacht op ID, loonheffing', 'grijs']);
assert.deepStrictEqual(vs({ status: 'uitgenodigd', voortgang: {}, aanbod: { startdatum: '2026-12-24' } })[2], 'rood');
assert.deepStrictEqual(vs({ status: 'gegevens_binnen' }), ['hr', 'ID controleren', 'oranje']);
assert.deepStrictEqual(vs({ status: 'gecontroleerd', id_gecontroleerd_op: 'x' })[1], 'Contract maken en versturen');
assert.deepStrictEqual(vs({ status: 'gecontroleerd', id_gecontroleerd_op: 'x' }, { redenen: [{ label: 'TWV nodig' }] }), ['hr', 'Verblijfsdocument: TWV nodig', 'rood']);
assert.deepStrictEqual(vs({ status: 'contract_verstuurd' })[1], 'Wacht op handtekening contract');
assert.deepStrictEqual(vs({ status: 'getekend' }), ['hr', 'Zet in Shiftbase', 'oranje']);
assert.deepStrictEqual(vs({ status: 'klaar_voor_rooster', shiftbase_id: '1' })[0], 'klaar'); assert.deepStrictEqual(vs({ status: 'klaar_voor_rooster', aanbod: { startdatum: '2026-12-22' } })[0], 'sm');
assert.strictEqual(vs({ status: 'klaar_voor_rooster', id_origineel_gezien_op: 'x' }), null); assert.strictEqual(vs({ status: 'uit_dienst' }), null);
// v0.68.1: contracturen uit het contractpaneel, salaris naar rato in het contract
assert.strictEqual(NC.urenUit('32,5'), '32.5'); assert.throws(() => NC.urenUit('')); assert.throws(() => NC.urenUit('0')); assert.throws(() => NC.urenUit('60')); assert.throws(() => NC.urenUit('abc'));
f = NC.formulier(rec({ functie: 'SM', startdatum: '2027-01-01', vorm: 'vaste_uren', duur: 'bepaald', uren: NC.urenUit('32') }), gv, { bedrag: '3200' }); b = CM.bouw(f.p);
assert.ok(/2\.694,74/.test(b.tekst) && /2\.694,74/.test(b.samenvatting), b.samenvatting);
// v0.68.3: warme mails; andere documenten blijven zakelijk
assert.ok(/Wat leuk dat je/.test(mn.text) && /Mischa\nnamens het hele SLA-team/.test(mn.text) && !/SLA HR Team/.test(mn.html)); assert.ok(/SLA HR Team/.test(me.text) && !/Mischa/.test(me.text));
const OT = require('../netlify/functions/_lib/ondertekening'), od = { titel: 'Arbeidsovereenkomst Sla maker - Lisa Jansen', naam: 'Lisa Jansen' };
let om = OT.bevestigingMail(od, '22-12-2026, 13:50', 'abc', false, { voornaam: 'Lisa', taal: 'NL', winkel: 'Zuidas', start: '2027-01-04' });
assert.ok(/fijne samenwerking/.test(om.text) && /maandag 4 januari, in Zuidas/.test(om.text) && /Mischa/.test(om.html) && /abc/.test(om.html) && /Welkom in het team/.test(om.subject), om.text);
om = OT.bevestigingMail(od, 'x', 'abc', false, { voornaam: 'Lisa', taal: 'EN', winkel: 'Zuidas', start: '' }); assert.ok(/Welcome to the team/.test(om.text) && !/start date/.test(om.text));
om = OT.bevestigingMail({ titel: 'Ontslagbevestiging', naam: 'Lisa Jansen' }, 'x', 'abc', false, null); assert.ok(!/welkom|Mischa|succes/i.test(om.text) && om.subject === 'Ondertekend: Ontslagbevestiging');
assert.ok(/Ymke en Nynke\nnamens/.test(N.uitnodigingMail(r, 'x', 'Ymke en Nynke').text) || /Ymke en Nynke\non behalf/.test(N.uitnodigingMail(r, 'x', 'Ymke en Nynke').text));
assert.ok(/<strong>Ymke<\/strong>/.test(OT.bevestigingMail(od, 'x', 'abc', false, { voornaam: 'Lisa', taal: 'NL' }, 'Ymke').html));
assert.strictEqual(N.afzenderOk('  Ymke  en Nynke '), 'Ymke en Nynke'); ['', 'a', '<b>x</b>', 'x'.repeat(61)].forEach(x => assert.throws(() => N.afzenderOk(x)));
console.log('nieuwemw tests OK');
