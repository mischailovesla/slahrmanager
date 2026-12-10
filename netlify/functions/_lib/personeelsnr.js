// ============================================================
// Personeelsnummer ontbreekt in Shiftbase (v0.63.0).
// Het nummer komt uit het salarissysteem (HRMonline/Mahdia); Mahdia importeert op personeelsnummer, dus zonder nummer
// staat iemand niet goed in haar systeem. Deze check signaleert wie er na een korte wachttijd nog geen heeft.
// Geen mail: taken op het Overzicht (check 'personeelsnr', dagelijks).
// ============================================================
const { parseNLDatum } = require('./util');
const WACHT_DAGEN = 7;   // salaris kent het nummer pas na het indiensttredingsformulier; eerst even de tijd geven
const ROOD_DAGEN = 21;   // daarna loopt de eerste loonronde in gevaar

const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

// Pure functie (testbaar): med = lijst uit shiftbase.getMedewerkers (met niet-enumerable m.pnr), vandaag = Date (00:00)
function zonderNummer(med, vandaag) {
  const uit = [];
  for (const m of med || []) {
    if (m.pnr) continue;
    const start = parseNLDatum(m.indienst); if (!start) continue;          // zonder startdatum geen wachttijd te berekenen
    const dagen = Math.round((vandaag - start) / 864e5);
    if (dagen < WACHT_DAGEN) continue;
    const einde = parseNLDatum(m.contractEinde); if (einde && einde < vandaag) continue; // contract voorbij: komt via contractcontrole
    uit.push({ naam: m.naam, email: m.email || '', winkel: m.winkelNaam || '', mid: m.id, start: iso(start), dagen, laat: dagen >= ROOD_DAGEN });
  }
  return uit.sort((a, b) => b.dagen - a.dagen || a.naam.localeCompare(b.naam, 'nl'));
}
module.exports = { zonderNummer, WACHT_DAGEN, ROOD_DAGEN };
