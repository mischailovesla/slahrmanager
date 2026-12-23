// Shiftbase-medewerkerslijst voor het zoekveld (10 min cache; ?ververs=1 forceert)
const { beveiligd } = require('./_lib/auth');
const SB = require('./_lib/shiftbase');
exports.handler = beveiligd('medewerkers', async (event) => {
  const forceer = !!(event.queryStringParameters && event.queryStringParameters.ververs);
  // v0.72.0: ↻ haalt live op en werkt de kopie in de eigen database bij (één ophaalactie voor beide)
  const [medewerkers] = await Promise.all([SB.getMedewerkers(forceer), forceer ? SB.verversKopie().catch(e => console.warn('shiftbase-kopie:', e.message)) : null]);
  return { medewerkers, aantal: medewerkers.length };
});
