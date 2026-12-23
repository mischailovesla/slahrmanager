// ============================================================
// Shiftbase-koppeling - port van Shiftbase.gs (verwerkShiftbaseData_,
// isActief_, isFlexTeam_). Loondata (wage) wordt bewust genegeerd
// en verlaat de server nooit.
// ============================================================
const { SB_DEPT_CODE, SB_FRANCHISE_DEPTS, SB_UITGESLOTEN_NAMEN, WINKEL_BV_MAP, VAKANTIE_OPTION_ID } = require('./config');
const { normNaam } = require('./util');

const API = 'https://api.shiftbase.com/api/';
const UITGESLOTEN = new Set(SB_UITGESLOTEN_NAMEN.map(normNaam));

// v0.69.1: wordt hetzelfde tegelijk opgevraagd, dan delen die aanvragen één antwoord (scheelt Shiftbase-verkeer; er wordt niets bewaard)
const _lopend = {};
function sbGet(pad) {
  if (!_lopend[pad]) _lopend[pad] = haalOp(pad).finally(() => { delete _lopend[pad]; });
  return _lopend[pad];
}
async function haalOp(pad) {
  const key = process.env.SHIFTBASE_KEY;
  if (!key) throw new Error('SHIFTBASE_KEY ontbreekt');
  // Shiftbase geeft af en toe kort een 502/503/504 (onderhoud/overbelasting): tot 3x opnieuw proberen met oplopende wachttijd
  let r = null;
  for (let poging = 0; poging < 4; poging++) {
    try { r = await fetch(API + pad, { headers: { Authorization: 'API ' + key, Accept: 'application/json' } }); }
    catch (e) { r = null; if (poging === 3) throw new Error('Shiftbase niet bereikbaar (' + e.message + ')'); }
    if (r && ![429, 502, 503, 504].includes(r.status)) break;
    if (poging < 3) await new Promise(ok => setTimeout(ok, [500, 1200, 2500][poging]));
  }
  if (r.status === 401 || r.status === 403) throw new Error('Shiftbase weigert de key (HTTP ' + r.status + ')');
  if (r.status === 429) throw new Error('Shiftbase rate limit bereikt (180 req/min). Wacht even.');
  if ([502, 503, 504].includes(r.status)) throw new Error('Shiftbase is tijdelijk niet bereikbaar (HTTP ' + r.status + '). Probeer het over een paar minuten opnieuw.');
  if (!r.ok) throw new Error('Shiftbase API fout: HTTP ' + r.status);
  const j = await r.json();
  const d = j && j.data !== undefined ? j.data : j;
  return pad === 'contracts' ? laatsteDag(d) : d;
}
// v0.67.14: de API geeft als einddatum van een contract de dag NA de laatste contractdag (Shiftbase-scherm 31-12-2026 = API 2027-01-01).
// Hier, op één plek, terug naar de laatste contractdag. Alles in het dashboard werkt met die laatste dag. Terugschrijven: shiftbasenieuw.dagErna.
function laatsteDag(lijst) {
  const { isoPlus } = require('./util');
  return Array.isArray(lijst) ? lijst.map(r => {
    const c = (r && r.Contract) || r, e = c && isoPlus(c.enddate, -1); if (!e) return r;
    const n = Object.assign({}, c, { enddate: e }); return r.Contract ? Object.assign({}, r, { Contract: n }) : n;
  }) : lijst;
}

function isFlexTeam(t) {
  if (!t) return false;
  if (String(t.type || '').toLowerCase().includes('flex')) return true;
  if (t.hidden === true || t.hidden === '1' || t.hidden === 1) return true;
  return String(t.name || '').toLowerCase().includes('flex');
}
function isoVandaag() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' }); // yyyy-mm-dd
}
function isActief(u) {
  if (u.anonymized === true || u.anonymized === '1' || u.anonymized === 1) return false;
  const e = String(u.enddate || '').trim();
  if (!e || e === '0000-00-00') return true;
  return e >= isoVandaag();
}
const ddmm = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(s || ''); };

function verwerk(usersLijst, contractsLijst, typeNamen) {
  typeNamen = typeNamen || {};
  const perUser = {};
  for (const rec of contractsLijst || []) {
    const c = (rec && rec.Contract) || rec || {};
    const uid = String(c.user_id || ''); if (!uid) continue;
    const sd = String(c.startdate || '').trim(), ed = String(c.enddate || '').trim();
    const p = perUser[uid] || (perUser[uid] = { vroegste: '', laatste: '', functie: '', einde: '', contractType: '' });
    (p.lijst || (p.lijst = [])).push({ sd: (sd && sd !== '0000-00-00') ? sd : '', ed: (ed && ed !== '0000-00-00') ? ed : '' });
    if (sd && sd !== '0000-00-00') {
      if (!p.vroegste || sd < p.vroegste) p.vroegste = sd;
      if (!p.laatste || sd >= p.laatste) {
        p.laatste = sd;
        if (c['function']) p.functie = String(c['function']).trim();
        p.einde = (ed && ed !== '0000-00-00') ? ed : '';
        p.contractType = String((c.ContractType && c.ContractType.name) || typeNamen[String(c.contract_type_id || '')] || c.contract_type || '').trim();
        p.uren = c.contract_hours != null && c.contract_hours !== '' ? Number(c.contract_hours) : null; // v0.35.2: contracturen per week
        p.dept = String(c.department_id || ''); // v0.47.4: afdeling (winkel) van het huidige contract
      }
    }
  }
  // v0.60.4: herstart = start van het laatste contract dat na een onderbreking (> HERINTREDER_GAP_DAGEN) volgde op eerdere contracten.
  // Shiftbase houdt bij herindiensttreding hetzelfde account, dus 'indienst' (vroegste contract) blijft de oude datum.
  {
    const gap = require('./config').HERINTREDER_GAP_DAGEN || 60, t = x => Date.UTC(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8, 10));
    for (const uid of Object.keys(perUser)) {
      const p = perUser[uid], l = (p.lijst || []).filter(x => x.sd).sort((a, b) => (a.sd < b.sd ? -1 : a.sd > b.sd ? 1 : 0));
      let maxEind = '', herstart = '';
      for (const x of l) {
        if (maxEind && maxEind !== 'open' && x.sd > maxEind && (t(x.sd) - t(maxEind)) / 864e5 - 1 > gap) herstart = x.sd;
        if (!x.ed) maxEind = 'open'; else if (maxEind !== 'open' && x.ed > maxEind) maxEind = x.ed;
      }
      p.herstart = herstart;
    }
  }
  const out = [];
  for (const rec of usersLijst || []) {
    const u = (rec && rec.User) || rec || {};
    if (!isActief(u)) continue;
    const teams = rec.Team || [];
    const eigen = teams.filter(t => !isFlexTeam(t)), flexT = teams.filter(isFlexTeam);
    const basis = eigen.length ? eigen : flexT;
    let code = '', winkelNaam = '', alleenFranchise = basis.length > 0;
    for (const t of basis) {
      const did = String(t.department_id || '');
      if (!SB_FRANCHISE_DEPTS[did] && !require('./config').FRANCHISE_NAAM.test(String(t.name || ''))) alleenFranchise = false;
      if (eigen.length && !code && SB_DEPT_CODE[did]) { code = SB_DEPT_CODE[did]; winkelNaam = WINKEL_BV_MAP[code].naam; }
      if (!winkelNaam && t.name) winkelNaam = String(t.name).replace(/^SLA\s*/i, '').trim();
    }
    if (!code && /^hq$/i.test(winkelNaam)) code = 'HO'; // v0.33.1: kantoor → SLA Holding BV
    // v0.47.4: vaste winkel. 1) handmatige correctie in config (LOCATIE_CORRECTIE, bijv. ingewerkt in een andere winkel);
    // 2) zit iemand in meerdere winkelteams, dan telt de winkel van het huidige contract.
    {
      const C2 = require('./config'), nm = normNaam(((u.first_name || '') + ' ' + (u.prefix ? u.prefix + ' ' : '') + (u.last_name || '')).replace(/\s+/g, ' ').trim());
      const corr = (C2.LOCATIE_CORRECTIE || {})[nm], cdept = (perUser[String(u.id)] || {}).dept;
      if (corr && WINKEL_BV_MAP[corr]) { code = corr; winkelNaam = WINKEL_BV_MAP[corr].naam; }
      else if (eigen.length > 1 && cdept && SB_DEPT_CODE[cdept] && eigen.some(t => String(t.department_id || '') === cdept)) { code = SB_DEPT_CODE[cdept]; winkelNaam = WINKEL_BV_MAP[code].naam; }
    }
    if (alleenFranchise || require('./config').FRANCHISE_NAAM.test(winkelNaam)) continue;
    const naam = ((u.first_name || '') + ' ' + (u.prefix ? u.prefix + ' ' : '') + (u.last_name || '')).replace(/\s+/g, ' ').trim();
    if (!naam || UITGESLOTEN.has(normNaam(naam))) continue;
    let adres = '';
    if (String(u.street_address || '').trim()) {
      adres = String(u.street_address).trim();
      const pc = String(u.post_code || '').trim(), ci = String(u.city || '').trim();
      if (pc || ci) adres += ', ' + (pc ? pc + ' ' : '') + ci;
    }
    const ci = perUser[String(u.id)] || {};
    // Fase 2: leeftijd en volgende verjaardag uit de geboortedatum (jeugdloon/ATW). De geboortedatum zelf gaat niet mee naar buiten.
    const gb = String(u.birthdate || u.birth_date || u.date_of_birth || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    let leeftijd = null, verjaardag = '';
    if (gb && gb[1] !== '0000') {
      const nu = new Date(isoVandaag() + 'T00:00:00'), jr = nu.getFullYear();
      let vj = new Date(jr, +gb[2] - 1, +gb[3]); if (vj < nu) vj = new Date(jr + 1, +gb[2] - 1, +gb[3]);
      leeftijd = jr - +gb[1] - ((nu.getMonth() + 1 < +gb[2] || (nu.getMonth() + 1 === +gb[2] && nu.getDate() < +gb[3])) ? 1 : 0);
      verjaardag = vj.toLocaleDateString('sv-SE');
    }
    const mw = { leeftijd, verjaardag,
      id: String(u.id || ''), naam, voornaam: String(u.first_name || '').trim(), email: String(u.email || '').trim(), adres,
      indienst: ddmm(ci.vroegste || u.startdate || ''), herstart: ddmm(ci.herstart || ''), contractEinde: ddmm(ci.einde || ''), contractType: ci.contractType || '',
      functie: ci.functie || '', contractUren: ci.uren == null || isNaN(ci.uren) ? null : ci.uren, winkelCode: code, winkelNaam, winkelBv: code ? WINKEL_BV_MAP[code].bv : ''
    };
    // v0.51.0: geboortedatum alleen server-side (loonstroken koppelen); niet-enumerable, dus gaat niet mee in JSON naar de browser
    // v0.63.0: personeelsnummer (Shiftbase 'Employee nr') alleen server-side, voor de controle 'personeelsnummer ontbreekt'
    Object.defineProperty(mw, 'pnr', { value: require('./loonronde').pnrVan(u), enumerable: false });
    Object.defineProperty(mw, 'gebDatum', { value: gb && gb[1] !== '0000' ? gb[1] + '-' + gb[2] + '-' + gb[3] : '', enumerable: false });
    out.push(mw);
  }
  out.sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  return out;
}

// v0.72.0: medewerkers, contracten en contracttypen komen uit de kopie in onze eigen database (sbkopie.js) als die maximaal 20 minuten oud is.
// forceer = altijd live uit Shiftbase. Is er geen bruikbare kopie, dan live zoals voorheen; reageert Shiftbase niet, dan de laatste kopie.
let _bron = { t: 0, v: null }, _bronBezig = null, _liveBezig = null;
function haalLive() {
  if (!_liveBezig) _liveBezig = (async () => {
    const [u, c, ct] = await Promise.allSettled([sbGet('users'), sbGet('contracts'), sbGet('contract_types')]);
    [['contracts', c], ['contract_types', ct]].forEach(([n, x]) => { if (x.status === 'rejected') console.warn(n + ':', x.reason.message); });
    return { users: u.value || null, contracts: c.value || null, contract_types: ct.value || null, fout: u.reason || null, compleet: [u, c, ct].every(x => x.status === 'fulfilled') };
  })().finally(() => { _liveBezig = null; });
  return _liveBezig;
}
function onthoudBron(v, ms) { _bron = { t: Date.now() + ms, v }; return v; }
async function bronnen(forceer) {
  if (forceer) { const v = await haalLive(); return v.compleet ? onthoudBron(v, 600000) : v; }
  if (_bron.v && _bron.t > Date.now()) return _bron.v;
  if (!_bronBezig) _bronBezig = (async () => {
    const K = require('./sbkopie'), k = await K.lees(), oud = k ? Date.now() - k.t : Infinity;
    if (oud < K.FRIS_MS) return onthoudBron(k, Math.min(600000, Math.max(30000, K.FRIS_MS - oud)));
    const v = await haalLive();
    if (v.compleet) return onthoudBron(v, 600000);
    if (k && oud < K.NOOD_MS) { console.warn('Shiftbase storing, kopie van ' + new Date(k.t).toISOString() + ' gebruikt'); return onthoudBron(k, 120000); }
    return v;
  })().finally(() => { _bronBezig = null; });
  return _bronBezig;
}
// Kopie vernieuwen: elke 15 minuten (sched-shiftbase-kopie) en direct nadat het dashboard zelf iets in Shiftbase heeft gezet
async function verversKopie() {
  const v = await haalLive();
  if (!v.compleet) throw new Error('Shiftbase gaf geen volledig antwoord' + (v.fout ? ': ' + v.fout.message : ''));
  onthoudBron(v, 600000);
  return require('./sbkopie').bewaar(v);
}
// Afgeleide lijsten, opnieuw berekend zodra de bron nieuw is
let _cache = { bron: null, v: null };
async function getMedewerkers(forceer) {
  const b = await bronnen(forceer);
  if (!b.users) { if (_cache.v) { console.warn('Shiftbase storing, laatst bekende lijst gebruikt:', (b.fout || {}).message); return _cache.v; } throw b.fout || new Error('Shiftbase gaf geen medewerkers terug'); }
  if (_cache.bron === b && _cache.v) return _cache.v;
  // Contracttypen (Bepaalde tijd / Onbepaalde tijd / Oproep ...) - id -> naam
  const v = verwerk(b.users, b.contracts || [], typeNamenVan(b.contract_types));
  _cache = { bron: b, v };
  return v;
}
// Alle gebruikers in Shiftbase-vorm, ook wie uit dienst is. Alleen de velden uit sbkopie.slank zijn gegarandeerd aanwezig.
async function getGebruikers() {
  const b = await bronnen(false);
  if (!b.users) throw b.fout || new Error('Shiftbase gaf geen medewerkers terug');
  return b.users;
}
function typeNamenVan(ct) {
  const uit = {};
  for (const rec of ct || []) { const x = (rec && rec.ContractType) || rec || {}; if (x.id) uit[String(x.id)] = String(x.name || '').trim(); }
  return uit;
}

// Vakantie-/verlofsaldo-ish: goedgekeurde afwezigheden van 1 medewerker (laatste 12 maanden + 6 vooruit)
async function getVerlof(userId) {
  const nu = new Date();
  const f = d => d.toISOString().slice(0, 10);
  const min = new Date(nu); min.setMonth(min.getMonth() - 12);
  const max = new Date(nu); max.setMonth(max.getMonth() + 6);
  const lijst = await sbGet('absentees?min_date=' + f(min) + '&max_date=' + f(max) + '&user_id=' + encodeURIComponent(userId));
  return (lijst || []).map(x => (x && x.Absentee) || x || {})
    .filter(a => String(a.user_id) === String(userId))
    .map(a => ({
      start: ddmm(a.startdate), eind: ddmm(a.enddate || a.startdate), status: a.status || '',
      type: String(a.absentee_option_id) === VAKANTIE_OPTION_ID ? 'Vakantie' : (a.absentee_option_id ? 'Overig (' + a.absentee_option_id + ')' : ''),
      uren: a.hours || a.total_hours || null
    }))
    .sort((a, b) => (b.start || '').split('-').reverse().join('').localeCompare((a.start || '').split('-').reverse().join('')));
}

// Fase 2: alle contracten per user-id (gesorteerd op startdatum), met typenaam. Zelfde bron als getMedewerkers.
let _ccache = { bron: null, v: null };
async function getContractenPerUser(forceer) {
  const b = await bronnen(forceer);
  if (_ccache.bron === b && _ccache.v) return _ccache.v;
  const cons = b.contracts || [], typeNamen = typeNamenVan(b.contract_types);
  const per = {};
  for (const rec of cons || []) {
    const c = (rec && rec.Contract) || rec || {}; const uid = String(c.user_id || ''); if (!uid) continue;
    const sd = String(c.startdate || '').trim(); if (!sd || sd === '0000-00-00') continue;
    const ed = String(c.enddate || '').trim();
    (per[uid] = per[uid] || []).push({ start: sd, eind: ed && ed !== '0000-00-00' ? ed : '', type: String((c.ContractType && c.ContractType.name) || typeNamen[String(c.contract_type_id || '')] || c.contract_type || '').trim(), functie: String(c['function'] || '').trim(), urenPerWeek: c.contract_hours != null ? Number(c.contract_hours) : (c.hours != null ? Number(c.hours) : null) });
  }
  for (const k of Object.keys(per)) per[k].sort((a, b) => a.start < b.start ? -1 : 1);
  _ccache = { bron: b, v: per };
  return per;
}

// Uit dienst getreden medewerkers (einddatum in de laatste `maanden` maanden, niet geanonimiseerd) — voor het handmatig versturen van de exit-survey
async function getVertrokken(maanden) {
  const users = await module.exports.sbGet('users'); // via exports: mockbaar in tests
  const vandaag = isoVandaag(), grens = new Date(); grens.setMonth(grens.getMonth() - (Number(maanden) || 12));
  const grensIso = grens.toLocaleDateString('sv-SE');
  const uit = [];
  for (const rec of users || []) {
    const u = (rec && rec.User) || rec || {};
    if (u.anonymized === true || u.anonymized === '1' || u.anonymized === 1) continue;
    const e = String(u.enddate || '').trim();
    if (!e || e === '0000-00-00' || e >= vandaag || e < grensIso) continue;
    const naam = ((u.first_name || '') + ' ' + (u.prefix ? u.prefix + ' ' : '') + (u.last_name || '')).replace(/\s+/g, ' ').trim();
    if (!naam || UITGESLOTEN.has(normNaam(naam))) continue;
    // Zelfde winkelbepaling als getMedewerkers: eigen (niet-flex) team gaat vóór een flexpool-team;
    // alleen als iemand uitsluitend in een flexpool zat, tonen we de flexpool.
    const teams = (rec.Team || []).filter(x => x && x.name);
    const eigen = teams.filter(t => !isFlexTeam(t)), basis = eigen.length ? eigen : teams;
    let winkelNaam = '';
    for (const t of basis) { const did = String(t.department_id || ''); if (eigen.length && SB_DEPT_CODE[did]) { winkelNaam = WINKEL_BV_MAP[SB_DEPT_CODE[did]].naam; break; } }
    if (!winkelNaam && basis[0]) winkelNaam = String(basis[0].name).replace(/^SLA\s*/i, '').trim();
    uit.push({ id: String(u.id), naam, email: String(u.email || '').trim().toLowerCase(), einddatum: ddmm(e), einddatumIso: e, winkelNaam, nogInDienst: e >= vandaag, bron: 'shiftbase' });
  }
  return uit.sort((a, b) => a.einddatumIso < b.einddatumIso ? 1 : -1);
}

// v0.64.0: bestanden van één medewerker (voor de handtekeningstatus van een contractverlenging): [{ titel, type, gemaakt }]
async function getBestanden(uid) {
  const rij = await sbGet('users/' + encodeURIComponent(uid) + '/files') || [];
  return rij.map(f => { const a = (f && f.Attachment) || f || {}; return { titel: String(a.title || a.name || a.filename || ''), type: String(a.content_type || ''), gemaakt: String(a.created || '') }; });
}
module.exports = { verversKopie, getGebruikers, laatsteDag, getBestanden, getMedewerkers, getVerlof, verwerk, sbGet, getContractenPerUser, getVertrokken, isoVandaag };
