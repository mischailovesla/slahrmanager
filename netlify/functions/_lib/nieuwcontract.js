// ============================================================
// v0.67.0: contract maken vanuit een nieuwe medewerker (hr_medewerkers + gegevens uit de wizard).
// Gebruikt dezelfde tekstbouwer als "Contract op maat" (contractmaatwerk.js), dus dezelfde Shiftbase-teksten.
//   formulier(r, gegevens, opties)  puur: { p, fouten, loon }  — p = invoer voor CM.bouw
//   caoUurloon(geboortedatum, start) puur: { bedrag, minimum, bron, pct, leeftijd, verouderd }: hoogste van C.CAO_JEUGDLOON (niet-vakkracht) en C.MINIMUMLOON op de startdatum
//   proeftijdVoor(aanbod, maanden)  puur: wettelijke proeftijd in maanden (art. 7:652 BW)
// Loon: Sla maker = CAO Horeca-tabel (uurloon); Store Manager / Junior = eigen maandbedrag (fulltime) dat HR invult.
// BSN en IBAN staan niet in de database en dus niet op dit contract (de velden zijn optioneel).
// ============================================================
const CM = require('./contractmaatwerk');
const C = require('./config');
const N = require('./nieuwemw');

const BASIS = {
  SLA_MAKER: { basis: 'slamaker', functie: 'Sla maker', ref: 'A.3.I', vorm: 'oproep', opzeg: 1 },
  JUNIOR_SM: { basis: 'junior', functie: 'Junior Store Manager', ref: 'A.4.I', vorm: 'vast', opzeg: 2 },
  SM: { basis: 'sm', functie: 'Store Manager', ref: 'A.5.I', vorm: 'vast', opzeg: 2 }
};
const nlNaarDatum = s => { const m = String(s || '').match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/); return m ? new Date(+m[3], +m[2] - 1, +m[1], 12) : null; };
function leeftijdOp(geboortedatum, start) {
  const g = nlNaarDatum(geboortedatum) || N.datumOk(geboortedatum), s = start instanceof Date ? start : N.datumOk(start);
  if (!g || !s) return null;
  let a = s.getFullYear() - g.getFullYear(); if (s.getMonth() < g.getMonth() || (s.getMonth() === g.getMonth() && s.getDate() < g.getDate())) a--;
  return a;
}
function caoUurloon(geboortedatum, start) {
  const a = leeftijdOp(geboortedatum, start); if (a == null) return null;
  const J = C.CAO_JEUGDLOON, pct = a >= 21 ? 100 : J.pct[a]; if (!pct) return { leeftijd: a, pct: 0, bedrag: 0 };
  // v0.67.9: nooit onder het wettelijk minimum(jeugd)loon dat op de startdatum geldt
  const cao = Math.round(J.basis * pct) / 100, sd = start instanceof Date ? start : N.datumOk(start), dag = N.iso(sd), M = C.MINIMUMLOON;
  const rij = M.filter(x => x.vanaf <= dag).pop() || M[0], minimum = rij.uur[Math.min(a, 21)] || 0, wettelijk = minimum > cao;
  return { leeftijd: a, pct, bedrag: Math.max(cao, minimum), minimum, verouderd: dag > rij.tot, tabelTot: rij.tot,
    bron: wettelijk ? 'wettelijk minimumloon per ' + N.nlDatum(rij.vanaf) + ' (leeftijd ' + a + ')' : 'loontabel Horeca per ' + N.nlDatum(J.geldigVanaf) + ': ' + pct + '% van € ' + J.basis.toFixed(2) + ' (leeftijd ' + a + ')' };
}
// Wettelijk: bepaalde tijd ≤ 6 mnd: geen proeftijd; < 2 jaar: max 1 mnd; onbepaald: max 2 mnd.
function proeftijdVoor(soort, start, eind) {
  if (soort === 'onbepaald') return 2;
  const dagen = start && eind ? (eind - start) / 864e5 : 0;
  return dagen < 183 ? 0 : dagen < 729 ? 1 : 2;
}
function adresUit(g) {
  const adres = g.adres || [g.straat, g.huisnummer, g.toevoeging].filter(Boolean).join(' ');
  return { adres: String(adres || '').trim(), postcodePlaats: [g.postcode, g.woonplaats].filter(Boolean).join(' ').trim() };
}
// opties: { bedrag (maand, fulltime; verplicht voor SM/Junior), maanden, proeftijd, einddatum, teken: 'jop'|'uit', vertegenwoordiger }
function formulier(r, gegevens, opties) {
  opties = opties || {}; const a = r.aanbod || {}, b = BASIS[a.functie], fouten = [];
  if (!b) fouten.push('Kies eerst een functie in het aanbod (Bewerken).');
  if (!a.startdatum) fouten.push('Vul eerst de startdatum in het aanbod in.');
  if (!a.vorm) fouten.push('Vul eerst de contractvorm in het aanbod in.');
  if (!gegevens) fouten.push('De medewerker heeft het indienstformulier (stap 1) nog niet ingevuld: adres en geboortedatum ontbreken.');
  const w = C.WINKEL_BV_MAP[r.winkel_code]; if (!w) fouten.push('Winkel onbekend.');
  if (fouten.length) return { fouten };
  const g = gegevens, ad = adresUit(g), start = N.datumOk(a.startdatum), soort = a.duur === 'onbepaald' ? 'onbepaald' : 'bepaald';
  // v0.67.9: één bron voor de duur. Kiest HR een aantal maanden, dan volgt de einddatum daaruit; anders geldt de einddatum uit het aanbod
  // (en alleen als die precies op hele maanden uitkomt noemt het contract een aantal maanden). Niets ingevuld = standaard 7 maanden.
  const gekozen = parseInt(opties.maanden, 10) || 0, eindIso = soort === 'bepaald' && !gekozen ? (opties.einddatum || a.einddatum || '') : '';
  const std = (C.KETEN_LOOPTIJDEN_MAANDEN || [7])[0], let_op = [];
  const eind = soort !== 'bepaald' ? null : eindIso ? N.datumOk(eindIso) : CM.eindVan(start, gekozen || std);
  if (eindIso && !eind) return { fouten: ['De einddatum in het aanbod klopt niet.'] };
  const isoVan = d => d ? N.iso(d) : '';
  let maanden = 0; if (eind) for (let m = 1; m <= 36 && !maanden; m++) if (isoVan(CM.eindVan(start, m)) === isoVan(eind)) maanden = m;
  const oproep = a.vorm === 'oproep', loon = { bron: '', bedrag: '', soort: oproep ? 'uur' : 'maand' };
  if (oproep) {
    const cao = caoUurloon(g.geboortedatum, start);
    if (!cao) fouten.push('Geboortedatum ontbreekt of is ongeldig: het CAO-uurloon is niet te bepalen.');
    else if (!cao.bedrag) fouten.push('Leeftijd ' + cao.leeftijd + ' staat niet in de CAO-jeugdlonentabel.');
    else if (opties.uurloon && !(Number(String(opties.uurloon).replace(',', '.')) > 0)) fouten.push('Het uurloon klopt niet: vul een bedrag in zoals 15,50.');
    else if (opties.uurloon && Number(String(opties.uurloon).replace(',', '.')) < cao.minimum) fouten.push('Het uurloon is lager dan het wettelijk minimumloon op de startdatum (€ ' + cao.minimum.toFixed(2).replace('.', ',') + ' bij ' + cao.leeftijd + ' jaar).');
    else { loon.bedrag = opties.uurloon ? String(opties.uurloon) : cao.bedrag.toFixed(2); loon.bron = opties.uurloon ? 'handmatig aangepast' : cao.bron; }
    if (cao && cao.verouderd) let_op.push('De loontabel is bekend tot en met ' + N.nlDatum(cao.tabelTot) + '; dit contract start later. Controleer het minimumloon op de startdatum.');
  } else {
    const bd = opties.bedrag || a.bedrag;
    if (!bd || !(Number(String(bd).replace(',', '.')) > 0)) fouten.push('Vul het bruto maandsalaris (fulltime) in voor deze functie.'); else { loon.bedrag = String(bd); loon.bron = 'eigen maandbedrag (fulltime)'; }
  }
  const proeftijd = opties.proeftijd !== undefined && opties.proeftijd !== '' ? parseInt(opties.proeftijd, 10) || 0 : proeftijdVoor(soort, start, eind);
  const iso = d => d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : '';
  const p = {
    naam: N.naamVan(r), email: r.email, adres: ad.adres, postcodePlaats: ad.postcodePlaats, geboortedatum: g.geboortedatum || '', geboorteplaats: '', bsn: '', iban: '',
    bv: w.bv, bvAdres: w.adres, standplaats: '', vertegenwoordiger: opties.vertegenwoordiger || '', functie: b.functie, referentie: b.ref, basis: b.basis,
    soort, startdatum: iso(start), maanden: maanden ? String(maanden) : '', einddatum: iso(eind), proeftijd, opzegWn: b.opzeg,
    vorm: oproep ? 'oproep' : 'vast', uren: oproep ? '' : String(a.uren || ''), loonsoort: loon.soort, bedrag: loon.bedrag,
    fasering: { aan: false }, ns: { aan: false }, extra: '', teken: opties.teken === 'uit' ? 'uit' : 'jop', werkgeverTekent: opties.teken !== 'uit'
  };
  return { fouten, let_op, p, loon, proeftijd, einddatum: iso(eind) };
}

// v0.68.1: contracturen per week uit het contractpaneel (komma of punt)
function urenUit(v) { const s = String(v == null ? '' : v).trim().replace(',', '.'), u = Number(s); if (!s || !(u > 0) || u > 48) throw new Error('Vul het aantal contracturen per week in (tussen 1 en 48).'); return String(u); }

module.exports = { urenUit, BASIS, leeftijdOp, caoUurloon, proeftijdVoor, adresUit, formulier };
