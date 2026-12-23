// ============================================================
// Overzicht-tab: alle open dossiers + werklijst-tellingen.
// Zelfde selectie als rOv() + layVernieuw() in het Apps Script-dashboard.
// ============================================================
const { beveiligd } = require('./_lib/auth');
const S = require('./_lib/sheets');
const { AANZEG_VENSTER_DAGEN } = require('./_lib/config');
const { parseNLDatum, dagenTot } = require('./_lib/util');

exports.handler = beveiligd('overzicht', async () => {
  // v0.71.0: onderdelen die niet op elkaar hoeven te wachten starten meteen. Lukt er één niet, dan blijft alleen dat onderdeel leeg.
  const los = (p, wat) => p.catch(e => { console.warn(wat + ':', e.message); return null; });
  const nuNL = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Amsterdam' })), isoNu = nuNL.getFullYear() + '-' + String(nuNL.getMonth() + 1).padStart(2, '0') + '-' + String(nuNL.getDate()).padStart(2, '0');
  const alleOntslagP = los(S.getOntslag(true), 'opgezegd'), medP = los(require('./_lib/shiftbase').getMedewerkers(), 'week (Shiftbase)'),
    ketenP = los((async () => (await require('./_lib/auth').admin().from('hr_signaleringen').select('details').eq('check', 'contractketen').order('tijdstip', { ascending: false }).limit(1)).data)(), 'week (proeftijd)'),
    smP = los(require('./_lib/storemanagers').laad(), 'storemanagers'), onbP = los(require('./_lib/nieuwemw').onboardingOverzicht(isoNu), 'onboarding');
  const [loon, ontslag, som, opl] = await Promise.all([S.getLoonheffing(), S.getOntslag(), S.getSommatie(), S.getOverplaatsing()]);

  const isVerzonden = s => s && (s.indexOf('Verzonden') === 0 || s.indexOf('Verstuurd') === 0);
  // v0.27.1: open = nog niet naar salaris (Mahdia) gestuurd. Getekend/ontvangen → kolom 'Klaar voor salaris'.
  // Na een geslaagde salarismail staat 'Verwerkt' automatisch op Ja (salaris.vinkVerwerkt) en is het dossier afgerond.
  // Alleen recente dossiers (verstuurd ≤ KLAAR_DAGEN geleden), zodat oude rijen van vóór de salaris-knop niet terugkomen.
  const KLAAR_DAGEN = 90;
  const recent = d => { const v = parseNLDatum(String(d.verzenddatum || '').split(' ')[0]); const n = v ? dagenTot(v) : null; return n !== null && n >= -KLAAR_DAGEN; };
  // v0.47.3: loonheffing binnen maar indiensttredingsformulier ontbreekt → blijft open (ook als de loonheffing al naar salaris ging), zolang de uitnodiging
  // binnen het herinneringsvenster valt — zelfde selectie als de herinneringen 'indienst ontbreekt'
  const VENSTER = require('./_lib/config').INDIENST_HER_VENSTER_DAGEN || 60;
  const recentIndienst = d => { const v = parseNLDatum(String(d.verzenddatum || String(d.status || '').replace(/^\D*/, '')).split(' ')[0]); const n = v ? dagenTot(v) : null; return n !== null && n >= -VENSTER; };
  const indienstMist = d => d.ontvangen === 'Ja' && !d.docUrl2 && recentIndienst(d);
  // v0.54.2: ontslag/aanzegging ná (of rond) de uitnodiging → loonheffing niet meer nodig, niet tonen
  let OG = null; try { const O = require('./_lib/opgezegd'); const alle = await alleOntslagP, k = alle && O.kaart(alle); if (k) OG = r => O.na(k, r, O.uitnodiging(r)); } catch (e) { console.warn('opgezegd:', e.message); }
  const loonOpen = loon.filter(d => ((d.mahdia !== 'Ja' && !d.salaris && ((isVerzonden(d.status) && (d.ontvangen !== 'Ja' || recent(d))) || d.herinnering)) || indienstMist(d)) && !(OG && d.ontvangen !== 'Ja' && OG(d)));
  const controleP = require('./_lib/indienstcontrole').controleer(loonOpen); // v0.35.2: controle indiensttredingsformulier
  controleP.catch(() => {}); // de fout komt hieronder alsnog bij 'await controleP'
  const ontslagOpen = ontslag.filter(d => d.mahdia !== 'Ja' && !d.salaris && ((isVerzonden(d.status) && (d.ondertekend !== 'Ja' || recent(d))) || d.herinnering));
  try { const ctl = await require('./_lib/dossiercontrole').laad(ontslag); ontslagOpen.forEach(r => { if (ctl[r.rij]) r.controle = ctl[r.rij]; }); } catch (e) { console.warn('dossiercontrole:', e.message); } // v0.27.2
  await controleP;
  const somOpen = som.filter(d => d.verwerkt !== 'Ja');
  const oplOpen = opl.filter(d => isVerzonden(d.status) && d.ondertekend !== 'Ja');

  // v0.53.3: afgerond = naar salaris in de laatste AFGEROND_DAGEN dagen, zodat je kunt nagaan wat er (automatisch) is gebeurd.
  // Getekend-tijdstip uit hr_ondertekening; automatisch of handmatig uit hr_mails (bron 'salaris').
  const AFGEROND_DAGEN = 7;
  const salarisRecent = d => { const v = parseNLDatum(String(d.salaris || '').split(' ')[0]); const n = v ? dagenTot(v) : null; return n !== null && n <= 0 && n >= -AFGEROND_DAGEN; };
  const loonAf = loon.filter(d => salarisRecent(d) && d.docUrl2), ontslagAf = ontslag.filter(salarisRecent);
  if (loonAf.length || ontslagAf.length) {
    try {
      const { admin } = require('./_lib/auth'), { normNaam } = require('./_lib/util');
      const van = new Date(Date.now() - (AFGEROND_DAGEN + 2) * 864e5).toISOString();
      const [mails, teken] = await Promise.all([
        admin().from('hr_mails').select('door,type,rij,naam,tijdstip').eq('bron', 'salaris').gte('tijdstip', van).order('tijdstip', { ascending: false }).limit(500),
        ontslagAf.length ? admin().from('hr_ondertekening').select('naam,status,getekend_op').eq('soort', 'ontslag').eq('status', 'getekend').gte('getekend_op', new Date(Date.now() - 120 * 864e5).toISOString()).limit(1000) : Promise.resolve({ data: [] })
      ]);
      const nl = x => x ? new Date(x).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '';
      const doorLabel = d => !d ? '' : d === 'signalering' ? 'automatisch (ma/do)' : /^automatisch/.test(d) ? 'automatisch na tekenen' : 'handmatig (' + String(d).split('@')[0] + ')';
      const doorVan = (type, r) => { const m = (mails.data || []).find(x => x.type === type && (x.rij === r.rij || normNaam(x.naam) === normNaam(r.naam))); return m ? doorLabel(m.door) : ''; };
      loonAf.forEach(r => { r.salarisDoor = doorVan('loonheffing', r); });
      ontslagAf.forEach(r => {
        r.salarisDoor = doorVan('ontslag', r);
        const t = (teken.data || []).filter(x => normNaam(x.naam) === normNaam(r.naam)).map(x => x.getekend_op).sort().pop();
        if (t) r.getekendOp = nl(t);
      });
    } catch (e) { console.warn('afgerond:', e.message); }
  }

  // Aanzegging-alert: einddatum binnen AANZEG_VENSTER_DAGEN en nog niet verstuurd/ondertekend
  const aanzegAlerts = ontslag
    .map(d => ({ d, dagen: dagenTot(parseNLDatum(d.einddatum)) }))
    .filter(x => x.dagen !== null && x.dagen >= 0 && x.dagen <= AANZEG_VENSTER_DAGEN && x.d.ondertekend !== 'Ja')
    .map(x => ({ naam: x.d.naam, email: x.d.email, bedrijf: x.d.bedrijf, einddatum: x.d.einddatum, dagen: x.dagen, status: x.d.status, type: x.d.type }))
    .sort((a, b) => a.dagen - b.dagen);

  // Deze week (vandaag t/m +6): starters, laatste werkdagen, proeftijd-einde, contract-einde — voor de tijdlijn op het Overzicht
  const week = [];
  const vandaag = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Amsterdam' })); vandaag.setHours(0, 0, 0, 0);
  const tot = new Date(vandaag.getTime() + 6 * 864e5);
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const inWeek = d => d && d >= vandaag && d <= tot;
  const { normNaam } = require('./_lib/util');
  const wegNaam = new Set();
  for (const d of ontslag) { const e = parseNLDatum(d.einddatum); if (inWeek(e)) { week.push({ datum: iso(e), soort: 'laatste', naam: d.naam, email: d.email || '', winkel: '' }); wegNaam.add(normNaam(d.naam)); } }
  try {
    const med = await medP || [];
    for (const m of med) {
      const s = parseNLDatum(m.indienst); if (inWeek(s)) week.push({ datum: iso(s), soort: 'start', naam: m.naam, email: m.email || '', winkel: m.winkelNaam || '' });
      const c = parseNLDatum(m.contractEinde); if (inWeek(c) && !wegNaam.has(normNaam(m.naam))) week.push({ datum: iso(c), soort: 'contract', naam: m.naam, email: m.email || '', winkel: m.winkelNaam || '' });
    }
    const winkelVan = {}; med.forEach(m => { winkelVan[normNaam(m.naam)] = m.winkelNaam || ''; });
    week.forEach(w => { if (!w.winkel) w.winkel = winkelVan[normNaam(w.naam)] || ''; });
  } catch (e) { console.warn('week (Shiftbase):', e.message); }
  try {
    const data = await ketenP;
    const gev = (data && data[0] && data[0].details && data[0].details.gevonden) || [];
    for (const g of gev) if (g.soort === 'proeftijd') { const p = parseNLDatum(g.proeftijdEinde); if (inWeek(p)) week.push({ datum: iso(p), soort: 'proeftijd', naam: g.naam, email: g.email || '', winkel: g.winkel || '' }); }
  } catch (e) { console.warn('week (proeftijd):', e.message); }
  week.sort((a, b) => a.datum.localeCompare(b.datum) || a.soort.localeCompare(b.soort) || a.naam.localeCompare(b.naam, 'nl'));

  // v0.62.0: verjaardagen + ingeplande/aangevraagde vakantie van store managers (rechterkolom)
  const storeManagers = await smP;

  // v0.68.0: lopende onboarding via 'Nieuwe medewerker', met de volgende stap
  const onboarding = await onbP;

  return {
    onboarding, week, storeManagers, vandaag: iso(vandaag),
    bijgewerkt: new Date().toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam' }),
    stats: {
      loonTotaal: loon.length, loonOntvangen: loon.filter(d => d.ontvangen === 'Ja').length,
      ontslagTotaal: ontslag.length, ontslagOndertekend: ontslag.filter(d => d.ondertekend === 'Ja').length,
      sommaties: som.length, overplaatsingen: opl.length
    },
    werklijst: { instroom: loon.filter(d => d.ontvangen !== 'Ja' && !(OG && OG(d))).length, indienst: oplOpen.length, dossier: somOpen.length, uitstroom: ontslagOpen.filter(d => d.ondertekend !== 'Ja').length },
    aanzegAlerts,
    open: {
      loonheffing: loonOpen, ontslag: ontslagOpen, sommatie: somOpen, overplaatsing: oplOpen
    },
    afgerond: { dagen: AFGEROND_DAGEN, loonheffing: loonAf, ontslag: ontslagAf }
  };
});
