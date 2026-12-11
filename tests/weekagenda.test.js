// v0.65.0 Weekagenda: bezoekadvies en bespreekpunten uit de winkelprestaties (puur rekenwerk, geen netwerk)
const assert = require('assert');
const WP = require('../netlify/functions/_lib/winkelprestaties');
const WA = require('../netlify/functions/_lib/weekagenda');
const C = require('../netlify/functions/_lib/config');

const maanden = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
const winkels = { AW: 'Amstelveenseweg', AD: 'Admiraal de Ruijterweg', MW: 'Middenweg', ZD: 'Zuidas', CB: 'Ceintuurbaan', HC: 'Hoog Catharijne', US: 'Utrechtsestraat', VS: 'Voorstraat' };
const acad = { winkels: Object.keys(winkels).map(c => ({ code: c, naam: winkels[c] })), maanden, rijen: [] }, sla = { uitval_vanaf: '2026-10-10', urendata_vanaf: '2026-08-16', rijen: [] };
Object.keys(winkels).forEach(c => maanden.forEach(m => {
  const slecht = c === 'ZD', mg = c === 'AW' ? 8.7 : slecht ? 6.4 : 7.8;
  acad.rijen.push({ code: c, maand: m, mg, mg_n: 2, tr: c === 'AD' ? 47 : 62, tr_n: 100, wc: 82, gg: 4.3 });
  const uren = 700, ou = c === 'AD' ? 50 : 66, omzet = uren * ou, lk = c === 'AD' || c === 'ZD' ? 41 : 32;
  sla.rijen.push({ code: c, maand: m, omzet, lk_eur: Math.round(omzet * lk / 100), uren, ziek_meld: c === 'MW' ? 8 : 2, ziek_dagen: 3, lang_mensen: 0, uitval_uren: 0, uitval_eur: 0 });
}));
const wp = WP.bereken(acad, sla, { vandaag: '2026-12-10', perms: 99 });

// 1. Bezoekadvies: zwaarste winkel eerst, alleen winkels met rood/oranje signalen
let r = WA.bouw(wp, null);
assert.ok(r.bezoek.length >= 2 && r.bezoek.length <= 5, 'aantal winkels in bezoekadvies: ' + r.bezoek.length);
assert.deepStrictEqual(r.bezoek.map(b => b.aandacht), r.bezoek.map(b => b.aandacht).slice().sort((a, b) => b - a), 'gesorteerd op zwaarte');
const zd = r.bezoek.find(b => b.naam === 'Zuidas'), ad = r.bezoek.find(b => b.naam === 'Admiraal de Ruijterweg');
assert.ok(zd && zd.ernst === 'rood' && zd.combinatie, 'Zuidas: MG laag + loonkosten hoog = meerdere gebieden');
assert.ok(/weekend/i.test(zd.notitie) && /20:00/.test(ad.notitie), 'praktische notities per winkel');
assert.ok(zd.taken.length >= 1 && zd.cijfers.some(c => c.label === 'MG'), 'focus + cijfers t.o.v. SLA');
// standaardverdeling: Lisa = store managers (gast, kwaliteit, kosten), Nynke = personeel (training, team)
assert.deepStrictEqual(zd.taken.map(t => t.persoon), ['Lisa'], 'Zuidas: alleen Lisa (gast + kosten)');
assert.strictEqual(zd.taken[0].focus.length, 2);
assert.deepStrictEqual(r.bezoek.find(b => b.naam === 'Middenweg').taken.map(t => t.persoon), ['Nynke'], 'Middenweg: verzuim = Nynke');
assert.ok(r.metVerdeling);
assert.ok(!r.bezoek.some(b => b.naam === 'Amstelveenseweg'), 'winkel zonder signalen staat niet in het bezoekadvies');

// 2. Bespreekpunten
assert.ok(r.punten.length > 0 && r.punten.length <= 6);
assert.ok(r.punten.some(p => p.soort === 'combinatie' && /Zuidas/.test(p.tekst)), 'combinatiewinkels als eerste punt');
assert.ok(r.punten.some(p => p.soort === 'kpi' && /Loonkosten/.test(p.kop)), 'loonkosten: 2 winkels boven het SLA-niveau');
r.punten.forEach(p => assert.ok(p.kop && p.tekst, 'elk punt heeft kop en tekst'));

// 3. Goed nieuws: beste groene winkel
assert.ok(r.goed.some(g => g.label === 'Mystery guest' && g.naam === 'Amstelveenseweg'), 'beste MG: Amstelveenseweg');

// 4. HR-acties
const hr = WA.hrTelling({ winkels: ['A', 'B'] }, (d, w) => ({ wacht: w === 'A' ? [1, 2] : [], contracten: w === 'B' ? [1] : [], proeftijd: [], nieuw: [], vertrek: [1] }));
assert.deepStrictEqual(hr.totaal, { wacht: 2, contracten: 1, proeftijd: 0, nieuw: 0, vertrek: 2 });
r = WA.bouw(wp, hr);
const hp = r.punten.find(p => p.soort === 'hr');
assert.ok(hp && /1 aflopend/.test(hp.tekst) && /2 document/.test(hp.tekst) && !/proeftijd/.test(hp.tekst), 'alleen niet-lege HR-onderdelen');

// 5. Verdeling is aanpasbaar; zonder verdeling één lijst 'Waar op letten'
C.WEEKAGENDA_VERDELING = { Nynke: ['kosten'], Lisa: ['gast'] };
r = WA.bouw(wp, null);
assert.deepStrictEqual(r.bezoek.find(b => b.naam === 'Zuidas').taken.map(t => t.persoon).sort(), ['Lisa', 'Nynke']);
assert.ok(/Nynke:/.test(WA.html(r)) && /Lisa:/.test(WA.plain(r)));
C.WEEKAGENDA_VERDELING = {};
r = WA.bouw(wp, null);
assert.deepStrictEqual(r.bezoek.find(b => b.naam === 'Zuidas').taken.map(t => t.persoon), ['']);
assert.ok(!r.metVerdeling && /Waar op letten:/.test(WA.plain(r)));
C.WEEKAGENDA_VERDELING = { Lisa: ['gast', 'kwaliteit', 'kosten'], Nynke: ['training', 'team'] };

// 6. Mail: onderwerp, html en tekst; HTML-escaping
r = WA.bouw(wp, hr); r.fouten = ['Academy: <kapot>'];
assert.ok(/^Weekagenda .*bezoek Zuidas/.test(WA.onderwerp(r, new Date('2026-12-14T08:00:00+01:00'))), WA.onderwerp(r));
const h = WA.html(r, { url: 'https://x.nl', nu: new Date('2026-12-14T08:00:00+01:00') });
assert.ok(h.includes('Waar kun je Nynke en Lisa heen sturen?') && h.includes('Bespreekpunten voor de weekly') && h.includes('&lt;kapot&gt;') && !h.includes('<kapot>'));
assert.ok(/maandag 14 december/.test(WA.plain(r, { nu: new Date('2026-12-14T08:00:00+01:00' ) })));

// 7. Geen signalen -> nette mail
const leeg = WA.bouw({ winkels: [], kpis: [], totaal: { waarden: {} }, verbanden: [], periode: 'x' }, null);
assert.strictEqual(leeg.bezoek.length, 0);
assert.ok(/geen winkel met signalen/.test(WA.onderwerp(leeg)));
require('fs').writeFileSync(process.env.WEEKAGENDA_VOORBEELD || '/dev/null', WA.html(r, { url: 'https://slahrmanager.netlify.app', nu: new Date('2026-12-14T08:00:00+01:00') }));
console.log('✓ weekagenda.test.js');
