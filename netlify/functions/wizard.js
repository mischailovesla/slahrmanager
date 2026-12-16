// ============================================================
// v0.65.0: publieke kant van de onboarding-wizard (public/wizard.html). Geen login; beveiligd met het getekende token uit de mail.
// Het token is hetzelfde als bij de losse links (soort 'loon') plus m = id van het medewerkerrecord.
//   POST { t }                                  -> { naam, taal, winkel, stappen:{gegevens,id,loon}, links:{gegevens,loon}, soorten, id }
//   POST { t, stap:'id-start', type, key, naam, mime, bytes } -> { pad, token, bucket }  (getekende upload-URL)
//   POST { t, stap:'id-klaar', type, bestanden:[{key,pad,naam_orig,bytes,mime}] }  -> registreert de ID-kopie
// ============================================================
const { json, body, logActie } = require('./_lib/auth');
const U = require('./_lib/uploads');
const N = require('./_lib/nieuwemw');
const ID = require('./_lib/identiteit');

async function medewerker(tok) {
  if (!tok.m) throw new Error('Deze link hoort niet bij de wizard. · This link is not for the wizard.');
  const r = await N.laad(String(tok.m));
  if (!r) throw new Error('Deze uitnodiging bestaat niet meer. · This invitation no longer exists.');
  if (['ingetrokken', 'uit_dienst'].includes(r.status)) throw new Error('Deze uitnodiging is niet meer geldig. Neem contact op met HR. · This invitation is no longer valid. Please contact HR.');
  return r;
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, body: '' };
  if (event.httpMethod !== 'POST') return json(405, { success: false, bericht: 'Gebruik POST' });
  try {
    const p = body(event);
    const tok = U.leesToken(p.t);
    const r = await medewerker(tok);
    if (!p.stap) {
      const [x] = await N.synchroniseer([r]);
      return json(200, { success: true, naam: N.naamVan(x), voornaam: x.voornaam, taal: x.taal, winkel: x.winkel_code, status: x.status, stappen: x.voortgang,
        links: { gegevens: '/indienst.html?t=' + encodeURIComponent(p.t), loon: '/loonheffing.html?t=' + encodeURIComponent(p.t) },
        soorten: Object.keys(ID.SOORTEN).map(k => ({ code: k, label: ID.SOORTEN[k].label, labelEN: ID.SOORTEN[k].labelEN, bestanden: ID.SOORTEN[k].bestanden })),
        retour: x.id_retour_reden || '', id: { type: x.id_type, aantal: (x.id_bestanden || []).length, compleet: ID.compleet(x) } });
    }
    if (p.stap === 'id-start') {
      if (!ID.SOORTEN[p.type]) throw new Error('Kies eerst het soort identiteitsbewijs. · Choose the type of ID first.');
      return json(200, Object.assign({ success: true }, await ID.startUpload(r, p.key, { naam: p.naam, mime: p.mime, bytes: p.bytes })));
    }
    if (p.stap === 'id-klaar') {
      const ip = (event.headers || {})['x-nf-client-connection-ip'] || (event.headers || {})['client-ip'] || null;
      const reg = await ID.registreer(r, p.type, p.bestanden);
      await logActie({ door: 'wizard:' + r.email, actie: 'upload', bron: 'medewerker', veld: 'id-kopie', naam: N.naamVan(r), nieuw: r.id, details: ID.SOORTEN[p.type].label + ' · ' + reg.id_bestanden.length + ' bestand(en)' + (ip ? ' · ip ' + ip : '') });
      const [x] = await N.synchroniseer([Object.assign({}, r, { id_type: reg.id_type, id_bestanden: reg.id_bestanden })]);
      return json(200, { success: true, compleet: ID.compleet(x), stappen: x.voortgang });
    }
    return json(400, { success: false, bericht: 'Onbekende stap' });
  } catch (e) {
    console.warn('wizard:', e.message);
    return json(400, { success: false, bericht: e.message || String(e) });
  }
};
