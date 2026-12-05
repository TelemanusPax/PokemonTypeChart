// Showdown species names → Pokédex entries. Run: node tests/import.test.mjs
import fs from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..').split(path.sep).join('/');
globalThis.fetch = async p => ({ json: async () => JSON.parse(fs.readFileSync(root + '/' + p, 'utf8')) });
const D = await import('file:///' + root + '/js/data.js');
await D.loadData();
let fail = 0, pass = 0;

// Showdown name → expected data key (and types when they matter)
const CASES = [
  ['Necrozma-Dusk-Mane', 'necrozma-dusk', ['psychic', 'steel']],
  ['Necrozma-Dawn-Wings', 'necrozma-dawn', ['psychic', 'ghost']],
  ['Necrozma-Ultra', 'necrozma-ultra'],
  ['Arceus', 'arceus', ['normal']],
  ['Arceus-Fairy', 'arceus-fairy', ['fairy']],
  ['Arceus-Ground', 'arceus-ground', ['ground']],
  ['Silvally-Steel', 'silvally-steel', ['steel']],
  ['Koraidon', 'koraidon'],
  ['Calyrex-Shadow', 'calyrex-shadow'],
  ['Calyrex-Ice', 'calyrex-ice'],
  ['Flutter Mane', 'flutter-mane'],
  ['Deoxys-Speed', 'deoxys-speed'],
  ['Deoxys', 'deoxys-normal'],
  ['Urshifu', 'urshifu-single-strike'],
  ['Urshifu-Rapid-Strike', 'urshifu-rapid-strike'],
  ['Zacian-Crowned', 'zacian-crowned'],
  ['Ogerpon-Wellspring', 'ogerpon-wellspring-mask'],
  ['Ogerpon-Cornerstone-Tera', 'ogerpon-cornerstone-mask'],
  ['Tauros-Paldea-Aqua', 'tauros-paldea-aqua-breed'],
  ['Indeedee-F', 'indeedee-female'],
  ['Basculegion-F', 'basculegion-female'],
  ['Meowstic-F', 'meowstic-female'],
  ['Landorus-Therian', 'landorus-therian'],
  ['Tornadus', 'tornadus-incarnate'],
  ['Giratina', 'giratina-altered'],
  ['Giratina-Origin', 'giratina-origin'],
  ['Kyurem-Black', 'kyurem-black'],
  ['Rotom-Wash', 'rotom-wash'],
  ['Ninetales-Alola', 'ninetales-alola'],
  ['Slowking-Galar', 'slowking-galar'],
  ['Mr. Mime-Galar', 'mr-mime-galar'],
  ['Type: Null', 'type-null'],
  ["Farfetch’d", 'farfetchd'],
  ['Flabébé', 'flabebe'],
  ['Gastrodon-East', 'gastrodon'],
  ['Maushold-Four', 'maushold-family-of-four'],
  ['Palafin-Hero', 'palafin-hero'],
  ['Lycanroc-Dusk', 'lycanroc-dusk'],
  ['Toxtricity-Low-Key', 'toxtricity-low-key'],
  ['Zygarde-10%', null, ['dragon', 'ground']],
  ['Hoopa-Unbound', 'hoopa-unbound'],
  ['Charizard-Mega-X', 'charizard-mega-x'],
  ['Kyogre-Primal', 'kyogre-primal'],
  ['Ursaluna-Bloodmoon', 'ursaluna-bloodmoon'],
  ['Terapagos-Terastal', 'terapagos-terastal'],
  ['Sinistcha-Masterpiece', 'sinistcha'],
  ['Polteageist-Antique', 'polteageist'],
  ['Genesect-Douse', 'genesect'],
  ['Pikachu-Original', 'pikachu'],
  ['Vivillon-Pokeball', 'vivillon'],
  ['Alcremie-Ruby-Swirl', 'alcremie'],
  ['Squawkabilly-Blue', null, ['normal', 'flying']],
  ['Dudunsparce-Three-Segment', null, ['normal']],
  ['Tatsugiri-Droopy', null, ['dragon', 'water']],
  ['Mimikyu', 'mimikyu-disguised'],
  ['Aegislash', 'aegislash-shield'],
  ['Great Tusk', 'great-tusk'],
  ['Iron Valiant', 'iron-valiant'],
  ['Chi-Yu', 'chi-yu'],
  ['Ting-Lu', 'ting-lu'],
  ['Kommo-o', 'kommo-o'],
  ['Ho-Oh', 'ho-oh'],
  ['Porygon-Z', 'porygon-z'],
  ['Tapu Koko', 'tapu-koko'],
  ['Nidoran-F', 'nidoran-f'],
  ['Greninja-Bond', 'greninja-battle-bond'],
  ['Zarude-Dada', 'zarude'],
  ['Magearna-Original', 'magearna'],
  ['Enamorus-Therian', 'enamorus-therian'],
  ['Darmanitan-Galar-Zen', 'darmanitan-galar-zen'],
  ['Dialga-Origin', 'dialga-origin'],
];
for (const [name, key, types] of CASES) {
  const p = D.findSpecies(name);
  const good = p && (!key || p.k === key) && (!types || JSON.stringify(p.t) === JSON.stringify(types));
  good ? pass++ : fail++;
  console.log(`${good ? 'PASS' : 'FAIL'}  ${name} → ${p ? `${p.k} [${p.t}]` : 'not found'}`);
}

// Round trip: our own export names come back to the same entry for every Pokémon.
let bad = [];
for (const p of D.DB.dex) if (D.findSpecies(D.showdownName(p)) !== p) bad.push(p.k);
bad.length ? fail++ : pass++;
console.log(`${bad.length ? 'FAIL' : 'PASS'}  export → import round trip for all ${D.DB.dex.length} entries${bad.length ? ': ' + bad.slice(0, 10).join(', ') : ''}`);

// Synthetic forms have sprites of the base Pokémon.
const fa = D.findSpecies('Arceus-Fairy');
const okSpr = D.spriteUrl(fa.id).endsWith('/493.png');
okSpr ? pass++ : fail++;
console.log(`${okSpr ? 'PASS' : 'FAIL'}  Arceus-Fairy uses Arceus's sprite`);

// Judgment takes Arceus's type.
const E = await import('file:///' + root + '/js/engine.js');
const M = await import('file:///' + root + '/js/movefx.js');
const judg = D.DB.moves.find(m => m.k === 'judgment');
const jt = M.moveType(judg, E.resolve({ dex: fa.id, moves: [judg.id] }));
jt === 'fairy' ? pass++ : fail++;
console.log(`${jt === 'fairy' ? 'PASS' : 'FAIL'}  Judgment from Arceus-Fairy is ${jt}`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
