// Scheduled function (v0.65.0): herinnering aan nieuwe medewerkers die de onboarding-wizard nog niet af hebben.
// Cron in UTC: '10 8 * * *' = 09:10 wintertijd / 10:10 zomertijd. Draait in droogloop tot env SIGNALERINGEN_ACTIEF=1.
const { schedule } = require('@netlify/functions');
const SIG = require('./_lib/signaleringen');
exports.handler = schedule('10 8 * * *', async () => {
  const rap = await SIG.draai('wizard-herinneringen', false, 'schedule');
  console.log(JSON.stringify({ check: rap.naam, droog: rap.droog, gevonden: rap.gevonden.length, verstuurd: rap.verstuurd.length, fouten: rap.fouten }));
  return { statusCode: 200 };
});
