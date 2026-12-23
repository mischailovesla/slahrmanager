// Scheduled function (v0.72.0): medewerkers en contracten uit Shiftbase naar de eigen database (hr_shiftbase_kopie, migratie 0033).
// Elke 15 minuten tussen 05:00 en 22:45 wintertijd. Mislukt het, dan blijft de vorige kopie staan en lezen de schermen na 20 minuten vanzelf weer live.
const { schedule } = require('@netlify/functions');
const SB = require('./_lib/shiftbase');
exports.handler = schedule('*/15 4-21 * * *', async () => {
  try { console.log(JSON.stringify({ kopie: await SB.verversKopie() })); }
  catch (e) { console.error('shiftbase-kopie:', e.message); }
  return { statusCode: 200 };
});
