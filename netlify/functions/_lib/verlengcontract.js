// ============================================================
// v0.69.0: verlengingscontract maken vanuit een vastgelegd verlengbesluit (hr_verlenging).
//   huidigeRij(contracten, mid, eindIso)  puur: de Shiftbase-contractregel die op eindIso eindigt
//   voorstel(o)                           puur: voorinvulling van het formulier
//   formulier(o)                          puur: { p, fouten, let_op, gegevens } — p = invoer voor contractmaatwerk.bouw (met verlenging: true)
//   plan(o)                               puur: { fouten, let_op, payload, toon, controle } voor POST contracts in Shiftbase
//   mail(...)                             begeleidende mail bij het contract
// Datums: overal de laatste contractdag; alleen in de payload voor Shiftbase staat de dag erna (shiftbasenieuw.dagErna).
// ============================================================
const crypto = require('crypto');
const C = require('./config');
const CM = require('./contractmaatwerk');
const N = require('./nieuwemw');
const NC = require('./nieuwcontract');
const SN = require('./shiftbasenieuw');
const VL = require('./verlenging');
const { isoPlus } = require('./util');

const rec = (x, k) => (x && x[k]) || x || {};
const leeg = d => !d || d === '0000-00-00';
const OPROEP = /^nul|0[\s-]*ur|oproep|zero/i, VAST = /^vast|fixed/i;
const euro = n => '€ ' + Number(n).toFixed(2).replace('.', ',');
const getal = v => { const n = Number(String(v == null ? '' : v).replace(/[€\s]/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const typeNamen = types => { const t = {}; (types || []).forEach(x => { const c = rec(x, 'ContractType'); t[String(c.id)] = String(c.name || ''); }); return t; };
const vormVan = (rij, namen) => { const n = namen[String(rij.contract_type_id)] || ''; return OPROEP.test(n) ? 'oproep' : VAST.test(n) ? 'vast' : Number(rij.contract_hours) > 0 ? 'vast' : 'oproep'; };
const rijenVan = (contracten, mid) => (contracten || []).map(x => rec(x, 'Contract')).filter(k => String(k.user_id) === String(mid) && !leeg(k.startdate)).sort((a, b) => a.startdate < b.startdate ? -1 : 1);
const huidigeRij = (contracten, mid, eindIso) => rijenVan(contracten, mid).filter(k => k.enddate === eindIso).pop() || null;
const latereRij = (contracten, mid, eindIso) => rijenVan(contracten, mid).find(k => k.startdate > eindIso) || null;

// o = { item, m (Shiftbase-medewerker), rij, types, gegevens (indienstformulier of null) }
function voorstel(o) {
  const { item, m, rij } = o, g = o.gegevens || {}, namen = typeNamen(o.types), b = item.besluit || {};
  const functie = SN.soortVan(rij ? rij['function'] : m.functie) || SN.soortVan(m.functie), vorm = rij ? vormVan(rij, namen) : 'oproep';
  const sb = String(m.adres || ''), i = sb.lastIndexOf(', '), uit = NC.adresUit(g);
  const geb = N.datumOk(m.gebDatum) || N.datumOk(g.geboortedatum);
  return {
    functie, vorm, uren: vorm === 'vast' && rij && Number(rij.contract_hours) > 0 ? String(Number(rij.contract_hours)) : '', winkel: m.winkelCode || '',
    geboortedatum: geb ? N.iso(geb) : '', adres: i > 0 ? sb.slice(0, i) : sb || uit.adres, postcodePlaats: i > 0 ? sb.slice(i + 2) : uit.postcodePlaats,
    start: isoPlus(item.eindIso, 1), eind: b.besluit === 'verlengen-vast' ? '' : b.nieuweEind || '', uurloonNu: rij ? getal(rij.wage) : 0
  };
}

// Waarom mag dit tijdelijke contract er niet uit? '' = mag. Zelfde grenzen als bij het besluit, maar hier zonder "toch doorgaan":
// een contract dat tijdelijk heet en van rechtswege vast is, sturen we niet naar de medewerker.
function ketenFout(item) {
  const b = item.besluit || {}; if (b.besluit !== 'verlengen-tijdelijk') return '';
  if (item.keten.vol) return 'De keten is vol (' + item.keten.aantal + ' tijdelijke contracten, ' + String(item.keten.maanden).replace('.', ',') + ' maanden). Verlengen kan alleen met een vast contract. Wijzig eerst het besluit.';
  if (item.keten.grens && b.nieuweEind > item.keten.grens) return 'De nieuwe einddatum (' + N.nlDatum(b.nieuweEind) + ') komt boven de 36 maanden. Een tijdelijk contract kan tot en met ' + N.nlDatum(item.keten.grens) + '. Wijzig eerst het besluit.';
  return '';
}

// o = { item, uurloonNu, invoer: { functie, vorm, uren, uurloon, bedrag, geboortedatum, adres, postcodePlaats, winkel, teken } }
function formulier(o) {
  const { item } = o, v = o.invoer || {}, b = item.besluit || {}, fouten = [], let_op = [];
  if (!/^verlengen-/.test(b.besluit || '')) return { fouten: ['Leg eerst het besluit "verlengen" vast.'], let_op };
  const F = NC.BASIS[v.functie], w = C.WINKEL_BV_MAP[v.winkel], vast = b.besluit === 'verlengen-vast';
  if (!F) fouten.push('Kies de functie.');
  if (!w) fouten.push('Kies de winkel.');
  const geb = N.datumOk(v.geboortedatum), startIso = isoPlus(item.eindIso, 1), start = N.datumOk(startIso);
  if (!geb) fouten.push('Vul de geboortedatum in.');
  if (!String(v.adres || '').trim() || !String(v.postcodePlaats || '').trim()) fouten.push('Vul het adres, de postcode en de woonplaats in.');
  const eindIso = vast ? '' : b.nieuweEind; if (!vast && !N.datumOk(eindIso)) fouten.push('De nieuwe einddatum ontbreekt in het besluit.');
  if (fouten.length) return { fouten, let_op };
  const leeftijd = NC.leeftijdOp(N.nlDatum(N.iso(geb)), start); if (leeftijd < 13 || leeftijd > 90) return { fouten: ['De geboortedatum klopt niet (leeftijd ' + leeftijd + ').'], let_op };

  const vorm = v.functie === 'SLA_MAKER' && v.vorm !== 'vast' ? 'oproep' : 'vast', uurloner = v.functie === 'SLA_MAKER', ft = CM.fulltimeVan(w.bv);
  let uren = ''; if (vorm === 'vast') { try { uren = NC.urenUit(v.uren); } catch (e) { fouten.push(e.message); } }
  const cao = NC.caoUurloon(N.nlDatum(N.iso(geb)), start), minimum = cao ? cao.minimum : 0; let bedrag = '', bron = '';
  if (uurloner) {
    const hand = String(v.uurloon || '').trim(), n = hand ? getal(hand) : Math.max(getal(o.uurloonNu), cao ? cao.bedrag : 0);
    if (hand && !(n > 0)) fouten.push('Het uurloon klopt niet: vul een bedrag in zoals 15,50.');
    else if (!(n > 0)) fouten.push('Het uurloon is niet te bepalen bij leeftijd ' + leeftijd + '. Vul het uurloon in.');
    else if (n < minimum) fouten.push('Het uurloon is lager dan het wettelijk minimumloon op de startdatum (' + euro(minimum) + ' bij ' + leeftijd + ' jaar).');
    else { bedrag = n.toFixed(2); bron = hand ? 'handmatig ingevuld' : getal(o.uurloonNu) >= (cao ? cao.bedrag : 0) ? 'huidig uurloon uit Shiftbase' : cao.bron; }
    if (hand && n > 0 && n < getal(o.uurloonNu)) let_op.push('Het uurloon is lager dan het huidige uurloon in Shiftbase.');
  } else {
    const ruw = String(v.bedrag || '').replace(/[€\s]/g, ''), n = getal(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(ruw) ? ruw.replace(/\./g, '') : ruw), perUur = Math.round(n * 12 / 52 / ft * 100) / 100;
    if (!(n > 0)) fouten.push('Vul het bruto maandsalaris (fulltime) in.');
    else if (perUur < minimum) fouten.push('Dit maandsalaris is omgerekend ' + euro(perUur) + ' per uur en dus lager dan het wettelijk minimumloon (' + euro(minimum) + ' bij ' + leeftijd + ' jaar).');
    else { bedrag = n.toFixed(2); bron = 'maandbedrag (fulltime)'; }
    if (n > 0 && getal(o.uurloonNu) && perUur < getal(o.uurloonNu) - 0.01) let_op.push('Dit maandsalaris is lager dan het huidige salaris in Shiftbase.');
  }
  if (cao && cao.verouderd) let_op.push('De loontabel is bekend tot en met ' + N.nlDatum(cao.tabelTot) + '; dit contract start later. Controleer het minimumloon.');
  if (fouten.length) return { fouten, let_op };

  const kf = ketenFout(item); if (kf) let_op.push(kf);
  if (item.aanzegplichtig && item.dagenTotWettelijk < 0) let_op.push('De aanzegdatum (' + item.wettelijkeDeadline + ') is voorbij.');
  if (vorm === 'oproep' && item.keten.maanden >= 12) let_op.push('Deze medewerker werkt langer dan 12 maanden op oproep: SLA moet dan een aanbod voor vaste uren doen (art. 7:628a BW). Controleer of dat aanbod is gedaan via Oproepaanbod.');
  let maanden = 0; if (eindIso) for (let i = 1; i <= 36 && !maanden; i++) if (N.iso(CM.eindVan(start, i)) === eindIso) maanden = i;
  const p = {
    verlenging: true, naam: item.naam, email: item.email, adres: String(v.adres).trim(), postcodePlaats: String(v.postcodePlaats).trim(), geboortedatum: N.nlDatum(N.iso(geb)), geboorteplaats: '', bsn: '', iban: '',
    bv: w.bv, bvAdres: w.adres, functie: F.functie, referentie: F.ref, basis: F.basis, soort: vast ? 'onbepaald' : 'bepaald', startdatum: startIso, maanden: maanden ? String(maanden) : '', einddatum: eindIso, proeftijd: 0, opzegWn: 1,
    vorm, uren, loonsoort: uurloner ? 'uur' : 'maand', bedrag, fasering: { aan: false }, ns: { aan: false }, extra: '', werkgeverTekent: v.teken !== 'uit'
  };
  return { fouten, let_op, p, bron, gegevens: { functie: v.functie, vorm, uren, loonsoort: p.loonsoort, bedrag, start: startIso, eind: eindIso || '', winkel: v.winkel } };
}

// o = { item, gegevens (contract_gegevens), sb: { users, contracten, types }, vandaag }
function plan(o) {
  const { item, sb } = o, c = o.gegevens, vandaag = o.vandaag || new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' }), fouten = [], let_op = [];
  if (!c || !c.start) return { fouten: ['Van dit contract zijn de gegevens niet bewaard. Zet het met de hand in Shiftbase.'], let_op };
  const later = latereRij(sb.contracten, item.mid, item.eindIso);
  if (later) return { fouten: ['In Shiftbase staat al een contract vanaf ' + N.nlDatum(later.startdate) + '. Er wordt geen tweede contract gemaakt.'], let_op, bestaat: later };
  const rij = huidigeRij(sb.contracten, item.mid, item.eindIso);
  if (!rij) return { fouten: ['Het huidige contract (t/m ' + N.nlDatum(item.eindIso) + ') is in Shiftbase niet gevonden. Zet het nieuwe contract met de hand in Shiftbase.'], let_op };
  if (isoPlus(item.eindIso, 1) !== c.start) return { fouten: ['Het getekende contract start op ' + N.nlDatum(c.start) + ', maar het huidige contract loopt in Shiftbase t/m ' + N.nlDatum(item.eindIso) + '. Controleer de datums in Shiftbase.'], let_op };
  const namen = typeNamen(sb.types), w = C.WINKEL_BV_MAP[c.winkel] || {}, dept = SN.afdelingVan(c.winkel) || String(rij.department_id || '');
  let bron = rij, van = 'het huidige contract';
  if (vormVan(rij, namen) !== c.vorm || SN.soortVan(rij['function']) !== c.functie) {
    // Andere functie of contractvorm: contracttype en verlofopbouw van collega's met diezelfde functie en vorm
    const past = c.vorm === 'oproep' ? OPROEP : VAST;
    const col = (sb.contracten || []).map(x => rec(x, 'Contract')).filter(k => String(k.user_id) !== String(item.mid) && !leeg(k.startdate) && k.startdate <= vandaag && (leeg(k.enddate) || k.enddate >= vandaag) && SN.soortVan(k['function']) === c.functie && past.test(namen[String(k.contract_type_id)] || ''));
    const accr = k => k.time_off_accrual && !Array.isArray(k.time_off_accrual) && Object.keys(k.time_off_accrual).length ? JSON.stringify(k.time_off_accrual) : '{}';
    const top = SN.meest(col.map(k => [k.contract_type_id + '|' + accr(k), k]));
    if (!top) return { fouten: ['Geen collega gevonden met dezelfde functie en contractvorm, dus het contracttype is niet te bepalen. Zet het contract met de hand in Shiftbase.'], let_op };
    bron = Object.assign({}, top.van[0], { wage_tax: rij.wage_tax }); van = 'collega’s met dezelfde functie';
    let_op.push('De functie of contractvorm verandert. Controleer in Shiftbase of de toegangsrechten nog passen.');
  }
  const loon = SN.uurloonUit(c, CM.fulltimeVan(w.bv)); if (!loon) return { fouten: ['Het loon ontbreekt in het contract.'], let_op };
  const D = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'], som = D.reduce((a, d) => a + (Number(rij[d]) || 0), 0), dagen = {};
  if (c.vorm === 'vast' && Math.abs(som - Number(c.uren)) < 0.02) D.forEach(d => { dagen[d] = Number(rij[d]) || 0; });
  else { Object.assign(dagen, SN.dagen(c.vorm === 'oproep' ? 0 : c.uren)); if (c.vorm === 'vast') let_op.push('De contracturen worden gelijk verdeeld over maandag t/m vrijdag. Pas dat zo nodig aan in Shiftbase.'); }
  const u = rec((sb.users || []).find(x => String(rec(x, 'User').id) === String(item.mid)), 'User');
  if (!leeg(u.enddate)) let_op.push('In Shiftbase staat een uitdienstdatum (' + N.nlDatum(u.enddate) + ') bij deze medewerker. Haal die daar weg.');
  if (dept !== String(rij.department_id || '')) let_op.push('Het nieuwe contract staat op een andere winkel dan het huidige. Controleer in Shiftbase ook het team.');
  const functie = SN.soortVan(rij['function']) === c.functie ? String(rij['function']) : (N.FUNCTIES.find(f => f.code === c.functie) || {}).label || '';
  const accr = bron.time_off_accrual && !Array.isArray(bron.time_off_accrual) && Object.keys(bron.time_off_accrual).length ? { time_off_accrual: bron.time_off_accrual } : {};
  const payload = Object.assign({ user_id: String(item.mid), department_id: dept, contract_type_id: String(bron.contract_type_id), function: functie, wage: loon.toFixed(2), wage_tax: bron.wage_tax === true || bron.wage_tax === 1 || bron.wage_tax === '1', startdate: c.start, enddate: c.eind ? SN.dagErna(c.eind) : null }, dagen, { note: '' }, accr);
  const toon = [['Naam', item.naam], ['Winkel', w.naam || c.winkel], ['Functie', functie], ['Contracttype', namen[payload.contract_type_id] || payload.contract_type_id], ['Contract', N.nlDatum(c.start) + (c.eind ? ' t/m ' + N.nlDatum(c.eind) : ' (onbepaalde tijd)')],
    ['Uren per week', c.vorm === 'oproep' ? '0 (oproep)' : String(c.uren).replace('.', ',')], ['Uurloon', euro(loon)], ['Contracttype en verlof', 'zelfde als ' + van]];
  return { fouten, let_op, payload, toon, controle: crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16) };
}

function mail(naam, g, bv, link, test) {
  const T = require('./sjablonen'), F = 'font-family:Arial,sans-serif;', P = F + 'font-size:14px;color:#333d3a;line-height:1.7;margin:0 0 16px', vn = String(naam).replace(/^TEST /, '').trim().split(/\s+/)[0];
  const functie = (NC.BASIS[g.functie] || {}).functie || '', a = [
    g.eind ? 'Goed nieuws: we verlengen je contract. In de bijlage vind je de verlenging van je arbeidsovereenkomst als ' + functie + ' bij ' + bv + ', van ' + N.nlDatum(g.start) + ' tot en met ' + N.nlDatum(g.eind) + '.'
      : 'Goed nieuws: je krijgt een vast contract. In de bijlage vind je je arbeidsovereenkomst voor onbepaalde tijd als ' + functie + ' bij ' + bv + ', vanaf ' + N.nlDatum(g.start) + '.',
    'Lees het contract rustig door. Klopt alles? Dan kun je het hieronder digitaal ondertekenen. Je ontvangt daarna automatisch een getekende kopie.'], v = 'Vragen, of klopt er iets niet? Mail ons gerust op ' + C.HR_EMAIL + '.';
  const html = T.slaWrap(T.slaHead('#009f4b', g.eind ? 'Verlenging van je contract' : 'Je vaste contract') + '<tr><td style="padding:32px 36px 28px"><p style="' + F + 'font-size:16px;font-weight:700;color:#333d3a;margin:0 0 14px">Hoi ' + T.esc(vn) + ',</p>' + a.map(x => '<p style="' + P + '">' + T.esc(x) + '</p>').join('')
    + '<table cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr><td style="background:#009f4b;border-radius:8px"><a href="' + T.esc(link) + '" style="display:inline-block;padding:13px 26px;' + F + 'font-size:15px;font-weight:700;color:#fff;text-decoration:none">&rarr; Contract ondertekenen</a></td></tr></table>'
    + '<p style="' + P + '">' + T.esc(v) + '</p><p style="' + P + '">Hartelijke groet,<br><strong>SLA HR Team</strong></p></td></tr>' + T.slaFoot());
  return { subject: (test ? '[TEST] ' : '') + (g.eind ? 'Verlenging van je contract bij SLA - graag ondertekenen' : 'Je vaste contract bij SLA - graag ondertekenen'), html, text: 'Hoi ' + vn + ',\n\n' + a.join('\n\n') + '\n\n' + link + '\n\n' + v + '\n\nHartelijke groet,\nSLA HR Team' };
}
module.exports = { huidigeRij, latereRij, vormVan, typeNamen, voorstel, ketenFout, formulier, plan, mail };
