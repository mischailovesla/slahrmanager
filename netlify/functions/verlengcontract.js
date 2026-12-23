// ============================================================
// v0.69.0: verlengingscontract vanuit het dashboard. Hoort bij een vastgelegd besluit "verlengen" (/api/verlenging).
// POST { actie, mid, eindIso, ... }
//   gegevens         -> voorinvulling en stand van zaken (nog te maken / verstuurd / getekend / in Shiftbase)
//   voorbeeld        -> { pdf } verstuurt niets
//   test             -> contract met "TEST" naar de ingelogde HR-gebruiker
//   versturen        -> contract met tekenlink naar de medewerker
//   intrekken        -> tekenlink ongeldig maken, daarna kan een nieuwe versie worden gemaakt
//   shiftbase-plan / shiftbase-zetten { controle } -> getekend contract als vervolgcontract in Shiftbase (POST contracts)
// Migratie 0032. Logica: _lib/verlengcontract.js. Salarissen: _lib/salarisinzage.js.
// ============================================================
const { beveiligd, body, admin, logActie } = require('./_lib/auth');
const C = require('./_lib/config');
const CM = require('./_lib/contractmaatwerk');
const D = require('./_lib/datum');
const M = require('./_lib/mail');
const N = require('./_lib/nieuwemw');
const S = require('./_lib/sheets');
const SI = require('./_lib/salarisinzage');
const SN = require('./_lib/shiftbasenieuw');
const VC = require('./_lib/verlengcontract');
const VL = require('./_lib/verlenging');

const MIGRATIE = 'Voer eerst 0032_verlenging_contract.sql uit in de Supabase SQL Editor.';
const LEEG = { contract_verstuurd_op: null, contract_teken_id: null, contract_rij: null, contract_gegevens: null, shiftbase_bezig_op: null };
async function bewaar(id, velden) {
  const { error } = await admin().from('hr_verlenging').update(Object.assign({ bijgewerkt_op: new Date().toISOString() }, velden)).eq('id', id);
  if (error) throw new Error('hr_verlenging: ' + error.message);
}

exports.handler = beveiligd('verlenging', async (event, g) => {
  if (event.httpMethod !== 'POST') throw new Error('Gebruik POST');
  const p = body(event), actie = String(p.actie || ''), mid = String(p.mid || ''), eindIso = String(p.eindIso || '');
  if (!mid || !/^\d{4}-\d{2}-\d{2}$/.test(eindIso)) throw new Error('Medewerker of einddatum ontbreekt.');
  const SB = require('./_lib/shiftbase');
  const [{ lijst, besluiten }, sb, magZien] = await Promise.all([require('./_lib/signaleringen').laadVerlengingen(), SN.haal(), SI.mag(g.email)]);
  const item = lijst.find(x => x.mid === mid && x.eindIso === eindIso), b = VL.vind(besluiten, mid, eindIso);
  if (!item) throw new Error('Dit contract staat niet (meer) in de lijst met aflopende contracten.');
  if (!b || !/^verlengen-/.test(b.besluit)) throw new Error('Leg eerst het besluit "verlengen" vast.');
  const m = (await SB.getMedewerkers()).find(x => String(x.id) === mid); if (!m) throw new Error('Medewerker niet gevonden in Shiftbase.');
  const rij = VC.huidigeRij(sb.contracten, mid, eindIso), later = VC.latereRij(sb.contracten, mid, eindIso), uurloonNu = rij ? Number(rij.wage) || 0 : 0, naam = item.naam;
  const klaarVoor = 'contract_teken_id' in b;

  if (actie === 'gegevens') {
    const gegevens = await require('./_lib/indienst').gegevensVan(naam, item.email).catch(() => null);
    const v = VC.voorstel({ item, m, rij, types: sb.types, gegevens }); delete v.uurloonNu;
    return { naam, email: item.email, besluit: item.besluit, contract: item.contract, voorstel: v, ketenFout: VC.ketenFout(item), keten: item.keten,
      vervolg: later && !(item.contract && item.contract.inShiftbase) ? { start: N.nlDatum(later.startdate), eind: later.enddate && later.enddate !== '0000-00-00' ? N.nlDatum(later.enddate) : '' } : null,
      migratie: klaarVoor ? '' : MIGRATIE, uurloonNu: magZien ? uurloonNu : 0, maandNu: magZien && uurloonNu ? Math.round(uurloonNu * CM.fulltimeVan(m.winkelBv) * 52 / 12) : 0, fulltime: CM.fulltimeVan(m.winkelBv),
      winkels: N.WINKELS(), functies: N.FUNCTIES };
  }

  if (['voorbeeld', 'test', 'versturen'].includes(actie)) {
    const echt = actie === 'versturen', test = actie === 'test';
    if (echt) {
      if (!klaarVoor) throw new Error('Het contract is NIET verstuurd. ' + MIGRATIE);
      if (item.contract) throw new Error('Er is al een contract verstuurd op ' + item.contract.verstuurd + '. Trek dat eerst in.');
      if (later) throw new Error('Niet verstuurd: in Shiftbase staat al een vervolgcontract vanaf ' + N.nlDatum(later.startdate) + '. Verwijder dat eerst in Shiftbase, anders heeft ' + naam + ' twee contracten.');
      const kf = VC.ketenFout(item); if (kf) throw new Error('Niet verstuurd. ' + kf);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email)) throw new Error('Er staat geen geldig e-mailadres in Shiftbase.');
    }
    const f = VC.formulier({ item, uurloonNu, invoer: p.invoer }); if (f.fouten.length) throw new Error(f.fouten.join(' '));
    // Wet arbeid vreemdelingen: zelfde blokkade als bij een nieuw contract. Oudere medewerkers hebben geen digitaal indienstformulier: dan melden, niet blokkeren.
    const vb = await require('./_lib/indienstcontrole').verblijfBlokkade(naam, item.email, N.nlDatum(f.gegevens.start)), reden = String(p.verblijfReden || '').trim(), vt = l => l.map(x => x.label + ' - ' + x.tekst).join(' | ');
    if (echt && vb.fout) throw new Error('Het verblijfsdocument kon niet worden gecontroleerd. Het contract is niet verstuurd; probeer het opnieuw.');
    if (echt && vb.redenen.length && reden.length < 10) return { success: false, verblijf: true, bericht: 'Niet verstuurd: volgens het indienstformulier mag ' + naam + ' niet (zonder tewerkstellingsvergunning) bij SLA werken. ' + vt(vb.redenen) };
    if (test) f.p.naam = 'TEST ' + naam;
    f.p._huisregels = await require('./_lib/shiftbasetemplates').huisregels();
    let png = null; if (f.p.werkgeverTekent) { png = require('./_lib/brieftemplates').handtekening(); if (!png) throw new Error('Geen handtekening beschikbaar: kies "Niet digitaal".'); }
    const c = CM.bouw(f.p); if (c.fouten.length) throw new Error(c.fouten.join(' '));
    const pdf = await require('./_lib/pdf').maakOpgemaakteBrief(c.tekst, { titel: c.titel, handtekening: png }), bestandsnaam = 'Verlenging_arbeidsovereenkomst_' + D.veiligeNaam(f.p.naam) + '.pdf', veilig = SI.verberg(c.samenvatting);
    const info = { samenvatting: magZien ? c.samenvatting : veilig, loonBron: f.bron, let_op: (vb.redenen.length ? ['NIET VERSTUREN: ' + vt(vb.redenen)] : []).concat(vb.fout ? ['Het verblijfsdocument kon niet worden gecontroleerd.'] : !vb.bekend ? ['Er is geen digitaal indienstformulier: controleer zelf of nationaliteit of verblijfsvergunning een probleem is.'] : [], vb.aandacht.map(x => x.label + ': ' + x.tekst), f.let_op, c.let_op) };
    if (actie === 'voorbeeld') { await logActie({ door: g.email, actie: 'document', bron: 'verlenging', veld: 'contract-voorbeeld', naam, details: veilig }); return Object.assign({ pdf: pdf.toString('base64'), bestandsnaam }, info); }

    // Eerst de ondertekening klaarzetten, dan pas mailen: zo is er nooit een mail zonder werkende tekenlink
    const O = require('./_lib/ondertekening'), to = test ? g.email : item.email;
    const tid = await O.aanmaken({ soort: 'contract', type: 'contract-verlenging', titel: (test ? '[TEST] ' : '') + c.titel, naam: f.p.naam, email: to, rij: null, taal: 'NL', pdf, door: g.email });
    const trekIn = () => admin().from('hr_ondertekening').update({ status: 'ingetrokken' }).eq('id', tid);
    const ml = VC.mail(f.p.naam, f.gegevens, c.c.bv, require('./_lib/uploads').uploadLink('contract', f.p.naam), test);
    if (echt) { try { await bewaar(b.id, { contract_verstuurd_op: new Date().toISOString(), contract_teken_id: tid, contract_gegevens: f.gegevens }); } catch (e) { await trekIn(); throw new Error('Het contract is NIET verstuurd. ' + e.message); } }
    let resendId;
    try { resendId = await M.verstuur({ to, subject: ml.subject, text: ml.text, html: ml.html, attachments: [{ filename: bestandsnaam, content: pdf.toString('base64') }], tags: [{ name: 'bron', value: 'verlenging-contract' }] }); }
    catch (e) { await trekIn(); if (echt) await bewaar(b.id, LEEG).catch(() => {}); throw new Error('De mail is niet verstuurd: ' + e.message); }
    let brief = null;
    if (echt) {
      try {
        brief = await S.logBrief({ naam, email: to, bv: c.c.bv, categorie: SI.CATEGORIE, onderwerp: c.titel + ' (' + c.samenvatting + ')', tekst: CM.redigeer(c.tekst), metPdf: true }, D.stempel());
        await admin().from('hr_ondertekening').update({ rij: brief }).eq('id', tid); await bewaar(b.id, { contract_rij: brief });
      } catch (e) { console.warn('verlenging logboek:', e.message); info.let_op.push('Het contract is verstuurd, maar het logboek kon niet worden bijgewerkt.'); }
    }
    await M.logMail({ door: g.email, bron: 'verlenging-contract', type: test ? 'contract-test' : 'contract', naar: to, naam: f.p.naam, onderwerp: ml.subject, taal: 'NL', rij: brief, resend_id: resendId });
    await logActie({ door: g.email, actie: 'mail', bron: 'verlenging', veld: test ? 'contract-test' : 'contract', rij: brief, naam, nieuw: to, details: veilig });
    if (echt && vb.redenen.length) await logActie({ door: g.email, actie: 'wijzig', bron: 'verlenging', veld: 'verblijf-blokkade-genegeerd', naam, nieuw: reden.slice(0, 200), details: 'Contract verstuurd ondanks verblijfssignaal: ' + vt(vb.redenen) });
    return Object.assign({ bericht: test ? 'TESTcontract verstuurd naar ' + to + ' (jezelf).' : 'Contract verstuurd naar ' + to + ', met een link om digitaal te tekenen.' }, info);
  }

  if (!klaarVoor) throw new Error(MIGRATIE);
  if (actie === 'intrekken') {
    if (!item.contract) throw new Error('Er is geen verstuurd contract om in te trekken.');
    if (item.contract.getekend) throw new Error('Dit contract is al getekend en kan niet meer worden ingetrokken.');
    if (b.contract_teken_id) {
      const { data, error } = await admin().from('hr_ondertekening').update({ status: 'ingetrokken', code_hash: null }).eq('id', b.contract_teken_id).eq('status', 'wacht').select('id');
      if (error) throw new Error('hr_ondertekening: ' + error.message);
      if (!(data || []).length) throw new Error('De status van dit contract is net gewijzigd. Ververs de lijst.');
    }
    await bewaar(b.id, LEEG);
    await logActie({ door: g.email, actie: 'intrekken', bron: 'verlenging', veld: 'contract', naam, nieuw: 'ingetrokken' });
    return { bericht: 'Contract ingetrokken: de tekenlink werkt niet meer. ' + naam + ' krijgt hier geen bericht van.' };
  }

  if (actie === 'shiftbase-plan' || actie === 'shiftbase-zetten') {
    if (!item.contract || !item.contract.getekend) throw new Error('Dit kan pas als het contract getekend is.');
    if (item.contract.inShiftbase) throw new Error('Dit contract staat al in Shiftbase.');
    const pl = VC.plan({ item, gegevens: b.contract_gegevens, sb });
    if (actie === 'shiftbase-plan') return { fouten: pl.fouten, let_op: pl.let_op, controle: pl.controle, toon: (pl.toon || []).map(t => t[0] === 'Uurloon' && !magZien ? [t[0], '€ •••'] : t) };
    if (pl.fouten.length) throw new Error(pl.fouten.join(' '));
    if (!p.controle || p.controle !== pl.controle) throw new Error('De gegevens zijn veranderd sinds het controlescherm. Open het opnieuw.');
    const { data: slot, error: se } = await admin().from('hr_verlenging').update({ shiftbase_bezig_op: new Date().toISOString() }).eq('id', b.id).is('shiftbase_contract_id', null).or('shiftbase_bezig_op.is.null,shiftbase_bezig_op.lt.' + new Date(Date.now() - 3e5).toISOString()).select('id');
    if (se) throw new Error('hr_verlenging: ' + se.message);
    if (!(slot || []).length) throw new Error('Dit contract wordt al in Shiftbase gezet. Wacht even en ververs de lijst.');
    let id = '';
    try { const d = await SN.post('contracts', pl.payload); id = String((d.Contract || d).id || ''); if (!id) throw new Error('Shiftbase gaf geen contractnummer terug.'); }
    catch (e) {
      // Onbekende uitkomst (time-out): kijken of het contract er toch staat, nooit blind opnieuw proberen
      if (!e.zeker) {
        const na = await SB.sbGet('contracts').catch(() => null); if (!na) throw new Error('Shiftbase reageerde niet goed (' + e.message + '). Kijk in Shiftbase of het contract er al staat voordat je het opnieuw probeert.');
        const x = VC.latereRij(na, mid, eindIso); if (x) id = String(x.id);
      }
      if (!id) { await bewaar(b.id, { shiftbase_bezig_op: null }).catch(() => {}); throw new Error('Niet in Shiftbase gezet. ' + e.message); }
    }
    let staart = ''; try { await bewaar(b.id, { shiftbase_contract_id: id, shiftbase_op: new Date().toISOString(), shiftbase_door: g.email, shiftbase_bezig_op: null }); } catch (e) { staart = ' Het dashboard kon dit niet vastleggen (' + e.message + ').'; }
    await logActie({ door: g.email, actie: 'aanmaken', bron: 'verlenging', veld: 'shiftbase', naam, nieuw: id, details: 'Vervolgcontract vanaf ' + N.nlDatum(b.contract_gegevens.start) + (b.contract_gegevens.eind ? ' t/m ' + N.nlDatum(b.contract_gegevens.eind) : ' (vast)') });
    await SB.verversKopie().catch(e => console.warn('shiftbase-kopie:', e.message)); // v0.72.0: pas nadat alles is vastgelegd
    return { bericht: 'Het nieuwe contract van ' + naam + ' staat in Shiftbase.' + staart };
  }
  throw new Error('Onbekende actie.');
});
