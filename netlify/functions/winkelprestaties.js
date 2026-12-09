// ============================================================
// v0.61.0 GET /api/winkelprestaties?maanden=12[&ververs=1]
//   Alle data per winkel naast elkaar (mystery guest, Google, winkelcheck, training, loonkosten, omzet per uur,
//   verzuim, uitgevallen uren), signalen per winkel en de verbandenmonitor. Alleen-lezen; zie _lib/winkelprestaties.js.
//   Rechten: zelfde als de scorekaart.
// ============================================================
const { beveiligd } = require('./_lib/auth');
const WP = require('./_lib/winkelprestaties');

exports.handler = beveiligd('scorekaart', async (event) => {
  const q = event.queryStringParameters || {};
  return await WP.laad(q.maanden, q.ververs === '1');
});
