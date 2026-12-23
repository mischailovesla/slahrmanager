// ============================================================
// Fase 4c: contractverlenging als proces.
// Voor elk tijdelijk contract dat binnen VERLENG_VENSTER_DAGEN afloopt (Shiftbase, knips samengevoegd via contracten.js):
//   besluit nodig → besluit vastgelegd (hr_verlenging) → uitvoering gecontroleerd → afgerond.
// Besluiten: verlengen-tijdelijk | verlengen-vast | niet-verlengen | zelf-opgezegd.
// Uitvoering:
//   verlengen-*    → aansluitend vervolgcontract in Shiftbase (vast/tijdelijk moet kloppen met het besluit)
//   niet-verlengen → aanzegging verstuurd (hr_ontslag, ook gearchiveerd) ná de start van het huidige contract
//   zelf-opgezegd  → ontslagbevestiging verstuurd (idem)
// Aanzegplicht (art. 7:668 BW): contract ≥ 6 maanden → uiterlijk 1 maand vóór het einde schriftelijk laten weten óf en
// onder welke voorwaarden er verlengd wordt. Dashboard-deadline: VERLENG_BESLUIT_DAGEN (35) vóór het einde (5 dagen marge).
// Pure functies; de check (signaleringen.js) en /api/verlenging halen de data op.
// ============================================================
const C = require('./config');
const KT = require('./contracten');
const { normNaam, parseNLDatum, isoPlus, maandEerder } = require('./util');

const VENSTER = C.VERLENG_VENSTER_DAGEN || 60;
const DEADLINE = C.VERLENG_BESLUIT_DAGEN || 35;
const SHIFTBASE_WACHT = C.VERLENG_SHIFTBASE_DAGEN || 7;
const BESLUITEN = {
  'verlengen-tijdelijk': 'Verlengen (tijdelijk)',
  'verlengen-vast': 'Verlengen (vast contract)',
  'niet-verlengen': 'Niet verlengen',
  'zelf-opgezegd': 'Medewerker stopt zelf'
};
const ADVIES = { verlengen: 'Verlengen', niet: 'Niet verlengen', twijfel: 'Twijfel', '': 'Niet gevraagd' };

const dag = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const nl = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(s || ''); };
const dagen = (a, b) => Math.round((b - a) / 864e5);
// Onbepaalde tijd = geen einddatum, of een type dat dat expliciet zegt. LET OP: "Vaste uren" betekent een vast aantal
// uren per week (tegenover nul uren), níet een vast contract — daarom matchen we niet op het losse woord "vast".
const isOnbepaald = c => !c.eind || /onbepaald|indefinite|permanent|vast\s*contract|vaste\s*aanstelling|vast\s*dienstverband/i.test(c.type || '');
const sleutel = (mid, eindIso) => String(mid) + '|' + eindIso;
// v0.67.14: besluiten en adviezen van vóór deze versie staan onder de dag ná de laatste contractdag; die blijven geldig
const vind = (per, mid, eindIso) => per[sleutel(mid, eindIso)] || per[sleutel(mid, isoPlus(eindIso, 1))] || null;
const eindDatums = eindIso => [eindIso, isoPlus(eindIso, 1)];

// v0.69.0: laatste dag waarop een tijdelijk contract binnen de 36 maanden van de ketenregeling blijft, gerekend vanaf het eerste contract in de keten
function ketenGrens(startIso) {
  const s = dag(startIso); if (!s) return '';
  const n = C.KETEN_MAX_MAANDEN || 36, x = new Date(s.getFullYear(), s.getMonth() + n, 1), l = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  return iso(new Date(x.getFullYear(), x.getMonth(), Math.min(s.getDate(), l) - 1));
}
// Verstuurd verlengingscontract bij een besluit (velden uit migratie 0032). Zonder bedragen: dit gaat naar de browser.
// _teken = { status, op } uit hr_ondertekening (laadVerlengingen). Ingetrokken of vervangen telt niet meer als verstuurd.
function contractVan(b) {
  if (!b || !b.contract_verstuurd_op) return null;
  const t = b._teken || {}, g = b.contract_gegevens || {};
  if (['ingetrokken', 'vervangen'].includes(t.status) && !b.shiftbase_contract_id) return null;
  return { verstuurd: nl(b.contract_verstuurd_op), getekend: t.status === 'getekend' ? nl(t.op) || 'ja' : '', inShiftbase: !!b.shiftbase_contract_id, start: g.start || '', eind: g.eind || '' };
}

// Is er een aanzegging/ontslagbevestiging verstuurd voor dit contract? (ná de start van het huidige contract)
function verstuurdeBrief(ontslag, m, startIso) {
  const em = String(m.email || '').toLowerCase(), nn = normNaam(m.naam);
  const start = dag(startIso);
  let beste = null;
  for (const r of ontslag || []) {
    if (String(r.status || '').indexOf('Verzonden') !== 0) continue;
    const zelfde = (r.mid && String(r.mid) === String(m.id)) || (em && String(r.email || '').toLowerCase() === em) || (nn && normNaam(r.naam) === nn);
    if (!zelfde) continue;
    const vz = parseNLDatum(r.verzenddatum); if (!vz || (start && vz < start)) continue;
    if (!beste || vz > beste.vz) beste = { vz, type: r.type, verzonden: String(r.verzenddatum || '').split(' ')[0], gearchiveerd: !!r.gearchiveerd };
  }
  return beste;
}

// Overzicht van alle aflopende tijdelijke contracten met hun status.
// med = Shiftbase-medewerkers, perUser = contracten per user-id, besluiten = { 'mid|eindIso': rij hr_verlenging }, ontslag = getOntslag(true)
function overzicht(med, perUser, besluiten, ontslag, vandaag, correcties, adviezen) {
  vandaag = vandaag || new Date(); besluiten = besluiten || {}; correcties = correcties || {}; adviezen = adviezen || {};
  const uit = [];
  for (const m of med || []) {
    const cons = perUser[String(m.id)] || []; if (!cons.length) continue;
    let k = KT.bepaalKeten(cons, vandaag, correcties[String(m.id)], m.verjaardag);
    // v0.68.4: open contract vanaf 01-01/01-07 mét verlengbesluit op de dag ervoor = echte verlenging naar vast, dus handtekening bewaken
    if (k && k.huidig.vastKnip && vind(besluiten, m.id, k.huidig.vastKnip)) k = KT.bepaalKeten(cons, vandaag, correcties[String(m.id)], m.verjaardag, true);
    if (!k || k.onbepaald || !k.huidig.eind) continue;
    const eind = dag(k.huidig.eind), totEinde = dagen(vandaag, eind);
    if (totEinde < 0 || totEinde > VENSTER) continue;
    const startIso = k.huidig.start, duurMnd = dagen(dag(startIso), KT.tot(k.huidig.eind)) / 30.4375;
    const st = dag(startIso), zes = new Date(st.getFullYear(), st.getMonth() + 6, 1); zes.setDate(Math.min(st.getDate(), new Date(zes.getFullYear(), zes.getMonth() + 1, 0).getDate()));
    const aanzegplichtig = duurMnd >= 5.95 || KT.tot(k.huidig.eind) >= zes; // contract van 6 maanden of langer (v0.67.14: ook in kalendermaanden; 01-01 t/m 30-06 telt mee)
    const deadline = new Date(eind.getTime()); deadline.setDate(deadline.getDate() - DEADLINE);
    const wettelijk = maandEerder(eind);
    const b = vind(besluiten, m.id, k.huidig.eind);
    const volgende = k.volgende && dagen(KT.tot(k.huidig.eind), dag(k.volgende.start)) <= 1 ? k.volgende : null;
    const brief = verstuurdeBrief(ontslag, m, startIso);
    const item = {
      naam: m.naam, email: m.email || '', winkel: m.winkelNaam || '-', mid: String(m.id),
      startIso, start: nl(startIso), eindIso: k.huidig.eind, einddatum: nl(k.huidig.eind), dagenTotEinde: totEinde,
      deadline: nl(iso(deadline)), dagenTotDeadline: dagen(vandaag, deadline), wettelijkeDeadline: nl(iso(wettelijk)), dagenTotWettelijk: dagen(vandaag, wettelijk),
      aanzegplichtig, duurMnd: Math.round(duurMnd * 10) / 10, type: k.huidig.type || '',
      keten: { aantal: k.aantal, maanden: k.maanden, vol: k.vol, laatste: !k.vol && k.aantal >= C.KETEN_MAX_CONTRACTEN - 1, gecorrigeerd: !!k.gecorrigeerd, start: k.startKeten || '', grens: ketenGrens(k.startKeten) },
      contract: contractVan(b),
      besluit: b ? { besluit: b.besluit, label: BESLUITEN[b.besluit] || b.besluit, nieuweEind: b.nieuwe_eind || '', advies: b.advies_sm || '', adviesLabel: ADVIES[b.advies_sm || ''] || '', adviesOpmerking: b.advies_opmerking || '', notitie: b.notitie || '', door: b.besloten_door || '', op: b.besloten_op || '' } : null,
      vervolg: volgende ? { start: nl(volgende.start), eind: volgende.eind ? nl(volgende.eind) : '', vast: isOnbepaald(volgende), type: volgende.type || '' } : null,
      brief,
      // v0.28.0: advies van de store manager (via de winkelmail)
      smAdvies: (a => a ? { advies: a.advies, label: ADVIES[a.advies] || a.advies, opmerking: a.opmerking || '', op: a.gegeven_op || '' } : null)(vind(adviezen, m.id, k.huidig.eind))
    };
    // status + urgentie
    let status, urgentie, titel, uitleg = '';
    const dagenSindsBesluit = b && b.besloten_op ? dagen(new Date(b.besloten_op), vandaag) : 0;
    if (volgende) {
      if (b && b.besluit === 'verlengen-vast' && !isOnbepaald(volgende)) { status = 'type-klopt-niet'; urgentie = 'rood'; titel = 'Besloten: vast contract — maar in Shiftbase staat een tijdelijk vervolg'; uitleg = 'Zet het vervolgcontract in Shiftbase op onbepaalde tijd.'; }
      else if (b && (b.besluit === 'niet-verlengen' || b.besluit === 'zelf-opgezegd')) { status = 'tegenstrijdig'; urgentie = 'rood'; titel = 'Besloten: niet verlengen — maar in Shiftbase staat een vervolgcontract'; uitleg = 'Controleer het besluit of verwijder het vervolgcontract in Shiftbase.'; }
      else if (!isOnbepaald(volgende) && k.vol) { status = 'van-rechtswege-vast'; urgentie = 'rood'; titel = 'Tijdelijk verlengd terwijl de keten vol is — van rechtswege vast'; uitleg = 'Het vervolgcontract geldt als onbepaalde tijd; pas het contract aan.'; }
      else if (!isOnbepaald(volgende) && item.keten.grens && volgende.eind > item.keten.grens) { status = 'van-rechtswege-vast'; urgentie = 'rood'; titel = 'Vervolgcontract komt boven de 36 maanden — wordt dan van rechtswege vast'; uitleg = 'Het vervolgcontract loopt t/m ' + nl(volgende.eind) + ', de grens is ' + nl(item.keten.grens) + '. Maak het korter of geef een vast contract.'; }
      else { status = 'afgerond'; urgentie = 'grijs'; titel = 'Verlengd' + (isOnbepaald(volgende) ? ' (vast)' : ' t/m ' + nl(volgende.eind)); }
    } else if (brief && (brief.type === 'aanzegging' || brief.type === 'ontslag')) {
      if (b && /^verlengen/.test(b.besluit)) { status = 'tegenstrijdig'; urgentie = 'rood'; titel = 'Besloten: verlengen — maar er is een ' + (brief.type === 'aanzegging' ? 'aanzegging' : 'ontslagbevestiging') + ' verstuurd'; uitleg = 'Controleer wat de bedoeling is.'; }
      else { status = 'afgerond'; urgentie = 'grijs'; titel = (brief.type === 'aanzegging' ? 'Aanzegging' : 'Ontslagbevestiging') + ' verstuurd op ' + brief.verzonden; }
    } else if (!b) {
      status = 'besluit-nodig';
      const laat = aanzegplichtig && item.dagenTotWettelijk < 0;
      urgentie = laat || (aanzegplichtig && item.dagenTotDeadline <= 5) ? 'rood' : aanzegplichtig || totEinde <= 21 ? 'oranje' : 'grijs';
      titel = laat ? 'Aanzegtermijn verstreken — besluit + brief nu (vergoeding loopt op)' : 'Contract loopt af — besluit nodig' + (aanzegplichtig ? ' vóór ' + item.deadline : '');
      uitleg = k.vol ? 'Keten vol: verlengen kan alleen nog met een vast contract.' : item.keten.laatste ? 'Het volgende contract is het laatste tijdelijke.' : '';
    } else if (/^verlengen/.test(b.besluit)) {
      status = 'wacht-shiftbase';
      urgentie = (aanzegplichtig && item.dagenTotDeadline <= 0) || dagenSindsBesluit > SHIFTBASE_WACHT || totEinde <= 14 ? 'rood' : 'oranje';
      titel = 'Besloten: ' + BESLUITEN[b.besluit].toLowerCase() + ' — contract nog versturen';
      uitleg = 'Maak het ' + (b.besluit === 'verlengen-vast' ? 'vaste ' : '') + 'contract en verstuur het' + (aanzegplichtig ? ' (uiterlijk ' + item.wettelijkeDeadline + ' bij de medewerker, aanzegtermijn)' : '') + '.';
      if (item.contract) {
        urgentie = totEinde <= 14 ? 'rood' : 'oranje';
        if (item.contract.getekend) { status = 'zet-shiftbase'; titel = 'Verlenging getekend — nog in Shiftbase zetten'; uitleg = 'Getekend op ' + item.contract.getekend + '.'; }
        else { status = 'wacht-tekenen'; titel = 'Verlenging verstuurd — wacht op handtekening'; uitleg = 'Verstuurd op ' + item.contract.verstuurd + '.'; }
      }
    } else if (b.besluit === 'niet-verlengen') {
      status = 'wacht-aanzegging'; urgentie = aanzegplichtig || totEinde <= 14 ? 'rood' : 'oranje';
      titel = 'Besloten: niet verlengen — aanzegging nog versturen' + (aanzegplichtig ? ' (uiterlijk ' + item.wettelijkeDeadline + ')' : '');
    } else {
      status = 'wacht-bevestiging'; urgentie = 'oranje';
      titel = 'Medewerker stopt zelf — ontslagbevestiging nog versturen';
    }
    uit.push(Object.assign(item, { status, urgentie, titel, uitleg, open: status !== 'afgerond' }));
  }
  const rang = { rood: 0, oranje: 1, grijs: 2 };
  return uit.sort((a, b) => (a.open === b.open ? 0 : a.open ? -1 : 1) || rang[a.urgentie] - rang[b.urgentie] || a.dagenTotEinde - b.dagenTotEinde);
}

// Validatie van een besluit (server-side): tijdelijk verlengen bij een volle keten mag alleen met expliciete bevestiging
function controleer(p, item) {
  if (!BESLUITEN[p.besluit]) throw new Error('Kies een besluit.');
  if (p.besluit === 'verlengen-tijdelijk') {
    const ne = String(p.nieuweEind || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ne)) throw new Error('Vul de nieuwe einddatum in.');
    if (item && ne <= item.eindIso) throw new Error('De nieuwe einddatum moet na ' + item.einddatum + ' liggen.');
    if (item && item.keten.vol && !p.bevestigVol) { const e = new Error('Keten vol: een nieuw tijdelijk contract wordt van rechtswege een vast contract. Kies "vast" of bevestig dat je dit weet.'); e.ketenVol = true; throw e; }
    if (item && item.keten.grens && ne > item.keten.grens && !p.bevestigVol) { const e = new Error('Dit komt boven de 36 maanden. De keten begon op ' + nl(item.keten.start) + ', dus een tijdelijk contract kan tot en met ' + nl(item.keten.grens) + '. Loopt het langer door, dan wordt het van rechtswege een vast contract (art. 7:668a BW).'); e.ketenVol = true; throw e; }
  }
  if (p.advies && !ADVIES[p.advies]) throw new Error('Onbekend advies.');
}

// v0.64.0: is de verlenging ook echt getekend? Shiftbase maakt de contractregel meteen aan bij het versturen (e-sign);
// de API kent geen handtekeningveld. Het getekende contract-PDF komt pas bij Bestanden nadat beide partijen getekend hebben
// (Juana, ongetekend: geen nieuw PDF; Isaac, getekend: PDF "Arbeidscontract - naam"). Dus: een "Arbeidscontract"-bestand
// dat NÁ de start van het huidige contract is aangemaakt. Het PDF van het huidige contract zelf (meestal binnen enkele
// dagen na de start) telt niet mee: ondergrens = start + 14 dagen, en hooguit 120 dagen vóór het einde.
const ONDERTEKEN_START_MARGE = 14, ONDERTEKEN_MAX_VOORAF = 120;
function ondertekening(bestanden, startIso, eindIso) {
  const start = dag(startIso), eind = dag(eindIso); if (!start || !eind) return { getekend: false, pdf: null };
  const ondergrens = new Date(Math.max(start.getTime() + ONDERTEKEN_START_MARGE * 864e5, eind.getTime() - ONDERTEKEN_MAX_VOORAF * 864e5));
  let beste = null;
  for (const f of bestanden || []) {
    if (!/arbeidscontract|contract/i.test(String(f.titel || '')) || !/pdf/i.test(String(f.type || 'pdf'))) continue;
    const d = dag(f.gemaakt); if (!d || d < ondergrens) continue;
    if (!beste || d > beste.d) beste = { d, titel: f.titel, datum: nl(f.gemaakt) };
  }
  return beste ? { getekend: true, pdf: { titel: beste.titel, datum: beste.datum } } : { getekend: false, pdf: null };
}
// Past de handtekeningstatus toe op de lijst. bestandenPerMid = { mid: [{titel,type,gemaakt}] } (alleen voor verlengde contracten opgehaald).
// Alleen items die nu "afgerond: verlengd" zijn, krijgen de nieuwe open status; fouten bij het ophalen laten de status ongemoeid.
function metHandtekening(lijst, bestandenPerMid, fouten) {
  for (const x of lijst || []) {
    if (!x.vervolg || x.status !== 'afgerond') continue;
    if (x.contract && x.contract.getekend) { x.handtekening = { getekend: true, pdf: { titel: 'Verlenging', datum: x.contract.getekend } }; x.titel += ' — getekend op ' + x.contract.getekend; continue; } // v0.69.0: getekend via het dashboard
    if (fouten && fouten[x.mid]) { x.handtekening = { onbekend: true, fout: fouten[x.mid] }; continue; }
    const o = ondertekening((bestandenPerMid || {})[x.mid], x.startIso, x.eindIso);
    x.handtekening = o;
    if (o.getekend) { x.titel += ' — getekend (PDF ' + o.pdf.datum + ')'; continue; }
    const dagenTotStart = x.dagenTotEinde; // nieuw contract start op de einddatum van het huidige
    x.status = 'wacht-handtekening'; x.open = true; x.urgentie = dagenTotStart <= 7 ? 'rood' : 'oranje';
    x.titel = 'Verlengd in Shiftbase — handtekening nog niet gezien';
    x.uitleg = 'Het getekende contract staat nog niet bij Bestanden. Controleer in Shiftbase (Contracten → Bekijk status) wie nog moet tekenen.';
  }
  return lijst;
}

module.exports = { ketenGrens, contractVan, vind, eindDatums, ondertekening, metHandtekening, overzicht, controleer, verstuurdeBrief, sleutel, BESLUITEN, ADVIES, VENSTER, DEADLINE };
