// ============================================================
// v0.65.0: ID-kopie van een nieuwe medewerker (identificatieplicht werkgever).
// Bewust APART van _lib/uploads.js (bucket hr-documenten): deze bestanden gaan nooit mee naar salaris of in een mail.
//   Bucket 'hr-identiteit' (privé). Upload rechtstreeks vanuit de browser via een getekende upload-URL.
//   In de database staat alleen type, geldigheid en het pad; BSN en documentnummer staan alleen in de kopie.
//   SOORTEN        kaart (voor- + achterkant) · paspoort (pagina met foto + achterkant)
//   magic(buf)     herkent het echte bestandstype aan de eerste bytes (niet alleen het mimetype dat de browser opgeeft)
//   startUpload / registreer / signedUrl
//   bewaarTot(uitdienst)  31 december van het vijfde jaar ná het jaar van uitdiensttreding (Rijksoverheid/Ondernemersplein)
// Geen rijbewijs: besluit Mischa 16-12-2026.
// ============================================================
const { admin } = require('./auth');

const BUCKET = 'hr-identiteit';
const MAX_BYTES = 15 * 1024 * 1024;
const SOORTEN = {
  kaart: { label: 'ID-kaart', labelEN: 'ID card', bestanden: [
    { key: 'id1', label: 'Voorkant', labelEN: 'Front' },
    { key: 'id2', label: 'Achterkant', labelEN: 'Back' }] },
  paspoort: { label: 'Paspoort', labelEN: 'Passport', bestanden: [
    { key: 'id1', label: 'Pagina met foto', labelEN: 'Photo page' },
    { key: 'id2', label: 'Achterkant van het paspoort', labelEN: 'Back of the passport' }] }
};
const MIME = { 'application/pdf': 'pdf', 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic' };
const HEIC_MERKEN = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'];

// Echt bestandstype aan de eerste bytes: 'pdf' | 'jpeg' | 'png' | 'webp' | 'heic' | ''
function magic(buf) {
  if (!buf || buf.length < 12) return '';
  if (buf.slice(0, 4).toString('latin1') === '%PDF') return 'pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf[0] === 0x89 && buf.slice(1, 4).toString('latin1') === 'PNG') return 'png';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (buf.slice(4, 8).toString('latin1') === 'ftyp' && HEIC_MERKEN.includes(buf.slice(8, 12).toString('latin1').toLowerCase())) return 'heic';
  return '';
}
const mimeKlopt = (mime, buf) => !!MIME[mime] && magic(buf) === MIME[mime];

const veilig = s => String(s || 'bestand').replace(/[^\w.\-]+/g, '_').slice(0, 80);
function controleer(b) {
  if (!MIME[b && b.mime]) throw new Error('Alleen een foto (JPG, PNG, HEIC) of PDF. · Only a photo (JPG, PNG, HEIC) or PDF.');
  if (!(b.bytes > 0) || b.bytes > MAX_BYTES) throw new Error('Bestand is leeg of te groot (max. 15 MB). · File is empty or too large (max. 15 MB).');
}
const sleutelsVan = type => (SOORTEN[type] || { bestanden: [] }).bestanden.map(b => b.key);

// Stap 1: getekende upload-URL (het bestand gaat niet door de function heen)
async function startUpload(m, key, bestand) {
  if (!m || !m.id) throw new Error('Medewerker niet gevonden.');
  if (!['id1', 'id2'].includes(key)) throw new Error('Onbekend bestand.');
  controleer(bestand);
  const pad = m.id + '/' + Date.now() + '_' + key + '_' + veilig(bestand.naam);
  const { data, error } = await admin().storage.from(BUCKET).createSignedUploadUrl(pad);
  if (error) throw new Error('Storage: ' + error.message + (/not found|bucket/i.test(error.message) ? ' (bestaat bucket "' + BUCKET + '"? zie migratie 0028)' : ''));
  return { pad, token: data.token, bucket: BUCKET };
}

// Stap 2: na de upload. Controleert dat het bestand bestaat, niet leeg is en echt is wat het zegt te zijn.
async function registreer(m, type, bestanden) {
  if (!SOORTEN[type]) throw new Error('Kies eerst het soort identiteitsbewijs.');
  const db = admin(), nieuw = [];
  for (const b of bestanden || []) {
    if (!sleutelsVan(type).includes(b.key)) continue;
    const pad = String(b.pad || '');
    if (pad.indexOf(m.id + '/') !== 0) throw new Error('Ongeldig bestandspad.');
    const map = pad.substring(0, pad.lastIndexOf('/')), naam = pad.substring(pad.lastIndexOf('/') + 1);
    const { data, error } = await db.storage.from(BUCKET).list(map, { search: naam });
    const obj = !error && data ? data.find(o => o.name === naam) : null;
    if (!obj) throw new Error('Upload niet gevonden in de opslag. Probeer het opnieuw. · Upload not found. Please try again.');
    const grootte = obj.metadata && obj.metadata.size != null ? Number(obj.metadata.size) : null;
    if (grootte === 0) { await db.storage.from(BUCKET).remove([pad]); throw new Error('Het bestand is leeg aangekomen (0 bytes). Probeer het opnieuw. · The file arrived empty (0 bytes). Please try again.'); }
    const dl = await db.storage.from(BUCKET).download(pad);
    if (dl.error) throw new Error('Storage download: ' + dl.error.message);
    const buf = Buffer.from(await dl.data.arrayBuffer());
    if (!mimeKlopt(b.mime, buf)) { await db.storage.from(BUCKET).remove([pad]); throw new Error('Dit bestand is geen geldige foto of PDF. Maak een nieuwe foto of kies een ander bestand. · This is not a valid photo or PDF. Please take a new photo or choose another file.'); }
    nieuw.push({ key: b.key, pad, naam_orig: String(b.naam_orig || '').slice(0, 120), bytes: buf.length, mime: String(b.mime) });
  }
  if (!nieuw.length) throw new Error('Geen bestanden ontvangen.');
  // oude bestanden met dezelfde sleutel (of van het andere soort document) vervangen en opruimen
  const oud = Array.isArray(m.id_bestanden) ? m.id_bestanden : [];
  const behouden = type === m.id_type ? oud.filter(o => !nieuw.some(n => n.key === o.key)) : [];
  const weg = oud.filter(o => !behouden.includes(o)).map(o => o.pad);
  const alle = behouden.concat(nieuw);
  const { error: ue } = await db.from('hr_medewerkers').update({ id_type: type, id_bestanden: alle, id_ontvangen_op: new Date().toISOString(), id_retour_reden: null, updated_at: new Date().toISOString() }).eq('id', m.id);
  if (ue) throw new Error('hr_medewerkers: ' + ue.message + (/column|relation/i.test(ue.message) ? ' (migratie 0028 gedraaid?)' : ''));
  if (weg.length) await db.storage.from(BUCKET).remove(weg).catch(e => console.warn('oude ID-bestanden opruimen:', e.message));
  return { id_type: type, id_bestanden: alle };
}
const compleet = m => !!(m && SOORTEN[m.id_type] && sleutelsVan(m.id_type).every(k => (m.id_bestanden || []).some(b => b.key === k)));

// Korte getekende link voor HR (alleen via de beveiligde function, met logregel)
async function signedUrl(pad, seconden) {
  const { data, error } = await admin().storage.from(BUCKET).createSignedUrl(pad, seconden || 120);
  if (error) throw new Error('Storage: ' + error.message);
  return data.signedUrl;
}

// Bewaarplicht: tot en met 31 december van het vijfde jaar na het jaar van uitdiensttreding (ISO-datum of Date in). Geeft 'jjjj-12-31'.
function bewaarTot(uitdienst) {
  const d = uitdienst instanceof Date ? uitdienst : new Date(String(uitdienst || '') + (String(uitdienst || '').length === 10 ? 'T12:00:00' : ''));
  if (isNaN(d)) return '';
  return (d.getFullYear() + 5) + '-12-31';
}

// Verloop van het document: 'verlopen' | 'binnenkort' (binnen 90 dagen) | 'ok' | '' (nog niet ingevuld). nu = Date.
function verloopStatus(geldigTot, nu) {
  const m = String(geldigTot || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1, +m[3], 12), dagen = Math.floor((d - (nu || new Date())) / 864e5);
  return dagen < 0 ? 'verlopen' : dagen <= 90 ? 'binnenkort' : 'ok';
}
// Is de bewaartermijn verstreken? (id_bewaren_tot = jjjj-12-31)
const opruimenKan = (bewarenTot, nu) => { const m = String(bewarenTot || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return !!m && new Date(+m[1], +m[2] - 1, +m[3], 23, 59) < (nu || new Date()); };
// Verwijdert de bestanden uit de opslag en leegt de verwijzing. Geeft aantal bestanden terug.
async function verwijderBestanden(m) {
  const pad = (m.id_bestanden || []).map(b => b.pad); if (!pad.length) return 0;
  const { error } = await admin().storage.from(BUCKET).remove(pad); if (error) throw new Error('Storage: ' + error.message);
  return pad.length;
}

module.exports = { verloopStatus, opruimenKan, verwijderBestanden, BUCKET, MAX_BYTES, SOORTEN, MIME, magic, mimeKlopt, controleer, sleutelsVan, startUpload, registreer, compleet, signedUrl, bewaarTot };
