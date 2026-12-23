// GET /api/taken-snel — v0.71.2: de snelle eerste takenlijst voor het Overzicht (alleen onze eigen database, zie ?snel=1 in taken.js).
// Bewust een eigen adres: Netlify handelt gelijktijdige aanvragen naar hetzelfde adres na elkaar af, ook als de ?-parameters verschillen.
// Als /api/taken?snel=1 stond de snelle lijst daardoor soms ruim 4 seconden te wachten op de volledige.
const taken = require('./taken');
exports.handler = event => taken.handler(Object.assign({}, event, { httpMethod: 'GET', queryStringParameters: { snel: '1' } }));
