// Move mechanics beyond type effectiveness, and how the opponent's revealed moves bias the advice.
//
// Every move effect in the game was reviewed (scripts/build_data.py tags them). This file handles:
//  - mechanics that change a hit:  variable type (Weather Ball, Tera Blast, Revelation Dance, Ivy
//    Cudgel, Raging Bull…), weight-based power (Low Kick, Heavy Slam…), stat-swapping damage (Foul
//    Play, Body Press, Psyshock…), always-crit moves, Knock Off, fixed damage (Seismic Toss, Super
//    Fang…), weather / terrain / screens / Tar Shot set by the opponent.
//  - foeFx(): what the opponent's revealed moves mean for the Pokémon facing them — status moves vs
//    the right target (Will-O-Wisp on a physical attacker…), setup sweepers, phazing / Haze / Taunt /
//    Encore / Trick vs your setup, Counter & Mirror Coat, recovery stall, OHKO moves, priority,
//    Trick Room / Tailwind, Perish Song, trapping (moves and abilities) and Pursuit.
//  - entryCost(): what entry hazards (Stealth Rock, Spikes, Toxic Spikes, Sticky Web) cost a switch-in.
import { hit, defTypes } from "./engine.js";
import { CHART, typeName } from "./data.js";

const has = (m, tag) => !!m.fx && m.fx.includes(tag);
const anyMove = (c, pred) => (c?.moves || []).find(pred);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Does combatant c have ability `name` for sure (revealed, or its only ability)? */
export function abilityIs(c, name) {
  if (!c) return false;
  if (c.ability) return c.ability === name;
  return c.abilities.length > 0 && c.abilities.every(a => a === name);
}
const abilityMaybe = (c, name) => !!c && !c.ability && c.abilities.includes(name);
const anyAbility = (c, names) => names.some(n => abilityIs(c, n));

export function grounded(c) {
  if (defTypes(c).includes("flying")) return false;
  if (abilityIs(c, "Levitate")) return false;
  return true;
}

// ---------------------------------------------------------------- field
const WEATHER_AB = { Drizzle: "rain", "Primordial Sea": "rain", Drought: "sun", "Desolate Land": "sun",
  "Orichalcum Pulse": "sun", "Sand Stream": "sand", "Snow Warning": "snow" };
const TERRAIN_AB = { "Electric Surge": "electric", "Hadron Engine": "electric", "Grassy Surge": "grassy",
  "Misty Surge": "misty", "Psychic Surge": "psychic", "Seed Sower": "grassy" };
const WEATHER_TAG = { rain: "rain", sun: "sun", sand: "sand", snow: "snow" };
const TERRAIN_TAG = { eterrain: "electric", gterrain: "grassy", mterrain: "misty", pterrain: "psychic" };

/** Field conditions implied by the opponent's revealed moves and the abilities in play. */
export function field(foe, me) {
  const f = { owner: foe, weather: null, terrain: null, reflect: false, lightscreen: false, veil: false,
    trickroom: false, tailwind: false, src: {} };
  const fromAb = (c, map) => Object.keys(map).find(a => abilityIs(c, a));
  // weakest to strongest evidence: their ability, your ability (switching in resets it), their moves
  for (const c of [foe, me]) {
    const w = fromAb(c, WEATHER_AB); if (w) { f.weather = WEATHER_AB[w]; f.src.weather = w; }
    const t = fromAb(c, TERRAIN_AB); if (t) { f.terrain = TERRAIN_AB[t]; f.src.terrain = t; }
  }
  for (const m of foe?.moves || []) {
    for (const tag of m.fx || []) {
      if (WEATHER_TAG[tag]) { f.weather = WEATHER_TAG[tag]; f.src.weather = m.n; }
      if (TERRAIN_TAG[tag]) { f.terrain = TERRAIN_TAG[tag]; f.src.terrain = m.n; }
      if (tag === "reflect" || tag === "lightscreen" || tag === "veil" || tag === "trickroom" || tag === "tailwind") { f[tag] = true; f.src[tag] = m.n; }
    }
  }
  return f;
}

// ---------------------------------------------------------------- per-move mechanics
const FIXED = ["fixed", "halve", "endeavor", "gambit"];
const VARPOW = ["lowkick", "heavyslam"];
/** A move that actually deals damage (including fixed-damage and weight-based moves). */
export const isDamaging = m => m && m.c !== "X" && (m.p > 0 || FIXED.some(t => has(m, t)) || VARPOW.some(t => has(m, t)));

export function moveType(m, user, fld) {
  // Judgment / Multi-Attack match the Plate / Memory, i.e. Arceus's or Silvally's current type
  if ((m.k === "judgment" || m.k === "multi-attack") && user.p?.k?.match(/^(arceus|silvally)-/)) return user.types[0];
  if (!m.fx) return m.t;
  if (has(m, "revdance")) return user.types[0];
  if (has(m, "weatherball") && fld?.weather) return { rain: "water", sun: "fire", sand: "rock", snow: "ice" }[fld.weather];
  if (has(m, "terrainpulse") && fld?.terrain && grounded(user)) return fld.terrain;
  if (has(m, "terablast") && user.tera && user.tera !== "stellar") return user.tera;
  if ((has(m, "ivy") || has(m, "ragingbull")) && user.types.length > 1) return user.types[1];
  if (has(m, "ragingbull") && user.p?.k?.startsWith("tauros-paldea")) return user.types[0];
  return m.t;
}

export function movePower(m, user, target, fld) {
  let p = m.p || 0;
  if (has(m, "lowkick")) {
    const w = target.p?.w;
    p = w == null ? 60 : w < 10 ? 20 : w < 25 ? 40 : w < 50 ? 60 : w < 100 ? 80 : w < 200 ? 100 : 120;
  }
  if (has(m, "heavyslam")) {
    const a = user.p?.w, d = target.p?.w;
    if (a == null || d == null) p = 60;
    else { const r = a / d; p = r >= 5 ? 120 : r >= 4 ? 100 : r >= 3 ? 80 : r >= 2 ? 60 : 40; }
  }
  if ((has(m, "weatherball") && fld?.weather) || (has(m, "terrainpulse") && fld?.terrain)) p *= 2;
  if (has(m, "knock")) p = Math.round(p * 1.5);
  return p;
}

/**
 * How much harder (or softer) than its type multiplier a hit lands, split into parts:
 *  pow   — variable-power moves vs a typical 80 BP (Low Kick, Heavy Slam…)
 *  knock — Knock Off's item bonus
 *  stat  — Foul Play / Body Press / Psyshock using a different stat
 *  other — crits, weather, terrain, screens, Collision Course
 * severity = multiplier × pow × knock × stat × other.
 */
export function sevParts(m, type, user, target, fld, mult, p) {
  const r = { pow: 1, knock: 1, stat: 1, other: 1 };
  if (VARPOW.some(t => has(m, t))) r.pow = clamp(p / 80, .25, 1.5);
  if (has(m, "knock")) r.knock = 1.25;
  const S = user.stats, D = target.stats;
  if (has(m, "foul") && S && D) r.stat = clamp(Math.sqrt(D[1] / S[1]), .6, 1.8);
  if (has(m, "bodypress") && S) r.stat = clamp(Math.sqrt(S[2] / S[1]), .6, 1.8);
  if (has(m, "psyshock") && D) r.stat = clamp(Math.sqrt(D[4] / D[2]), .6, 1.8);
  let f = 1;
  if (has(m, "crit")) f *= 1.5;
  if (has(m, "se133") && mult >= 2) f *= 4 / 3;
  if (fld) {
    if (fld.weather === "rain") { if (type === "water") f *= 1.5; if (type === "fire") f *= .5; }
    if (fld.weather === "sun") { if (type === "fire") f *= 1.5; if (type === "water") f *= has(m, "hydrosteam") ? 1.5 : .5; }
    if (fld.terrain && grounded(user) && type === fld.terrain) f *= 1.3;
    if (fld.terrain === "misty" && type === "dragon" && grounded(target)) f *= .5;
    if (fld.terrain === "grassy" && ["earthquake", "bulldoze", "magnitude"].includes(m.k) && grounded(target)) f *= .5;
    if (target === fld.owner) {
      if (m.c === "P" && (fld.reflect || fld.veil)) f *= .5;
      if (m.c === "S" && (fld.lightscreen || fld.veil)) f *= .5;
    }
  }
  r.other = f;
  return r;
}

/** Fixed damage as % of the target's HP (Seismic Toss, Super Fang…), or null. */
export function fixedPct(m, target) {
  if (has(m, "halve")) return 50;
  if (has(m, "fixed") && target.stats) {
    const hp = Math.floor((2 * target.stats[0] + 31 + 63) * 50 / 100) + 60;
    return Math.round(50 / hp * 100);
  }
  if (has(m, "fixed")) return 33;
  return null;
}

/** Stat used for damage: Foul Play uses the target's Attack, Body Press the user's Defense, Psyshock hits Defense. */
export function damageStats(m, user, target) {
  const phys = m.c === "P";
  return {
    A: has(m, "foul") ? target.stats?.[1] : has(m, "bodypress") ? user.stats?.[2] : user.stats?.[phys ? 1 : 3],
    D: target.stats?.[phys || has(m, "psyshock") ? 2 : 4],
    Dhp: target.stats?.[0],
  };
}

// ---------------------------------------------------------------- status
const STATUS_IMMUNE_AB = {
  brn: ["Water Veil", "Water Bubble", "Thermal Exchange", "Comatose", "Purifying Salt"],
  par: ["Limber", "Comatose", "Purifying Salt"],
  slp: ["Insomnia", "Vital Spirit", "Sweet Veil", "Comatose", "Purifying Salt"],
  psn: ["Immunity", "Comatose", "Purifying Salt", "Pastel Veil", "Poison Heal", "Magic Guard"],
  tox: ["Immunity", "Comatose", "Purifying Salt", "Pastel Veil", "Poison Heal"],
  frz: ["Magma Armor", "Comatose", "Purifying Salt"],
  conf: ["Own Tempo"],
};
const STATUS_IMMUNE_TYPE = { brn: ["fire"], par: ["electric"], psn: ["poison", "steel"], tox: ["poison", "steel"], frz: ["ice"] };
const STATUS_WORD = { brn: "burn", par: "paralysis", slp: "sleep", psn: "poison", tox: "bad poison", frz: "freeze", conf: "confusion", mix: "status", yawn: "drowsiness", leechseed: "Leech Seed", saltcure: "Salt Cure" };

/** Why `X` can't get this status from `m` (or null if it can). */
function statusBlock(kind, m, foe, X, fld) {
  const types = defTypes(X);
  if (m.c !== "X" && hit(m.t, foe, X, m).mult === 0) return `${typeName(m.t)} doesn't affect it`;
  if (m.c === "X" && m.k === "thunder-wave" && hit("electric", foe, X, m).mult === 0) return "Ground types are immune to Thunder Wave";
  if (m.f?.includes("p") && (types.includes("grass") || abilityIs(X, "Overcoat"))) return "powder moves don't work on it";
  if (m.c === "X" && abilityIs(foe, "Prankster") && types.includes("dark")) return "Dark types block Prankster status moves";
  if (m.c === "X" && abilityIs(X, "Magic Bounce")) return "Magic Bounce reflects it";
  if (kind === "leechseed") return types.includes("grass") ? "Grass types can't be seeded" : null;
  const tps = STATUS_IMMUNE_TYPE[kind] || [];
  const corrosion = (kind === "psn" || kind === "tox") && abilityIs(foe, "Corrosion");
  if (tps.some(t => types.includes(t)) && !corrosion) return `${typeName(tps.find(t => types.includes(t)))} types can't get ${STATUS_WORD[kind]}`;
  const ab = (STATUS_IMMUNE_AB[kind] || []).find(a => abilityIs(X, a));
  if (ab) return `${ab} blocks it`;
  if (["brn", "par", "slp", "psn", "tox", "frz", "yawn"].includes(kind) && grounded(X) && fld?.terrain === "misty") return "Misty Terrain blocks status";
  if ((kind === "slp" || kind === "yawn") && grounded(X) && fld?.terrain === "electric") return "Electric Terrain prevents sleep";
  return null;
}

/** How costly a status is for X (score points, before chance). */
function statusCost(kind, X, foe, ctx) {
  const S = X.stats;
  const role = (() => {
    const dm = (X.moves || []).filter(m => m.c !== "X");
    if (dm.length) { const p = dm.filter(m => m.c === "P").length / dm.length; return p >= .67 ? "P" : p <= .33 ? "S" : "M"; }
    if (!S) return null;
    return S[1] > S[3] + 10 ? "P" : S[3] > S[1] + 10 ? "S" : "M";
  })();
  const bulky = S ? S[0] + S[2] + S[4] >= 300 : false;
  const statusMoves = (X.moves || []).filter(m => m.c === "X").length;
  switch (kind) {
    case "brn":
      if (anyAbility(X, ["Guts", "Flare Boost", "Marvel Scale", "Quick Feet"])) return { v: -0.3, why: "its ability benefits from status" };
      return role === "P" ? { v: 1.5, why: "a burn halves its physical attacks" } : role === "M" ? { v: .9, why: "a burn halves its physical attacks" }
        : role === "S" ? { v: .4, why: "a burn only chips it (it attacks specially)" } : { v: .8, why: "a burn cripples physical attackers" };
    case "par": {
      if (anyAbility(X, ["Quick Feet", "Guts"])) return { v: -0.2, why: "its ability benefits from status" };
      const v = ctx.spd?.v > 0 ? 1.2 : ctx.spd?.v < 0 ? .5 : .9;
      return { v, why: ctx.spd?.v > 0 ? "paralysis takes away your speed advantage" : "paralysis halves Speed and can make it lose turns" };
    }
    case "slp": return abilityIs(X, "Early Bird") ? { v: .7, why: "sleep costs it a turn or two" } : { v: 1.4, why: "sleep can take it out for several turns" };
    case "tox":
      if (abilityIs(X, "Magic Guard")) return { v: 0, why: "" };
      return bulky || statusMoves >= 2 ? { v: 1.0, why: "bad poison wears down bulky, long-staying Pokémon" } : { v: .5, why: "bad poison adds up each turn" };
    case "psn": return { v: .4, why: "poison chips it every turn" };
    case "frz": return { v: 1.2, why: "a freeze can leave it unable to move" };
    case "conf": return abilityIs(X, "Own Tempo") ? { v: 0, why: "" } : { v: .3, why: "confusion can make it hurt itself" };
    case "mix": return { v: .7, why: "it can burn, paralyse or put you to sleep" };
    case "yawn": return { v: .6, why: "it falls asleep next turn unless it switches out" };
    case "leechseed": return { v: bulky ? .7 : .4, why: "Leech Seed drains it every turn" };
    case "saltcure": return defTypes(X).some(t => t === "water" || t === "steel") ? { v: 1.0, why: "Salt Cure does double chip to Water and Steel types" } : { v: .5, why: "Salt Cure chips it every turn" };
    default: return { v: 0, why: "" };
  }
}

// ---------------------------------------------------------------- the opponent's revealed moves
const SETUP_COUNTERS = ["phaze", "haze", "taunt", "encore"];

/**
 * Bias from the opponent's revealed moves for the Pokémon X facing them.
 * mu: X's plain matchup (O, Os, T, Ts, spd, atk, thr, fld). ctx.current: X is the one on the field now
 * (Perish Song, trapping, Pursuit and Tar Shot only apply to it).
 * Returns { score, attack, setup, notes: [{ move, txt, v }], trapped, pursuit }.
 */
export function foeFx(foe, X, mu, ctx = {}) {
  const out = { score: 0, attack: 0, setup: 0, notes: [], trapped: null, pursuit: 0 };
  const moves = foe?.moves || [];
  const note = (move, txt, v) => out.notes.push({ move, txt, v });
  const fld = mu.fld;

  // status — the worst source of each kind counts once
  const worst = {};
  for (const m of moves) {
    let kind = m.ail || (has(m, "yawn") ? "yawn" : has(m, "leechseed") ? "leechseed" : has(m, "saltcure") ? "saltcure" : null);
    if (!kind) continue;
    const block = statusBlock(kind, m, foe, X, fld);
    if (block) { if (m.c === "X") note(m, `can't hurt it: ${block}`, +0.1); continue; }
    const cost = statusCost(kind, X, foe, mu);
    const chance = ((m.ac ?? 100) / 100) * ((m.a || 100) / 100);
    const v = cost.v * (m.c === "X" ? chance : chance * 0.8);
    if (Math.abs(v) < 0.05) continue;
    if (!worst[kind] || v > worst[kind].v) worst[kind] = { m, v, why: cost.why };
  }
  // a faster Pokémon that threatens a big hit often gets its attack off first — status matters less
  const firstStrike = mu.spd?.v > 0 && mu.Os >= 2 ? 0.5 : 1;
  let statusTotal = 0;
  for (const k in worst) {
    const w = worst[k];
    const v = w.v > 0 ? w.v * firstStrike : w.v;
    statusTotal += v;
    note(w.m, `${w.m.ac && w.m.ac < 100 ? `${w.m.ac}% chance of ${STATUS_WORD[k]} — ` : ""}${w.why}${firstStrike < 1 && w.v > 0 ? " (less so: you're faster and hit hard)" : ""}`, -v);
  }
  out.score -= clamp(statusTotal, -0.5, 2.2);

  // setup sweepers
  const setupMove = moves.find(m => m.c === "X" && (m.sb || 0) >= 2) || moves.find(m => (m.sb || 0) >= 1 && m.c !== "X");
  if (setupMove) {
    const counter = anyMove(X, m => SETUP_COUNTERS.some(t => has(m, t))) || (abilityIs(X, "Unaware") ? { n: "Unaware" } : null);
    const best = mu.atk.rows[0];
    const pressure = mu.Os >= 2 || (best?.dmg && best.dmg[1] >= 60);
    if (counter) { out.score += 0.6; note(setupMove, `they set up, but your ${counter.n} stops it`, +0.6); }
    else if (!pressure) { out.score -= 0.8; out.setup -= 0.3; note(setupMove, "they can boost freely — you can't threaten them", -0.8); }
    else { out.attack += 0.4; out.setup -= 0.4; note(setupMove, "hit them hard now, before they boost", -0.2); }
  }

  // things that wreck your setup
  const util = (X.moves || []).filter(m => m.c === "X");
  const mySetup = util.some(m => (m.sb || 0) >= 1);
  for (const m of moves) {
    if (has(m, "phaze") || has(m, "haze")) { out.setup -= 1.2; if (mySetup || !X.moves?.length) note(m, "erases your stat boosts — don't set up", -0.4); }
    if (has(m, "taunt")) { out.setup -= 0.8; if (util.length >= 2) { out.score -= 0.5; note(m, "blocks your status moves", -0.5); } else if (util.length) note(m, "blocks your status moves", -0.2); }
    if (has(m, "encore")) { out.setup -= 0.5; if (util.length) note(m, "can lock you into a setup or status move", -0.3); }
    if (has(m, "trick")) { out.setup -= 0.3; if (util.length >= 2) { out.score -= 0.4; note(m, "a Choice item would lock your status moves", -0.4); } }
    if (has(m, "crit") || has(m, "ignorestat")) { out.setup -= 0.3; }
    if (has(m, "explode") && hit(m.t, foe, X, m).mult > 0) { out.setup -= 0.3; note(m, "they may explode — don't waste turns setting up", -0.1); }
    if (has(m, "destinybond")) { out.attack -= 0.3; note(m, "if you KO them this turn, you might go down with them", -0.3); }
  }

  // reactive damage vs your best attack
  const best = mu.atk.rows[0];
  if (best && best.mult > 0) {
    for (const m of moves) {
      const hits = has(m, "counter") ? best.move.c === "P" : has(m, "mirrorcoat") ? best.move.c === "S" : has(m, "metalburst");
      if (hits) { const v = has(m, "metalburst") ? .4 : .6; out.attack -= v; note(m, `punishes your ${best.move.c === "P" ? "physical" : "special"} attacks`, -v); }
    }
  }

  // recovery: can you actually break them?
  const heal = moves.find(m => has(m, "heal") || has(m, "strengthsap"));
  if (heal) {
    const strong = mu.Os >= 2 || (best?.dmg && best.dmg[1] >= 60);
    if (!strong) { out.score -= 0.5; out.attack -= 0.3; out.setup += 0.3; note(heal, "they'll heal off your hits — boost first or bring a stronger attacker", -0.5); }
    if (has(heal, "strengthsap") && best?.move.c === "P") { out.score -= 0.3; note(heal, "Strength Sap also lowers your Attack", -0.3); }
  }

  // one-hit KO moves
  const ohko = moves.find(m => has(m, "ohko"));
  if (ohko) {
    const immune = hit(ohko.t, foe, X, ohko).mult === 0 || abilityIs(X, "Sturdy") || (ohko.k === "sheer-cold" && defTypes(X).includes("ice"));
    if (!immune) { out.score -= 0.6; note(ohko, "30% chance to KO it outright, whatever the type matchup", -0.6); }
  }

  // priority vs your speed advantage
  for (const m of moves) {
    if (!(m.pr > 0) || !isDamaging(m) || has(m, "fakeout")) continue;
    if (anyAbility(X, ["Queenly Majesty", "Dazzling", "Armor Tail"]) || (fld?.terrain === "psychic" && grounded(X))) continue;
    const mult = hit(moveType(m, foe, fld), foe, X, m).mult;
    if (mu.spd?.v > 0 && mult >= 1) { const v = mult >= 2 ? .75 : .25; out.score -= v; note(m, mult >= 2 ? "priority that hits you super-effectively — your speed won't save you" : "priority: they can hit you first anyway", -v); break; }
  }

  // speed control
  if (fld?.trickroom && mu.spd?.v) { const v = mu.spd.v; out.score -= v; note({ n: fld.src.trickroom }, v > 0 ? "Trick Room: slower Pokémon move first, so you lose your speed advantage" : "Trick Room: being slower is now an advantage", -v); }
  if (fld?.tailwind && mu.spd?.v >= 0) { const v = mu.spd.v > 0 ? .5 : .25; out.score -= v; note({ n: fld.src.tailwind }, "Tailwind doubles their Speed", -v); }
  if (fld?.weather === "sand" && !defTypes(X).some(t => ["rock", "ground", "steel"].includes(t)) && !anyAbility(X, ["Magic Guard", "Overcoat", "Sand Veil", "Sand Rush", "Sand Force"])) { out.score -= 0.15; }

  if (ctx.current) {
    const perish = moves.find(m => has(m, "perish"));
    if (perish && !abilityIs(X, "Soundproof")) { out.score -= 1.2; note(perish, "it faints in 3 turns unless it switches out", -1.2); }
    // trapping moves and abilities
    const ghost = defTypes(X).includes("ghost");
    const pivot = anyMove(X, m => has(m, "pivot"));
    const trapMove = moves.find(m => has(m, "trap"));
    const trapAb = ["Shadow Tag", "Arena Trap", "Magnet Pull"].find(a => abilityIs(foe, a));
    let trap = null;
    if (trapMove && !ghost) trap = trapMove.n;
    else if (trapAb === "Shadow Tag" && !ghost && !abilityIs(X, "Shadow Tag")) trap = trapAb;
    else if (trapAb === "Arena Trap" && !ghost && grounded(X)) trap = trapAb;
    else if (trapAb === "Magnet Pull" && !ghost && defTypes(X).includes("steel")) trap = trapAb;
    if (trap && !pivot) { out.trapped = trap; note({ n: trap }, "you're trapped — you can't switch out", 0); }
    else if (trap && pivot) note({ n: trap }, `you're trapped, but ${pivot.n} still gets you out`, 0);
    else if (!trap && !ghost) {
      const maybe = ["Shadow Tag", "Arena Trap"].find(a => abilityMaybe(foe, a));
      if (maybe && (maybe === "Shadow Tag" || grounded(X))) note({ n: maybe }, "they might have a trapping ability — you may not be able to switch", -0.1);
    }
    // entry hazards (their cost is applied to each switch-in)
    const HAZ = { sr: "switch-ins lose HP — up to 50% for Pokémon weak to Rock", spikes: "grounded switch-ins lose HP", tspikes: "grounded switch-ins get poisoned (Poison types clear it)", web: "grounded switch-ins lose Speed" };
    for (const m of moves) for (const t of m.fx || []) if (HAZ[t]) note(m, HAZ[t], 0);
    // Pursuit punishes switching out
    const pursuit = moves.find(m => has(m, "pursuit"));
    if (pursuit && !ghost) {
      const weak = hit("dark", foe, X, pursuit).mult >= 2;
      out.pursuit = weak ? 1.2 : 0.5;
      note(pursuit, weak ? "Pursuit hits you super-effectively and doubles if you switch out" : "Pursuit doubles in power if you switch out", -out.pursuit);
    }
  }
  return out;
}

/** Fire hits harder after Tar Shot (current target only). */
export const tarShot = foe => (foe?.moves || []).some(m => has(m, "tarshot"));

/** What entry hazards (from the opponent's revealed moves) cost switch-in b. Returns { v, why[] }. */
export function entryCost(b, foe) {
  const moves = foe?.moves || [];
  const out = { v: 0, why: [] };
  if (abilityIs(b, "Magic Guard")) return out;
  const g = grounded(b);
  const types = defTypes(b);
  if (moves.some(m => has(m, "sr"))) {
    const eff = types.reduce((x, t) => x * CHART.rock[t], 1);
    const pct = 12.5 * eff;
    out.v += pct / 25;
    out.why.push(`Stealth Rock: −${pct}% HP`);
  }
  if (g && moves.some(m => has(m, "spikes"))) { out.v += .4; out.why.push("Spikes: −12% HP"); }
  if (g && moves.some(m => has(m, "tspikes"))) {
    if (types.includes("poison")) { out.v -= .2; out.why.push("absorbs Toxic Spikes"); }
    else if (!types.includes("steel")) { out.v += .4; out.why.push("Toxic Spikes: gets poisoned"); }
  }
  if (g && moves.some(m => has(m, "web"))) { out.v += .3; out.why.push("Sticky Web: −1 Speed"); }
  return out;
}

