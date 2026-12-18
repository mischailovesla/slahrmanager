// ============================================================
// v0.35.0: publiek endpoint voor het digitale indiensttredingsformulier (geen login; het getekende
// loonheffings-token uit de welkomstmail bepaalt voor wie het is).
//   POST { t }                    -> { naam, winkels, voorinvullen }
//   POST { t, stap:'verstuur', gegevens } -> valideert, maakt de PDF, zet hem in het dossier
// ============================================================
const { json, body, logActie } = require('./_lib/auth');
const U = require('./_lib/uploads');
const I = require('./_lib/indienst');

// v0.67.2: het wizard-record bij dit token (alleen als het token een medewerker-id m heeft en de naam klopt)
async function wizardRecord(tok) {
  if (!tok || !tok.m) return null;
  try { const N = require('./_lib/nieuwemw'), r = await N.laad(String(tok.m)); return r && !['ingetrokken', 'uit_dienst'].includes(r.status) ? r : null; } catch (e) { return null; }
}
exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, body: '' };
  if (event.httpMethod !== 'POST') return json(405, { success: false, bericht: 'Gebruik POST' });
  try {
    const p = body(event), tok = U.leesToken(p.t);
    if (tok.s !== 'loon') throw new Error('Ongeldige link.');
    if (!p.stap) {
      // v0.35.1: teruggestuurd door HR → reden tonen en het vorige webformulier (zonder BSN/IBAN) vooraf invullen
      let retour = null, vorig = null;
      try { const x = await I.retourVoor(tok.n); if (x) retour = { reden: x.reden, velden: [].concat(...(x.velden || []).map(k => (I.RETOUR_VELDEN[k] || { velden: [] }).velden)) }; } catch (e) { retour = null; }
      // v0.38.3: alleen bij een retour vooraf invullen, en nooit als het vorige formulier op een andere naam staat (AVG)
      try { vorig = retour ? await I.gegevensVan(tok.n, '') : null; } catch (e) { vorig = null; }
      if (vorig && !require('./_lib/util').naamPast([vorig.voornaam, vorig.tussenvoegsel, vorig.achternaam].filter(Boolean).join(' '), tok.n)) vorig = null;
      let pre = await I.voorinvullen(tok.n), vergrendeld = [];
      // v0.67.2: komt de medewerker uit de wizard (token met m), dan weten we winkel, functie, start en uren al: niet nog eens vragen
      const wz = await wizardRecord(tok);
      if (wz) { const N = require('./_lib/nieuwemw'), a = N.aanbodVoorinvullen(wz); pre = Object.assign(pre, a, { voornaam: wz.voornaam, tussenvoegsel: wz.tussenvoegsel, achternaam: wz.achternaam, email: wz.email }); vergrendeld = Object.keys(a); }
      if (vorig) for (const [k] of I.VELDEN.concat([['straat'], ['huisnummer'], ['toevoeging'], ['nationaliteitAnders']])) if (vorig[k] && !['bsn', 'iban'].includes(k)) pre[k] = /^\d{2}-\d{2}-\d{4}$/.test(vorig[k]) && ['geboortedatum', 'datumIndienst'].includes(k) ? vorig[k].split('-').reverse().join('-') : vorig[k];
      return json(200, { success: true, naam: tok.n, winkels: I.WINKELS.map(w => ({ code: w.code, naam: w.naam })), nationaliteiten: I.NAT.NATIONALITEITEN.map(n => ({ code: n.code, nl: n.nl, en: n.en, euer: n.euer })), voorinvullen: pre, vergrendeld, retour, vorigVerblijf: !!(await I.vorigVerblijf(tok.n).catch(() => null)) });
    }
    // v0.35.2: adres opzoeken bij postcode + huisnummer (PDOK) voor het automatisch invullen van straat en woonplaats
    if (p.stap === 'adres') { const a = await I.zoekAdres(p.postcode, p.huisnummer); return json(200, { success: true, adres: a || null, bereikbaar: a !== undefined }); }
    // v0.35.2: welke velden fout gingen (alleen de veldnamen, nooit de waarden) — om de uitleg te verbeteren
    if (p.stap === 'fouten') { await I.logFouten(tok.n, p.velden, 'browser'); return json(200, { success: true }); }
    // v0.35.3: foto van het verblijfsdocument (alleen voor nationaliteiten buiten EU/EER)
    if (p.stap === 'upload-start') return json(200, Object.assign({ success: true }, await I.startUploadVerblijf(tok, p.key, { naam: p.naam, mime: p.mime, bytes: p.bytes })));
    if (p.stap === 'verstuur') {
      const wz = await wizardRecord(tok);
      if (wz) { const a = require('./_lib/nieuwemw').aanbodVoorinvullen(wz); p.gegevens = Object.assign({}, p.gegevens, a); }   // wat HR heeft vastgelegd kan de medewerker niet wijzigen
      const v = I.valideer(p.gegevens);
      if (v.ok) Object.assign(v.fouten, await I.controleerAdres(v.schoon));
      const sugg = v.fouten._suggestie; delete v.fouten._suggestie;
      if (Object.keys(v.fouten).length) { await I.logFouten(tok.n, Object.keys(v.fouten), 'server'); return json(200, { success: false, fouten: v.fouten, suggestie: sugg ? { woonplaats: sugg } : null, bericht: 'Controleer de gemarkeerde velden.' }); }
      let verblijfBestanden = [];
      if (I.heeftVerblijfNodig(v.schoon)) {
        verblijfBestanden = await I.controleerVerblijfBestanden(tok, p.verblijfBestanden);
        const ret = await I.retourVoor(tok.n).catch(() => null), nieuwNodig = !!(ret && (ret.velden || []).includes('verblijf')); // HR vroeg om een nieuwe foto
        if (!nieuwNodig && !verblijfBestanden.some(b => b.key === 'verblijf')) { const oud = await I.vorigVerblijf(tok.n).catch(() => null); if (oud) verblijfBestanden = oud; }
        if (!verblijfBestanden.some(b => b.key === 'verblijf')) { await I.logFouten(tok.n, ['verblijfVoor'], 'server'); return json(200, { success: false, fouten: { verblijfVoor: 'leeg' }, bericht: 'Upload een foto van je verblijfsdocument.' }); }
        // v0.67.8: bij een verblijfsvergunning staat de arbeidsaantekening op de achterkant: die foto is ook server-side verplicht
        if (v.schoon.verblijf && v.schoon.verblijf.type === 'vergunning' && !verblijfBestanden.some(b => b.key === 'verblijf2')) { await I.logFouten(tok.n, ['verblijfAchter'], 'server'); return json(200, { success: false, fouten: { verblijfAchter: 'leeg' }, bericht: 'Upload ook een foto van de achterkant van je verblijfsdocument.' }); }
      }
      const ip = (event.headers || {})['x-nf-client-connection-ip'] || (event.headers || {})['client-ip'] || null;
      const r = await I.opslaan(tok, v.schoon, { ip, verblijfBestanden });
      // logboek zonder BSN/IBAN
      await logActie({ door: 'indienstformulier:' + (v.schoon.email || tok.n), actie: 'upload', bron: 'loon', veld: 'indienst', naam: tok.n, nieuw: r.id, details: 'Webformulier ingevuld · ' + (r.winkel ? r.winkel.naam : v.schoon.vestiging) + ' · in dienst ' + v.schoon.datumIndienst + ' · ' + v.schoon.uren + ' u/week' });
      return json(200, { success: true });
    }
    return json(400, { success: false, bericht: 'Onbekende stap' });
  } catch (e) {
    console.warn('indienst:', e.message);
    return json(400, { success: false, bericht: e.message || String(e) });
  }
};
