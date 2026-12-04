// Battle math: effectiveness (with abilities, tera, special moves), rough damage, matchup scoring,
// and the Attack / Set up / Switch recommendation.
import { CHART, TYPES, DB, typeName } from "./data.js";
export { entryCost, field } from "./movefx.js";
import { field, foeFx, entryCost, isDamaging, moveType, movePower, sevParts, fixedPct, damageStats, tarShot } from "./movefx.js";

// ---------- move groups ----------
const set = s => new Set(s.split(" "));
export const SETUP_MOVES = set("swords-dance dragon-dance nasty-plot calm-mind quiver-dance bulk-up shell-smash agility rock-polish iron-defense amnesia coil shift-gear tail-glow growth work-up belly-drum curse geomancy victory-dance tidy-up no-retreat clangorous-soul autotomize cosmic-power stockpile cotton-guard acid-armor barrier hone-claws howl meditate sharpen substitute fillet-away");
export const DISRUPT_MOVES = set("stealth-rock spikes toxic-spikes sticky-web toxic will-o-wisp thunder-wave spore sleep-powder yawn hypnosis glare stun-spore nuzzle taunt encore trick reflect light-screen aurora-veil leech-seed defog rapid-spin mortal-spin haze clear-smog roar whirlwind dragon-tail circle-throw knock-off screech charm feather-dance memento tailwind trick-room sing lovely-kiss dark-void");
export const RECOVERY_MOVES = set("recover roost soft-boiled slack-off synthesis moonlight morning-sun wish milk-drink shore-up strength-sap heal-order rest life-dew lunar-blessing jungle-healing pain-split");
export const PIVOT_MOVES = set("u-turn volt-switch flip-turn parting-shot teleport baton-pass chilly-reception shed-tail");
export const PROTECT_MOVES = set("protect detect spiky-shield kings-shield baneful-bunker silk-trap burning-bulwark obstruct wide-guard quick-guard max-guard");
export const SPREAD_FOES = set("rock-slide heat-wave dazzling-gleam icy-wind electroweb snarl hyper-voice blizzard muddy-water eruption water-spout make-it-rain bleakwind-storm wildbolt-storm sandsear-storm springtide-storm origin-pulse precipice-blades glacial-lance astral-barrage air-cutter razor-leaf struggle-bug breaking-swipe disarming-voice matcha-gotcha overdrive diamond-storm fiery-wrath mortal-spin relic-song swift twister bubble powder-snow acid leaf-tornado");
export const SPREAD_ALL = set("earthquake surf discharge bulldoze lava-plume sludge-wave boomburst explosion self-destruct petal-blizzard parabolic-charge searing-shot magnitude misty-explosion mind-blown synchronoise");

// ---------- abilities ----------
const ATE = { Pixilate: "fairy", Refrigerate: "ice", Aerilate: "flying", Galvanize: "electric" };
const MOLD = new Set(["Mold Breaker", "Teravolt", "Turboblaze"]);

/** Defender ability effect: returns new multiplier (or same) for an incoming move type. */
function abilityMod(ab, type, mult, move) {
  const f = move?.f || "";
  switch (ab) {
    case "Soundproof": return f.includes("s") ? 0 : mult;
    case "Bulletproof": return f.includes("b") ? 0 : mult;
    case "Punk Rock": return f.includes("s") ? mult * .5 : mult;
    case "Levitate": case "Earth Eater": return type === "ground" ? 0 : mult;
    case "Flash Fire": case "Well-Baked Body": return type === "fire" ? 0 : mult;
    case "Water Absorb": case "Storm Drain": return type === "water" ? 0 : mult;
    case "Dry Skin": return type === "water" ? 0 : type === "fire" ? mult * 1.25 : mult;
    case "Volt Absorb": case "Lightning Rod": case "Motor Drive": return type === "electric" ? 0 : mult;
    case "Sap Sipper": return type === "grass" ? 0 : mult;
    case "Wonder Guard": return mult >= 2 ? mult : 0;
    case "Thick Fat": return type === "fire" || type === "ice" ? mult * .5 : mult;
    case "Heatproof": case "Water Bubble": return type === "fire" ? mult * .5 : mult;
    case "Purifying Salt": return type === "ghost" ? mult * .5 : mult;
    case "Fluffy": return (type === "fire" ? mult * 2 : mult) * (f.includes("c") ? .5 : 1);
    case "Filter": case "Solid Rock": case "Prism Armor": return mult >= 2 ? mult * .75 : mult;
    case "Tera Shell": return mult > 0 ? Math.min(mult, .5) : mult;
    default: return mult;
  }
}
export const TYPE_ABILITIES = new Set(["Levitate", "Earth Eater", "Flash Fire", "Well-Baked Body", "Water Absorb",
  "Storm Drain", "Dry Skin", "Volt Absorb", "Lightning Rod", "Motor Drive", "Sap Sipper", "Wonder Guard", "Thick Fat",
  "Heatproof", "Water Bubble", "Purifying Salt", "Fluffy", "Filter", "Solid Rock", "Prism Armor", "Tera Shell",
  "Scrappy", "Mind's Eye", "Tinted Lens", "Adaptability", "Mold Breaker", "Teravolt", "Turboblaze", "Soundproof",
  "Bulletproof", "Punk Rock", ...Object.keys(ATE)]);

// ---------- combatant helpers ----------
// A combatant spec: { dex?, types, tera?, teraOn?, ability?, moves?: [moveId], fainted? }
export function resolve(spec) {
  if (!spec) return null;
  const p = spec.dex ? DB.byId.get(spec.dex) : null;
  const types = spec.types?.length ? spec.types : p ? p.t : [];
  if (!types.length) return null;
  const abilities = p ? [...p.a, ...(p.ha ? [p.ha] : [])] : [];
  return {
    spec, p, types,
    name: p ? p.n : types.map(typeName).join(" / "),
    tera: spec.teraOn ? spec.tera : null,
    ability: spec.ability || (abilities.length === 1 ? abilities[0] : null),
    abilities,
    stats: p ? p.b : null,
    moves: (spec.moves || []).map(id => DB.moveById.get(id)).filter(Boolean),
    cv: p ? p.cv : {},
  };
}

export const defTypes = c => (c.tera && c.tera !== "stellar") ? [c.tera] : c.types;
export const stabTypes = c => [...new Set([...c.types, ...(c.tera && c.tera !== "stellar" ? [c.tera] : [])])];

/**
 * Effectiveness of a move type from attacker onto defender.
 * Returns { mult, base, note, maybe: [{ability, mult}] }
 */
export function hit(type, atk, def, move = null) {
  const atkAb = atk?.ability;
  if (move && type === "normal" && ATE[atkAb]) type = ATE[atkAb];
  let mult = 1;
  const parts = [];
  for (const d of defTypes(def)) {
    let m = CHART[type][d];
    if (m === 0 && d === "ghost" && (type === "normal" || type === "fighting") && (atkAb === "Scrappy" || atkAb === "Mind's Eye")) m = 1;
    if (move?.k === "freeze-dry" && d === "water") m = 2;
    if (move?.k === "thousand-arrows" && d === "flying") m = 1;
    if (move?.k === "flying-press") m = CHART.fighting[d] * CHART.flying[d];
    parts.push({ d, m });
    mult *= m;
  }
  if (atkAb === "Tinted Lens" && mult > 0 && mult < 1) mult *= 2;
  const base = mult;
  let note = null;
  const maybe = [];
  if (!MOLD.has(atkAb) && !move?.fx?.includes("moldbreak")) {
    const cands = def.ability ? [def.ability] : def.abilities;
    const results = cands.map(a => [a, abilityMod(a, type, base, move)]);
    if (results.length && results.every(r => r[1] === results[0][1])) {
      if (results[0][1] !== base) { mult = results[0][1]; note = results[0][0]; }
    } else {
      for (const [a, m] of results) if (m !== base) maybe.push({ ability: a, mult: m });
    }
    // attacker might have Mold Breaker & co. (unknown ability) -> defender's ability could be ignored
    const mold = !atkAb && (atk?.abilities || []).find(a => MOLD.has(a));
    if (mold && note) maybe.push({ ability: `their ${mold}`, mult: base, ignores: note });
  }
  return { mult, base, note, maybe, type, parts };
}

export function stabMult(type, atk) {
  if (atk.tera === "stellar") return atk.types.includes(type) ? 2 : 1.2;
  const st = stabTypes(atk);
  if (!st.includes(type)) return 1;
  if (atk.ability === "Adaptability") return 2;
  if (atk.tera && atk.tera === type && atk.types.includes(type)) return 2;
  return 1.5;
}

// ---------- rough damage (level 50, 31 IVs) ----------
const statAt = (b, ev) => Math.floor((2 * b + 31 + Math.floor(ev / 4)) * 50 / 100) + 5;
const hpAt = (b, ev) => b === 1 ? 1 : Math.floor((2 * b + 31 + Math.floor(ev / 4)) * 50 / 100) + 60;

/** [min%, max%] — min: bulky defender (252 HP/252 Def) & low roll; max: frail defender & high roll. */
export function damageRange(move, atk, def, mult, stab, power = move?.p, pf = 1) {
  if (!move || mult === 0) return null;
  const fixed = fixedPct(move, def);
  if (fixed != null) return [fixed, fixed];
  if (!atk.stats || !def.stats || !power) return null;
  const st = damageStats(move, atk, def);
  const A = statAt(st.A, 252);
  const calc = (hpEv, defEv, roll) => {
    const D = statAt(st.D, defEv);
    const HP = hpAt(def.stats[0], hpEv);
    const dmg = Math.floor(Math.floor(Math.floor(2 * 50 / 5 + 2) * power * A / D) / 50) + 2;
    return dmg * roll * stab * mult * pf / HP * 100;
  };
  return [Math.round(calc(252, 252, .85)), Math.round(calc(0, 0, 1))];
}

/** One move from atk onto def with every mechanic applied: effectiveness, power, STAB, severity, damage. */
export function evalMove(m, atk, def, fld) {
  const type = moveType(m, atk, fld);
  const h = hit(type, atk, def, m);
  const fixed = fixedPct(m, def) != null;
  const mult = fixed ? (h.mult === 0 ? 0 : 1) : h.mult;
  const stab = fixed ? 1 : stabMult(h.type, atk);
  const power = movePower(m, atk, def, fld);
  const sp = sevParts(m, h.type, atk, def, fld, mult, power);
  const pf = fixed ? ((m.fx || []).includes("halve") ? 1.2 : 1) : sp.pow * sp.knock * sp.stat * sp.other;
  return { ...h, mult, stab, power, sp, pf, sev: mult * pf, fixed, dmg: damageRange(m, atk, def, mult, stab, power, sp.other) };
}

// ---------- attack options ----------
const GENERIC = p => ({ id: 0, n: "", t: null, p: 80, c: p, a: 100, generic: true });

/** Candidate attacking moves for a combatant (known moves, else STAB from learnset/generic). */
export function attackMoves(c) {
  const dmg = c.moves.filter(isDamaging);
  if (c.moves.length) return { list: dmg, known: true };
  const pref = c.stats && c.stats[1] < c.stats[3] ? "S" : "P";
  const list = stabTypes(c).map(t => {
    const id = c.cv?.[t];
    return id ? DB.moveById.get(id) : { ...GENERIC(pref), t, n: `${typeName(t)} STAB` };
  });
  return { list, known: false };
}

/** Rank every attacking option from atk onto def. */
export function rankAttacks(atk, def, fld = null) {
  const { list, known } = attackMoves(atk);
  const rows = list.map(m => {
    const e = evalMove(m, atk, def, fld);
    const statF = atk.stats && def.stats
      ? (m.c === "P" ? atk.stats[1] / def.stats[2] : atk.stats[3] / def.stats[4]) : 1;
    const score = e.fixed ? 80 * e.mult * ((m.a || 100) / 100)
      : (e.power || 80) * e.stab * e.mult * ((m.a || 100) / 100) * Math.sqrt(statF) * e.sp.stat * e.sp.other;
    return { move: m, ...e, score };
  });
  rows.sort((a, b) => b.score - a.score);
  return { rows, known };
}

/** Learnable non-STAB coverage of atk that hits def ≥2× (suggestions). */
export function learnableCoverage(atk, def) {
  const st = stabTypes(atk);
  const out = [];
  for (const [t, id] of Object.entries(atk.cv || {})) {
    if (st.includes(t)) continue;
    const m = DB.moveById.get(id);
    const h = hit(t, atk, def, m);
    if (h.mult >= 2) out.push({ move: m, ...h });
  }
  return out.sort((a, b) => b.mult - a.mult || b.move.p - a.move.p);
}

/** What the foe threatens: STAB (likely), revealed moves (known), learnable coverage (possible). */
export function threats(foe, me, fld = null, ctx = {}) {
  const st = stabTypes(foe);
  const tar = ctx.current && tarShot(foe);
  const ev = (m, kind) => {
    const e = evalMove(m, foe, me, fld);
    if (tar && e.type === "fire") { e.pf *= 2; e.sev *= 2; }
    return { move: m, ...e, kind };
  };
  const known = foe.moves.filter(isDamaging).filter(m => !(m.fx || []).some(t => t === "counter" || t === "mirrorcoat" || t === "metalburst")).map(m => ev(m, "known"));
  const pref = foe.stats && foe.stats[1] < foe.stats[3] ? "S" : "P";
  const stab = st.map(t => {
    const id = foe.cv?.[t];
    const m = id ? DB.moveById.get(id) : { ...GENERIC(pref), t, n: `${typeName(t)} STAB` };
    return ev(m, "stab");
  });
  const cov = Object.entries(foe.cv || {}).filter(([t]) => !st.includes(t)).map(([t, id]) => ev(DB.moveById.get(id), "cov"));
  const by = (a, b) => b.mult - a.mult || (b.move.p || 0) - (a.move.p || 0);
  known.sort(by); stab.sort(by); cov.sort(by);
  const T = Math.max(0, ...stab.map(r => r.mult), ...known.map(r => r.mult));
  const C = Math.max(0, ...cov.map(r => r.mult));
  const Ts = Math.max(0, ...stab.map(r => r.sev), ...known.map(r => r.sev));
  const Cs = Math.max(0, ...cov.map(r => r.sev));
  return { known, stab, cov, T, C, Ts, Cs };
}

export function speedCompare(me, foe) {
  if (!me.stats || !foe.stats) return { v: 0, label: "Speed unknown", known: false };
  const d = me.stats[5] - foe.stats[5];
  if (d >= 10) return { v: 1, label: `Likely faster (${me.stats[5]} vs ${foe.stats[5]} base)`, known: true };
  if (d <= -10) return { v: -1, label: `Likely slower (${me.stats[5]} vs ${foe.stats[5]} base)`, known: true };
  return { v: 0, label: `Speed is close (${me.stats[5]} vs ${foe.stats[5]} base) — depends on EVs/items`, known: true };
}

export const lo = m => Math.log2(Math.max(m, 0.125));

/**
 * Overall matchup of me vs foe. score > 0 favours me.
 * O / T are plain type multipliers (shown to the user); Os / Ts are "severity" — the same with weather,
 * terrain, screens and special move mechanics applied — and drive the score. fx = bias from the
 * opponent's revealed moves (see movefx.js). ctx.current: `me` is the Pokémon on the field now.
 */
export function matchup(me, foe, ctx = {}) {
  const fld = field(foe, me);
  const atk = rankAttacks(me, foe, fld);
  const thr = threats(foe, me, fld, ctx);
  const spd = speedCompare(me, foe);
  const O = atk.rows.length ? atk.rows[0].mult : 0;
  const Os = atk.rows.length ? atk.rows[0].sev : 0;
  const base = 2 * lo(Os) - 1.5 * lo(thr.Ts) - 0.5 * Math.max(0, lo(thr.Cs) - lo(thr.Ts)) + 0.5 * spd.v;
  const fx = foeFx(foe, me, { O, Os, T: thr.T, Ts: thr.Ts, spd, atk, thr, fld }, ctx);
  const score = base + fx.score;
  const verdict = score >= 1.5 ? "good" : score <= -1.5 ? "bad" : "even";
  return { atk, thr, spd, O, T: thr.T, C: thr.C, Os, Ts: thr.Ts, base, fx, fld, score, verdict };
}

const fmtX = m => m === 0 ? "0×" : m === .25 ? "¼×" : m === .5 ? "½×" : `${+m.toFixed(2)}×`;
export { fmtX };

/**
 * Singles recommendation.
 * team: array of resolved combatants (with .idx) that could switch in (excluding the active one and fainted).
 * Returns { options: [{kind, value, title, detail}], best, mu }
 */
export function recommend(me, foe, bench = [], doubles = false) {
  const mu = matchup(me, foe, { current: true });
  const { O, T, C, spd, fx } = mu;
  const Os = mu.Os, Ts = mu.Ts, Cs = mu.thr.Cs;
  const best = mu.atk.rows[0];
  const opts = [];

  // ATTACK
  let attack = 2 * lo(Os) + (Ts <= 1 ? 0.5 : 0) - (spd.v < 0 ? 0.5 * Math.max(0, lo(Ts)) : 0) + (spd.v > 0 && Os >= 2 ? 0.5 : 0);
  if (best && best.dmg && best.dmg[0] >= 100) attack += 1;
  attack += fx.attack;
  const atkReason = [];
  if (best) {
    atkReason.push(`${best.move.n || typeName(best.type)} hits ${fmtX(best.mult)}${best.stab > 1 ? " with STAB" : ""}`);
    if (best.dmg) atkReason.push(`~${best.dmg[0]}–${best.dmg[1]}% damage`);
  } else atkReason.push("No damaging moves entered");
  if (T >= 2 && spd.v < 0) atkReason.push("but they likely move first and hit you super-effectively");
  else if (T >= 2 && spd.v > 0) atkReason.push("you likely move first — a race you can win");
  opts.push({
    kind: "attack", value: best ? attack : -9,
    title: best ? `Attack${best.move.n ? ` — ${best.move.n}` : ""}` : "Attack",
    detail: atkReason.join("; "),
    tag: best ? fmtX(best.mult) : "",
  });

  // SET UP / DISRUPT (or PROTECT in doubles)
  const util = me.moves.filter(m => SETUP_MOVES.has(m.k) || DISRUPT_MOVES.has(m.k) || RECOVERY_MOVES.has(m.k) || (doubles && PROTECT_MOVES.has(m.k)));
  let setup = -2 * Math.max(lo(Ts), -1.5) - 0.75 * Math.max(0, lo(Cs)) + (Os >= 1 ? 0.5 : -1) - 1.5;
  if (util.length) setup += 0.5;
  else if (me.moves.length) setup -= 1;
  setup += fx.setup;
  const setupReason = [];
  if (T <= .5) setupReason.push(`their STAB only does ${fmtX(T)} to you — a likely free turn`);
  else if (T >= 2) setupReason.push(`risky: their STAB hits you ${fmtX(T)}`);
  else setupReason.push(`their STAB is neutral (${fmtX(T)})`);
  if (C >= 2) setupReason.push(`watch for coverage up to ${fmtX(C)}`);
  opts.push({
    kind: "setup", value: setup,
    title: util.length ? `${doubles ? "Support" : "Set up"} — ${util.map(m => m.n).join(" / ")}` : (doubles ? "Support / Protect" : "Set up / debuff"),
    detail: setupReason.join("; "),
  });

  // SWITCH — compared against staying in. A switch only wins when the teammate's matchup is
  // clearly better than the current one (net of the hit it takes coming in), and never when the
  // current matchup is already favorable. Hypothetical type suggestions (no team entered) are only
  // offered when the current matchup is actually bad.
  const predicted = [...mu.thr.known, ...mu.thr.stab].sort((a, b) => b.mult - a.mult)[0]; // what they will probably click
  const SWITCH_MARGIN = 2.5;
  const switches = bench.map(b => {
    const m2 = matchup(b, foe);
    const incoming = predicted ? evalMove(predicted.move, foe, b, m2.fld) : { mult: 1 };
    const entry = entryCost(b, foe);
    // quality: how good the switch-in is on its own (matchup, the hit it takes coming in, hazards)
    const quality = m2.score - 0.5 * lo(incoming.mult) - entry.v;
    const gain = quality - mu.score - fx.pursuit;
    return { c: b, mu: m2, incoming: incoming.mult, entry, quality, gain, value: gain - SWITCH_MARGIN };
  }).sort((a, b) => b.value - a.value);
  const stayBest = Math.max(...opts.map(o => o.value));
  const losing = mu.verdict === "bad" || (T >= 2 && O < 2);
  if (fx.trapped) {
    opts.push({ kind: "switch", value: -9, trapped: true, title: `Can't switch — trapped (${fx.trapped})`, detail: "Ghost types and pivot moves (U-turn, Volt Switch…) are the only way out" });
  } else if (switches.length) {
    const s = switches[0];
    const allowed = s.c.hypo ? losing : mu.verdict !== "good";
    let value = stayBest + s.value;
    if (!allowed) value = Math.min(value, stayBest - 0.1);
    const pivot = me.moves.find(m => PIVOT_MOVES.has(m.k));
    const r = [];
    if (predicted) r.push(`takes ${fmtX(s.incoming)} from their likely ${predicted.move.n || typeName(predicted.type)}`);
    if (s.mu.atk.rows[0]) r.push(`hits back ${fmtX(s.mu.O)}`);
    if (s.mu.spd.known) r.push(s.mu.spd.v > 0 ? "and outspeeds" : s.mu.spd.v < 0 ? "but is slower" : "speed close");
    if (s.entry.why.length) r.push(s.entry.why.join(", "));
    if (fx.pursuit) r.push("Pursuit punishes switching");
    if (!allowed || s.value < 0) r.push(s.c.hypo ? "(only worth it if you're losing)" : "(not clearly better than staying in)");
    opts.push({
      kind: "switch", value, target: s.c,
      title: `Switch → ${s.c.name}${pivot ? ` (or ${pivot.n} out)` : ""}`,
      detail: r.join(", "),
    });
  } else {
    opts.push({ kind: "switch", value: -9, title: "Switch", detail: "Add your team to get switch-in suggestions" });
  }

  opts.sort((a, b) => b.value - a.value);
  return { options: opts, best: opts[0], mu, switches };
}

/** Defensive profile of a combatant: groups attacking types by multiplier. */
export function defensiveProfile(c, attacker = null) {
  const groups = {};
  for (const t of TYPES) {
    const h = hit(t, attacker || { ability: null }, c);
    (groups[h.mult] ||= []).push({ t, ...h });
  }
  return groups;
}

/** Team-wide defensive summary: for each attacking type count weak / resist / immune. */
export function teamDefense(team) {
  return TYPES.map(t => {
    let weak = 0, resist = 0, immune = 0;
    for (const c of team) {
      const m = hit(t, { ability: null }, c).mult;
      if (m === 0) immune++; else if (m > 1) weak++; else if (m < 1) resist++;
    }
    return { t, weak, resist, immune };
  });
}

/** Doubles: recommendation for one of my actives against both foes. */
export function recommendDoubles(me, foes, partner, bench) {
  const per = foes.map(f => ({ foe: f, r: recommend(me, f, bench, true) }));
  // Attack: best target
  let attack = null;
  for (const { foe, r } of per) {
    const o = r.options.find(o => o.kind === "attack");
    if (!attack || o.value > attack.value) attack = { ...o, target: foe, row: r.mu.atk.rows[0] };
  }
  if (attack?.row) attack.title = `Attack ${attack.target.name}${attack.row.move.n ? ` — ${attack.row.move.n}` : ""}`;
  // Spread-move notes
  const notes = [];
  for (const m of me.moves.filter(m => m.c !== "X")) {
    if (SPREAD_ALL.has(m.k) && partner) {
      const h = hit(m.t, me, partner, m);
      notes.push(h.mult === 0 ? { ok: true, text: `${m.n} is safe — ${partner.name} is immune` }
        : { ok: false, text: `${m.n} also hits your ${partner.name} (${fmtX(h.mult)})` });
    } else if (SPREAD_FOES.has(m.k) && foes.length > 1) {
      notes.push({ ok: true, text: `${m.n} hits both foes (${foes.map(f => fmtX(hit(m.t, me, f, m).mult)).join(" / ")}, 0.75× power each)` });
    }
  }
  // Support / Protect: judged against the worst foe
  const sups = per.map(p => p.r.options.find(o => o.kind === "setup"));
  const support = { ...sups.reduce((a, b) => (b.value < a.value ? b : a)) };
  const T = Math.max(...per.map(p => p.r.mu.T));
  const slower = per.some(p => p.r.mu.spd.v < 0 && p.r.mu.T >= 2);
  const protect = me.moves.find(m => PROTECT_MOVES.has(m.k));
  if (protect && T >= 2 && slower) {
    support.value = Math.max(support.value, 0.25);
    support.title = `${protect.n} (scout / stall a turn)`;
    support.detail = "a faster foe threatens you super-effectively; your partner can act while you're safe";
  }
  // Switch: average over both foes
  const sw = new Map();
  for (const p of per) for (const s of p.r.switches) {
    const e = sw.get(s.c.idx) || { c: s.c, v: 0, n: 0 };
    e.v += s.value; e.n++; sw.set(s.c.idx, e);
  }
  const switches = [...sw.values()].map(e => ({ c: e.c, value: e.v / e.n })).sort((a, b) => b.value - a.value);
  const stayBest = Math.max(attack?.value ?? -9, support.value);
  const avgScore = per.reduce((t, p) => t + p.r.mu.score, 0) / per.length;
  const swOpt = switches.length
    ? { kind: "switch", value: avgScore >= 1.5 ? Math.min(stayBest - 0.1, stayBest + switches[0].value) : stayBest + switches[0].value,
        target: switches[0].c, title: `Switch → ${switches[0].c.name}`, detail: "clearly better against both foes than staying in" }
    : { kind: "switch", value: -9, title: "Switch", detail: "Add your team to get switch-in suggestions" };
  const options = [attack, support, swOpt].filter(Boolean).sort((a, b) => b.value - a.value);
  const score = per.reduce((s, p) => s + p.r.mu.score, 0) / per.length;
  const threatened = per.filter(p => p.r.mu.T >= 2).map(p => p.foe.name);
  return { options, best: options[0], per, notes, threatened, score, switches,
    verdict: score >= 1.5 ? "good" : score <= -1.5 ? "bad" : "even" };
}

/** Hypothetical single-type switch-ins, used when no team is entered (or everyone has fainted). */
export function typeCandidates() {
  return TYPES.map(t => ({
    spec: null, p: null, types: [t], name: `a ${typeName(t)}-type`, tera: null, ability: null,
    abilities: [], stats: null, moves: [], cv: {}, idx: null, hypo: true, hypoType: t,
  }));
}

/**
 * Quick-glance decision: should `me` stay in against `foe`?
 * answer: "yes" (stay), "no" (switch out), "risky" (bad matchup but nothing better to switch to).
 */
export function decide(me, foe, bench) {
  const hypothetical = bench.length === 0;
  const rec = recommend(me, foe, hypothetical ? typeCandidates() : bench);
  const mu = rec.mu;
  let answer;
  if (rec.best.kind === "switch") answer = "no";
  else if (mu.verdict === "bad" || (mu.T >= 2 && mu.O < 2)) answer = "risky";
  else answer = "yes";
  return { ...rec, answer, hypothetical, trapped: mu.fx.trapped };
}
