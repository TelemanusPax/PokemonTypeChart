# Matchup — Pokémon battle helper

A fast, static web tool for deciding what to do each turn in competitive Pokémon / Cobblemon battles:
**Attack**, **Set up / debuff**, or **Switch**.

**Live site:** https://telemanuspax.github.io/PokemonTypeChart/

## Features
- **Battle view** — pick the opponent (`/`, type 3–4 letters, `Enter`) and your active Pokémon (`1`–`6`), or just tap
  types. A **"Keep it in?" YES / NO / RISKY** box explains in plain English why to stay or switch, and what to switch
  to (a teammate, or the best *type* if no team is entered). Detailed move & switch recommendations sit right below.
- **Dual types everywhere** — every multiplier is the product of both defending types; badges show the per-type
  breakdown (e.g. `2×·2×` = 4×) and profiles group into double-weak / weak / resists / double-resist / immune.
- Your attacks ranked by effectiveness × STAB × power, with a rough damage % range.
- The opponent's threats: likely STAB moves, moves you've seen, and possible coverage that hits you hard.
- Switch-in ranking for your healthy team members (right-click / ✕ to mark fainted).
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
```

## Run locally
Any static server, e.g. `python -m http.server 8765`, then open http://localhost:8765.
No build step; plain HTML/CSS/ES modules.
