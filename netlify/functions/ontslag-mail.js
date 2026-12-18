// ============================================================
// POST /api/ontslag-mail  (port van stuurMail → stuurOntslagMetPDF /
// stuurAanzeggingMetPDF / stuurTekstMail + logVerzonden uit Code.gs v29.7)
// { template:'ontslag-pdf'|'ontslag-herinnering'|'aanzegging-nl'|'aanzegging-en'
//           |'proeftijd-wg-nl'|'proeftijd-wg-en'|'proeftijd-wn-nl'|'proeftijd-wn-en' (Proeftijd.gs; log als type ontslag),
//   to, naam, bv, adres, datumOpzegging, einddatum, rij?, subject?, body? }
//  - PDF-templates: brieftekst uit _lib/brieftemplates.js (1-op-1 uit de Docs-templates),
//    placeholders {{Naam}} {{Adres}} {{DatumOpzegging}} {{Einddatum}} {{BV}} {{HuidigeDatum}}
//    ingevuld en als PDF opgebouwd met pdf-lib (geen Drive/Docs-API, geen beheerdersstap).
//    Geen Drive-archief: de PDF zit in de mail en is via 'alleenPdf' altijd opnieuw te maken.
//  - mail via Resend in SLA-huisstijl (HTML + plain), PDF als bijlage
//  - sheet: H 'Verzonden op dd-MM-yyyy HH:mm' (groen) + I datum; nieuwe rij
//    (A naam, B e-mail, C opzegdatum, D einddatum, F BV, G adres) als de
//    medewerker nog niet in de sheet staat. Herinnering → K laatste + L teller
//    (zelfde cellen als checkOntslagHerinneringen).
// { ..., preview:true }   -> { subject, text, html }, verstuurt niets
// { ..., alleenPdf:true } -> { pdf (base64), bestandsnaam }, verstuurt en logt niets
// ============================================================
const { beveiligd, body, logActie } = require('./_lib/auth');
const S = require('./_lib/sheets');
const T = require('./_lib/sjablonen');
const M = require('./_lib/mail');
const P = require('./_lib/pdf');
const B = require('./_lib/brieftemplates');
const C = require('./_lib/config');

function stempel() {
  const f = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date());
  const g = k => (f.find(x => x.type === k) || {}).value || '';
  return g('day') + '-' + g('month') + '-' + g('year') + ' ' + g('hour') + ':' + g('minute');
}
// Datum zoals de Docs-versie: 'dd MMMM yyyy' (NL) of 'MMMM d, yyyy' (EN)
function briefDatum(isEN) {
  const d = new Date();
  if (isEN) return d.toLocaleDateString('en-US', { timeZone: 'Europe/Amsterdam', month: 'long', day: 'numeric', year: 'numeric' });
  const f = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', day: '2-digit', month: 'long', year: 'numeric' }).formatToParts(d);
  const g = k => (f.find(x => x.type === k) || {}).value || '';
  return g('day') + ' ' + g('month') + ' ' + g('year');
}
const veiligeNaam = n => String(n || 'medewerker').trim().replace(/\s+/g, '_').replace(/[^\w\-]/g, '');

exports.handler = beveiligd('ontslag-mail', async (event, g) => {
  if (event.httpMethod !== 'POST') throw new Error('Gebruik POST');
  const p = body(event);
  const tpl = T.ONTSLAG_TEMPLATES.find(x => x.key === p.template);
  if (!tpl) throw new Error('Onbekend template: ' + p.template);
  const isEN = tpl.taal === 'EN';
  const naam = String(p.naam || '').trim();
  const to = String(p.to || '').trim();
  // v0.67.8: BV leeg (naam handmatig getypt)? Dan de BV van de winkel in Shiftbase (op e-mail, anders naam); pas daarna de algemene naam 'SLA'.
  let bv = String(p.bv || '').trim();
  if (!bv) {
    try {
      const sbm = await require('./_lib/shiftbase').getMedewerkers();
      const nn = require('./_lib/util').normNaam, em = to.toLowerCase();
      const m = (sbm || []).find(x => em && String(x.email || '').trim().toLowerCase() === em) || (sbm || []).find(x => naam && nn(x.naam) === nn(naam));
      if (m && m.winkelBv) bv = m.winkelBv;
    } catch (e) { /* Shiftbase onbereikbaar: val terug op SLA */ }
  }
  bv = bv || C.BEDRIJFSNAAM;
  const adres = String(p.adres || '').trim();
  const datumOpzegging = String(p.datumOpzegging || '').trim();
  const einddatum = String(p.einddatum || '').trim();
  const subject = String(p.subject || tpl.subject.replace('[BV]', bv)).trim();
  // Exit-survey (fase 2f): persoonlijke link in mail + brief bij ontslag/aanzegging/proeftijd (niet bij herinnering)
  const X = require('./_lib/exit');
  const exitAan = tpl.type !== 'herinnering' && await X.actief(); // gepauzeerd (Uitstroom → Exit-surveys) = alinea/blok/zin weglaten
  const exitLink = exitAan ? X.exitLink(naam || 'medewerker', tpl.taal, tpl.type + (tpl.variant ? '-' + tpl.variant : '')) : '';
  // Survey aan: alleen de aankondiging blijft staan (de survey zelf gaat ná de laatste werkdag, sched-exit-survey); pauze: weglaten
  const metExit = s => exitAan ? String(s || '').split('{{EXITMELDING}}').join('').split('{{EXITLINK}}').join(exitLink) : T.zonderExit(s);
  const afz = await require('./_lib/handtekening').van(g.email, g.naam && g.naam !== g.email ? g.naam : '');
  const metAfz = x => afz.naam ? String(x).split(C.AFZENDER_NAAM).join(afz.naam) : x; // groet in de mail = de afzender
  const text = metAfz(metExit(T.personaliseerUploadLinks(String(p.body || tpl.body(naam, bv)), naam)));
  const html = metAfz(metExit(T.ontslagMailHtml(tpl, naam, bv, einddatum)));
  const AI = require('./_lib/allin'); const manager = typeof p.manager === 'boolean' ? p.manager : await AI.isManager({ email: to, naam }); // v0.27.1: HR kan het aanvinken (functie in Shiftbase klopt niet altijd) // managers: geen all-in-tekst
  if (p.preview) return { subject, text, html, manager, afzender: { naam: afz.naam, functie: afz.functie, handtekening: afz.ingesteld } };
  if (!naam) throw new Error('Naam ontbreekt.');

  // --- PDF uit de code-template ---
  const isProef = tpl.type === 'proeftijd', isWG = tpl.variant === 'wg';
  if (isProef && !einddatum) throw new Error('Vul de einddatum in.');
  const proefLabel = isWG ? (isEN ? 'Probation termination (EN)' : 'Proeftijdontslag') : (isEN ? 'Confirmation resignation probation (EN)' : 'Bevestiging ontslagname proeftijd');
  const maakPdf = async () => {
    const sjabloon = tpl.type === 'aanzegging' ? (tpl.variant === 'verzoek' ? (isEN ? B.AANZEGGING_VERZOEK_EN : B.AANZEGGING_VERZOEK_NL) : (isEN ? B.AANZEGGING_EN : B.AANZEGGING_NL))
      : isProef ? (isWG ? (isEN ? B.PROEFTIJD_WG_EN : B.PROEFTIJD_WG_NL) : (isEN ? B.PROEFTIJD_WN_EN : B.PROEFTIJD_WN_NL))
      : (isEN ? B.ONTSLAG_EN : B.ONTSLAG);
    const tekst = B.vul(sjabloon, { '{{Naam}}': naam, '{{Adres}}': adres, '{{DatumOpzegging}}': datumOpzegging, '{{Einddatum}}': einddatum, '{{BV}}': bv, '{{HuidigeDatum}}': briefDatum(isEN), '{{EXITLINK}}': exitAan ? exitLink : '{{EXITLINK}}', '{{EXITMELDING}}': exitAan ? '' : '{{EXITMELDING}}' });
    const tekst1 = manager ? AI.voorManager(tekst) : tekst;
    const tekstDef = B.ondertekenaar(exitAan ? tekst1 : T.zonderExit(tekst1), afz); // placeholder blijft staan tot zonderExit de regel weghaalt; handtekening van de afzender
    const titel = tpl.type === 'aanzegging' ? (isEN ? 'Notice of non-renewal' : 'Aanzegging') : isProef ? proefLabel : (isEN ? 'Confirmation of resignation' : 'Ontslagbevestiging');
    return P.maakOpgemaakteBrief(tekstDef, { titel: titel + ' - ' + naam, handtekening: afz.png || null });
  };
  const prefix = tpl.type === 'aanzegging' ? (isEN ? 'Notice_non_renewal_' : 'Aanzegging_')
    : isProef ? (isWG ? (isEN ? 'Probation_termination_' : 'Proeftijdontslag_') : (isEN ? 'Confirmation_resignation_probation_' : 'Bevestiging_ontslagname_proeftijd_'))
    : (isEN ? 'Confirmation_resignation_' : 'Ontslagbevestiging_');
  const bestandsnaam = prefix + veiligeNaam(naam) + '.pdf';
  if (p.alleenPdf) {
    if (!tpl.pdf) throw new Error('Dit template heeft geen PDF.');
    return { pdf: (await maakPdf()).toString('base64'), bestandsnaam };
  }

  if (!to || to.indexOf('@') === -1) throw new Error('Ongeldig e-mailadres.');
  const pdf = tpl.pdf ? await maakPdf() : null;
  const resendId = await M.verstuur({
    to, subject, text, html,
    attachments: pdf ? [{ filename: bestandsnaam, content: pdf.toString('base64') }] : undefined,
    tags: [{ name: 'bron', value: 'ontslag' }, { name: 'type', value: tpl.type }]
  });

  // --- sheet-logging (logVerzonden) ---
  const id = C.SHEETS.ontslag.id;
  const nu = stempel();
  let rij = parseInt(p.rij, 10) || 0;
  if (!rij) rij = await S.vindOntslagRij(to);
  let nieuweRij = false;
  if (!rij) {
    rij = await S.eersteLegeOntslagRij();
    nieuweRij = true;
    await S.zetCel(id, null, rij, 1, naam);
    await S.zetCel(id, null, rij, 2, to);
    if (datumOpzegging) await S.zetCel(id, null, rij, 3, datumOpzegging);
    if (einddatum) await S.zetCel(id, null, rij, 4, einddatum);
    if (bv) await S.zetCel(id, null, rij, 6, bv);
    if (adres) await S.zetCel(id, null, rij, 7, adres);
  }
  if (tpl.type === 'herinnering') {
    const teller = parseInt(await S.leesCel(id, null, rij, 12), 10) || 0;
    await S.zetCel(id, null, rij, 11, nu);
    await S.zetCel(id, null, rij, 12, String(teller + 1));
  } else {
    await S.zetCel(id, null, rij, 8, 'Verzonden op ' + nu, S.KLEUR.groen);
    await S.zetCel(id, null, rij, 9, nu);
    if (!nieuweRij) {
      // v0.27.1: nieuwe brief op een bestaande regel = nieuw dossier → oude ondertekening/herinneringen/salaris-status wissen
      for (const k of [10, 11, 12, 14, 15]) await S.zetCel(id, null, rij, k, '', S.KLEUR.wit);
      if (einddatum) await S.zetCel(id, null, rij, 4, einddatum);
      if (datumOpzegging && (tpl.type === 'ontslag' || isProef)) await S.zetCel(id, null, rij, 3, datumOpzegging);
      if (adres) await S.zetCel(id, null, rij, 7, adres);
    }
  }
  if (p.uitstroomreden && tpl.type !== 'herinnering' && C.UITSTROOMREDENEN.includes(p.uitstroomreden)) await S.zetUitstroomreden(rij, p.uitstroomreden);
  if (pdf && tpl.type !== 'herinnering') { try { await require('./_lib/ondertekening').aanmaken({ soort: 'ontslag', type: tpl.type, titel: (tpl.type === 'aanzegging' ? (isEN ? 'Notice of non-renewal' : 'Aanzegging') : isProef ? proefLabel : (isEN ? 'Confirmation of resignation (EN)' : 'Ontslagbevestiging')) + ' - ' + naam, naam, email: to, rij, taal: tpl.taal, pdf, door: (afz.naam ? afz.naam + ' (' + g.email + ')' : g.email) }); } catch (e) { console.warn('ondertekening aanmaken:', e.message); } }
  // v0.27.3: offboarding-checklist automatisch starten bij een ontslagbevestiging / aanzegging / proeftijdbrief
  if (tpl.type !== 'herinnering') {
    try { const SB = require('./_lib/shiftbase'), nn = require('./_lib/util').normNaam; const m = (await SB.getMedewerkers(false).catch(() => [])).find(x => (to && String(x.email || '').toLowerCase() === String(to).toLowerCase()) || nn(x.naam) === nn(naam));
      await require('./_lib/offboarding').start({ naam, email: to, medewerker_id: m ? m.id : '', winkel: m ? m.winkelNaam : '' }, g.email); } catch (e) { console.warn('offboarding:', e.message); }
  }
  await M.logMail({ door: g.email, bron: 'ontslag', type: tpl.type + (pdf ? '-pdf' : ''), naar: to, naam, onderwerp: subject, taal: tpl.taal, rij, resend_id: resendId });
  await logActie({ door: g.email, actie: 'mail', bron: 'ontslag', veld: tpl.type, rij, naam, nieuw: to, details: subject + (pdf ? ' (+PDF)' : '') });
  const wat = tpl.type === 'aanzegging' ? 'Aanzegging' + (isEN ? ' (EN)' : '') : tpl.type === 'herinnering' ? 'Herinnering' : isProef ? proefLabel : (isEN ? 'Confirmation of resignation (EN)' : 'Ontslagbevestiging');
  return { bericht: wat + (pdf ? ' + PDF' : '') + ' verstuurd naar ' + to + (nieuweRij ? ' (nieuwe rij ' + rij + ')' : ''), rij, resendId };
});
