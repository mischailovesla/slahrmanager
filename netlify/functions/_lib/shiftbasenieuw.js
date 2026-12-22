// ============================================================
// v0.67.11: nieuwe medewerker na het tekenen van het contract in Shiftbase zetten (POST users: persoon + contract + team + rechten in één keer).
//   plan(r, gegevens, sb)   puur: { fouten, let_op, payload, toon, bestaat, controle }   sb = { users, contracten, types } zoals de API ze geeft
//   haal()                  leest de drie lijsten uit Shiftbase
//   post(pad, body)         schrijft naar Shiftbase, bewust ZONDER herhaling (anders kans op een dubbel account)
// Team, contracttype, verlofopbouw en toegangsrechten worden overgenomen van collega's met dezelfde functie: die instellingen verschillen per account
// en HR ziet in het controlescherm van wie ze komen. Er gaan GEEN BSN, IBAN, nationaliteit of ID-gegevens naar Shiftbase.
// API: developer.shiftbase.com (Create user, Invite users).
// ============================================================
const crypto = require('crypto');
const C = require('./config');
const N = require('./nieuwemw');
const { normNaam } = require('./util');

const rec = (x, k) => (x && x[k]) || x || {};
const leeg = d => !d || d === '0000-00-00';
const waar = v => v === true || v === 1 || v === '1';
const afdelingVan = code => Object.keys(C.SB_DEPT_CODE).find(d => C.SB_DEPT_CODE[d] === code) || '';
const naamVan = u => [u.first_name, u.prefix, u.last_name].map(x => String(x || '').trim()).filter(Boolean).join(' ');
const isoVan = s => { const d = N.datumOk(s); return d ? N.iso(d) : ''; };
const flexTeam = t => /flex/i.test(String(t.type || '')) || /flex/i.test(String(t.name || '')) || waar(t.hidden) || waar(t.deleted);
function soortVan(functie) { const f = String(functie || ''); return /junior/i.test(f) ? 'JUNIOR_SM' : /store\s*man/i.test(f) ? 'SM' : /sla[\s-]*(maker|medewerker|worker)/i.test(f) ? 'SLA_MAKER' : ''; }
// Meest voorkomende waarde: { waarde, aantal, van:[namen] } of null
function meest(paren) {
  const t = {}; paren.forEach(([w, naam]) => { if (w === '' || w == null) return; const k = String(w); (t[k] = t[k] || []).push(naam); });
  const k = Object.keys(t).sort((a, b) => t[b].length - t[a].length)[0]; return k === undefined ? null : { waarde: k, aantal: t[k].length, van: t[k] };
}
// Maandsalaris (fulltime) → uurloon, zelfde formule als Shiftbase: maand × 12 ÷ 52 ÷ uren per week
const uurloonUit = (g, fulltime) => { const n = Number(String(g.bedrag || '').replace(',', '.')); return !(n > 0) ? 0 : g.loonsoort === 'uur' ? n : Math.round(n * 12 / 52 / (fulltime || 38) * 100) / 100; };
function dagen(uren) { // contracturen gelijk over ma-vr; de som klopt altijd precies
  const u = Math.round((Number(uren) || 0) * 100), per = Math.floor(u / 5), d = {}; ['mo', 'tu', 'we', 'th'].forEach(k => { d[k] = per / 100; }); d.fr = (u - per * 4) / 100; d.sa = 0; d.su = 0; return d;
}

// v0.67.13: de Shiftbase-API bewaart als einddatum de dag NA de laatste contractdag (scherm 31-12-2026 = API 2027-01-01; bewezen 22-12-2026)
const dagErna = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1)).toISOString().slice(0, 10) : null; };

function plan(r, gegevens, sb, vandaag) {
  vandaag = vandaag || new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
  const fouten = [], let_op = [], c = r.contract_gegevens, w = C.WINKEL_BV_MAP[r.winkel_code], dept = afdelingVan(r.winkel_code), g = gegevens || {};
  if (!c || !c.start) fouten.push('Van dit contract zijn de gegevens niet bewaard (verstuurd vóór v0.67.11, of migratie 0031 is niet gedraaid). Verstuur het contract opnieuw of zet deze medewerker met de hand in Shiftbase.');
  if (!dept) fouten.push('Voor ' + (w ? w.naam : r.winkel_code) + ' is geen Shiftbase-afdeling bekend: zet deze medewerker met de hand in Shiftbase.');
  if (!gegevens) fouten.push('Het indienstformulier is niet gevonden.');
  const users = (sb.users || []).map(x => ({ u: rec(x, 'User'), teams: x.Team || [], groepen: x.UsersGroup || rec(x, 'User').UsersGroup || [] }));
  // Bestaat deze persoon al? (e-mail, of naam + geboortedatum)
  const naam = N.naamVan(r), geb = isoVan(g.geboortedatum), em = String(r.email).toLowerCase();
  const b = users.find(x => String(x.u.email || '').trim().toLowerCase() === em) || users.find(x => geb && String(x.u.birthdate || '').slice(0, 10) === geb && normNaam(naamVan(x.u)) === normNaam(naam));
  const bestaat = b ? { id: String(b.u.id), naam: naamVan(b.u), actief: leeg(b.u.enddate) || b.u.enddate >= vandaag } : null;
  if (bestaat) fouten.push(bestaat.actief ? bestaat.naam + ' staat al in Shiftbase. Er wordt geen tweede account gemaakt.' : bestaat.naam + ' heeft nog een oud (inactief) account in Shiftbase. Activeer dat account in Shiftbase en voeg daar het nieuwe contract toe.');
  if (fouten.length) return { fouten, let_op, bestaat };

  // Collega's met een lopend contract en dezelfde functie
  const perId = {}; users.forEach(x => { perId[String(x.u.id)] = x; });
  const lopend = (sb.contracten || []).map(x => rec(x, 'Contract')).filter(k => !leeg(k.startdate) && k.startdate <= vandaag && (leeg(k.enddate) || k.enddate >= vandaag) && perId[String(k.user_id)] && !C.SB_UITGESLOTEN_NAMEN.some(n => normNaam(n) === normNaam(naamVan(perId[String(k.user_id)].u))))
    .map(k => ({ k, x: perId[String(k.user_id)], naam: naamVan(perId[String(k.user_id)].u) }));
  const typeNaam = {}; (sb.types || []).forEach(t0 => { const t = rec(t0, 'ContractType'); typeNaam[String(t.id)] = String(t.name || ''); });
  const past = c.vorm === 'oproep' ? /^nul|0[\s-]*ur|oproep|zero/i : /^vast|fixed/i;
  const zelfde = lopend.filter(l => soortVan(l.k['function']) === c.functie && past.test(typeNaam[String(l.k.contract_type_id)] || ''));
  const hier = zelfde.filter(l => String(l.k.department_id) === dept), bron = hier.length >= 2 ? hier : zelfde;
  const type = meest(bron.map(l => [l.k.contract_type_id, l.naam])), met = type ? bron.filter(l => String(l.k.contract_type_id) === type.waarde) : [];
  const verlof = meest(met.map(l => [l.k.time_off_accrual && !Array.isArray(l.k.time_off_accrual) && Object.keys(l.k.time_off_accrual).length ? JSON.stringify(l.k.time_off_accrual) : '{}', l.naam]));
  const heffing = meest(met.map(l => [waar(l.k.wage_tax), l.naam]));
  const groep = meest([].concat(...met.map(l => l.x.groepen.filter(q => String(q.department_id) === String(l.k.department_id)).map(q => [q.group_id, l.naam]))));
  const teamNaam = {}, inWinkel = lopend.filter(l => String(l.k.department_id) === dept);
  const team = meest([].concat(...inWinkel.map(l => l.x.teams.filter(t => String(t.department_id) === dept && !flexTeam(t)).map(t => { teamNaam[String(t.id)] = t.name; return [t.id, l.naam]; }))));
  if (!type) fouten.push('Geen collega gevonden met dezelfde functie en contractvorm, dus het contracttype en de rechten zijn niet te bepalen. Zet deze medewerker met de hand in Shiftbase.');
  if (!team) fouten.push('Het team van ' + w.naam + ' is niet te bepalen.');
  if (type && !groep) fouten.push('De toegangsrechten van collega’s zijn niet te lezen, dus er wordt niets aangemaakt.');
  const fulltime = require('./contractmaatwerk').fulltimeVan(w.bv), loon = uurloonUit(c, fulltime), eind = c.eind || null;
  if (!loon) fouten.push('Het uurloon ontbreekt in het contract.');
  if (c.vorm !== 'oproep' && !(Number(c.uren) > 0)) fouten.push('De contracturen ontbreken in het contract.');
  if (fouten.length) return { fouten, let_op, bestaat };

  if (c.start < vandaag) let_op.push('De startdatum (' + N.nlDatum(c.start) + ') ligt in het verleden.');
  if (groep.aantal < met.length) let_op.push('Niet alle collega’s hebben dezelfde rechten: de rechten van de meesten (' + groep.aantal + ' van ' + met.length + ') worden gebruikt.');
  if (c.vorm !== 'oproep') let_op.push('De contracturen worden gelijk verdeeld over maandag t/m vrijdag. Pas dat zo nodig aan in Shiftbase.');
  const functie = (N.FUNCTIES.find(f => f.code === c.functie) || {}).label || '';
  const payload = {
    User: { first_name: r.voornaam, prefix: r.tussenvoegsel || '', last_name: r.achternaam, email: r.email, locale: r.taal === 'EN' ? 'en-GB' : 'nl-NL', team_id: team.waarde, department_id: dept, notify_employee: false,
      startdate: c.start, hire_date: c.start, birthdate: geb || null, street_address: g.adres || '', post_code: g.postcode || '', city: g.woonplaats || '', mobile_nr: g.mobiel || '' },
    Contract: [Object.assign({ department_id: dept, contract_type_id: type.waarde, function: functie, wage: loon.toFixed(2), wage_tax: heffing.waarde === 'true', startdate: c.start, enddate: dagErna(eind) }, dagen(c.vorm === 'oproep' ? 0 : c.uren), { note: '' }, verlof.waarde !== '{}' ? { time_off_accrual: JSON.parse(verlof.waarde) } : {})],
    Team: [team.waarde], UsersGroup: [{ department_id: dept, group_id: groep.waarde }], Skill: []
  };
  const wie = v => v.van.slice(0, 2).join(' en ') + (v.van.length > 2 ? ' en ' + (v.van.length - 2) + ' anderen' : '');
  const toon = [['Naam', naam], ['E-mail', r.email], ['Winkel / team', w.naam + ' · ' + (teamNaam[team.waarde] || team.waarde)], ['Functie', functie], ['Contracttype', typeNaam[type.waarde]], ['Contract', N.nlDatum(c.start) + (eind ? ' t/m ' + N.nlDatum(eind) : ' (onbepaalde tijd)')],
    ['Uren per week', c.vorm === 'oproep' ? '0 (oproep)' : String(c.uren).replace('.', ',')], ['Uurloon', '€ ' + loon.toFixed(2).replace('.', ',')], ['Geboortedatum', geb ? N.nlDatum(geb) : 'ontbreekt'], ['Rechten en verlof', 'zelfde als ' + wie(groep)]];
  return { fouten, let_op, bestaat, payload, toon, controle: crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16) };
}

async function haal() {
  const SB = require('./shiftbase');
  const [users, contracten, types] = await Promise.all([SB.sbGet('users'), SB.sbGet('contracts'), SB.sbGet('contract_types')]);
  return { users, contracten, types };
}
// Fout met .zeker = true: Shiftbase heeft het verzoek geweigerd, er is niets aangemaakt. Anders (time-out, 5xx) is de uitkomst onbekend.
async function post(pad, inhoud) {
  const key = process.env.SHIFTBASE_KEY; if (!key) { const e = new Error('SHIFTBASE_KEY ontbreekt'); e.zeker = true; throw e; }
  const rs = await fetch('https://api.shiftbase.com/api/' + pad, { method: 'POST', headers: { Authorization: 'API ' + key, Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(inhoud) });
  const j = await rs.json().catch(() => ({}));
  if (rs.ok && !(j.meta && j.meta.status === 'error')) return j.data || {};
  const m = j.meta || {}, v = m.validation_errors ? ' ' + JSON.stringify(m.validation_errors).slice(0, 300) : '';
  const e = new Error(rs.status === 401 || rs.status === 403 ? 'De Shiftbase-sleutel mag dit niet (HTTP ' + rs.status + '). Geef de sleutel in Shiftbase rechten om medewerkers en contracten aan te maken.' : 'Shiftbase: ' + (m.status_message || 'HTTP ' + rs.status) + v);
  e.zeker = rs.status >= 400 && rs.status < 500 && rs.status !== 408; throw e;
}
module.exports = { dagErna, plan, haal, post, uurloonUit, dagen, soortVan, afdelingVan, meest };
