// Type chart (Gen 6+ / Cobblemon), Pokémon + move data loading, and search helpers.

export const TYPES = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground",
  "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];

export const TYPE_COLOR = {
  normal: "#a8a77a", fire: "#ee8130", water: "#6390f0", electric: "#f7d02c", grass: "#7ac74c",
  ice: "#96d9d6", fighting: "#c22e28", poison: "#a33ea1", ground: "#e2bf65", flying: "#a98ff3",
  psychic: "#f95587", bug: "#a6b91a", rock: "#b6a136", ghost: "#735797", dragon: "#6f35fc",
  dark: "#705746", steel: "#b7b7ce", fairy: "#d685ad", stellar: "#40b5a5",
};

export const TYPE_ABBR = {
  normal: "NOR", fire: "FIR", water: "WAT", electric: "ELE", grass: "GRA", ice: "ICE", fighting: "FIG",
  poison: "POI", ground: "GRO", flying: "FLY", psychic: "PSY", bug: "BUG", rock: "ROC", ghost: "GHO",
  dragon: "DRA", dark: "DAR", steel: "STE", fairy: "FAI", stellar: "STL",
};

// Only the non-1× entries: attacker -> defender -> multiplier
const SPARSE = {
  normal: { rock: .5, ghost: 0, steel: .5 },
  fire: { fire: .5, water: .5, grass: 2, ice: 2, bug: 2, rock: .5, dragon: .5, steel: 2 },
  water: { fire: 2, water: .5, grass: .5, ground: 2, rock: 2, dragon: .5 },
  electric: { water: 2, electric: .5, grass: .5, ground: 0, flying: 2, dragon: .5 },
  grass: { fire: .5, water: 2, grass: .5, poison: .5, ground: 2, flying: .5, bug: .5, rock: 2, dragon: .5, steel: .5 },
  ice: { fire: .5, water: .5, grass: 2, ice: .5, ground: 2, flying: 2, dragon: 2, steel: .5 },
  fighting: { normal: 2, ice: 2, poison: .5, flying: .5, psychic: .5, bug: .5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: .5 },
  poison: { grass: 2, poison: .5, ground: .5, rock: .5, ghost: .5, steel: 0, fairy: 2 },
  ground: { fire: 2, electric: 2, grass: .5, poison: 2, flying: 0, bug: .5, rock: 2, steel: 2 },
  flying: { electric: .5, grass: 2, fighting: 2, bug: 2, rock: .5, steel: .5 },
  psychic: { fighting: 2, poison: 2, psychic: .5, dark: 0, steel: .5 },
  bug: { fire: .5, grass: 2, fighting: .5, poison: .5, flying: .5, psychic: 2, ghost: .5, dark: 2, steel: .5, fairy: .5 },
  rock: { fire: 2, ice: 2, fighting: .5, ground: .5, flying: 2, bug: 2, steel: .5 },
  ghost: { normal: 0, psychic: 2, ghost: 2, dark: .5 },
  dragon: { dragon: 2, steel: .5, fairy: 0 },
  dark: { fighting: .5, psychic: 2, ghost: 2, dark: .5, fairy: .5 },
  steel: { fire: .5, water: .5, electric: .5, ice: 2, rock: 2, steel: .5, fairy: 2 },
  fairy: { fire: .5, fighting: 2, poison: .5, dragon: 2, dark: 2, steel: .5 },
};

export const CHART = {};
for (const a of TYPES) {
  CHART[a] = {};
  for (const d of TYPES) CHART[a][d] = SPARSE[a][d] ?? 1;
}

export const typeEff = (atk, defTypes) => defTypes.reduce((m, d) => m * CHART[atk][d], 1);

export const DB = { dex: [], byId: new Map(), moves: [], moveById: new Map(), moveByKey: new Map() };

// Cache-busting version stamped into index.html by scripts/stamp.py (absent in tests).
const VQ = globalThis.APP_VERSION ? `?v=${globalThis.APP_VERSION}` : "";

export async function loadData() {
  const [dex, moves] = await Promise.all([
    fetch(`data/pokedex.json${VQ}`).then(r => r.json()),
    fetch(`data/moves.json${VQ}`).then(r => r.json()),
  ]);
  // Arceus and Silvally change type with their Plate / Memory: add one entry per type
  // (stable ids: 100000 + base id * 100 + type index; sprites use the base Pokémon).
  for (const base of dex.filter(p => p.k === "arceus" || p.k === "silvally")) {
    const label = base.k[0].toUpperCase() + base.k.slice(1);
    base.n = `${label} (Normal)`;
    TYPES.forEach((t, i) => {
      if (t !== "normal") dex.push({ ...base, id: 100000 + base.id * 100 + i, k: `${base.k}-${t}`, n: `${label} (${typeName(t)})`, t: [t] });
    });
  }
  DB.dex = dex;
  for (const p of dex) {
    p.search = norm(p.n) + (p.tag?.includes("gmax") ? " gmax" : "") + (p.tag?.includes("mega") ? " mega" : "");
    p.words = p.search.split(" ");
    p.key = squash(p.k || p.n);
    DB.byId.set(p.id, p);
  }
  DB.moves = moves;
  for (const m of moves) {
    m.search = norm(m.n);
    m.words = m.search.split(" ");
    DB.moveById.set(m.id, m);
    DB.moveByKey.set(m.k, m);
  }
}

export const norm = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
export const squash = s => norm(s).replace(/ /g, "");

/** Token-prefix search: every query token must prefix some word (or the squashed name). */
export function search(list, query, limit = 8) {
  const q = norm(query);
  if (!q) return [];
  const toks = q.split(" ");
  const sq = q.replace(/ /g, "");
  const out = [];
  for (const item of list) {
    let score = 0;
    const full = item.search.replace(/ /g, "");
    if (full === sq) score = 1000;
    else if (full.startsWith(sq)) score = 500;
    else if (toks.every(t => item.words.some(w => w.startsWith(t)))) score = 300;
    else if (sq.length >= 3 && full.includes(sq)) score = 100;
    if (!score) continue;
    // prefer base forms & shorter names
    score -= item.n.length * 0.5 + (item.id >= 10000 ? 20 : 0);
    out.push([score, item]);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out.slice(0, limit).map(x => x[1]);
}

export const spriteUrl = id =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id >= 100000 ? Math.floor((id - 100000) / 100) : id}.png`;

export const typeName = t => t ? t[0].toUpperCase() + t.slice(1) : "";

/**
 * Match a Showdown species name ("Necrozma-Dusk-Mane", "Arceus-Fairy", "Indeedee-F", "Gastrodon-East")
 * to a Pokédex entry. Cosmetic or extra suffixes the data doesn't have are dropped one at a time.
 */
export function findSpecies(name) {
  const tryName = n => {
    const s = squash(n);
    if (!s) return null;
    return DB.dex.find(p => p.key === s) || DB.dex.find(p => squash(p.n) === s)
      || DB.dex.find(p => p.key.startsWith(s)) || search(DB.dex, n, 1)[0] || null;
  };
  let n = name.trim();
  for (;;) {
    const p = tryName(n);
    if (p) return p;
    const cut = n.lastIndexOf("-");
    if (cut <= 0) return null;
    n = n.slice(0, cut);
  }
}

/** Showdown-style species name from the data key ("necrozma-dusk" → "Necrozma-Dusk"). */
export const showdownName = p => p.k.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join("-");
