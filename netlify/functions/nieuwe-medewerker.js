// ============================================================
// v0.65.0: HR-kant van "Nieuwe medewerker" (tab Instroom). Beveiligd (HR-login).
//   GET                                   -> { medewerkers:[{... voortgang}], winkels, functies, vormen, duren }
//   POST { actie:'aanmaken', ...velden, preview? }   -> maakt het record, de loonheffingsrij en verstuurt de wizard-mail
//   POST { actie:'herinneren', id }       -> stuurt direct een herinnering
//   POST { actie:'afzender', naam } -> naam onder de welkomstmail en de mail na het tekenen (hr_instellingen)
//   POST { actie:'bewerken', id, aanbod } -> aanbod aanpassen (functie, start, vorm, uren, duur)
//   POST { actie:'intrekken', id, reden } -> uitnodiging intrekken (verwijdert ook de ID-kopie)
//   POST { actie:'shiftbase-plan', id }   -> controlescherm: wat er in Shiftbase komt (schrijft niets)
//   POST { actie:'shiftbase-zetten', id, controle, uitnodigen } -> maakt het account + contract aan in Shiftbase
//   POST { actie:'shiftbase-koppelen', id } -> koppelt aan een al bestaand actief account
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
const NC = require('./_lib/nieuwcontract');
const CM = require('./_lib/contractmaatwerk');
const P = require('./_lib/pdf');
const D = require('./_lib/datum');
const I = require('./_lib/indienst');
const IC = require('./_lib/indienstcontrole');
const SI = require('./_lib/salarisinzage');
const SN = require('./_lib/shiftbasenieuw');

// v0.67.9: startdatum uit het aanbod als dd-mm-jjjj (vorm van het indienstformulier), voor de controle van het verblijfsdocument
const startNL = r => N.nlDatum((r.aanbod || {}).startdatum);
const vbTekst = lijst => lijst.map(x => x.label + ' - ' + x.tekst).join(' | ');
// Salaris afschermen, zelfde regel als Contract op maat (_lib/salarisinzage.js)
function schermAf(uit, magZien) {
  if (magZien) return uit;
  if (uit.samenvatting) uit.samenvatting = SI.verberg(uit.samenvatting);
  if (uit.loon) uit.loon = { soort: uit.loon.soort, bron: '', bedrag: '' };
  return uit;
}

// Contract opbouwen uit het record + de gegevens uit de wizard. Geeft { f, b, png } of gooit een fout met uitleg.
async function contractBouwen(r, p) {
  const gegevens = await I.gegevensVan(N.naamVan(r), r.email).catch(() => null);
  const opties = { bedrag: p.bedrag, uurloon: p.uurloon, maanden: p.maanden, proeftijd: p.proeftijd, einddatum: p.einddatum, teken: p.teken };
  const f = NC.formulier(r, gegevens, opties);
  if (f.fouten.length) throw new Error(f.fouten.join(' '));
  if (p.test) f.p.naam = 'TEST ' + f.p.naam;
  f.p._huisregels = await require('./_lib/shiftbasetemplates').huisregels();
  let png = null;
  if (f.p.werkgeverTekent) { png = require('./_lib/brieftemplates').handtekening(); if (!png) throw new Error('Geen handtekening beschikbaar: kies "Niet digitaal".'); }
  const b = CM.bouw(f.p);
  if (b.fouten.length) throw new Error(b.fouten.join(' '));
  return { f, b, png, gegevens };
}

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
  const mail = herinnering ? N.herinneringMail(r, link, N.openStappen(v)) : N.uitnodigingMail(r, link, await N.afzender());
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

function openbaar(r, magZien, formulieren) {
  const aanbod = Object.assign({}, r.aanbod || {}), bedragBekend = !!aanbod.bedrag; if (!magZien) delete aanbod.bedrag;
  let verblijf = null;
  if (formulieren) {
    const vb = IC.verblijfBlokkadeUit(formulieren, N.naamVan(r), r.email, new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Amsterdam' })), startNL(r));
    if (vb.redenen.length || vb.aandacht.length) verblijf = { blokkade: vb.redenen, aandacht: vb.aandacht };
  }
  return { fulltime: CM.fulltimeVan((require('./_lib/config').WINKEL_BV_MAP[r.winkel_code] || {}).bv), bedragBekend, verblijf, id: r.id, naam: N.naamVan(r), voornaam: r.voornaam, tussenvoegsel: r.tussenvoegsel, achternaam: r.achternaam, email: r.email, taal: r.taal, winkel: r.winkel_code, aanbod,
    status: r.status, voortgang: r.voortgang, id_type: r.id_type, id_bestanden: (r.id_bestanden || []).map(b => ({ key: b.key, naam_orig: b.naam_orig, bytes: b.bytes, mime: b.mime })),
    id_ontvangen_op: r.id_ontvangen_op, uitgenodigd_op: r.uitgenodigd_op, laatste_herinnering: r.laatste_herinnering, aantal_herinneringen: r.aantal_herinneringen || 0, gegevens_binnen_op: r.gegevens_binnen_op, aangemaakt_door: r.aangemaakt_door,
    id_geldig_tot: r.id_geldig_tot, id_verloop: ID.verloopStatus(r.id_geldig_tot), id_gecontroleerd_op: r.id_gecontroleerd_op, id_gecontroleerd_door: r.id_gecontroleerd_door, id_origineel_gezien_op: r.id_origineel_gezien_op,
    id_retour_reden: r.id_retour_reden, uit_dienst_op: r.uit_dienst_op, id_bewaren_tot: r.id_bewaren_tot, contract_verstuurd_op: r.contract_verstuurd_op, contract_getekend_op: r.contract_getekend_op, contract_samenvatting: magZien ? r.contract_samenvatting : SI.verberg(r.contract_samenvatting), shiftbase_id: r.shiftbase_id || null, shiftbase_op: r.shiftbase_op || null, id_opruimen: !!(r.id_bestanden || []).length && ID.opruimenKan(r.id_bewaren_tot) };
}

exports.handler = beveiligd('nieuwe-medewerker', async (event, g) => {
  const meta = { winkels: N.WINKELS(), functies: N.FUNCTIES, vormen: N.VORMEN, duren: N.DUREN };
  if (event.httpMethod === 'GET') {
    const rijen = await N.synchroniseer(await N.lijst(false));
    const magZien = await SI.mag(g.email);
    let formulieren = null; try { if (rijen.length) formulieren = await IC.laadFormulieren(); } catch (e) { console.warn('verblijf in lijst:', e.message); }
    return Object.assign({ afzender: await N.afzender(), medewerkers: rijen.map(r => openbaar(r, magZien, formulieren)), salarisInzage: magZien, verblijfFout: rijen.length > 0 && !formulieren }, meta);
  }
  if (event.httpMethod !== 'POST') throw new Error('Gebruik GET of POST');
  const p = body(event), actie = p.actie || 'aanmaken';

  if (actie === 'afzender') {   // v0.68.3: naam onder de welkomstmail en de mail na het tekenen
    const oud = await N.afzender(), nieuw = N.afzenderOk(p.naam);
    await require('./_lib/instellingen').schrijf(N.AFZENDER_SLEUTEL, nieuw, g.email);
    await logActie({ door: g.email, actie: 'wijzig', bron: 'medewerker', veld: 'welkom_afzender', oud, nieuw, details: 'Naam onder de welkomstmails' });
    return { bericht: 'Opgeslagen: nieuwe welkomstmails worden ondertekend door ' + nieuw + '.', afzender: nieuw };
  }

  if (actie === 'aanmaken') {
    const v = N.valideer(p);
    if (v.ok) { const d = await N.dubbel(v.schoon.email); if (d) { v.ok = false; v.fouten.email = 'dubbel'; } }
    if (!v.ok) throw new Error('Controleer: ' + N.foutenTekst(v.fouten));
    const tijdelijk = { id: '00000000-0000-0000-0000-000000000000', voornaam: v.schoon.voornaam, tussenvoegsel: v.schoon.tussenvoegsel, achternaam: v.schoon.achternaam, taal: v.schoon.taal, winkel_code: v.schoon.winkel };
    if (p.preview) { const m = N.uitnodigingMail(tijdelijk, N.wizardLink(tijdelijk), await N.afzender()); return { preview: true, subject: m.subject, html: m.html, text: m.text }; }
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
    const v = N.valideer({ voornaam: r.voornaam, achternaam: r.achternaam, email: r.email, winkel: p.winkel || r.winkel_code, taal: p.taal || r.taal, aanbod: Object.assign({}, p.aanbod, p.aanbod && p.aanbod.bedrag === undefined && r.aanbod && r.aanbod.bedrag ? { bedrag: r.aanbod.bedrag } : {}) });
    const bad = Object.keys(v.fouten).filter(k => k === 'winkel' || k === 'taal' || k.indexOf('aanbod.') === 0);
    if (bad.length) throw new Error('Controleer: ' + N.foutenTekst(Object.fromEntries(bad.map(k => [k, v.fouten[k]]))));
    await N.bijwerken(r.id, { aanbod: v.schoon.aanbod, winkel_code: v.schoon.winkel, taal: v.schoon.taal });
    await logActie({ door: g.email, actie: 'wijzig', bron: 'medewerker', veld: 'aanbod', naam, nieuw: JSON.stringify(Object.assign({}, v.schoon.aanbod, { bedrag: undefined })).slice(0, 300), details: 'winkel ' + v.schoon.winkel + ' · ' + v.schoon.taal });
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
  if (actie === 'controleren') {
    if (!ID.compleet(r)) throw new Error('De ID-kopie is nog niet compleet.');
    if (['ingetrokken', 'uit_dienst'].includes(r.status)) throw new Error('Deze medewerker is afgesloten.');
    const dt = N.datumOk(p.geldig_tot);
    if (!dt) throw new Error('Vul de geldig-tot-datum van het document in (dd-mm-jjjj).');
    const geldig = N.iso(dt), start = (r.aanbod || {}).startdatum;
    if (ID.verloopStatus(geldig) === 'verlopen') throw new Error('Dit document is al verlopen: vraag de medewerker om een geldig document (gebruik Retour).');
    if (start && geldig < start) throw new Error('Het document verloopt vóór de startdatum (' + N.nlDatum(start) + '): gebruik Retour.');
    const t = new Date().toISOString();
    const upd = { id_geldig_tot: geldig, id_gecontroleerd_op: t, id_gecontroleerd_door: g.email };
    if (['uitgenodigd', 'gegevens_binnen'].includes(r.status)) upd.status = 'gecontroleerd';
    await N.bijwerken(r.id, upd);
    await logActie({ door: g.email, actie: 'controle', bron: 'medewerker', veld: 'id-kopie', naam, nieuw: 'geldig tot ' + geldig, details: ID.SOORTEN[r.id_type].label + ' gecontroleerd' });
    const wrn = ID.verloopStatus(geldig) === 'binnenkort' ? ' Let op: het document verloopt binnen 3 maanden.' : '';
    return { bericht: 'ID van ' + naam + ' gecontroleerd (geldig tot ' + N.nlDatum(geldig) + ').' + wrn };
  }
  if (actie === 'retour') {
    const reden = String(p.reden || '').trim().slice(0, 300);
    if (!reden) throw new Error('Geef een reden op (bijvoorbeeld: foto onscherp, achterkant ontbreekt).');
    if (['ingetrokken', 'uit_dienst'].includes(r.status)) throw new Error('Deze medewerker is afgesloten.');
    const verwijderd = await ID.verwijderBestanden(r);
    const t = new Date().toISOString();
    await N.bijwerken(r.id, { id_bestanden: [], id_type: null, id_ontvangen_op: null, id_geldig_tot: null, id_gecontroleerd_op: null, id_gecontroleerd_door: null, id_origineel_gezien_op: null, id_origineel_gezien_door: null,
      id_retour_reden: reden, id_retour_op: t, status: 'uitgenodigd', uitgenodigd_op: t, aantal_herinneringen: 0, laatste_herinnering: null, gegevens_binnen_op: null });
    const m = N.retourMail(r, N.wizardLink(r), reden);
    let mailFout = ''; try { const rid = await M.verstuur({ to: r.email, subject: m.subject, text: m.text, html: m.html, tags: [{ name: 'bron', value: 'wizard' }, { name: 'type', value: 'id-retour' }] });
      await M.logMail({ door: g.email, bron: 'wizard', type: 'id-retour', naar: r.email, naam, onderwerp: m.subject, taal: r.taal, rij: r.loonheffing_rij || null, resend_id: rid }); } catch (e) { mailFout = e.message; }
    await logActie({ door: g.email, actie: 'retour', bron: 'medewerker', veld: 'id-kopie', naam, nieuw: 'uitgenodigd', details: reden + (verwijderd ? ' · ' + verwijderd + ' bestand(en) verwijderd' : '') });
    return { bericht: mailFout ? 'ID teruggestuurd, maar de mail is NIET verstuurd: ' + mailFout : 'ID van ' + naam + ' teruggestuurd met reden; de medewerker heeft een mail gekregen.' };
  }
  if (actie === 'dag1-link') {
    if (['ingetrokken', 'uit_dienst'].includes(r.status)) throw new Error('Deze medewerker is afgesloten.');
    await logActie({ door: g.email, actie: 'link', bron: 'medewerker', veld: 'dag1-link', naam, nieuw: r.id, details: 'Link voor store manager aangemaakt (' + N.DAG1_DAGEN + ' dagen geldig)' });
    return { url: require('./_lib/uploads').site() + '/id-gezien.html?t=' + N.maakDag1Token(r), dagen: N.DAG1_DAGEN };
  }
  if (actie === 'uit-dienst') {
    const dt = N.datumOk(p.datum); if (!dt) throw new Error('Vul de uitdienstdatum in (dd-mm-jjjj).');
    if (['ingetrokken', 'uit_dienst'].includes(r.status)) throw new Error('Al afgesloten.');
    const d = N.iso(dt), tot = ID.bewaarTot(d);
    await N.bijwerken(r.id, { status: 'uit_dienst', uit_dienst_op: d, id_bewaren_tot: tot });
    await logActie({ door: g.email, actie: 'uit-dienst', bron: 'medewerker', veld: 'status', naam, nieuw: d, details: 'ID-kopie bewaren tot ' + N.nlDatum(tot) });
    return { bericht: naam + ' staat uit dienst per ' + N.nlDatum(d) + '. De ID-kopie mag bewaard blijven tot ' + N.nlDatum(tot) + '.' };
  }
  if (actie === 'id-opruimen') {
    if (!ID.opruimenKan(r.id_bewaren_tot)) throw new Error('De bewaartermijn is nog niet verstreken' + (r.id_bewaren_tot ? ' (tot ' + N.nlDatum(r.id_bewaren_tot) + ')' : ' en er is geen uitdienstdatum') + '.');
    const n = await ID.verwijderBestanden(r);
    await N.bijwerken(r.id, { id_bestanden: [], id_type: null, id_verwijderd_op: new Date().toISOString() });
    await logActie({ door: g.email, actie: 'verwijder', bron: 'medewerker', veld: 'id-kopie', naam: '', nieuw: r.id, details: n + ' bestand(en) na bewaartermijn' });
    return { bericht: 'ID-kopie van ' + naam + ' verwijderd (' + n + ' bestand(en)).' };
  }
  if (actie === 'contract-voorbeeld' || actie === 'contract-versturen') {
    if (['ingetrokken', 'uit_dienst'].includes(r.status)) throw new Error('Deze medewerker is afgesloten.');
    const test = !!p.test;
    // v0.68.1: contracturen direct in het contractpaneel; worden bij het echte versturen in het aanbod bewaard
    if ((r.aanbod || {}).vorm === 'vaste_uren' && p.uren !== undefined) r.aanbod = Object.assign({}, r.aanbod, { uren: NC.urenUit(p.uren) });
    if (actie === 'contract-versturen' && !test && !['gecontroleerd', 'contract_verstuurd'].includes(r.status)) throw new Error('Controleer eerst de ID-kopie (status "Gecontroleerd") voordat je het echte contract verstuurt. Testen naar jezelf kan altijd.');
    if (actie === 'contract-versturen' && !test && r.status === 'contract_verstuurd' && !p.opnieuw) throw new Error('Het contract is al verstuurd. Vink "opnieuw versturen" aan als je het echt nog een keer wilt sturen.');
    const magZien = await SI.mag(g.email), echt = actie === 'contract-versturen' && !test;
    // v0.67.12: eerst kijken of de database klaar is; anders gaat de mail weg en kan de status niet worden bewaard
    if (echt && !('contract_rij' in r && 'contract_gegevens' in r)) throw new Error('Het contract is NIET verstuurd: de database mist nog kolommen. Voer 0030_medewerkers_contract.sql en 0031_medewerkers_shiftbase.sql uit in de Supabase SQL Editor.');
    // Een al vastgelegd maandbedrag is niet via een voorbeeld of test op te vragen zonder salarisinzage
    if (!magZien && !echt && !p.bedrag && (r.aanbod || {}).bedrag && (r.aanbod || {}).vorm !== 'oproep') await SI.eis(g.email, 'Dit contract');
    // v0.67.9: Wet arbeid vreemdelingen, zelfde blokkade als Contract op maat. Lukt de controle niet, dan gaat er geen echt contract uit.
    const vb = await IC.verblijfBlokkade(naam, r.email, startNL(r)), reden = String(p.verblijfReden || '').trim();
    if (echt && (vb.fout || !vb.bekend)) throw new Error('Het verblijfsdocument kon niet worden gecontroleerd (indienstformulier niet gevonden of niet leesbaar). Het contract is niet verstuurd; probeer het opnieuw.');
    if (echt && vb.redenen.length && reden.length < 10) throw new Error('Niet versturen: volgens het indienstformulier mag ' + naam + ' niet (zonder tewerkstellingsvergunning) bij SLA werken. ' + vbTekst(vb.redenen) + ' Klopt dat niet? Laat het formulier retour sturen. Wil je toch versturen, vul dan een reden in (minimaal 10 tekens); die komt in het logboek.');
    const { f, b, png } = await contractBouwen(r, Object.assign({}, p, { test }));
    const pdf = await P.maakOpgemaakteBrief(b.tekst, { titel: b.titel, handtekening: png });
    const bestandsnaam = 'Arbeidsovereenkomst_' + D.veiligeNaam(b.c.naam) + '.pdf';
    const let_op = (vb.redenen.length ? ['NIET VERSTUREN: ' + vbTekst(vb.redenen)] : []).concat(vb.fout ? ['Het verblijfsdocument kon niet worden gecontroleerd.'] : [], vb.aandacht.map(x => x.label + ': ' + x.tekst), f.let_op || [], b.let_op || []);
    const info = schermAf({ samenvatting: b.samenvatting, let_op, loon: f.loon, proeftijd: f.proeftijd, einddatum: f.einddatum, verblijfBlokkade: vb.redenen.length > 0 }, magZien);
    const logSamenvatting = SI.verberg(b.samenvatting);   // het logboek is voor iedereen van HR leesbaar
    if (actie === 'contract-voorbeeld') { await logActie({ door: g.email, actie: 'document', bron: 'medewerker', veld: 'contract-voorbeeld', naam, details: logSamenvatting }); return Object.assign({ pdf: pdf.toString('base64'), bestandsnaam }, info); }
    const to = test ? g.email : r.email;
    const cmod = require('./contract-maatwerk'), link = require('./_lib/uploads').uploadLink('contract', b.c.naam);
    const subject = (test ? '[TEST] ' : '') + 'Je arbeidsovereenkomst bij ' + b.c.bv + ' - graag ondertekenen';
    const resendId = await M.verstuur({ to, subject, text: cmod.mailPlain(b.c.naam, b.c.functie, b.c.bv, link), html: cmod.mailHtml(b.c.naam, b.c.functie, b.c.bv, link),
      attachments: [{ filename: bestandsnaam, content: pdf.toString('base64') }], tags: [{ name: 'bron', value: 'medewerker-contract' }] });
    let rij = null;
    if (!test) rij = await S.logBrief({ naam: b.c.naam, email: to, bv: b.c.bv, categorie: 'Contract op maat', onderwerp: b.titel + ' (' + b.samenvatting + ')', tekst: CM.redigeer(b.tekst), metPdf: true }, D.stempel());
    try { await require('./_lib/ondertekening').aanmaken({ soort: 'contract', type: 'contract-nieuw', titel: (test ? '[TEST] ' : '') + b.titel, naam: b.c.naam, email: to, rij, taal: 'NL', pdf, door: g.email }); }
    catch (e) { console.warn('ondertekening aanmaken:', e.message); }
    await M.logMail({ door: g.email, bron: 'medewerker-contract', type: test ? 'contract-test' : 'contract', naar: to, naam: b.c.naam, onderwerp: subject, taal: 'NL', rij, resend_id: resendId });
    await logActie({ door: g.email, actie: 'mail', bron: 'medewerker', veld: test ? 'contract-test' : 'contract', rij, naam, nieuw: to, details: logSamenvatting });
    if (echt && vb.redenen.length) await logActie({ door: g.email, actie: 'wijzig', bron: 'medewerker', veld: 'verblijf-blokkade-genegeerd', rij, naam, nieuw: reden.slice(0, 200), details: 'Contract verstuurd ondanks verblijfssignaal: ' + vbTekst(vb.redenen) });
    if (!test) await N.bijwerken(r.id, { aanbod: Object.assign({}, r.aanbod || {}, { einddatum: f.einddatum || '' }, f.p.bedrag && f.p.vorm !== 'oproep' ? { bedrag: String(f.p.bedrag) } : {}), status: 'contract_verstuurd', contract_rij: rij, contract_verstuurd_op: new Date().toISOString(), contract_samenvatting: b.samenvatting.slice(0, 300) });
    // v0.67.11: bewaren wat er in het verstuurde contract staat, voor "Zet in Shiftbase". Apart, zodat een ontbrekende migratie de status niet tegenhoudt.
    if (!test) await N.bijwerken(r.id, { contract_gegevens: { functie: (r.aanbod || {}).functie, vorm: f.p.vorm, uren: f.p.uren, loonsoort: f.p.loonsoort, bedrag: String(f.p.bedrag), start: f.p.startdatum, eind: f.einddatum || '' } })
      .catch(e => { console.warn('contract_gegevens:', e.message); info.let_op = (info.let_op || []).concat('De gegevens voor Shiftbase zijn niet bewaard (migratie 0031 gedraaid?).'); });
    return Object.assign({ bericht: test ? 'TESTcontract verstuurd naar ' + to + ' (jezelf). Open de mail, onderteken met de link en kijk of alles klopt. De status van ' + naam + ' is niet gewijzigd.' : 'Contract verstuurd naar ' + to + ' (met link om digitaal te ondertekenen).' }, info);
  }
  if (actie === 'shiftbase-plan' || actie === 'shiftbase-zetten' || actie === 'shiftbase-koppelen') {
    const [x] = await N.synchroniseer([r]);
    if (x.shiftbase_id) throw new Error(naam + ' staat al in Shiftbase (id ' + x.shiftbase_id + ').');
    if (x.status !== 'getekend') throw new Error('Dit kan pas als het contract getekend is.');
    const gegevens = await I.gegevensVan(naam, r.email).catch(() => null);
    const pl = SN.plan(x, gegevens, await SN.haal());
    const klaar = (id, uitleg) => N.bijwerken(r.id, { shiftbase_id: String(id), shiftbase_op: new Date().toISOString(), shiftbase_door: g.email, shiftbase_bezig_op: null, status: 'klaar_voor_rooster' })
      .then(() => logActie({ door: g.email, actie: 'aanmaken', bron: 'medewerker', veld: 'shiftbase', naam, nieuw: String(id), details: uitleg }));
    if (actie === 'shiftbase-koppelen') {
      if (!pl.bestaat || !pl.bestaat.actief) throw new Error('Er is geen actief account in Shiftbase om aan te koppelen.');
      await klaar(pl.bestaat.id, 'Gekoppeld aan bestaand account ' + pl.bestaat.naam);
      return { bericht: naam + ' is gekoppeld aan het bestaande account in Shiftbase. Controleer daar zelf het contract en het uurloon.' };
    }
    const magZien = await SI.mag(g.email);
    if (actie === 'shiftbase-plan') return { fouten: pl.fouten, let_op: pl.let_op, bestaat: pl.bestaat, controle: pl.controle, toon: (pl.toon || []).map(t => t[0] === 'Uurloon' && !magZien ? [t[0], '€ •••'] : t) };
    if (pl.fouten.length) throw new Error(pl.fouten.join(' '));
    if (!p.controle || p.controle !== pl.controle) throw new Error('De gegevens zijn veranderd sinds het controlescherm. Open het controlescherm opnieuw.');
    // Slot: maar één aanvraag tegelijk (na 5 minuten vervalt het, als een aanvraag is afgebroken)
    const db = require('./_lib/auth').admin(), nuIso = new Date().toISOString();
    const { data: slot, error: se } = await db.from('hr_medewerkers').update({ shiftbase_bezig_op: nuIso }).eq('id', r.id).is('shiftbase_id', null).or('shiftbase_bezig_op.is.null,shiftbase_bezig_op.lt.' + new Date(Date.now() - 3e5).toISOString()).select('id');
    if (se) throw new Error('hr_medewerkers: ' + se.message + ' (migratie 0031 gedraaid?)');
    if (!(slot || []).length) throw new Error('Deze medewerker wordt al in Shiftbase gezet. Wacht even en ververs de lijst.');
    let id = '';
    try { const d = await SN.post('users', pl.payload); id = String((d.User || {}).id || ''); if (!id) throw new Error('Shiftbase gaf geen medewerker-id terug.'); }
    catch (e) {
      // Onbekende uitkomst (time-out): kijken of het account er toch staat, nooit blind opnieuw proberen
      if (!e.zeker) { const na = await SN.haal().then(sb => SN.plan(x, gegevens, sb)).catch(() => null); if (na && na.bestaat && na.bestaat.actief) id = na.bestaat.id; else if (!na) throw new Error('Shiftbase reageerde niet goed (' + e.message + '). Kijk in Shiftbase of ' + naam + ' er al staat voordat je het opnieuw probeert.'); }
      if (!id) { await N.bijwerken(r.id, { shiftbase_bezig_op: null }).catch(() => {}); throw new Error('Niet in Shiftbase gezet. ' + e.message); }
    }
    let staart = '';
    try { await klaar(id, 'Account en contract aangemaakt in Shiftbase, start ' + N.nlDatum(x.contract_gegevens.start)); } catch (e) { console.warn('shiftbase_id bewaren:', e.message); staart = ' Let op: het dashboard kon dit niet vastleggen (' + e.message + '). Klik niet opnieuw op aanmaken, maar op Koppelen.'; }
    if (p.uitnodigen) { try { await SN.post('users/invite', { ids: [Number(id)] }); staart = ' De uitnodiging van Shiftbase is verstuurd.' + staart; } catch (e) { staart = ' De uitnodiging is NIET verstuurd (' + e.message + '); doe dat in Shiftbase.' + staart; } }
    await require('./_lib/shiftbase').verversKopie().catch(e => console.warn('shiftbase-kopie:', e.message)); // v0.72.0: pas nadat het id is bewaard
    return { bericht: naam + ' staat in Shiftbase.' + staart, shiftbase_id: id };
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
