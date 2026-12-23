// v0.69.0: verlengingscontract maken, versturen en in Shiftbase zetten. Praat met /api/verlengcontract.
// Openen: window.openVerlengContract({ mid, eindIso, naam }, naAfloop). Gebruikt api/toast/esc uit app.js via window.HR_API.
(function () {
  var g = function (id) { return document.getElementById(id); }, A = function () { return window.HR_API; }, esc = function (s) { return A().esc(s); };
  var nl = function (s) { return String(s || '').split('-').reverse().join('-'); };
  var wie = null, na = null, d = null, controle = '', bezig = false, beurt = 0;
  function modal() {
    if (g('vc-modal')) return;
    var e = document.createElement('div'); e.className = 'mo'; e.id = 'vc-modal';
    e.innerHTML = '<div class="modal" style="max-width:720px"><div class="mh" style="background:#333d3a"><div class="mti" id="vc-titel"></div><button class="mc" type="button" data-vc="sluit" aria-label="Sluiten">×</button></div><div class="mb2" id="vc-body"></div><div class="mf" id="vc-voet" style="flex-wrap:wrap"></div></div>';
    document.body.appendChild(e);
    e.addEventListener('click', function (ev) { var k = ev.target.closest && ev.target.closest('[data-vc]'); if (ev.target === e) return sluit(); if (k) doe(k.getAttribute('data-vc')); });
    e.addEventListener('input', function (ev) { if (/^vc-/.test(ev.target.id || '')) reken(); });
    e.addEventListener('change', function (ev) { if (ev.target.id === 'vc-functie' || ev.target.id === 'vc-vorm') velden(); });
  }
  function sluit() { if (!bezig) g('vc-modal').classList.remove('open'); }
  function blok(kleur, html) { return '<div class="alert ' + kleur + '" style="margin:0 0 12px;font-size:.84rem">' + html + '</div>'; }
  function meld(kleur, tekst) { var e = g('vc-melding'); if (e) { e.innerHTML = tekst ? blok(kleur, esc(tekst)) : ''; if (tekst) e.scrollIntoView({ block: 'nearest' }); } }
  function knop(actie, tekst, klas) { return '<button class="btn ' + klas + '" type="button" data-vc="' + actie + '">' + tekst + '</button>'; }
  function api(actie, extra) { return A().api('/api/verlengcontract', Object.assign({ actie: actie, mid: wie.mid, eindIso: wie.eindIso }, extra || {})); }

  window.openVerlengContract = function (x, klaar) {
    modal(); wie = x; na = klaar || null; g('vc-titel').textContent = 'Verlenging: ' + x.naam; g('vc-modal').classList.add('open'); laad();
  };
  async function laad() {
    var b = ++beurt; d = null; controle = ''; g('vc-voet').innerHTML = ''; g('vc-body').innerHTML = '<p class="grijs">Gegevens ophalen uit Shiftbase…</p>';
    var r = await api('gegevens'); if (b !== beurt) return;
    if (!r.success) { g('vc-body').innerHTML = blok('rood', esc(r.bericht || 'Mislukt')); return; }
    d = r; if (r.contract) return stand(b);
    form();
  }
  function kop() {
    var v = d.voorstel, vast = d.besluit.besluit === 'verlengen-vast';
    return blok('grijs', '<strong>' + (vast ? 'Vast contract' : 'Tijdelijk contract') + '</strong> van ' + nl(v.start) + (vast ? '' : ' tot en met <strong>' + nl(v.eind) + '</strong>') + '<br>Gaat naar ' + esc(d.email || 'geen e-mailadres bekend'));
  }
  // Stand na versturen: wacht op handtekening, getekend (controlescherm Shiftbase) of klaar
  async function stand(b) {
    var c = d.contract, h = blok('grijs', 'Contract vanaf ' + nl(c.start) + (c.eind ? ' tot en met ' + nl(c.eind) : ' (vast)') + '<br>Verstuurd op ' + esc(c.verstuurd) + ' naar ' + esc(d.email));
    if (c.inShiftbase) { g('vc-body').innerHTML = h + blok('groen', 'Getekend en in Shiftbase gezet.'); return; }
    if (!c.getekend) { g('vc-body').innerHTML = h + blok('oranje', 'Nog niet getekend. Klopt er iets niet? Trek het contract in en maak een nieuwe versie.') + '<div id="vc-melding"></div>'; g('vc-voet').innerHTML = knop('intrekken', 'Contract intrekken', 'bd'); return; }
    g('vc-body').innerHTML = h + '<p class="grijs">Getekend op ' + esc(c.getekend) + '. Controlescherm ophalen…</p>';
    var r = await api('shiftbase-plan'); if (b !== beurt) return;
    h += blok('groen', 'Getekend op ' + esc(c.getekend) + '.');
    if (!r.success) { g('vc-body').innerHTML = h + blok('rood', esc(r.bericht || 'Mislukt')); return; }
    if (r.fouten.length) h += blok('rood', r.fouten.map(esc).join('<br>'));
    if (r.let_op.length) h += blok('oranje', r.let_op.map(esc).join('<br>'));
    if (r.controle) { controle = r.controle; h += '<p style="margin:0 0 6px"><strong>Dit komt in Shiftbase:</strong></p><table style="margin:0 0 12px"><tbody>' + r.toon.map(function (t) { return '<tr><td style="color:#888">' + esc(t[0]) + '</td><td><strong>' + esc(t[1]) + '</strong></td></tr>'; }).join('') + '</tbody></table>'; g('vc-voet').innerHTML = knop('zetten', 'Klopt, zet in Shiftbase', 'bp'); }
    g('vc-body').innerHTML = h + '<div id="vc-melding"></div>';
  }
  function form() {
    var v = d.voorstel, opt = function (rijen, sel) { return '<option value="">Kies…</option>' + rijen.map(function (x) { return '<option value="' + esc(x.code) + '"' + (x.code === sel ? ' selected' : '') + '>' + esc(x.label || x.naam) + '</option>'; }).join(''); };
    var inp = function (id, label, w, extra) { return '<div class="fg" id="' + id + '-fg"><label for="' + id + '">' + label + '</label><input id="' + id + '" value="' + esc(w || '') + '" ' + (extra || 'type="text"') + '></div>'; };
    var stop = d.migratie || d.ketenFout || (d.vervolg ? 'In Shiftbase staat al een vervolgcontract vanaf ' + d.vervolg.start + (d.vervolg.eind ? ' t/m ' + d.vervolg.eind : '') + '. Verwijder dat eerst in Shiftbase. Tot die tijd kun je alleen een voorbeeld of test maken.' : '');
    g('vc-body').innerHTML = kop() + (stop ? blok('rood', esc(stop)) : '')
      + '<div class="fr"><div class="fg"><label for="vc-functie">Functie</label><select id="vc-functie">' + opt(d.functies, v.functie) + '</select></div><div class="fg"><label for="vc-winkel">Winkel</label><select id="vc-winkel">' + opt(d.winkels, v.winkel) + '</select></div></div>'
      + '<div class="fr"><div class="fg" id="vc-vorm-fg"><label for="vc-vorm">Contractvorm</label><select id="vc-vorm"><option value="oproep">Oproep (nul uren)</option><option value="vast"' + (v.vorm === 'vast' ? ' selected' : '') + '>Vaste uren</option></select></div>' + inp('vc-uren', 'Contracturen per week', v.uren, 'type="number" min="1" max="48" step="0.5"') + '</div>'
      + '<div class="fr">' + inp('vc-uurloon', 'Uurloon <span style="font-weight:400">(leeg = automatisch)</span>', '', 'type="text" inputmode="decimal" placeholder="' + (d.uurloonNu ? 'nu € ' + String(d.uurloonNu.toFixed(2)).replace('.', ',') : 'automatisch') + '"') + inp('vc-bedrag', 'Bruto maandsalaris (fulltime)', '', 'type="text" inputmode="decimal" placeholder="' + (d.maandNu ? 'nu ongeveer € ' + d.maandNu : 'bijv. 3250') + '"')
      + '<div class="fg"><label for="vc-teken">Ondertekening werkgever</label><select id="vc-teken"><option value="jop">Handtekening i.o. Jop</option><option value="uit">Niet digitaal</option></select></div></div><div id="vc-rato"></div>'
      + '<div class="fr">' + inp('vc-geb', 'Geboortedatum', v.geboortedatum, 'type="date"') + inp('vc-adres', 'Straat en huisnummer', v.adres) + '</div>' + inp('vc-pc', 'Postcode en woonplaats', v.postcodePlaats)
      + (v.geboortedatum ? '' : blok('oranje', 'De geboortedatum ontbreekt in Shiftbase. Vul hem hier in, en liefst ook in Shiftbase.')) + '<div id="vc-melding"></div>';
    g('vc-voet').innerHTML = knop('voorbeeld', 'Voorbeeld-PDF', 'bd') + knop('test', 'Test naar mezelf', 'bd') + (stop ? '' : knop('versturen', 'Verstuur naar ' + esc(d.naam.split(' ')[0]), 'bp'));
    velden();
  }
  function velden() { // Sla maker = uurloon (oproep of vaste uren); Store Manager en Junior = maandsalaris met vaste uren
    var sla = g('vc-functie').value === 'SLA_MAKER', vast = !sla || g('vc-vorm').value === 'vast', toon = function (id, aan) { g(id + '-fg').style.display = aan ? '' : 'none'; };
    toon('vc-vorm', sla); toon('vc-uren', vast); toon('vc-uurloon', sla); toon('vc-bedrag', !sla); reken();
  }
  function reken() {
    var e = g('vc-rato'); if (!e) return; e.innerHTML = ''; if (g('vc-functie').value === 'SLA_MAKER') return;
    var s = g('vc-bedrag').value.replace(/[€\s]/g, ''), n = Number(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(',', '.')), u = Number(g('vc-uren').value), eu = function (x) { return '€ ' + x.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    if (n > 0 && u > 0) e.innerHTML = blok('grijs', u < d.fulltime ? String(u).replace('.', ',') + ' van ' + d.fulltime + ' uur: <strong>' + eu(Math.round(n * u / d.fulltime * 100) / 100) + '</strong> bruto per maand' : 'Fulltime: <strong>' + eu(n) + '</strong> bruto per maand');
  }
  function invoer() { var w = function (id) { return g(id).value; }; return { functie: w('vc-functie'), winkel: w('vc-winkel'), vorm: w('vc-functie') === 'SLA_MAKER' ? w('vc-vorm') : 'vast', uren: w('vc-uren'), uurloon: w('vc-uurloon'), bedrag: w('vc-bedrag'), geboortedatum: w('vc-geb'), adres: w('vc-adres'), postcodePlaats: w('vc-pc'), teken: w('vc-teken') }; }
  function toonPdf(b64) { var bin = atob(b64), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return URL.createObjectURL(new Blob([u8], { type: 'application/pdf' })); }
  async function doe(actie) {
    if (actie === 'sluit') return sluit();
    if (bezig || !d) return;
    var extra = {}, venster = null;
    if (actie === 'intrekken' && !confirm('Contract van ' + d.naam + ' intrekken? De tekenlink werkt dan niet meer.')) return;
    if (actie === 'versturen' && !confirm('Contract nu versturen naar ' + d.naam + ' (' + d.email + ')?\n\n' + (d.voorstel.eind ? 'Tijdelijk, ' + nl(d.voorstel.start) + ' t/m ' + nl(d.voorstel.eind) : 'Vast contract vanaf ' + nl(d.voorstel.start)))) return;
    if (actie === 'zetten') extra.controle = controle;
    if (['voorbeeld', 'test', 'versturen'].indexOf(actie) > -1) extra.invoer = invoer();
    if (actie === 'voorbeeld') venster = window.open('', '_blank'); // direct bij de klik openen, anders houdt de browser het tegen
    bezig = true; var ks = g('vc-voet').querySelectorAll('button'); ks.forEach(function (k) { k.disabled = true; }); meld('grijs', 'Bezig…');
    var r = await api(actie === 'zetten' ? 'shiftbase-zetten' : actie, extra);
    if (!r.success && r.verblijf) {
      var reden = prompt(r.bericht + '\n\nToch versturen? Vul de reden in (minimaal 10 tekens, komt in het logboek):');
      if (reden && reden.trim().length >= 10) r = await api(actie, Object.assign(extra, { verblijfReden: reden.trim() }));
    }
    bezig = false; ks.forEach(function (k) { k.disabled = false; });
    if (!r.success) { if (venster) venster.close(); meld('rood', r.bericht || 'Mislukt'); return; }
    var info = [r.bericht, r.samenvatting, r.loonBron ? 'Loon: ' + r.loonBron : ''].filter(Boolean).join(' · ') + (r.let_op && r.let_op.length ? ' · Let op: ' + r.let_op.join(' ') : '');
    if (actie === 'voorbeeld') { var url = toonPdf(r.pdf); if (venster) venster.location = url; else window.open(url, '_blank'); }
    if (actie === 'voorbeeld' || actie === 'test') { meld(r.let_op && r.let_op.length ? 'oranje' : 'groen', info); return; }
    A().toast(r.bericht, 'ok'); if (na) na();
    if (actie === 'intrekken') return laad();
    g('vc-voet').innerHTML = ''; g('vc-body').innerHTML = blok(r.let_op && r.let_op.length ? 'oranje' : 'groen', esc(info));
  }
})();
