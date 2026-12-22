// ============================================================
// v0.65.0: nieuwe medewerker aanmaken en laten onboarden via één wizard (public/wizard.html).
// HR vult in: naam, e-mail, winkel, taal (+ optioneel het AANBOD: functie, startdatum, vorm, uren, duur).
// De medewerker doorloopt 3 stappen: 1 persoonsgegevens (indienst.html), 2 ID-kopie (wizard zelf), 3 loonheffingsverklaring (loonheffing.html).
// Bestaande losse routes blijven werken: de wizard-link gebruikt hetzelfde token (soort 'loon') als de losse links,
// en bij het aanmaken wordt ook de loonheffingsrij aangemaakt zoals bij de bestaande uitnodiging.
//   valideer(inv, nu)     puur: { ok, fouten, schoon }
//   uitnodigingMail / herinneringMail   NL of EN
//   voortgangVan(rijen)   welke stappen klaar zijn (uit hr_uploads en id_bestanden)
//   herinneringKandidaten puur: wie krijgt nu een herinnering (dag 3, 7, 14)
// ============================================================
const C = require('./config');
const U = require('./uploads');
const T = require('./sjablonen');
const ID = require('./identiteit');
const { normNaam } = require('./util');
const { admin } = require('./auth');

const FUNCTIES = [{ code: 'SLA_MAKER', label: 'Sla maker' }, { code: 'JUNIOR_SM', label: 'Junior Store Manager' }, { code: 'SM', label: 'Store Manager' }];
const VORMEN = [{ code: 'oproep', label: 'Oproep (0 uren)' }, { code: 'vaste_uren', label: 'Vaste uren' }];
const DUREN = [{ code: 'bepaald', label: 'Bepaalde tijd' }, { code: 'onbepaald', label: 'Onbepaalde tijd' }];
const HERINNER_DAGEN = [3, 7, 14];     // dagen na de uitnodiging: 1e, 2e en 3e herinnering
const WINKELS = () => Object.keys(C.WINKEL_BV_MAP).map(code => ({ code, naam: C.WINKEL_BV_MAP[code].naam === 'HQ' ? 'HQ (kantoor)' : C.WINKEL_BV_MAP[code].naam, bv: C.WINKEL_BV_MAP[code].bv }))
  .sort((a, b) => (a.code === 'HO') - (b.code === 'HO') || a.naam.localeCompare(b.naam, 'nl'));

const tekst = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 80);
const naamVan = r => [r.voornaam, r.tussenvoegsel, r.achternaam].map(x => String(x || '').trim()).filter(Boolean).join(' ');
function datumOk(s) { // jjjj-mm-dd of dd-mm-jjjj → Date (12:00 lokaal) of null
  let m = String(s || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/), j, mn, d;
  if (m) { j = +m[1]; mn = +m[2]; d = +m[3]; } else { m = String(s || '').trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); if (!m) return null; j = +m[3]; mn = +m[2]; d = +m[1]; }
  const dt = new Date(j, mn - 1, d, 12); return dt.getFullYear() === j && dt.getMonth() === mn - 1 && dt.getDate() === d ? dt : null;
}
// Standaard looptijd eerste contract: 7 maanden, einddatum = dag vóór dezelfde dag 7 maanden later (zoals contractmaatwerk.eindVan)
const STANDAARD_MAANDEN = (C.KETEN_LOOPTIJDEN_MAANDEN || [7])[0];
function eindStandaard(start) {
  const x = new Date(start.getFullYear(), start.getMonth() + STANDAARD_MAANDEN, 1), laatste = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(start.getDate(), laatste)); return new Date(x.getFullYear(), x.getMonth(), x.getDate() - 1, 12);
}
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const nlDatum = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; };

// ---- Validatie ----
// Codes: leeg · ongeldig · dubbel (apart in de function gecontroleerd) · bereik · voor-start · uren · slamaker-uren
function valideer(inv, nu) {
  inv = inv || {}; nu = nu || new Date();
  const f = {}, s = {
    voornaam: tekst(inv.voornaam, 60), tussenvoegsel: tekst(inv.tussenvoegsel, 20), achternaam: tekst(inv.achternaam, 60),
    email: tekst(inv.email, 120).toLowerCase(), winkel: tekst(inv.winkel, 4).toUpperCase(), taal: String(inv.taal || 'NL').toUpperCase()
  };
  if (!s.voornaam) f.voornaam = 'leeg'; else if (/\d/.test(s.voornaam)) f.voornaam = 'ongeldig';
  if (!s.achternaam) f.achternaam = 'leeg'; else if (/\d/.test(s.achternaam)) f.achternaam = 'ongeldig';
  if (s.tussenvoegsel && /\d/.test(s.tussenvoegsel)) f.tussenvoegsel = 'ongeldig';
  if (!s.email) f.email = 'leeg'; else if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(s.email)) f.email = 'ongeldig';
  if (!s.winkel) f.winkel = 'leeg'; else if (!C.WINKEL_BV_MAP[s.winkel]) f.winkel = 'ongeldig';
  if (!['NL', 'EN'].includes(s.taal)) f.taal = 'ongeldig';
  // aanbod: helemaal optioneel (mag later), maar wat is ingevuld moet kloppen
  const a = inv.aanbod || {}, heeft = ['functie', 'startdatum', 'vorm', 'duur', 'einddatum', 'uren'].some(k => tekst(a[k], 20) !== '');
  s.aanbod = {};
  if (heeft) {
    const ao = { functie: tekst(a.functie, 20), startdatum: tekst(a.startdatum, 12), vorm: tekst(a.vorm, 20), duur: tekst(a.duur, 12) || 'bepaald', einddatum: tekst(a.einddatum, 12), uren: tekst(a.uren, 6).replace(',', '.'), bedrag: tekst(a.bedrag, 12).replace(',', '.') };
    if (!ao.bedrag) delete ao.bedrag; else if (!(Number(ao.bedrag) > 0)) f['aanbod.bedrag'] = 'ongeldig';
    if (!FUNCTIES.some(x => x.code === ao.functie)) f['aanbod.functie'] = ao.functie ? 'ongeldig' : 'leeg';
    const st = datumOk(ao.startdatum), dg = st ? (st - nu) / 864e5 : 0;
    if (!ao.startdatum) f['aanbod.startdatum'] = 'leeg'; else if (!st) f['aanbod.startdatum'] = 'ongeldig'; else if (dg < -60 || dg > 400) f['aanbod.startdatum'] = 'bereik'; else ao.startdatum = iso(st);
    if (!VORMEN.some(x => x.code === ao.vorm)) f['aanbod.vorm'] = ao.vorm ? 'ongeldig' : 'leeg';
    if (!DUREN.some(x => x.code === ao.duur)) f['aanbod.duur'] = 'ongeldig';
    if (ao.vorm === 'oproep') ao.uren = '0';
    else if (ao.vorm === 'vaste_uren') { const u = Number(ao.uren); if (ao.uren === '') f['aanbod.uren'] = 'leeg'; else if (!isFinite(u) || u <= 0 || u > 48) f['aanbod.uren'] = 'uren'; else ao.uren = String(u); }
    if (ao.duur === 'onbepaald') ao.einddatum = '';
    else if (!ao.einddatum && st) ao.einddatum = iso(eindStandaard(st));   // v0.67.1: eerste contract bij SLA = altijd 7 maanden
    else if (ao.einddatum) { const e = datumOk(ao.einddatum); if (!e) f['aanbod.einddatum'] = 'ongeldig'; else if (st && e <= st) f['aanbod.einddatum'] = 'voor-start'; else ao.einddatum = iso(e); }
    s.aanbod = ao;
  }
  return { ok: !Object.keys(f).length, fouten: f, schoon: s };
}
const FOUT_TEKST = { leeg: 'is verplicht', ongeldig: 'klopt niet', dubbel: 'is al in gebruik bij een lopende medewerker', bereik: 'ligt te ver in het verleden of de toekomst', 'voor-start': 'moet na de startdatum liggen', uren: 'moet tussen 1 en 48 uur per week liggen' };
const foutenTekst = f => Object.keys(f).map(k => k.replace('aanbod.', '') + ' ' + (FOUT_TEKST[f[k]] || f[k])).join('; ');

// ---- Token en links ----
// Hetzelfde token als de losse links (soort 'loon'), plus m = id van het medewerkerrecord.
const maakToken = r => U.tekenToken({ s: 'loon', n: naamVan(r), d: new Date().toISOString().slice(0, 10), m: r.id });
const wizardLink = r => U.site() + '/wizard.html?t=' + maakToken(r);

// ---- Mails ----
const F = 'font-family:Arial,sans-serif;', P14 = F + 'font-size:14px;color:#333d3a;';
const TXT = {
  NL: {
    uitSub: 'Welkom bij SLA', uitOnderwerp: 'Welkom bij SLA: maak je dossier compleet', herOnderwerp: 'Herinnering: maak je SLA-dossier compleet',
    hallo: 'Beste', welkom: n => 'Wat leuk dat je bij ons komt werken' + (n ? ' in <strong>' + n + '</strong>' : '') + '! We hebben er zin in om je te leren kennen.', intro: 'Om je goed te laten starten, hebben we eerst een paar dingen van je nodig. Dat kost zo’n 10 minuten.',
    hoi: 'Hoi', slot: 'Loop je ergens tegenaan of ben je ergens benieuwd naar? Mail gerust naar', tot: 'Tot snel!', persoon: 'namens het hele SLA-team',
    herIntro: 'We hebben je gegevens nog niet helemaal binnen. Wil je het vandaag afronden? Dat kost zo’n 10 minuten.',
    stappen: 'Wat je gaat doen', s1: 'Je persoonsgegevens invullen (adres, BSN, IBAN)', s2: 'Een foto of scan van je identiteitsbewijs uploaden (paspoort of ID-kaart, voor- en achterkant)', s3: 'Je loonheffingsverklaring invullen en ondertekenen',
    klaarleg: 'Leg je identiteitsbewijs en je bankpas alvast klaar. Een rijbewijs is niet geldig voor dit doel.', knop: 'Starten', vragen: 'Vragen? Mail ons gerust op', groet: 'Hartelijke groet,', team: 'SLA HR Team',
    nogOpen: 'Nog te doen:', s1k: 'Persoonsgegevens', s2k: 'Identiteitsbewijs', s3k: 'Loonheffingsverklaring'
  },
  EN: {
    uitSub: 'Welcome to SLA', uitOnderwerp: 'Welcome to SLA: complete your file', herOnderwerp: 'Reminder: complete your SLA file',
    hallo: 'Dear', welkom: n => 'How great that you are joining us' + (n ? ' at <strong>' + n + '</strong>' : '') + '! We are looking forward to meeting you.', intro: 'To get you off to a good start, we need a few things from you first. It takes about 10 minutes.',
    hoi: 'Hi', slot: 'Are you stuck, or is there anything you would like to know? Just email', tot: 'See you soon!', persoon: 'on behalf of the whole SLA team',
    herIntro: 'We have not received all your details yet. Could you finish this today? It takes about 10 minutes.',
    stappen: 'What you will do', s1: 'Fill in your personal details (address, BSN, IBAN)', s2: 'Upload a photo or scan of your ID (passport or ID card, front and back)', s3: 'Fill in and sign your payroll tax form (loonheffingsverklaring)',
    klaarleg: 'Please have your ID and your bank card ready. A driving licence is not valid for this purpose.', knop: 'Get started', vragen: 'Questions? Just email us at', groet: 'Kind regards,', team: 'SLA HR Team',
    nogOpen: 'Still to do:', s1k: 'Personal details', s2k: 'ID document', s3k: 'Payroll tax form'
  }
};
function mailTeksten(r, link, opties) {
  opties = opties || {}; const wie = opties.afzender || C.WELKOM_AFZENDER, L = TXT[r.taal === 'EN' ? 'EN' : 'NL'], her = !!opties.herinnering, esc = T.esc;
  const vn = esc(String(r.voornaam || '').trim() || naamVan(r)), w = C.WINKEL_BV_MAP[r.winkel_code], winkel = w ? esc(w.naam === 'HQ' ? 'HQ' : w.naam) : '';
  const open = (opties.open || []).map(k => L[k + 'k']).filter(Boolean);
  const subject = her ? L.herOnderwerp : L.uitOnderwerp;
  const lijst = [L.s1, L.s2, L.s3].map((x, i) => '<tr><td style="' + P14 + 'padding:3px 10px 3px 0;vertical-align:top;font-weight:700;color:#009f4b">' + (i + 1) + '</td><td style="' + P14 + 'padding:3px 0;line-height:1.5">' + esc(x) + '</td></tr>').join('');
  const html = T.slaWrap(T.slaHead(her ? '#f5a623' : '#009f4b', L.uitSub) + '<tr><td style="padding:32px 36px 28px">'
    + '<p style="' + F + 'font-size:16px;font-weight:700;color:#333d3a;margin:0 0 14px">' + (her ? L.hallo : L.hoi) + ' ' + vn + ',</p>'
    + '<p style="' + P14 + 'line-height:1.7;margin:0 0 16px">' + (her ? esc(L.herIntro) : L.welkom(winkel)) + '</p>' + (her ? '' : '<p style="' + P14 + 'line-height:1.7;margin:0 0 16px">' + esc(L.intro) + '</p>')
    + (her && open.length ? '<p style="' + P14 + 'line-height:1.7;margin:0 0 16px"><strong>' + esc(L.nogOpen) + '</strong> ' + esc(open.join(', ')) + '</p>' : '')
    + '<p style="' + P14 + 'font-weight:700;margin:0 0 6px">' + esc(L.stappen) + '</p><table cellpadding="0" cellspacing="0" style="margin:0 0 16px">' + lijst + '</table>'
    + '<p style="' + P14 + 'line-height:1.7;margin:0 0 20px">' + esc(L.klaarleg) + '</p>'
    + '<table cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr><td style="background:#009f4b;border-radius:8px"><a href="' + esc(link) + '" style="display:inline-block;padding:13px 26px;' + F + 'font-size:15px;font-weight:700;color:#fff;text-decoration:none">&rarr; ' + esc(L.knop) + '</a></td></tr></table>'
    + '<p style="' + P14 + 'line-height:1.7;margin:0 0 6px">' + esc(her ? L.vragen : L.slot) + ' <a href="mailto:' + C.HR_EMAIL + '" style="color:#009f4b">' + C.HR_EMAIL + '</a>.' + (her ? '' : ' ' + esc(L.tot)) + '</p>'
    + '<p style="' + P14 + 'line-height:1.7;margin:18px 0 0">' + esc(L.groet) + '<br><strong>' + esc(her ? L.team : wie) + '</strong>' + (her ? '' : '<br>' + esc(L.persoon)) + '</p></td></tr>' + T.slaFoot());
  const plain = (her ? L.hallo : L.hoi) + ' ' + (String(r.voornaam || '').trim() || naamVan(r)) + ',\n\n' + (her ? L.herIntro : L.welkom(w ? w.naam : '').replace(/<[^>]+>/g, '') + '\n\n' + L.intro) + '\n\n'
    + (her && open.length ? L.nogOpen + ' ' + open.join(', ') + '\n\n' : '') + L.stappen + ':\n1. ' + L.s1 + '\n2. ' + L.s2 + '\n3. ' + L.s3 + '\n\n' + L.klaarleg + '\n\n' + L.knop + ': ' + link + '\n\n' + (her ? L.vragen : L.slot) + ' ' + C.HR_EMAIL + '.' + (her ? '' : ' ' + L.tot) + '\n\n' + L.groet + '\n' + (her ? L.team : wie + '\n' + L.persoon);
  return { subject, html, text: plain };
}
const uitnodigingMail = (r, link, afzender) => mailTeksten(r, link, { afzender });
// v0.68.3: naam onder de welkomstmail en de mail na het tekenen (instelling, aanpasbaar in de tab)
const AFZENDER_SLEUTEL = 'welkom_afzender';
async function afzender() { return String(await require('./instellingen').lees(AFZENDER_SLEUTEL, '') || '').trim() || C.WELKOM_AFZENDER; }
function afzenderOk(v) { const s = String(v || '').replace(/\s+/g, ' ').trim(); if (s.length < 2 || s.length > 60 || !/^[\p{L}][\p{L} .,'’&-]*$/u.test(s)) throw new Error('Vul een naam in (2 tot 60 tekens, alleen letters), bijvoorbeeld "Mischa" of "Ymke en Nynke".'); return s; }
const herinneringMail = (r, link, open) => mailTeksten(r, link, { herinnering: true, open });

const RETOUR = {
  NL: { onderwerp: 'Je identiteitsbewijs moet opnieuw', intro: 'We hebben je identiteitsbewijs bekeken, maar we hebben een nieuwe foto nodig.', reden: 'Reden:', actie: 'Wil je het opnieuw uploaden? Dat kost twee minuten. Je andere stappen blijven bewaard.', knop: 'Opnieuw uploaden' },
  EN: { onderwerp: 'We need a new copy of your ID', intro: 'We have looked at your ID, but we need a new photo.', reden: 'Reason:', actie: 'Could you upload it again? It takes two minutes. Your other steps are saved.', knop: 'Upload again' }
};
function retourMail(r, link, reden) {
  const L = RETOUR[r.taal === 'EN' ? 'EN' : 'NL'], T0 = TXT[r.taal === 'EN' ? 'EN' : 'NL'], esc = T.esc, vn = esc(String(r.voornaam || '').trim() || naamVan(r));
  const html = T.slaWrap(T.slaHead('#f5a623', T0.uitSub) + '<tr><td style="padding:32px 36px 28px"><p style="' + F + 'font-size:16px;font-weight:700;color:#333d3a;margin:0 0 14px">' + T0.hallo + ' ' + vn + ',</p>'
    + '<p style="' + P14 + 'line-height:1.7;margin:0 0 12px">' + esc(L.intro) + '</p><p style="' + P14 + 'line-height:1.7;margin:0 0 12px;background:#fff4e0;border-radius:8px;padding:10px 14px"><strong>' + esc(L.reden) + '</strong> ' + esc(reden) + '</p>'
    + '<p style="' + P14 + 'line-height:1.7;margin:0 0 20px">' + esc(L.actie) + '</p><table cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr><td style="background:#009f4b;border-radius:8px"><a href="' + esc(link) + '" style="display:inline-block;padding:13px 26px;' + F + 'font-size:15px;font-weight:700;color:#fff;text-decoration:none">&rarr; ' + esc(L.knop) + '</a></td></tr></table>'
    + '<p style="' + P14 + 'line-height:1.7;margin:18px 0 0">' + esc(T0.groet) + '<br><strong>' + esc(T0.team) + '</strong></p></td></tr>' + T.slaFoot());
  const text = T0.hallo + ' ' + (String(r.voornaam || '').trim() || naamVan(r)) + ',\n\n' + L.intro + '\n' + L.reden + ' ' + reden + '\n\n' + L.actie + '\n' + L.knop + ': ' + link + '\n\n' + T0.groet + '\n' + T0.team;
  return { subject: L.onderwerp, html, text };
}
// Dag-1-link voor de store manager: één klik "originele ID gezien". Eigen soort (idgezien), werkt dus nergens anders. 45 dagen geldig.
const DAG1_DAGEN = 45;
const maakDag1Token = r => U.tekenToken({ s: 'idgezien', m: r.id, d: new Date().toISOString().slice(0, 10) });
function leesDag1Token(t, nu) {
  const d = U.leesGetekend(t, 'Ongeldige link.');
  if (d.s !== 'idgezien' || !d.m) throw new Error('Ongeldige link.');
  if (U.tokenLeeftijdDagen(d.d, nu) > DAG1_DAGEN) throw new Error('Deze link is verlopen. Vraag HR om een nieuwe.');
  return d;
}

// ---- Voortgang ----
// Stap 1 en 3 staan in hr_uploads (soort 'loon': key 'indienst' en key 'loon'), stap 2 in hr_medewerkers.id_bestanden.
const heeftKey = (uploads, key) => (uploads || []).some(u => (u.bestanden || []).some(b => b.key === key));
function voortgangUit(r, uploads) { return { gegevens: heeftKey(uploads, 'indienst'), id: ID.compleet(r), loon: heeftKey(uploads, 'loon') }; }
const klaar = v => !!(v.gegevens && v.id && v.loon);
async function uploadsVoor(namen) {
  const uniek = Array.from(new Set((namen || []).filter(Boolean)));
  if (!uniek.length) return {};
  const { data, error } = await admin().from('hr_uploads').select('naam,bestanden,created_at').eq('soort', 'loon').in('naam', uniek).order('created_at', { ascending: false }).limit(500);
  if (error) { console.warn('hr_uploads:', error.message); return {}; }
  const per = {}; (data || []).forEach(u => { (per[u.naam] = per[u.naam] || []).push(u); });
  return per;
}
// Verrijkt rijen met .voortgang en zet de status op 'gegevens_binnen' zodra alles binnen is (eenmalig, idempotent).
async function synchroniseer(rijen) {
  const per = await uploadsVoor(rijen.map(naamVan));
  for (const r of rijen) {
    r.voortgang = voortgangUit(r, per[naamVan(r)]);
    if (r.status === 'uitgenodigd' && klaar(r.voortgang)) {
      const nu = new Date().toISOString();
      const { error } = await admin().from('hr_medewerkers').update({ status: 'gegevens_binnen', gegevens_binnen_op: nu, updated_at: nu }).eq('id', r.id).eq('status', 'uitgenodigd');
      if (!error) { r.status = 'gegevens_binnen'; r.gegevens_binnen_op = nu; await require('./auth').logActie({ door: 'systeem', actie: 'status', bron: 'medewerker', veld: 'gegevens_binnen', naam: naamVan(r), nieuw: r.id, details: 'Alle drie de stappen van de wizard zijn binnen: controleren door HR' }); }
    }
  }
  // v0.67.0: contract getekend? (hr_ondertekening, soort contract, op naam van het record)
  const wacht = rijen.filter(r => r.status === 'contract_verstuurd');
  if (wacht.length) {
    const { data } = await admin().from('hr_ondertekening').select('naam,status,getekend_op').eq('soort', 'contract').eq('status', 'getekend').in('naam', wacht.map(naamVan)).limit(100);
    for (const r of wacht) {
      // v0.67.11: alleen een handtekening van ná het versturen telt (een oud of vervangen contract op dezelfde naam niet)
      const t = (data || []).find(x => x.naam === naamVan(r) && (!r.contract_verstuurd_op || new Date(x.getekend_op) >= new Date(r.contract_verstuurd_op))); if (!t) continue;
      const { error } = await admin().from('hr_medewerkers').update({ status: 'getekend', contract_getekend_op: t.getekend_op, updated_at: new Date().toISOString() }).eq('id', r.id).eq('status', 'contract_verstuurd');
      if (!error) { r.status = 'getekend'; r.contract_getekend_op = t.getekend_op; }
    }
  }
  return rijen;
}

// ---- Herinneringen (puur): dag 3, 7 en 14 na de uitnodiging; daarna stoppen ----
const dagenTussen = (van, tot) => Math.floor((tot - new Date(van)) / 864e5);
function herinneringKandidaten(rijen, nu) {
  nu = nu || new Date(); const uit = [];
  for (const r of rijen || []) {
    if (r.status !== 'uitgenodigd' || !r.uitgenodigd_op || !r.email) continue;
    const n = r.aantal_herinneringen || 0, sinds = dagenTussen(r.uitgenodigd_op, nu);
    if (n >= HERINNER_DAGEN.length) { uit.push({ r, n, gestopt: true, nu: false }); continue; }
    uit.push({ r, n, gestopt: false, nu: sinds >= HERINNER_DAGEN[n] && (!r.laatste_herinnering || dagenTussen(r.laatste_herinnering, nu) >= 1) });
  }
  return uit;
}
const openStappen = v => ['gegevens', 'id', 'loon'].filter(k => !v[k]).map(k => ({ gegevens: 's1', id: 's2', loon: 's3' })[k]);

// ---- Database ----
const fout = (e, wat) => { if (e) throw new Error(wat + ': ' + e.message + (/relation|does not exist|column/i.test(e.message) ? ' (migratie 0028 gedraaid?)' : '')); };
async function laad(id) {
  const { data, error } = await admin().from('hr_medewerkers').select('*').eq('id', id).maybeSingle(); fout(error, 'hr_medewerkers');
  return data || null;
}
async function lijst(metIngetrokken) {
  let q = admin().from('hr_medewerkers').select('*').order('created_at', { ascending: false }).limit(300);
  if (!metIngetrokken) q = q.neq('status', 'ingetrokken');
  const { data, error } = await q; fout(error, 'hr_medewerkers');
  return data || [];
}
async function dubbel(email) {
  const { data, error } = await admin().from('hr_medewerkers').select('id,voornaam,achternaam,status').ilike('email', email).not('status', 'in', '(ingetrokken,uit_dienst)').limit(1); fout(error, 'hr_medewerkers');
  return (data || [])[0] || null;
}
async function maak(s, door) {
  const rec = { voornaam: s.voornaam, tussenvoegsel: s.tussenvoegsel, achternaam: s.achternaam, email: s.email, taal: s.taal, winkel_code: s.winkel, aanbod: s.aanbod || {}, aangemaakt_door: door || '' };
  const { data, error } = await admin().from('hr_medewerkers').insert(rec).select('*').single();
  if (error && /duplicate|unique/i.test(error.message)) { const e = new Error('Er loopt al een medewerker met dit e-mailadres.'); e.dubbel = true; throw e; }
  fout(error, 'hr_medewerkers'); return data;
}
async function bijwerken(id, velden) {
  const { error } = await admin().from('hr_medewerkers').update(Object.assign({}, velden, { updated_at: new Date().toISOString() })).eq('id', id); fout(error, 'hr_medewerkers');
}
// Wat het indienstformulier mag voorinvullen uit het aanbod van HR (winkel, startdatum, uren, functie)
const aanbodVoorinvullen = r => {
  const a = r.aanbod || {}, f = FUNCTIES.find(x => x.code === a.functie), uit = {};
  if (r.winkel_code) uit.vestiging = r.winkel_code;
  if (a.startdatum) uit.datumIndienst = a.startdatum;
  if (a.uren !== undefined && a.uren !== '') uit.uren = String(a.uren);
  if (f) uit.functie = f.label;
  return uit;
};

// v0.68.0: volgende stap per lopende onboarding, voor het Overzicht. wie: 'hr' (jij bent aan zet) | 'medewerker' | 'sm' | 'klaar'. null = afgerond.
// urgentie rood = start binnen 3 dagen (of voorbij) en het contract is nog niet getekend, of een blokkade op het verblijfsdocument.
function volgendeStap(r, verblijf, vandaagIso) {
  if (['ingetrokken', 'uit_dienst'].includes(r.status)) return null;
  const start = (r.aanbod || {}).startdatum || '', v = r.voortgang || {};
  const over = start ? Math.round((Date.parse(start) - Date.parse(vandaagIso)) / 864e5) : null;
  const inShiftbase = !!r.shiftbase_id || ['klaar_voor_rooster', 'actief'].includes(r.status);
  if (inShiftbase) {
    if (r.id_origineel_gezien_op) return null;
    return over !== null && over > 0 ? { wie: 'klaar', tekst: 'Klaar. Origineel ID bekijken op de eerste dag', urgentie: 'grijs' } : { wie: 'sm', tekst: 'Origineel ID nog niet gezien door de store manager', urgentie: 'oranje' };
  }
  if (r.status === 'getekend') return { wie: 'hr', tekst: 'Zet in Shiftbase', urgentie: over !== null && over <= 3 ? 'rood' : 'oranje' };
  const krap = over !== null && over <= 3;
  if (verblijf && verblijf.redenen && verblijf.redenen.length) return { wie: 'hr', tekst: 'Verblijfsdocument: ' + verblijf.redenen[0].label, urgentie: 'rood' };
  if (r.status === 'contract_verstuurd') return { wie: 'medewerker', tekst: 'Wacht op handtekening contract', urgentie: krap ? 'rood' : 'grijs' };
  const mist = [['gegevens', 'gegevens'], ['id', 'ID'], ['loon', 'loonheffing']].filter(x => !v[x[0]]).map(x => x[1]);
  if (mist.length) return { wie: 'medewerker', tekst: 'Wacht op ' + mist.join(', '), urgentie: krap ? 'rood' : 'grijs' };
  if (!r.id_gecontroleerd_op) return { wie: 'hr', tekst: 'ID controleren', urgentie: krap ? 'rood' : 'oranje' };
  return { wie: 'hr', tekst: 'Contract maken en versturen', urgentie: krap ? 'rood' : 'oranje' };
}
// Lijst voor het Overzicht: alleen wat er getoond wordt (geen BSN, loon of documentgegevens)
async function onboardingOverzicht(vandaagIso) {
  const open = (await lijst(false)).filter(r => r.status !== 'uit_dienst' && !((r.shiftbase_id || ['klaar_voor_rooster', 'actief'].includes(r.status)) && r.id_origineel_gezien_op));
  if (!open.length) return [];
  const rijen = await synchroniseer(open), IC = require('./indienstcontrole'), rang = { rood: 0, oranje: 1, grijs: 2 };
  let form = null; try { form = await IC.laadFormulieren(); } catch (e) { console.warn('onboarding verblijf:', e.message); }
  const nu = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Amsterdam' }));
  return rijen.map(r => {
    const a = r.aanbod || {}, vb = form ? IC.verblijfBlokkadeUit(form, naamVan(r), r.email, nu, nlDatum(a.startdatum)) : null, st = volgendeStap(r, vb, vandaagIso); if (!st) return null;
    return { id: r.id, naam: naamVan(r), email: r.email, winkel: (C.WINKEL_BV_MAP[r.winkel_code] || {}).naam || r.winkel_code, functie: (FUNCTIES.find(f => f.code === a.functie) || {}).label || '', start: a.startdatum || '', stap: st };
  }).filter(Boolean).sort((x, y) => rang[x.stap.urgentie] - rang[y.stap.urgentie] || (x.start || '9999').localeCompare(y.start || '9999') || x.naam.localeCompare(y.naam, 'nl'));
}
module.exports = { AFZENDER_SLEUTEL, afzender, afzenderOk, volgendeStap, onboardingOverzicht, eindStandaard, STANDAARD_MAANDEN, retourMail, maakDag1Token, leesDag1Token, DAG1_DAGEN, datumOk, iso, FUNCTIES, VORMEN, DUREN, HERINNER_DAGEN, WINKELS, naamVan, nlDatum, valideer, foutenTekst, maakToken, wizardLink, uitnodigingMail, herinneringMail, voortgangUit, klaar, synchroniseer, herinneringKandidaten, openStappen, laad, lijst, dubbel, maak, bijwerken, aanbodVoorinvullen };
