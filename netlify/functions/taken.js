// ============================================================
// /api/taken — fase 1: de takenlijst op het Overzicht ("Vandaag te doen").
// Eén lijst van concrete acties, afgeleid uit:
//   1. de laatste run van elke automatische check (hr_signaleringen.details.gevonden) — gratis;
//      ?live=1 draait de dagelijkse checks opnieuw in droogloop voor een verse stand (Shiftbase-calls);
//   2. open dossiers in de database (sommaties niet verwerkt, overplaatsing niet ondertekend);
//   3. open on-/offboarding-checklists (hr_checklists).
// Items die niet vanzelf verdwijnen (stille afwezigen, bewaartermijnen, datakwaliteit, pieken) kunnen
// als 'afgehandeld' worden gemarkeerd (POST {sleutel, dagen}); ze blijven dan `dagen` verborgen.
// Urgentie: rood = wettelijke/financiële deadline (nu), oranje = deze week, grijs = ter info.
// ============================================================
const { beveiligd, body, admin, logActie } = require('./_lib/auth');
const S = require('./_lib/sheets');
const C = require('./_lib/config');
const { parseNLDatum, dagenTot } = require('./_lib/util');

const LIVE_CHECKS = ['personeelsnr', 'loonronde', 'nieuwe-medewerkers', 'aanzegtermijnen', 'loonheffing-herinneringen', 'ontslag-herinneringen', 'korting-herinneringen', 'contractketen', 'verzuim', 'verlengingen'];
const W8 = () => require('./_lib/weekend'); // v0.53.4
const ALLE_CHECKS = LIVE_CHECKS.concat(['mail-bounces', 'stille-afwezigen', 'weekend-beschikbaarheid', 'vakantiepieken', 'bewaartermijnen', 'data-hygiene', 'jeugd', 'oproepaanbod']);

function stempelNL(iso) { try { return new Date(iso).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }

// Laatste run per check uit hr_signaleringen
async function laatsteRuns() {
  // v0.71.1: eerst alleen opzoeken wat per check de laatste run is, daarna alleen daarvan de bevindingen. In 'details' zitten ook complete
  // mailvoorbeelden (HTML); die van honderden runs meelezen kostte seconden. Alleen de checks van de takenlijst tellen mee, zodat wekelijkse
  // en maandelijkse checks niet meer wegvallen door de vele runs van andere checks.
  const { data, error } = await admin().from('hr_signaleringen').select('id,check,tijdstip').in('check', ALLE_CHECKS).order('tijdstip', { ascending: false }).limit(1000);
  if (error) throw new Error('hr_signaleringen: ' + error.message);
  const uit = {}, perId = {};
  for (const r of data || []) if (!uit[r.check]) { uit[r.check] = { tijd: r.tijdstip, gevonden: [] }; perId[r.id] = r.check; }
  if (Object.keys(perId).length) {
    const d = await admin().from('hr_signaleringen').select('id,gevonden:details->gevonden').in('id', Object.keys(perId).map(Number));
    if (d.error) throw new Error('hr_signaleringen: ' + d.error.message);
    for (const r of d.data || []) if (perId[r.id]) uit[perId[r.id]].gevonden = r.gevonden || [];
  }
  return uit;
}

// v0.69.1: contracttaken altijd vers uit Shiftbase, niet de uitslag van de ochtendcontrole (07:05). Anders blijven opgeloste meldingen,
// getekende contracten en nieuwe besluiten een dag lang verkeerd staan. Droogloop: geen mails, geen logregel.
// Lukt het niet (fout, te traag, of Shiftbase geeft ineens niets terug), dan geldt de laatst bewaarde uitslag.
const VERS = ['verlengingen', 'contractketen', 'aanzegtermijnen'], VERS_MAX_MS = 6000;
async function verseContracten(maxMs) {
  let klok;
  try {
    const sig = require('./_lib/signaleringen'), contracten = require('./_lib/shiftbase').sbGet('contracts');
    const werk = Promise.all([contracten, ...VERS.map(n => sig.CHECKS[n](true))]);
    const r = await Promise.race([werk, new Promise((ok, fout) => { klok = setTimeout(() => fout(new Error('duurt te lang')), maxMs || VERS_MAX_MS); })]);
    if (!(r[0] || []).length) throw new Error('geen contracten ontvangen');
    return Object.fromEntries(VERS.map((n, i) => [n, r[i + 1].gevonden || []]));
  } catch (e) { console.warn('verse contracttaken:', e.message); return null; }
  finally { clearTimeout(klok); }
}
function voegVersToe(runs, vers, nu) {
  if (!vers) return false;
  if (!vers.verlengingen.length && ((runs.verlengingen || {}).gevonden || []).length >= 5) return false; // van veel naar niets: niet vertrouwen
  VERS.forEach(n => { runs[n] = { tijd: nu, gevonden: vers[n] }; }); return true;
}

// Vertaling van check-bevindingen naar taken
function uitCheck(naam, items, tijd) {
  const t = [];
  const bron = { bron: naam, stand: stempelNL(tijd) };
  for (const g of items || []) {
    const n0 = t.length;
    if (naam === 'nieuwe-medewerkers') t.push(Object.assign({}, bron, { urgentie: 'rood', sleutel: naam + '|' + g.naam, titel: 'Loonheffingsuitnodiging versturen', sub: g.naam + ' · ' + (g.winkel || '-') + ' · start ' + (g.start || '?') + ' — zonder verklaring geldt het anoniementarief (52%)', naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'loonmail', persoon: { naam: g.naam, email: g.email || '' }, label: 'Uitnodiging' }, extra: { soort: 'onboarding', label: 'Onboarding starten' } }));
    else if (naam === 'aanzegtermijnen') {
      const laat = g.dagenTotDeadline < 0, snel = g.dagenTotDeadline <= 7, totEinde = Math.min(Math.max((g.dagenTotEinde || 0) + 1, 1), 90);
      t.push(Object.assign({}, bron, { urgentie: laat || snel ? 'rood' : 'oranje', sleutel: naam + '|' + g.naam, titel: laat ? 'Aanzegging TE LAAT (' + (-g.dagenTotDeadline) + ' dagen) — vergoeding loopt op' : 'Aanzegging versturen' + (g.dagenTotDeadline === 0 ? ' (deadline vandaag)' : ' (deadline over ' + g.dagenTotDeadline + ' dagen)'), sub: g.naam + ' · ' + (g.winkel || '-') + ' · contract eindigt ' + g.einddatum + ' (art. 7:668 BW)', naam: g.naam, email: g.email || '', winkel: g.winkel || '',
        actie: { soort: 'ontslagmail', persoon: { naam: g.naam, email: g.email || '', einddatum: g.einddatum, type: 'aanzegging' }, label: 'Aanzegging' },
        // Medewerker wil zelf niet verlengen / zegt op: dan geen aanzegging maar een bevestiging van de opzegging (ontslagbevestiging + PDF).
        // Zodra die verstuurd is, valt de melding vanzelf weg (de check kijkt naar een verzonden ontslag/aanzegging-rij).
        extra: { soort: 'ontslagmail', persoon: { naam: g.naam, email: g.email || '', einddatum: g.einddatum, type: 'ontslag', zelfOpgezegd: true }, label: 'Zegt zelf op' },
        afhandelbaar: true, afhandelOpties: [
          { label: 'Contract verlengd (ook in Shiftbase zetten)', dagen: totEinde, opmerking: 'contract verlengd' },
          { label: 'Mondeling/anders geregeld', dagen: totEinde, opmerking: 'anders geregeld' }
        ] }));
    }
    else if (naam === 'loonheffing-herinneringen' && g.soort === 'indienst') t.push(Object.assign({}, bron, { urgentie: g.gestopt ? 'rood' : 'oranje', sleutel: naam + '|indienst|' + g.naam, titel: g.gestopt ? 'Indiensttredingsformulier: na ' + (g.eerder || 0) + ' herinneringen nog niets — zelf contact opnemen' : 'Indiensttredingsformulier ontbreekt (loonheffing is binnen)', sub: g.naam + ' · ' + (g.eerder || 0) + ' herinnering(en) met de link naar het online formulier, automatisch max. 1 per 3 dagen · gaat pas naar salaris als het binnen is', naam: g.naam, email: g.email || '', actie: { soort: 'dossier', label: 'Dossier' } })); // v0.39.0
    else if (naam === 'loonheffing-herinneringen') { const d = parseNLDatum(g.deadline), over = d ? -dagenTot(d) : 0; t.push(Object.assign({}, bron, { urgentie: (g.eerder || 0) >= 3 || over > 14 ? 'rood' : 'oranje', sleutel: naam + '|' + g.naam, titel: (g.eerder || 0) >= 3 ? 'Loonheffingsverklaring: na 3 herinneringen nog niets — zelf contact opnemen' : 'Loonheffingsverklaring niet ontvangen', sub: g.naam + ' · deadline ' + (g.deadline || '?') + (over > 0 ? ' (' + over + ' dagen verstreken)' : '') + ' · ' + (g.eerder || 0) + ' herinnering(en), automatisch max. 1 per 3 dagen', naam: g.naam, email: g.email || '', actie: { soort: 'loonmail', persoon: { naam: g.naam, email: g.email || '', rij: g.rij, deadline: g.deadline }, label: 'Herinnering' }, extra: { soort: 'dossier', label: 'Dossier' } })); }
    else if (naam === 'ontslag-herinneringen') t.push(Object.assign({}, bron, { urgentie: (g.eerder || 0) >= 3 ? 'rood' : 'oranje', sleutel: naam + '|' + g.naam, titel: (g.type === 'aanzegging' ? 'Aanzegging' : 'Ontslagbevestiging') + ' nog niet ondertekend retour', sub: g.naam + ' · verstuurd ' + (g.verzonden || '?') + ' · ' + (g.eerder || 0) + ' herinnering(en)' + (g.gestopt ? ' · herinneringen gestopt — bevestig de uitdiensttreding (Ontslag & aanzegging → ✓ Bevestig uitdiensttreding; tekenen is niet nodig) of upload het document zelf' : ''), naam: g.naam, email: g.email || '', actie: { soort: 'ontslagmail', persoon: { naam: g.naam, email: g.email || '', rij: g.rij }, label: 'Herinnering' }, extra: { soort: 'dossier', label: 'Dossier' } }));
    else if (naam === 'korting-herinneringen') t.push(Object.assign({}, bron, { urgentie: 'oranje', sleutel: naam + '|' + g.naam, titel: 'Loonheffingskorting-formulier niet retour (' + (g.keuze || '?') + ')', sub: g.naam + ' · verstuurd ' + (g.verzonden || '?') + ' · ' + (g.eerder || 0) + ' herinnering(en)' + (g.gestopt ? ' · automatische herinneringen gestopt — bel even, of upload het document zelf (⋯ → ⬆ Zelf uploaden)' : ''), naam: g.naam, email: g.email || '', actie: { soort: 'korting', persoon: { naam: g.naam, email: g.email || '', rij: g.rij }, label: 'Herinnering' } }));
    // v0.27.4: mail niet aangekomen (Resend bounce/spam) — blijft staan tot HR hem afhandelt
    else if (naam === 'mail-bounces') t.push(Object.assign({}, bron, { urgentie: g.bron === 'ontslag' || g.bron === 'loonheffing' || g.bron === 'salaris' ? 'rood' : 'oranje', afhandelbaar: true,
      afhandelOpties: [{ label: 'Opnieuw verstuurd naar het juiste adres', dagen: 30, opmerking: 'opnieuw verstuurd' }, { label: 'Anders geregeld (geprint / persoonlijk)', dagen: 30, opmerking: 'anders geregeld' }],
      sleutel: naam + '|' + g.id, titel: 'Mail niet aangekomen: ' + (g.soort || g.bron), sub: g.naam + ' · ' + (g.email || '-') + ' · verstuurd ' + (g.verstuurd || '?') + (g.status === 'klacht' ? ' · als spam gemarkeerd' : ' · adres bestaat niet of weigert') + ' — controleer het e-mailadres en verstuur opnieuw', naam: g.naam, email: g.email || '', winkel: g.winkel || '' }));
    else if (naam === 'stille-afwezigen') t.push(Object.assign({}, bron, { urgentie: 'oranje', afhandelbaar: true, sleutel: naam + '|' + g.naam, titel: 'Stille afwezige: check bij de store manager', sub: g.naam + ' · ' + (g.winkel || '-') + ' · ' + (g.laatsteDienst ? 'laatste dienst ' + g.laatsteDienst + ' (' + g.dagen + ' dagen)' : 'geen dienst in ' + C.STIL_LOOKBACK_DAGEN + ' dagen'), naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'dossier', label: 'Dossier' }, extra: { soort: 'sommatie', persoon: { naam: g.naam, email: g.email || '' }, label: 'Oproepbrief' } }));
    // v0.53.4: wél beschikbaar opgegeven maar niet ingeroosterd → geen brief, maar het rooster bespreken met de store manager
    else if (naam === 'weekend-beschikbaarheid' && g.beschikbaarheid && g.beschikbaarheid.status === 'beschikbaar') t.push(Object.assign({}, bron, { urgentie: 'grijs', afhandelbaar: true, sleutel: naam + '|' + g.naam, titel: 'Weekend: wél beschikbaar, niet ingeroosterd — rooster bespreken met store manager', sub: g.naam + ' · ' + (g.winkel || '-') + ' · ' + W8().beschikbaarheidTekst(g.beschikbaarheid) + (g.doordeweeks != null ? ' · ' + g.doordeweeks + ' doordeweekse diensten' : ''), naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'dossier', label: 'Dossier' } }));
    else if (naam === 'weekend-beschikbaarheid') t.push(Object.assign({}, bron, { urgentie: 'grijs', afhandelbaar: true, sleutel: naam + '|' + g.naam, titel: 'Weekendbeschikbaarheid: gesprek + brief (huisregel 2)', sub: g.naam + ' · ' + (g.winkel || '-') + (g.doordeweeks != null ? ' · ' + g.doordeweeks + ' doordeweekse diensten, laatste weekenddienst ' + (g.laatsteWeekendDienst || 'onbekend') : '') + (W8().beschikbaarheidTekst(g.beschikbaarheid) ? ' · ' + W8().beschikbaarheidTekst(g.beschikbaarheid) : ''), naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'beschikbaarheid', persoon: { naam: g.naam, email: g.email || '', winkel: g.winkel || '' }, label: 'Brief' } }));
    else if (naam === 'loonronde') t.push(Object.assign({}, bron, { urgentie: g.dagen <= 0 ? 'rood' : 'oranje', sleutel: naam + '|' + g.sleutel, titel: g.titel, sub: g.sub + ' · ' + (g.stap === 'uren' || g.stap === 'ziekte' ? 'uurloners' : 'vastloners') + ' · ' + g.loonmaand, actie: { soort: 'tab', tab: 'loonadmin', label: 'Openen' } }));
    else if (naam === 'vakantiepieken') t.push(Object.assign({}, bron, { urgentie: 'grijs', afhandelbaar: true, sleutel: naam + '|' + (g.winkel || '') + '|' + (g.week || ''), titel: 'Afwezigheidspiek: ' + (g.winkel || '?') + (g.week ? ' ' + g.week : ''), sub: (g.bezetting ? Math.round(((g.app || 0) + (g.pend || 0) + (g.stil || 0)) / g.bezetting * 100) + '% van ' + g.bezetting + ' tegelijk weg' : '') + (g.namen && g.namen.length ? ' · ' + g.namen.slice(0, 5).join(', ') : ''), winkel: g.winkel || '', actie: { soort: 'tab', tab: 'vakantie', label: 'Planner' } }));
    else if (naam === 'bewaartermijnen') { items = (items || []).filter(x => x.ref); if (items.length && !t.some(x => x.bron === 'bewaartermijnen')) { const n = items.length, ng = items.filter(x => !x.gekoppeld).length; t.push(Object.assign({}, bron, { urgentie: 'grijs', afhandelbaar: true, sleutel: naam + '|' + n, titel: 'AVG: ' + n + ' oud-medewerker(s) voorbij de bewaartermijn', sub: items.reduce((a, x) => a + (x.aantal || 0), 0) + ' regels' + (ng ? ' · ' + ng + ' niet in Shiftbase gevonden' : '') + ' · beoordelen en verwijderen (beheerder)', actie: { soort: 'tab', tab: 'bewaartermijn', label: 'Bewaartermijnen' } })); } }
    else if (naam === 'verlengingen') {
      // Fase 4c: één taak per aflopend contract (vervangt de losse aanzeg- en ketentaken voor dezelfde persoon)
      const persoon = { naam: g.naam, email: g.email || '', winkel: g.winkel || '', mid: g.mid, startIso: g.startIso, eindIso: g.eindIso, einddatum: g.einddatum, dagenTotEinde: g.dagenTotEinde, deadline: g.deadline, wettelijkeDeadline: g.wettelijkeDeadline, aanzegplichtig: g.aanzegplichtig, duurMnd: g.duurMnd, keten: g.keten, besluit: g.besluit, smAdvies: g.smAdvies || null };
      const ketenTekst = (g.keten ? g.keten.aantal + ' contract' + (g.keten.aantal === 1 ? '' : 'en') + ', ' + require('./_lib/util').duurTekst(g.keten.maanden) + (g.keten.vol ? ' · keten vol' : g.keten.laatste ? ' · volgende = laatste tijdelijke' : '') : '');
      // v0.31.2: wie het besluit vastlegde en wanneer
      const doorVan = d => { const n = String(d || '').split('@')[0]; return n ? n.charAt(0).toUpperCase() + n.slice(1) : ''; };
      const opNL = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '-' + m[2] : ''; };
      const wie = g.besluit && (g.besluit.door || g.besluit.op) ? ' (' + [doorVan(g.besluit.door), opNL(g.besluit.op)].filter(Boolean).join(', ') + ')' : '';
      const bes = g.besluit ? ' · besluit: ' + g.besluit.label + wie + (g.besluit.nieuweEind ? ' t/m ' + g.besluit.nieuweEind.split('-').reverse().join('-') : '') + (g.besluit.advies ? ' (SM: ' + g.besluit.adviesLabel.toLowerCase() + ')' : '') : '' + (g.aanzegplichtig ? '' : ' · korter dan 6 mnd: geen aanzegplicht');
      const sub = g.naam + ' · ' + (g.winkel || '-') + ' · contract eindigt ' + g.einddatum + ' (over ' + g.dagenTotEinde + ' dagen) · ' + ketenTekst + bes + (g.uitleg ? ' — ' + g.uitleg : '');
      const besluitKnop = { soort: 'verlenging', persoon, label: g.besluit ? 'Besluit wijzigen' : 'Besluit vastleggen' };
      const t0 = Object.assign({}, bron, { urgentie: g.urgentie, sleutel: naam + '|' + g.status + '|' + g.mid + '|' + g.eindIso, titel: g.titel, sub, naam: g.naam, email: g.email || '', winkel: g.winkel || '', verlenging: true, advies: !g.besluit && g.smAdvies ? { code: g.smAdvies.advies, label: g.smAdvies.label, opmerking: g.smAdvies.opmerking || '' } : null }); // v0.44.1: advies SM als eigen regel
      if (g.status === 'besluit-nodig') t.push(Object.assign(t0, { actie: besluitKnop, extra: { soort: 'dossier', label: 'Dossier' } }));
      else if (g.status === 'wacht-aanzegging') t.push(Object.assign(t0, { actie: { soort: 'ontslagmail', persoon: { naam: g.naam, email: g.email || '', einddatum: g.einddatum, type: 'aanzegging' }, label: 'Aanzegging' }, extra: besluitKnop }));
      else if (g.status === 'wacht-bevestiging') t.push(Object.assign(t0, { actie: { soort: 'ontslagmail', persoon: { naam: g.naam, email: g.email || '', einddatum: g.einddatum, type: 'ontslag', zelfOpgezegd: true }, label: 'Ontslagbevestiging' }, extra: besluitKnop }));
      else if (['wacht-shiftbase', 'wacht-tekenen', 'zet-shiftbase'].includes(g.status)) t.push(Object.assign(t0, { actie: { soort: 'verlengcontract', persoon, label: { 'wacht-shiftbase': 'Contract maken', 'wacht-tekenen': 'Contract bekijken', 'zet-shiftbase': 'Zet in Shiftbase' }[g.status] }, extra: besluitKnop, afhandelbaar: true, afhandelOpties: [{ label: 'Staat in Shiftbase / anders geregeld', dagen: Math.min(Math.max((g.dagenTotEinde || 0) + 1, 1), 90), opmerking: g.status }] }));
      else t.push(Object.assign(t0, { actie: besluitKnop, extra: { soort: 'dossier', label: 'Dossier' }, afhandelbaar: true, afhandelOpties: [{ label: g.status === 'wacht-handtekening' ? 'Getekend / op papier geregeld' : 'Opgelost / klopt toch', dagen: Math.min(Math.max((g.dagenTotEinde || 0) + 1, 1), 90), opmerking: g.status }] }));
    }
    else if (naam === 'contractketen' && g.soort === 'vast') t.push(Object.assign({}, bron, { urgentie: 'rood', afhandelbaar: true, afhandelOpties: [{ label: 'Opgelost: contract is onbepaalde tijd', dagen: 90, opmerking: 'vast' }, { label: 'Telling klopt niet (aantal gecorrigeerd)', dagen: 30, opmerking: 'telling' }], sleutel: naam + '|vast|' + g.naam, titel: 'Ketenregeling: tijdelijk verlengd terwijl de keten vol is — van rechtswege vast?', sub: g.naam + ' · ' + (g.winkel || '-') + ' · verlengd t/m ' + g.verlengdTot + ' · ' + g.aantal + ' contracten (' + (g.contracten || '') + '), ' + g.maanden + ' mnd', naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'dossier', label: 'Dossier' } }));
    else if (naam === 'contractketen' && g.soort === 'keten') t.push(Object.assign({}, bron, { urgentie: g.vol ? 'rood' : 'oranje', afhandelbaar: true, afhandelOpties: [{ label: 'Vast contract gegeven (in Shiftbase gezet)', dagen: 90, opmerking: 'vast contract' }, { label: 'Besloten: niet verlengen → aanzegging volgt', dagen: Math.min((g.dagenTotEinde || 0) + 1, 90), opmerking: 'niet verlengen' }], sleutel: naam + '|keten|' + g.naam, titel: g.vol ? 'Ketenregeling: verlengen kan alleen nog als vast contract' : 'Ketenregeling: volgende contract is het laatste tijdelijke', sub: g.naam + ' · ' + (g.winkel || '-') + ' · contract eindigt ' + g.einddatum + ' (over ' + g.dagenTotEinde + ' dagen) · ' + g.aantal + ' contract' + (g.aantal === 1 ? '' : 'en') + (g.contracten ? ' (vanaf ' + g.contracten + ')' : '') + (g.gecorrigeerd ? ' [aantal door HR]' : '') + ', ' + g.maanden + ' mnd', naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'dossier', label: 'Dossier' }, extra: { soort: 'ontslagmail', persoon: { naam: g.naam, email: g.email || '', einddatum: g.einddatum, type: 'aanzegging' }, label: 'Aanzegging' } }));
    else if (naam === 'contractketen' && g.soort === 'proeftijd') t.push(Object.assign({}, bron, { urgentie: g.dagenTotEinde <= 3 ? 'rood' : 'oranje', afhandelbaar: true, afhandelOpties: [{ label: 'Proeftijdgesprek gevoerd — blijft', dagen: 30, opmerking: 'proeftijd ok' }], sleutel: naam + '|proeftijd|' + g.naam, titel: 'Proeftijd eindigt ' + (g.dagenTotEinde > 0 ? 'over ' + g.dagenTotEinde + ' dagen' : g.dagenTotEinde === 0 ? 'vandaag' : '(verstreken)') + ' — gesprek + beslissing', sub: g.naam + ' · ' + (g.winkel || '-') + ' · in dienst ' + g.start + ' · proeftijd t/m ' + g.proeftijdEinde + ' (indien overeengekomen)', naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'gesprek', gs: 'proeftijd', label: 'Gesprek vastleggen' }, extra: { soort: 'ontslagmail', persoon: { naam: g.naam, email: g.email || '', type: 'ontslag' }, label: 'Proeftijdontslag' } }));
    else if (naam === 'verzuim' && g.soort === 'mijlpaal') t.push(Object.assign({}, bron, { urgentie: g.teLaat || g.over <= 2 ? 'rood' : 'oranje', afhandelbaar: true, afhandelOpties: [{ label: 'Gedaan en vastgelegd', dagen: 14, opmerking: g.mijlpaal }], sleutel: naam + '|' + g.mijlpaalDag + '|' + g.naam, titel: 'Poortwachter: ' + g.mijlpaal + (g.teLaat ? ' — ' + (-g.over) + ' dagen geleden' : g.over === 0 ? ' — vandaag' : ' — over ' + g.over + ' dagen'), sub: g.naam + ' · ' + (g.winkel || '-') + ' · ziek sinds ' + g.sinds + ' (dag ' + g.dag + ')', naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'gesprek', gs: 'verzuim', label: 'Gesprek vastleggen' } }));
    else if (naam === 'verzuim' && g.soort === 'frequent') t.push(Object.assign({}, bron, { urgentie: 'oranje', afhandelbaar: true, afhandelOpties: [{ label: 'Verzuimgesprek gevoerd', dagen: 60, opmerking: 'verzuimgesprek' }], sleutel: naam + '|frequent|' + g.naam, titel: 'Frequent verzuim: ' + g.meldingen + ' ziekmeldingen in 12 maanden — gesprek plannen', sub: g.naam + ' · ' + (g.winkel || '-') + ' · laatste melding ' + g.laatste, naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'gesprek', gs: 'verzuim', label: 'Gesprek vastleggen' } }));
    else if (naam === 'verzuim' && g.soort === 'lopend') t.push(Object.assign({}, bron, { urgentie: 'grijs', afhandelbaar: true, sleutel: naam + '|lopend|' + g.naam, titel: 'Lopend verzuim (dag ' + g.dag + ') — contact houden', sub: g.naam + ' · ' + (g.winkel || '-') + ' · ziek sinds ' + g.sinds, naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'dossier', label: 'Dossier' } }));
    else if (naam === 'jeugd' && g.soort === 'atw') t.push(Object.assign({}, bron, { urgentie: 'rood', afhandelbaar: true, afhandelOpties: [{ label: 'Rooster aangepast', dagen: 7, opmerking: 'rooster aangepast' }], sleutel: naam + '|atw|' + g.naam + '|' + g.datum, titel: 'Arbeidstijdenwet: rooster aanpassen (' + g.leeftijd + ' jaar)', sub: g.naam + ' · ' + (g.winkel || '-') + ' · ' + g.datum + (g.dienst ? ' ' + g.dienst : '') + ' · ' + g.wat, naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'link', url: 'https://app.shiftbase.com', label: 'Shiftbase' } }));
    else if (naam === 'jeugd' && g.soort === 'verjaardag') t.push(Object.assign({}, bron, { urgentie: 'grijs', afhandelbaar: true, afhandelOpties: [{ label: 'Doorgegeven aan salaris', dagen: 30, opmerking: 'jeugdloon doorgegeven' }], sleutel: naam + '|verjaardag|' + g.naam + '|' + g.op, titel: 'Minimumjeugdloon: wordt ' + g.wordt + ' op ' + g.op + ' — doorgeven aan salaris', sub: g.naam + ' · ' + (g.winkel || '-'), naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'dossier', label: 'Dossier' } }));
    else if (naam === 'oproepaanbod') t.push(Object.assign({}, bron, { afhandelbaar: true, afhandelOpties: [{ label: 'Aanbod al gedaan (buiten het dashboard)', dagen: 330, opmerking: 'aanbod gedaan' }], urgentie: g.teLaat || g.over <= 7 ? 'rood' : 'oranje', sleutel: naam + '|' + g.naam, titel: 'Aanbod vaste arbeidsomvang versturen' + (g.teLaat ? ' — ' + (-g.over) + ' dagen over de 12-maandsgrens' : ' (grens over ' + g.over + ' dagen)'), sub: g.naam + ' · ' + (g.winkel || '-') + ' · oproep sinds ' + g.sinds + ' · gemiddeld ' + g.gemPerWeek + ' u/week', naam: g.naam, email: g.email || '', winkel: g.winkel || '', actie: { soort: 'oproep', persoon: g, label: 'Aanbod' }, extra: { soort: 'dossier', label: 'Dossier' } }));
    else if (naam === 'personeelsnr') t.push(Object.assign({}, bron, { urgentie: g.laat ? 'rood' : 'oranje', sleutel: naam + '|' + g.naam, titel: 'Personeelsnummer ontbreekt in Shiftbase' + (g.laat ? ' — ' + g.dagen + ' dagen in dienst' : ''), sub: g.naam + ' · ' + (g.winkel || '-') + ' · in dienst sinds ' + g.start.split('-').reverse().join('-') + ' · vraag het nummer aan Mahdia en vul het in bij Employee nr', naam: g.naam, email: g.email || '', winkel: g.winkel || '', mid: g.mid, actie: { soort: 'link', url: 'https://app.shiftbase.com', label: 'Shiftbase' } }));
    else if (naam === 'data-hygiene') t.push(Object.assign({}, bron, { urgentie: 'grijs', afhandelbaar: true, sleutel: naam + '|' + g.naam, titel: 'Shiftbase aanvullen: ' + (g.mist || 'gegevens') + ' ontbreekt', sub: g.naam + ' · ' + (g.winkel || '-'), naam: g.naam, winkel: g.winkel || '', actie: { soort: 'link', url: 'https://app.shiftbase.com', label: 'Shiftbase' } }));
    // v0.34.9: sorteerdatum (ISO) zodat de takenlijst op datum kan
    const dt = datumVoor(naam, g);
    for (let i = n0; i < t.length; i++) if (!t[i].datum && dt) t[i].datum = dt;
  }
  return t;
}

// v0.34.9: ISO-datum (jjjj-mm-dd) uit Date, ISO- of NL-notatie (dd-mm-jjjj); anders null
function isoVan(x) {
  if (!x) return null;
  if (x instanceof Date) return isNaN(x) ? null : x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  const s = String(x).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})/); if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  return null;
}
function overDagen(n) { if (n == null || isNaN(n)) return null; const d = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' }) + 'T12:00:00'); d.setDate(d.getDate() + Number(n)); return isoVan(d); }
// De datum waar de taak om draait: deadline, einddatum, mijlpaal of verzenddatum
function datumVoor(naam, g) {
  switch (naam) {
    case 'nieuwe-medewerkers': return isoVan(g.start);
    case 'aanzegtermijnen': return overDagen(g.dagenTotDeadline) || isoVan(g.einddatum);
    case 'loonheffing-herinneringen': return isoVan(g.deadline);
    case 'ontslag-herinneringen': case 'korting-herinneringen': return isoVan(g.verzonden);
    case 'stille-afwezigen': return isoVan(g.laatsteDienst);
    case 'verlengingen': return isoVan(g.deadline) || isoVan(g.eindIso) || isoVan(g.einddatum);
    case 'contractketen': return isoVan(g.soort === 'proeftijd' ? g.proeftijdEinde : g.soort === 'vast' ? g.verlengdTot : g.einddatum);
    case 'verzuim': return g.soort === 'mijlpaal' ? overDagen(g.over) : isoVan(g.soort === 'frequent' ? g.laatste : g.sinds);
    case 'jeugd': return isoVan(g.soort === 'atw' ? g.datum : g.op);
    case 'oproepaanbod': return overDagen(g.over);
    case 'personeelsnr': return isoVan(g.start);
    default: return null;
  }
}

async function uitDatabase() {
  const t = [];
  const [som, opl] = await Promise.all([S.getSommatie(), S.getOverplaatsing()]);
  for (const r of som) if (r.verwerkt !== 'Ja' && /finale|staande voet|oproep/i.test(r.type || '')) t.push({ bron: 'dossier', urgentie: 'oranje', sleutel: 'som|' + r.rij, datum: isoVan(r.datumAfspraak), titel: r.type + ' afhandelen (gesprek gepland ' + (r.datumAfspraak || '?') + ')', sub: r.naam + ' · ' + (r.bv || '') + ' · verstuurd ' + (r.verzenddatum || '?'), naam: r.naam, email: r.email, actie: { soort: 'tab', tab: 'sommatie', zoek: r.naam, label: 'Sommaties' }, extra: { soort: 'dossier', label: 'Dossier' } });
  for (const r of opl) if (String(r.status || '').indexOf('Verstuurd') === 0 && r.ondertekend !== 'Ja') { const d = parseNLDatum(r.verzenddatum), dagen = d ? -dagenTot(d) : 0; if (dagen >= 7) t.push({ bron: 'dossier', urgentie: 'grijs', sleutel: 'opl|' + r.rij, datum: isoVan(r.verzenddatum), titel: 'Overplaatsing nog niet ondertekend (niet verplicht)', sub: r.naam + ' · ' + r.huidigeBV + ' → ' + r.nieuweBV + ' · verstuurd ' + r.verzenddatum, naam: r.naam, email: r.email, actie: { soort: 'archiveer', type: 'overplaatsing', rij: r.rij, label: 'Archiveren' }, extra: { soort: 'tab', tab: 'overplaatsing', zoek: r.naam, label: 'Overplaatsing' } }); }
  return t;
}

// Fase 3a: lage check-ins (dag 30/60) die nog niet opgevolgd zijn
async function uitCheckins() {
  const t = [];
  try {
    const { data } = await admin().from('hr_checkin').select('id,medewerker_id,naam,email,winkel,moment,score,laag_reden,opmerking,ingevuld_op').eq('laag', true).is('opgevolgd_op', null).not('ingevuld_op', 'is', null).limit(200);
    for (const r of data || []) {
      const delen = String(r.laag_reden || '').split(' · ').filter(Boolean), alarm = delen.some(x => !/\d\/5$/.test(x));
      const dagen = Math.round((Date.now() - new Date(r.ingevuld_op).getTime()) / 864e5);
      t.push({ bron: 'checkin', urgentie: alarm || (r.score != null && Number(r.score) <= 2.5) || dagen >= 3 ? 'rood' : 'oranje', sleutel: 'checkin|' + r.id, datum: isoVan(r.ingevuld_op),
        titel: 'Check-in dag ' + r.moment + ': lage score — even bellen', sub: r.naam + ' · ' + (r.winkel || '-') + (r.score != null ? ' · gem. ' + String(r.score).replace('.', ',') + '/5' : '') + (delen.length ? ' · ' + delen.slice(0, 2).join(' · ') : '') + (r.opmerking ? ' · "' + String(r.opmerking).slice(0, 80) + '"' : '') + (dagen ? ' · ' + dagen + ' dagen geleden' : ''),
        naam: r.naam, email: r.email || '', winkel: r.winkel || '', actie: { soort: 'checkin-opvolgen', id: r.id, label: 'Gesprek / opgevolgd', aanleiding: 'Lage check-in dag ' + r.moment + (delen.length ? ': ' + delen.join(' · ') : '') + (r.opmerking ? ' — "' + r.opmerking + '"' : '') }, extra: { soort: 'tab', tab: 'checkin', zoek: r.naam, label: 'Antwoorden' } });
    }
  } catch (e) { /* tabel ontbreekt nog (migratie 0011) */ }
  return t;
}

// Fase 5b: MTO-acties met een deadline binnen 7 dagen (of over tijd)
async function uitMtoActies() {
  const t = [];
  try {
    const vandaag = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' }), grens = new Date(Date.now() + 7 * 864e5).toLocaleDateString('sv-SE');
    const { data } = await admin().from('hr_mto_actie').select('id,winkel,thema,titel,eigenaar,deadline,status').in('status', ['open', 'bezig']).not('deadline', 'is', null).lte('deadline', grens).limit(200);
    const TH = {}; require('./_lib/mto-vragen').THEMAS.forEach(x => { TH[x.key] = x.nl; });
    for (const a of data || []) {
      const over = Math.round((new Date(vandaag) - new Date(a.deadline)) / 864e5);
      t.push({ bron: 'mto-actie', urgentie: over > 0 ? 'rood' : 'oranje', sleutel: 'mto-actie|' + a.id, datum: isoVan(a.deadline),
        titel: 'MTO-actie' + (over > 0 ? ' — ' + over + ' dagen over de deadline' : over === 0 ? ' — deadline vandaag' : ' — deadline over ' + (-over) + ' dagen') + ': ' + a.titel,
        sub: (a.winkel || 'SLA-breed') + (a.thema ? ' · ' + (TH[a.thema] || a.thema) : '') + (a.eigenaar ? ' · eigenaar ' + a.eigenaar : '') + ' · ' + a.status,
        winkel: a.winkel || '', actie: { soort: 'mto-actie', id: a.id, label: 'Bijwerken' }, extra: { soort: 'tab', tab: 'mto', label: 'MTO' } });
    }
  } catch (e) { /* tabel ontbreekt nog (migratie 0016) */ }
  return t;
}

// v0.35.3: verblijfsdocumenten (niet-EU/EER) die binnen 60 dagen verlopen, van medewerkers die nog in dienst zijn
async function uitVerblijf() {
  const t = [];
  try {
    const [form, med] = await Promise.all([require('./_lib/indienstcontrole').laadFormulieren(), require('./_lib/shiftbase').getMedewerkers(false)]);
    const { normNaam } = require('./_lib/util'), actief = {}; (med || []).forEach(m => { actief[normNaam(m.naam)] = m; });
    const gezien = new Set(), I = require('./_lib/indienst');
    for (const ref of Object.keys(form)) { // nieuwste eerst
      const f = form[ref], n = normNaam(f.naam); if (gezien.has(n)) continue; gezien.add(n);
      const v = f.gegevens && f.gegevens.verblijf, m = actief[n]; if (!v || !v.geldigTot || !m) continue;
      const tot = isoVan(v.geldigTot), over = Math.round((new Date(tot + 'T12:00:00') - new Date(overDagen(0) + 'T12:00:00')) / 864e5);
      if (over > 60) continue;
      t.push({ bron: 'verblijf', urgentie: over <= 14 ? 'rood' : 'oranje', datum: tot, sleutel: 'verblijf|' + n + '|' + tot, afhandelbaar: true,
        afhandelOpties: [{ label: 'Nieuw document ontvangen en gecontroleerd', dagen: 365, opmerking: 'nieuw verblijfsdocument' }, { label: 'Verlenging aangevraagd (bewijs IND gezien)', dagen: 30, opmerking: 'verlenging aangevraagd' }],
        titel: 'Verblijfsdocument ' + (over < 0 ? 'VERLOPEN sinds ' + v.geldigTot + ' — medewerker mag niet werken zonder geldig document' : 'verloopt ' + (over === 0 ? 'vandaag' : 'over ' + over + ' dagen') + ' — nieuw document opvragen'),
        sub: f.naam + ' · ' + (m.winkelNaam || '-') + ' · ' + (f.gegevens.nationaliteitNaam || '') + ' · ' + (I.VERBLIJF_TYPE[v.type] || v.type) + ' · geldig tot ' + v.geldigTot,
        naam: f.naam, email: m.email || '', winkel: m.winkelNaam || '', actie: { soort: 'dossier', label: 'Dossier' } });
    }
  } catch (e) { /* geen formulieren of Shiftbase niet bereikbaar */ }
  return t;
}

// Fase 3b: vervolggesprekken die (bijna) aan de beurt zijn
async function uitGesprekken() {
  const t = [];
  try {
    const C = require('./_lib/config'), G = require('./_lib/gesprekken');
    const grens = new Date(Date.now() + 2 * 864e5).toLocaleDateString('sv-SE'), vandaag = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
    for (const r of await G.openVervolgen()) {
      if (r.vervolgDatum > grens) continue;
      const over = Math.round((new Date(vandaag) - new Date(r.vervolgDatum)) / 864e5);
      t.push({ bron: 'gesprek', urgentie: over > C.GESPREK_VERVOLG_TE_LAAT_DAGEN ? 'rood' : over >= 0 ? 'oranje' : 'grijs', sleutel: 'gesprek|' + r.id, datum: isoVan(r.vervolgDatum),
        titel: 'Vervolg ' + r.soortLabel.toLowerCase() + (over > 0 ? ' — ' + over + ' dagen over tijd' : over === 0 ? ' — vandaag' : ' — op ' + r.vervolgNL),
        sub: r.naam + ' · ' + (r.winkel || '-') + ' · gesprek ' + r.datumNL + (r.afspraken ? ' · afspraak: ' + r.afspraken.slice(0, 90) : ''),
        naam: r.naam, email: r.email || '', winkel: r.winkel || '', actie: { soort: 'gesprek-vervolg', id: r.id, gs: r.soort, label: 'Vervolggesprek vastleggen', aanleiding: 'Vervolg op ' + r.soortLabel.toLowerCase() + ' van ' + r.datumNL + (r.afspraken ? '. Afspraak was: ' + r.afspraken : '') }, extra: { soort: 'gesprek-af', id: r.id, label: '✓ Afvinken' } });
    }
  } catch (e) { /* tabel ontbreekt nog (migratie 0012) */ }
  return t;
}

// v0.61.0 Winkelprestaties: rode/oranje signalen per winkel (geen mails; HR bespreekt het met de Store Manager)
async function uitWinkelprestaties() {
  try {
    const WP = require('./_lib/winkelprestaties');
    const r = await WP.laad(12, false);
    return WP.taken(r).map(t => Object.assign(t, { afhandelbaar: true,
      afhandelOpties: [{ label: 'Besproken met Store Manager', dagen: 30, opmerking: 'besproken met SM' }, { label: 'Verklaarbaar / geen actie', dagen: 30, opmerking: 'verklaarbaar' }],
      actie: { soort: 'tab', tab: 'winkelprestaties', zoek: t.winkel, label: 'Bekijk' } }));
  } catch (e) { return []; } // koppeling nog niet aan (SQL of sleutels)
}

// Fase 4a: training & certificaten uit SLA Academy (geen mails — Academy herinnert de medewerker zelf)
async function uitAcademy() {
  const t = [];
  try {
    const A = require('./_lib/academy');
    const r = await A.laad(false);
    for (const s of r.signalen) {
      const perWinkel = s.soort === 'nooit' || s.soort === 'zonder-cert';
      t.push(Object.assign({}, s, { afhandelbaar: true,
        afhandelOpties: s.soort === 'cert' ? [{ label: 'Medewerker/SM ingelicht', dagen: 14, opmerking: 'certificaat besproken' }]
          : perWinkel ? [{ label: 'Store Manager gevraagd', dagen: s.soort === 'nooit' ? 7 : 30, opmerking: 'winkel ingelicht' }]
          : [{ label: 'Besproken', dagen: 7, opmerking: 'besproken' }],
        actie: perWinkel ? { soort: 'tab', tab: 'training', zoek: s.winkel, label: 'Bekijk' } : { soort: 'dossier', label: 'Dossier' } }));
    }
  } catch (e) { /* koppeling nog niet aan (ACADEMY_HR_SLEUTEL / hr_koppeling.sql) */ }
  return t;
}

async function uitChecklists(snel) {
  const t = [];
  try {
    const { data } = await admin().from('hr_checklists').select('id,type,naam,email,winkel,items,gestart_op,medewerker_id').is('afgerond_op', null).limit(500);
    // v0.45.1: staat iemand met een open offboarding niet meer in Shiftbase (verwijderd), dan is "einddatum in Shiftbase" geregeld → automatisch afvinken
    // v0.71.0: bij de snelle eerste lijst geen Shiftbase, dus ook niets automatisch afvinken of afronden
    let sb = null; if (!snel) try { sb = await require('./_lib/shiftbase').getMedewerkers(false); } catch (e) { sb = null; }
    const { normNaam: nn } = require('./_lib/util');
    const inSB = c => (sb || []).some(m => (c.medewerker_id && String(m.id) === String(c.medewerker_id)) || (c.email && String(m.email || '').toLowerCase() === String(c.email).toLowerCase()) || nn(m.naam) === nn(c.naam));
    for (const c of data || []) {
      if (c.type === 'offboarding' && sb && sb.length > 50 && !inSB(c)) {
        const li = (c.items || []).find(i => i.key === 'laatstedag' && !i.klaar);
        if (li) {
          const op = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Amsterdam' }).slice(0, 16);
          c.items = c.items.map(i => i.key === 'laatstedag' ? Object.assign({}, i, { klaar: true, door: 'systeem (niet meer in Shiftbase)', op }) : i);
          try { await admin().from('hr_checklists').update({ items: c.items, afgerond_op: c.items.every(i => i.klaar) ? new Date().toISOString() : null }).eq('id', c.id); } catch (e) { /* volgende keer opnieuw */ }
        }
        c.uitSB = true;
      }
      // v0.53: offboarding automatisch afronden, OFFBOARDING_AUTO_AFRONDEN_DAGEN (14) na vertrek:
      //   einddatum in Shiftbase > 14 dagen geleden, of niet meer in Shiftbase en de checklist is > 14 dagen oud. Open punten gaan mee naar de log.
      if (c.type === 'offboarding' && sb && sb.length > 50) {
        const grens = (C.OFFBOARDING_AUTO_AFRONDEN_DAGEN || 14) * 864e5;
        const m = (sb || []).find(x => (c.medewerker_id && String(x.id) === String(c.medewerker_id)) || (c.email && String(x.email || '').toLowerCase() === String(c.email).toLowerCase()) || nn(x.naam) === nn(c.naam));
        const eindMs = m && m.eind ? new Date(m.eind + 'T12:00:00').getTime() : null;
        const weg = eindMs ? Date.now() - eindMs > grens : (!m && Date.now() - new Date(c.gestart_op).getTime() > grens);
        if (weg) {
          const restant = (c.items || []).filter(i => !i.klaar).map(i => i.label);
          try {
            const { error } = await admin().from('hr_checklists').update({ afgerond_op: new Date().toISOString() }).eq('id', c.id);
            if (!error) {
              try { await require('./_lib/auth').logActie({ door: 'systeem (automatisch)', actie: 'checklist-afgerond', bron: 'offboarding', naam: c.naam, details: 'automatisch afgerond: ' + (C.OFFBOARDING_AUTO_AFRONDEN_DAGEN || 14) + ' dagen na vertrek' + (restant.length ? '; nog open: ' + restant.join(', ') : '') }); } catch (e) { /* log is bijzaak */ }
              continue;
            }
          } catch (e) { /* volgende keer opnieuw */ }
        }
      }
      const items = c.items || [], open = items.filter(i => !i.klaar);
      if (!open.length) continue;
      const dagen = Math.round((Date.now() - new Date(c.gestart_op).getTime()) / 864e5);
      t.push({ bron: 'checklist', urgentie: c.type === 'offboarding' || dagen > 14 ? 'oranje' : 'grijs', sleutel: 'chk|' + c.id, datum: isoVan(c.gestart_op), titel: (c.type === 'onboarding' ? 'Onboarding' : 'Offboarding') + ': ' + open.length + ' van ' + items.length + ' punten open', sub: c.naam + ' · ' + (c.winkel || '-') + (c.uitSB ? ' · niet meer in Shiftbase' : '') + ' · gestart ' + dagen + ' dagen geleden · volgende: ' + open[0].label, naam: c.naam, email: c.email || '', winkel: c.winkel || '', actie: { soort: 'checklist', id: c.id, label: 'Checklist' } });
    }
  } catch (e) { /* tabel ontbreekt nog (migratie 0007) */ }
  return t;
}

async function afgehandeld() {
  const { data } = await admin().from('hr_taken_afgehandeld').select('sleutel,tot').gt('tot', new Date().toISOString()).limit(2000);
  return data || [];
}
// Taken die niet uit de checks komen; tegelijk opgehaald, in vaste volgorde teruggegeven
async function losseTaken(snel) {
  const l = await Promise.all([uitDatabase(), uitChecklists(snel), uitCheckins(), uitGesprekken(), uitMtoActies()].concat(snel ? [] : [uitVerblijf(), uitAcademy(), uitWinkelprestaties()])); // v0.61.0
  return [].concat(...l);
}

exports.handler = beveiligd('taken', async (event, g) => {
  if (event.httpMethod === 'POST') {
    const p = body(event);
    if (!p.sleutel) throw new Error('sleutel ontbreekt');
    if (g.rol === 'keuken' && !/keuken/i.test(String(p.winkel || ''))) throw new Error('Je kunt alleen taken van de keuken afhandelen.');
    const dagen = Math.min(Math.max(parseInt(p.dagen, 10) || 7, 1), 90);
    const tot = new Date(Date.now() + dagen * 864e5).toISOString();
    const { error } = await admin().from('hr_taken_afgehandeld').upsert({ sleutel: String(p.sleutel), door: g.email, op: new Date().toISOString(), tot, opmerking: p.opmerking ? String(p.opmerking).slice(0, 300) : null }, { onConflict: 'sleutel' });
    if (error) throw new Error('hr_taken_afgehandeld: ' + error.message + ' (migratie 0007 gedraaid?)');
    await logActie({ door: g.email, actie: 'taak-afgehandeld', bron: 'taken', naam: String(p.sleutel).split('|')[1] || null, details: String(p.sleutel) + ' · ' + dagen + ' dagen' });
    return { bericht: 'Afgehandeld; komt na ' + dagen + ' dagen terug als het nog speelt.' };
  }
  const qs = event.queryStringParameters || {};
  const live = qs.live === '1';
  // v0.71.0: ?snel=1 = alleen onze eigen database (geen Shiftbase, Academy of winkelcijfers). Het Overzicht toont die lijst meteen en vervangt hem door de volledige.
  const snel = !live && qs.snel === '1';
  const fouten = [];
  // laadtijd per onderdeel in de functielog van Netlify (alleen milliseconden, geen gegevens)
  const t0 = Date.now(), tijden = {}, meet = (naam, p) => p.then(x => { tijden[naam] = Date.now() - t0; return x; });
  const veilig = (p, wat) => p.catch(e => { if (wat) fouten.push(wat + ': ' + e.message); return null; });
  // Alles wat niet op elkaar hoeft te wachten tegelijk ophalen
  const losP = live ? null : meet('los', losseTaken(snel));
  if (losP) losP.catch(() => {}); // de fout komt hieronder alsnog bij 'await losP'
  const vertrekP = live ? null : veilig(meet('vertrek', require('./_lib/signaleringen').vertrekkers()), 'ontslagdossiers'), loonP = live ? null : veilig(meet('loon', S.getLoonheffing())), wegP = live ? null : veilig(afgehandeld());
  const [runs, vers] = await Promise.all([meet('runs', laatsteRuns()), live || snel ? null : meet('vers', verseContracten())]);
  const versGelukt = live || (!snel && voegVersToe(runs, vers, new Date().toISOString()));
  let taken = [];
  if (live) {
    const sig = require('./_lib/signaleringen');
    await Promise.all(LIVE_CHECKS.map(async naam => { try { const rap = await sig.draai(naam, true, 'verse stand · ' + g.email); /* v0.27.1: verse stand bewaren (droogloop, geen mails) */ runs[naam] = { tijd: new Date().toISOString(), gevonden: rap.gevonden || [] }; } catch (e) { fouten.push(naam + ': ' + e.message); } }));
  }
  // Wie al bij Ontslag & aanzegging staat (einddatum vandaag of later) krijgt geen contract-/keten-/proeftijd-/oproep-/aanwezigheidstaken meer
  const OVERBODIG_BIJ_ONTSLAG = new Set(['contractketen', 'aanzegtermijnen', 'oproepaanbod', 'stille-afwezigen', 'weekend-beschikbaarheid']);
  const [vertrek, loonRijen] = await Promise.all([vertrekP || veilig(require('./_lib/signaleringen').vertrekkers(), 'ontslagdossiers'), loonP || veilig(S.getLoonheffing())]);
  const VT = require('./_lib/signaleringen').vertrekt;
  // De checks draaien een paar keer per dag; wat sindsdien al is afgehandeld mag niet als taak blijven staan.
  // Nieuwe medewerkers: wie inmiddels in het loonheffingsoverzicht staat (uitnodiging verstuurd, handmatig of automatisch) valt weg.
  let loonAl = null;
  try { const { normNaam: nn } = require('./_lib/util'); loonAl = new Set(); loonRijen.forEach(r => { if (r.email) loonAl.add('e:' + String(r.email).trim().toLowerCase()); if (r.naam) loonAl.add('n:' + nn(r.naam)); }); loonAl.nn = nn; } catch (e) { loonAl = null; }
  const loonVerstuurd = x => loonAl && ((x.email && loonAl.has('e:' + String(x.email).trim().toLowerCase())) || (x.naam && loonAl.has('n:' + loonAl.nn(x.naam))));
  // v0.35.6: loonheffingsverklaring inmiddels ontvangen (na de laatste check-run)? Dan geen 'niet ontvangen'-taak meer.
  let loonBinnen = null;
  try { const { normNaam: nn2 } = require('./_lib/util'); loonBinnen = new Set(); loonRijen.filter(r => r.ontvangen === 'Ja' || r.salaris || r.mahdia === 'Ja').forEach(r => { if (r.email) loonBinnen.add('e:' + String(r.email).trim().toLowerCase()); if (r.naam) loonBinnen.add('n:' + nn2(r.naam)); }); loonBinnen.nn = nn2; } catch (e) { loonBinnen = null; }
  const loonOntvangen = x => loonBinnen && ((x.email && loonBinnen.has('e:' + String(x.email).trim().toLowerCase())) || (x.naam && loonBinnen.has('n:' + loonBinnen.nn(x.naam))));
  // v0.34.7: datakwaliteit (Shiftbase aanvullen) hoort niet in 'Te doen' — die staat in het maandrapport en bij Signaleringen.
  // Alleen het aantal gaat mee, voor één regel in de voettekst.
  const BUITEN_TAKEN = new Set(['data-hygiene']);
  const buiten = { dataHygiene: runs['data-hygiene'] ? (runs['data-hygiene'].gevonden || []).length : 0 };
  for (const naam of ALLE_CHECKS) if (runs[naam] && !BUITEN_TAKEN.has(naam)) {
    let items = vertrek && OVERBODIG_BIJ_ONTSLAG.has(naam) ? (runs[naam].gevonden || []).filter(x => !VT(vertrek, x)) : runs[naam].gevonden;
    // v0.26.2: de checks draaien 's ochtends; is er daarna een ontslagbevestiging/aanzegging verstuurd, dan is de verlengingstaak klaar
    // (behalve 'tegenstrijdig': besloten te verlengen terwijl er een brief is verstuurd — die moet juist blijven staan)
    if (vertrek && naam === 'verlengingen') items = (items || []).filter(x => x.status === 'tegenstrijdig' || !VT(vertrek, x));
    if (naam === 'nieuwe-medewerkers') items = (items || []).filter(x => !loonVerstuurd(x));
    if (naam === 'loonheffing-herinneringen') items = (items || []).filter(x => x.soort === 'indienst' || !loonOntvangen(x));
    // v0.43.5: uitgesloten winkels (HQ, Zuidas: weekend dicht) ook uit een oudere run filteren — de check draait maar 1x per week
    if (naam === 'weekend-beschikbaarheid') { const nw = w => String(w || '').trim().toLowerCase().replace(/^sla\s+/, ''), uit = new Set((C.WEEKEND_UITGESLOTEN_WINKELS || []).map(nw)); items = (items || []).filter(x => !uit.has(nw(x.winkel))); }
    taken.push(...uitCheck(naam, items, runs[naam].tijd));
  }
  // v0.47.6: loonheffing- en kortingstaken komen uit de loonheffingssheet (zonder winkel) — winkel uit Shiftbase erbij zetten in de subregel.
  // Alleen weergave: t.winkel blijft leeg, zodat deze HR-taken niet naar de keukenrol verschuiven.
  try {
    const zonder = taken.filter(t => (t.bron === 'loonheffing-herinneringen' || t.bron === 'korting-herinneringen') && t.naam && !t.winkel);
    if (zonder.length && !snel) {
      const { normNaam: nn3 } = require('./_lib/util'), wk = {};
      (await require('./_lib/shiftbase').getMedewerkers(false) || []).forEach(m => { if (m.winkelNaam) wk[nn3(m.naam)] = m.winkelNaam; });
      for (const t of zonder) { const w = wk[nn3(t.naam)]; if (w && t.sub && t.sub.indexOf(t.naam + ' · ') === 0) t.sub = t.naam + ' · ' + w + t.sub.slice(t.naam.length); }
    }
  } catch (e) { fouten.push('winkel bij loonheffing: ' + e.message); }
  // v0.31.4: Arbeidstijdenwet-afwijkingen per medewerker samenvoegen (één taak met de diensten erin, i.p.v. één taak per dienst)
  {
    const atw = taken.filter(t => /^jeugd\|atw\|/.test(t.sleutel || '')), per = {};
    atw.forEach(t => { (per[t.naam] = per[t.naam] || []).push(t); });
    if (atw.length) {
      taken = taken.filter(t => !/^jeugd\|atw\|/.test(t.sleutel || ''));
      for (const n of Object.keys(per)) {
        const l = per[n], e = l[0], data = l.map(t => (t.sub.split(' · ')[2] || '').split(' ')[0]).filter(Boolean);
        taken.push(Object.assign({}, e, { sleutel: 'jeugd|atw|' + n, titel: l.length === 1 ? e.titel : 'Arbeidstijdenwet: ' + l.length + ' diensten aanpassen' + ((e.titel.match(/\(\d+ jaar\)/) || [''])[0] ? ' ' + e.titel.match(/\(\d+ jaar\)/)[0] : ''),
          sub: l.length === 1 ? e.sub : n + ' · ' + (e.winkel || '-') + ' · ' + data.join(', ') + ' — ' + (e.sub.split(' · ').slice(3).join(' · ') || '') }));
      }
    }
  }
  // Fase 4c: wie een verlengingstaak heeft, krijgt geen losse aanzeg- of ketentaak meer (die info zit in de verlengingstaak)
  const { normNaam } = require('./_lib/util');
  const metVerlenging = new Set(taken.filter(t => t.verlenging).map(t => normNaam(t.naam)));
  if (metVerlenging.size) taken = taken.filter(t => !(metVerlenging.has(normNaam(t.naam)) && (t.bron === 'aanzegtermijnen' || /^contractketen\|(keten|vast)\|/.test(t.sleutel || ''))));
  // v0.29.0: advies van de store manager over de proeftijd (winkelmail) bij de proeftijdtaak zetten
  try {
    const pt = taken.filter(t => /^contractketen\|proeftijd\|/.test(t.sleutel || ''));
    if (pt.length) {
      const { data } = await require('./_lib/auth').admin().from('hr_sm_advies').select('naam,advies,opmerking,contract_eind').eq('soort', 'proeftijd').gte('contract_eind', new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10));
      const LBL = require('./_lib/winkelmail').PROEF_ADVIES;
      for (const t of pt) { const a = (data || []).find(x => normNaam(x.naam) === normNaam(t.naam)); if (!a) continue;
        t.advies = { code: a.advies, label: LBL[a.advies] || a.advies, opmerking: String(a.opmerking || '') }; // v0.44.1: eigen regel in de takenlijst i.p.v. achteraan de (afgekapte) subregel
        if (a.advies === 'niet') { t.urgentie = 'rood'; const pd = (t.sub.match(/proeftijd t\/m (\d{2}-\d{2}-\d{4})/) || [])[1]; t.titel = 'Store manager adviseert: stoppen in de proeftijd — brief ' + (pd ? 'uiterlijk ' + pd + ' bij de medewerker' : 'vóór het einde van de proeftijd'); } }
    }
  } catch (e) { fouten.push('advies proeftijd: ' + e.message); }
  taken.push(...await (losP || losseTaken(false)));
  // afgehandelde items verbergen
  let verborgen = 0;
  try {
    const data = await (wegP || afgehandeld());
    const weg = new Set((data || []).map(r => r.sleutel));
    const voor = taken.length; taken = taken.filter(t => !weg.has(t.sleutel) && !weg.has(String(t.sleutel || '').replace(/^(verlengingen\|.*\|)(\d{4}-\d{2}-\d{2})$/, (_, a, d) => a + require('./_lib/util').isoPlus(d, 1)))); // v0.67.14: ook afgehandeld onder de oude einddatum
    verborgen = voor - taken.length;
  } catch (e) { /* migratie 0007 nog niet gedraaid */ }
  // v0.25.8: keukentaken alleen bij Jop (rol 'keuken'); HR ziet alles behalve de keuken
  const keukenRol = g.rol === 'keuken', isKeuken = t => /keuken/i.test(String(t.winkel || ''));
  taken = taken.filter(t => keukenRol ? isKeuken(t) : !isKeuken(t));
  const rang = { rood: 0, oranje: 1, grijs: 2 };
  // v0.34.9: op datum (vroegste eerst); zonder datum: rood telt als vandaag, de rest achteraan
  const vandaagIso = overDagen(0), sorteer = t => t.datum || (t.urgentie === 'rood' ? vandaagIso : '9999');
  taken.sort((a, b) => sorteer(a).localeCompare(sorteer(b)) || rang[a.urgentie] - rang[b.urgentie] || String(a.naam || '').localeCompare(String(b.naam || ''), 'nl'));
  const stand = Object.keys(runs).filter(k => ALLE_CHECKS.includes(k)).map(k => ({ check: k, tijd: stempelNL(runs[k].tijd), aantal: (runs[k].gevonden || []).length }));
  console.log('taken-tijd', JSON.stringify(Object.assign({ snel, live, totaal: Date.now() - t0 }, tijden)));
  return { taken, aantallen: { rood: taken.filter(t => t.urgentie === 'rood').length, oranje: taken.filter(t => t.urgentie === 'oranje').length, grijs: taken.filter(t => t.urgentie === 'grijs').length }, verborgen, stand, live, snel, vers: !!versGelukt, fouten, buiten };
});
exports._uitCheck = uitCheck; // tests
exports._isoVan = isoVan;
exports._test = { verseContracten, voegVersToe }; // tests/taken-vers.test.js
