// Scheduled function (v0.65.0): weekagenda aan Mischa — maandag 07:00 wintertijd / 08:00 zomertijd (cron in UTC: '0 6 * * 1').
// Bespreekpunten voor de weekly + welke winkels Nynke en Lisa kunnen bezoeken. Mailt alleen als SIGNALERINGEN_ACTIEF=1.
const { schedule } = require('@netlify/functions');
const SIG = require('./_lib/signaleringen');
exports.handler = schedule('0 6 * * 1', async () => {
  const rap = await SIG.draai('weekagenda', false, 'schedule');
  console.log(JSON.stringify({ check: rap.naam, droog: rap.droog, gevonden: rap.gevonden.length, verstuurd: rap.verstuurd.length, fouten: rap.fouten }));
  return { statusCode: 200 };
});
