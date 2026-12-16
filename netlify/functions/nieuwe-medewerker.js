// ============================================================
// v0.65.0: HR-kant van "Nieuwe medewerker" (tab Instroom). Beveiligd (HR-login).
//   GET                                   -> { medewerkers:[{... voortgang}], winkels, functies, vormen, duren }
//   POST { actie:'aanmaken', ...velden, preview? }   -> maakt het record, de loonheffingsrij en verstuurt de wizard-mail
//   POST { actie:'herinneren', id }       -> stuurt direct een herinnering
//   POST { actie:'bewerken', id, aanbod } -> aanbod aanpassen (functie, start, vorm, uren, duur)
//   POST { actie:'intrekken', id, reden } -> uitnodiging intrekken (verwijdert ook de ID-kopie)
//   POST { actie:'id-bekijken', id, key } -> korte getekende link (120 s) naar de ID-kopie; wordt gelogd
// Bestaande losse routes (loonheffing-mail, indienst, loonheffing) blijven ongewijzigd werken.
// ============================================================
const { beveiligd, body, logActie } = require('./_lib/auth');
const S = require('./_lib/sheets');
const M = require('./_lib/mail');
const N = require('./_lib/nieuwemw');
const ID = require('./_lib/identiteit');
const { SHEETS } = require('./_lib/config');
const { stempel, kort } = require('./_lib/datum');

const nu = () => stempel(new Date());
// Loonheffingsrij zoals de bestaande uitnodiging dat doet: kolom 4 'Verzonden op …' (groen), 5 datum, 7 taal.
// BEWUST geen deadline (kolom 3): de oude loonheffing-herinneringen vereisen een deadline, dus er gaan geen dubbele mails uit.
async function zetLoonRij(r, bijHerinnering) {
  const id = SHEETS.loonheffing.id, naam = N.naamVan(r);
  let rij = r.loonheffing_rij || await S.vindLoonRij(r.email);
  let nieuweRij = false;
  if (!rij) { rij = await S.eersteLegeLoonRij(); nieuweRij = true; await S.zetCel(id, null, rij, 1, naam); await S.zetCel(id, null, rij, 2, r.email); await S.zetCel(id, null, rij, 7, r.taal); }
  if (bijHerinnering) {
    const teller = parseInt(await S.leesCel(id, null, rij, 9), 10) || 0;
    await S.zetCel(id, null, rij, 8, nu()); await S.zetCel(id, null, rij, 9, String(teller + 1));
  } else { await S.zetCel(id, null, rij, 4, 'Verzonden op ' + nu(), S.KLEUR.groen); await S.zetCel(id, null, rij, 5, nu()); }
  return { rij, nieuweRij };
}

async function stuur(r, door, herinnering) {
  const link = N.wizardLink(r);
  const v = r.voortgang || N.voortgangUit(r, []);
  const mail = herinnering ? N.herinneringMail(r, link, N.openStappen(v)) : N.uitnodigingMail(r, link);
  const resendId = await M.verstuur({ to: r.email, subject: mail.subject, text: mail.text, html: mail.html, tags: [{ name: 'bron', value: 'wizard' }, { name: 'type', value: herinnering ? 'herinnering' : 'uitnodiging' }] });
  let rij = r.loonheffing_rij || 0, sheetFout = '';
  try { rij = (await zetLoonRij(r, herinnering)).rij; } catch (e) { sheetFout = e.message; console.warn('wizard loonrij:', e.message); }
  const t = new Date().toISOString();
  await N.bijwerken(r.id, herinnering ? { laatste_herinnering: t, aantal_herinneringen: (r.aantal_herinneringen || 0) + 1, loonheffing_rij: rij || null }
    : { uitgenodigd_op: t, loonheffing_rij: rij || null });
  const naam = N.naamVan(r);
  await M.logMail({ door, bron: 'wizard', type: herinnering ? 'herinnering' : 'uitnodiging', naar: r.email, naam, onderwerp: mail.subject, taal: r.taal, rij: rij || null, resend_id: resendId });
  await logActie({ door, actie: 'mail', bron: 'medewerker', veld: herinnering ? 'herinnering' : 'uitnodiging', rij: rij || null, naam, nieuw: r.email, details: mail.subject });
  return { resendId, sheetFout };
}

function openbaar(r) {
  return { id: r.id, naam: N.naamVan(r), voornaam: r.voornaam, tussenvoegsel: r.tussenvoegsel, achternaam: r.achternaam, email: r.email, taal: r.taal, winkel: r.winkel_code, aanbod: r.aanbod || {},
    status: r.status, voortgang: r.voortgang, id_type: r.id_type, id_bestanden: (r.id_bestanden || []).map(b => ({ key: b.key, naam_orig: b.naam_orig, bytes: b.bytes, mime: b.mime })),
    id_ontvangen_op: r.id_ontvangen_op, uitgenodigd_op: r.uitgenodigd_op, laatste_herinnering: r.laatste_herinnering, aantal_herinneringen: r.aantal_herinneringen || 0, gegevens_binnen_op: r.gegevens_binnen_op, aangemaakt_door: r.aangemaakt_door };
}

exports.handler = beveiligd('nieuwe-medewerker', async (event, g) => {
  const meta = { winkels: N.WINKELS(), functies: N.FUNCTIES, vormen: N.VORMEN, duren: N.DUREN };
  if (event.httpMethod === 'GET') {
    const rijen = await N.synchroniseer(await N.lijst(false));
    return Object.assign({ medewerkers: rijen.map(openbaar) }, meta);
  }
  if (event.httpMethod !== 'POST') throw new Error('Gebruik GET of POST');
  const p = body(event), actie = p.actie || 'aanmaken';

  if (actie === 'aanmaken') {
    const v = N.valideer(p);
    if (v.ok) { const d = await N.dubbel(v.schoon.email); if (d) { v.ok = false; v.fouten.email = 'dubbel'; } }
    if (!v.ok) throw new Error('Controleer: ' + N.foutenTekst(v.fouten));
    const tijdelijk = { id: '00000000-0000-0000-0000-000000000000', voornaam: v.schoon.voornaam, tussenvoegsel: v.schoon.tussenvoegsel, achternaam: v.schoon.achternaam, taal: v.schoon.taal, winkel_code: v.schoon.winkel };
    if (p.preview) { const m = N.uitnodigingMail(tijdelijk, N.wizardLink(tijdelijk)); return { preview: true, subject: m.subject, html: m.html, text: m.text }; }
    let r; try { r = await N.maak(v.schoon, g.email); } catch (e) { if (e.dubbel) throw new Error('Controleer: email ' + 'is al in gebruik bij een lopende medewerker'); throw e; }
    await logActie({ door: g.email, actie: 'aanmaken', bron: 'medewerker', veld: 'nieuw', naam: N.naamVan(r), nieuw: r.id, details: r.email + ' · ' + r.winkel_code + ' · ' + r.taal });
    let mailFout = '';
    try { await stuur(r, g.email, false); } catch (e) { mailFout = e.message; console.warn('wizard mail:', e.message); }
    return { bericht: mailFout ? N.naamVan(r) + ' is aangemaakt, maar de mail is NIET verstuurd: ' + mailFout + '. Gebruik "Opnieuw versturen".' : 'Uitnodiging verstuurd naar ' + r.email, id: r.id, mailFout };
  }

  const r = await N.laad(String(p.id || ''));
  if (!r) throw new Error('Medewerker niet gevonden.');
  const naam = N.naamVan(r);

  if (actie === 'herinneren' || actie === 'opnieuw') {
    if (r.status !== 'uitgenodigd') throw new Error('Alleen bij status "uitgenodigd" kun je een herinnering sturen.');
    const [x] = await N.synchroniseer([r]);
    const sinds = r.laatste_herinnering ? (Date.now() - new Date(r.laatste_herinnering)) / 36e5 : 99;
    if (actie === 'herinneren' && sinds < 12) throw new Error('Er is minder dan 12 uur geleden al een herinnering gestuurd.');
    await stuur(x, g.email, actie === 'herinneren' && !!r.uitgenodigd_op);
    return { bericht: (actie === 'herinneren' ? 'Herinnering' : 'Uitnodiging') + ' verstuurd naar ' + r.email };
  }
  if (actie === 'bewerken') {
    const v = N.valideer({ voornaam: r.voornaam, achternaam: r.achternaam, email: r.email, winkel: p.winkel || r.winkel_code, taal: p.taal || r.taal, aanbod: p.aanbod });
    const bad = Object.keys(v.fouten).filter(k => k === 'winkel' || k === 'taal' || k.indexOf('aanbod.') === 0);
    if (bad.length) throw new Error('Controleer: ' + N.foutenTekst(Object.fromEntries(bad.map(k => [k, v.fouten[k]]))));
    await N.bijwerken(r.id, { aanbod: v.schoon.aanbod, winkel_code: v.schoon.winkel, taal: v.schoon.taal });
    await logActie({ door: g.email, actie: 'wijzig', bron: 'medewerker', veld: 'aanbod', naam, nieuw: JSON.stringify(v.schoon.aanbod).slice(0, 300), details: 'winkel ' + v.schoon.winkel + ' · ' + v.schoon.taal });
    return { bericht: 'Aanbod van ' + naam + ' bijgewerkt.' };
  }
  if (actie === 'intrekken') {
    if (['ingetrokken', 'uit_dienst'].includes(r.status)) throw new Error('Al afgesloten.');
    const reden = String(p.reden || '').trim().slice(0, 300);
    if (!reden) throw new Error('Geef een reden op.');
    const pad = (r.id_bestanden || []).map(b => b.pad);
    if (pad.length) await require('./_lib/auth').admin().storage.from(ID.BUCKET).remove(pad).catch(e => console.warn('ID opruimen:', e.message));
    await N.bijwerken(r.id, { status: 'ingetrokken', ingetrokken_op: new Date().toISOString(), ingetrokken_door: g.email, ingetrokken_reden: reden, id_bestanden: [], id_type: null, id_ontvangen_op: null });
    await logActie({ door: g.email, actie: 'intrekken', bron: 'medewerker', veld: 'status', naam, nieuw: 'ingetrokken', details: reden + (pad.length ? ' · ID-kopie verwijderd' : '') });
    return { bericht: 'Uitnodiging van ' + naam + ' ingetrokken' + (pad.length ? ' en de ID-kopie verwijderd' : '') + '.' };
  }
  if (actie === 'id-bekijken') {
    const b = (r.id_bestanden || []).find(x => x.key === p.key);
    if (!b) throw new Error('Bestand niet gevonden.');
    const url = await ID.signedUrl(b.pad, 120);
    await logActie({ door: g.email, actie: 'bekijk', bron: 'medewerker', veld: 'id-kopie', naam, nieuw: b.key, details: 'Getekende link 120 s' });
    return { url, mime: b.mime };
  }
  throw new Error('Onbekende actie.');
});
