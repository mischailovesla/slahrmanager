// v0.70.0: elk scherm staat precies één keer in het menu en bestaat in index.html
const fs = require('fs'), path = require('path'), assert = require('assert');
const lees = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const app = lees('app.js'), html = lees('index.html');
const blok = app.slice(app.indexOf('var LOS ='), app.indexOf('// Welke modules'));
const { LOS, GROEPEN } = new Function(blok + '; return { LOS, GROEPEN };')();
const menu = LOS.map(x => x[0]).concat(...GROEPEN.map(g => [].concat(...g.kolommen.map(k => k[1].map(x => x[0])))), 'help');
const schermen = [...html.matchAll(/class="tc[^"]*" id="tab-([a-z]+)"/g)].map(m => m[1]).filter(t => t !== 'binnenkort');
assert.deepStrictEqual(menu.slice().sort(), schermen.slice().sort());
assert.strictEqual(new Set(menu).size, menu.length);
console.log('✓ menu: ' + menu.length + ' schermen, elk één keer');
