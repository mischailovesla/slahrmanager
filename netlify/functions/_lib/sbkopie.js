// ============================================================
// Kopie van Shiftbase in de eigen database (v0.72.0, tabel hr_shiftbase_kopie, migratie 0033).
//   lees()                 -> { users, contracts, contract_types, t } of null (geen tabel, leeg of fout)
//   bewaar(ruw)            -> kopie vervangen; weigert een onvolledige of verdacht kleine lijst
//   slank(ruw)             -> alleen de velden die het dashboard gebruikt; geen loon, BSN, IBAN of telefoon
// Alleen shiftbase.js en sched-shiftbase-kopie.js gebruiken dit. Checks die mailen en contracttaken lezen altijd live.
// De einddatum van een contract is hier al de laatste contractdag (zie shiftbase.laatsteDag).
// ============================================================
const { admin } = require('./auth');
const SOORTEN = ['users', 'contracts', 'contract_types'];
const FRIS_MS = 20 * 60000, NOOD_MS = 7 * 864e5; // tot 20 min oud gewoon gebruiken; tot 7 dagen oud alleen als Shiftbase niet reageert

const kies = (o, velden) => { const r = {}; for (const v of velden) if (o[v] !== undefined && o[v] !== null && o[v] !== '') r[v] = o[v]; return r; };
const leeg = d => { const s = String(d || '').trim(); return !s || s === '0000-00-00'; };
function slank(ruw) {
  const { pnrVan } = require('./loonronde'), vandaag = require('./shiftbase').isoVandaag();
  const users = (ruw.users || []).map(rec => {
    const u = (rec && rec.User) || rec || {};
    if (u.anonymized === true || u.anonymized === '1' || u.anonymized === 1) return null;
    const actief = leeg(u.enddate) || String(u.enddate) >= vandaag;
    const w = kies(u, ['id', 'first_name', 'prefix', 'last_name', 'email', 'startdate', 'enddate'].concat(actief ? ['street_address', 'post_code', 'city'] : []));
    if (actief) { const g = u.birthdate || u.birth_date || u.date_of_birth; if (g) w.birthdate = g; }
    const p = pnrVan(u); if (p) w.employee_nr = p;
    return { User: w, Team: ((rec && rec.Team) || []).filter(Boolean).map(t => kies(t, ['id', 'name', 'department_id', 'type', 'hidden'])) };
  }).filter(Boolean);
  const contracts = (ruw.contracts || []).map(rec => {
    const c = (rec && rec.Contract) || rec || {}, w = kies(c, ['id', 'user_id', 'startdate', 'enddate', 'function', 'contract_type_id', 'contract_type', 'contract_hours', 'hours', 'department_id']);
    if (c.ContractType && c.ContractType.name) w.ContractType = { name: c.ContractType.name };
    return { Contract: w };
  });
  const contract_types = (ruw.contract_types || []).map(rec => ({ ContractType: kies((rec && rec.ContractType) || rec || {}, ['id', 'name']) }));
  return { users, contracts, contract_types };
}
async function lees() {
  try {
    const { data, error } = await admin().from('hr_shiftbase_kopie').select('soort,data,opgehaald_op');
    if (error) throw new Error(error.message);
    const r = {}; let t = Infinity;
    for (const x of data || []) if (SOORTEN.includes(x.soort) && Array.isArray(x.data) && x.data.length) { r[x.soort] = x.data; t = Math.min(t, new Date(x.opgehaald_op).getTime()); }
    return SOORTEN.every(s => r[s]) && isFinite(t) ? Object.assign(r, { t }) : null;
  } catch (e) { console.warn('shiftbase-kopie lezen:', e.message); return null; }
}
async function bewaar(ruw) {
  const s = slank(ruw), db = admin(), op = new Date().toISOString();
  for (const k of SOORTEN) if (!s[k].length) throw new Error('kopie niet ververst: ' + k + ' is leeg');
  const { data: oud, error: e1 } = await db.from('hr_shiftbase_kopie').select('soort,aantal,opgehaald_op');
  if (e1) throw new Error('hr_shiftbase_kopie: ' + e1.message + ' (migratie 0033 gedraaid?)');
  // Ineens veel minder regels = waarschijnlijk een half antwoord. Na een dag telt het als echt.
  for (const o of oud || []) if (s[o.soort] && s[o.soort].length < o.aantal * 0.7 && Date.now() - new Date(o.opgehaald_op).getTime() < 864e5) throw new Error('kopie niet ververst: ' + o.soort + ' ging van ' + o.aantal + ' naar ' + s[o.soort].length);
  const { error } = await db.from('hr_shiftbase_kopie').upsert(SOORTEN.map(k => ({ soort: k, data: s[k], aantal: s[k].length, opgehaald_op: op })), { onConflict: 'soort' });
  if (error) throw new Error('hr_shiftbase_kopie: ' + error.message);
  return { users: s.users.length, contracts: s.contracts.length, contract_types: s.contract_types.length };
}
module.exports = { lees, bewaar, slank, SOORTEN, FRIS_MS, NOOD_MS };
