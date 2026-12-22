// ============================================================
// POST /api/shiftbase-contractdiag  { zoek: 'naam of Shiftbase-id' }  (rol admin, alleen lezen)
// Diagnose (v0.63.1): welke velden geeft de Shiftbase-API voor de contracten en bestanden van één medewerker?
// Doel: uitzoeken of "Wachten op handtekening" (e-sign van een contractverlenging) uitleesbaar is.
// Geeft terug: ruwe Contract-records van die medewerker, de bestandslijst (zonder inhoud), een samenvatting van alle veldnamen
// en de uitkomst van een paar alleen-lezen proefvragen naar mogelijke ondertekening-/hiring-endpoints. Er wordt niets gewijzigd.
// ============================================================
const { beveiligd, body, logActie } = require('./_lib/auth');
const SB = require('./_lib/shiftbase');
const { normNaam } = require('./_lib/util');

const naamVan = u => ((u.first_name || '') + ' ' + (u.prefix ? u.prefix + ' ' : '') + (u.last_name || '')).replace(/\s+/g, ' ').trim();
const rec = (r, k) => (r && r[k]) || r || {};
const sleutels = lijst => { const s = {}; lijst.forEach(o => Object.keys(o || {}).forEach(k => { s[k] = (s[k] || 0) + 1; })); return s; };
// Een proefvraag: alleen status en de bovenste veldnamen, nooit een hele lijst gegevens
async function probeer(pad) {
  try { const d = await SB.sbGet(pad); const l = Array.isArray(d) ? d : [d]; return { pad, ok: true, aantal: Array.isArray(d) ? d.length : 1, velden: Object.keys(rec(l[0], Object.keys(l[0] || {})[0]) || {}).slice(0, 40), eerste: Object.keys(l[0] || {}).slice(0, 10) }; }
  catch (e) { return { pad, ok: false, fout: e.message }; }
}

exports.handler = beveiligd('shiftbase-contractdiag', async (event, g) => {
  if (event.httpMethod !== 'POST') throw new Error('Gebruik POST');
  if (g.rol !== 'admin') throw new Error('Alleen beheerders.');
  const zoek = String(body(event).zoek || '').trim();
  if (!zoek) throw new Error('Vul een naam of Shiftbase-id in.');
  const users = await SB.sbGet('users');
  const alle = (users || []).map(r => rec(r, 'User')).filter(u => u.id != null);
  const nz = normNaam(zoek);
  const treffers = alle.filter(u => String(u.id) === zoek || normNaam(naamVan(u)).indexOf(nz) > -1);
  if (!treffers.length) throw new Error('Geen medewerker gevonden voor "' + zoek + '".');
  if (treffers.length > 1) return { meerdere: treffers.slice(0, 15).map(u => ({ id: String(u.id), naam: naamVan(u) })) };
  const u = treffers[0], uid = String(u.id);

  const cons = (await SB.sbGet('contracts') || []).filter(r => String(rec(r, 'Contract').user_id || '') === uid);
  const contracten = cons.slice().sort((a, b) => String(rec(a, 'Contract').startdate || '') < String(rec(b, 'Contract').startdate || '') ? -1 : 1);
  let bestanden = [], bestandenFout = '';
  try { bestanden = (await SB.sbGet('users/' + uid + '/files') || []).map(f => { const a = rec(f, 'Attachment'); return { id: a.id, titel: a.title || a.name || a.filename, type: a.content_type, gemaakt: a.created, aangepast: a.modified || a.updated, velden: Object.keys(a) }; }); }
  catch (e) { bestandenFout = e.message; }

  const nieuwste = contracten.length ? rec(contracten[contracten.length - 1], 'Contract') : null;
  const probes = [];
  if (nieuwste && nieuwste.id) probes.push(await probeer('contracts/' + nieuwste.id));
  for (const p of ['hiring', 'new_hires', 'hires', 'contracts/signatures', 'users/' + uid + '/contracts']) probes.push(await probeer(p));

  await logActie({ door: g.email, actie: 'diagnose', bron: 'shiftbase-contracten', details: 'id ' + uid });
  return {
    medewerker: { id: uid, naam: naamVan(u) },
    contractVelden: sleutels(contracten.map(r => rec(r, 'Contract'))),
    contracten,                                   // alle velden zoals Shiftbase ze geeft; alleen enddate is omgezet naar de laatste contractdag (v0.67.14, zie shiftbase.laatsteDag)
    bestanden, bestandenFout,
    proefvragen: probes
  };
});
