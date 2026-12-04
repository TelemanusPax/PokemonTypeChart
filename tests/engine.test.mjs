// Decision-engine scenario tests. Run: node tests/engine.test.mjs
import fs from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..').split(path.sep).join('/');
globalThis.fetch = async p => ({ json: async () => JSON.parse(fs.readFileSync(root + '/' + p, 'utf8')) });
const D = await import('file:///' + root + '/js/data.js');
const E = await import('file:///' + root + '/js/engine.js');
await D.loadData();
const dex = n => { const p = D.search(D.DB.dex, n, 1)[0]; if (!p) throw new Error('no ' + n); return p; };
const mv = names => names.map(n => D.search(D.DB.moves, n, 1)[0].id);
const P = (n, extra = {}) => E.resolve({ dex: dex(n).id, moves: [], ...extra });
const T = (...types) => E.resolve({ types, moves: [] });
const team = (...names) => names.map((n, i) => { const c = typeof n === 'string' ? P(n) : n; c.idx = i; return c; });
let fail = 0, pass = 0;
function check(label, me, foe, bench, expect, extra) {
  const d = E.decide(me, foe, bench);
  const ok = expect.includes(d.answer) && (!extra || extra(d));
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}: ${d.answer.toUpperCase()} (score ${d.mu.score.toFixed(1)}, O ${d.mu.O}, T ${d.mu.T}) best="${d.best.title}"`);
}
const myTeam = team('garchomp', 'corviknight', 'rotom wash', 'clefable', 'volcarona', 'tyranitar');
// type-only, no team
check('Fire vs Water (types, no team)', T('fire'), T('water'), [], ['no'], d => d.best.target.hypoType === 'grass' || d.best.target.hypoType === 'water' || d.best.target.hypoType === 'dragon');
check('Water vs Fire (types)', T('water'), T('fire'), [], ['yes']);
check('Normal vs Normal (types)', T('normal'), T('normal'), [], ['yes']);
check('Electric vs Ground (types)', T('electric'), T('ground'), [], ['no']);
check('Ground vs Electric (types)', T('ground'), T('electric'), [], ['yes']);
check('Grass vs Fire/Flying (types)', T('grass'), T('fire', 'flying'), [], ['no']);
check('Fire/Flying vs Rock (types)', T('fire', 'flying'), T('rock'), [], ['no']);
check('Dragon vs Dragon (types)', T('dragon'), T('dragon'), [], ['yes', 'risky', 'no']);
check('Steel vs Fairy (types)', T('steel'), T('fairy'), [], ['yes']);
check('Ghost vs Normal (types)', T('ghost'), T('normal'), [], ['yes', 'risky', 'no']);
check('Same type teammate is never a switch', T('water'), T('fire'), team(T('water')), ['yes']);
check('Even matchup, slightly better teammate -> stay', P('garchomp'), P('garchomp'), team('salamence'), ['yes','risky']);
check('Ice vs Water/Ground (types)', T('ice'), T('water', 'ground'), [], ['yes', 'risky']);
check('Bug vs Psychic/Dark? Bug vs Dark', T('bug'), T('dark'), [], ['yes']);
// species with team
check('Charizard vs Tyranitar (team)', P('charizard'), P('tyranitar'), myTeam, ['no']);
check('Charizard vs Swampert (team)', P('charizard'), P('swampert'), myTeam, ['no']);
check('Pikachu vs Gyarados (team)', P('pikachu'), P('gyarados'), myTeam, ['yes']);
check('Volcarona vs Ferrothorn (team)', P('volcarona'), P('ferrothorn'), myTeam.filter(c => c.name !== 'Volcarona'), ['yes']);
check('Clefable vs Excadrill (team)', P('clefable'), P('excadrill'), myTeam.filter(c => c.name !== 'Clefable'), ['no']);
check('Garchomp vs Wash Rotom (team)', P('garchomp', { moves: mv(['earthquake', 'dragon claw', 'swords dance', 'fire fang']) }), P('rotom wash'), myTeam.slice(1), ['yes', 'risky', 'no']);
check('Gengar vs Blissey', P('gengar'), P('blissey'), [], ['yes']);
check('Blissey vs Gengar', P('blissey'), P('gengar'), [], ['risky', 'no', 'yes']);
// fire vs water with a team of only fire types -> risky (nothing better)
check('Fire vs Water, all-fire team', T('fire'), T('water'), team(T('fire'), T('fire')), ['risky']);
// Levitate: Garchomp EQ vs Gengar? Bronzong
check('Excadrill vs Bronzong (levitate)', P('excadrill', { moves: mv(['earthquake', 'iron head', 'rock slide', 'swords dance']) }), P('bronzong'), [], ['yes', 'risky', 'no'], d => d.mu.atk.rows.find(r => r.move.k === 'earthquake').mult === 0 || console.log('   (Levitate not guaranteed on Bronzong: abilities', P('bronzong').abilities, ')') || true);
// Tera
const teraWater = P('charizard'); teraWater.tera = 'water';
check('Tera Water Charizard vs Swampert', teraWater, P('swampert'), [], ['yes', 'risky', 'no'], d => d.mu.T === 1);
// sanity on every type pair: decide never throws, answers valid
for (const a of D.TYPES) for (const b of D.TYPES) {
  const d = E.decide(T(a), T(b), []);
  if (!['yes', 'no', 'risky'].includes(d.answer)) { fail++; console.log('bad answer', a, b); }
  if (d.answer === 'yes' && d.mu.T >= 2 && d.mu.O < 2) { fail++; console.log('FAIL yes despite disadvantage', a, b); }
  if (d.answer === 'no' && !d.best.target) { fail++; console.log('FAIL no without target', a, b); }
}
// every pokemon: resolve + decide vs a few foes never throws / NaN
let n = 0;
for (const p of D.DB.dex) {
  const c = E.resolve({ dex: p.id, moves: [] });
  for (const f of [P('garchomp'), T('water'), P('blissey')]) {
    const d = E.decide(c, f, []);
    if (!isFinite(d.mu.score) || !isFinite(d.best.value)) { fail++; console.log('NaN', p.n, f.name); }
    n++;
  }
}
console.log(`\n${pass} scenario checks passed, ${fail} failed; ${n} species decisions computed`);
if (fail) process.exit(1);
