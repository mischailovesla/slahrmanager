// ============================================================
// Store managers op het Overzicht (rechterkolom): verjaardagen + ingeplande/aangevraagde vakantie.
// Wie store manager is: dezelfde herkenning als Loonadministratie (vastloners.bepaalVastloners).
// Bron: Shiftbase users (verjaardag) en absentees (vakantie, status Approved/Pending).
// Alleen datum + naam + winkel gaan naar de browser; de geboortedatum/leeftijd niet.
// ============================================================
const C = require('./config');
const SB = require('./shiftbase');

const VERJAARDAG_DAGEN = 30;   // vooruitkijken: verjaardagen
const VAKANTIE_DAGEN = 90;     // vooruitkijken: vakantie
const parse = s => { const m = String(s || '').match(/(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const dagenTussen = (a, b) => Math.round((b - a) / 864e5);

// Pure rekenfunctie (testbaar).
// managers: [{id, naam, email, winkelNaam, verjaardag}] — absLijst: ruwe Shiftbase-absenties — vandaag: 'YYYY-MM-DD'
function bereken(managers, absLijst, vandaag, opties) {
  opties = opties || {};
  const vj = opties.verjaardagDagen || VERJAARDAG_DAGEN, vk = opties.vakantieDagen || VAKANTIE_DAGEN;
  const v0 = parse(vandaag);
  const verjaardagen = (managers || []).map(m => {
    const d = parse(m.verjaardag); if (!d) return null;
    const over = dagenTussen(v0, d);
    return over >= 0 && over <= vj ? { naam: m.naam, email: m.email || '', winkel: m.winkelNaam || '', datum: iso(d), over } : null;
  }).filter(Boolean).sort((a, b) => a.over - b.over || a.naam.localeCompare(b.naam, 'nl'));

  const perId = {}; (managers || []).forEach(m => { perId[String(m.id)] = m; });
  const vakantie = [];
  (absLijst || []).forEach(a0 => {
    const a = (a0 && a0.Absentee) || a0 || {};
    if (String(a.absentee_option_id) !== String(C.VAKANTIE_OPTION_ID)) return;
    if (a.deleted === true || String(a.deleted) === '1') return;
    const st = String(a.status || ''); if (st !== 'Approved' && st !== 'Pending') return;
    const m = perId[String(a.user_id || '')]; if (!m) return;
    const sd = parse(a.startdate); if (!sd) return;
    const ed = parse(a.enddate) || sd;
    if (ed < v0 || dagenTussen(v0, sd) > vk) return;
    vakantie.push({ naam: m.naam, email: m.email || '', winkel: m.winkelNaam || '', van: iso(sd), tot: iso(ed), dagen: dagenTussen(sd, ed) + 1,
      status: st === 'Pending' ? 'aangevraagd' : 'goedgekeurd', nu: sd <= v0 && ed >= v0, over: Math.max(0, dagenTussen(v0, sd)) });
  });
  vakantie.sort((a, b) => a.van.localeCompare(b.van) || a.naam.localeCompare(b.naam, 'nl'));
  return { verjaardagen, vakantie, aantalManagers: (managers || []).length, verjaardagDagen: vj, vakantieDagen: vk };
}

async function laad() {
  const med = await SB.getMedewerkers(false);
  const managers = require('./vastloners').bepaalVastloners(med).map(v => {
    const m = med.find(x => String(x.id) === String(v.id)) || {};
    return { id: v.id, naam: v.naam, email: v.email, winkelNaam: v.locatie === '-' ? '' : v.locatie, verjaardag: m.verjaardag || '' };
  });
  const v0 = new Date(); const l = new Date(v0.toLocaleString('en-US', { timeZone: 'Europe/Amsterdam' })); l.setHours(0, 0, 0, 0);
  const tot = new Date(l.getTime() + VAKANTIE_DAGEN * 864e5);
  let abs = [], fout = '';
  try { abs = await SB.sbGet('absentees?min_date=' + iso(l) + '&max_date=' + iso(tot)); } catch (e) { fout = e.message; console.warn('storemanagers absentees:', e.message); }
  const r = bereken(managers, abs || [], iso(l));
  if (fout) r.vakantieFout = fout;
  return r;
}
module.exports = { bereken, laad, VERJAARDAG_DAGEN, VAKANTIE_DAGEN };
