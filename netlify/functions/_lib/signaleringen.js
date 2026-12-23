// ============================================================
// Automatische checks (stap 4) — port van de Apps Script-triggers:
//   syncFormulierStatus (4-uurlijks), checkLoonheffingHerinneringen (09:00),
//   checkOntslagHerinneringen (09:15), checkNieuweMedewerkers (09:45),
//   checkAanzegtermijnen (09:50), checkStilleAfwezigen (ma 10:00), checkWeekendBeschikbaarheid (ma 09:45).
// Elke check geeft een rapport terug: { naam, gevonden:[...], verstuurd:[...], droog, fouten:[] }.
// DROOGLOOP: zolang env SIGNALERINGEN_ACTIEF niet '1' is wordt er niets gemaild
// en niets in de sheets geschreven — alleen gerapporteerd. Zo kun je de Netlify-
// versie naast Apps Script laten meedraaien en daarna in één keer omschakelen
// (env var aan + Apps Script-triggers uit), zonder dubbele mails.
// ============================================================
const S = require('./sheets');
const SB = require('./shiftbase');
const T = require('./sjablonen');
const M = require('./mail');
const C = require('./config');
const { normNaam, parseNLDatum, dagenTot } = require('./util');
const { admin } = require('./auth');
const W = require('./weekend');

const actief = () => String(process.env.SIGNALERINGEN_ACTIEF || '').trim() === '1';
function stempel() {
  const f = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date());
  const g = k => (f.find(x => x.type === k) || {}).value || '';
  return g('day') + '-' + g('month') + '-' + g('year') + ' ' + g('hour') + ':' + g('minute');
}
const vandaag0 = () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Amsterdam' })); d.setHours(0, 0, 0, 0); return d; };
const isoDag = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const plusDagen = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const dagenSinds = (datumTekst, vandaag) => { const d = parseNLDatum(datumTekst); return d ? Math.floor((vandaag - d) / 864e5) : null; };
const ontvangers = k => (C.SIGNALERING_ONTVANGERS[k] || C.HR_EMAIL).split(',').map(s => s.trim()).filter(Boolean);
const F = 'font-family:Arial,sans-serif;';
const esc = T.esc;

// Wie staat er bij Ontslag & aanzegging (ook gearchiveerd) met een einddatum vandaag of later? Voor die mensen zijn
// contract-, keten-, proeftijd-, oproep- en aanwezigheidssignalen overbodig: ze vertrekken al.
async function vertrekkers() {
  const set = new Set(), vandaag = vandaag0();
  for (const r of await S.getOntslag(true)) {
    const d = parseNLDatum(r.einddatum);
    if (d ? d < vandaag : !!r.gearchiveerd) continue; // al weg (of oud gearchiveerd dossier zonder datum)
    if (r.email) set.add('e:' + String(r.email).trim().toLowerCase());
    if (r.naam) set.add('n:' + normNaam(r.naam));
  }
  return set;
}
const vertrekt = (set, x) => !!x && ((x.email && set.has('e:' + String(x.email).trim().toLowerCase())) || (x.naam && set.has('n:' + normNaam(x.naam))));
async function zonderVertrekkers(lijst, rap) {
  if (!lijst || !lijst.length) return lijst || [];
  try { const set = await vertrekkers(); const uit = lijst.filter(x => !vertrekt(set, x)); if (rap) rap.overgeslagenOntslag = lijst.length - uit.length; return uit; }
  catch (e) { if (rap) rap.fouten.push('ontslagdossiers lezen: ' + e.message); return lijst; }
}

// v0.25.7: Keuken valt onder Jop. Signalen over keukenmedewerkers gaan naar C.KEUKEN_EMAIL i.p.v. naar HR.
const isKeuken = x => /keuken/i.test(String((x && (x.winkel || x.winkelNaam)) || ''));
const KEUKEN = () => C.KEUKEN_EMAIL ? { to: String(C.KEUKEN_EMAIL).split(',').map(x => x.trim()).filter(Boolean), prefix: 'Keuken · ' } : null;
const alleTeams = () => [null].concat(KEUKEN() ? [KEUKEN()] : []);
// [ [deel, team], ... ]: team null = HR (alles behalve keuken), anders keuken -> Jop
function teams(lijst) {
  const out = [], hr = (lijst || []).filter(x => !isKeuken(x)), k = (lijst || []).filter(isKeuken);
  if (hr.length) out.push([hr, null]);
  if (k.length && KEUKEN()) out.push([k, KEUKEN()]);
  return out;
}

// Verzendhulp: in droogloop alleen registreren
// v0.32.0: interne mails (aan HR of Jop) bundelen in één HR-dagoverzicht per dag (check 'dagoverzicht').
// Instelling 'hr_bundel' (standaard aan). Mails aan medewerkers gaan altijd direct; 'mail niet aangekomen' ook (zelden en urgent).
const BUNDEL_NIET = new Set(['mail-bounces', 'dagoverzicht', 'datacontrole', 'lh-model', 'weekagenda']); // v0.32.2: datacontrole = maandelijkse losse mail
async function bundelAan() { try { return (await require('./instellingen').lees('hr_bundel', true)) !== false; } catch (e) { return true; } }
async function bundel(rap, msg) {
  if (BUNDEL_NIET.has(rap.naam) || !(await bundelAan())) return false;
  (rap.bundel = rap.bundel || []).push({ to: msg.to, subject: msg.subject, text: msg.text || '' });
  return true;
}
async function mailOfDroog(rap, opts, doen) {
  if (opts.team) { opts = Object.assign({}, opts, { to: opts.team.to, subject: opts.team.prefix + opts.subject, kort: Object.assign({}, opts.kort, { naam: 'Keuken' }) }); delete opts.team; }
  if (!actief() || rap.droog) { if (Array.isArray(opts.to)) (rap.voorbeeld = rap.voorbeeld || []).push({ to: opts.to, subject: opts.subject, text: opts.text || '' }); rap.verstuurd.push(Object.assign({ droog: true }, opts.kort)); return; }   // v0.32.1: voorbeeld voor de test-dagmail
  // interne samenvatting (to = lijst van HR/keuken) → in het dagoverzicht; medewerkers krijgen hun mail (to = één adres) altijd direct
  if (Array.isArray(opts.to) && await bundel(rap, opts)) { if (doen) await doen(); rap.verstuurd.push(Object.assign({ gebundeld: true }, opts.kort)); return; }
  try {
    const id = await M.verstuur({ to: opts.to, subject: opts.subject, text: opts.text, html: opts.html, tags: [{ name: 'bron', value: 'signalering' }, { name: 'type', value: rap.naam }] });
    if (doen) await doen();
    rap.verstuurd.push(Object.assign({ resendId: id }, opts.kort));
    await M.logMail({ door: 'signalering', bron: 'signalering', type: rap.naam, naar: Array.isArray(opts.to) ? opts.to.join(',') : opts.to, naam: opts.kort.naam || '', onderwerp: opts.subject, taal: opts.kort.taal || 'NL', rij: opts.kort.rij || 0, resend_id: id });
  } catch (e) { rap.fouten.push((opts.kort.naam || opts.subject) + ': ' + e.message); }
}

// ---- 1. Formulierstatus syncen (syncLoonheffingFormulieren / syncOntslagFormulieren) ----
// v0.48.2: 'Ontvangen = Ja' zonder loonheffingsverklaring (alleen het indiensttredingsformulier kwam binnen via dezelfde uploadlink).
// Alleen open dossiers sinds SALARIS_AUTO_VANAF die nog niet naar salaris gingen; oudere regels blijven ongemoeid.
function ontvangenZonderLoonheffing(loon, vanaf) {
  const grens = vanaf ? new Date(vanaf + 'T00:00:00') : null;
  return (loon || []).filter(r => {
    if (r.ontvangen !== 'Ja' || r.docUrl || r.salaris || r.mahdia === 'Ja') return false;
    const d = parseNLDatum(r.verzenddatum); return !!d && (!grens || d >= grens);
  });
}
async function syncFormulieren(droog) {
  const rap = { naam: 'sync-formulieren', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const [loon, ontslag] = await Promise.all([S.getLoonheffing(), S.getOntslag()]);
  for (const r of loon) if (r.ontvangen !== 'Ja' && r.docUrl) {
    rap.gevonden.push({ bron: 'loonheffing', naam: r.naam, rij: r.rij });
    if (!rap.droog) { try { await S.zetCel(C.SHEETS.loonheffing.id, null, r.rij, 6, 'Ja', S.KLEUR.groen); } catch (e) { rap.fouten.push(r.naam + ': ' + e.message); } }
  }
  // v0.48.2: onterecht 'Ontvangen' terugzetten, zodat de herinneringen voor de loonheffingsverklaring weer lopen
  for (const r of ontvangenZonderLoonheffing(loon, C.SALARIS_AUTO_VANAF)) {
    rap.gevonden.push({ bron: 'loonheffing', naam: r.naam, rij: r.rij, actie: 'ontvangen teruggezet: loonheffingsverklaring ontbreekt' });
    if (!rap.droog) {
      try { await S.zetCel(C.SHEETS.loonheffing.id, null, r.rij, 6, '', S.KLEUR.wit); await require('./auth').logActie({ door: 'signalering', actie: 'toggle', bron: 'loonheffing', veld: 'ontvangen', rij: r.rij, naam: r.naam, oud: 'Ja', nieuw: '', details: 'Alleen het indiensttredingsformulier is binnen; loonheffingsverklaring ontbreekt' }); }
      catch (e) { rap.fouten.push(r.naam + ': ' + e.message); }
    }
  }
  for (const r of ontslag) if (r.ondertekend !== 'Ja' && r.docUrl) {
    rap.gevonden.push({ bron: 'ontslag', naam: r.naam, rij: r.rij });
    if (!rap.droog) { try { await S.zetCel(C.SHEETS.ontslag.id, null, r.rij, 10, 'Ja', S.KLEUR.groen); } catch (e) { rap.fouten.push(r.naam + ': ' + e.message); } }
  }
  // Korting-uploads (syncKortingUploads_ in Korting.gs: alleen uploads ná de verzenddatum)
  try { for (const k of await S.syncKortingUploads(rap.droog)) rap.gevonden.push({ bron: 'korting', naam: k.naam, rij: k.rij }); }
  catch (e) { rap.fouten.push('korting-sync: ' + e.message); }
  // Fase 1: medewerker_id bijwerken op nieuwe rijen (alleen op de Supabase-laag; stil bij fouten)
  if (!rap.droog && S.bron && S.bron() === 'supabase') {
    try { const uit = await require('./data').koppelMedewerkers(await SB.getMedewerkers()); rap.gekoppeld = Object.values(uit).reduce((n, v) => n + (typeof v === 'number' ? v : 0), 0); }
    catch (e) { rap.fouten.push('koppelen: ' + e.message); }
  }
  return rap;
}

// ---- 2. Loonheffing-herinneringen (checkLoonheffingHerinneringen) ----
async function loonHerinneringen(droog) {
  const rap = { naam: 'loonheffing-herinneringen', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const vandaag = vandaag0(), id = C.SHEETS.loonheffing.id;
  let OG = null; try { const O = require('./opgezegd'), k = await O.laad(); OG = r => O.na(k, r, O.uitnodiging(r)); } catch (e) { rap.fouten.push('ontslagdossiers lezen: ' + e.message); }
  for (const r of await S.getLoonheffing()) {
    if (r.ontvangen === 'Ja' || !r.email || r.email.indexOf('@') === -1 || !r.deadline) continue;
    if (OG && OG(r)) { rap.overgeslagenOntslag = (rap.overgeslagenOntslag || 0) + 1; continue; } // v0.54.2: inmiddels ontslag/aanzegging
    const naDeadline = dagenSinds(r.deadline, vandaag);
    if (naDeadline === null || naDeadline < 0) continue;
    const sindsLaatste = dagenSinds(r.herinnering, vandaag);
    if (r.herinnering && sindsLaatste !== null && sindsLaatste < C.COOLDOWN_DAGEN) continue;
    const isEN = r.taal === 'EN';
    rap.gevonden.push({ naam: r.naam, email: r.email, deadline: r.deadline, rij: r.rij, taal: r.taal, eerder: r.aantalHer });
    const tpl = T.LOON_TEMPLATES.find(x => x.type === 'herinnering' && x.taal === (isEN ? 'EN' : 'NL'));
    const tweetalig = /NL\s*\/\s*EN/i.test(r.taal || ''); // automatische uitnodiging was NL + EN → herinnering ook
    await mailOfDroog(rap, {
      to: r.email, subject: tweetalig ? T.LOON_TWEETALIG_ONDERWERP.herinnering : tpl.subject,
      text: T.personaliseerUploadLinks(tweetalig ? T.loonPlainTweetalig('herinnering', r.naam, r.deadline) : T.loonPlain('herinnering', r.naam, r.deadline, isEN), r.naam),
      html: tweetalig ? T.loonHtmlTweetalig('herinnering', r.naam, r.deadline) : T.loonHtml('herinnering', r.naam, r.deadline, isEN),
      kort: { naam: r.naam, email: r.email, rij: r.rij, taal: r.taal }
    }, async () => { await S.zetCel(id, null, r.rij, 8, stempel()); await S.zetCel(id, null, r.rij, 9, String((r.aantalHer || 0) + 1)); });
  }
  // v0.39.0: loonheffingsverklaring binnen, indiensttredingsformulier nog niet → eigen herinnering met alleen de formulierlink
  try { await indienstOntbreektHerinneringen(rap, vandaag); } catch (e) { rap.fouten.push('indienst ontbreekt: ' + e.message); }
  return rap;
}
const INDIENST_HER_SLEUTEL = 'indienst_herinnering';   // hr_instellingen: { [normNaam]: { op: ISO, n } }
function indienstOntbreektKandidaten(rijen, her, vandaag) {
  const uit = [];
  for (const r of rijen || []) {
    // v0.47.2: ook als het dossier al naar salaris ging (vóór v0.38.2 kon dat zonder indienst) — het formulier moet alsnog binnenkomen
    if (r.ontvangen !== 'Ja' || r.docUrl2 || !r.email || r.email.indexOf('@') === -1) continue;
    const sindsUitn = dagenSinds(r.verzenddatum || String(r.status || '').replace(/^Verzonden op\s*/i, ''), vandaag);
    if (sindsUitn === null || sindsUitn > C.INDIENST_HER_VENSTER_DAGEN) continue;   // oude dossiers (Drive/Forms-tijd) niet meer mailen
    const h = her[normNaam(r.naam)] || { n: 0 };
    const sindsLaatste = h.op ? Math.floor((vandaag - new Date(h.op)) / 864e5) : null;
    const stop = (h.n || 0) >= C.INDIENST_HER_MAX;
    const nu = !stop && (sindsLaatste === null || sindsLaatste >= C.COOLDOWN_DAGEN);
    uit.push({ r, eerder: h.n || 0, stop, nu });
  }
  return uit;
}
async function indienstOntbreektHerinneringen(rap, vandaag) {
  const I = require('./instellingen'), her = Object.assign({}, (await I.lees(INDIENST_HER_SLEUTEL, {})) || {});
  let rijen = await S.getLoonheffing();
  try { const O = require('./opgezegd'), k = await O.laad(); rijen = rijen.filter(r => !O.na(k, r, O.uitnodiging(r))); } catch (e) { rap.fouten.push('ontslagdossiers lezen: ' + e.message); }
  const lijst = indienstOntbreektKandidaten(rijen, her, vandaag);
  rap.indienstOntbreekt = lijst.length;
  for (const { r, eerder, stop, nu } of lijst) {
    rap.gevonden.push({ soort: 'indienst', naam: r.naam, email: r.email, rij: r.rij, deadline: r.deadline, eerder, gestopt: stop });
    if (!nu) continue;
    await mailOfDroog(rap, { to: r.email, subject: T.INDIENST_ONTBREEKT_ONDERWERP, text: T.indienstOntbreektPlain(r.naam), html: T.indienstOntbreektHtml(r.naam), kort: { naam: r.naam, email: r.email, rij: r.rij, soort: 'indienst' } },
      async () => { her[normNaam(r.naam)] = { op: new Date().toISOString(), n: eerder + 1 }; await I.schrijf(INDIENST_HER_SLEUTEL, her, 'signalering'); });
  }
}

// ---- 3. Ontslag-herinneringen (checkOntslagHerinneringen) ----
async function ontslagHerinneringen(droog) {
  const rap = { naam: 'ontslag-herinneringen', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  // v0.27.3: offboarding-checklists bijwerken met wat het systeem al weet (ondertekend, naar salaris, uitdienstdatum in Shiftbase)
  if (!droog) { try { rap.offboardingAfgevinkt = await require('./offboarding').syncShiftbase(await S.getOntslag(), await require('./verloop').laadMedewerkers(false)); } catch (e) { rap.fouten.push('offboarding: ' + e.message); } }
  const vandaag = vandaag0(), id = C.SHEETS.ontslag.id;
  rap.gearchiveerd = []; rap.bevestigd = [];
  const UD = require('./uitdienst'), bevestigAan = await UD.actief();
  // rijen die HR zelf uit het archief heeft teruggezet niet opnieuw automatisch archiveren
  const teruggezet = {};
  try { const { data } = await admin().from('hr_acties').select('rij').eq('actie', 'herstel').eq('bron', 'ontslag').limit(1000); (data || []).forEach(a => { teruggezet[a.rij] = true; }); } catch (e) { /* tabel/kolom ontbreekt: dan niets uitzonderen */ }
  // v0.25.14: ook geen herinnering als er al een getekend document binnen is (na het versturen) of de digitale ondertekening klaar is
  let getekendDigitaal = new Map();
  try { const { data } = await admin().from('hr_ondertekening').select('naam,soort,status,getekend_op').eq('soort', 'ontslag').eq('status', 'getekend').limit(2000); getekendDigitaal = new Map(); (data || []).forEach(x => { const k = normNaam(x.naam), d = String(x.getekend_op || '').slice(0, 10); if (!getekendDigitaal.has(k) || getekendDigitaal.get(k) < d) getekendDigitaal.set(k, d); }); } catch (e) { /* tabel ontbreekt */ }
  for (const r of await S.getOntslag()) {
    if (r.ondertekend === 'Ja' || !r.verzenddatum || r.docUrl) continue;
    const gd = getekendDigitaal.get(normNaam(r.naam)), vz = String(r.verzenddatum || '').match(/(\d{2})-(\d{2})-(\d{4})/);
    if (gd && vz && gd >= vz[3] + '-' + vz[2] + '-' + vz[1]) { rap.overgeslagen = (rap.overgeslagen || 0) + 1; continue; }
    const sindsVerzonden = dagenSinds(r.verzenddatum, vandaag);
    // na ONTSLAG_ARCHIVEER_DAGEN zonder handtekening: automatisch archiveren, geen herinneringen meer
    if (sindsVerzonden !== null && sindsVerzonden >= C.ONTSLAG_ARCHIVEER_DAGEN && !teruggezet[r.rij]) {
      const item = { naam: r.naam, rij: r.rij, type: r.type, verzonden: r.verzenddatum, herinneringen: r.aantalHer || 0 };
      if (rap.droog) { rap.gearchiveerd.push(Object.assign({ droog: true }, item)); continue; }
      try {
        await S.archiveerRij(id, 'automatisch: niet ondertekend na ' + C.ONTSLAG_ARCHIVEER_DAGEN + ' dagen', r.rij, r.naam, 'signalering');
        await require('./auth').logActie({ door: 'signalering', actie: 'archiveren', bron: 'ontslag', rij: r.rij, naam: r.naam, details: (r.type === 'aanzegging' ? 'Aanzegging' : 'Ontslagbevestiging') + ' niet ondertekend na ' + sindsVerzonden + ' dagen (' + (r.aantalHer || 0) + ' herinneringen) — automatisch gearchiveerd' });
        try { await require('./ondertekening').trekIn('ontslag', r.naam); } catch (e) { /* link vervalt niet: HR kan handmatig intrekken */ }
        rap.gearchiveerd.push(item);
      } catch (e) { rap.fouten.push(r.naam + ' (archiveren): ' + e.message); }
      continue;
    }
    if (!r.email || r.email.indexOf('@') === -1) continue;
    if (sindsVerzonden === null || sindsVerzonden < C.COOLDOWN_DAGEN) continue;
    const sindsLaatste = dagenSinds(r.herinnering, vandaag);
    if (r.herinnering && sindsLaatste !== null && sindsLaatste < C.COOLDOWN_DAGEN) continue;
    const bv = r.bedrijf || C.BEDRIJFSNAAM;
    // na het maximum geen automatische mail meer (voorheen eindeloos: tot 53 herinneringen) — wel een (rode) taak voor HR
    if ((r.aantalHer || 0) >= C.ONTSLAG_MAX_HERINNERINGEN) {
      // v0.19.4: na de laatste herinnering de uitdiensttreding bevestigen (geen handtekening nodig), salaris inlichten, archiveren
      if (bevestigAan) {
        if (rap.droog) { rap.bevestigd.push({ droog: true, naam: r.naam, rij: r.rij, type: r.type }); continue; }
        try { rap.bevestigd.push(await UD.bevestig(r, 'signalering')); rap.verstuurd.push({ naam: r.naam, bevestiging: true }); continue; }
        catch (e) { rap.fouten.push(r.naam + ' (bevestiging uitdiensttreding): ' + e.message); }
      }
      rap.gevonden.push({ naam: r.naam, email: r.email, verzonden: r.verzenddatum, rij: r.rij, eerder: r.aantalHer, type: r.type, gestopt: true }); continue;
    }
    rap.gevonden.push({ naam: r.naam, email: r.email, verzonden: r.verzenddatum, rij: r.rij, eerder: r.aantalHer, type: r.type });
    await mailOfDroog(rap, {
      to: r.email, subject: 'Even een herinnering: je ondertekende brief',
      text: 'Beste ' + String(r.naam || '').split(' ')[0] + ',\n\nWe hebben de ondertekende brief nog niet van je terug ontvangen. Wil je hem nog even uploaden? Dat kan hier:\n' + T.prefillOntslagUrl(r.naam) + '\n\nLukt het niet of heb je een vraag? Mail ons gerust op hr@ilovesla.com.\n\nHartelijke groet,\n' + C.AFZENDER_NAAM + '\n' + bv,
      html: T.ontslagHerHtml(r.naam, bv), kort: { naam: r.naam, email: r.email, rij: r.rij }
    }, async () => { await S.zetCel(id, null, r.rij, 11, stempel()); await S.zetCel(id, null, r.rij, 12, String((r.aantalHer || 0) + 1)); });
  }
  return rap;
}

// ---- v0.53.2: herinnering om een waarschuwing voor gezien te tekenen ----
// Open ondertekeningen (soort waarschuwing): eerste herinnering na COOLDOWN_DAGEN, daarna om de COOLDOWN_DAGEN, max. TEKEN_MAX_HERINNERINGEN.
// Na het maximum (of als de link na 60 dagen verloopt) geen mail meer; de status blijft zichtbaar bij Waarschuwingen en Eindtijd.
const TEKEN_SOORTEN = ['waarschuwing'], TEKEN_MAX_HERINNERINGEN = 3, TEKEN_GELDIG_DAGEN = 55;
function tekenHerinnerKandidaten(lijst, her, vandaagIso) {
  const dagen = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  return (lijst || []).filter(r => {
    if (r.status !== 'wacht' || !r.email || r.email.indexOf('@') === -1 || !r.aangemaakt) return false;
    const oud = dagen(r.aangemaakt, vandaagIso), eerder = (her || {})[r.id] || [];
    if (oud < C.COOLDOWN_DAGEN || oud > TEKEN_GELDIG_DAGEN) return false;
    if (eerder.length >= TEKEN_MAX_HERINNERINGEN) return false;
    const laatste = eerder.slice(-1)[0];
    return !laatste || dagen(laatste, vandaagIso) >= C.COOLDOWN_DAGEN;
  });
}
function tekenHerinnerMail(r, link) {
  const en = r.taal === 'EN', voornaam = String(r.naam || '').trim().split(/\s+/)[0] || '';
  const d = r.aangemaakt.split('-').reverse().join('-');
  const subject = en ? 'Reminder: please sign your letter as seen' : 'Herinnering: wil je je brief voor gezien tekenen?';
  const tekst = en
    ? ['Dear ' + voornaam + ',', 'On ' + d + ' we sent you a written warning. We have not yet received your signature as seen.', 'Signing as seen only confirms that you have received the letter, not that you agree with it. You can also add a response.', 'Sign here: ' + link, 'Questions? Email hr@ilovesla.com.', 'Kind regards,\nSLA HR']
    : ['Beste ' + voornaam + ',', 'Op ' + d + ' hebben we je een schriftelijke waarschuwing gestuurd. We hebben nog niet gezien dat je die voor gezien hebt getekend.', 'Daarmee bevestig je alleen dat je de brief hebt ontvangen, niet dat je het ermee eens bent. Je kunt er ook een reactie bij geven.', 'Teken hier: ' + link, 'Vragen? Mail naar hr@ilovesla.com.', 'Met vriendelijke groet,\nSLA HR'];
  const F2 = "font-family:'Helvetica Neue',Arial,sans-serif;font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 14px";
  const body = tekst.filter(t => !/^(Sign here|Teken hier):/.test(t)).map(t => '<p style="' + F2 + '">' + esc(t).replace(/\n/g, '<br>') + '</p>').join('');
  const html = T.metGezienKnop(T.slaWrap(T.slaHead('#c0392b', en ? 'SLA HR &middot; Reminder' : 'SLA HR &middot; Herinnering') + '<tr><td style="padding:32px 36px 28px">' + body + '</td></tr>' + T.slaFoot()), link, en);
  return { subject, text: tekst.join('\n\n'), html };
}
async function tekenHerinneringen(droog) {
  const rap = { naam: 'teken-herinneringen', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const ON = require('./ondertekening'), I = require('./instellingen'), U = require('./uploads');
  const vandaag = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
  for (const soort of TEKEN_SOORTEN) {
    let lijst = []; try { lijst = await ON.statusVoor(soort); } catch (e) { rap.fouten.push(soort + ': ' + e.message); continue; }
    const her = await I.lees(ON.HERINNER_SLEUTEL, {}).catch(() => ({})) || {};
    for (const r of tekenHerinnerKandidaten(lijst, her, vandaag)) {
      rap.gevonden.push({ naam: r.naam, email: r.email, titel: r.titel, verstuurd: r.aangemaakt, eerder: r.herinneringen });
      let m; try { m = tekenHerinnerMail(r, U.uploadLink(soort, r.naam)); } catch (e) { rap.fouten.push(r.naam + ': ' + e.message); continue; }
      await mailOfDroog(rap, { to: r.email, subject: m.subject, text: m.text, html: m.html, kort: { naam: r.naam, email: r.email, taal: r.taal } }, async () => {
        const nu = await I.lees(ON.HERINNER_SLEUTEL, {}).catch(() => ({})) || {};
        nu[r.id] = (nu[r.id] || []).concat([vandaag]);
        await I.schrijf(ON.HERINNER_SLEUTEL, nu, 'signalering');
      });
    }
  }
  return rap;
}

// ---- 4. Nieuwe medewerkers zonder loonheffingsuitnodiging (checkNieuweMedewerkers v9.4) ----
function vindNieuweMedewerkers(med, loonEmails, loonNamen, vandaag) {
  const grens = plusDagen(vandaag, -C.SB_NIEUW_DAGEN);
  const negeer = {}; (C.SIGNALERING_NEGEREN_NAMEN || []).forEach(n => { const k = normNaam(n); if (k) negeer[k] = true; });
  const nieuw = [];
  for (const m of med || []) {
    const start = m.herstart || m.indienst;   // v0.60.4: herintreder = start van het nieuwe contract na de onderbreking
    const d = parseNLDatum(start); if (!d || d < grens) continue;
    const em = String(m.email || '').trim().toLowerCase(), nn = normNaam(m.naam);
    if (nn && negeer[nn]) continue;
    const eerder = (em && loonEmails[em]) || (nn && loonNamen[nn]);   // true, of (v0.60.4) de datum van de laatste uitnodiging
    if (eerder) {
      // een uitnodiging van vóór de herstart telt niet: dat was de vorige dienstperiode
      const vorige = m.herstart && typeof eerder === 'string' ? parseNLDatum(eerder) : null;
      if (!(vorige && vorige < parseNLDatum(m.herstart))) continue;
    }
    nieuw.push({ naam: m.naam, email: m.email || '', winkel: m.winkelNaam || '-', start });
  }
  return nieuw.sort((a, b) => a.winkel.localeCompare(b.winkel) || a.naam.localeCompare(b.naam));
}
function nieuweMedewerkersHtml(nieuw) {
  const blokken = nieuw.map(p => '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr><td style="padding:14px 16px;background:#f8f3f0;border-radius:8px;border-left:4px solid #009f4b"><p style="' + F + 'font-size:14px;font-weight:700;color:#333d3a;margin:0 0 4px">' + esc(p.naam) + ' <span style="font-weight:400;color:#888078;font-size:12px">&middot; ' + esc(p.winkel) + ' &middot; start ' + esc(p.start) + '</span></p><p style="' + F + 'font-size:12px;color:#666;margin:0 0 6px">' + esc(p.email || '(geen e-mail in Shiftbase)') + '</p><p style="' + F + 'font-size:11px;color:#888078;margin:0">Nog te doen: <span style="display:inline-block;background:#fdf0e8;color:#9a4a1a;border-radius:12px;padding:2px 10px;font-size:11px;font-weight:700">loonheffingsuitnodiging</span></p></td></tr></table>').join('');
  return T.slaWrap(T.slaHead('#009f4b', 'HR &middot; Nieuwe medewerkers') + '<tr><td style="padding:32px 36px 28px"><p style="' + F + 'font-size:15px;color:#333d3a;margin:0 0 16px">Hallo,</p><p style="' + F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 20px">Volgens Shiftbase zijn deze <strong>' + nieuw.length + ' medewerker(s)</strong> recent gestart of starten ze binnenkort, maar hebben nog geen loonheffingsuitnodiging ontvangen:</p>' + blokken + '<table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0"><tr><td style="padding:12px 16px;background:#fff8e6;border-radius:8px;border-left:4px solid #f5a623;' + F + 'font-size:12px;color:#7a5c00;line-height:1.6">Zonder loonheffingsverklaring v&oacute;&oacute;r de eerste loonrun geldt het anoniementarief (52%). Verstuur de loonheffingsuitnodiging via het HR Dashboard (In &amp; uit dienst &rarr; Loonheffingsverklaring).</td></tr></table><p style="' + F + 'font-size:11px;color:#aaa;margin:18px 0 0;text-align:center">Automatisch bericht - dagelijkse Shiftbase-check</p></td></tr>' + T.slaFoot());
}
// Deadline in de uitnodiging: de startdatum; ligt die al achter ons (of binnen 3 dagen), dan vandaag + 3 dagen.
function loonDeadline(startTekst, vandaag) {
  const st = parseNLDatum(startTekst), min = plusDagen(vandaag, C.LOON_AUTO_MIN_DAGEN || 3);
  const d = st && st >= min ? st : min;
  return String(d.getDate()).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear();
}
const loonAutoAan = async () => (await require('./instellingen').lees('loon_auto', false)) === true;
// Uitnodiging versturen + vastleggen in hr_loonheffing (zelfde kolommen als loonheffing-mail.js), taal 'NL/EN'
async function loonUitnodigen(p, deadline) {
  const id = C.SHEETS.loonheffing.id, nu = stempel(), email = String(p.email).trim().toLowerCase();
  const resendId = await M.verstuur({ to: email, subject: T.LOON_TWEETALIG_ONDERWERP.uitnodiging, text: T.personaliseerUploadLinks(T.loonPlainTweetalig('uitnodiging', p.naam, deadline), p.naam), html: T.loonHtmlTweetalig('uitnodiging', p.naam, deadline), tags: [{ name: 'bron', value: 'loonheffing' }, { name: 'type', value: 'uitnodiging-auto' }] });
  let rij = await S.vindLoonRij(email);
  if (!rij) {
    rij = await S.eersteLegeLoonRij();
    await S.zetCel(id, null, rij, 1, p.naam); await S.zetCel(id, null, rij, 2, email); await S.zetCel(id, null, rij, 7, 'NL/EN');
  }
  await S.zetCel(id, null, rij, 3, deadline);
  await S.zetCel(id, null, rij, 4, 'Verzonden op ' + nu, S.KLEUR.groen);
  await S.zetCel(id, null, rij, 5, nu);
  await M.logMail({ door: 'signalering', bron: 'loonheffing', type: 'uitnodiging', naar: email, naam: p.naam, onderwerp: T.LOON_TWEETALIG_ONDERWERP.uitnodiging, taal: 'NL/EN', rij, resend_id: resendId });
  return { rij, resendId };
}
async function nieuweMedewerkers(droog) {
  const rap = { naam: 'nieuwe-medewerkers', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const [med, loon] = await Promise.all([SB.getMedewerkers(true), S.getLoonheffing()]);
  const loonEmails = {}, loonNamen = {};
  const O0 = require('./opgezegd');   // v0.60.4: waarde = datum van de uitnodiging (of true), zodat een oude rij van een vorige dienstperiode een herintreder niet blokkeert
  const laatste = (o, k, r) => { if (!k) return; const d = O0.uitnodiging(r) || true; if (!o[k] || (typeof d === 'string' && typeof o[k] === 'string' && parseNLDatum(d) > parseNLDatum(o[k]))) o[k] = d; };
  loon.forEach(r => { laatste(loonEmails, r.email.toLowerCase(), r); laatste(loonNamen, normNaam(r.naam), r); });
  const vandaag = vandaag0();
  let nieuw = vindNieuweMedewerkers(med, loonEmails, loonNamen, vandaag);
  // v0.54.2: al ontslag/aanzegging sinds de start (Shiftbase staat nog op actief) → niet (opnieuw) uitnodigen
  try { const O = require('./opgezegd'), k = await O.laad(); const voor = nieuw.length; nieuw = nieuw.filter(p => !O.na(k, p, p.start)); rap.overgeslagenOntslag = voor - nieuw.length; } catch (e) { rap.fouten.push('ontslagdossiers lezen: ' + e.message); }
  rap.gevonden = nieuw;
  if (!nieuw.length) return rap;
  // De check draait elke 4 uur; het HR-lijstje (schakelaar uit) of 'zonder e-mail' gaat alleen mee met de eerste run van de dag.
  const eersteRun = Number(new Date().toLocaleString('en-US', { timeZone: 'Europe/Amsterdam', hour: '2-digit', hour12: false })) < 11;
  const auto = await loonAutoAan();
  rap.automatisch = auto;
  if (auto) {
    const zonderMail = [], verstuurd = [];
    for (const p of nieuw) {
      if (!p.email || p.email.indexOf('@') === -1) { zonderMail.push(p); continue; }
      const deadline = loonDeadline(p.start, vandaag);
      if (rap.droog) { rap.verstuurd.push({ droog: true, naam: p.naam, email: p.email, deadline }); continue; }
      try { const r = await loonUitnodigen(p, deadline); verstuurd.push(Object.assign({ deadline }, p)); rap.verstuurd.push({ naam: p.naam, email: p.email, deadline, rij: r.rij, resendId: r.resendId }); }
      catch (e) { rap.fouten.push(p.naam + ': ' + e.message); zonderMail.push(Object.assign({ fout: e.message }, p)); }
    }
    rap.gevonden = zonderMail; // wat overblijft is nog een taak voor HR
    const meld = zonderMail.filter(p => p.fout || eersteRun);
    if (rap.droog || (!verstuurd.length && !meld.length)) return rap;
    const _v = verstuurd, _m = meld;
    for (const team of alleTeams()) {
    const verstuurd = _v.filter(p => !!team === isKeuken(p)), meld = _m.filter(p => !!team === isKeuken(p));
    if (!verstuurd.length && !meld.length) continue;
    const naar = team ? team.to : ontvangers('nieuweMedewerkers'), pre = team ? team.prefix : '';
    const regel = p => '- ' + p.naam + ' (' + p.winkel + ', start ' + p.start + (p.deadline ? ', deadline ' + p.deadline : '') + (p.fout ? ' — FOUT: ' + p.fout : '') + ')';
    const plain = 'Hallo,\n\n' + (verstuurd.length ? 'Automatisch verstuurd (indiensttredings- en loonheffingsformulier, NL + EN):\n' + verstuurd.map(regel).join('\n') + '\n\n' : '') + (meld.length ? 'Kon NIET automatisch (geen e-mailadres in Shiftbase of fout) — handmatig versturen:\n' + meld.map(regel).join('\n') + '\n\n' : '') + '(Automatisch bericht van het SLA HR Dashboard)';
    const html = T.slaWrap(T.slaHead('#009f4b', 'HR &middot; Nieuwe medewerkers') + '<tr><td style="padding:32px 36px 28px"><pre style="' + F + 'font-size:13px;color:#333d3a;white-space:pre-wrap;margin:0">' + esc(plain) + '</pre></td></tr>' + T.slaFoot());
    const ondNM = pre + 'Nieuwe medewerkers: ' + verstuurd.length + ' uitnodiging(en) automatisch verstuurd' + (meld.length ? ', ' + meld.length + ' handmatig' : '');
    if (await bundel(rap, { to: naar, subject: ondNM, text: plain })) continue;   // v0.32.0
    const id = await M.verstuur({ to: naar, subject: ondNM, text: plain, html, tags: [{ name: 'bron', value: 'signalering' }, { name: 'type', value: 'nieuwe-medewerkers' }] }).catch(e => { rap.fouten.push('HR-overzicht: ' + e.message); return null; });
    if (id) await M.logMail({ door: 'signalering', bron: 'signalering', type: 'nieuwe-medewerkers', naar: naar.join(','), naam: 'HR-team', onderwerp: 'Nieuwe medewerkers (automatisch)', taal: 'NL', rij: 0, resend_id: id });
    }
    return rap;
  }
  if (!eersteRun) return rap; // schakelaar uit: HR-lijstje één keer per dag, zoals voorheen
  const _alle = nieuw;
  for (const [nieuw, team] of teams(_alle)) {
  const plain = 'Hallo,\n\nDeze medewerkers zijn recent gestart (of starten binnenkort) volgens Shiftbase, maar hebben nog geen loonheffingsuitnodiging vanuit het HR Dashboard ontvangen:\n\n' + nieuw.map(p => '- ' + p.naam + ' (' + p.winkel + ', start ' + p.start + ')').join('\n') + '\n\n(Automatisch bericht van het SLA HR Dashboard)';
  await mailOfDroog(rap, { team, to: ontvangers('nieuweMedewerkers'), subject: 'Nieuwe medewerkers gevonden in Shiftbase: ' + nieuw.length + ' zonder loonheffingsuitnodiging', text: plain, html: nieuweMedewerkersHtml(nieuw), kort: { naam: 'HR-team', aantal: nieuw.length } });
  }
  return rap;
}

// ---- 5. Aanzegtermijnen (checkAanzegtermijnen) ----
function vindAflopendeContracten(med, contracts, verzE, verzN, vandaag, venster) {
  const medById = {}; (med || []).forEach(m => { if (m.id) medById[String(m.id)] = m; });
  const perUser = {};
  (contracts || []).forEach(c0 => {
    const c = (c0 && c0.Contract) || c0 || {}; const uid = String(c.user_id || ''); if (!uid) return;
    const sd = String(c.startdate || '').trim();
    if (!perUser[uid] || sd > perUser[uid].sd) perUser[uid] = { sd, ed: String(c.enddate || '').trim() };
  });
  const out = [];
  Object.keys(perUser).forEach(uid => {
    const m = medById[uid]; if (!m) return;
    const ed = perUser[uid].ed; if (!ed || ed === '0000-00-00') return;
    const mm = ed.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!mm) return;
    const eind = new Date(+mm[1], +mm[2] - 1, +mm[3]);
    const dagenTotEinde = Math.round((eind - vandaag) / 864e5);
    if (dagenTotEinde < 0 || dagenTotEinde > venster) return;
    const em = String(m.email || '').trim().toLowerCase(), nn = normNaam(m.naam);
    if ((em && verzE[em]) || (nn && verzN[nn])) return;
    const deadline = require('./util').maandEerder(eind);
    out.push({ naam: m.naam, email: m.email || '', winkel: m.winkelNaam || '-', einddatum: mm[3] + '-' + mm[2] + '-' + mm[1], dagenTotEinde, dagenTotDeadline: Math.round((deadline - vandaag) / 864e5) });
  });
  return out.sort((a, b) => a.dagenTotDeadline - b.dagenTotDeadline);
}
function aanzegHtml(lijst) {
  const blokken = lijst.map(p => {
    let kleur, st;
    if (p.dagenTotDeadline < 0) { kleur = '#c0392b'; st = '<strong style="color:#c0392b">DEADLINE ' + (-p.dagenTotDeadline) + ' DAGEN VERSTREKEN</strong> &mdash; pro-rata aanzegvergoeding loopt op: nu ' + (-p.dagenTotDeadline) + '/30 maandloon'; }
    else if (p.dagenTotDeadline <= 7) { kleur = '#e8824a'; st = '<strong style="color:#9a4a1a">Aanzegdeadline ' + (p.dagenTotDeadline === 0 ? 'VANDAAG' : 'over ' + p.dagenTotDeadline + ' dagen') + '</strong> &mdash; verstuur deze week'; }
    else { kleur = '#009f4b'; st = 'Aanzegdeadline over ' + p.dagenTotDeadline + ' dagen'; }
    return '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr><td style="padding:14px 16px;background:#f8f3f0;border-radius:8px;border-left:4px solid ' + kleur + '"><p style="' + F + 'font-size:14px;font-weight:700;color:#333d3a;margin:0 0 4px">' + esc(p.naam) + ' <span style="font-weight:400;color:#888078;font-size:12px">&middot; ' + esc(p.winkel) + '</span></p><p style="' + F + 'font-size:12px;color:#666;margin:0 0 6px">Contract eindigt <strong>' + esc(p.einddatum) + '</strong> (over ' + p.dagenTotEinde + ' dagen)</p><p style="' + F + 'font-size:12px;margin:0">' + st + '</p></td></tr></table>';
  }).join('');
  return T.slaWrap(T.slaHead('#e8824a', 'HR &middot; Aanzegtermijn-bewaking') + '<tr><td style="padding:32px 36px 28px"><p style="' + F + 'font-size:15px;color:#333d3a;margin:0 0 16px">Hallo,</p><p style="' + F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 20px">Deze contracten lopen binnen <strong>' + C.AANZEG_VENSTER_DAGEN + ' dagen</strong> af en er is volgens het HR Dashboard nog <strong>geen aanzegging of ontslagbevestiging verstuurd</strong>:</p>' + blokken + '<table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0"><tr><td style="padding:12px 16px;background:#e6f7ee;border-radius:8px;border-left:4px solid #009f4b;' + F + 'font-size:12px;color:#006b30;line-height:1.6">&#10003; Verstuur de aanzegging via <strong>HR Dashboard &rarr; In &amp; uit dienst &rarr; Ontslag &amp; aanzegging &rarr; Aanzegging niet-verlengen + PDF</strong>. Is het contract verlengd? Zet de verlenging in Shiftbase &mdash; dan verdwijnt deze melding vanzelf.</td></tr></table><p style="' + F + 'font-size:11px;color:#aaa;margin:18px 0 0;text-align:center">Automatisch bericht &mdash; dagelijkse aanzegtermijn-check (art. 7:668 BW)</p></td></tr>' + T.slaFoot());
}
// v0.25.4: aanzeg-signalen gaan niet meer in een eigen mail maar in de dagelijkse contractmail (contractketen, 10:00),
// één kaart per persoon. Deze check legt de lijst nog wel vast voor Taken/Overzicht.
async function aanzegLijst(med) {
  const [m2, cons, ontslag] = await Promise.all([med ? med : SB.getMedewerkers(true), SB.sbGet('contracts').then(c => (c && c.data) || c || []), S.getOntslag(true)]); // incl. archief: een gearchiveerde aanzegging is wél verstuurd
  const verzE = {}, verzN = {};
  ontslag.forEach(r => { if (String(r.status || '').indexOf('Verzonden') !== 0) return; const e = r.email.toLowerCase(); if (e) verzE[e] = true; const n = normNaam(r.naam); if (n) verzN[n] = true; });
  return vindAflopendeContracten(m2, cons, verzE, verzN, vandaag0(), C.AANZEG_VENSTER_DAGEN);
}
async function aanzegtermijnen(droog) {
  const rap = { naam: 'aanzegtermijnen', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  rap.gevonden = await aanzegLijst();
  rap.opmerking = 'Geen eigen mail meer: staat in de dagelijkse contractmail (07:10, zomer 08:10)';
  return rap;
}

// ---- 6. Stille afwezigen (checkStilleAfwezigen, wekelijks) ----
function bepaalStilleAfwezigen(med, rosters, absentees, vandaag, venster, uitgesloten) {
  const vandaagIso = isoDag(vandaag), grensIso = isoDag(plusDagen(vandaag, -venster));
  const uit = {}; (uitgesloten || []).forEach(w => { uit[w] = true; });
  const laatste = {}, toekomst = {};
  (rosters || []).forEach(r0 => {
    const rr = (r0 && r0.Roster) || r0 || {}; if (rr.deleted === true || String(rr.deleted) === '1') return;
    const uid = String(rr.user_id || ''), dt = String(rr.date || ''); if (!uid || !dt) return;
    if (dt <= vandaagIso) { if (!laatste[uid] || dt > laatste[uid]) laatste[uid] = dt; } else toekomst[uid] = true;
  });
  const verlof = {};
  (absentees || []).forEach(a0 => {
    const a = (a0 && a0.Absentee) || a0 || {}; if (String(a.status || '') !== 'Approved') return;
    const sd = String(a.startdate || ''), ed = String(a.enddate || a.startdate || '');
    if (sd <= vandaagIso && ed >= grensIso) verlof[String(a.user_id || '')] = true;
  });
  const out = [];
  (med || []).forEach(m => {
    const w = m.winkelNaam || '(geen winkel)'; if (uit[w]) return;
    const uid = String(m.id || ''); if (toekomst[uid]) return;
    const ind = parseNLDatum(m.indienst); if (ind && isoDag(ind) > grensIso) return;   // te kort in dienst (v9.4)
    const l = laatste[uid] || ''; if (l >= grensIso) return; if (verlof[uid]) return;
    let dagen = null, label = '';
    const mm = l.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (mm) { dagen = Math.round((vandaag - new Date(+mm[1], +mm[2] - 1, +mm[3])) / 864e5); label = mm[3] + '-' + mm[2] + '-' + mm[1]; }
    out.push({ naam: m.naam, email: m.email || '', winkel: w, laatsteDienst: label, dagen, indienst: m.indienst || '' });
  });
  return out.sort((a, b) => a.winkel !== b.winkel ? (a.winkel < b.winkel ? -1 : 1) : (b.dagen === null ? 9999 : b.dagen) - (a.dagen === null ? 9999 : a.dagen));
}
function stilHtml(lijst, venster, lookback) {
  let blokken = '', vorige = '', open = false;
  lijst.forEach(p => {
    if (p.winkel !== vorige) { if (open) blokken += '</td></tr></table>'; blokken += '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr><td style="padding:14px 16px;background:#f8f3f0;border-radius:8px;border-left:4px solid #e8824a"><p style="' + F + 'font-size:14px;font-weight:700;color:#333d3a;margin:0 0 8px">' + esc(p.winkel) + '</p>'; vorige = p.winkel; open = true; }
    blokken += '<p style="' + F + 'font-size:12px;color:#666;margin:0 0 4px">&bull; <strong>' + esc(p.naam) + '</strong> &mdash; ' + (p.laatsteDienst ? 'laatste dienst ' + esc(p.laatsteDienst) + ' <span style="color:#c0392b;font-weight:700">(' + p.dagen + ' dagen geleden)</span>' : '<span style="color:#c0392b;font-weight:700">geen dienst in de laatste ' + lookback + ' dagen</span>' + (p.indienst ? ' <span style="color:#888078">(in dienst sinds ' + esc(p.indienst) + ')</span>' : '')) + '</p>';
  });
  if (open) blokken += '</td></tr></table>';
  return T.slaWrap(T.slaHead('#e8824a', 'HR &middot; Stille afwezigen') + '<tr><td style="padding:32px 36px 28px"><p style="' + F + 'font-size:15px;color:#333d3a;margin:0 0 16px">Hallo,</p><p style="' + F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 20px">Deze actieve medewerkers hadden de afgelopen <strong>' + venster + ' dagen</strong> geen enkele ingeroosterde dienst &mdash; zonder goedgekeurd verlof en zonder toekomstige dienst in het rooster:</p>' + blokken + '<table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0"><tr><td style="padding:12px 16px;background:#e6f7ee;border-radius:8px;border-left:4px solid #009f4b;' + F + 'font-size:12px;color:#006b30;line-height:1.6">&#10003; Check bij de store manager wat er speelt. Blijft het stil, dan is de <strong>oproepbrief</strong> in het HR Dashboard (Gesprekken &amp; brieven &rarr; Sommaties) de volgende stap.</td></tr></table><p style="' + F + 'font-size:11px;color:#aaa;margin:18px 0 0;text-align:center">Automatisch wekelijks bericht &mdash; stille-afwezigen check</p></td></tr>' + T.slaFoot());
}
async function stilleAfwezigen(droog) {
  const rap = { naam: 'stille-afwezigen', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const vandaag = vandaag0();
  const [med, ros, abs] = await Promise.all([
    SB.getMedewerkers(true),
    SB.sbGet('rosters?min_date=' + isoDag(plusDagen(vandaag, -C.STIL_LOOKBACK_DAGEN)) + '&max_date=' + isoDag(plusDagen(vandaag, C.STIL_TOEKOMST_DAGEN))).then(r => (r && r.data) || r || []),
    SB.sbGet('absentees?min_date=' + isoDag(plusDagen(vandaag, -C.STIL_VENSTER_DAGEN)) + '&max_date=' + isoDag(vandaag)).then(r => (r && r.data) || r || [])
  ]);
  const lijst = await zonderVertrekkers(bepaalStilleAfwezigen(med, ros, abs, vandaag, C.STIL_VENSTER_DAGEN, C.STIL_UITGESLOTEN_WINKELS), rap);
  rap.gevonden = lijst;
  if (!lijst.length) return rap;
  const _alle = lijst;
  for (const [lijst, team] of teams(_alle)) {
  let plain = 'Hallo,\n\nDeze actieve medewerkers hadden de afgelopen ' + C.STIL_VENSTER_DAGEN + ' dagen geen enkele ingeroosterde dienst, zonder goedgekeurd verlof en zonder toekomstige dienst in het rooster:\n', vorige = '';
  lijst.forEach(p => { if (p.winkel !== vorige) { plain += '\n' + p.winkel + ':\n'; vorige = p.winkel; } plain += '- ' + p.naam + ' - laatste dienst: ' + (p.laatsteDienst ? p.laatsteDienst + ' (' + p.dagen + ' dagen geleden)' : 'geen in de laatste ' + C.STIL_LOOKBACK_DAGEN + ' dagen' + (p.indienst ? ' (in dienst sinds ' + p.indienst + ')' : '')) + '\n'; });
  plain += '\nCheck bij de store manager wat er speelt. Blijft het stil, dan is de oproepbrief in het HR Dashboard (Sommaties) de volgende stap.\n\n(Automatisch wekelijks bericht van het SLA HR systeem)';
  await mailOfDroog(rap, { team, to: ontvangers('stilleAfwezigen'), subject: 'Stille afwezigen: ' + lijst.length + ' medewerker(s) zonder dienst in ' + C.STIL_VENSTER_DAGEN + ' dagen', text: plain, html: stilHtml(lijst, C.STIL_VENSTER_DAGEN, C.STIL_LOOKBACK_DAGEN), kort: { naam: 'HR-team', aantal: lijst.length } });
  }
  return rap;
}

// ---- 7. Weekendbeschikbaarheid (checkWeekendBeschikbaarheid, Shiftbase.gs v9.4; maandag 09:45) ----
function weekendHtml(lijst, weken) {
  let blokken = '', vorige = '', open = false;
  lijst.forEach(p => {
    if (p.winkel !== vorige) { if (open) blokken += '</td></tr></table>'; blokken += '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr><td style="padding:14px 16px;background:#f8f3f0;border-radius:8px;border-left:4px solid #e8824a"><p style="' + F + 'font-size:14px;font-weight:700;color:#333d3a;margin:0 0 8px">' + esc(p.winkel) + '</p>'; vorige = p.winkel; open = true; }
    blokken += '<p style="' + F + 'font-size:12px;color:#666;margin:0 0 2px">&bull; <strong>' + esc(p.naam) + '</strong> &mdash; <strong style="color:#c0392b">' + p.doordeweeks + ' doordeweekse dienst(en)</strong> in dezelfde periode &middot; laatste weekenddienst: ' + (p.laatsteWeekendDienst ? esc(p.laatsteWeekendDienst) : '<em>niet gevonden</em>') + '</p><p style="' + F + 'font-size:11px;color:#888078;margin:0 0 8px;padding-left:12px;border-left:2px solid #e8e2de">Onderbouwing: &ldquo;' + esc(p.onderbouwing) + '&rdquo;</p>';
  });
  if (open) blokken += '</td></tr></table>';
  return T.slaWrap(T.slaHead('#e8824a', 'HR &middot; Weekendbeschikbaarheid') + '<tr><td style="padding:32px 36px 28px"><p style="' + F + 'font-size:15px;color:#333d3a;margin:0 0 16px">Hallo,</p><p style="' + F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 20px">Deze medewerkers hadden de afgelopen <strong>' + weken + ' volledige weekenden</strong> (vr t/m zo) geen enkele weekenddienst, terwijl ze in dezelfde periode <strong>w&eacute;l doordeweeks werkten</strong>. Goedgekeurd verlof en net gestarte medewerkers zijn uitgefilterd. Huisregel: <em>&ldquo;Je bent minimaal 2 diensten op vrijdag, zaterdag of zondag beschikbaar.&rdquo;</em></p>' + blokken
    + '<table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0"><tr><td style="padding:12px 16px;background:#fff8e6;border-radius:8px;border-left:4px solid #f5a623;' + F + 'font-size:12px;color:#7a5c00;line-height:1.6">&#9888; Dit signaal is gebaseerd op het <strong>rooster</strong> (ingeroosterd), niet op opgegeven beschikbaarheid. Check bij twijfel eerst de beschikbaarheid in Shiftbase &mdash; iemand kan beschikbaar zijn geweest maar niet ingepland.</td></tr></table>'
    + '<table width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0 0"><tr><td style="padding:12px 16px;background:#e6f7ee;border-radius:8px;border-left:4px solid #009f4b;' + F + 'font-size:12px;color:#006b30;line-height:1.6">&#10003; Klopt het beeld? Verstuur de kennisgeving via <strong>HR Dashboard &rarr; Beschikbaarheid</strong> en plak de onderbouwing hierboven in het onderbouwingsveld.</td></tr></table>'
    + '<p style="' + F + 'font-size:11px;color:#aaa;margin:18px 0 0;text-align:center">Automatisch wekelijks bericht &mdash; weekendbeschikbaarheid-check</p></td></tr>' + T.slaFoot());
}
async function weekendBeschikbaarheid(droog) {
  const rap = { naam: 'weekend-beschikbaarheid', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const vandaag = vandaag0(), weken = C.WEEKEND_SIGNAAL_WEKEN;
  const [med, ros, abs, besch] = await Promise.all([
    SB.getMedewerkers(true),
    SB.sbGet('rosters?min_date=' + isoDag(plusDagen(vandaag, -(weken * 7 + 56))) + '&max_date=' + isoDag(vandaag)).then(r => (r && r.data) || r || []),
    SB.sbGet('absentees?min_date=' + isoDag(plusDagen(vandaag, -(weken * 7 + 7))) + '&max_date=' + isoDag(vandaag)).then(r => (r && r.data) || r || []),
    W.leesBeschikbaarheid(plusDagen(vandaag, -(weken * 7 + 7)), vandaag)   // v0.53.4: opgegeven beschikbaarheid
  ]);
  // Controle-info zonder persoonsgegevens: hoeveel regels, welke velden, welke soorten (om de koppeling met Shiftbase te kunnen nakijken)
  if (besch === null) rap.fouten.push('beschikbaarheid uit Shiftbase kon niet worden gelezen; taken tonen geen beschikbaarheid');
  else { const eerste = besch.length ? W.beschObj(besch[0]) : {}; rap.beschikbaarheidInfo = { regels: besch.length, velden: Object.keys(eerste), soorten: Array.from(new Set(besch.slice(0, 500).map(x => { const a = W.beschObj(x); return String(a.available_type || a.availability_type || a.type || a.availability || a.status || a.available || ''); }))).slice(0, 10), herkend: besch.filter(x => W.beschSoort(W.beschObj(x))).length }; }
  const lijst = await zonderVertrekkers(W.bepaalWeekendOntwijkers(med, ros, abs, vandaag, weken, C.WEEKEND_UITGESLOTEN_WINKELS, besch && besch.length ? besch : null), rap);
  rap.gevonden = lijst;
  if (!lijst.length) return rap;
  // v0.32.2: geen mail meer aan HR (ook niet in het dagoverzicht); de bevindingen staan als taak in het dashboard.
  return rap;
}

// ---- 8. Loonheffingskorting-herinneringen (checkKortingHerinneringen, Korting.gs v1.5; dagelijks 09:55) ----
async function kortingHerinneringen(droog) {
  const rap = { naam: 'korting-herinneringen', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  try { await S.syncKortingUploads(rap.droog); } catch (e) { rap.fouten.push('sync: ' + e.message); }
  const vandaag = vandaag0(), id = C.SHEETS.loonheffing.id;
  for (const r of await S.getKorting()) {
    if (!r.naam || !r.email || r.email.indexOf('@') === -1 || r.retour === 'Ja' || !r.verzenddatum) continue;
    const sindsVerz = dagenSinds(r.verzenddatum, vandaag);
    if (sindsVerz === null || sindsVerz < C.KORT_HERINNER_DAGEN) continue;
    const sindsLaatste = dagenSinds(r.herinnering, vandaag);
    if (r.herinnering && sindsLaatste !== null && sindsLaatste < C.KORT_HERINNER_DAGEN) continue;
    const isEN = r.taal === 'EN', keuze = r.keuze || 'Wijzigen';
    rap.gevonden.push({ naam: r.naam, email: r.email, keuze, rij: r.rij, taal: r.taal, eerder: r.aantalHer, verzonden: r.verzenddatum });
    await mailOfDroog(rap, {
      to: r.email, subject: T.kortSubject(keuze, isEN, true), text: T.kortingPlain(r.naam, keuze, r.ingangsdatum, r.deadline, isEN, true), html: T.kortingHtml(r.naam, keuze, r.ingangsdatum, r.deadline, isEN, true),
      kort: { naam: r.naam, email: r.email, rij: r.rij, taal: r.taal }
    }, async () => { await S.zetCel(id, C.TAB_KORTING, r.rij, 11, stempel()); await S.zetCel(id, C.TAB_KORTING, r.rij, 12, String((r.aantalHer || 0) + 1)); });
  }
  return rap;
}

// ---- 9. Vakantiepieken (checkVakantiepieken, Shiftbase.gs v6; maandag 09:00) ----
function piekHtml(pieken) {
  const blokken = pieken.map(p => {
    const totaal = p.app + p.stil + p.pend, kleur = p.alRood ? '#c0392b' : '#e8824a';
    const status = p.alRood ? '<strong style="color:#c0392b">Al boven de drempel</strong>' : '<strong style="color:#9a4a1a">Komt boven de drempel</strong> als de open aanvragen worden goedgekeurd';
    return '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr><td style="padding:14px 16px;background:#f8f3f0;border-radius:8px;border-left:4px solid ' + kleur + '"><p style="' + F + 'font-size:14px;font-weight:700;color:#333d3a;margin:0 0 4px">' + esc(p.winkel) + ' <span style="font-weight:400;color:#888078;font-size:12px">&middot; bezetting ' + p.bezetting + ' &middot; week ' + esc(p.week) + '</span></p><p style="' + F + 'font-size:12px;color:#666;margin:0 0 6px"><strong>' + p.app + '</strong> vakantie' + (p.stil ? ' + <strong>' + p.stil + '</strong> stil' : '') + (p.pend ? ' + <strong>' + p.pend + '</strong> aangevraagd' : '') + ' = <strong>' + totaal + '</strong> totaal tegelijk weg &mdash; ' + status + '</p>'
      + (p.namen.length ? '<p style="' + F + 'font-size:11px;color:#888078;margin:0 0 2px"><strong>Vakantie:</strong> ' + esc(p.namen.join(', ')) + '</p>' : '') + (p.stilNamen.length ? '<p style="' + F + 'font-size:11px;color:#888078;margin:0"><strong>Stil:</strong> ' + esc(p.stilNamen.join(', ')) + '</p>' : '') + '</td></tr></table>';
  }).join('');
  return T.slaWrap(T.slaHead('#e8824a', 'HR &middot; Afwezigheidspieken') + '<tr><td style="padding:32px 36px 28px"><p style="' + F + 'font-size:15px;color:#333d3a;margin:0 0 16px">Hallo,</p><p style="' + F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 20px">In de komende <strong>' + C.VAKANTIE_PIEK_WEKEN + ' weken</strong> gaan deze winkels over de drempel van <strong>' + Math.round(C.VAKANTIE_DREMPEL_ROOD * 100) + '%</strong> van de bezetting gelijktijdig afwezig (vakantie + stille afwezigen samen):</p>' + blokken
    + '<table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0"><tr><td style="padding:12px 16px;background:#e6f7ee;border-radius:8px;border-left:4px solid #009f4b;' + F + 'font-size:12px;color:#006b30;line-height:1.6">&#10003; Bekijk de volledige heatmap in <strong>HR Dashboard &rarr; Vakantieplanner</strong>. Open aanvragen kun je nu nog met de store manager bespreken v&oacute;&oacute;rdat ze worden goedgekeurd.</td></tr></table><p style="' + F + 'font-size:11px;color:#aaa;margin:18px 0 0;text-align:center">Automatisch wekelijks bericht &mdash; vakantiepiek-check</p></td></tr>' + T.slaFoot());
}
async function vakantiepieken(droog) {
  const rap = { naam: 'vakantiepieken', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const VK = require('./vakantie');
  const d = await VK.getVakantiePlannerData();
  const pieken = VK.bepaalPieken(d);
  rap.gevonden = pieken;
  if (!pieken.length) return rap;
  const _alle = pieken;
  for (const [pieken, team] of teams(_alle)) {
  let plain = 'Hallo,\n\nIn de komende ' + C.VAKANTIE_PIEK_WEKEN + ' weken zijn er pieken van gelijktijdige afwezigheid (vakantie + stille afwezigen samen, >= ' + Math.round(C.VAKANTIE_DREMPEL_ROOD * 100) + '% van de bezetting):\n\n';
  pieken.forEach(p => { plain += '- ' + p.winkel + ' (bezetting ' + p.bezetting + '), week ' + p.week + ': ' + p.app + ' vakantie' + (p.stil ? ' + ' + p.stil + ' stil' : '') + (p.pend ? ' + ' + p.pend + ' aangevraagd' : '') + ' = ' + (p.app + p.stil + p.pend) + ' totaal\n' + (p.namen.length ? '  Vakantie: ' + p.namen.join(', ') + '\n' : '') + (p.stilNamen.length ? '  Stil: ' + p.stilNamen.join(', ') + '\n' : ''); });
  plain += '\nBekijk de volledige heatmap in HR Dashboard -> Vakantieplanner. Aanvragen die nog open staan kun je nu nog met de store manager bespreken.\n\n(Automatisch wekelijks bericht van het SLA HR systeem)';
  await mailOfDroog(rap, { team, to: ontvangers('vakantiepiek'), subject: 'Afwezigheidspieken: ' + pieken.length + ' winkel-week combinatie(s) boven de drempel', text: plain, html: piekHtml(pieken), kort: { naam: 'HR-team', aantal: pieken.length } });
  }
  return rap;
}

// ---- 10. AVG-bewaartermijnen (1e van de maand 08:00) — v0.27.0: _lib/bewaartermijnen.js ----
// Alle tabellen + uploads, anker = uit dienst (Shiftbase). Verwijderen gebeurt in Beheer → Bewaartermijnen,
// na een klik van een beheerder. De mail en het run-log bevatten bewust GEEN namen (alleen aantallen).
async function bewaartermijnen(droog) {
  const rap = { naam: 'bewaartermijnen', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const B = require('./bewaartermijnen');
  const o = await B.overzicht();
  rap.gevonden = o.personen.map(p => ({ ref: p.shiftbaseId ? 'sb:' + p.shiftbaseId : 'niet-gekoppeld', gekoppeld: p.gekoppeld, vervaltOp: p.vervaltOp, aantal: p.aantal, bestanden: p.bestanden }));
  const logs = (o.logboeken || []).filter(l => l.aantal);
  if (o.ontbreekt && o.ontbreekt.length) rap.fouten.push('Tabellen niet gevonden (migratie?): ' + o.ontbreekt.join(', '));
  if (!o.personen.length && !logs.length) return rap;
  const st = F + 'font-size:13px;color:#333d3a;line-height:1.6';
  const regels = o.personen.length ? [
    o.personen.length + ' oud-medewerker(s) met gegevens voorbij de bewaartermijn (' + o.personen.reduce((a, p) => a + p.aantal, 0) + ' regels, ' + o.personen.reduce((a, p) => a + p.bestanden, 0) + ' bestand(en))',
    o.nietGekoppeld ? o.nietGekoppeld + ' daarvan niet gevonden in Shiftbase — controleer of zij echt uit dienst zijn' : ''
  ].filter(Boolean) : [];
  logs.forEach(l => regels.push(l.label + ': ' + l.aantal + ' regel(s) ouder dan ' + l.termijn));
  const plain = 'Hoi,\n\nDe maandelijkse AVG-bewaartermijncontrole:\n' + regels.map(r => '- ' + r).join('\n') + '\n\nBeoordeel en verwijder via HR Dashboard -> Beheer -> Bewaartermijnen (alleen beheerders). Er wordt niets automatisch verwijderd.\n\n(Automatisch bericht van het SLA HR Dashboard — bewust zonder namen)';
  await mailOfDroog(rap, { to: ontvangers('bewaartermijn'), subject: 'AVG-bewaartermijnen: ' + (o.personen.length ? o.personen.length + ' oud-medewerker(s) te beoordelen' : 'logboeken opschonen'), text: plain,
    html: T.slaWrap(T.slaHead('#2b6cb0', 'HR &middot; AVG-bewaartermijnen') + '<tr><td style="padding:32px 36px 28px"><p style="' + st + ';font-size:15px;margin:0 0 14px">Hoi,</p><p style="' + st + ';margin:0 0 12px">De maandelijkse bewaartermijncontrole:</p><ul style="' + st + ';margin:0 0 18px;padding-left:18px">' + regels.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul><table width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:12px 16px;background:#e6f7ee;border-radius:8px;border-left:4px solid #009f4b;' + st + '">Beoordeel en verwijder via <strong>HR Dashboard &rarr; Beheer &rarr; Bewaartermijnen</strong> (alleen beheerders). Er wordt niets automatisch verwijderd.</td></tr></table><p style="' + F + 'font-size:11px;color:#aaa;margin:14px 0 0">Termijnen: dossier ' + esc(o.termijnen.dossier) + ' &bull; loonheffing/ID ' + esc(o.termijnen.fiscaal) + ' &bull; logboeken ' + esc(o.termijnen.logboek) + '. Deze mail bevat bewust geen namen.</p></td></tr>' + T.slaFoot()),
    kort: { naam: 'HR-team', aantal: o.personen.length } });
  return rap;
}

// ---- 11. Datakwaliteit Shiftbase (stuurDataHygieneRapport, Shiftbase.gs; 1e van de maand 09:00) ----
function hygieneOverzicht(med) {
  const perWinkel = {}; let totAdres = 0, totFunctie = 0;
  for (const m of med || []) { const mistA = !m.adres, mistF = !m.functie; if (!mistA && !mistF) continue; if (mistA) totAdres++; if (mistF) totFunctie++; const w = m.winkelNaam || '(geen winkel)'; (perWinkel[w] = perWinkel[w] || []).push({ naam: m.naam, mistAdres: mistA, mistFunctie: mistF }); }
  return { perWinkel, totAdres, totFunctie, totaal: (med || []).length };
}
async function dataHygiene(droog) {
  const rap = { naam: 'data-hygiene', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const _medH = await SB.getMedewerkers(true);
  const ov = hygieneOverzicht(_medH);
  const winkels = Object.keys(ov.perWinkel).sort();
  rap.gevonden = winkels.flatMap(w => ov.perWinkel[w].map(p => ({ winkel: w, naam: p.naam, mist: [p.mistAdres ? 'adres' : '', p.mistFunctie ? 'functie' : ''].filter(Boolean).join(' + ') })));
  if (!winkels.length) return rap;
  for (const team of alleTeams()) {
  const ov = hygieneOverzicht(_medH.filter(m => !!team === isKeuken(m)));
  const winkels = Object.keys(ov.perWinkel).sort();
  if (!winkels.length) continue;
  const pct = n => Math.round(n / ov.totaal * 100);
  let plain = 'Hallo,\n\nMaandelijkse datakwaliteit-check van Shiftbase (' + ov.totaal + ' actieve medewerkers):\n- Zonder adres: ' + ov.totAdres + ' (' + pct(ov.totAdres) + '%)\n- Zonder functie: ' + ov.totFunctie + ' (' + pct(ov.totFunctie) + '%)\n\n', blokken = '';
  winkels.forEach((w, i) => {
    const lijst = ov.perWinkel[w];
    plain += '=== ' + w + ' (' + lijst.length + ') ===\n';
    blokken += '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px"><tr><td style="padding:10px 16px;background:#333d3a;border-radius:6px 6px 0 0"><p style="' + F + 'font-size:13px;font-weight:700;color:#fff;margin:0">' + esc(w) + ' <span style="float:right;background:rgba(255,255,255,.2);padding:2px 10px;border-radius:10px;font-size:11px">' + lijst.length + '</span></p></td></tr></table>';
    lijst.forEach((p, j) => { const mist = [p.mistAdres ? 'adres' : '', p.mistFunctie ? 'functie' : ''].filter(Boolean).join(' + '); plain += '  - ' + p.naam + ': ' + mist + '\n'; blokken += '<table width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:10px 16px;background:#fff;border-left:4px solid #e8824a;border-right:1px solid #f0ebe7;' + (j === lijst.length - 1 ? 'border-radius:0 0 8px 8px;' : 'border-bottom:1px solid #f0ebe7;') + '"><span style="' + F + 'font-size:13px;font-weight:700;color:#333d3a">' + esc(p.naam) + '</span><span style="' + F + 'font-size:12px;color:#9a4a1a;float:right">mist: ' + mist + '</span></td></tr></table>'; });
    plain += '\n'; if (i < winkels.length - 1) blokken += '<div style="height:12px;line-height:12px;font-size:1px">&nbsp;</div>';
  });
  plain += 'Aanvullen kan direct in Shiftbase (medewerkerprofiel). Complete data = complete juridische brieven.\n\n(Automatisch maandelijks bericht van het SLA HR systeem)';
  await mailOfDroog(rap, { team, to: ontvangers('dataHygiene'), subject: 'Shiftbase datakwaliteit: ' + ov.totAdres + 'x adres en ' + ov.totFunctie + 'x functie ontbreekt', text: plain,
    html: T.slaWrap(T.slaHead('#e8824a', 'HR &middot; Datakwaliteit Shiftbase') + '<tr><td style="padding:32px 36px 28px"><p style="' + F + 'font-size:15px;color:#333d3a;margin:0 0 16px">Hallo,</p><p style="' + F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 20px">Maandelijkse check over <strong>' + ov.totaal + ' actieve medewerkers</strong>: <strong>' + ov.totAdres + '</strong> zonder adres (' + pct(ov.totAdres) + '%), <strong>' + ov.totFunctie + '</strong> zonder functie (' + pct(ov.totFunctie) + '%). Compleet aangevulde profielen betekenen complete juridische brieven vanuit het dashboard.</p>' + blokken + '<p style="' + F + 'font-size:11px;color:#aaa;margin:18px 0 0;text-align:center">Automatisch maandelijks bericht - aanvullen kan direct in Shiftbase</p></td></tr>' + T.slaFoot()),
    kort: { naam: 'HR-team', aantal: rap.gevonden.length } });
  }
  // v0.33.4: medewerkers zonder adres krijgen zelf een herinnering (NL/EN) om hun gegevens in Shiftbase bij te werken.
  // Functie vult HR in (staat bij het contract), dus daarvoor geen mail aan de medewerker. Vertrekkers slaan we over.
  let zonder = _medH.filter(m => !m.adres && m.email && m.email.indexOf('@') > 0);
  zonder = await zonderVertrekkers(zonder, rap);
  rap.medewerkers = zonder.length;
  for (const m of zonder) {
    const vn = esc(m.voornaam || String(m.naam).split(' ')[0]);
    const plain = 'Hoi ' + (m.voornaam || m.naam) + ',\n\nIn Shiftbase ontbreekt je adres. Dat hebben we nodig voor je loonstrook, jaaropgave en officiële brieven. Wil je het even aanvullen? Open de Shiftbase-app (of app.shiftbase.com), ga naar je profiel en vul bij je persoonlijke gegevens je straat, huisnummer, postcode en woonplaats in.\n\nLukt het niet? Geef je adres dan door aan je store manager of mail ' + C.HR_EMAIL + '.\n\n---\n\nHi ' + (m.voornaam || m.naam) + ',\n\nYour address is missing in Shiftbase. We need it for your payslip, annual statement and official letters. Could you add it? Open the Shiftbase app (or app.shiftbase.com), go to your profile and fill in your street, house number, postcode and city under your personal details.\n\nNot working? Give your address to your store manager or email ' + C.HR_EMAIL + '.\n\nSLA HR Team';
    const blok = (titel, tekst, knop) => '<p style="' + F + 'font-size:15px;font-weight:700;color:#333d3a;margin:0 0 10px">' + titel + '</p><p style="' + F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 18px">' + tekst + '</p>';
    const html = T.slaWrap(T.slaHead('#009f4b', 'Je gegevens in Shiftbase') + '<tr><td style="padding:32px 36px 28px">'
      + blok('Hoi ' + vn + ',', 'In Shiftbase ontbreekt je <strong>adres</strong>. Dat hebben we nodig voor je loonstrook, jaaropgave en officiële brieven. Wil je het even aanvullen? Open de Shiftbase-app (of app.shiftbase.com), ga naar je <strong>profiel</strong> en vul bij je persoonlijke gegevens je straat, huisnummer, postcode en woonplaats in. Lukt het niet? Geef je adres dan door aan je store manager of mail <a href="mailto:' + C.HR_EMAIL + '" style="color:#009f4b">' + C.HR_EMAIL + '</a>.')
      + '<hr style="border:none;border-top:1px solid #eee;margin:4px 0 20px">'
      + blok('Hi ' + vn + ',', 'Your <strong>address</strong> is missing in Shiftbase. We need it for your payslip, annual statement and official letters. Could you add it? Open the Shiftbase app (or app.shiftbase.com), go to your <strong>profile</strong> and fill in your street, house number, postcode and city under your personal details. Not working? Give your address to your store manager or email <a href="mailto:' + C.HR_EMAIL + '" style="color:#009f4b">' + C.HR_EMAIL + '</a>.')
      + '<p style="' + F + 'font-size:14px;color:#333d3a;margin:6px 0 0">Hartelijke groet / Kind regards,<br><strong>SLA HR Team</strong></p></td></tr>' + T.slaFoot());
    await mailOfDroog(rap, { to: m.email, subject: 'Vul je adres aan in Shiftbase / Please add your address in Shiftbase', text: plain, html, kort: { naam: m.naam, email: m.email } });
  }
  return rap;
}

// ============================================================
// Fase 2: juridische checks (contractketen/proeftijd, verzuim/Poortwachter, jeugd, oproepaanbod)
// ============================================================
const KT = require('./contracten');
const VZ = require('./verzuim');
const JG = require('./jeugd');
const OP = require('./oproep');

// Generieke HR-mail met blokken per item (zelfde huisstijl als de andere checks)
function blokMail(kleur, kop, intro, items, tip, voet) {
  const blokken = items.map(i => '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr><td style="padding:14px 16px;background:#f8f3f0;border-radius:8px;border-left:4px solid ' + (i.kleur || kleur) + '"><p style="' + F + 'font-size:14px;font-weight:700;color:#333d3a;margin:0 0 4px">' + esc(i.titel) + (i.sub ? ' <span style="font-weight:400;color:#888078;font-size:12px">&middot; ' + esc(i.sub) + '</span>' : '') + '</p><p style="' + F + 'font-size:12px;color:#666;margin:0;line-height:1.6">' + i.html + '</p></td></tr></table>').join('');
  return T.slaWrap(T.slaHead(kleur, kop) + '<tr><td style="padding:32px 36px 28px"><p style="' + F + 'font-size:15px;color:#333d3a;margin:0 0 16px">Hallo,</p><p style="' + F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 20px">' + intro + '</p>' + blokken + (tip ? '<table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0"><tr><td style="padding:12px 16px;background:#e6f7ee;border-radius:8px;border-left:4px solid #009f4b;' + F + 'font-size:12px;color:#006b30;line-height:1.6">' + tip + '</td></tr></table>' : '') + '<p style="' + F + 'font-size:11px;color:#aaa;margin:18px 0 0;text-align:center">' + esc(voet || 'Automatisch bericht van het SLA HR Dashboard') + '</p></td></tr>' + T.slaFoot());
}

// ---- 12. Contractketen + proeftijd (dagelijks) ----
async function contractketen(droog) {
  const rap = { naam: 'contractketen', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const med = await SB.getMedewerkers(true);
  const [per, corr, aanzeg] = await Promise.all([SB.getContractenPerUser(true), require('./instellingen').lees('keten_correcties', {}),
    aanzegLijst(med).catch(e => { rap.fouten.push('aanzegtermijnen: ' + e.message); return []; })]);
  const lijst = await zonderVertrekkers(KT.contractSignalen(med, per, vandaag0(), corr || {}), rap);
  rap.gevonden = lijst; rap.aanzeg = aanzeg.length;
  if (!lijst.length && !aanzeg.length) return rap;
  // Vastgelegde besluiten (tab Verlengingen) per naam: dan geen alarm meer, maar de vervolgstap
  const besluit = {};
  try {
    const naamVan = {}; med.forEach(m => { naamVan[String(m.id)] = m.naam; });
    const { data } = await admin().from('hr_verlenging').select('medewerker_id,contract_eind,besluit,besloten_door,besloten_op').gte('contract_eind', isoDag(vandaag0()));
    (data || []).sort((a, b) => String(a.besloten_op).localeCompare(String(b.besloten_op))).forEach(b => { const n = naamVan[String(b.medewerker_id)]; if (n) besluit[normNaam(n)] = b; });
  } catch (e) { rap.fouten.push('besluiten: ' + e.message); }
  for (const team of alleTeams()) {
    const lT = lijst.filter(x => !!team === isKeuken(x)), aT = aanzeg.filter(x => !!team === isKeuken(x));
    if (!lT.length && !aT.length) continue;
    const mail = contractMail(lT, aT, besluit);
    await mailOfDroog(rap, { team, to: ontvangers('contractketen'), subject: mail.subject, text: mail.plain, html: mail.html, kort: { naam: 'HR-team', aantal: mail.personen } });
  }
  return rap;
}
// Eén kaart per persoon met alle contractsignalen (aanzegtermijn, keten, van rechtswege vast, proeftijd); urgentste eerst.
function contractMail(lijst, aanzeg, besluit) {
  besluit = besluit || {};
  const P = {}, pers = x => { const k = normNaam(x.naam) || x.naam; return P[k] || (P[k] = { naam: x.naam, winkel: x.winkel || '-', regels: [], plain: [], score: 9, kleur: '#009f4b', eind: '', dagenTotEinde: null }); };
  const zet = (p, score, kleur) => { if (score < p.score) { p.score = score; p.kleur = kleur; } };
  for (const a of aanzeg) {
    const p = pers(a); p.eind = a.einddatum; p.dagenTotEinde = a.dagenTotEinde; p.dl = a.dagenTotDeadline;
    if (a.dagenTotDeadline < 0) { zet(p, 0, '#c0392b'); p.regels.push('<strong style="color:#c0392b">Aanzegdeadline ' + (-a.dagenTotDeadline) + ' dagen verstreken</strong> &mdash; nog geen aanzegging verstuurd; pro-rata aanzegvergoeding loopt op: nu ' + (-a.dagenTotDeadline) + '/30 maandloon.'); p.plain.push('AANZEGDEADLINE ' + (-a.dagenTotDeadline) + ' DAGEN VERSTREKEN (' + (-a.dagenTotDeadline) + '/30 maandloon)'); }
    else if (a.dagenTotDeadline <= 7) { zet(p, 1, '#e8824a'); p.regels.push('<strong style="color:#9a4a1a">Aanzegdeadline ' + (a.dagenTotDeadline === 0 ? 'vandaag' : 'over ' + a.dagenTotDeadline + ' dagen') + '</strong> &mdash; nog geen aanzegging verstuurd: deze week beslissen.'); p.plain.push('aanzegdeadline ' + (a.dagenTotDeadline === 0 ? 'VANDAAG' : 'over ' + a.dagenTotDeadline + ' dagen')); }
    else { zet(p, 3, '#009f4b'); p.regels.push('Aanzegdeadline over ' + a.dagenTotDeadline + ' dagen &mdash; nog geen aanzegging verstuurd.'); p.plain.push('aanzegdeadline over ' + a.dagenTotDeadline + ' dagen'); }
  }
  for (const x of lijst) {
    const p = pers(x);
    if (x.soort === 'vast') { zet(p, 1, '#c0392b'); if (!p.eind) p.eind = x.einddatum; p.verlengd = x.verlengdTot; p.regels.push('<strong style="color:#c0392b">Van rechtswege vast?</strong> &mdash; ' + esc(x.reden) + ' (keten: ' + x.aantal + ' contracten, ' + require('./util').duurTekst(x.maanden, true) + '). Het vervolgcontract geldt dan als <strong>onbepaalde tijd</strong>: pas het aan (en zet het in Shiftbase op onbepaald) of corrigeer het aantal in het dossier als de telling niet klopt.'); p.plain.push('mogelijk van rechtswege vast: ' + x.reden); }
    else if (x.soort === 'keten') { zet(p, x.vol ? 2 : 3, x.vol ? '#c0392b' : '#e8824a'); if (!p.eind) { p.eind = x.einddatum; p.dagenTotEinde = x.dagenTotEinde; } p.regels.push((x.vol ? '<strong style="color:#c0392b">Keten vol</strong> &mdash; ' : '<strong>Keten</strong> &mdash; ') + esc(x.reden) + ' (' + x.aantal + ' contract(en), ' + require('./util').duurTekst(x.maanden, true) + ').' + (x.vol ? ' Verlengen kan alleen als <strong>onbepaalde tijd</strong>; anders aanzeggen.' : ' Het volgende contract is het laatste tijdelijke; daarna wordt het vast.')); p.plain.push((x.vol ? 'keten vol: ' : 'keten: ') + x.reden); }
    else { zet(p, x.dagenTotEinde <= 7 ? 1 : 3, '#2980b9'); p.inDienst = x.start; p.regels.push('<strong style="color:#2980b9">Proeftijd</strong> (indien schriftelijk overeengekomen) eindigt op <strong>' + esc(x.proeftijdEinde) + '</strong>' + (x.dagenTotEinde >= 0 ? ' &mdash; over ' + x.dagenTotEinde + ' dagen' : ' &mdash; <strong style="color:#c0392b">verstreken</strong>') + '. Gesprek en beslissing vóór die datum; proeftijdontslag daarna is niet meer mogelijk.'); p.plain.push('proeftijd eindigt ' + x.proeftijdEinde + (x.dagenTotEinde < 0 ? ' (verstreken)' : '')); }
  }
  // Besluit vastgelegd? Dan vervangt de vervolgstap de aanzeg-/ketenregels.
  for (const k of Object.keys(P)) {
    const b = besluit[k]; if (!b) continue; const p = P[k], door = b.besloten_door ? ' (vastgelegd door ' + esc(String(b.besloten_door).split('@')[0]) + ')' : '';
    const proef = p.regels.filter(r => /Proeftijd/.test(r)), dl = p.dl;
    if (b.besluit === 'zelf-opgezegd') { p.regels = ['<strong style="color:#9a4a1a">Medewerker stopt zelf</strong>' + door + ' &mdash; verstuur nog de <strong>ontslagbevestiging</strong> en laat die digitaal ondertekenen; dan verdwijnt de melding.']; p.plain = ['medewerker stopt zelf: ontslagbevestiging nog versturen']; p.score = 1; p.kleur = '#e8824a'; }
    else if (b.besluit === 'niet-verlengen') { p.regels = ['<strong style="color:#9a4a1a">Besloten: niet verlengen</strong>' + door + ' &mdash; verstuur de <strong>aanzegging</strong>' + (dl != null ? (dl < 0 ? ' (deadline al ' + (-dl) + ' dagen verstreken)' : ' (deadline over ' + dl + ' dagen)') : '') + '.']; p.plain = ['besloten niet verlengen: aanzegging nog versturen']; p.score = dl != null && dl < 0 ? 0 : 1; p.kleur = dl != null && dl < 0 ? '#c0392b' : '#e8824a'; }
    else if (/^verlengen/.test(b.besluit)) { p.regels = ['<strong style="color:#006b30">Besloten: ' + (b.besluit === 'verlengen-vast' ? 'vast contract' : 'verlengen') + '</strong>' + door + ' &mdash; zet het nieuwe contract in Shiftbase; dan verdwijnt de melding.'].concat(proef); p.plain = ['besloten verlengen: contract nog in Shiftbase zetten']; p.score = 3; p.kleur = '#009f4b'; }
  }
  const alle = Object.values(P).sort((a, b) => a.score - b.score || (a.dl != null ? a.dl : 999) - (b.dl != null ? b.dl : 999) || (a.dagenTotEinde != null ? a.dagenTotEinde : 999) - (b.dagenTotEinde != null ? b.dagenTotEinde : 999) || a.naam.localeCompare(b.naam, 'nl'));
  const sub = p => p.winkel + (p.eind ? ' · contract eindigt ' + p.eind + (p.verlengd ? ', verlengd t/m ' + p.verlengd : p.dagenTotEinde != null ? ' (over ' + p.dagenTotEinde + ' dagen)' : '') : p.inDienst ? ' · in dienst ' + p.inDienst : '');
  const kaart = p => '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr><td style="padding:14px 16px;background:#f8f3f0;border-radius:8px;border-left:4px solid ' + p.kleur + '"><p style="' + F + 'font-size:14px;font-weight:700;color:#333d3a;margin:0 0 6px">' + esc(p.naam) + ' <span style="font-weight:400;color:#888078;font-size:12px">&middot; ' + esc(sub(p)) + '</span></p>' + p.regels.map(r => '<p style="' + F + 'font-size:12px;color:#555;margin:0 0 4px;line-height:1.6">' + r + '</p>').join('') + '</td></tr></table>';
  const kop = t => '<p style="' + F + 'font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#888078;margin:18px 0 8px">' + t + '</p>';
  const nu = alle.filter(p => p.score <= 1), later = alle.filter(p => p.score > 1);
  const teLaat = alle.filter(p => p.score === 0).length, nKeten = lijst.filter(x => x.soort !== 'proeftijd').length, nProef = lijst.filter(x => x.soort === 'proeftijd').length;
  const delen = [teLaat ? teLaat + ' aanzegdeadline(s) verstreken' : '', nu.length ? nu.length + ' actie deze week' : '', alle.length + ' medewerker(s)'].filter(Boolean);
  const subject = (teLaat ? '⚠ ' : '') + 'Contracten: ' + delen.join(' · ');
  const intro = 'Alle contractsignalen van vandaag, <strong>één kaart per medewerker</strong>: aanzegtermijnen (contract loopt binnen ' + C.AANZEG_VENSTER_DAGEN + ' dagen af zonder verstuurde aanzegging, art. 7:668 BW), ketenregeling (na ' + C.KETEN_MAX_CONTRACTEN + ' tijdelijke contracten of ' + C.KETEN_MAX_MAANDEN + ' maanden volgt onbepaalde tijd, art. 7:668a BW) en proeftijden (art. 7:652 BW).' + ' <span style="color:#888078">(' + aanzeg.length + ' zonder aanzegging · ' + nKeten + ' ketensignaal · ' + nProef + ' proeftijd)</span>';
  const html = T.slaWrap(T.slaHead('#e8824a', 'HR &middot; Contracten &amp; aanzegtermijnen') + '<tr><td style="padding:32px 36px 28px"><p style="' + F + 'font-size:15px;color:#333d3a;margin:0 0 16px">Hallo,</p><p style="' + F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 8px">' + intro + '</p>'
    + (nu.length ? kop('Actie deze week (' + nu.length + ')') + nu.map(kaart).join('') : '') + (later.length ? kop('Komende weken (' + later.length + ')') + later.map(kaart).join('') : '')
    + '<table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0"><tr><td style="padding:12px 16px;background:#e6f7ee;border-radius:8px;border-left:4px solid #009f4b;' + F + 'font-size:12px;color:#006b30;line-height:1.6">&#10003; <strong>Niet verlengen:</strong> HR Dashboard &rarr; In &amp; uit dienst &rarr; Ontslag &amp; aanzegging &rarr; Aanzegging. <strong>Wel verlengen:</strong> zet het nieuwe contract in Shiftbase; dan verdwijnt de melding vanzelf.</td></tr></table><p style="' + F + 'font-size:11px;color:#aaa;margin:18px 0 0;text-align:center">Automatisch bericht &mdash; dagelijkse contractcheck</p></td></tr>' + T.slaFoot());
  const pl = p => '- ' + p.naam + ' (' + sub(p) + '): ' + p.plain.join('; ');
  const plain = 'Hallo,\n\nContractsignalen van vandaag (één regel per medewerker):\n' + (nu.length ? '\nACTIE DEZE WEEK:\n' + nu.map(pl).join('\n') + '\n' : '') + (later.length ? '\nKOMENDE WEKEN:\n' + later.map(pl).join('\n') + '\n' : '') + '\nNiet verlengen: HR Dashboard -> Ontslag & aanzegging -> Aanzegging. Wel verlengen: zet het contract in Shiftbase.\n\n(Automatisch bericht van het SLA HR Dashboard)';
  return { subject, html, plain, personen: alle.length };
}

// ---- 13. Verzuim / Wet verbetering poortwachter (dagelijks) ----
async function verzuim(droog) {
  const rap = { naam: 'verzuim', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const vandaag = vandaag0();
  const [med, abs] = await Promise.all([SB.getMedewerkers(true), SB.sbGet('absentees?min_date=' + isoDag(plusDagen(vandaag, -C.VERZUIM_TERUGKIJK_DAGEN)) + '&max_date=' + isoDag(plusDagen(vandaag, 60))).then(r => (r && r.data) || r || [])]);
  const periodes = VZ.ziekteperiodes(abs, vandaag);
  const lijst = VZ.verzuimSignalen(med, periodes, vandaag);
  rap.gevonden = lijst;
  if (!lijst.length) return rap;
  const _alle = lijst;
  for (const [lijst, team] of teams(_alle)) {
  const items = lijst.map(x => x.soort === 'mijlpaal'
    ? { kleur: x.teLaat ? '#c0392b' : '#e8824a', titel: x.naam, sub: x.winkel + ' · ziek sinds ' + x.sinds + ' (dag ' + x.dag + ')', html: '<strong>' + esc(x.mijlpaal) + '</strong>' + (x.over > 0 ? ' — over ' + x.over + ' dagen' : x.over === 0 ? ' — <strong>vandaag</strong>' : ' — <strong style="color:#c0392b">' + (-x.over) + ' dagen geleden (nog niet vastgelegd?)</strong>') }
    : x.soort === 'frequent'
      ? { kleur: '#2980b9', titel: x.naam, sub: x.winkel, html: '<strong>Frequent verzuim:</strong> ' + x.meldingen + ' ziekmeldingen in 12 maanden (laatste ' + esc(x.laatste) + '). Plan een verzuimgesprek: wat speelt er, en wat is er nodig?' }
      : { kleur: '#888078', titel: x.naam, sub: x.winkel + ' · ziek sinds ' + x.sinds, html: 'Lopend verzuim, dag ' + x.dag + '. Houd contact (wekelijks) en leg afspraken vast in het dossier.' });
  const plain = 'Hallo,\n\nVerzuimsignalen:\n' + lijst.map(x => '- ' + x.naam + ' (' + x.winkel + '): ' + (x.soort === 'mijlpaal' ? x.mijlpaal + (x.over >= 0 ? ' over ' + x.over + ' dagen' : ' ' + (-x.over) + ' dagen geleden') : x.soort === 'frequent' ? 'frequent verzuim (' + x.meldingen + 'x in 12 mnd)' : 'lopend verzuim dag ' + x.dag)).join('\n') + '\n\n(Automatisch bericht van het SLA HR Dashboard)';
  await mailOfDroog(rap, { team, to: ontvangers('verzuim'), subject: 'Verzuim: ' + lijst.filter(x => x.soort === 'mijlpaal').length + ' Poortwachter-mijlpa(a)l(en), ' + lijst.filter(x => x.soort === 'frequent').length + 'x frequent verzuim', text: plain, html: blokMail('#e8824a', 'HR &middot; Verzuim &amp; Poortwachter', 'Op basis van de ziekmeldingen in Shiftbase (status goedgekeurd; periodes korter dan 4 weken uit elkaar tellen als één ziektegeval):', items, 'Mijlpalen uit de Wet verbetering poortwachter: week 6 probleemanalyse (bedrijfsarts), week 8 plan van aanpak, week 42 UWV-melding, week 52 eerstejaarsevaluatie. Een onvolledig dossier kan een loonsanctie van UWV opleveren.', 'Dagelijkse verzuimcheck'), kort: { naam: 'HR-team', aantal: lijst.length } });
  }
  return rap;
}

// ---- 14. Jeugd: minimumjeugdloon-verjaardagen + Arbeidstijdenwet-roostercheck < 18 (wekelijks) ----
async function jeugd(droog) {
  const rap = { naam: 'jeugd', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const vandaag = vandaag0();
  const med = await SB.getMedewerkers(true);
  const jong = med.filter(m => m.leeftijd != null && m.leeftijd < 18);
  let ros = [];
  if (jong.length) ros = await SB.sbGet('rosters?min_date=' + isoDag(vandaag) + '&max_date=' + isoDag(plusDagen(vandaag, C.ATW_DAGEN_VOORUIT))).then(r => (r && r.data) || r || []).catch(e => { rap.fouten.push('roosters: ' + e.message); return []; });
  const vj = JG.verjaardagen(med, vandaag).map(x => Object.assign({ soort: 'verjaardag' }, x));
  const atw = JG.atwOvertredingen(med, ros, vandaag).map(x => Object.assign({ soort: 'atw' }, x));
  rap.gevonden = atw.concat(vj);
  rap.zonderGeboortedatum = med.filter(m => m.leeftijd == null).length;
  if (!rap.gevonden.length) return rap;
  const _alle = atw.concat(vj);
  for (const [_deel, team] of teams(_alle)) {
  const atw = _deel.filter(x => x.soort === 'atw'), vj = _deel.filter(x => x.soort === 'verjaardag');
  const items = atw.map(x => ({ kleur: '#c0392b', titel: x.naam + ' (' + x.leeftijd + ')', sub: x.winkel + ' · ' + x.datum + (x.dienst ? ' · ' + x.dienst : ''), html: '<strong>Rooster past niet bij de Arbeidstijdenwet:</strong> ' + esc(x.wat) + '. Regel: ' + esc(x.regel) + '.' }))
    .concat(vj.map(x => ({ kleur: '#009f4b', titel: x.naam, sub: x.winkel + ' · wordt ' + x.wordt + ' op ' + x.op + (x.over === 0 ? ' (vandaag)' : ' (over ' + x.over + ' dagen)'), html: 'Minimumjeugdloon stijgt per die datum — doorgeven aan de salarisadministratie (' + esc(C.SALARIS_EMAIL) + ').' })));
  const plain = 'Hallo,\n\n' + (atw.length ? 'Arbeidstijdenwet (<18):\n' + atw.map(x => '- ' + x.naam + ' (' + x.leeftijd + ', ' + x.winkel + ') ' + x.datum + ': ' + x.wat).join('\n') + '\n\n' : '') + (vj.length ? 'Verjaardagen (minimumjeugdloon):\n' + vj.map(x => '- ' + x.naam + ' (' + x.winkel + ') wordt ' + x.wordt + ' op ' + x.op).join('\n') + '\n\n' : '') + '(Automatisch bericht van het SLA HR Dashboard)';
  await mailOfDroog(rap, { team, to: ontvangers('jeugd'), subject: 'Jeugd: ' + atw.length + ' roosterafwijking(en) ATW, ' + vj.length + ' verjaardag(en) minimumjeugdloon', text: plain, html: blokMail('#2980b9', 'HR &middot; Jeugd: rooster &amp; jeugdloon', 'Medewerkers onder de 18 en verjaardagen tot en met ' + C.JEUGD_LOON_MAX_LEEFTIJD + ' jaar in de komende ' + C.JEUGD_VERJAARDAG_DAGEN + ' dagen:', items, 'Roosterafwijkingen: pas het rooster in Shiftbase aan vóór de dienst. Verjaardagen: het wettelijk minimumjeugdloon geldt vanaf de verjaardag zelf; de salarisadministratie moet dit per loonrun verwerken.' + (rap.zonderGeboortedatum ? ' Let op: bij ' + rap.zonderGeboortedatum + ' medewerker(s) ontbreekt de geboortedatum in Shiftbase.' : ''), 'Wekelijkse jeugdcheck'), kort: { naam: 'HR-team', aantal: rap.gevonden.length } });
  }
  return rap;
}

// ---- 15. Oproepaanbod na 12 maanden (wekelijks) ----
async function oproepaanbod(droog) {
  const rap = { naam: 'oproepaanbod', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const vandaag = vandaag0();
  const [med, per, aanbod] = await Promise.all([SB.getMedewerkers(true), SB.getContractenPerUser(true), S.getOproepaanbod().catch(() => [])]);
  const kandidaat = med.filter(m => OP.oproepSinds(per[String(m.id)] || [], vandaag));
  if (!kandidaat.length) return rap;
  // v0.31.4: roosters in blokken van 3 maanden ophalen (één grote periode gaf leeg terug → iedereen 0 u/week)
  let ros = [];
  for (let d = -400; d < 0; d += 92) {
    const blok = await SB.sbGet('rosters?min_date=' + isoDag(plusDagen(vandaag, d)) + '&max_date=' + isoDag(plusDagen(vandaag, Math.min(d + 91, 0)))).then(r => (r && r.data) || r || []).catch(e => { rap.fouten.push('roosters: ' + e.message); return null; });
    if (blok === null) { rap.gevonden = []; return rap; }   // liever geen taken dan taken met verkeerde uren
    ros = ros.concat(blok);
  }
  if (!ros.length) { rap.fouten.push('roosters: niets opgehaald — check overgeslagen'); return rap; }
  const laatste = {};
  for (const r of aanbod) { const d = parseNLDatum(r.verzenddatum); if (!d) continue; const isoD = isoDag(d); const e = String(r.email || '').toLowerCase(), n = normNaam(r.naam); if (e && (!laatste[e] || laatste[e] < isoD)) laatste[e] = isoD; if (n && (!laatste[n] || laatste[n] < isoD)) laatste[n] = isoD; }
  const lijst = await zonderVertrekkers(OP.oproepSignalen(med, per, ros, laatste, vandaag), rap);
  rap.gevonden = lijst;
  if (!lijst.length) return rap;
  const _alle = lijst;
  for (const [lijst, team] of teams(_alle)) {
  const items = lijst.map(x => ({ kleur: x.teLaat ? '#c0392b' : '#e8824a', titel: x.naam, sub: x.winkel + ' · oproep sinds ' + x.sinds + ' (' + x.contractType + ')', html: '12-maandsgrens <strong>' + esc(x.grens) + '</strong>' + (x.teLaat ? ' — <strong style="color:#c0392b">' + (-x.over) + ' dagen verstreken</strong>; de medewerker kan loon claimen over niet-aangeboden uren' : ' — over ' + x.over + ' dagen') + '. Gemiddeld <strong>' + x.gemPerWeek + ' u/week</strong> (' + x.diensten + ' diensten, ' + esc(x.periode) + ').' + (x.laatsteAanbod ? ' Laatste aanbod: ' + esc(x.laatsteAanbod) + ' (herhaling na 12 maanden).' : '') }));
  const plain = 'Hallo,\n\nOproepkrachten die een aanbod vaste arbeidsomvang moeten krijgen (art. 7:628a lid 5 BW):\n' + lijst.map(x => '- ' + x.naam + ' (' + x.winkel + '): grens ' + x.grens + ', gemiddeld ' + x.gemPerWeek + ' u/week').join('\n') + '\n\nVerstuur het aanbod via HR Dashboard → In & uit dienst → Oproepaanbod.\n\n(Automatisch bericht van het SLA HR Dashboard)';
  await mailOfDroog(rap, { team, to: ontvangers('oproepaanbod'), subject: 'Oproepaanbod: ' + lijst.length + ' medewerker(s) bereiken de 12-maandsgrens' + (lijst.some(x => x.teLaat) ? ' (' + lijst.filter(x => x.teLaat).length + ' al verstreken)' : ''), text: plain, html: blokMail('#e8824a', 'HR &middot; Aanbod vaste arbeidsomvang', 'Deze oproepkrachten werken (bijna) 12 maanden op oproepbasis. De wet verplicht binnen een maand een schriftelijk aanbod van ten minste het gemiddelde aantal uren:', items, 'Verstuur het aanbod met brief + PDF via <strong>In &amp; uit dienst &rarr; Oproepaanbod</strong>. De medewerker mag weigeren; dan volgend jaar opnieuw aanbieden. Contracttype-herkenning via OPROEP_TREFWOORDEN in config.js.', 'Wekelijkse oproepcheck'), kort: { naam: 'HR-team', aantal: lijst.length } });
  }
  return rap;
}

// ---- 16. Check-in na 30/60 dagen (fase 3a, dagelijks) ----
// Uitnodigen wie vandaag binnen het venster valt + één herinnering na CHECKIN_HERINNERING_DAGEN. Geen samenvattingsmail aan HR:
// alleen een lage check-in levert direct een mail op (bij het invullen, _lib/checkin.meldLaag). Echt versturen alleen als
// SIGNALERINGEN_ACTIEF=1 én de check-in aan staat (Instroom → Check-in 30/60); anders droog: alleen rapporteren wie het zou zijn.
async function checkin(droog) {
  const CI = require('./checkin');
  const aan = await CI.actief();
  const rap = { naam: 'checkin', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() || !aan, gepauzeerd: !aan };
  const vandaag = vandaag0();
  const [med, set] = await Promise.all([SB.getMedewerkers(true), CI.bestaande()]);
  for (const k of CI.kandidaten(med, set, vandaag)) {
    rap.gevonden.push(Object.assign({ soort: 'uitnodiging' }, k));
    if (k.zonderEmail) { rap.fouten.push(k.naam + ': geen e-mailadres in Shiftbase'); continue; }
    if (rap.droog) { rap.verstuurd.push({ droog: true, naam: k.naam, moment: k.moment }); continue; }
    try { const r = await CI.uitnodigen(k, 'signalering', 'schedule'); rap.verstuurd.push({ naam: k.naam, moment: k.moment, id: r.id }); }
    catch (e) { rap.fouten.push(k.naam + ': ' + e.message); }
  }
  // herinneringen: één keer, na X dagen, zolang de link geldig is
  const grens = new Date(Date.now() - C.CHECKIN_HERINNERING_DAGEN * 864e5).toISOString(), oud = new Date(Date.now() - C.CHECKIN_GELDIG_DAGEN * 864e5).toISOString();
  const { data: open, error } = await admin().from('hr_checkin').select('*').is('ingevuld_op', null).is('herinnerd_op', null).lt('verstuurd_op', grens).gt('verstuurd_op', oud);
  if (error) rap.fouten.push('herinneringen: ' + error.message);
  for (const r of open || []) {
    rap.gevonden.push({ soort: 'herinnering', naam: r.naam, winkel: r.winkel, moment: r.moment });
    if (rap.droog) { rap.verstuurd.push({ droog: true, naam: r.naam, herinnering: true }); continue; }
    try { await CI.herinneren(r, 'signalering'); rap.verstuurd.push({ naam: r.naam, herinnering: true }); }
    catch (e) { rap.fouten.push(r.naam + ' (herinnering): ' + e.message); }
  }
  return rap;
}

// ---- Maandrapport (fase 4b): 1e van de maand, rapport over de vorige maand als PDF naar HR ----
async function maandrapport(droog) {
  const MR = require('./maandrapport');
  const rap = { naam: 'maandrapport', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const r = await MR.laad();
  rap.gevonden.push({ naam: 'Maandrapport ' + r.label, maand: r.sleutel, instroom: r.kern.instroom, uitstroom: r.kern.uitstroom, winkelsRood: r.winkels.filter(w => w.rood).map(w => w.naam) });
  r.fouten.forEach(f => rap.fouten.push(f));
  if (rap.droog) { rap.verstuurd.push({ droog: true, naam: 'Maandrapport ' + r.label }); return rap; }
  if (await MR.alVerstuurd(r.sleutel)) { rap.overgeslagen = 'Maandrapport ' + r.label + ' was al verstuurd (opnieuw mailen kan via Scorekaart → Maandrapport).'; return rap; }
  try { const id = await MR.mail(r, ontvangers('maandrapport'), 'signalering'); rap.verstuurd.push({ naam: 'Maandrapport ' + r.label, resendId: id }); }
  catch (e) { rap.fouten.push('mail: ' + e.message); }
  return rap;
}

// ---- v0.65.0: Weekagenda (maandag 07:00, aan Mischa) — bespreekpunten voor de weekly + winkelbezoeken voor Nynke en Lisa; inhoud in _lib/weekagenda.js ----
async function weekagenda(droog) {
  const rap = { naam: 'weekagenda', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const WA = require('./weekagenda'), r = await WA.laad();
  r.bezoek.forEach(b => rap.gevonden.push({ soort: 'bezoek', winkel: b.naam, ernst: b.ernst, persoon: b.persoon }));
  r.punten.forEach(p => rap.gevonden.push({ soort: 'punt', kop: p.kop }));
  (r.fouten || []).forEach(f => rap.fouten.push(f));
  const opt = { url: require('./uploads').site() };
  await mailOfDroog(rap, { to: ontvangers('weekagenda'), subject: WA.onderwerp(r), text: WA.plain(r, opt), html: WA.html(r, opt), kort: { naam: 'Mischa', aantal: r.bezoek.length } });
  return rap;
}

// ---- Fase 4c: contractverlengingen (dagelijks; geen mail — alleen de takenlijst en het tabblad Contractverlenging) ----
async function laadVerlengingen() {
  const VL = require('./verlenging');
  const [med, per, corr, ontslag, bes, adv] = await Promise.all([SB.getMedewerkers(true), SB.getContractenPerUser(true), require('./instellingen').lees('keten_correcties', {}), S.getOntslag(true),
    admin().from('hr_verlenging').select('*').then(r => { if (r.error) throw new Error(r.error.message); return r.data || []; }).catch(e => { console.warn('hr_verlenging:', e.message); return null; }),
    admin().from('hr_sm_advies').select('*').then(r => { if (r.error) throw new Error(r.error.message); return r.data || []; }).catch(e => { console.warn('hr_sm_advies (migratie 0021):', e.message); return []; })]);
  // v0.69.0: status van verlengingscontracten die via het dashboard zijn verstuurd
  const metContract = (bes || []).filter(b => b.contract_teken_id && !b.shiftbase_contract_id || b.contract_teken_id && b.contract_eind >= new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10));
  if (metContract.length) {
    const { data, error } = await admin().from('hr_ondertekening').select('id,status,getekend_op').in('id', metContract.map(b => b.contract_teken_id));
    if (error) throw new Error('hr_ondertekening: ' + error.message);
    metContract.forEach(b => { const t = (data || []).find(x => x.id === b.contract_teken_id); if (t) b._teken = { status: t.status, op: t.getekend_op ? new Date(t.getekend_op).toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' }) : '' }; });
  }
  const besluiten = {}; (bes || []).forEach(b => { besluiten[VL.sleutel(b.medewerker_id, b.contract_eind)] = b; });
  const adviezen = {}; (adv || []).filter(a => (a.soort || 'verlenging') === 'verlenging').forEach(a => { adviezen[VL.sleutel(a.medewerker_id, a.contract_eind)] = a; });
  const lijst = VL.overzicht(med, per, besluiten, ontslag, vandaag0(), corr || {}, adviezen);
  // v0.64.0: verlengd in Shiftbase telt pas als afgerond als het getekende contract-PDF er staat
  const bestPerMid = {}, bestFout = {};
  await Promise.all(lijst.filter(x => x.vervolg && x.status === 'afgerond' && !(x.contract && x.contract.getekend)).map(async x => {
    try { bestPerMid[x.mid] = await SB.getBestanden(x.mid); } catch (e) { bestFout[x.mid] = e.message; }
  }));
  VL.metHandtekening(lijst, bestPerMid, bestFout);
  return { lijst, tabelOk: bes !== null, besluiten };
}
async function verlengingen(droog) {
  const rap = { naam: 'verlengingen', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const { lijst, tabelOk } = await laadVerlengingen();
  if (!tabelOk) rap.fouten.push('hr_verlenging ontbreekt (migratie 0014): besluiten worden nog niet meegenomen');
  rap.gevonden = lijst.filter(x => x.open);
  rap.afgerond = lijst.filter(x => !x.open).length;
  return rap;
}

// ---- MTO (fase 5): restant uitnodigingen, herinneringen na 7 + 14 dagen, sluiten na 21 dagen, HR-seintje in feb/sep ----
async function mto(droog) {
  const MTO = require('./mto');
  const rap = { naam: 'mto', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  let ronde = null;
  try { ronde = await MTO.openRonde(); } catch (e) { rap.fouten.push(e.message); return rap; }
  if (ronde) {
    const dagen = Math.floor((Date.now() - new Date(ronde.gestart_op).getTime()) / 864e5);
    rap.ronde = { naam: ronde.naam, dagen };
    if (ronde.sluit_op && new Date(ronde.sluit_op) < new Date()) {
      rap.gevonden.push({ soort: 'sluiten', naam: ronde.naam });
      if (rap.droog) rap.verstuurd.push({ droog: true, naam: ronde.naam + ' sluiten' });
      else { try { await MTO.sluiten(ronde.id, 'signalering'); rap.verstuurd.push({ naam: ronde.naam + ' gesloten' }); } catch (e) { rap.fouten.push('sluiten: ' + e.message); } }
    } else {
      if (!rap.droog) { try { const d = await MTO.versturenDeel(ronde.id, 'signalering', 20000); if (d.verstuurd) rap.verstuurd.push({ naam: d.verstuurd + ' uitnodigingen (restant)' }); if (d.rest) rap.fouten.push(d.rest + ' uitnodigingen nog niet verstuurd'); } catch (e) { rap.fouten.push('uitnodigingen: ' + e.message); } }
      try {
        for (const h of await MTO.herinneringen(ronde, rap.droog, 'signalering')) {
          if (!h.aantal) continue;
          rap.gevonden.push({ soort: h.soort, naam: ronde.naam, aantal: h.aantal });
          rap.verstuurd.push(Object.assign({ naam: h.aantal + 'x ' + h.soort }, h.droog ? { droog: true } : {}));
        }
      } catch (e) { rap.fouten.push('herinneringen: ' + e.message); }
    }
  }
  try {
    const sleutel = ronde ? null : await MTO.hrHerinneringNodig();
    if (sleutel) {
      rap.gevonden.push({ soort: 'hr-herinnering', naam: 'MTO-ronde starten (' + sleutel + ')' });
      if (rap.droog) rap.verstuurd.push({ droog: true, naam: 'HR-herinnering MTO' });
      else { await MTO.hrHerinnering(sleutel); rap.verstuurd.push({ naam: 'HR-herinnering MTO' }); }
    }
  } catch (e) { rap.fouten.push('hr-herinnering: ' + e.message); }
  return rap;
}

// ============================================================
// v0.26.0: jubilea, Shiftbase-datacontrole en zomerpiek-alert
// ============================================================

// ---- 20. Jubilea (maandag): wie viert volgende week (ma t/m zo) een jubileum? ----
function vindJubilea(med, vandaag) {
  const ma = plusDagen(vandaag, 7 - ((vandaag.getDay() + 6) % 7)), zo = plusDagen(ma, 6); // volgende week
  const uit = [];
  for (const m of med || []) {
    const s = parseNLDatum(m.indienst); if (!s) continue;
    for (let jr = ma.getFullYear(); jr <= zo.getFullYear(); jr++) {
      const jaren = jr - s.getFullYear(); if (!C.JUBILEUM_JAREN.includes(jaren)) continue;
      const d = new Date(jr, s.getMonth(), s.getDate()); if (d < ma || d > zo) continue;
      uit.push({ naam: m.naam, email: m.email || '', winkel: m.winkelNaam || '-', functie: m.functie || '', jaren, datum: d, datumNL: String(d.getDate()).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear(), indienst: m.indienst });
    }
  }
  return { lijst: uit.sort((a, b) => a.datum - b.datum || b.jaren - a.jaren), van: ma, tot: zo };
}
async function jubilea(droog) {
  const rap = { naam: 'jubilea', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const { lijst, van, tot } = vindJubilea(await SB.getMedewerkers(true), vandaag0());
  rap.gevonden = lijst.map(x => Object.assign({}, x, { datum: x.datumNL }));
  if (!lijst.length) return rap;
  const dl = d => ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'][d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1);
  for (const [deel, team] of teams(lijst)) {
    const items = deel.map(x => ({ kleur: x.jaren >= 5 ? '#e8824a' : '#009f4b', titel: x.naam, sub: x.winkel + (x.functie ? ' · ' + x.functie : '') + ' · ' + dl(x.datum), html: '<strong>' + x.jaren + ' jaar</strong> in dienst (sinds ' + esc(x.indienst) + ')' + (x.jaren >= 5 ? ' — een mooie mijlpaal' : '') + '.' }));
    const plain = 'Hallo,\n\nVolgende week (' + dl(van) + ' t/m ' + dl(tot) + ') vieren deze medewerkers een jubileum:\n' + deel.map(x => '- ' + x.naam + ' (' + x.winkel + '): ' + x.jaren + ' jaar op ' + x.datumNL).join('\n') + '\n\nTip: laat de store manager het moment niet ongemerkt voorbij gaan (kaartje, iets lekkers, een berichtje in de groep).\n\n(Automatisch bericht van het SLA HR Dashboard)';
    await mailOfDroog(rap, { team, to: ontvangers('jubilea'), subject: 'Jubilea volgende week: ' + deel.length + ' medewerker(s)', text: plain,
      html: blokMail('#009f4b', 'HR &middot; Jubilea', 'Volgende week (' + dl(van) + ' t/m ' + dl(tot) + ') vieren deze medewerkers een jubileum bij SLA:', items, 'Laat de store manager het moment niet ongemerkt voorbij gaan: een kaartje, iets lekkers of een berichtje in de groep doet veel. Mijlpalen: ' + C.JUBILEUM_JAREN.join(', ') + ' jaar.', 'Wekelijkse jubileum-check'), kort: { naam: 'HR-team', aantal: deel.length } });
  }
  return rap;
}

// ---- 21. Shiftbase-datacontrole (maandag): fouten in datums en contracten die de cijfers en brieven vertekenen ----
const DC_SOORTEN = {
  'nooit-begonnen': ['Uitgeschreven vóór de eerste werkdag', '#c0392b'],
  'contract-omgedraaid': ['Contract: einddatum vóór startdatum', '#c0392b'],
  'contract-verlopen': ['Contract verlopen, medewerker nog actief', '#c0392b'],
  'overlap': ['Contracten overlappen', '#e8824a'],
  'geen-contract': ['Actief zonder contract', '#e8824a'],
  'contract-na-uitdienst': ['Contract loopt door na de uitdienstdatum', '#e8824a'],
  'geen-geboortedatum': ['Geboortedatum ontbreekt', '#2980b9'],
  'geboortedatum-vreemd': ['Geboortedatum klopt niet', '#c0392b'],   // v0.31.4
  'geen-email': ['E-mailadres ontbreekt', '#2980b9'],
  'dossier': ['Ontslagdossier wijkt af van Shiftbase', '#c0392b']   // v0.27.2
};
function controleerData(users, per, med, vandaagIso, grensIso) {
  const medById = {}; (med || []).forEach(m => { medById[String(m.id)] = m; });
  const UIT = new Set((C.SB_UITGESLOTEN_NAMEN || []).map(normNaam));
  const nl = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : s; };
  const zevenTerug = isoDag(plusDagen(new Date(vandaagIso + 'T00:00:00'), -7));
  const uit = [];
  for (const rec of users || []) {
    const u = (rec && rec.User) || rec || {}; const id = String(u.id || '');
    if (u.anonymized === true || u.anonymized === '1' || u.anonymized === 1) continue;
    const naam = ((u.first_name || '') + ' ' + (u.prefix ? u.prefix + ' ' : '') + (u.last_name || '')).replace(/\s+/g, ' ').trim();
    if (!naam || UIT.has(normNaam(naam))) continue;
    const teams = (rec.Team || []).filter(t => !/flex/i.test(String(t.name || '')));
    if (teams.length && teams.every(t => C.SB_FRANCHISE_DEPTS[String(t.department_id || '')] || C.FRANCHISE_NAAM.test(String(t.name || '')))) continue;
    let e = String(u.enddate || '').trim(); if (e === '0000-00-00') e = '';
    const actief = !e || e >= vandaagIso;
    if (!actief && e < grensIso) continue; // lang geleden vertrokken: niet meer interessant
    const m = medById[id], winkel = (m && m.winkelNaam) || (teams[0] ? String(teams[0].name || '').replace(/^SLA\s*/i, '').trim() : '-') || '-';
    if (C.FRANCHISE_NAAM.test(winkel)) continue;
    const cons = per[id] || [], p = (soort, tekst) => uit.push({ naam, winkel, soort, tekst, email: String(u.email || '') });
    if (e && cons.length && e < cons[0].start) p('nooit-begonnen', 'Uit dienst op ' + nl(e) + ', eerste contract start ' + nl(cons[0].start) + '. Is diegene nooit begonnen? Verwijder dan het contract (telt nu niet mee in het verloop).');
    cons.forEach(c => { if (c.eind && c.eind < c.start) p('contract-omgedraaid', 'Contract ' + nl(c.start) + ' → ' + nl(c.eind) + (c.functie ? ' (' + c.functie + ')' : '') + '.'); });
    for (let i = 1; i < cons.length; i++) { const a = cons[i - 1], b = cons[i]; if (a.eind && b.start <= a.eind && !(a.start === b.start && a.eind === b.eind)) p('overlap', 'Contract t/m ' + nl(a.eind) + ' en volgend contract vanaf ' + nl(b.start) + '.'); }
    if (actief && !cons.length) p('geen-contract', 'Actief in Shiftbase maar zonder contract: geen contracttype, functie of einddatum bekend.');
    if (actief && cons.length) { const l = cons[cons.length - 1]; if (l.eind && l.eind < zevenTerug) p('contract-verlopen', 'Laatste contract eindigde ' + nl(l.eind) + ' en er staat geen nieuw contract. Verlengd? Zet het contract in Shiftbase. Vertrokken? Zet de uitdienstdatum.'); }
    if (e && e < vandaagIso && e >= isoDag(plusDagen(new Date(vandaagIso + 'T00:00:00'), -60)) && cons.some(c => c.start <= e && c.eind && c.eind > isoDag(plusDagen(new Date(e + 'T00:00:00'), 31)))) p('contract-na-uitdienst', 'Uit dienst op ' + nl(e) + ', maar het contract loopt nog door tot ' + nl(cons.filter(c => c.start <= e && c.eind > e).map(c => c.eind).sort().pop()) + '.');
    const gbd = String(u.birthdate || u.birth_date || u.date_of_birth || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (actief && (!gbd || gbd[1] === '0000')) p('geen-geboortedatum', 'Nodig voor jeugdloon en de ATW-check.');
    else if (actief && gbd) { const lft = (+vandaagIso.slice(0, 4)) - (+gbd[1]); if (lft < 13 || lft > 80) p('geboortedatum-vreemd', 'Geboortedatum ' + gbd[3] + '-' + gbd[2] + '-' + gbd[1] + ' (' + lft + ' jaar) kan niet kloppen — waarschijnlijk een typfout. Telt nu niet mee voor jeugdloon en ATW.'); }
    if (actief && String(u.email || '').indexOf('@') === -1) p('geen-email', 'Zonder e-mailadres kunnen loonheffing, check-in en brieven niet automatisch.');
  }
  const volg = Object.keys(DC_SOORTEN);
  return uit.sort((a, b) => volg.indexOf(a.soort) - volg.indexOf(b.soort) || a.winkel.localeCompare(b.winkel, 'nl') || a.naam.localeCompare(b.naam, 'nl'));
}
async function datacontrole(droog) {
  const rap = { naam: 'datacontrole', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const vandaag = vandaag0(), grens = new Date(vandaag.getFullYear() - 1, vandaag.getMonth(), vandaag.getDate());
  const [users, per, med] = await Promise.all([SB.sbGet('users'), SB.getContractenPerUser(true), SB.getMedewerkers(true)]);
  const lijst = controleerData(users, per, med, isoDag(vandaag), isoDag(grens));
  // v0.27.2: lopende ontslagdossiers die niet kloppen met Shiftbase (BV, e-mail, onleesbare datums)
  try {
    const ontslag = await S.getOntslag(), ctl = await require('./dossiercontrole').laad(ontslag);
    const winkelVan = {}; (med || []).forEach(m => { winkelVan[normNaam(m.naam)] = m.winkelNaam || '-'; });
    for (const r of ontslag) for (const c of ctl[r.rij] || []) if (c.ernst !== 'blauw') lijst.push({ naam: r.naam, winkel: winkelVan[normNaam(r.naam)] || '-', soort: 'dossier', tekst: c.label + ' — ' + c.tekst, email: r.email || '' });
  } catch (e) { rap.fouten.push('dossiercontrole: ' + e.message); }
  rap.gevonden = lijst; rap.perSoort = {}; lijst.forEach(x => { rap.perSoort[x.soort] = (rap.perSoort[x.soort] || 0) + 1; });
  if (!lijst.length) return rap;
  // v0.31.3: overzichtelijk: eerst een tabel per soort (aantal + wat te doen), dan per soort max. DC_MAX voorbeelden
  const DC_ACTIE = {
    'dossier': 'Corrigeer het ontslagdossier (✎ Gegevens wijzigen) of de gegevens in Shiftbase — anders gaat het niet automatisch naar salaris.',
    'nooit-begonnen': 'Nooit begonnen? Verwijder het contract in Shiftbase.',
    'contract-omgedraaid': 'Einddatum en startdatum van het contract omgedraaid: corrigeer het contract.',
    'contract-verlopen': 'Verlengd? Zet het nieuwe contract in Shiftbase. Vertrokken? Zet de uitdienstdatum.',
    'overlap': 'Twee contracten lopen tegelijk: pas de einddatum van het eerste aan.',
    'geen-contract': 'Voeg het contract toe in Shiftbase.',
    'contract-na-uitdienst': 'Recent uit dienst, maar het contract loopt door: zet de einddatum van het contract op de uitdienstdatum.',
    'geen-geboortedatum': 'Vul de geboortedatum in (nodig voor jeugdloon en arbeidstijden).',
    'geboortedatum-vreemd': 'Corrigeer de geboortedatum in Shiftbase (medewerker → Wijzig).',
    'geen-email': 'Vul het e-mailadres in (nodig voor loonheffing, check-in en brieven).'
  };
  const DC_MAX = 8, volgorde = ['dossier'].concat(Object.keys(DC_SOORTEN).filter(k => k !== 'dossier'));
  for (const [deel, team] of teams(lijst)) {
    const per = {}; deel.forEach(x => { (per[x.soort] = per[x.soort] || []).push(x); });
    const soorten = volgorde.filter(k => per[k]);
    const urgent = ['dossier', 'nooit-begonnen', 'contract-omgedraaid', 'contract-verlopen'].reduce((n, k) => n + (per[k] || []).length, 0);
    const tabel = '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 18px">' + soorten.map(k => '<tr><td style="' + F + 'font-size:13px;padding:7px 10px;border-bottom:1px solid #eee"><span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:' + DC_SOORTEN[k][1] + ';margin-right:8px"></span>' + esc(DC_SOORTEN[k][0]) + '</td><td style="' + F + 'font-size:13px;font-weight:700;padding:7px 10px;border-bottom:1px solid #eee;text-align:right">' + per[k].length + '</td></tr>').join('') + '</table>';
    const blokken = soorten.map(k => {
      const l = per[k], toon = l.slice(0, DC_MAX);
      return '<p style="' + F + 'font-size:13px;font-weight:700;color:' + DC_SOORTEN[k][1] + ';margin:20px 0 4px">' + esc(DC_SOORTEN[k][0]) + ' (' + l.length + ')</p><p style="' + F + 'font-size:12px;color:#666;margin:0 0 8px">' + esc(DC_ACTIE[k] || '') + '</p>'
        + toon.map(x => '<p style="' + F + 'font-size:13px;color:#333d3a;margin:0 0 6px;padding-left:10px;border-left:3px solid ' + DC_SOORTEN[k][1] + '"><strong>' + esc(x.naam) + '</strong> <span style="color:#888078">· ' + esc(x.winkel) + '</span><br><span style="font-size:12px;color:#666">' + esc(x.tekst) + '</span></p>').join('')
        + (l.length > DC_MAX ? '<p style="' + F + 'font-size:12px;color:#888078;margin:4px 0 0">… en nog ' + (l.length - DC_MAX) + '. De volledige lijst staat in het dashboard: Beheer → Signaleringen → Shiftbase-datacontrole → Droogloop.</p>' : '');
    }).join('');
    const plain = 'Hallo,\n\nShiftbase-datacontrole: ' + deel.length + ' punt(en).\n\n' + soorten.map(k => DC_SOORTEN[k][0] + ' (' + per[k].length + ') — ' + (DC_ACTIE[k] || '') + '\n' + per[k].slice(0, DC_MAX).map(x => '- ' + x.naam + ' (' + x.winkel + '): ' + x.tekst).join('\n') + (per[k].length > DC_MAX ? '\n- … en nog ' + (per[k].length - DC_MAX) : '')).join('\n\n') + '\n\n(Automatisch bericht van het SLA HR Dashboard)';
    const intro = '<strong>' + deel.length + ' punt(en)</strong> in Shiftbase of de dossiers kloppen waarschijnlijk niet' + (urgent ? ', waarvan <strong>' + urgent + ' met voorrang</strong> (bovenaan)' : '') + '. Per soort staat erbij wat je moet doen.';
    await mailOfDroog(rap, { team, to: ontvangers('datacontrole'), subject: 'Shiftbase-datacontrole: ' + deel.length + ' punt(en)' + (urgent ? ' · ' + urgent + ' met voorrang' : ''), text: plain,
      html: T.slaWrap(T.slaHead('#e8824a', 'HR &middot; Shiftbase-datacontrole') + '<tr><td style="padding:30px 34px 26px"><p style="' + F + 'font-size:15px;color:#333d3a;margin:0 0 12px">Hallo,</p><p style="' + F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 16px">' + intro + '</p>' + tabel + blokken + '<p style="' + F + 'font-size:11px;color:#aaa;margin:22px 0 0;text-align:center">Maandelijkse datacontrole (1e van de maand) · aangepast in Shiftbase = volgende maand weg</p></td></tr>' + T.slaFoot()),
      kort: { naam: 'HR-team', aantal: deel.length } });
  }
  return rap;
}

// ---- 22. Zomerpiek-alert (maandag, maart t/m juli): waar wordt het in juli/augustus krap? ----
// v0.38.0: zelfde check voor zomer én kerst. Per seizoen: wanneer de alert loopt (alertVan–alertTot, mm-dd) en welke
// weken bekeken worden (periodeVan–periodeTot; tot in het volgende jaar als tot < van, bv. kerst 14-12 t/m 10-01).
function piekSeizoen(vandaag) {
  const md = String(vandaag.getMonth() + 1).padStart(2, '0') + '-' + String(vandaag.getDate()).padStart(2, '0');
  return (C.PIEK_SEIZOENEN || []).find(s => md >= s.alertVan && md <= s.alertTot) || null;
}
function piekWeken(d, jaar, s) {
  const van = jaar + '-' + s.periodeVan, tot = (s.periodeTot < s.periodeVan ? jaar + 1 : jaar) + '-' + s.periodeTot;
  return d.weken.map((w, i) => ({ w, i })).filter(x => x.w.van >= van && x.w.van <= tot);
}
function bepaalZomerpiek(d, jaar, s) {
  s = s || (C.PIEK_SEIZOENEN || [])[0];
  const zomer = piekWeken(d, jaar, s);
  const uit = [];
  for (const rij of d.rijen) {
    if (rij.bezetting < C.VAKANTIE_PIEK_MIN_BEZETTING) continue;
    const weken = [], metVakantie = new Set();
    for (const { w, i } of zomer) {
      const c = rij.cellen[i]; if (!c) continue; (c.namen || []).forEach(n => metVakantie.add(n.replace(/ \(aangevraagd\)$/, '')));
      const vast = c.app / rij.bezetting, tot = (c.app + c.pend) / rij.bezetting;
      if (tot >= C.VAKANTIE_DREMPEL_ORANJE) weken.push({ week: 'wk ' + w.weeknr + ' (' + w.label + ')', app: c.app, pend: c.pend, pct: Math.round(tot * 100), rood: tot >= C.VAKANTIE_DREMPEL_ROOD, alRood: vast >= C.VAKANTIE_DREMPEL_ROOD, namen: c.namen || [] });
    }
    if (weken.length) uit.push({ winkel: rij.naam, bezetting: rij.bezetting, weken, rood: weken.filter(x => x.rood).length, zonderVakantie: Math.max(0, rij.bezetting - metVakantie.size) });
  }
  return uit.sort((a, b) => b.rood - a.rood || b.weken.length - a.weken.length);
}
// Matrix van dit jaar + (als de periode over de jaargrens loopt) de weken van volgend jaar erachter, per winkel samengevoegd
async function piekMatrix(jaar, s) {
  const V = require('./vakantie'), d = await V.getVakantiePlannerData(jaar);
  if (!(s.periodeTot < s.periodeVan)) return d;
  const d2 = await V.getVakantiePlannerData(jaar + 1), laatste = d.weken.length ? d.weken[d.weken.length - 1].van : '';
  const extra = d2.weken.map((w, i) => ({ w, i })).filter(x => x.w.van > laatste && x.w.van <= (jaar + 1) + '-' + s.periodeTot);
  if (!extra.length) return d;
  const r2 = {}; d2.rijen.forEach(r => { r2[r.naam] = r; });
  return Object.assign({}, d, { weken: d.weken.concat(extra.map(x => x.w)), rijen: d.rijen.map(r => Object.assign({}, r, { cellen: r.cellen.concat(extra.map(x => (r2[r.naam] && r2[r.naam].cellen[x.i]) || { app: 0, pend: 0, namen: [] })) })) });
}
async function zomerpiek(droog) {
  const rap = { naam: 'zomerpiek', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const vandaag = vandaag0(), s = piekSeizoen(vandaag);
  if (!s) { rap.buitenSeizoen = true; return rap; }
  const jaar = vandaag.getFullYear(), kop = s.naam + ' ' + jaar + (s.periodeTot < s.periodeVan ? '/' + String(jaar + 1).slice(2) : '');
  rap.seizoen = s.key;
  const lijst = bepaalZomerpiek(await piekMatrix(jaar, s), jaar, s);
  rap.gevonden = lijst;
  if (!lijst.length) return rap;
  const pO = Math.round(C.VAKANTIE_DREMPEL_ORANJE * 100), pR = Math.round(C.VAKANTIE_DREMPEL_ROOD * 100), isZomer = s.key === 'zomer';
  for (const [deel, team] of teams(lijst)) {
    const items = deel.map(x => ({ kleur: x.rood ? '#c0392b' : '#e8824a', titel: x.winkel, sub: 'bezetting ' + x.bezetting + ' · ' + x.weken.length + ' krappe week/weken' + (isZomer && x.zonderVakantie ? ' · ' + x.zonderVakantie + ' mensen nog zonder zomervakantie' : ''),
      html: x.weken.map(w => (w.rood ? '<strong style="color:#c0392b">' : '<strong>') + esc(w.week) + '</strong>: ' + w.pct + '% weg (' + w.app + ' goedgekeurd' + (w.pend ? ' + ' + w.pend + ' aangevraagd' : '') + ')' + (w.namen.length ? ' — ' + esc(w.namen.join(', ')) : '')).join('<br>') }));
    const plain = 'Hallo,\n\n' + kop + ' (' + s.label + '): weken waarin ≥' + pO + '% van de bezetting vakantie heeft (goedgekeurd + aangevraagd):\n' + deel.map(x => '\n' + x.winkel + ' (bezetting ' + x.bezetting + '):\n' + x.weken.map(w => '  - ' + w.week + ': ' + w.pct + '% (' + w.app + ' + ' + w.pend + ' aangevraagd)').join('\n')).join('\n') + '\n\n' + s.advies + '\n\n(Automatisch bericht van het SLA HR Dashboard)';
    await mailOfDroog(rap, { team, to: ontvangers('zomerpiek'), subject: kop + ': ' + deel.filter(x => x.rood).length + ' winkel(s) te krap, ' + deel.length + ' met krappe weken', text: plain,
      html: blokMail('#e8824a', 'HR &middot; ' + esc(kop), 'Vakantie in ' + esc(s.label) + ' tot nu toe (goedgekeurd + aangevraagd, Shiftbase). Oranje = ≥' + pO + '% van de bezetting weg, rood = ≥' + pR + '%:', items, esc(s.advies) + (isZomer ? ' "Nog zonder zomervakantie" = mensen die nog kunnen aanvragen; de druk kan dus nog oplopen.' : ''), 'Wekelijkse ' + s.naam.toLowerCase() + '-check'), kort: { naam: 'HR-team', aantal: deel.length } });
  }
  return rap;
}

// ---- 23. v0.27.4: mail niet aangekomen (elk uur 08–22 u) ----
// Haalt bij Resend de status op van recent verstuurde mails (hr_mails.resend_id) en zet hr_mails.status op
// afgeleverd / bounced / klacht / vertraagd. Nieuwe bounces → mail aan HR (keuken: Jop) + taak in de takenlijst (14 dagen, af te handelen).
const MB_STATUS = { delivered: 'afgeleverd', opened: 'afgeleverd', clicked: 'afgeleverd', bounced: 'bounced', complained: 'klacht' };
const MB_BRON = { loonheffing: 'Loonheffingsuitnodiging', ontslag: 'Ontslag/aanzegging', salaris: 'Documenten naar salaris', sommatie: 'Sommatie', overplaatsing: 'Overplaatsing', brief: 'Brief', korting: 'Loonheffingskorting', checkin: 'Check-in', exit: 'Exit-survey', mto: 'MTO', oproep: 'Oproepaanbod', waarschuwing: 'Waarschuwing', beschikbaarheid: 'Beschikbaarheid' };
async function resendStatus(id) {
  const r = await fetch('https://api.resend.com/emails/' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY } });
  if (r.status === 429) { const e = new Error('rate limit'); e.rate = true; throw e; }
  if (!r.ok) throw new Error('Resend ' + r.status);
  const j = await r.json(); return String(j.last_event || '');
}
async function mailBounces(droog) {
  const rap = { naam: 'mail-bounces', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief(), gecontroleerd: 0, nieuw: [] };
  const db = require('./auth').admin(), nu = Date.now();
  if (!droog && process.env.RESEND_API_KEY) {
    const { data, error } = await db.from('hr_mails').select('id,resend_id,tijdstip,status').in('status', ['verstuurd', 'vertraagd']).not('resend_id', 'is', null)
      .gte('tijdstip', new Date(nu - 7 * 864e5).toISOString()).lte('tijdstip', new Date(nu - 10 * 6e4).toISOString()).order('tijdstip', { ascending: true }).limit(80);
    if (error) rap.fouten.push('hr_mails: ' + error.message);
    for (const m of data || []) {
      if (!m.resend_id) continue;
      let ev; try { ev = await resendStatus(m.resend_id); } catch (e) { if (e.rate) { await new Promise(r => setTimeout(r, 1500)); continue; } rap.fouten.push(e.message); if (rap.fouten.length > 5) break; continue; }
      rap.gecontroleerd++;
      const st = MB_STATUS[ev] || (ev === 'delivery_delayed' ? 'vertraagd' : null);
      if (st && st !== m.status) { await db.from('hr_mails').update({ status: st }).eq('id', m.id); if (st === 'bounced' || st === 'klacht') rap.nieuw.push(m.id); }
      await new Promise(r => setTimeout(r, 550)); // Resend: max 2 verzoeken per seconde
    }
  }
  // gevonden = alle niet-aangekomen mails van de laatste 14 dagen (taak blijft staan tot HR hem afhandelt)
  const { data: fout, error: e2 } = await db.from('hr_mails').select('id,naam,naar,bron,type,onderwerp,tijdstip,status').in('status', ['bounced', 'klacht']).gte('tijdstip', new Date(nu - 14 * 864e5).toISOString()).order('tijdstip', { ascending: false }).limit(200);
  if (e2) { rap.fouten.push('hr_mails: ' + e2.message); return rap; }
  let med = []; try { med = await SB.getMedewerkers(false); } catch (e) { /* zonder winkel */ }
  const perEm = {}, perNaam = {}; med.forEach(m => { if (m.email) perEm[String(m.email).toLowerCase()] = m; perNaam[normNaam(m.naam)] = m; });
  const tijdNL = t => new Date(t).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  rap.gevonden = (fout || []).map(m => { const w = perEm[String(m.naar || '').toLowerCase()] || perNaam[normNaam(m.naam)] || {};
    return { id: m.id, naam: m.naam || m.naar, email: m.naar, winkel: w.winkelNaam || '', bron: m.bron, soort: MB_BRON[m.bron] || m.bron, type: m.type, onderwerp: m.onderwerp || '', verstuurd: tijdNL(m.tijdstip), status: m.status, nieuw: rap.nieuw.includes(m.id) }; });
  const nieuw = rap.gevonden.filter(x => x.nieuw); if (!nieuw.length) return rap;
  for (const [deel, team] of teams(nieuw)) {
    const items = deel.map(x => ({ kleur: '#c0392b', titel: x.naam, sub: x.soort + ' · ' + x.verstuurd + (x.winkel ? ' · ' + x.winkel : ''), html: (x.status === 'klacht' ? 'Gemarkeerd als <strong>spam</strong> door de ontvanger.' : '<strong>Niet afgeleverd</strong> op ' + esc(x.email) + ' (adres bestaat niet of mailbox weigert).') + (x.onderwerp ? '<br><span style="color:#888">' + esc(x.onderwerp) + '</span>' : '') }));
    const plain = 'Hallo,\n\nDeze mail(s) zijn niet aangekomen:\n' + deel.map(x => '- ' + x.naam + ' <' + x.email + '> — ' + x.soort + ', verstuurd ' + x.verstuurd + (x.status === 'klacht' ? ' (als spam gemarkeerd)' : ' (niet afgeleverd)')).join('\n') + '\n\nControleer het e-mailadres (Shiftbase en het dossier) en verstuur opnieuw.\n\n(Automatisch bericht van het SLA HR Dashboard)';
    await mailOfDroog(rap, { team, to: ontvangers('mail-bounces'), subject: 'Mail niet aangekomen: ' + deel.map(x => x.naam).slice(0, 3).join(', ') + (deel.length > 3 ? ' +' + (deel.length - 3) : ''), text: plain,
      html: blokMail('#c0392b', 'HR &middot; Mail niet aangekomen', 'Deze mail(s) uit het HR-dashboard zijn niet aangekomen. De medewerker weet dus van niets — en een brief telt juridisch pas als hij is ontvangen:', items, 'Controleer het e-mailadres in Shiftbase en in het dossier (✎ Gegevens wijzigen), en verstuur de mail opnieuw. Bel bij twijfel even of vraag het de store manager.', 'Controle elk uur'), kort: { naam: 'HR-team', aantal: deel.length } });
  }
  return rap;
}

// ---- 24. v0.28.0: winkelmail aan de store managers (maandag) — inhoud in _lib/winkelmail.js ----
async function winkelmail(droog) {
  const rap = { naam: 'winkelmail', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const WM = require('./winkelmail'), inst = await WM.instelling();
  if (!inst.aan) { rap.gepauzeerd = true; return rap; }
  const r = await WM.verstuurAlles({ droog: rap.droog });
  rap.proef = r.proef; rap.verstuurd = r.verstuurd; rap.overgeslagen = r.overgeslagen; rap.fouten = r.fouten;
  rap.gevonden = r.verstuurd.map(x => ({ naam: x.winkel, winkel: x.winkel, to: x.to }));
  return rap;
}

// ---- 25. v0.32.0: HR-overzicht — alle interne meldingen sinds het vorige overzicht in één mail (v0.32.3: maandag 09:00) ----
const DAG_LABEL = { 'contractketen': 'Contracten', 'verlengingen': 'Verlengingen', 'aanzegtermijnen': 'Aanzegtermijnen', 'verzuim': 'Verzuim', 'jeugd': 'Jeugd (ATW / jeugdloon)', 'oproepaanbod': 'Oproepaanbod', 'stille-afwezigen': 'Stille afwezigen', 'weekend-beschikbaarheid': 'Weekendbeschikbaarheid', 'vakantiepieken': 'Vakantiepieken', 'datacontrole': 'Shiftbase-datacontrole', 'jubilea': 'Jubilea', 'zomerpiek': 'Vakantiepiek (zomer/kerst)', 'salaris': 'Naar salaris', 'nieuwe-medewerkers': 'Nieuwe medewerkers', 'bewaartermijnen': 'Bewaartermijnen (AVG)', 'data-hygiene': 'Shiftbase aanvullen', 'mto': 'MTO', 'checkin': 'Check-in', 'lh-model': 'Model loonheffingen' };
function tekstNaarHtml(t) {
  const regels = String(t || '').split('\n').map(r => r.trimEnd()).filter(r => r && !/^Hallo,?$/i.test(r) && !/^\(Automatisch bericht/i.test(r));
  let h = '', inLijst = false;
  for (const r of regels) {
    const li = r.match(/^\s*[-•]\s+(.*)$/);
    if (li) { if (!inLijst) { h += '<ul style="' + F + 'font-size:13px;color:#333d3a;margin:4px 0 10px;padding-left:18px">'; inLijst = true; } h += '<li style="margin:2px 0">' + esc(li[1]) + '</li>'; }
    else { if (inLijst) { h += '</ul>'; inLijst = false; } h += '<p style="' + F + 'font-size:13px;color:#555;margin:6px 0">' + esc(r) + '</p>'; }
  }
  return h + (inLijst ? '</ul>' : '');
}
const GEBEURTENIS = new Set(['salaris', 'nieuwe-medewerkers', 'checkin', 'mto']);
async function dagoverzicht(droog) {
  const rap = { naam: 'dagoverzicht', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  if (!(await bundelAan())) { rap.gepauzeerd = true; return rap; }
  const db = admin();
  const { data: vorige } = await db.from('hr_signaleringen').select('tijdstip').eq('check', 'dagoverzicht').eq('droog', false).order('tijdstip', { ascending: false }).limit(1);
  const vanaf = (vorige && vorige[0] && vorige[0].tijdstip) || new Date(Date.now() - 8 * 864e5).toISOString(); // v0.32.3: wekelijks (maandag) → max. 8 dagen terug
  const { data, error } = await db.from('hr_signaleringen').select('check,tijdstip,bundel:details->bundel').eq('droog', false).gt('tijdstip', vanaf).order('tijdstip', { ascending: true }).limit(1000);
  if (error) { rap.fouten.push('hr_signaleringen: ' + error.message); return rap; }
  const groepen = {};
  for (const r of data || []) for (const b of (Array.isArray(r.bundel) ? r.bundel : [])) {
    const to = (Array.isArray(b.to) ? b.to : String(b.to || '').split(',')).map(s => String(s).trim()).filter(Boolean).sort();
    const k = to.join(','), g = (groepen[k] = groepen[k] || { to, items: [] }), it = { check: r.check, tijd: r.tijdstip, subject: b.subject, text: b.text };
    // v0.32.3: momentopnames (contracten, verzuim, pieken …) alleen de laatste stand; gebeurtenissen (salaris, nieuwe medewerkers) allemaal
    const oud = GEBEURTENIS.has(r.check) ? -1 : g.items.findIndex(x => x.check === r.check);
    if (oud > -1) g.items.splice(oud, 1); g.items.push(it);
  }
  for (const k of Object.keys(groepen)) {
    const g = groepen[k], items = g.items; rap.gevonden.push({ naam: k, aantal: items.length });
    const m = maakDagMail(items, k, g.to);
    await mailOfDroog(rap, { to: g.to, subject: m.subject, text: m.plain, html: m.html, kort: { naam: 'dagoverzicht', aantal: items.length } });
  }
  return rap;
}
function maakDagMail(items, k, to, test) {
  const dagNL = new Date().toLocaleDateString('nl-NL', { timeZone: 'Europe/Amsterdam', weekday: 'short', day: '2-digit', month: '2-digit' });
  {
    const g = { to };
    const site = require('./uploads').site();
    const inhoud = items.map(it => '<h3 style="' + F + 'font-size:15px;color:#333d3a;margin:22px 0 4px;padding-top:12px;border-top:1px solid #eee">' + esc(DAG_LABEL[it.check] || it.check) + '</h3><p style="' + F + 'font-size:12px;color:#888078;margin:0 0 6px">' + esc(it.subject) + '</p>' + tekstNaarHtml(it.text)).join('');
    const lijst = '<ul style="' + F + 'font-size:13px;color:#333d3a;margin:0 0 6px;padding-left:18px">' + items.map(it => '<li>' + esc(it.subject) + '</li>').join('') + '</ul>';
    const html = T.slaWrap(T.slaHead('#333d3a', 'HR &middot; Weekoverzicht ' + esc(dagNL)) + '<tr><td style="padding:30px 34px 26px"><p style="' + F + 'font-size:15px;color:#333d3a;margin:0 0 10px">Hallo,</p><p style="' + F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 10px">Alle automatische HR-meldingen van de afgelopen week, in één mail (' + items.length + '):</p>' + lijst
      + '<p style="margin:14px 0 4px"><a href="' + esc(site) + '" style="display:inline-block;padding:9px 18px;background:#009f4b;color:#fff;border-radius:6px;text-decoration:none;font-weight:700;' + F + 'font-size:13px">Open de takenlijst</a></p>' + inhoud
      + '<p style="' + F + 'font-size:11px;color:#aaa;margin:22px 0 0;text-align:center">HR-weekoverzicht (maandag 09:00) · alles staat ook als taak in het dashboard</p></td></tr>' + T.slaFoot());
    const plain = 'Hallo,\n\nHR-weekoverzicht (' + items.length + ' melding(en)):\n\n' + items.map(it => '== ' + (DAG_LABEL[it.check] || it.check) + ' — ' + it.subject + '\n' + String(it.text || '').replace(/^Hallo,?\s*/i, '')).join('\n\n') + '\n\n' + site;
    const subject = (test ? '[TEST] ' : '') + (k.indexOf(String(C.KEUKEN_EMAIL || '~')) > -1 && g.to.length === 1 ? 'Keuken · ' : '') + 'HR-weekoverzicht ' + dagNL + ': ' + items.length + ' melding(en)';
    return { subject, plain, html };
  }
}
// v0.32.1: testversie — bundelt de voorbeelden uit droogloop-runs van het afgelopen uur (Signaleringen → Droogloop) en stuurt alleen naar `naar`
async function dagoverzichtTest(naar) {
  try { await require('./ontvangers').laad(); } catch (e) { /* standaard */ }
  const { data, error } = await admin().from('hr_signaleringen').select('check,tijdstip,voorbeeld:details->voorbeeld').eq('droog', true).gt('tijdstip', new Date(Date.now() - 2 * 36e5).toISOString()).order('tijdstip', { ascending: false }).limit(300);
  if (error) throw new Error('hr_signaleringen: ' + error.message);
  const gezien = new Set(), items = [];
  for (const r of data || []) {
    if (gezien.has(r.check) || !Array.isArray(r.voorbeeld) || !r.voorbeeld.length) continue; gezien.add(r.check);
    for (const b of r.voorbeeld) { const to = (Array.isArray(b.to) ? b.to : [b.to]).join(','); if (C.KEUKEN_EMAIL && to === String(C.KEUKEN_EMAIL)) continue; items.push({ check: r.check, tijd: r.tijdstip, subject: b.subject, text: b.text }); }
  }
  if (!items.length) return { bericht: 'Geen voorbeelden gevonden: draai eerst bij Signaleringen een paar checks als Droogloop (bijv. contracten, verzuim, datacontrole, jubilea) en probeer het dan opnieuw.' };
  items.sort((a, b) => a.tijd < b.tijd ? -1 : 1);
  const m = maakDagMail(items, '', [naar], true);
  await M.verstuur({ to: naar, subject: m.subject, text: m.plain, html: m.html, tags: [{ name: 'bron', value: 'signalering' }, { name: 'type', value: 'dagoverzicht-test' }] });
  return { bericht: 'Test-weekoverzicht met ' + items.length + ' onderwerp(en) verstuurd naar ' + naar + '.' };
}

// ---- Loonronde (v0.56.0): herinnering aan de aanlevermomenten richting salaris (6e uurloners, 18e vastloners/uitdienst) ----
// Geen mail: open stappen verschijnen als taak op het Overzicht tot ze in tab Loonadministratie zijn afgevinkt.
async function loonronde(droog) {
  const rap = { naam: 'loonronde', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  try { rap.gevonden = await require('./loonronde').openStappen(vandaag0()); }
  catch (e) { rap.fouten.push('loonronde: ' + e.message); }
  return rap;
}

// ---- Personeelsnummer ontbreekt in Shiftbase (dagelijks, geen mail: taken op het Overzicht) ----
async function personeelsnr(droog) {
  const rap = { naam: 'personeelsnr', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const med = await SB.getMedewerkers(false);
  rap.gevonden = require('./personeelsnr').zonderNummer(med, vandaag0());
  // Geen enkel nummer bekend = veldnaam niet herkend (of nooit gebruikt): dan geen 40 taken maar één waarschuwing
  if (med.length && !med.some(m => m.pnr)) { rap.gevonden = []; rap.fouten.push('Geen enkel personeelsnummer gevonden in Shiftbase: het veld wordt niet herkend. Zie de waarschuwing bij Loonadministratie.'); }
  return rap;
}

// ---- v0.65.0: herinneringen voor de onboarding-wizard (dag 3, 7 en 14 na de uitnodiging) ----
async function wizardHerinneringen(droog) {
  const rap = { naam: 'wizard-herinneringen', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const N = require('./nieuwemw'), SS = require('./sheets'), { SHEETS: SH } = require('./config');
  let rijen = []; try { rijen = await N.synchroniseer(await N.lijst(false)); } catch (e) { rap.fouten.push('lijst: ' + e.message); return rap; }
  for (const k of N.herinneringKandidaten(rijen, new Date())) {
    if (!k.nu) continue;
    const r = k.r, naam = N.naamVan(r), open = N.openStappen(r.voortgang || {});
    rap.gevonden.push({ naam, email: r.email, herinnering: k.n + 1, open });
    const m = N.herinneringMail(r, N.wizardLink(r), open);
    await mailOfDroog(rap, { to: r.email, subject: m.subject, text: m.text, html: m.html, kort: { naam, email: r.email, taal: r.taal } }, async () => {
      await N.bijwerken(r.id, { laatste_herinnering: new Date().toISOString(), aantal_herinneringen: (r.aantal_herinneringen || 0) + 1 });
      if (r.loonheffing_rij) { try { const id = SH.loonheffing.id, t = parseInt(await SS.leesCel(id, null, r.loonheffing_rij, 9), 10) || 0; await SS.zetCel(id, null, r.loonheffing_rij, 8, stempel()); await SS.zetCel(id, null, r.loonheffing_rij, 9, String(t + 1)); } catch (e) { console.warn('wizard-herinnering loonrij:', e.message); } }
    });
  }
  return rap;
}

const CHECKS = { 'wizard-herinneringen': wizardHerinneringen, 'personeelsnr': personeelsnr, 'loonronde': loonronde, 'teken-herinneringen': tekenHerinneringen, 'dagoverzicht': dagoverzicht, 'winkelmail': winkelmail, 'mail-bounces': mailBounces, 'jubilea': jubilea, 'datacontrole': datacontrole, 'zomerpiek': zomerpiek, 'sync-formulieren': syncFormulieren, 'loonheffing-herinneringen': loonHerinneringen, 'ontslag-herinneringen': ontslagHerinneringen, 'nieuwe-medewerkers': nieuweMedewerkers, 'aanzegtermijnen': aanzegtermijnen, 'stille-afwezigen': stilleAfwezigen, 'weekend-beschikbaarheid': weekendBeschikbaarheid, 'korting-herinneringen': kortingHerinneringen, 'vakantiepieken': vakantiepieken, 'bewaartermijnen': bewaartermijnen, 'data-hygiene': dataHygiene, 'contractketen': contractketen, 'verzuim': verzuim, 'jeugd': jeugd, 'oproepaanbod': oproepaanbod, 'checkin': checkin, 'maandrapport': maandrapport, 'weekagenda': weekagenda, 'verlengingen': verlengingen, 'exit-survey': exitSurvey, 'salaris': salaris, 'mto': mto, 'lh-model': lhModel };

// Eén check draaien + loggen in hr_signaleringen (migratie 0004). Faalt nooit hard op het loggen.
// ---- Automatisch naar salaris (maandag + donderdag) ----
// Alles wat klaar is maar nog niet naar de salarisadministratie is gestuurd, gaat in één run weg — precies zoals de
// knop "→ Salaris" (één mail per dossier, documenten als bijlage). Alleen als de schakelaar 'salaris_auto' aan staat.
//   loonheffing:   loonheffingsverklaring geüpload (indiensttredingsformulier gaat mee als het er is)
//   ontslag:       ondertekende ontslagbevestiging/aanzegging geüpload (niet-ondertekend loopt via 'bevestiging uitdiensttreding')
//   korting:       formulier loonheffingskorting geüpload
//   overplaatsing: brief verstuurd; ondertekend document gaat mee als het er is (ondertekenen is niet verplicht)
// Oude Google-Drive-uploads kunnen niet automatisch mee: die komen in het overzicht aan HR.
async function salaris(droog) {
  const rap = { naam: 'salaris', gevonden: [], verstuurd: [], fouten: [], handmatig: [], droog: !!droog || !actief() };
  if ((await require('./instellingen').lees('salaris_auto', false)) !== true) { rap.gepauzeerd = true; return rap; }
  const SAL = require('./salaris'), U = require('./uploads');
  const medW = {}; try { (await SB.getMedewerkers()).forEach(m => { medW[normNaam(m.naam)] = m.winkelNaam; }); } catch (e) { /* zonder winkel gaat alles naar HR */ }
  // Veiligheidsgrens: alleen dossiers van de laatste SALARIS_AUTO_DAGEN (verzenddatum), en niet al door Mahdia als verwerkt
  // aangevinkt — zo gaan oude dossiers van vóór het stempel (Apps Script-tijd) niet alsnog dubbel naar salaris.
  const vanaf = C.SALARIS_AUTO_VANAF ? new Date(C.SALARIS_AUTO_VANAF + 'T00:00:00') : null;
  let grens = plusDagen(vandaag0(), -(C.SALARIS_AUTO_DAGEN || 60));
  if (vanaf && vanaf > grens) grens = vanaf; // niet verder terug dan SALARIS_AUTO_VANAF (01-10-2026)
  const recent = r => { const d = parseNLDatum(r.verzenddatum); return !!d && d >= grens && r.mahdia !== 'Ja'; };
  const klaar = {
    loonheffing: r => recent(r) && !r.salaris && !!r.docUrl,
    ontslag: r => recent(r) && !r.salaris && r.ondertekend === 'Ja' && !!r.docUrl,
    korting: r => recent(r) && !r.salaris && !!r.docUrl,
    overplaatsing: r => recent(r) && !r.salaris && String(r.status || '').indexOf('Verstuurd') === 0
  };
  // v0.25.6: al naar salaris gestuurd (stempel staat) maar vinkje nog uit -> alsnog aanvinken
  if (!rap.droog) for (const type of ['loonheffing', 'ontslag']) {
    try { for (const r of (await SAL.lijstVan(type)).filter(r => r.salaris && r.mahdia !== 'Ja')) { await SAL.vinkVerwerkt(type, r.rij); (rap.bijgewerkt = rap.bijgewerkt || []).push(r.naam); } }
    catch (e) { rap.fouten.push('vinkjes ' + type + ': ' + e.message); }
  }
  // v0.48.2: niet stil overslaan — 'Ontvangen' staat aan, maar de loonheffingsverklaring zelf ontbreekt
  try { for (const r of (await SAL.lijstVan('loonheffing')).filter(r => recent(r) && !r.salaris && r.ontvangen === 'Ja' && !r.docUrl)) rap.handmatig.push({ type: 'loonheffing', naam: r.naam, rij: r.rij, winkel: medW[normNaam(r.naam)] || '', reden: 'loonheffingsverklaring ontbreekt (alleen het indiensttredingsformulier is binnen)' }); }
  catch (e) { rap.fouten.push('loonheffing zonder verklaring: ' + e.message); }
  for (const type of Object.keys(klaar)) {
    let lijst = [];
    try { lijst = (await SAL.lijstVan(type)).filter(klaar[type]); } catch (e) { rap.fouten.push(type + ': ' + e.message); continue; }
    // v0.27.5: ontslagdossiers die niet kloppen met Shiftbase niet automatisch versturen
    if (type === 'loonheffing' && lijst.length) { try { await require('./indienstcontrole').controleer(lijst); } catch (e) { rap.fouten.push('indienstcontrole: ' + e.message); } } // v0.35.2
    let ctl = {}; if (type === 'ontslag' && lijst.length) { try { ctl = await require('./dossiercontrole').laad(lijst); } catch (e) { rap.fouten.push('dossiercontrole: ' + e.message); } }
    for (const r of lijst) {
      const item = { type, naam: r.naam, rij: r.rij, winkel: medW[normNaam(r.naam)] || '' };
      const blok = (ctl[r.rij] || []).filter(c => c.ernst !== 'blauw');
      if (blok.length) { rap.handmatig.push(Object.assign({ reden: 'dossiercontrole: ' + blok.map(c => c.label + ' (' + c.tekst + ')').join('; ') }, item)); continue; }
      if (type === 'loonheffing' && require('./indienstcontrole').blokkeert(r).length) { rap.handmatig.push(Object.assign({ reden: 'controle indiensttredingsformulier: ' + require('./indienstcontrole').blokkeert(r).map(c => c.label).join('; ') }, item)); continue; } // v0.35.2
      if (type === 'loonheffing' && !r.docUrl2) { rap.handmatig.push(Object.assign({ reden: 'indiensttredingsformulier ontbreekt (alleen de loonheffingsverklaring is binnen)' }, item)); continue; } // v0.38.2
      if (type === 'loonheffing' && r.indienstRetour) { rap.handmatig.push(Object.assign({ reden: 'indiensttredingsformulier retour gestuurd: ' + r.indienstRetour.reden }, item)); continue; } // v0.35.1
      const oud = [r.docUrl, r.docUrl2].filter(u => u && !U.isRef(u));
      if (oud.length) { rap.handmatig.push(Object.assign({ reden: 'document staat nog in Google Drive (oud formulier)' }, item)); continue; }
      rap.gevonden.push(item);
      if (rap.droog) { rap.verstuurd.push(Object.assign({ droog: true }, item)); continue; }
      try {
        const uit = await SAL.stuur(type, r, 'signalering', { zonderDocument: true });
        if (uit && uit.success === false) rap.handmatig.push(Object.assign({ reden: uit.bericht || 'niet verstuurd' }, item));
        else rap.verstuurd.push(Object.assign({ resendId: uit && uit.resendId }, item));
      } catch (e) {
        // v0.48.3: leeg document (0 bytes) is geen storing maar handwerk: verwijderen en om een nieuw document vragen
        if (e.leeg) rap.handmatig.push(Object.assign({ reden: 'document is leeg (0 bytes): klik op het document in Lopende dossiers om het te verwijderen, daarna lopen de herinneringen weer' }, item));
        else rap.fouten.push(type + ' ' + r.naam + ': ' + e.message);
      }
    }
  }
  // Kort overzicht aan HR (alleen als er iets is gebeurd of handmatig moet)
  for (const team of alleTeams()) {
  const V = rap.verstuurd.filter(x => !!team === isKeuken(x)), H = rap.handmatig.filter(x => !!team === isKeuken(x)), Fo = team ? [] : rap.fouten;
  if (!rap.droog && (V.length || H.length || Fo.length)) {
    const lbl = { loonheffing: 'Loonheffing/indiensttreding', ontslag: 'Ontslag/aanzegging (ondertekend)', korting: 'Loonheffingskorting', overplaatsing: 'Overplaatsing' };
    const regel = x => '- ' + (lbl[x.type] || x.type) + ': ' + x.naam + (x.reden ? ' — ' + x.reden : '');
    const plain = 'Hallo,\n\nAutomatisch naar de salarisadministratie (' + C.SALARIS_EMAIL + ') gestuurd:\n' + (V.length ? V.map(regel).join('\n') : '- niets') + '\n\n'
      + (H.length ? 'Kon niet automatisch — graag handmatig via de knop "→ Salaris":\n' + H.map(regel).join('\n') + '\n\n' : '')
      + (Fo.length ? 'Fouten:\n' + Fo.map(f => '- ' + f).join('\n') + '\n\n' : '') + '(Automatisch bericht van het SLA HR Dashboard, maandag en donderdag)';
    const html = T.slaWrap(T.slaHead('#2b6cb0', 'HR &middot; Naar salaris') + '<tr><td style="padding:32px 36px 28px"><pre style="' + F + 'font-size:13px;color:#333d3a;white-space:pre-wrap;margin:0">' + esc(plain) + '</pre></td></tr>' + T.slaFoot());
    const ondSal = (team ? team.prefix : '') + 'Naar salaris: ' + V.length + ' dossier(s) verstuurd' + (H.length ? ', ' + H.length + ' handmatig' : '');
    if (await bundel(rap, { to: team ? team.to : ontvangers('salaris'), subject: ondSal, text: plain })) continue;   // v0.32.0
    try { await M.verstuur({ to: team ? team.to : ontvangers('salaris'), subject: ondSal, text: plain, html, tags: [{ name: 'bron', value: 'signalering' }, { name: 'type', value: 'salaris' }] }); }
    catch (e) { rap.fouten.push('HR-overzicht: ' + e.message); }
  }
  }
  return rap;
}

// ---- Exit-survey na de laatste werkdag ----
// Iedereen uit Ontslag & aanzegging (ook gearchiveerd) van wie de einddatum gisteren was — of tot EXIT_AUTO_INHAAL_DAGEN
// terug, zodat een gemiste dag wordt ingehaald — krijgt automatisch de exit-survey, tenzij hij al is uitgenodigd of al
// heeft ingevuld. Alleen als de survey aan staat (Uitstroom → Exit-surveys). In de brief/mail stond al de aankondiging.
async function exitSurvey(droog) {
  const rap = { naam: 'exit-survey', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const X = require('./exit');
  if (!(await X.actief())) { rap.gepauzeerd = true; return rap; }
  const vandaag = vandaag0(), van = isoDag(plusDagen(vandaag, -(C.EXIT_AUTO_INHAAL_DAGEN || 7))), tot = isoDag(plusDagen(vandaag, -1));
  const db = admin();
  const [rijen, { data: exitMails }, { data: ingevuld }, { data: ontslagMails }] = await Promise.all([
    S.getOntslag(true),
    db.from('hr_mails').select('naam,naar').eq('bron', 'exit'),
    db.from('hr_exit').select('naam,email'),
    db.from('hr_mails').select('naam,type,taal,onderwerp,tijdstip').eq('bron', 'ontslag').order('tijdstip', { ascending: false }).limit(2000)
  ]);
  const al = new Set();
  // v0.43.2: 'al uitgenodigd / al ingevuld' op naam (of e-mail + naam). Alleen op e-mail sloeg iemand over als er eerder
  // een test- of handmatige uitnodiging naar hetzelfde adres ging onder een andere naam (bijv. een HR-collega die zelf testte).
  (exitMails || []).forEach(m => { if (m.naam) al.add('n:' + normNaam(m.naam)); else if (m.naar) al.add('e:' + String(m.naar).toLowerCase()); });
  (ingevuld || []).forEach(m => { if (m.naam) al.add('n:' + normNaam(m.naam)); else if (m.email) al.add('e:' + String(m.email).toLowerCase()); });
  const brief = {}; // laatste (niet-herinnering) ontslagmail per naam → taal + soort
  (ontslagMails || []).forEach(m => { const k = normNaam(m.naam); if (k && !brief[k] && !/herinnering/.test(String(m.type || ''))) brief[k] = m; });
  for (const r of rijen) {
    const d = parseNLDatum(r.einddatum); if (!d) continue;
    const iso = isoDag(d); if (iso < van || iso > tot) continue;
    const email = String(r.email || '').trim().toLowerCase(), nn = normNaam(r.naam);
    if (!email || email.indexOf('@') === -1) { rap.fouten.push(r.naam + ': geen e-mailadres'); continue; }
    if (al.has('n:' + nn) || al.has('e:' + email)) continue;
    al.add('n:' + nn);
    const b = brief[nn] || {}, isEN = String(b.taal || '').toUpperCase() === 'EN', t = String(b.type || r.type || '');
    const soort = /^aanzegging/.test(t) ? 'aanzegging' : /^proeftijd/.test(t) ? (/opzegging|resignation/i.test(b.onderwerp || '') ? 'proeftijd-wn' : 'proeftijd-wg') : 'ontslag';
    const link = X.exitLink(r.naam, isEN ? 'EN' : 'NL', soort);
    const subject = isEN ? 'Thank you for your time at SLA! How was it?' : 'Bedankt voor je tijd bij SLA! Hoe was het?';
    const text = T.exitUitnodigingPlain(r.naam, isEN).split('{{EXITLINK}}').join(link), html = T.exitUitnodigingHtml(r.naam, isEN).split('{{EXITLINK}}').join(link);
    const item = { naam: r.naam, email, einddatum: r.einddatum, taal: isEN ? 'EN' : 'NL', soort };
    rap.gevonden.push(item);
    if (rap.droog) { rap.verstuurd.push(Object.assign({ droog: true }, item)); continue; }
    try {
      const id = await M.verstuur({ to: email, subject, text, html, tags: [{ name: 'bron', value: 'exit' }, { name: 'type', value: 'automatisch' }] });
      await M.logMail({ door: 'signalering', bron: 'exit', type: 'uitnodiging-auto', naar: email, naam: r.naam, onderwerp: subject, taal: item.taal, rij: 0, resend_id: id });
      rap.verstuurd.push(Object.assign({ resendId: id }, item));
    } catch (e) { rap.fouten.push(r.naam + ': ' + e.message); }
  }
  return rap;
}

// ---- v0.44.0: nieuwe versie van het model opgaaf gegevens voor de loonheffingen (maandag) ----
// Kijkt op de modelpagina van de Belastingdienst welk PDF-bestand er staat (versiecode zit in de bestandsnaam).
// Mail aan HR één keer per nieuwe versie; ook als de controle 3 weken op rij niet lukt (pagina veranderd?).
async function lhModel(droog) {
  const rap = { naam: 'lh-model', gevonden: [], verstuurd: [], fouten: [], droog: !!droog || !actief() };
  const L = require('./lhformulier'), r = await L.controleerModel({ door: 'automatisch' });
  const st = F + 'font-size:14px;color:#333d3a;line-height:1.7', site = require('./uploads').site();
  if (r.status === 'fout') {
    rap.fouten.push('modelcontrole: ' + r.fout);
    if (r.foutTeller >= 3 && !r.foutGemeld) await mailOfDroog(rap, { to: ontvangers('lhModel'), subject: 'Controle model loonheffingen werkt niet meer', text: 'De wekelijkse controle op een nieuwe versie van het model opgaaf gegevens voor de loonheffingen lukt al ' + r.foutTeller + ' weken niet: ' + r.fout + '\n\nKijk zelf even op ' + C.LB_FORMULIER_NL + ' en laat de controle nakijken.',
      html: T.slaWrap(T.slaHead('#c0392b', 'HR &middot; Modelcontrole loonheffingen') + '<tr><td style="padding:32px 36px 28px"><p style="' + st + ';margin:0 0 12px">De wekelijkse controle op een nieuwe versie van het <strong>model opgaaf gegevens voor de loonheffingen</strong> lukt al ' + r.foutTeller + ' weken niet:</p><p style="' + st + ';margin:0 0 12px;color:#8a1c12">' + esc(r.fout) + '</p><p style="' + st + ';margin:0">Kijk zelf even op <a href="' + C.LB_FORMULIER_NL + '" style="color:#009f4b">de modelpagina van de Belastingdienst</a> en laat de controle nakijken.</p></td></tr>' + T.slaFoot()),
      kort: { naam: 'HR-team', aantal: 1 } }, () => L.markeer({ foutGemeld: true }));
    return rap;
  }
  if (r.status !== 'nieuw') return rap;
  rap.gevonden.push({ naam: 'Nieuw model', code: r.gevonden.code, bestand: r.gevonden.bestand });
  if (r.gemeld === r.gevonden.bestand) return rap; // al gemeld
  const regels = ['Ons formulier is gebaseerd op: ' + r.huidig.code, 'Nu op de site van de Belastingdienst: ' + r.gevonden.code + (r.gevonden.gewijzigd ? ' (pagina bijgewerkt ' + r.gevonden.gewijzigd.split('-').reverse().join('-') + ')' : '')];
  await mailOfDroog(rap, { to: ontvangers('lhModel'), subject: 'Nieuwe versie model loonheffingen: ' + r.gevonden.code,
    text: 'Hoi,\n\nDe Belastingdienst heeft een nieuwe versie van het model opgaaf gegevens voor de loonheffingen gepubliceerd.\n\n' + regels.join('\n') + '\n\nWat te doen:\n1. Open het nieuwe model: ' + r.gevonden.url + '\n2. Vergelijk de vragen met ons digitale formulier (' + site + '/loonheffing.html).\n3. Zelfde vragen? Klik in het dashboard bij Loonheffing op "Nieuwe versie overnemen". Andere vragen? Laat het formulier aanpassen.\n\nAl getekende verklaringen blijven geldig; niemand hoeft opnieuw te tekenen.',
    html: T.slaWrap(T.slaHead('#f5a623', 'HR &middot; Nieuw model loonheffingen') + '<tr><td style="padding:32px 36px 28px"><p style="' + st + ';font-size:15px;margin:0 0 14px">Hoi,</p><p style="' + st + ';margin:0 0 12px">De Belastingdienst heeft een nieuwe versie van het <strong>model opgaaf gegevens voor de loonheffingen</strong> gepubliceerd.</p><ul style="' + st + ';margin:0 0 16px;padding-left:18px">' + regels.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'
      + '<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:14px"><tr><td style="padding:12px 16px;background:#fff8e6;border-radius:8px;border-left:4px solid #f5a623;' + st + '"><strong>Wat te doen</strong><br>1. Open <a href="' + esc(r.gevonden.url) + '" style="color:#009f4b">het nieuwe model</a>.<br>2. Vergelijk de vragen met <a href="' + site + '/loonheffing.html" style="color:#009f4b">ons digitale formulier</a>.<br>3. Zelfde vragen? Klik in het dashboard bij <strong>Loonheffing</strong> op <strong>Nieuwe versie overnemen</strong>. Andere vragen? Laat het formulier aanpassen.</td></tr></table>'
      + '<p style="' + F + 'font-size:12px;color:#888078;margin:0">Al getekende verklaringen blijven geldig; niemand hoeft opnieuw te tekenen.</p></td></tr>' + T.slaFoot()),
    kort: { naam: 'HR-team', aantal: 1 } }, () => L.markeer({ gemeld: r.gevonden.bestand }));
  return rap;
}

async function draai(naam, droog, bron) {
  const fn = CHECKS[naam]; if (!fn) throw new Error('Onbekende check: ' + naam);
  try { await require('./ontvangers').laad(); } catch (e) { console.warn('ontvangers laden:', e.message); } // v0.37.0
  const start = Date.now();
  let rap;
  try { rap = await fn(droog); }
  catch (e) { rap = { naam, gevonden: [], verstuurd: [], fouten: ['check mislukt: ' + e.message], droog: !!droog || !actief() }; }
  rap.actief = actief(); rap.duurMs = Date.now() - start; rap.bron = bron || 'schedule'; rap.tijd = stempel();
  try { await admin().from('hr_signaleringen').insert({ check: naam, bron: rap.bron, droog: rap.droog, gevonden: rap.gevonden.length, verstuurd: rap.verstuurd.length, fouten: rap.fouten.length, details: rap }); }
  catch (e) { console.warn('hr_signaleringen log mislukt:', e.message); }
  return rap;
}

module.exports = { wizardHerinneringen, loonronde, tekenHerinnerKandidaten, tekenHerinnerMail, tekenHerinneringen, ontvangenZonderLoonheffing, INDIENST_HER_SLEUTEL, indienstOntbreektKandidaten, dagoverzichtTest, vindJubilea, controleerData, bepaalZomerpiek, piekSeizoen, piekWeken, jubilea, datacontrole, zomerpiek, CHECKS, draai, actief, vindNieuweMedewerkers, vindAflopendeContracten, aanzegLijst, contractMail, bepaalStilleAfwezigen, syncFormulieren, loonHerinneringen, ontslagHerinneringen, nieuweMedewerkers, aanzegtermijnen, stilleAfwezigen, weekendBeschikbaarheid, kortingHerinneringen, vakantiepieken, bewaartermijnen, dataHygiene, hygieneOverzicht, contractketen, verzuim, jeugd, oproepaanbod, checkin, maandrapport, verlengingen, laadVerlengingen, exitSurvey, vertrekkers, vertrekt, loonDeadline, loonAutoAan, salaris, mto, lhModel };
