// Scheduled function (v0.63.0): personeelsnummer ontbreekt in Shiftbase — taken voor het Overzicht (geen mail).
// Cron in UTC: '10 6 * * *' = dagelijks 07:10 wintertijd / 08:10 zomertijd.
const { schedule } = require('@netlify/functions');
const SIG = require('./_lib/signaleringen');
exports.handler = schedule('10 6 * * *', async () => {
  const rap = await SIG.draai('personeelsnr', false, 'schedule');
  console.log(JSON.stringify({ check: rap.naam, gevonden: rap.gevonden.length, fouten: rap.fouten }));
  return { statusCode: 200 };
});
