// ============================================================
// v0.66.0: dag 1, store manager: "ik heb het originele identiteitsbewijs gezien". Publiek, beveiligd met een getekende link (soort idgezien).
//   POST { t }                    -> { naam, winkel, gezien, gezienOp, gecontroleerd }
//   POST { t, stap:'bevestig' }   -> zet id_origineel_gezien_op (eenmalig) en logt
// Er worden geen documenten of gegevens getoond, alleen de naam.
// ============================================================
const { json, body, logActie } = require('./_lib/auth');
const N = require('./_lib/nieuwemw');
const C = require('./_lib/config');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, body: '' };
  if (event.httpMethod !== 'POST') return json(405, { success: false, bericht: 'Gebruik POST' });
  try {
    const p = body(event), tok = N.leesDag1Token(p.t);
    const r = await N.laad(String(tok.m));
    if (!r || ['ingetrokken', 'uit_dienst'].includes(r.status)) throw new Error('Deze link is niet meer geldig.');
    const w = C.WINKEL_BV_MAP[r.winkel_code];
    if (p.stap === 'bevestig') {
      if (r.id_origineel_gezien_op) return json(200, { success: true, al: true, gezienOp: r.id_origineel_gezien_op });
      const ip = (event.headers || {})['x-nf-client-connection-ip'] || (event.headers || {})['client-ip'] || null, t = new Date().toISOString();
      await N.bijwerken(r.id, { id_origineel_gezien_op: t, id_origineel_gezien_door: 'store manager (link)' + (ip ? ' ip ' + ip : '') });
      await logActie({ door: 'idgezien:' + r.winkel_code, actie: 'bevestig', bron: 'medewerker', veld: 'id-origineel-gezien', naam: N.naamVan(r), nieuw: t, details: 'Store manager bevestigt origineel ID gezien' + (ip ? ' · ip ' + ip : '') });
      return json(200, { success: true, gezienOp: t });
    }
    return json(200, { success: true, naam: N.naamVan(r), winkel: w ? w.naam : r.winkel_code, gezien: !!r.id_origineel_gezien_op, gezienOp: r.id_origineel_gezien_op });
  } catch (e) { return json(400, { success: false, bericht: e.message || String(e) }); }
};
