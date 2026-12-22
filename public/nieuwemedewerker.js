// v0.65.0: tab "Nieuwe medewerker" (Instroom). Praat met /api/nieuwe-medewerker. Gebruikt api/toast/esc uit app.js via window.HR_API.
(function () {
  var g = function (id) { return document.getElementById(id); };
  var A = function () { return window.HR_API; }, esc = function (s) { return A().esc(s); };
  var data = null, bezig = false;
  var STATUS = { uitgenodigd: ['Uitgenodigd', 'bo'], gegevens_binnen: ['Gegevens binnen', 'bg'], gecontroleerd: ['Gecontroleerd', 'bg'], contract_verstuurd: ['Contract verstuurd', 'bb'], getekend: ['Getekend', 'bg'], klaar_voor_rooster: ['In Shiftbase', 'bg'], actief: ['Actief', 'bg'], uit_dienst: ['Uit dienst', 'bdk'], ingetrokken: ['Ingetrokken', 'bdk'] };
  var kort = function (iso) { var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; };
  function melding(cls, tekst) { g('nm-melding').innerHTML = tekst ? '<div class="alert ' + cls + '" style="margin:0;font-size:.84rem">' + esc(tekst) + '</div>' : ''; }
  function vulOpties(id, rijen, leeg) { g(id).innerHTML = (leeg ? '<option value="">' + esc(leeg) + '</option>' : '') + rijen.map(function (r) { return '<option value="' + esc(r.code) + '">' + esc(r.label || r.naam) + '</option>'; }).join(''); }
  function formulier() {
    return { voornaam: g('nm-voornaam').value, tussenvoegsel: g('nm-tussen').value, achternaam: g('nm-achternaam').value, email: g('nm-email').value, winkel: g('nm-winkel').value, taal: g('nm-taal').value,
      aanbod: { functie: g('nm-functie').value, startdatum: g('nm-start').value, vorm: g('nm-vorm').value, uren: g('nm-uren').value, duur: g('nm-duur').value, einddatum: g('nm-eind').value } };
  }
  function leegForm() { ['nm-voornaam', 'nm-tussen', 'nm-achternaam', 'nm-email', 'nm-start', 'nm-uren', 'nm-eind'].forEach(function (i) { g(i).value = ''; }); g('nm-functie').value = ''; g('nm-vorm').value = ''; g('nm-duur').value = 'bepaald'; urenAan(); }
  // v0.67.1: einddatum = 7 maanden na de start (dag ervoor), alleen bij bepaalde tijd; blijft aanpasbaar
  function eindVan(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return '';
    var y = +m[1], mo = +m[2] - 1 + 7, d = +m[3], x = new Date(y, mo, 1), last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
    var e = new Date(x.getFullYear(), x.getMonth(), Math.min(d, last) - 1, 12);
    return e.getFullYear() + '-' + ('0' + (e.getMonth() + 1)).slice(-2) + '-' + ('0' + e.getDate()).slice(-2);
  }
  function autoEind(startId, duurId, eindId) { var st = g(startId).value; if (st && g(duurId).value !== 'onbepaald') g(eindId).value = eindVan(st); }
  function urenAan() { var v = g('nm-vorm').value; g('nm-uren').disabled = v === 'oproep'; if (v === 'oproep') g('nm-uren').value = ''; g('nm-eind').disabled = g('nm-duur').value === 'onbepaald'; if (g('nm-eind').disabled) g('nm-eind').value = ''; }
  function stap(ok, label) { return '<span class="badge ' + (ok ? 'bg' : 'boat') + '" title="' + esc(label) + '">' + (ok ? '✓ ' : '· ') + esc(label) + '</span> '; }
  // v0.67.9: signalen over het verblijfsdocument (rood = contract geblokkeerd)
  function verblijfHtml(m) {
    if (!m.verblijf) return '';
    var f = function (kleur) { return function (x) { return '<br><span class="badge ' + kleur + '" title="' + esc(x.tekst) + '">' + esc(x.label) + '</span>'; }; };
    return m.verblijf.blokkade.map(f('br')).join('') + m.verblijf.aandacht.map(f('bo')).join('');
  }
  function vlaggen(m) {
    var h = verblijfHtml(m);
    if (m.id_gecontroleerd_op) h += '<br><span class="badge bg" title="Gecontroleerd door ' + esc(m.id_gecontroleerd_door || '') + '">ID gecontroleerd · geldig tot ' + kort(m.id_geldig_tot) + '</span>';
    if (m.id_verloop === 'verlopen') h += '<br><span class="badge br">ID verlopen</span>'; else if (m.id_verloop === 'binnenkort') h += '<br><span class="badge bo">ID verloopt binnen 3 mnd</span>';
    h += m.id_origineel_gezien_op ? '<br><span class="badge bg">Origineel gezien ' + kort(m.id_origineel_gezien_op) + '</span>' : (m.id_gecontroleerd_op && m.status !== 'uit_dienst' ? '<br><span class="badge boat">Origineel nog niet gezien</span>' : '');
    if (m.id_retour_reden) h += '<br><span class="badge bo" title="' + esc(m.id_retour_reden) + '">Retour: ' + esc(m.id_retour_reden.slice(0, 40)) + '</span>';
    if (m.contract_getekend_op) h += '<br><span class="badge bg">Contract getekend ' + kort(m.contract_getekend_op) + '</span>'; else if (m.contract_verstuurd_op) h += '<br><span class="badge bb">Contract verstuurd ' + kort(m.contract_verstuurd_op) + '</span>';
    if (m.id_bewaren_tot) h += '<br><span style="color:#888;font-size:.72rem">ID bewaren tot ' + kort(m.id_bewaren_tot) + '</span>';
    return h;
  }
  function rij(m) {
    var st = STATUS[m.status] || [m.status, 'boat'], v = m.voortgang || {}, a = m.aanbod || {}, f = (data.functies.filter(function (x) { return x.code === a.functie; })[0] || {}).label || '';
    var info = [f, a.startdatum ? 'start ' + kort(a.startdatum) : '', a.vorm === 'oproep' ? 'oproep' : a.uren ? a.uren + ' u/wk' : ''].filter(Boolean).join(' · ');
    var acties = '';
    var idKlaar = m.voortgang && m.voortgang.id;
    if (idKlaar && ['uitgenodigd', 'gegevens_binnen', 'gecontroleerd'].indexOf(m.status) > -1) acties += '<button class="btn bp bsm" data-nm="controleren" data-id="' + esc(m.id) + '" type="button">' + (m.id_gecontroleerd_op ? 'Opnieuw controleren' : 'ID controleren') + '</button> <button class="btn bd bsm" data-nm="retour" data-id="' + esc(m.id) + '" type="button">Retour</button> ';
    if (m.status !== 'ingetrokken' && m.status !== 'uit_dienst') acties += '<button class="btn bd bsm" data-nm="dag1" data-id="' + esc(m.id) + '" type="button" title="Link voor de store manager: originele ID gezien">SM-link</button> ';
    if (m.status !== 'ingetrokken' && m.status !== 'uit_dienst' && m.status !== 'uitgenodigd') acties += '<button class="btn bd bsm" data-nm="uitdienst" data-id="' + esc(m.id) + '" type="button">Uit dienst</button> ';
    if (m.id_opruimen) acties += '<button class="btn bd bsm" data-nm="opruimen" data-id="' + esc(m.id) + '" type="button" style="color:#a02">ID-kopie verwijderen</button> ';
    if (m.status !== 'ingetrokken' && m.status !== 'uit_dienst') acties += '<button class="btn bp bsm" data-nm="contract" data-id="' + esc(m.id) + '" type="button">Contract</button> ';
    if (m.status === 'getekend' && !m.shiftbase_id) acties += '<button class="btn bp bsm" data-nm="shiftbase" data-id="' + esc(m.id) + '" type="button">Zet in Shiftbase</button> ';
    if (m.status === 'uitgenodigd') acties += '<button class="btn bd bsm" data-nm="herinneren" data-id="' + esc(m.id) + '" type="button">Herinnering</button> ';
    if (m.id_bestanden && m.id_bestanden.length) m.id_bestanden.forEach(function (b, i) { acties += '<button class="btn bd bsm" data-nm="id" data-id="' + esc(m.id) + '" data-key="' + esc(b.key) + '" type="button">ID ' + (i + 1) + '</button> '; });
    if (m.status !== 'ingetrokken' && m.status !== 'uit_dienst') acties += '<button class="btn bd bsm" data-nm="intrekken" data-id="' + esc(m.id) + '" type="button">Intrekken</button>';
    return '<tr><td><strong>' + esc(m.naam) + '</strong><br><span style="color:#888;font-size:.76rem">' + esc(m.email) + ' · ' + esc(m.winkel) + ' · ' + esc(m.taal) + (info ? '<br>' + esc(info) : '') + '</span></td>'
      + '<td><span class="badge ' + st[1] + '">' + esc(st[0]) + '</span><br><span style="color:#888;font-size:.74rem">' + (m.uitgenodigd_op ? 'uitgenodigd ' + kort(m.uitgenodigd_op) : '') + (m.aantal_herinneringen ? ' · ' + m.aantal_herinneringen + '× herinnerd' : '') + '</span>' + vlaggen(m) + '</td>'
      + '<td>' + stap(v.gegevens, 'Gegevens') + stap(v.id, 'ID') + stap(v.loon, 'Loonheffing') + '</td><td class="nm-acties">' + acties + '</td></tr>';
  }
  function tekenLijst() {
    var rijen = data.medewerkers;
    g('nm-count').textContent = rijen.length;
    g('nm-lijst').innerHTML = rijen.length ? '<table><thead><tr><th>Medewerker</th><th>Status</th><th>Stappen</th><th></th></tr></thead><tbody>' + rijen.map(rij).join('') + '</tbody></table>' : '<p style="color:#888;font-size:.85rem">Nog geen nieuwe medewerkers via de wizard aangemaakt.</p>';
  }
  async function laad() {
    var r = await A().api('/api/nieuwe-medewerker');
    if (!r.success) { g('nm-lijst').innerHTML = '<div class="alert rood" style="font-size:.84rem">' + esc(r.bericht || 'Laden mislukt') + (/0028|relation|does not exist/i.test(r.bericht || '') ? '<br>Heb je de migratie <code>0028_medewerkers.sql</code> in Supabase uitgevoerd?' : '') + '</div>'; return; }
    var eerst = !data; data = r; g('nm-afzender-naam').textContent = r.afzender || '';
    if (eerst) {
      vulOpties('nm-winkel', r.winkels.map(function (w) { return { code: w.code, label: w.naam }; }), 'Kies winkel…');
      vulOpties('nm-functie', r.functies, 'Later bepalen');
      vulOpties('nm-vorm', r.vormen, 'Later bepalen');
      vulOpties('nm-duur', r.duren); urenAan();
    }
    tekenLijst();
    if (r.verblijfFout) A().toast('De verblijfsdocumenten konden niet worden gecontroleerd', 'err');
  }
  async function aanmaken(preview) {
    if (bezig) return; bezig = true; melding('', '');
    var b = Object.assign({ actie: 'aanmaken', preview: !!preview }, formulier());
    var r = await A().api('/api/nieuwe-medewerker', b);
    bezig = false;
    if (!r.success) { melding('rood', r.bericht || 'Mislukt'); return; }
    if (preview) {
      var w = window.open('', '_blank'); if (w) { w.document.write('<title>' + esc(r.subject) + '</title><div style="font:13px Arial;padding:10px;background:#eee">Onderwerp: <strong>' + esc(r.subject) + '</strong> · voorbeeld, niets verstuurd</div>' + r.html); w.document.close(); }
      return;
    }
    melding(r.mailFout ? 'oranje' : 'groen', r.bericht); A().toast(r.bericht, r.mailFout ? 'err' : 'ok');
    if (!r.mailFout) leegForm();
    await laad();
  }
  async function actie(a, id, extra) {
    var r = await A().api('/api/nieuwe-medewerker', Object.assign({ actie: a, id: id }, extra || {}));
    if (!r.success) { A().toast(r.bericht || 'Mislukt', 'err'); return null; }
    return r;
  }
  function koppel() {
    g('nm-aanmaken').onclick = function () { aanmaken(false); };
    g('nm-preview').onclick = function () { aanmaken(true); };
    g('nm-ververs').onclick = laad;
    // v0.68.3: naam onder de welkomstmails aanpassen (vakantie, overdracht)
    g('nm-afzender').onclick = async function () {
      var v = prompt('Wie ondertekent de welkomstmail en de mail na het tekenen van het contract?\nBijvoorbeeld: Mischa, Ymke, of "Ymke en Nynke". Geldt voor alle mails vanaf nu.', (data && data.afzender) || '');
      if (v === null || !v.trim() || (data && v.trim() === data.afzender)) return;
      var r = await A().api('/api/nieuwe-medewerker', { actie: 'afzender', naam: v.trim() });
      A().toast(r.success ? r.bericht : r.bericht || 'Mislukt', r.success ? 'ok' : 'err');
      if (r.success) { if (data) data.afzender = r.afzender; g('nm-afzender-naam').textContent = r.afzender; }
    };
    g('nm-contract').onclick = function (e) { var k = e.target.closest('button[data-nmc]'); if (k) contractActie(k.getAttribute('data-nmc')); };
    g('nm-vorm').onchange = urenAan; g('nm-duur').onchange = function () { urenAan(); autoEind('nm-start', 'nm-duur', 'nm-eind'); };
    g('nm-start').onchange = function () { autoEind('nm-start', 'nm-duur', 'nm-eind'); };
    g('nm-contract').onchange = function (e) { if (e.target.id === 'nma-start' || e.target.id === 'nma-duur') autoEind('nma-start', 'nma-duur', 'nma-eind'); };
    g('nm-lijst').onclick = async function (e) {
      var k = e.target.closest('button[data-nm]'); if (!k) return;
      var id = k.getAttribute('data-id'), soort = k.getAttribute('data-nm'), m = data.medewerkers.filter(function (x) { return x.id === id; })[0];
      if (soort === 'contract') { contractPaneel(m); return; }
      if (soort === 'shiftbase') { k.disabled = true; await sbPaneel(m); k.disabled = false; return; }
      if (soort === 'herinneren') { k.disabled = true; var r = await actie('herinneren', id); if (r) { A().toast(r.bericht, 'ok'); await laad(); } else k.disabled = false; }
      if (soort === 'id') { var u = await actie('id-bekijken', id, { key: k.getAttribute('data-key') }); if (u) window.open(u.url, '_blank', 'noopener'); }
      if (soort === 'controleren') {
        var gt = prompt('Controleer de kopie (leesbaar, foto klopt, gegevens kloppen).\nTot wanneer is het document geldig? (dd-mm-jjjj)', m && m.id_geldig_tot ? kort(m.id_geldig_tot) : '');
        if (!gt) return; var rc = await actie('controleren', id, { geldig_tot: gt.trim() }); if (rc) { A().toast(rc.bericht, 'ok'); await laad(); }
      }
      if (soort === 'retour') {
        var rr = prompt('Waarom stuur je de ID terug? (komt in de mail aan de medewerker)\nBijvoorbeeld: foto onscherp, achterkant ontbreekt, document verlopen.'); if (!rr || !rr.trim()) return;
        var r3 = await actie('retour', id, { reden: rr.trim() }); if (r3) { A().toast(r3.bericht, 'ok'); await laad(); }
      }
      if (soort === 'dag1') {
        var dl = await actie('dag1-link', id); if (!dl) return;
        try { await navigator.clipboard.writeText(dl.url); A().toast('Link gekopieerd (' + dl.dagen + ' dagen geldig): stuur hem naar de store manager', 'ok'); } catch (e2) { prompt('Kopieer deze link voor de store manager:', dl.url); }
      }
      if (soort === 'uitdienst') {
        var ud = prompt('Uitdienstdatum van ' + (m ? m.naam : '') + ' (dd-mm-jjjj)?\nDe ID-kopie mag daarna bewaard blijven tot 31 december van het vijfde jaar erna.'); if (!ud) return;
        var r4 = await actie('uit-dienst', id, { datum: ud.trim() }); if (r4) { A().toast(r4.bericht, 'ok'); await laad(); }
      }
      if (soort === 'opruimen') {
        if (!confirm('De bewaartermijn van de ID-kopie van ' + (m ? m.naam : '') + ' is verstreken. Nu definitief verwijderen?')) return;
        var r5 = await actie('id-opruimen', id); if (r5) { A().toast(r5.bericht, 'ok'); await laad(); }
      }
      if (soort === 'intrekken') {
        var reden = prompt('Waarom trek je de uitnodiging van ' + (m ? m.naam : '') + ' in? (verplicht)\nEen eventuele ID-kopie wordt direct verwijderd.');
        if (!reden || !reden.trim()) return;
        var r2 = await actie('intrekken', id, { reden: reden.trim() }); if (r2) { A().toast(r2.bericht, 'ok'); await laad(); }
      }
    };
  }

  // ---- v0.67.0: contract maken (voorbeeld, test naar jezelf, echt versturen) ----
  var cId = null, cFt = 38, cBekend = false;
  function cMelding(cls, t) { var e = g('nmc-melding'); if (e) e.innerHTML = t ? '<div class="alert ' + cls + '" style="margin:8px 0 0;font-size:.82rem">' + esc(t) + '</div>' : ''; }
  function contractPaneel(m) {
    cId = m.id; var a = m.aanbod || {}, sla = a.functie === 'SLA_MAKER', f = (data.functies.filter(function (x) { return x.code === a.functie; })[0] || {}).label || 'functie nog niet gekozen';
    var ontbreekt = !a.functie || !a.startdatum || !a.vorm, vast = a.vorm === 'vaste_uren'; cFt = m.fulltime || 38; cBekend = !!m.bedragBekend && !a.bedrag;
    var opt = function (rijen, sel) { return rijen.map(function (x) { return '<option value="' + esc(x.code) + '"' + (x.code === sel ? ' selected' : '') + '>' + esc(x.label) + '</option>'; }).join(''); };
    var aanbodHtml = '<details' + (ontbreekt ? ' open' : '') + ' style="margin:0 0 12px"><summary style="cursor:pointer;font-size:.82rem;font-weight:700">Aanbod aanpassen (functie, start, contractvorm)</summary><div style="padding-top:8px">'
      + '<div class="fr"><div class="fg"><label>Functie</label><select id="nma-functie"><option value="">Kies…</option>' + opt(data.functies, a.functie) + '</select></div><div class="fg"><label>Startdatum</label><input type="date" id="nma-start" value="' + esc(a.startdatum || '') + '"></div></div>'
      + '<div class="fr"><div class="fg"><label>Contractvorm</label><select id="nma-vorm"><option value="">Kies…</option>' + opt(data.vormen, a.vorm) + '</select></div><div class="fg"><label>Uren per week</label><input type="number" id="nma-uren" min="1" max="48" step="0.5" value="' + esc(a.vorm === 'oproep' ? '' : a.uren || '') + '"></div></div>'
      + '<div class="fr"><div class="fg"><label>Duur</label><select id="nma-duur">' + opt(data.duren, a.duur || 'bepaald') + '</select></div><div class="fg"><label>Einddatum <span style="color:#888;font-weight:400">(standaard 7 maanden)</span></label><input type="date" id="nma-eind" value="' + esc(a.einddatum || '') + '"></div></div>'
      + '<button class="btn bd bsm" data-nmc="aanbod" type="button">Aanbod opslaan</button></div></details>';
    g('nm-contract').innerHTML = '<div class="cm-kop">Contract voor ' + esc(m.naam) + '</div><div class="alert grijs" style="margin:0 0 10px;font-size:.82rem">' + esc(f) + (a.startdatum ? ' · start ' + kort(a.startdatum) : '') + (a.vorm === 'oproep' ? ' · oproep' : a.uren ? ' · ' + a.uren + ' u/wk' : '') + '. Adres en geboortedatum komen uit stap 1 van de wizard.'
      + (ontbreekt ? '<br><strong>Vul eerst functie, startdatum en contractvorm in het aanbod in (de medewerker zelf kan dat niet).</strong>' : '') + '</div>'
      + (m.verblijf && m.verblijf.blokkade.length ? '<div class="alert rood" style="margin:0 0 10px;font-size:.82rem"><strong>Niet versturen.</strong> ' + m.verblijf.blokkade.map(function (x) { return esc(x.label + ': ' + x.tekst); }).join('<br>') + '</div>' : '') + aanbodHtml
      + '<div class="fr">' + (sla ? '<div class="fg"><label>Uurloon <span style="color:#888;font-weight:400">(leeg = automatisch op leeftijd en startdatum)</span></label><input type="text" id="nmc-uurloon" placeholder="automatisch"></div>' : '<div class="fg"><label>Bruto maandsalaris (fulltime) <span style="color:#c0392b">verplicht</span></label><input type="text" id="nmc-bedrag" value="' + esc(a.bedrag || '') + '" placeholder="' + (m.bedragBekend && !a.bedrag ? 'vastgelegd (afgeschermd)' : 'bijv. 3250') + '"></div>')
      + (vast ? '<div class="fg"><label>Contracturen per week <span style="color:#c0392b">verplicht</span></label><input type="number" id="nmc-uren" min="1" max="48" step="0.5" value="' + esc(a.uren || '') + '" placeholder="bijv. 32"></div></div><div id="nmc-rato"></div><div class="fr">' : '')
      + '<div class="fg"><label>Proeftijd (maanden) <span style="color:#888;font-weight:400">(leeg = wettelijk)</span></label><input type="number" id="nmc-proef" min="0" max="2"></div>' + (vast ? '' : '</div>')
      + (vast ? '' : '<div class="fr">') + '<div class="fg"><label>Duur</label><select id="nmc-maanden"' + (a.duur === 'onbepaald' ? ' disabled' : '') + '><option value="">' + (a.duur === 'onbepaald' ? 'Onbepaalde tijd' : a.einddatum ? 'Volgens aanbod (t/m ' + kort(a.einddatum) + ')' : 'Standaard (7 maanden)') + '</option>' + (a.duur === 'onbepaald' ? '' : '<option value="7">7 maanden</option><option value="12">12 maanden</option><option value="16">16 maanden</option>') + '</select></div>' + (vast ? '</div><div class="fr">' : '')
      + '<div class="fg"><label>Ondertekening werkgever</label><select id="nmc-teken"><option value="jop">Handtekening i.o. Jop</option><option value="uit">Niet digitaal</option></select></div></div>'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn bd" data-nmc="voorbeeld" type="button">📄 Voorbeeld-PDF</button><button class="btn bp" data-nmc="test" type="button">🧪 TESTcontract naar mezelf</button><button class="btn bd" data-nmc="echt" type="button">✉️ Verstuur aan de medewerker</button></div>'
      + (m.status === 'contract_verstuurd' ? '<label style="display:block;margin-top:8px;font-size:.8rem"><input type="checkbox" id="nmc-opnieuw"> Contract is al verstuurd: opnieuw versturen</label>' : '')
      + '<div id="nmc-melding"></div><div class="alert grijs" style="margin:10px 0 0;font-size:.76rem">Het TESTcontract gaat naar jouw eigen e-mailadres met "TEST" voor de naam, de status van de medewerker verandert niet. Als je het ondertekent komt de getekende kopie in het dossier onder de naam "TEST …": haal die daarna weg.</div>';
    ['nmc-uren', 'nmc-bedrag'].forEach(function (i) { if (g(i)) g(i).oninput = rato; }); rato();
    g('nm-contract').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  // v0.68.1: salaris naar rato direct tonen (zelfde berekening als in het contract)
  function bedragUit(v) { var s = String(v || '').replace(/[€\s]/g, ''); if (s.indexOf(',') > -1) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); var n = Number(s); return n > 0 ? n : 0; }
  function rato() {
    var e = g('nmc-rato'); if (!e) return;
    var u = Number(String(g('nmc-uren').value).replace(',', '.')), b = bedragUit((g('nmc-bedrag') || {}).value), eu = function (n) { return '€ ' + n.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    var nl = String(u).replace('.', ','), kl = 'grijs', t;
    if (!(u > 0)) { kl = 'oranje'; t = 'Vul de contracturen per week in.'; }
    else if (u > cFt) { kl = 'oranje'; t = nl + ' uur is meer dan fulltime (' + cFt + ' uur).'; }
    else if (!b) t = nl + ' van ' + cFt + ' uur per week.' + (cBekend ? '' : ' Vul het fulltime salaris in om het salaris naar rato te zien.');
    else t = u === cFt ? 'Fulltime (' + cFt + ' uur): <strong>' + eu(b) + '</strong> bruto per maand.' : nl + ' van ' + cFt + ' uur: <strong>' + eu(Math.round(b * u / cFt * 100) / 100) + '</strong> bruto per maand (fulltime ' + eu(b) + ').';
    e.innerHTML = '<div class="alert ' + kl + '" style="margin:0 0 12px;font-size:.84rem">' + t + '</div>';
  }
  // ---- v0.67.11: in Shiftbase zetten (controlescherm, dan pas aanmaken) ----
  var sbControle = '';
  async function sbPaneel(m) {
    cId = m.id; sbControle = '';
    var p = g('nm-contract'); p.innerHTML = '<div class="cm-kop">' + esc(m.naam) + ' in Shiftbase zetten</div><p style="color:#888;font-size:.85rem">Gegevens ophalen uit Shiftbase…</p>';
    p.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    var r = await A().api('/api/nieuwe-medewerker', { actie: 'shiftbase-plan', id: m.id });
    var h = '<div class="cm-kop">' + esc(m.naam) + ' in Shiftbase zetten</div>';
    if (!r.success) { p.innerHTML = h + '<div class="alert rood" style="font-size:.82rem">' + esc(r.bericht || 'Mislukt') + '</div>'; return; }
    if (r.fouten.length) h += '<div class="alert rood" style="margin:0 0 10px;font-size:.82rem">' + r.fouten.map(esc).join('<br>') + '</div>';
    if (r.let_op.length) h += '<div class="alert oranje" style="margin:0 0 10px;font-size:.82rem">' + r.let_op.map(esc).join('<br>') + '</div>';
    if (r.controle) {
      sbControle = r.controle;
      h += '<table style="margin:0 0 10px"><tbody>' + r.toon.map(function (t) { return '<tr><td style="color:#888">' + esc(t[0]) + '</td><td><strong>' + esc(t[1]) + '</strong></td></tr>'; }).join('') + '</tbody></table>'
        + '<label style="display:block;margin:0 0 10px;font-size:.82rem"><input type="checkbox" id="sb-uitnodigen" checked> Stuur de medewerker meteen de uitnodiging van Shiftbase</label>'
        + '<button class="btn bp" id="sb-zet" data-nmc="sb-zet" type="button">Klopt, zet in Shiftbase</button>';
    } else if (r.bestaat && r.bestaat.actief) h += '<button class="btn bd" data-nmc="sb-koppel" type="button">Koppel aan het bestaande account</button>';
    p.innerHTML = h + '<div id="nmc-melding"></div>';
  }
  async function sbActie(soort) {
    if (bezig) return; bezig = true; var k = g('sb-zet'); if (k) { k.disabled = true; k.textContent = 'Bezig…'; }
    var r = await A().api('/api/nieuwe-medewerker', soort === 'sb-koppel' ? { actie: 'shiftbase-koppelen', id: cId } : { actie: 'shiftbase-zetten', id: cId, controle: sbControle, uitnodigen: !!(g('sb-uitnodigen') || {}).checked });
    bezig = false;
    if (!r.success) { cMelding('rood', r.bericht || 'Mislukt'); if (k) k.textContent = 'Open het controlescherm opnieuw'; await laad(); return; }
    g('nm-contract').innerHTML = '<div class="alert groen" style="font-size:.84rem">' + esc(r.bericht) + '</div>'; A().toast(r.bericht, 'ok'); await laad();
  }
  async function aanbodOpslaan() {
    var ao = { functie: g('nma-functie').value, startdatum: g('nma-start').value, vorm: g('nma-vorm').value, uren: g('nma-uren').value, duur: g('nma-duur').value, einddatum: g('nma-eind').value };
    var r = await A().api('/api/nieuwe-medewerker', { actie: 'bewerken', id: cId, aanbod: ao });
    if (!r.success) { cMelding('rood', r.bericht || 'Mislukt'); return; }
    A().toast(r.bericht, 'ok'); await laad(); var m = data.medewerkers.filter(function (x) { return x.id === cId; })[0]; if (m) contractPaneel(m);
  }
  async function contractActie(soort) {
    if (soort === 'aanbod') return aanbodOpslaan();
    if (soort === 'sb-zet' || soort === 'sb-koppel') return sbActie(soort);
    var o = { id: cId, bedrag: (g('nmc-bedrag') || {}).value, uurloon: (g('nmc-uurloon') || {}).value, proeftijd: g('nmc-proef').value, maanden: g('nmc-maanden').value, teken: g('nmc-teken').value, opnieuw: !!(g('nmc-opnieuw') && g('nmc-opnieuw').checked) };
    if (g('nmc-uren')) { o.uren = g('nmc-uren').value; if (!(Number(String(o.uren).replace(',', '.')) > 0)) { cMelding('rood', 'Vul de contracturen per week in.'); g('nmc-uren').focus(); return; } }
    if (soort === 'echt') {
      var hm = data.medewerkers.filter(function (x) { return x.id === cId; })[0], blok = hm && hm.verblijf ? hm.verblijf.blokkade : [];
      if (blok.length) {
        var vr = prompt('NIET VERSTUREN\n\n' + blok.map(function (x) { return x.label + ': ' + x.tekst; }).join('\n') + '\n\nKlopt het formulier niet? Annuleer en stuur het indienstformulier retour.\nToch versturen? Vul de reden in (minimaal 10 tekens, komt in het logboek):');
        if (!vr || vr.trim().length < 10) { cMelding('rood', 'Contract niet verstuurd.'); return; }
        o.verblijfReden = vr.trim();
      }
    }
    if (soort === 'echt' && !confirm('Het contract nu écht naar de medewerker sturen?' + (o.uren ? '\n\nContracturen: ' + String(o.uren).replace('.', ',') + ' per week' : ''))) return;
    var r = await A().api('/api/nieuwe-medewerker', Object.assign(o, { actie: soort === 'voorbeeld' ? 'contract-voorbeeld' : 'contract-versturen', test: soort === 'test' }));
    if (!r.success) { cMelding('rood', r.bericht || 'Mislukt'); return; }
    var tekst = (r.bericht ? r.bericht + ' ' : '') + r.samenvatting + (r.loon && r.loon.bron ? ' · loon: ' + r.loon.bron : '') + (r.let_op && r.let_op.length ? ' · Let op: ' + r.let_op.join(' ') : '');
    cMelding(r.verblijfBlokkade ? 'rood' : r.let_op && r.let_op.length ? 'oranje' : 'groen', tekst);
    if (soort === 'voorbeeld' && r.pdf) { var bin = atob(r.pdf), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); window.open(URL.createObjectURL(new Blob([u8], { type: 'application/pdf' })), '_blank'); }
    if (soort !== 'voorbeeld') { A().toast(r.bericht, 'ok'); await laad(); }
  }
  var gekoppeld = false;
  window.nieuwemwLaad = function () { if (!gekoppeld && g('nm-aanmaken')) { gekoppeld = true; koppel(); } laad(); };
})();
