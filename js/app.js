import { TYPES, TYPE_COLOR, TYPE_ABBR, CHART, DB, loadData, search, spriteUrl, typeName, typeEff, squash } from "./data.js";
import * as E from "./engine.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ====================== state ======================
const KEY = "matchup-state-v1";
const blank = () => ({
  tab: "battle", format: "singles", my: [], foe: [],
  act: { my: [null, null], foe: [null, null] },
  quick: { my: [null, null], foe: [null, null] },
  focus: { my: 0, foe: 0 },
  chartDef: [], chartAtk: null,
});
let S = loadState();
function loadState() {
  try { return { ...blank(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return blank(); }
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

const slots = () => (S.format === "doubles" ? [0, 1] : [0]);
const SLOT = ["A", "B"];
const newMember = (p, side) => ({ dex: p.id, tera: null, teraOn: false, ability: side === "my" ? p.a[0] ?? null : null, moves: [], fainted: false });

function activeSpec(side, k) {
  const i = S.act[side][k];
  if (i != null && S[side][i]) return S[side][i];
  return S.quick[side][k];
}
function setActiveIdx(side, k, i) {
  S.act[side][k] = i; S.quick[side][k] = null;
  const o = 1 - k;
  if (S.act[side][o] === i) S.act[side][o] = null;
}
function setQuick(side, k, spec) { S.act[side][k] = null; S.quick[side][k] = spec; }
function removeMember(side, i) {
  S[side].splice(i, 1);
  S.act[side] = S.act[side].map(a => (a === i ? null : a != null && a > i ? a - 1 : a));
}
function resolved(side, k) {
  const c = E.resolve(activeSpec(side, k));
  if (c) c.idx = S.act[side][k];
  return c;
}
function teamResolved(side) {
  return S[side].map((m, i) => { const c = E.resolve(m); if (c) c.idx = i; return c; });
}

function pickPokemon(side, p) {
  const k = S.focus[side];
  const list = S[side];
  let i = list.findIndex(m => m.dex === p.id);
  if (i < 0 && side === "foe" && list.length < 6) { list.push(newMember(p, side)); i = list.length - 1; }
  if (i >= 0) setActiveIdx(side, k, i); else setQuick(side, k, newMember(p, side));
}
function toggleType(side, t) {
  const k = S.focus[side];
  const cur = activeSpec(side, k);
  let types = cur && !cur.dex && cur.types ? [...cur.types] : [];
  if (types.includes(t)) types = types.filter(x => x !== t);
  else if (types.length < 2) types.push(t);
  else types = [types[0], t];
  setQuick(side, k, types.length ? { types, tera: null, teraOn: false, moves: [], ability: null } : null);
}

// ====================== small renderers ======================
const typeBadge = (t, cls = "") => `<span class="tb ${cls}" style="--c:${TYPE_COLOR[t]}">${esc(typeName(t))}</span>`;
const typeBadges = ts => ts.map(t => typeBadge(t)).join("");
const sprite = (id, cls = "spr") => id ? `<img class="${cls}" src="${spriteUrl(id)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : `<span class="${cls} nospr"></span>`;
const fmtX = E.fmtX;
function effClass(m) { return m === 0 ? "x0" : m >= 4 ? "x4" : m >= 2 ? "x2" : m > 1 ? "x15" : m === 1 ? "x1" : m >= .5 ? "xh" : "xq"; }
// perspective: "off" = my damage (high is good), "def" = damage to me (high is bad)
const eff = (m, persp = "off") => `<span class="eff ${effClass(m)} ${persp}">${fmtX(m)}</span>`;
// Dual-type breakdown: "2×·½×" under the badge, full explanation on hover.
const partsTxt = h => h.parts && h.parts.length === 2
  ? `<span class="parts" title="${esc(h.parts.map(p => `${typeName(h.type)} → ${typeName(p.d)}: ${fmtX(p.m)}`).join("  ×  "))} = ${fmtX(h.base)}${h.note ? ` (then ${h.note} → ${fmtX(h.mult)})` : ""}">${h.parts.map(p => fmtX(p.m)).join("·")}</span>` : "";
const effH = (h, persp) => `<span class="effw">${eff(h.mult, persp)}${partsTxt(h)}</span>`;
const maybeTxt = x => x.ignores ? `⚠ ${esc(x.ability)} ignores ${esc(x.ignores)}: ${fmtX(x.mult)}` : `⚠ ${esc(x.ability)}: ${fmtX(x.mult)}`;
const dmgTxt = d => (d ? `<span class="dmg ${d[0] >= 100 ? "ko" : d[1] >= 100 ? "maybe" : ""}" title="Rough damage estimate (see Guide)">${d[0]}–${d[1]}%</span>` : "");
const STAT_N = ["HP", "Atk", "Def", "SpA", "SpD", "Spe"];
const statLine = b => b ? `<div class="stats">${b.map((v, i) => `<span class="${i === 5 ? "spe" : ""}"><i>${STAT_N[i]}</i>${v}</span>`).join("")}<span class="bst"><i>BST</i>${b.reduce((a, c) => a + c, 0)}</span></div>` : "";
const moveChip = (m, extra = "") => `<span class="mv" style="--c:${TYPE_COLOR[m.t]}" title="${esc(typeName(m.t))} · ${m.c === "P" ? "Physical" : m.c === "S" ? "Special" : "Status"}${m.p ? ` · ${m.p} BP` : ""}">${esc(m.n)}${m.p ? `<small>${m.p}</small>` : ""}${extra}</span>`;
const scoreColor = s => `hsl(${Math.round(Math.max(-6, Math.min(6, s)) * 10 + 60)} 70% 42%)`;
const VERDICT = { good: "Favorable", even: "Even", bad: "Poor" };
const ACTION = { attack: "Attack", setup: "Set up", switch: "Switch" };

// ====================== battle tab ======================
function renderBattle() {
  for (const side of ["my", "foe"]) {
    // slot tabs
    $(`[data-slots="${side}"]`).innerHTML = S.format === "doubles"
      ? slots().map(k => `<button data-act="focus" data-side="${side}" data-k="${k}" class="${S.focus[side] === k ? "on" : ""}">Slot ${SLOT[k]}</button>`).join("")
      : "";
    // team strip
    const list = S[side];
    const activeIdx = slots().map(k => S.act[side][k]);
    let strip = list.map((m, i) => {
      const p = DB.byId.get(m.dex);
      const slot = activeIdx.indexOf(i);
      return `<div class="mini ${slot >= 0 ? "on" : ""} ${m.fainted ? "ko" : ""}" data-act="set-active" data-side="${side}" data-i="${i}" title="${esc(p ? p.n : "?")} — key ${side === "foe" ? "Shift+" : ""}${i + 1}. Right-click to mark fainted.">
        ${sprite(m.dex, "mspr")}<span class="kbd">${i + 1}</span>${slot >= 0 && S.format === "doubles" ? `<span class="slotb">${SLOT[slot]}</span>` : ""}
        <button class="ko-btn" data-act="toggle-ko" data-side="${side}" data-i="${i}" title="Mark fainted">${m.fainted ? "↺" : "✕"}</button></div>`;
    }).join("");
    if (!list.length) strip = `<span class="hint small">${side === "my" ? `No team yet — <a href="#team" data-act="tab" data-tab="team">add your team</a> or just pick below.` : "Opponents you pick are remembered here (up to 6)."}</span>`;
    $(`[data-strip="${side}"]`).innerHTML = strip;

    // type picker reflects focused active
    const cur = E.resolve(activeSpec(side, S.focus[side]));
    const curTypes = cur ? cur.types : [];
    $(`[data-types="${side}"]`).innerHTML = TYPES.map(t =>
      `<button class="tchip ${curTypes.includes(t) ? "on" : ""}" style="--c:${TYPE_COLOR[t]}" data-act="type" data-side="${side}" data-t="${t}" title="${typeName(t)}">${TYPE_ABBR[t]}</button>`).join("");

    // active cards
    $(`[data-cards="${side}"]`).innerHTML = slots().map(k => activeCard(side, k)).join("");
  }
  renderResults();
  renderSideChart();
}

function activeCard(side, k) {
  const spec = activeSpec(side, k);
  const c = E.resolve(spec);
  const focused = S.focus[side] === k;
  const lbl = S.format === "doubles" ? `<span class="slotlbl">${SLOT[k]}</span>` : "";
  if (!c) return `<div class="card empty ${focused ? "focused" : ""}" data-act="focus" data-side="${side}" data-k="${k}">${lbl}<span>Search a Pokémon, or tap up to 2 types above</span></div>`;
  const inTeam = S.act[side][k] != null;
  const teraOpts = ["", ...TYPES, "stellar"].map(t => `<option value="${t}" ${c.tera === t || (!c.tera && !t) ? "selected" : ""}>${t ? typeName(t) : "—"}</option>`).join("");
  const planned = spec.tera && !spec.teraOn ? `<button class="small" data-act="tera-on" data-side="${side}" data-k="${k}">Terastallize → ${typeName(spec.tera)}</button>` : "";
  const abil = c.abilities.length ? `<div class="abil">${c.abilities.map(a => `<button class="ab ${spec.ability === a ? "on" : ""} ${E.TYPE_ABILITIES.has(a) ? "warn" : ""}" data-act="ability" data-side="${side}" data-k="${k}" data-ab="${esc(a)}" title="${E.TYPE_ABILITIES.has(a) ? "Changes type matchups. " : ""}Click to mark as ${side === "foe" ? "revealed" : "yours"}">${esc(a)}${a === c.p?.ha ? " <i>(H)</i>" : ""}</button>`).join("")}</div>` : "";
  const moves = `<div class="moves-line">${c.moves.map((m, j) => moveChip(m, `<button class="rm" data-act="rm-move" data-side="${side}" data-k="${k}" data-j="${j}" title="Remove">×</button>`)).join("")}
    ${c.moves.length < 4 ? `<input class="ac mini-in" data-ac="move" data-role="active-move" data-side="${side}" data-k="${k}" placeholder="${side === "foe" ? "+ move they used" : "+ move"}" autocomplete="off" spellcheck="false">` : ""}</div>`;
  const addBtn = side === "my" && !inTeam && c.p && S.my.length < 6 ? `<button class="small" data-act="add-to-team" data-k="${k}">+ Add to team</button>` : "";
  return `<div class="card ${focused ? "focused" : ""} ${spec.fainted ? "ko" : ""}" data-act="focus" data-side="${side}" data-k="${k}">
    <div class="card-top">${sprite(c.p?.id)}
      <div class="card-main"><div class="nm">${lbl}${esc(c.name)}</div>
        <div class="types">${typeBadges(c.types)}${c.tera ? `<span class="tera-on">Tera ${typeBadge(c.tera)}</span>` : ""}</div>
        ${statLine(c.stats)}
      </div>
      <button class="x" data-act="clear-active" data-side="${side}" data-k="${k}" title="Clear">×</button>
    </div>
    <div class="card-row"><label>Tera <select data-act="tera" data-side="${side}" data-k="${k}">${teraOpts}</select></label>${planned}${addBtn}</div>
    ${abil}${moves}
  </div>`;
}

function renderResults() {
  const el = $("#results");
  const mine = slots().map(k => resolved("my", k));
  const foes = slots().map(k => resolved("foe", k));
  let html = "";
  if (S.format === "doubles") html = doublesResults(mine, foes);
  else html = singlesResults(mine[0], foes[0]);
  html += previewMatrix();
  el.innerHTML = html;
}

function benchFor(excludeIdx) {
  return teamResolved("my").filter((c, i) => c && !S.my[i].fainted && !excludeIdx.includes(i));
}

function optionBars(options) {
  return `<div class="opts">${options.map((o, i) => {
    const w = Math.max(4, Math.min(100, (o.value + 6) / 12 * 100));
    return `<div class="opt ${o.kind} ${i === 0 ? "best" : ""}" ${o.target?.idx != null ? `data-act="set-active" data-side="my" data-i="${o.target.idx}" title="Click to make this your active Pokémon"` : ""}>
      <div class="opt-h"><b>${esc(o.title)}</b><span class="val">${o.value.toFixed(1)}</span></div>
      <div class="bar"><span style="width:${w}%"></span></div>
      <div class="opt-d">${esc(o.detail)}</div></div>`;
  }).join("")}</div>`;
}

function banner(rec, verdict, small = false) {
  const b = rec.best;
  const action = b.kind === "setup" && S.format === "doubles" ? "Support" : ACTION[b.kind];
  const sub = b.kind === "attack" ? b.title.replace(/^Attack( — )?/, "") : b.kind === "switch" ? b.title.replace(/^Switch → /, "→ ") : b.title.replace(/^(Set up|Support)( \/ debuff| \/ Protect)?( — )?/, "");
  return `<div class="banner ${verdict} ${small ? "small" : ""}">
    <div class="verdict"><span class="pill ${verdict}">${VERDICT[verdict]}</span><span class="score" title="Matchup score">${rec.mu ? rec.mu.score.toFixed(1) : rec.score.toFixed(1)}</span></div>
    <div class="action"><span class="act ${b.kind}">${action}</span><span class="act-sub">${esc(sub)}</span></div>
    <div class="why">${esc(b.detail)}</div>
  </div>`;
}

function attacksTable(rows, known, me, foe) {
  if (!rows.length) return `<p class="hint">No damaging moves.</p>`;
  return `<table class="mvt">${rows.map(r => `<tr>
    <td>${r.move.n ? esc(r.move.n) : ""}${r.move.generic ? "" : `<small class="mp">${r.move.p || "—"}${r.move.c === "P" ? " phys" : r.move.c === "S" ? " spec" : ""}</small>`}</td>
    <td>${typeBadge(r.type, "sm")}</td><td>${effH(r, "off")}${r.stab > 1 ? `<span class="stab">STAB</span>` : ""}</td>
    <td>${dmgTxt(r.dmg)}</td>
    <td class="notes">${r.note ? `<span class="abn">${esc(r.note)}</span>` : ""}${r.maybe.map(x => `<span class="abn warn" title="If they have ${esc(x.ability)}">${maybeTxt(x)}</span>`).join("")}</td></tr>`).join("")}</table>
    ${known ? "" : `<p class="hint small">No moves entered — showing ${esc(me.name)}'s strongest learnable STAB moves. Add real moves in Teams for exact advice.</p>`}`;
}

function threatsTable(thr, foe) {
  const row = (r, cls = "") => `<tr class="${cls}"><td>${esc(r.move.n)}</td><td>${typeBadge(r.type, "sm")}</td><td>${effH(r, "def")}${r.stab > 1 ? `<span class="stab">STAB</span>` : ""}</td><td>${dmgTxt(r.dmg)}</td>
    <td class="notes">${r.note ? `<span class="abn">${esc(r.note)}</span>` : ""}${r.maybe.map(x => `<span class="abn warn">${maybeTxt(x)}</span>`).join("")}</td></tr>`;
  const covHi = thr.cov.filter(r => r.mult >= 2);
  const covRest = thr.cov.filter(r => r.mult < 2);
  return `<table class="mvt">
    ${thr.known.length ? `<tr class="grp"><td colspan="5">Seen</td></tr>${thr.known.map(r => row(r)).join("")}` : ""}
    <tr class="grp"><td colspan="5">STAB (likely)</td></tr>${thr.stab.map(r => row(r)).join("")}
    ${covHi.length ? `<tr class="grp"><td colspan="5">Possible coverage that hits you hard</td></tr>${covHi.map(r => row(r, "cov")).join("")}` : ""}
  </table>${covRest.length ? `<details class="more"><summary>${covRest.length} other possible coverage types</summary><div class="tbrow">${covRest.map(r => `<span title="${esc(r.move.n)}">${typeBadge(r.type, "sm")}${eff(r.mult, "def")}</span>`).join("")}</div></details>` : ""}`;
}

// ---------- plain-English panels ----------
const PLAIN = m => m === 0 ? "No effect" : m >= 4 ? "4× damage" : m === 2 ? "Double damage" : m > 1 ? `More damage (${fmtX(m)})`
  : m === 1 ? "Normal damage" : m === .5 ? "Half damage" : m === .25 ? "Quarter damage" : m > .5 ? `Less damage (${fmtX(m)})` : `Tiny damage (${fmtX(m)})`;
const plainWord = m => m === 0 ? "no damage" : m >= 4 ? "4× damage" : m === 2 ? "double damage" : m > 1 ? `${fmtX(m)} damage`
  : m === 1 ? "normal damage" : m === .5 ? "half damage" : m === .25 ? "a quarter of the damage" : `${fmtX(m)} damage`;
const tn = typeName;

/** Short reason for the dual-type / ability cases a beginner wouldn't expect. */
function whyEff(h) {
  if (h.note && h.mult !== h.base) return `${h.note} ability`;
  const p = h.parts || [];
  if (h.base === 0) { const z = p.find(x => x.m === 0); return z ? `${tn(z.d)} is immune to ${tn(h.type)}` : ""; }
  if (p.length < 2) return "";
  const [a, b] = p;
  if (a.m > 1 && b.m > 1) return `strong vs both ${tn(a.d)} and ${tn(b.d)}`;
  if (a.m < 1 && b.m < 1) return `resisted by both ${tn(a.d)} and ${tn(b.d)}`;
  if (h.base === 1 && a.m !== 1) { const s = p.find(x => x.m > 1), w = p.find(x => x.m < 1); return `strong vs ${tn(s.d)} but resisted by ${tn(w.d)} — cancels out`; }
  return "";
}

const ADVICE = {
  off: m => m >= 2 ? "use these" : m === 0 ? "won't work at all" : m < 1 ? "avoid these" : "",
  def: m => m >= 4 ? "very dangerous" : m >= 2 ? "dangerous" : m === 0 ? "completely safe" : m < 1 ? "safe" : "",
};

/** Groups every attacking type by multiplier against c, with marks (your moves / their moves). */
function plainGroups(c, persp, marks, atkFor = null) {
  const groups = new Map();
  const cancel = [];
  for (const t of TYPES) {
    const h = E.hit(t, atkFor || { ability: null }, c);
    if (h.mult === 1) { const w = whyEff(h); if (w) cancel.push({ t, h, w }); continue; }
    if (!groups.has(h.mult)) groups.set(h.mult, []);
    groups.get(h.mult).push({ t, h, w: whyEff(h) });
  }
  const mk = t => (marks.get(t) || []).map(x => `<span class="mk ${x.cls}">${esc(x.text)}</span>`).join("");
  const item = x => `<span class="pi">${typeBadge(x.t, "sm")}${x.w ? `<small>${esc(x.w)}</small>` : ""}${mk(x.t)}</span>`;
  let html = [...groups.keys()].sort((a, b) => b - a).map(m => {
    const adv = ADVICE[persp](m);
    return `<div class="pl ${persp} ${effClass(m)}"><div class="pl-h">${eff(m, persp)}<b>${PLAIN(m)}</b>${adv ? `<span class="adv">— ${adv}</span>` : ""}</div>
      <div class="pl-t">${groups.get(m).map(item).join("")}</div></div>`;
  }).join("");
  if (cancel.length) html += `<div class="pl ${persp} x1"><div class="pl-h">${eff(1, persp)}<b>Normal damage (two types cancel out)</b></div><div class="pl-t">${cancel.map(item).join("")}</div></div>`;
  html += `<p class="hint small">Every type not listed does normal damage.</p>`;
  return html;
}

function addMark(map, t, text, cls) {
  if (!map.has(t)) map.set(t, []);
  if (!map.get(t).some(x => x.text === text)) map.get(t).push({ text, cls });
}

/** "How to hit X" — offense view against foe, marking the attacks my active Pokémon actually has. */
function plainHit(foe, attackers) {
  const marks = new Map();
  for (const a of attackers) {
    const { list, known } = E.attackMoves(a);
    for (const m of list) addMark(marks, m.t, known ? `your ${m.n}` : `your ${tn(m.t)} type`, "you");
  }
  const dts = E.defTypes(foe);
  let lead = "";
  if (attackers.length) {
    const rows = attackers.flatMap(a => E.rankAttacks(a, foe).rows);
    const best = rows.sort((x, y) => y.mult - x.mult)[0];
    lead = !best ? "" : best.mult >= 2
      ? `<p class="lead good">✔ You can hit ${esc(foe.name)} for <b>${plainWord(best.mult)}</b> with ${esc(best.move.n || `${tn(best.type)} moves`)}.</p>`
      : best.mult === 1
        ? `<p class="lead even">– Your best attack (${esc(best.move.n || tn(best.type))}) only does <b>normal damage</b> to ${esc(foe.name)}.</p>`
        : `<p class="lead bad">✘ None of your attacks hurt ${esc(foe.name)} much — your best does <b>${plainWord(best.mult)}</b>.</p>`;
  }
  const dual = dts.length === 2 ? `<p class="hint small">${esc(foe.name)} has two types (${tn(dts[0])} + ${tn(dts[1])}), so each attack is checked against both and the results multiply.</p>` : "";
  return `<div class="panel plain"><h3>How to hit ${esc(foe.name)}</h3>${lead}${dual}${plainGroups(foe, "off", marks, attackers[0])}${maybeLine(foe)}</div>`;
}

/** "What hurts X" — defense view for my Pokémon, marking what the opponent(s) use or might use. */
function plainTakes(me, foes) {
  const marks = new Map();
  const lead = [];
  for (const f of foes) {
    for (const t of E.stabTypes(f)) addMark(marks, t, `${f.name}'s type`, "them");
    for (const m of f.moves.filter(m => m.c !== "X")) addMark(marks, m.t, `${f.name} used ${m.n}`, "them");
    const thr = E.threats(f, me);
    for (const r of thr.cov) if (r.mult >= 2) addMark(marks, r.type, `${f.name} may have ${r.move.n}`, "maybe");
    const top = [...thr.known, ...thr.stab].sort((a, b) => b.mult - a.mult)[0];
    if (top) lead.push(top.mult >= 2
      ? `<p class="lead bad">✘ ${esc(f.name)}'s ${tn(top.type)} attacks do <b>${plainWord(top.mult)}</b> to ${esc(me.name)}.</p>`
      : top.mult === 1 ? `<p class="lead even">– ${esc(f.name)}'s own-type attacks do <b>normal damage</b> to ${esc(me.name)}.</p>`
        : `<p class="lead good">✔ ${esc(f.name)}'s own-type attacks only do <b>${plainWord(top.mult)}</b> to ${esc(me.name)}.</p>`);
    const cov = thr.cov.filter(r => r.mult >= 2 && r.mult > (top?.mult ?? 0));
    if (cov.length) lead.push(`<p class="lead warn">⚠ But ${esc(f.name)} might carry ${cov.slice(0, 2).map(r => `${esc(r.move.n)} (${tn(r.type)}, ${plainWord(r.mult)})`).join(" or ")}.</p>`);
  }
  const dts = E.defTypes(me);
  const dual = dts.length === 2 ? `<p class="hint small">${esc(me.name)} has two types (${tn(dts[0])} + ${tn(dts[1])}): a type that's strong against both does 4×, one each way cancels out.</p>` : "";
  return `<div class="panel plain"><h3>What hurts ${esc(me.name)}</h3>${lead.join("")}${dual}${plainGroups(me, "def", marks, foes[0])}${maybeLine(me)}</div>`;
}

function maybeLine(c) {
  const maybe = TYPES.map(t => ({ t, h: E.hit(t, { ability: null }, c) })).filter(x => x.h.maybe.length);
  return maybe.length ? `<div class="maybe">${maybe.map(x => x.h.maybe.map(m => `<span class="abn warn">⚠ If it has ${esc(m.ability)}: ${tn(x.t)} does ${plainWord(m.mult)}</span>`).join("")).join("")}</div>` : "";
}

/** "Stay or switch?" — the recommendation spelled out in sentences. */
function plainDecision(me, foe, rec) {
  const mu = rec.mu, b = rec.best;
  const best = mu.atk.rows[0];
  const thrTop = [...mu.thr.known, ...mu.thr.stab].sort((a, c) => c.mult - a.mult)[0];
  const lines = [];
  if (best) lines.push(`<li><b>Your best hit:</b> ${esc(best.move.n || `${tn(best.type)} moves`)} (${tn(best.type)}) does <b>${plainWord(best.mult)}</b> to ${esc(foe.name)}${best.dmg ? ` — roughly ${best.dmg[0]}–${best.dmg[1]}% of its HP` : ""}.</li>`);
  if (thrTop) lines.push(`<li><b>Their best hit:</b> ${tn(thrTop.type)} attacks${thrTop.move.n && !thrTop.move.generic ? ` like ${esc(thrTop.move.n)}` : ""} do <b>${plainWord(thrTop.mult)}</b> to ${esc(me.name)}${thrTop.dmg ? ` — roughly ${thrTop.dmg[0]}–${thrTop.dmg[1]}% of your HP` : ""}.</li>`);
  const cov = mu.thr.cov.filter(r => r.mult >= 2 && r.mult > (thrTop?.mult ?? 0));
  if (cov.length) lines.push(`<li><b>Watch out:</b> it might also have ${esc(cov[0].move.n)} (${tn(cov[0].type)}), which would do ${plainWord(cov[0].mult)}.</li>`);
  if (mu.spd.known) lines.push(`<li><b>Speed:</b> ${mu.spd.v > 0 ? "you are probably faster, so you hit first" : mu.spd.v < 0 ? "they are probably faster, so they hit first" : "speeds are close — could go either way"}.</li>`);
  let verdict;
  if (b.kind === "switch") {
    const s = rec.switches[0];
    verdict = `<b>Switch to ${esc(s.c.name)}.</b> ${esc(me.name)} is at a disadvantage here. ${esc(s.c.name)} takes ${plainWord(s.incoming)} from their ${thrTop ? tn(thrTop.type) : "likely"} attack and hits back for ${plainWord(s.mu.O)}.`;
  } else if (b.kind === "attack") {
    verdict = `<b>Stay in and attack${best?.move.n ? ` with ${esc(best.move.n)}` : ""}.</b> ${mu.O >= 2 ? "You hit them super effectively." : "You don't have a big advantage, but nothing on your team is clearly better."}${mu.T >= 2 ? " They can hit you hard too, so this is a race." : ""}`;
  } else {
    verdict = `<b>Stay in — a safe turn to set up.</b> Their own-type attacks barely hurt ${esc(me.name)}, so use a boosting, status or hazard move${b.title.includes("—") ? ` (${esc(b.title.split("— ")[1])})` : ""}.`;
  }
  const alt = rec.options[1];
  const altLine = alt && alt.value > -9 && b.value - alt.value < 0.75 ? `<p class="hint">Close second: ${esc(alt.title)}.</p>` : "";
  return `<div class="panel plain decision ${b.kind}"><h3>Stay or switch?</h3><p class="verdict-line">➜ ${verdict}</p><ul>${lines.join("")}</ul>${altLine}</div>`;
}

function switchList(switches, foe) {
  if (!switches.length) return `<p class="hint">Add your team (Teams tab) to see switch-ins. Fainted Pokémon are skipped.</p>`;
  return `<div class="swl">${switches.map(s => `<div class="sw" data-act="set-active" data-side="my" data-i="${s.c.idx}" title="Click when you switch to it">
      ${sprite(s.c.p?.id, "mspr")}<div class="sw-n"><b>${esc(s.c.name)}</b><div>${typeBadges(s.c.types)}</div></div>
      <div class="sw-e"><span title="Damage it takes from their likely move">takes ${eff(s.incoming ?? s.mu.T, "def")}</span><span title="Its best hit on them">hits ${eff(s.mu.O, "off")}</span>
      ${s.mu.spd.known ? `<span class="spd ${s.mu.spd.v > 0 ? "fast" : s.mu.spd.v < 0 ? "slow" : ""}">${s.mu.spd.v > 0 ? "faster" : s.mu.spd.v < 0 ? "slower" : "≈ speed"}</span>` : ""}</div>
      <span class="sw-v" style="background:${scoreColor(s.value)}">${s.value.toFixed(1)}</span></div>`).join("")}</div>`;
}

function singlesResults(me, foe) {
  if (!foe && !me) return `<div class="empty-results"><p>Pick the <b>opponent</b> (press <kbd>/</kbd>) and <b>your</b> Pokémon (press <kbd>1</kbd>–<kbd>6</kbd> or <kbd>M</kbd>).</p><p class="hint">Don't know the species? Tap its type(s) in the colored grid.</p></div>`;
  if (foe && !me) {
    // just the opponent: who on my team answers it best?
    const bench = benchFor([]).map(c => ({ c, mu: E.matchup(c, foe), value: 0 }));
    bench.forEach(b => (b.value = b.mu.score));
    bench.sort((a, b) => b.value - a.value);
    return `<div class="grid2">
      ${plainHit(foe, [])}
      <div class="panel"><h3>Best answers from your team</h3>${switchList(bench, foe)}</div>
    </div>`;
  }
  if (me && !foe) return `<div class="grid2">${plainTakes(me, [])}<div class="panel"><p class="hint">Now pick the opponent (press <kbd>/</kbd>).</p></div></div>`;

  const bench = benchFor([S.act.my[0]]);
  const rec = E.recommend(me, foe, bench);
  const mu = rec.mu;
  const cov = E.learnableCoverage(me, foe);
  return `${banner(rec, mu.verdict)}
    <div class="speed ${mu.spd.v > 0 ? "fast" : mu.spd.v < 0 ? "slow" : ""}">${esc(mu.spd.label)}${me.moves.some(m => m.pr > 0 && m.c !== "X") ? ` · you have priority: ${me.moves.filter(m => m.pr > 0 && m.c !== "X").map(m => esc(m.n)).join(", ")}` : ""}</div>
    ${optionBars(rec.options)}
    <div class="grid3">
      <div class="panel"><h3>Your attacks on ${esc(foe.name)}</h3>${attacksTable(mu.atk.rows, mu.atk.known, me, foe)}
        ${!mu.atk.known && cov.length ? `<div class="sugg"><b>${esc(me.name)} can learn:</b> ${cov.slice(0, 4).map(r => `${moveChip(r.move)} ${eff(r.mult)}`).join(" ")}</div>` : ""}</div>
      <div class="panel"><h3>${esc(foe.name)}'s threats to you</h3>${threatsTable(mu.thr, foe)}</div>
      <div class="panel"><h3>Switch-ins</h3>${switchList(rec.switches, foe)}</div>
    </div>
    ${plainDecision(me, foe, rec)}
    <div class="grid2">
      ${plainHit(foe, [me])}
      ${plainTakes(me, [foe])}
    </div>`;
}

function doublesResults(mine, foes) {
  const fs = foes.filter(Boolean);
  const ms = mine.filter(Boolean);
  if (!fs.length || !ms.length) {
    return `<div class="empty-results"><p>Doubles: pick both opponents (Slot A / B) and your two active Pokémon.</p></div>
      ${fs.length ? `<div class="grid2">${fs.map(f => plainHit(f, ms)).join("")}</div>` : ""}`;
  }
  const activeIdx = slots().map(k => S.act.my[k]).filter(i => i != null);
  const bench = benchFor(activeIdx);
  const cards = mine.map((me, k) => {
    if (!me) return "";
    const partner = mine[1 - k];
    const rec = E.recommendDoubles(me, fs, partner, bench);
    const pairs = rec.per.map(({ foe, r }) => {
      const best = r.mu.atk.rows[0];
      const top = r.mu.thr.known[0] && r.mu.thr.known[0].mult >= r.mu.thr.stab[0]?.mult ? r.mu.thr.known[0] : r.mu.thr.stab[0];
      return `<tr><td>vs <b>${esc(foe.name)}</b></td>
        <td>you: ${best ? `${esc(best.move.n || typeName(best.type))} ${eff(best.mult, "off")} ${dmgTxt(best.dmg)}` : "—"}</td>
        <td>them: ${top ? `${esc(top.move.n)} ${eff(top.mult, "def")} ${dmgTxt(top.dmg)}` : "—"}</td>
        <td class="spd ${r.mu.spd.v > 0 ? "fast" : r.mu.spd.v < 0 ? "slow" : ""}">${r.mu.spd.v > 0 ? "faster" : r.mu.spd.v < 0 ? "slower" : r.mu.spd.known ? "≈" : ""}</td></tr>`;
    }).join("");
    return `<div class="dcard">
      <div class="dhead">${sprite(me.p?.id, "mspr")}<b>${SLOT[k]} · ${esc(me.name)}</b>${typeBadges(me.types)}</div>
      ${banner(rec, rec.verdict, true)}
      <table class="pairs">${pairs}</table>
      ${rec.notes.length ? `<div class="notes-list">${rec.notes.map(n => `<div class="${n.ok ? "ok" : "warn"}">${n.ok ? "✓" : "⚠"} ${esc(n.text)}</div>`).join("")}</div>` : ""}
      ${rec.threatened.length === 2 ? `<div class="notes-list"><div class="warn">⚠ Both foes hit ${esc(me.name)} super-effectively — expect to be focused.</div></div>` : ""}
      ${optionBars(rec.options)}
    </div>`;
  }).join("");
  return `<div class="grid2">${cards}</div>
    <div class="grid2">${fs.map(f => plainHit(f, ms)).join("")}${ms.map(m => plainTakes(m, fs)).join("")}</div>`;
}

function previewMatrix() {
  const my = teamResolved("my").filter(Boolean);
  const foe = teamResolved("foe").filter(Boolean);
  if (!my.length || !foe.length) return "";
  const cells = my.map(m => foe.map(f => E.matchup(m, f)));
  const avg = cells.map(r => r.reduce((s, x) => s + x.score, 0) / r.length);
  const order = my.map((m, i) => i).sort((a, b) => avg[b] - avg[a]);
  const bring = S.format === "doubles" ? order.slice(0, 4) : null;
  const lead = S.format === "doubles" ? order.slice(0, 2) : order.slice(0, 1);
  const answers = foe.map((f, j) => my.map((m, i) => [i, cells[i][j].score]).filter(([i]) => !S.my[my[i].idx].fainted).sort((a, b) => b[1] - a[1])[0]);
  return `<details class="panel preview" ${S.previewClosed ? "" : "open"} data-act="preview-toggle">
    <summary><h3>Team preview — your team × theirs</h3></summary>
    <p class="hint small">Each cell is the matchup score (green = good for you). ↑ = your best effectiveness on them, ↓ = their best STAB on you. Click a cell to load that matchup.</p>
    <div class="matrix-wrap"><table class="matrix">
      <tr><th></th>${foe.map(f => `<th class="${S.foe[f.idx].fainted ? "ko" : ""}" data-act="set-active" data-side="foe" data-i="${f.idx}">${sprite(f.p?.id, "mspr")}<div>${esc(f.name)}</div></th>`).join("")}<th>avg</th></tr>
      ${my.map((m, i) => `<tr class="${S.my[m.idx].fainted ? "ko" : ""}"><th data-act="set-active" data-side="my" data-i="${m.idx}">${sprite(m.p?.id, "mspr")}<div>${esc(m.name)}</div></th>
        ${cells[i].map((x, j) => `<td style="background:${scoreColor(x.score)}" data-act="load-pair" data-i="${m.idx}" data-j="${foe[j].idx}" title="${esc(m.name)} vs ${esc(foe[j].name)}: ${VERDICT[x.verdict]}">
          <b>${x.score.toFixed(1)}</b><small>↑${fmtX(x.O)} ↓${fmtX(x.T)}</small></td>`).join("")}
        <td class="avg">${avg[i].toFixed(1)}</td></tr>`).join("")}
      <tr class="answers"><th>Best answer</th>${answers.map(a => `<td>${a ? esc(my[a[0]].name) : "—"}</td>`).join("")}<td></td></tr>
    </table></div>
    <p class="lead-sugg">${S.format === "doubles"
      ? `Suggested bring-4: <b>${bring.map(i => esc(my[i].name)).join(", ")}</b> · lead with <b>${lead.map(i => esc(my[i].name)).join(" + ")}</b>`
      : `Best overall matchup (lead candidate): <b>${esc(my[lead[0]].name)}</b>`}</p>
  </details>`;
}


// ====================== side chart (battle tab) ======================
function renderSideChart() {
  const mine = slots().map(k => resolved("my", k)).filter(Boolean);
  const foes = slots().map(k => resolved("foe", k)).filter(Boolean);
  const myAtk = new Set(), foeAtk = new Set(), myDef = new Set(), foeDef = new Set();
  for (const m of mine) { E.attackMoves(m).list.forEach(x => myAtk.add(x.t)); E.defTypes(m).forEach(t => myDef.add(t)); }
  for (const f of foes) {
    E.stabTypes(f).forEach(t => foeAtk.add(t));
    f.moves.filter(m => m.c !== "X").forEach(m => foeAtk.add(m.t));
    E.defTypes(f).forEach(t => foeDef.add(t));
  }
  const any = mine.length + foes.length > 0;
  const me = resolved("my", S.focus.my) || mine[0], foe = resolved("foe", S.focus.foe) || foes[0];
  const word = m => m === 0 ? "no damage" : m === 2 ? "double damage" : m === .5 ? "half damage" : m === 4 ? "4× damage" : m === .25 ? "quarter damage" : `${fmtX(m)}`;
  const sym = m => m === 1 ? "" : m === .5 ? "½" : m === .25 ? "¼" : String(m);
  const cls = m => m === 0 ? "z" : m > 1 ? "s" : m < 1 ? "n" : "";
  let h = `<div class="sc-head"><h3>Type chart</h3>${any ? `<div class="sc-legend"><span class="lg you">your attacks → them</span><span class="lg them">their attacks → you</span></div>` : ""}</div>
    <table class="schart"><tr><th class="corner">ATK↓ DEF→</th>${TYPES.map(t => `<th class="${foeDef.has(t) ? "def-them" : ""} ${myDef.has(t) ? "def-you" : ""} ${any && !foeDef.has(t) && !myDef.has(t) ? "dim" : ""}" title="Defending: ${typeName(t)}"><span class="tb v" style="--c:${TYPE_COLOR[t]}">${TYPE_ABBR[t]}</span></th>`).join("")}
    ${foe ? `<th class="tot them-col" title="Against ${esc(foe.name)}'s full typing">→${esc(foe.name.split(" ")[0].slice(0, 7))}</th>` : ""}${me ? `<th class="tot you-col" title="Against ${esc(me.name)}'s full typing">→${esc(me.name.split(" ")[0].slice(0, 7))}</th>` : ""}</tr>`;
  for (const a of TYPES) {
    const rowYou = myAtk.has(a), rowThem = foeAtk.has(a);
    h += `<tr><th class="${rowYou ? "atk-you" : ""} ${rowThem ? "atk-them" : ""} ${any && !rowYou && !rowThem ? "dim" : ""}"><span class="tb v" style="--c:${TYPE_COLOR[a]}">${TYPE_ABBR[a]}</span></th>`;
    for (const d of TYPES) {
      const m = CHART[a][d];
      const rel = [];
      if (rowYou && foeDef.has(d)) rel.push("you");
      if (rowThem && myDef.has(d)) rel.push("them");
      h += `<td class="c ${cls(m)} ${rel.map(r => `rel-${r}`).join(" ")} ${any && !rel.length ? "dim" : ""}" title="${typeName(a)} → ${typeName(d)}: ${word(m)}">${sym(m) || (rel.length ? "1" : "")}</td>`;
    }
    if (foe) { const m = E.hit(a, me || { ability: null }, foe).mult; h += `<td class="c tot ${cls(m)} ${rowYou ? "rel-you" : any ? "dim" : ""}" title="${typeName(a)} → ${esc(foe.name)}: ${word(m)}">${sym(m) || "1"}</td>`; }
    if (me) { const m = E.hit(a, foe || { ability: null }, me).mult; h += `<td class="c tot ${cls(m)} ${rowThem ? "rel-them" : any ? "dim" : ""}" title="${typeName(a)} → ${esc(me.name)}: ${word(m)}">${sym(m) || "1"}</td>`; }
    h += `</tr>`;
  }
  h += `</table><p class="hint small">Rows attack, columns defend. Only the cells that matter for this battle stay lit: <b class="c-you">blue</b> = your attack types vs their types, <b class="c-them">red</b> = their attack types vs yours. The last columns combine both types (and known abilities).</p>`;
  $("#side-chart").innerHTML = h;
}

// ====================== team tab ======================
function renderTeam() {
  const cards = S.my.map((m, i) => teamCard(m, i)).join("");
  const add = S.my.length < 6 ? `<div class="tcard add"><input class="ac" data-ac="pokemon" data-role="team-add" placeholder="+ Add Pokémon…" autocomplete="off" spellcheck="false"></div>` : "";
  $("#team-editor").innerHTML = cards + add;

  const team = teamResolved("my").filter(Boolean).map(c => ({ ...c, tera: null }));
  if (team.length) {
    const d = E.teamDefense(team);
    $("#team-def").innerHTML = `<div class="matrix-wrap"><table class="tdef">
      <tr><th></th>${d.map(x => `<th>${typeBadge(x.t, "sm v")}</th>`).join("")}</tr>
      <tr><th>Weak</th>${d.map(x => `<td class="w${Math.min(x.weak, 4)}">${x.weak || ""}</td>`).join("")}</tr>
      <tr><th>Resist</th>${d.map(x => `<td class="r${Math.min(x.resist, 4)}">${x.resist || ""}</td>`).join("")}</tr>
      <tr><th>Immune</th>${d.map(x => `<td class="r${Math.min(x.immune * 2, 4)}">${x.immune || ""}</td>`).join("")}</tr>
    </table></div>
    ${(() => { const bad = d.filter(x => x.weak >= 3 || (x.weak >= 2 && x.resist + x.immune === 0)); return bad.length ? `<p class="warn-line">⚠ Shared weaknesses: ${bad.map(x => `${typeBadge(x.t, "sm")} (${x.weak} weak, ${x.resist + x.immune} resist)`).join(" ")}</p>` : `<p class="ok-line">✓ No major shared weakness.</p>`; })()}`;
  } else $("#team-def").innerHTML = `<p class="hint">Add Pokémon to see your team's weaknesses.</p>`;

  $("#foe-editor").innerHTML = S.foe.map((m, i) => {
    const c = E.resolve(m);
    return `<div class="fcard ${m.fainted ? "ko" : ""}">${sprite(m.dex, "mspr")}<div><b>${esc(c?.name || "?")}</b><div>${typeBadges(c?.types || [])}</div></div>
      <button class="x" data-act="remove-member" data-side="foe" data-i="${i}">×</button></div>`;
  }).join("") + (S.foe.length < 6 ? `<div class="fcard add"><input class="ac" data-ac="pokemon" data-role="foe-add" placeholder="+ Add opponent…" autocomplete="off" spellcheck="false"></div>` : "");
}

function teamCard(m, i) {
  const c = E.resolve(m);
  const p = c?.p;
  const abOpts = (c?.abilities || []).map(a => `<option ${m.ability === a ? "selected" : ""}>${esc(a)}</option>`).join("");
  const teraOpts = ["", ...TYPES, "stellar"].map(t => `<option value="${t}" ${m.tera === t || (!m.tera && !t) ? "selected" : ""}>${t ? typeName(t) : "—"}</option>`).join("");
  const moves = [0, 1, 2, 3].map(j => {
    const mv = DB.moveById.get(m.moves[j]);
    if (mv) return moveChip(mv, `<button class="rm" data-act="team-rm-move" data-i="${i}" data-j="${j}">×</button>`);
    if (j === m.moves.length) return `<input class="ac mini-in" data-ac="move" data-role="team-move" data-i="${i}" placeholder="+ move" autocomplete="off" spellcheck="false">`;
    return "";
  }).join("");
  return `<div class="tcard ${m.fainted ? "ko" : ""}">
    <div class="tc-head"><span class="num">${i + 1}</span>${sprite(p?.id)}
      <div class="tc-name"><input class="ac" data-ac="pokemon" data-role="team-species" data-i="${i}" value="${esc(c?.name || "")}" autocomplete="off" spellcheck="false"><div>${typeBadges(c?.types || [])}</div></div>
      <div class="tc-btns"><button class="x" data-act="move-up" data-i="${i}" title="Move up">↑</button><button class="x" data-act="remove-member" data-side="my" data-i="${i}" title="Remove">×</button></div></div>
    ${statLine(c?.stats)}
    <div class="tc-row"><label>Ability <select data-act="team-ability" data-i="${i}">${abOpts}</select></label>
      <label>Tera <select data-act="team-tera" data-i="${i}">${teraOpts}</select></label></div>
    <div class="moves-line">${moves}</div>
  </div>`;
}

// ====================== chart tab ======================
function renderChart() {
  const curAtk = new Set(), curDef = new Set();
  for (const k of slots()) {
    const me = resolved("my", k), foe = resolved("foe", k);
    if (me) E.stabTypes(me).forEach(t => curAtk.add(t));
    if (foe) E.defTypes(foe).forEach(t => curDef.add(t));
  }
  const sel = S.chartDef;
  const cell = m => `<td class="c ${m === 0 ? "z" : m > 1 ? "s" : m < 1 ? "n" : ""}">${m === 1 ? "" : m === .5 ? "½" : m === .25 ? "¼" : m}</td>`;
  let h = `<div class="matrix-wrap"><table class="chart"><tr><th class="corner">ATK ↓ / DEF →</th>${TYPES.map(t =>
    `<th class="col ${sel.includes(t) ? "sel" : ""} ${curDef.has(t) ? "cur" : ""}" data-act="chart-def" data-t="${t}"><span class="tb v" style="--c:${TYPE_COLOR[t]}">${TYPE_ABBR[t]}</span></th>`).join("")}
    ${sel.length ? `<th class="combo">${sel.map(t => TYPE_ABBR[t]).join("/")}</th>` : ""}</tr>`;
  for (const a of TYPES) {
    h += `<tr class="${S.chartAtk === a ? "hl" : ""} ${curAtk.has(a) ? "cur" : ""}"><th data-act="chart-atk" data-t="${a}"><span class="tb" style="--c:${TYPE_COLOR[a]}">${typeName(a)}</span></th>${TYPES.map(d => cell(CHART[a][d])).join("")}
      ${sel.length ? cell(typeEff(a, sel)).replace('class="c', 'class="c combo') : ""}</tr>`;
  }
  h += `</table></div>`;
  if (sel.length) h += `<p class="hint">Combined column shows damage taken by a ${sel.map(typeName).join("/")} Pokémon. <button class="small" data-act="chart-clear">Clear</button></p>`;
  $("#chart").innerHTML = h;
}

// ====================== showdown import/export ======================
function findSpecies(name) {
  const s = squash(name);
  return DB.dex.find(p => p.key === s) || DB.dex.find(p => squash(p.n) === s)
    || DB.dex.find(p => p.key.startsWith(s)) || search(DB.dex, name, 1)[0];
}
function findMove(name) {
  const s = squash(name);
  return DB.moves.find(m => squash(m.n) === s) || search(DB.moves, name, 1)[0];
}
function parseShowdown(text) {
  const blocks = text.replace(/\r/g, "").split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
  const out = [], errs = [];
  for (const b of blocks) {
    const lines = b.split("\n").map(l => l.trim()).filter(Boolean);
    const first = lines[0].split("@")[0].trim().replace(/\((M|F)\)\s*$/, "").trim();
    const m = first.match(/\(([^()]+)\)\s*$/);
    const name = m ? m[1] : first;
    const p = findSpecies(name);
    if (!p) { errs.push(name); continue; }
    const mem = newMember(p, "my");
    for (const l of lines.slice(1)) {
      if (/^Ability:/i.test(l)) mem.ability = l.split(":")[1].trim();
      else if (/^Tera Type:/i.test(l)) { const t = l.split(":")[1].trim().toLowerCase(); if (TYPES.includes(t) || t === "stellar") mem.tera = t; }
      else if (l.startsWith("-")) {
        const mv = findMove(l.slice(1).replace(/\[.*\]/, "").trim());
        if (mv && mem.moves.length < 4) mem.moves.push(mv.id);
      }
    }
    out.push(mem);
  }
  return { out, errs };
}
function exportShowdown() {
  return S.my.map(m => {
    const c = E.resolve(m);
    return [c.name, m.ability ? `Ability: ${m.ability}` : "", m.tera ? `Tera Type: ${typeName(m.tera)}` : "",
      ...m.moves.map(id => `- ${DB.moveById.get(id)?.n}`)].filter(Boolean).join("\n");
  }).join("\n\n");
}

// ====================== autocomplete ======================
const AC = { el: null, input: null, items: [], idx: 0 };
function acUpdate(input) {
  AC.input = input;
  const kind = input.dataset.ac;
  AC.items = search(kind === "pokemon" ? DB.dex : DB.moves, input.value, 8);
  AC.idx = 0;
  if (!AC.items.length) return acHide();
  AC.el.innerHTML = AC.items.map((it, i) => kind === "pokemon"
    ? `<div class="aci ${i === 0 ? "on" : ""}" data-i="${i}">${sprite(it.id, "acspr")}<span class="acn">${esc(it.n)}</span>${typeBadges(it.t)}</div>`
    : `<div class="aci ${i === 0 ? "on" : ""}" data-i="${i}"><span class="acn">${esc(it.n)}</span>${typeBadge(it.t, "sm")}<small>${it.c === "P" ? "Phys" : it.c === "S" ? "Spec" : "Status"}${it.p ? ` · ${it.p}` : ""}</small></div>`).join("");
  const r = input.getBoundingClientRect();
  AC.el.style.left = `${r.left + window.scrollX}px`;
  AC.el.style.top = `${r.bottom + window.scrollY + 2}px`;
  AC.el.style.minWidth = `${Math.max(r.width, 260)}px`;
  AC.el.classList.remove("hidden");
}
function acHide() { AC.el.classList.add("hidden"); AC.items = []; }
function acMove(d) {
  if (!AC.items.length) return;
  AC.idx = (AC.idx + d + AC.items.length) % AC.items.length;
  $$(".aci", AC.el).forEach((x, i) => x.classList.toggle("on", i === AC.idx));
}
function acChoose(input, item) {
  const d = input.dataset;
  const role = d.role;
  let refocus = null;
  if (role === "pick-my" || role === "pick-foe") {
    pickPokemon(role === "pick-my" ? "my" : "foe", item);
    refocus = `[data-role="${role}"]`;
  } else if (role === "active-move") {
    const spec = activeSpec(d.side, +d.k);
    if (spec && spec.moves.length < 4 && !spec.moves.includes(item.id)) spec.moves.push(item.id);
    refocus = `[data-role="active-move"][data-side="${d.side}"][data-k="${d.k}"]`;
  } else if (role === "team-add" && S.my.length < 6) {
    S.my.push(newMember(item, "my"));
    refocus = `[data-role="team-move"][data-i="${S.my.length - 1}"]`;
  } else if (role === "team-species") {
    const i = +d.i;
    S.my[i] = { ...newMember(item, "my"), tera: S.my[i].tera };
    refocus = `[data-role="team-move"][data-i="${i}"]`;
  } else if (role === "team-move") {
    const m = S.my[+d.i];
    if (m.moves.length < 4 && !m.moves.includes(item.id)) m.moves.push(item.id);
    refocus = `[data-role="team-move"][data-i="${d.i}"]`;
  } else if (role === "foe-add" && S.foe.length < 6) {
    if (!S.foe.some(m => m.dex === item.id)) S.foe.push(newMember(item, "foe"));
    refocus = `[data-role="foe-add"]`;
  }
  input.value = "";
  acHide();
  commit();
  if (refocus) { const el = $(refocus); if (el) el.focus(); }
}

// ====================== events ======================
function commit() { save(); render(); }

const ACTIONS = {
  tab: d => { S.tab = d.tab; },
  focus: d => { S.focus[d.side] = +d.k; },
  "set-active": d => {
    const k = S.focus[d.side];
    setActiveIdx(d.side, k, +d.i);
    S[d.side][+d.i].fainted = false;
  },
  "toggle-ko": d => { const m = S[d.side][+d.i]; m.fainted = !m.fainted; },
  type: d => toggleType(d.side, d.t),
  "clear-active": d => setQuick(d.side, +d.k, null),
  ability: d => { const s = activeSpec(d.side, +d.k); if (s) s.ability = s.ability === d.ab ? null : d.ab; },
  "tera-on": d => { const s = activeSpec(d.side, +d.k); if (s) s.teraOn = true; },
  "rm-move": d => { const s = activeSpec(d.side, +d.k); s?.moves.splice(+d.j, 1); },
  "add-to-team": d => {
    const s = S.quick.my[+d.k];
    if (s && S.my.length < 6) { s.ability ||= DB.byId.get(s.dex)?.a[0] ?? null; S.my.push(s); setActiveIdx("my", +d.k, S.my.length - 1); }
  },
  "load-pair": d => { setActiveIdx("my", S.focus.my, +d.i); setActiveIdx("foe", S.focus.foe, +d.j); },
  "remove-member": d => removeMember(d.side, +d.i),
  "move-up": d => {
    const i = +d.i; if (i === 0) return;
    [S.my[i - 1], S.my[i]] = [S.my[i], S.my[i - 1]];
    S.act.my = S.act.my.map(a => (a === i ? i - 1 : a === i - 1 ? i : a));
  },
  "team-rm-move": d => S.my[+d.i].moves.splice(+d.j, 1),
  "clear-my": () => { if (confirm("Clear your whole team?")) { S.my = []; S.act.my = [null, null]; } },
  "clear-foe": () => { S.foe = []; S.act.foe = [null, null]; S.quick.foe = [null, null]; },
  import: () => { $("#io").classList.remove("hidden"); $("#io-text").value = ""; $("#io-msg").textContent = ""; $("#io-text").focus(); return "noop"; },
  export: () => { $("#io").classList.remove("hidden"); $("#io-text").value = exportShowdown(); $("#io-text").select(); $("#io-msg").textContent = "Copy this text."; return "noop"; },
  "close-io": () => { $("#io").classList.add("hidden"); return "noop"; },
  "do-import": () => {
    const { out, errs } = parseShowdown($("#io-text").value);
    if (out.length) { S.my = out.slice(0, 6); S.act.my = [null, null]; }
    $("#io-msg").textContent = `Imported ${Math.min(out.length, 6)} Pokémon.${errs.length ? ` Not found: ${errs.join(", ")}` : ""}`;
  },
  "chart-def": d => { const i = S.chartDef.indexOf(d.t); if (i >= 0) S.chartDef.splice(i, 1); else S.chartDef = [...S.chartDef, d.t].slice(-2); },
  "chart-atk": d => { S.chartAtk = S.chartAtk === d.t ? null : d.t; },
  "chart-clear": () => { S.chartDef = []; },
};

function bind() {
  AC.el = $("#ac-list");
  document.addEventListener("click", e => {
    if (e.target.closest("input, select, textarea, summary")) return;
    const el = e.target.closest("[data-act]");
    if (!el || !ACTIONS[el.dataset.act]) return;
    e.preventDefault();
    e.stopPropagation();
    if (ACTIONS[el.dataset.act](el.dataset) !== "noop") commit();
  });
  document.addEventListener("contextmenu", e => {
    const el = e.target.closest(".mini[data-i]");
    if (!el) return;
    e.preventDefault();
    ACTIONS["toggle-ko"](el.dataset); commit();
  });
  document.addEventListener("toggle", e => {
    if (e.target.matches("details.preview")) { S.previewClosed = !e.target.open; save(); }
  }, true);
  document.addEventListener("change", e => {
    const el = e.target, d = el.dataset;
    if (d.act === "tera") { const s = activeSpec(d.side, +d.k); if (s) { if (el.value) s.tera = el.value; s.teraOn = !!el.value; } }
    else if (d.act === "team-ability") S.my[+d.i].ability = el.value;
    else if (d.act === "team-tera") { S.my[+d.i].tera = el.value || null; S.my[+d.i].teraOn = false; }
    else return;
    commit();
  });
  $$("[data-tab]").forEach(b => b.addEventListener("click", () => { S.tab = b.dataset.tab; commit(); }));
  $$("[data-format]").forEach(b => b.addEventListener("click", () => { S.format = b.dataset.format; if (S.format === "singles") { S.focus = { my: 0, foe: 0 }; } commit(); }));

  // autocomplete
  document.addEventListener("input", e => { if (e.target.matches("input.ac")) acUpdate(e.target); });
  document.addEventListener("focusout", e => { if (e.target.matches("input.ac")) setTimeout(() => { if (document.activeElement !== AC.input) acHide(); }, 120); });
  AC.el.addEventListener("mousedown", e => {
    const it = e.target.closest(".aci");
    if (!it) return;
    e.preventDefault();
    acChoose(AC.input, AC.items[+it.dataset.i]);
  });
  document.addEventListener("keydown", e => {
    const t = e.target;
    if (t.matches?.("input.ac")) {
      if (e.key === "ArrowDown") { e.preventDefault(); acMove(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); acMove(-1); }
      else if (e.key === "Enter") {
        e.preventDefault();
        if (AC.items.length && AC.input === t) acChoose(t, AC.items[AC.idx]);
        else if (t.value) { acUpdate(t); if (AC.items.length) acChoose(t, AC.items[0]); }
      } else if (e.key === "Escape") { acHide(); t.value = ""; t.blur(); }
      return;
    }
    if (t.matches?.("input, textarea, select")) return;
    if (e.altKey) {
      const tab = { b: "battle", t: "team", c: "chart", g: "guide" }[e.key.toLowerCase()];
      if (tab) { e.preventDefault(); S.tab = tab; commit(); }
      return;
    }
    if (e.ctrlKey || e.metaKey) return;
    const digit = /^Digit([1-6])$/.exec(e.code);
    if (digit) {
      const side = e.shiftKey ? "foe" : "my", i = +digit[1] - 1;
      if (S[side][i]) { e.preventDefault(); ACTIONS["set-active"]({ side, i }); S.tab = "battle"; commit(); }
      return;
    }
    const k = e.key.toLowerCase();
    if (k === "/" || k === "f") { e.preventDefault(); S.tab = "battle"; render(); $('[data-role="pick-foe"]').focus(); }
    else if (k === "m") { e.preventDefault(); S.tab = "battle"; render(); $('[data-role="pick-my"]').focus(); }
    else if ((k === "a" || k === "b") && S.format === "doubles") { S.focus.my = S.focus.foe = k === "a" ? 0 : 1; commit(); }
  });
  window.addEventListener("resize", acHide);
}

// ====================== render ======================
function render() {
  $$(".tabs [data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === S.tab));
  $$(".format [data-format]").forEach(b => b.classList.toggle("active", b.dataset.format === S.format));
  $$(".tab").forEach(s => s.classList.toggle("active", s.id === `tab-${S.tab}`));
  document.body.classList.toggle("doubles", S.format === "doubles");
  if (S.tab === "battle") renderBattle();
  else if (S.tab === "team") renderTeam();
  else if (S.tab === "chart") renderChart();
  if (location.hash.slice(1) !== S.tab) history.replaceState(null, "", `#${S.tab}`);
}

(async function init() {
  const h = location.hash.slice(1);
  if (["battle", "team", "chart", "guide"].includes(h)) S.tab = h;
  bind();
  $("#results").innerHTML = `<p class="hint">Loading Pokédex…</p>`;
  try { await loadData(); } catch (err) {
    $("#results").innerHTML = `<p class="warn-line">Could not load data files (${esc(err.message)}). If you opened index.html directly, serve the folder over http instead.</p>`;
    return;
  }
  // drop entries that reference unknown data (after a data rebuild)
  for (const side of ["my", "foe"]) S[side] = S[side].filter(m => !m.dex || DB.byId.has(m.dex));
  render();
})();
