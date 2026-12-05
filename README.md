# Matchup — Pokémon battle helper

A fast, static web tool for deciding what to do each turn in competitive Pokémon / Cobblemon battles:
**Attack**, **Set up / debuff**, or **Switch**.

**Live site:** https://telemanuspax.github.io/PokemonTypeChart/

## Features
- **Battle view** — pick the opponent (`/`, type 3–4 letters, `Enter`) and your active Pokémon (`1`–`6`), or just tap
  types. One bar answers **Keep it in? YES / NEUTRAL / NO**, next to your team's switch-ins and the best and worst
  *types* to switch to. Detailed move & switch recommendations sit right below.
- **Rosters** — Pokémon you pick on either side are remembered (up to 6), each with a ☠ fainted and × remove button,
  plus a reset button per side.
- **The opponent's moves change the advice** — enter moves they use and the recommendation adjusts: status moves vs
  the right target (Will-O-Wisp on physical attackers, Spore, Toxic, Thunder Wave — with type/ability immunities),
  setup sweepers, Haze / Whirlwind / Taunt / Encore / Trick vs your setup, Counter & Mirror Coat, recovery, OHKO
  moves, priority, Trick Room, Tailwind, Perish Song, trapping (moves and Shadow Tag / Arena Trap / Magnet Pull),
  Pursuit, entry hazards on your switch-ins, weather, terrain, screens, fixed-damage and weight-based moves, Foul
  Play / Body Press / Psyshock, always-crit and ability-ignoring moves. Every move effect in the game was reviewed
  (see `scripts/build_data.py` and `js/movefx.js`).
- **Effectiveness strips** — the opponent's type buttons show how hard your Pokémon's best STAB hits each type, and
  your type buttons show how hard theirs hits each type. Green is always good for you, grey is 1×, orange/red bad.
- **Learn the type chart** — with nothing picked, the chart beside the battle is the full 18×18 chart. Pick a
  Pokémon and it shrinks to only the rows and columns that matter (your types vs theirs, plus the combined
  dual-type column); optional *Quiz me* hides the answers until you tap them.
- **Dual types everywhere** — every multiplier is the product of both defending types; badges show the per-type
  breakdown (e.g. `2×·2×` = 4×) and profiles group into double-weak / weak / resists / double-resist / immune.
- Your attacks ranked by effectiveness × STAB × power, with a rough damage % range.
- The opponent's threats: likely STAB moves, moves you've seen, and possible coverage that hits you hard.
- Abilities that change matchups (Levitate, Flash Fire, Water Absorb, Thick Fat, Filter, Scrappy, Tinted Lens, Mold
  Breaker…) are applied when known and flagged with ⚠ when possible.
- **Tera** support (defensive type change, STAB, Stellar).
- **Doubles mode** — two actives per side, target selection, Protect suggestions and spread-move ally warnings.
- **Team preview matrix** — your team × their team with suggested leads (and bring-4 for doubles).
- **Teams tab** — build or import/export a Showdown paste; team weakness summary.
- **Type chart** — the classic 18×18 chart with combined dual-type column.

## Data
`data/pokedex.json` and `data/moves.json` are generated from [PokeAPI](https://github.com/PokeAPI/pokeapi)'s CSV dump and
include every form: regional variants, Megas (including Legends Z-A), Primal, Gigantamax and battle forms — so it is not
tied to a single game, matching Cobblemon's broad roster. Regenerate with:

```
python scripts/build_data.py
```

## Tests
```
node tests/engine.test.mjs      # keep/switch decisions across scenarios, every type pair and every Pokémon
node tests/mechanics.test.mjs   # abilities, Tera, Freeze-Dry, Flying Press, Scrappy, ...
node tests/movefx.test.mjs      # how the opponent's revealed moves bias the advice (and every move evaluates)
node tests/import.test.mjs      # Showdown names (Necrozma-Dusk-Mane, Arceus-Fairy, Indeedee-F, ...) match the right Pokémon
```

## Run locally
Any static server, e.g. `python -m http.server 8765`, then open http://localhost:8765.
No build step; plain HTML/CSS/ES modules.

## Deploying
Before committing changes to `js/`, `css/` or `data/`, run `python scripts/stamp.py`. It puts a content version on every
file `index.html` loads, so a normal reload picks up a new deploy at once instead of mixing cached old files with new
ones (GitHub Pages lets browsers cache files for 10 minutes).
