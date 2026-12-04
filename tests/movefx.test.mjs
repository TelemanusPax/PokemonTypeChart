// Tests for how the opponent's revealed moves bias the advice. Run: node tests/movefx.test.mjs
import fs from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..').split(path.sep).join('/');
globalThis.fetch = async p => ({ json: async () => JSON.parse(fs.readFileSync(root + '/' + p, 'utf8')) });
const D = await import('file:///' + root + '/js/data.js');
const E = await import('file:///' + root + '/js/engine.js');
await D.loadData();
const dex = n => { const p = D.search(D.DB.dex, n, 1)[0]; if (!p) throw new Error('no ' + n); return p; };
const mid = n => { const m = D.DB.moves.find(m => m.k === n); if (!m) throw new Error('no move ' + n); return m.id; };
const P = (n, moves = [], extra = {}) => E.resolve({ dex: dex(n).id, moves: moves.map(mid), ...extra });
const team = (...cs) => cs.map((c, i) => { c.idx = i; return c; });
let fail = 0, pass = 0;
const ok = (label, cond, info = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${info ? '  — ' + info : ''}`); };
const mu = (me, foe) => E.matchup(me, foe, { current: true });
const delta = (me, foe, moves) => mu(me, P(foe.p.k, moves, { ability: foe.ability })).score - mu(me, foe).score;

// --- status vs the right target
const chomp = P('garchomp', ['earthquake', 'dragon-claw', 'stone-edge', 'swords-dance']);
const rotom = P('rotom wash');
let d = delta(chomp, rotom, ['will-o-wisp']);
ok('Will-O-Wisp hurts a physical attacker', d <= -1.0, d.toFixed(2));
d = delta(P('volcarona'), rotom, ['will-o-wisp']);
ok('Will-O-Wisp does nothing to a Fire type', Math.abs(d) < 0.01, d.toFixed(2));
d = delta(P('alakazam'), rotom, ['will-o-wisp']);
ok('Will-O-Wisp barely matters to a special attacker', d > -0.6 && d < 0, d.toFixed(2));
d = delta(P('garchomp'), P('jolteon'), ['thunder-wave']);
ok('Thunder Wave fails on Ground types', Math.abs(d) < 0.01, d.toFixed(2));
d = delta(P('venusaur'), P('amoonguss'), ['spore']);
ok('Spore fails on Grass types', Math.abs(d) < 0.01, d.toFixed(2));
d = delta(P('blissey'), P('amoonguss'), ['spore']);
ok('Spore is a big threat otherwise', d <= -1.0, d.toFixed(2));
d = delta(P('skarmory'), P('toxapex'), ['toxic']);
ok('Toxic fails on Steel types', Math.abs(d) < 0.01, d.toFixed(2));
d = delta(P('skarmory'), P('salazzle', [], { ability: 'Corrosion' }), ['toxic']);
ok('…unless they have Corrosion', d < -0.4, d.toFixed(2));
d = delta(P('weavile'), P('grimmsnarl', [], { ability: 'Prankster' }), ['thunder-wave']);
ok('Prankster status moves fail on Dark types', Math.abs(d) < 0.01, d.toFixed(2));
d = delta(P('dragapult'), P('tapu koko', [], { ability: 'Electric Surge' }), ['spore']);
ok('Dragapult (Flying? no) — Electric Terrain from Electric Surge blocks sleep on grounded', Math.abs(d) < 0.01, d.toFixed(2));

// --- trapping, Perish Song, Pursuit
const sw = (me, foe, bench) => E.decide(me, foe, bench);
let r = sw(P('alakazam'), P('tyranitar', ['crunch']), team(P('conkeldurr')));
ok('Alakazam vs Tyranitar: switch to Conkeldurr', r.best.kind === 'switch', r.best.title);
r = sw(P('alakazam'), P('tyranitar', ['crunch', 'mean-look']), team(P('conkeldurr')));
ok('…but Mean Look traps it: no switch', r.best.kind !== 'switch' && r.trapped, `${r.best.title} / trapped=${r.trapped}`);
r = sw(P('gengar'), P('gothitelle', [], { ability: 'Shadow Tag' }), team(P('tyranitar')));
ok('Ghost types ignore Shadow Tag', !r.trapped);
r = sw(P('alakazam'), P('gothitelle', [], { ability: 'Shadow Tag' }), team(P('tyranitar')));
ok('Shadow Tag traps non-Ghosts', !!r.trapped, r.trapped);
r = sw(P('scizor', ['u-turn', 'bullet-punch']), P('dugtrio', [], { ability: 'Arena Trap' }), team(P('tyranitar')));
ok('U-turn still gets you out of Arena Trap', !r.trapped);
d = delta(P('garchomp'), P('politoed'), ['perish-song']);
ok('Perish Song makes staying worse', d <= -1.1, d.toFixed(2));
const pz = E.recommend(P('alakazam'), P('tyranitar', ['pursuit']), team(P('conkeldurr')));
ok('Pursuit makes switching a Psychic type out costly', pz.mu.fx.pursuit >= 1, String(pz.mu.fx.pursuit));

// --- hazards on switch-ins
const sr = E.recommend(P('garchomp'), P('tyranitar', ['stealth-rock']), team(P('volcarona'), P('excadrill')));
const vol = sr.switches.find(s => s.c.p.k === 'volcarona'), exc = sr.switches.find(s => s.c.p.k === 'excadrill');
ok('Stealth Rock costs Volcarona 50%', vol.entry.v >= 1.9, vol.entry.why.join());
ok('…and Excadrill (resists Rock, grounded) little', exc.entry.v < 0.3, exc.entry.why.join());
const ts = E.recommend(P('garchomp'), P('toxapex', ['toxic-spikes']), team(P('toxapex'), P('corviknight')));
ok('Poison types absorb Toxic Spikes', ts.switches.find(s => s.c.p.k === 'toxapex').entry.v < 0);
ok('Flying types avoid Toxic Spikes', ts.switches.find(s => s.c.p.k === 'corviknight').entry.v === 0);

// --- damage mechanics
let m = mu(P('corviknight'), P('conkeldurr', ['seismic-toss']));
let row = m.thr.known.find(r => r.move.k === 'seismic-toss');
ok('Seismic Toss ignores Flying resistance (fixed damage)', row.mult === 1 && row.dmg?.[0] > 20, `${row.mult} ${row.dmg}`);
m = mu(P('gengar'), P('chansey', ['seismic-toss']));
ok('Seismic Toss does nothing to a Ghost', m.thr.known[0].mult === 0);
m = mu(P('snorlax'), P('conkeldurr', ['low-kick']));
const lkHeavy = m.thr.known[0];
m = mu(P('gengar'), P('lucario', ['low-kick']));
ok('Low Kick: 120 BP vs Snorlax', lkHeavy.power === 120, String(lkHeavy.power));
m = mu(P('pikachu'), P('conkeldurr', ['low-kick']));
ok('Low Kick: 20 BP vs Pikachu', m.thr.known[0].power === 20, String(m.thr.known[0].power));
m = mu(P('dragonite'), P('pelipper', ['rain-dance', 'hydro-pump']));
ok('Rain boosts their Water moves', m.thr.known[0].sev === 1.5 * m.thr.known[0].mult, String(m.thr.known[0].sev));
m = mu(P('charizard', ['flamethrower']), P('pelipper', ['rain-dance']));
ok('Rain weakens your Fire moves', m.atk.rows[0].sev < m.atk.rows[0].mult, `${m.atk.rows[0].sev}`);
m = mu(P('garchomp'), P('castform', ['sunny-day', 'weather-ball']));
ok('Weather Ball becomes Fire in sun', m.thr.known.some(r => r.move.k === 'weather-ball' && r.type === 'fire'));
m = mu(P('excadrill', ['earthquake']), P('lunala', ['moongeist-beam']));
const mg = E.matchup(P('garganacl', [], { ability: 'Purifying Salt' }), P('lunala', ['moongeist-beam']));
ok('Moongeist Beam ignores Purifying Salt', mg.thr.known[0].mult === 1, String(mg.thr.known[0].mult));
m = mu(P('exploud', [], { ability: 'Soundproof' }), P('sylveon', ['hyper-voice']));
ok('Soundproof blocks Hyper Voice', m.thr.known[0].mult === 0);
m = mu(P('dragonite'), P('tinkaton', ['foul-play']));
ok('Foul Play hits high-Attack Pokémon harder', m.thr.known[0].sp.stat > 1, String(m.thr.known[0].sp.stat));
m = mu(P('glaceon'), P('lapras', ['sheer-cold']));
ok('Sheer Cold fails on Ice types', !m.fx.notes.some(n => n.move.k === 'sheer-cold'));
m = mu(P('garchomp'), P('lapras', ['sheer-cold']));
ok('Sheer Cold is a risk for others', m.fx.notes.some(n => n.move.k === 'sheer-cold'));

// --- setup and anti-setup
d = delta(P('blissey', ['seismic-toss', 'soft-boiled']), P('volcarona'), ['quiver-dance']);
ok('Quiver Dance vs a passive Pokémon: bad', d <= -0.7, d.toFixed(2));
d = delta(P('toxapex', ['haze', 'recover']), P('volcarona'), ['quiver-dance']);
ok('…but Haze stops it', d > 0, d.toFixed(2));
const cc = E.recommend(P('garchomp', ['earthquake', 'outrage']), P('wobbuffet', ['counter']), []);
ok('Counter discourages physical attacks', cc.mu.fx.attack < 0);
const tr = mu(P('weavile'), P('hatterene', ['trick-room']));
ok('Trick Room flips your speed advantage', tr.fx.score <= -0.9, tr.fx.score.toFixed(2));
d = delta(P('garchomp', ['swords-dance', 'earthquake']), P('corviknight'), ['whirlwind']);
const rw = E.recommend(P('garchomp', ['swords-dance', 'earthquake']), P('corviknight', ['whirlwind']), []);
ok('Whirlwind makes setting up pointless', rw.options.find(o => o.kind === 'setup').value < E.recommend(P('garchomp', ['swords-dance', 'earthquake']), P('corviknight'), []).options.find(o => o.kind === 'setup').value - 1);

// --- every move in the data evaluates without errors against a few targets
let errs = 0;
const targets = [P('garchomp'), P('gengar'), P('blissey'), E.resolve({ types: ['water'], moves: [] })];
for (const mv of D.DB.moves) {
  for (const t of targets) {
    try { E.matchup(t, E.resolve({ dex: dex('mew').id, moves: [mv.id] }), { current: true }); } catch (e) { errs++; if (errs < 5) console.log('ERR', mv.k, e.message); }
  }
}
ok(`all ${D.DB.moves.length} moves evaluate without errors`, errs === 0, `${errs} errors`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
