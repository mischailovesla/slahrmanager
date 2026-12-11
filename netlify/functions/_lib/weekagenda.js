// ============================================================
// v0.65.0: Weekagenda (maandag, aan Mischa): bespreekpunten voor de weekly + welke winkels Nynke en Lisa kunnen bezoeken
//   Bronnen (alleen lezen, niets nieuws berekend):
//     winkelprestaties.laad()  -> KPI's per winkel t.o.v. SLA, rode/oranje signalen, verbandenmonitor
//     winkelmail.laad()/bouw() -> open HR-acties per winkel (contracten, proeftijd, formulieren, vertrek)
//   bouw(wp, hr, opt)   puur: { bezoek, punten, goed, hr }   (getest in tests/weekagenda.test.js)
//   html(r) / plain(r)  mail
//   laad(opt)           haalt de bronnen op (ververs = altijd vers) en roept bouw aan
//   Instelling: C.WEEKAGENDA_VERDELING = { Lisa: [domeinen], Nynke: [domeinen] }  (domeinen: gast, kwaliteit, kosten, training, team; leeg = geen verdeling)
//   Lisa ondersteunt de store managers, Nynke het personeel: bij elke winkel staat dus wie waarvoor kan gaan.
//   Cijfers komen uit de laatste 3 AFGESLOTEN maanden (zelfde als tab Winkelprestaties), training = stand van nu.
// ============================================================
const C = require('./config');
const T = require('./sjablonen');

const F = 'font-family:Arial,sans-serif;';
const esc = T.esc;
const ROOD = '#c0392b', ORANJE = '#e8824a', GROEN = '#009f4b';

// Wat doe je als je in de winkel bent, per domein van de signalen
const FOCUS = {
  gast: 'Gastbeleving: loop een dienst mee op binnenkomst en service, bespreek de mystery-guestfeedback met de store manager',
  kwaliteit: 'Winkelcheck/hygiëne: loop de checklist samen door en kijk wat structureel terugkomt',
  training: 'Training: maak per medewerker zichtbaar wat openstaat (Kas → Rapportage) en spreek een datum af',
  kosten: 'Rooster en uren: loonkosten en omzet per uur naast het rooster leggen, kijk naar de rustige uren',
  team: 'Team en verzuim: gesprek met de store manager over ziekmeldingen, bezetting en hoe het team erbij zit'
};
// Vraag voor de weekly per domein
const VRAAG = {
  gast: 'Wat zien we terug in de mystery-guestfeedback en wie pakt dat per winkel op?',
  kwaliteit: 'Welke afwijkingen uit de winkelcheck komen week na week terug?',
  training: 'Wie is eigenaar van de trainingsachterstand per winkel en wanneer is die weg?',
  kosten: 'Past het rooster bij de omzet per uur, en waar zit de ruimte?',
  team: 'Wat zit er achter de ziekmeldingen en welke ondersteuning is nodig?'
};
// Praktische kanten van winkels die afwijken van het standaardformat (voor het plannen van een bezoek)
const WINKEL_NOTITIE = [
  [/zuidas/i, 'Zuidas is in het weekend dicht: plan een werkdag.'],
  [/admiraal/i, 'Admiraal de Ruijterweg sluit om 20:00: kom ruim daarvoor.']
];
const MAX_BEZOEK = 5, MAX_PUNTEN = 4;

const komma = s => String(s == null ? '' : s).replace('.', ',');
const lijstTekst = a => a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' en ' + a[a.length - 1];
const ernstRang = { rood: 0, oranje: 1, grijs: 2 };

function persoonVanDomein(d) {
  const v = C.WEEKAGENDA_VERDELING || {};
  return Object.keys(v).find(p => (v[p] || []).includes(d)) || '';
}

// ---- puur ----
function bouw(wp, hr, opt) {
  opt = opt || {};
  const max = opt.maxBezoek || MAX_BEZOEK;
  const kp = Object.fromEntries((wp.kpis || []).map(k => [k.key, k]));
  const sla = (wp.totaal && wp.totaal.waarden) || {};

  // 1. Bezoekadvies: winkels met rode/oranje signalen, zwaarste eerst (wp.winkels is al op aandacht gesorteerd)
  const bezoek = (wp.winkels || []).filter(w => w.aandacht > 0).slice(0, max).map(w => {
    const sig = (w.signalen || []).filter(s => s.ernst !== 'grijs' && s.soort !== 'combinatie');
    // per persoon (Lisa = store managers, Nynke = personeel): waar die op moet letten, zwaarste signaal eerst
    const per = {}, taken = [];
    sig.slice().sort((a, b) => ernstRang[a.ernst] - ernstRang[b.ernst]).forEach(s => {
      if (!FOCUS[s.domein]) return;
      const p = persoonVanDomein(s.domein);
      let t = per[p]; if (!t) { t = per[p] = { persoon: p, focus: [] }; taken.push(t); }
      if (!t.focus.includes(FOCUS[s.domein])) t.focus.push(FOCUS[s.domein]);
    });
    const cijfers = (wp.kpis || []).map(k => ({ k, x: w.waarden[k.key] })).filter(o => o.x && ['rood', 'oranje'].includes(o.x.status))
      .map(o => ({ label: o.k.kort, f: o.x.f, sla: sla[o.k.key] ? sla[o.k.key].f : '-', status: o.x.status }));
    const notitie = (WINKEL_NOTITIE.find(([re]) => re.test(w.naam)) || [])[1] || '';
    return { naam: w.naam, ernst: sig.some(s => s.ernst === 'rood') ? 'rood' : 'oranje', aandacht: w.aandacht,
      redenen: sig.slice(0, 3).map(s => ({ titel: s.titel, uitleg: s.uitleg, ernst: s.ernst })), meer: Math.max(0, sig.length - 3),
      taken, cijfers, notitie, combinatie: (w.signalen || []).some(s => s.soort === 'combinatie') };
  });

  // 2. Bespreekpunten voor de weekly
  const punten = [];
  const combi = (wp.winkels || []).filter(w => (w.signalen || []).some(s => s.soort === 'combinatie')).map(w => w.naam);
  if (combi.length) punten.push({ soort: 'combinatie', kop: combi.length + ' winkel' + (combi.length === 1 ? '' : 's') + ' met signalen op meerdere gebieden tegelijk',
    tekst: lijstTekst(combi) + (combi.length === 1 ? ': het zit niet bij één losse KPI, dus pak deze winkel als eerste.' : ': het zit niet bij één losse KPI, dus pak deze winkels als eerste.'), vraag: combi.length === 1 ? 'Wie gaat hier als eerste naartoe?' : 'Wie neemt welke van deze winkels als eerste mee?' });
  (wp.kpis || []).map(k => {
    const lijst = (wp.winkels || []).map(w => ({ w, x: w.waarden[k.key] })).filter(o => o.x && ['rood', 'oranje'].includes(o.x.status));
    if (!lijst.length) return null;
    const rood = lijst.filter(o => o.x.status === 'rood').length, van = (wp.winkels || []).filter(w => w.waarden[k.key]).length;
    lijst.sort((a, b) => k.richting === 'hoog' ? a.x.v - b.x.v : b.x.v - a.x.v);
    return { k, lijst, rood, van, score: rood * 3 + (lijst.length - rood) };
  }).filter(Boolean).filter(o => o.rood > 0 || o.lijst.length >= 2 || o.k.key === 'mg').sort((a, b) => b.score - a.score).forEach(o => {
    const slaF = sla[o.k.key] ? sla[o.k.key].f : '-', vorige = punten.find(p => p.soort === 'kpi' && p.domein === o.k.domein);
    // twee KPI's in hetzelfde domein (bv. loonkosten + omzet per uur) = één bespreekpunt
    if (vorige) { vorige.tekst += ' Ook ' + o.k.label.toLowerCase() + ' (SLA ' + slaF + '): ' + o.lijst.slice(0, 3).map(x => x.w.naam + ' ' + x.x.f).join(', ') + '.'; return; }
    if (punten.filter(p => p.soort === 'kpi').length >= MAX_PUNTEN) return;
    punten.push({ soort: 'kpi', key: o.k.key, domein: o.k.domein, kop: o.k.label + ': ' + o.lijst.length + ' van ' + o.van + ' winkel' + (o.van === 1 ? '' : 's') + ' onder het SLA-niveau (SLA ' + slaF + ')',
      tekst: 'Het verst af: ' + o.lijst.slice(0, 4).map(x => x.w.naam + ' ' + x.x.f).join(', ') + '.', vraag: VRAAG[o.k.domein] || '', eigenaar: persoonVanDomein(o.k.domein) });
  });
  (wp.verbanden || []).filter(v => v.status === 'bevestigd').slice(0, 2).forEach(v => punten.push({ soort: 'verband', kop: 'Bevestigd verband: ' + v.label, tekst: v.zin + ' Samenhang, geen bewezen oorzaak.', vraag: 'Is dit herkenbaar op de winkelvloer?' }));
  if (hr && hr.totaal) {
    const t = hr.totaal, d = [];
    if (t.contracten) d.push(t.contracten + ' aflopend(e) contract(en) zonder besluit' + (hr.winkels.filter(x => x.contracten).length ? ' (' + lijstTekst(hr.winkels.filter(x => x.contracten).map(x => x.naam + ' ' + x.contracten)) + ')' : ''));
    if (t.proeftijd) d.push(t.proeftijd + ' proeftijd(en) die binnenkort aflopen');
    if (t.wacht) d.push(t.wacht + ' document(en) waar nog op de medewerker gewacht wordt (tekenen of formulier)');
    if (t.vertrek) d.push(t.vertrek + ' vertrek(ken) deze of volgende week');
    if (d.length) punten.push({ soort: 'hr', kop: 'Open acties bij de store managers', tekst: d.join('; ') + '.', vraag: 'Wat pakt Nynke op voor het personeel en waar herinnert Lisa de store managers aan?' });
  }

  // 3. Goed nieuws: beste winkel per KPI (alleen groen, genoeg metingen)
  const goed = [];
  [['mg', 'Mystery guest'], ['wc', 'Winkelcheck'], ['tr', 'Training'], ['ou', 'Omzet per uur']].forEach(([key, label]) => {
    const k = kp[key]; if (!k) return;
    const lijst = (wp.winkels || []).map(w => ({ w, x: w.waarden[key] })).filter(o => o.x && o.x.status === 'groen' && !(key === 'mg' && o.x.n < 2) && !(o.w.aandacht > 0) && sla[key] && (k.richting === 'hoog' ? o.x.v > sla[key].v : o.x.v < sla[key].v));
    if (!lijst.length) return;
    lijst.sort((a, b) => k.richting === 'hoog' ? b.x.v - a.x.v : a.x.v - b.x.v);
    goed.push({ label, naam: lijst[0].w.naam, f: lijst[0].x.f, sla: sla[key] ? sla[key].f : '-' });
  });

  return { periode: wp.periode, laatsteMaand: wp.laatsteMaand, bezoek, punten, goed, hr: hr && hr.totaal ? hr.totaal : null, metVerdeling: bezoek.some(b => b.taken.some(t => t.persoon)), aantalWinkels: (wp.winkels || []).length };
}

// ---- mail ----
const datumNL = d => new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', weekday: 'long', day: 'numeric', month: 'long' }).format(d || new Date());
const korteDatum = d => new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short' }).format(d || new Date());
const onderwerp = (r, d) => 'Weekagenda ' + korteDatum(d) + ': ' + (r.bezoek.length ? 'bezoek ' + lijstTekst(r.bezoek.slice(0, 3).map(b => b.naam)) : 'geen winkel met signalen') + ' · ' + r.punten.length + ' punten voor de weekly';

function bezoekKaart(b) {
  const kleur = b.ernst === 'rood' ? ROOD : ORANJE;
  return '<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:10px"><tr><td style="padding:12px 14px;background:#f8f3f0;border-radius:8px;border-left:4px solid ' + kleur + ';' + F + 'font-size:13px;color:#333d3a;line-height:1.55">'
    + '<div style="font-size:15px;font-weight:700">' + esc(b.naam) + (b.combinatie ? ' <span style="font-size:11px;color:' + ROOD + '">meerdere gebieden</span>' : '') + '</div>'
    + (b.cijfers.length ? '<div style="color:#888078;font-size:12px;margin:2px 0 6px">' + b.cijfers.map(c => esc(c.label) + ' <strong style="color:' + (c.status === 'rood' ? ROOD : ORANJE) + '">' + esc(c.f) + '</strong> (SLA ' + esc(c.sla) + ')').join(' &middot; ') + '</div>' : '')
    + '<ul style="margin:0 0 6px;padding-left:18px">' + b.redenen.map(x => '<li>' + esc(x.titel) + '</li>').join('') + (b.meer ? '<li style="color:#888078">+ ' + b.meer + ' ander(e) signaal/signalen in het dashboard</li>' : '') + '</ul>'
    + b.taken.map(t => '<div style="margin-top:3px"><strong>' + (t.persoon ? esc(t.persoon) : 'Waar op letten') + ':</strong> ' + t.focus.map(esc).join(' &middot; ') + '</div>').join('')
    + (b.notitie ? '<div style="color:#888078;font-size:12px;margin-top:4px">' + esc(b.notitie) + '</div>' : '')
    + '</td></tr></table>';
}
function html(r, opt) {
  opt = opt || {};
  const st = F + 'font-size:14px;color:#333d3a;line-height:1.6', h = F + 'font-size:16px;font-weight:700;color:#333d3a;margin:22px 0 8px';
  const url = opt.url || '';
  let b = '<tr><td style="padding:28px 36px 26px">'
    + '<p style="' + st + ';margin:0 0 4px">Goedemorgen Mischa,</p>'
    + '<p style="' + st + ';margin:0 0 6px">Dit is de weekagenda voor ' + esc(datumNL(opt.nu)) + '. Cijfers: ' + esc(r.periode) + ' (laatste 3 afgesloten maanden), training is de stand van nu.</p>'
    + '<h3 style="' + h + '">Waar kun je Nynke en Lisa heen sturen?</h3>'
    + (r.bezoek.length ? ('<p style="' + F + 'font-size:12px;color:#888078;margin:0 0 8px">Gesorteerd op zwaarte, de zwaarste winkel staat bovenaan.' + (r.metVerdeling ? ' Lisa ondersteunt de store managers, Nynke het personeel.' : '') + '</p>') + r.bezoek.map(bezoekKaart).join('') : '<p style="' + st + ';margin:0">Geen enkele winkel heeft nu een rood of oranje signaal.</p>')
    + '<h3 style="' + h + '">Bespreekpunten voor de weekly</h3>'
    + (r.punten.length ? '<ol style="' + st + ';margin:0;padding-left:20px">' + r.punten.map(p => '<li style="margin-bottom:10px"><strong>' + esc(p.kop) + '</strong><br>' + esc(p.tekst) + (p.vraag ? '<br><em style="color:#888078">Vraag: ' + esc(p.vraag) + (p.eigenaar ? ' &middot; Eigenaar: ' + esc(p.eigenaar) : '') + '</em>' : '') + '</li>').join('') + '</ol>' : '<p style="' + st + ';margin:0">Niets opvallends deze week.</p>')
    + (r.goed.length ? '<h3 style="' + h + '">Goed om te noemen</h3><ul style="' + st + ';margin:0;padding-left:18px">' + r.goed.map(g => '<li>' + esc(g.label) + ': <strong>' + esc(g.naam) + '</strong> ' + esc(g.f) + ' (SLA ' + esc(g.sla) + ')</li>').join('') + '</ul>' : '')
    + (url ? '<p style="' + st + ';margin:20px 0 0"><a href="' + esc(url) + '" style="color:' + GROEN + '">Open Winkelprestaties in het HR Dashboard</a></p>' : '')
    + (r.fouten && r.fouten.length ? '<p style="' + F + 'font-size:12px;color:' + ROOD + ';margin:14px 0 0">Let op, niet alle bronnen waren beschikbaar: ' + esc(r.fouten.join(' · ')) + '</p>' : '')
    + '<p style="' + F + 'font-size:11px;color:#888078;margin:16px 0 0">Alleen geaggregeerde cijfers per winkel, geen namen van medewerkers. Vertrouwelijk.</p></td></tr>';
  return T.slaWrap(T.slaHead(GROEN, 'Operations &middot; Weekagenda') + b + T.slaFoot());
}
function plain(r, opt) {
  opt = opt || {};
  const l = ['Weekagenda ' + datumNL(opt.nu), 'Cijfers: ' + r.periode + ' (laatste 3 afgesloten maanden), training = stand van nu', '', 'WAAR KUN JE NYNKE EN LISA HEEN STUREN?'];
  if (!r.bezoek.length) l.push('Geen enkele winkel heeft nu een rood of oranje signaal.');
  r.bezoek.forEach((b, i) => {
    l.push((i + 1) + '. ' + b.naam + ' [' + b.ernst + ']');
    if (b.cijfers.length) l.push('   ' + b.cijfers.map(c => c.label + ' ' + c.f + ' (SLA ' + c.sla + ')').join(' | '));
    b.redenen.forEach(x => l.push('   - ' + x.titel));
    if (b.meer) l.push('   - + ' + b.meer + ' ander(e) signaal/signalen in het dashboard');
    b.taken.forEach(t => l.push('   ' + (t.persoon || 'Waar op letten') + ': ' + t.focus.join(' | ')));
    if (b.notitie) l.push('   ' + b.notitie);
  });
  l.push('', 'BESPREEKPUNTEN VOOR DE WEEKLY');
  r.punten.forEach((p, i) => { l.push((i + 1) + '. ' + p.kop, '   ' + p.tekst); if (p.vraag) l.push('   Vraag: ' + p.vraag + (p.eigenaar ? ' (eigenaar: ' + p.eigenaar + ')' : '')); });
  if (!r.punten.length) l.push('Niets opvallends deze week.');
  if (r.goed.length) { l.push('', 'GOED OM TE NOEMEN'); r.goed.forEach(g => l.push('- ' + g.label + ': ' + g.naam + ' ' + g.f + ' (SLA ' + g.sla + ')')); }
  if (opt.url) l.push('', 'Winkelprestaties: ' + opt.url);
  if (r.fouten && r.fouten.length) l.push('', 'Let op, niet alle bronnen waren beschikbaar: ' + r.fouten.join(' | '));
  return l.join('\n') + '\n';
}

// ---- ophalen ----
function hrTelling(data, bouwFn) {
  const winkels = (data.winkels || []).map(w => { const b = bouwFn(data, w); return { naam: w, wacht: b.wacht.length, contracten: b.contracten.length, proeftijd: b.proeftijd.length, nieuw: b.nieuw.length, vertrek: b.vertrek.length }; });
  const som = k => winkels.reduce((s, x) => s + x[k], 0);
  return { winkels, totaal: { wacht: som('wacht'), contracten: som('contracten'), proeftijd: som('proeftijd'), nieuw: som('nieuw'), vertrek: som('vertrek') } };
}
async function laad(opt) {
  opt = opt || {};
  const fouten = [];
  const WP = require('./winkelprestaties');
  const wpP = WP.laad(12, true).catch(e => { fouten.push('Winkelprestaties: ' + e.message); return null; });
  const hrP = (async () => {
    try { const WM = require('./winkelmail'), data = await WM.laad(); (data.fouten || []).forEach(f => fouten.push('HR-acties: ' + (f && f.message || f))); return hrTelling(data, WM.bouw); }
    catch (e) { fouten.push('HR-acties: ' + e.message); return null; }
  })();
  const [wp, hr] = await Promise.all([wpP, hrP]);
  if (!wp) throw new Error('Geen winkelcijfers beschikbaar: ' + fouten.join(' · '));
  const r = bouw(wp, hr, opt);
  r.fouten = (wp.fouten || []).concat(fouten);
  return r;
}

module.exports = { bouw, html, plain, onderwerp, laad, hrTelling, persoonVanDomein, FOCUS, VRAAG };
