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
    ${known ? "" : me.p ? `<p class="hint small">No moves entered — showing ${esc(me.name)}'s strongest learnable moves of its own types. Add real moves in Teams for exact advice.</p>` : `<p class="hint small">Type only — assuming it attacks with its own type(s).</p>`}`;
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

// ---------- quick-glance "Keep it in?" box ----------
const plainWord = m => m === 0 ? "no damage" : m >= 4 ? "4× damage" : m === 2 ? "double damage" : m > 1 ? `${fmtX(m)} damage`
  : m === 1 ? "normal damage" : m === .5 ? "half damage" : m === .25 ? "a quarter of the damage" : `${fmtX(m)} damage`;
const tn = typeName;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const wtag = (m, persp) => `<span class="mword ${persp} ${effClass(m)}">${plainWord(m)}</span>`;

/** Why a dual-type / ability result is what it is (only for the surprising cases). */
function whyEff(h) {
  if (h.note && h.mult !== h.base) return `${h.note} ability`;
  const p = h.parts || [];
  if (h.base === 0) { const z = p.find(x => x.m === 0); return z ? `${tn(z.d)} is immune to ${tn(h.type)}` : ""; }
  if (p.length < 2) return "";
  const [a, b] = p;
  if (a.m > 1 && b.m > 1) return `strong against both ${tn(a.d)} and ${tn(b.d)}`;
  if (a.m < 1 && b.m < 1) return `resisted by both ${tn(a.d)} and ${tn(b.d)}`;
  if (h.base === 1 && a.m !== 1) { const s = p.find(x => x.m > 1), w = p.find(x => x.m < 1); return `strong against ${tn(s.d)} but resisted by ${tn(w.d)}, so it evens out`; }
  return "";
}
const whySmall = h => { const w = whyEff(h); return w ? ` <small class="hint">(${esc(w)})</small>` : ""; };

function attackLines(mu, foe) {
  const seen = new Set();
  return mu.atk.rows.filter(r => !seen.has(r.type) && seen.add(r.type)).slice(0, 3).map(r => {
    const name = mu.atk.known && r.move.n && !r.move.generic ? `${esc(r.move.n)} (${tn(r.type)})` : `${tn(r.type)} attacks`;
    return `<li>Your ${name} ${mu.atk.known && !r.move.generic ? "does" : "do"} ${wtag(r.mult, "off")} to ${esc(foe.name)}${whySmall(r)}.</li>`;
  }).join("");
}
function threatLines(mu, me) {
  const seen = new Set();
  const main = [...mu.thr.known, ...mu.thr.stab].sort((a, b) => b.mult - a.mult).filter(r => !seen.has(r.type) && seen.add(r.type));
  const top = main[0]?.mult ?? 0;
  const lines = main.slice(0, 3).map(r => `<li>Their ${r.kind === "known" ? `${esc(r.move.n)} (${tn(r.type)})` : `${tn(r.type)} attacks`} ${r.kind === "known" ? "does" : "do"} ${wtag(r.mult, "def")} to ${esc(me.name)}${whySmall(r)}.</li>`);
  const cov = mu.thr.cov.filter(r => r.mult >= 2 && r.mult > top).slice(0, 2);
  if (cov.length) lines.push(`<li class="g-warn">⚠ They might also carry ${cov.map(r => `${esc(r.move.n)} (${tn(r.type)}) — ${plainWord(r.mult)}`).join(", or ")}.</li>`);
  return lines.join("");
}

/** The quick-glance answer: keep this Pokémon in? YES (why + what to do) / NO (why + switch to) / RISKY. */
function glance(me, foe, d) {
  const mu = d.mu, b = d.best;
  const top = [...mu.thr.known, ...mu.thr.stab].sort((a, c) => c.mult - a.mult)[0];
  const T = top?.mult ?? 1;
  let head;
  if (d.answer === "yes") {
    head = mu.O >= 2 && T < 2 ? "You have the type advantage." : mu.O >= 2 ? "It's a race — you both hit each other hard." + (mu.spd.v > 0 ? " You're probably faster, so you hit first." : mu.spd.v < 0 ? " They're probably faster, so be careful." : "")
      : T <= .5 ? "They can barely hurt you." : "It's an even matchup — neither side has a type advantage.";
  } else if (d.answer === "no") {
    head = mu.verdict === "bad" || (T >= 2 && mu.O < 2) ? "You're at a type disadvantage."
      : mu.O >= 2 && T >= 2 ? `It's a race — you both hit each other hard — but ${esc(b.target.name)} handles it much better.`
      : `It's even, but ${esc(b.target.name)} has a clear advantage here.`;
  } else head = "You're at a type disadvantage, but nothing on your team does better.";

  let todo = "";
  if (d.answer === "no") {
    const s = d.switches[0];
    const t = s.c;
    const others = d.switches.slice(1).filter(x => x.mu.score >= 1.5).slice(0, 3);
    const clickAttr = t.hypo ? `data-act="set-types" data-t="${t.hypoType}" title="Set your Pokémon to this type"` : `data-act="set-active" data-side="my" data-i="${t.idx}" title="Click when you switch"`;
    todo = `<div class="g-go" ${clickAttr}>${t.hypo ? `<span class="tb big" style="--c:${TYPE_COLOR[t.hypoType]}">${tn(t.hypoType)}</span>` : sprite(t.p?.id, "mspr")}
      <div><div class="g-go-h">Switch to ${t.hypo ? `<b>a ${tn(t.hypoType)}-type</b> Pokémon` : `<b>${esc(t.name)}</b> ${typeBadges(t.types)}`}</div>
      <div class="g-go-d">${cap(`it takes ${plainWord(s.incoming)} from ${top ? `their ${tn(top.type)} attacks` : "their attacks"}, and its best attack does ${plainWord(s.mu.O)} to ${esc(foe.name)}`)}.</div>
      ${others.length ? `<div class="g-go-d hint">Also good: ${others.map(x => x.c.hypo ? `<button class="small linkish" data-act="set-types" data-t="${x.c.hypoType}">${tn(x.c.hypoType)}-type</button>` : `<button class="small linkish" data-act="set-active" data-side="my" data-i="${x.c.idx}">${esc(x.c.name)}</button>`).join(" ")}</div>` : ""}
      ${d.hypothetical ? `<div class="g-go-d hint">No team entered, so these are the best <i>types</i> to bring in. Add your team in Teams to get exact Pokémon.</div>` : ""}</div></div>`;
  } else {
    const verb = b.kind === "setup" ? `Set up: ${esc(b.title.includes("—") ? b.title.split("— ")[1] : "use a boosting, status or hazard move")}` : `Attack${b.title.includes("—") ? ` with <b>${esc(b.title.split("— ")[1])}</b>` : ""}`;
    todo = `<div class="g-do ${b.kind}">➜ ${verb}${d.answer === "risky" ? " — or let this Pokémon take the hit so a healthier teammate can come in safely." : "."}</div>`;
  }
  const speed = mu.spd.known ? `<li>${mu.spd.v > 0 ? "You're probably faster (you move first)." : mu.spd.v < 0 ? "They're probably faster (they move first)." : "Your speeds are close — it could go either way."}</li>` : "";
  // Quick label: NO = switch (or you're losing), YES = you're winning, NEUTRAL = even, staying is fine.
  const label = d.answer !== "yes" ? "no" : mu.verdict === "good" ? "yes" : "neutral";
  return `<div class="glance ${label}">
    <div class="g-ans"><span class="g-q">Keep ${esc(me.name)} in?</span><span class="g-big">${label.toUpperCase()}</span></div>
    <div class="g-body"><p class="g-why">${head}</p>
      <ul class="g-list">${attackLines(mu, foe)}${threatLines(mu, me)}${speed}</ul>
      ${todo}</div></div>`;
}

/** Every type as a hypothetical switch-in against foe, scored for how well it comes in
 *  (its matchup, minus the hit it takes on the way in). me = your current Pokémon (optional). */
function typeRanks(me, foe) {
  const cands = E.typeCandidates();
  const rows = me ? E.recommend(me, foe, cands).switches.map(s => ({ c: s.c, mu: s.mu, incoming: s.incoming }))
    : cands.map(c => { const mu = E.matchup(c, foe); return { c, mu, incoming: mu.T }; });
  return rows.map(r => ({ ...r, value: r.mu.score - (me ? 0.5 * E.lo(r.incoming) : 0) })).sort((a, b) => b.value - a.value);
}
function typeColumns(me, foe, n = 6) {
  const rows = typeRanks(me, foe);
  const worst = rows.slice(-n).reverse();
  return `<div class="grid2 type-cols">
    <div class="panel best"><h3>Best types to switch to</h3>${switchList(rows.slice(0, n), foe)}</div>
    <div class="panel worst"><h3>Worst types to switch to</h3>${switchList(worst, foe)}</div>
  </div>`;
}

/** Ranked answers to an opponent when your own active isn't chosen yet. */
function answersFor(foe) {
  const team = benchFor([]);
  const pool = team.length ? team : E.typeCandidates();
  const rows = pool.map(c => ({ c, mu: E.matchup(c, foe) })).map(x => ({ ...x, value: x.mu.score, incoming: x.mu.T })).sort((a, b) => b.value - a.value);
  const types = `${typeColumns(null, foe)}<p class="hint small">Tap a type to set your Pokémon to it, or pick your Pokémon above.</p>`;
  if (team.length) return `${types}<div class="panel"><h3>Best answers to ${esc(foe.name)} on your team</h3>${switchList(rows, foe)}</div>`;
  return `${types}<p class="hint small">Add your team in Teams to get exact Pokémon instead of types.</p>`;
}

/** Short plain-English reason for a hypothetical type switch-in. */
function typeWhy(s) {
  const t = s.incoming ?? s.mu.T, o = s.mu.O;
  const def = t === 0 ? "immune to their hit" : t < 1 ? "resists their hit" : t > 1 ? "weak to their hit" : "takes normal damage";
  const off = o >= 2 ? "hits them super-effectively" : o === 0 ? "can't hurt them" : o < 1 ? "is resisted" : "hits neutral";
  return `${cap(def)}, ${off}`;
}

function switchList(switches, foe) {
  if (!switches.length) return `<p class="hint">Add your team (Teams tab) to see switch-ins. Fainted Pokémon are skipped.</p>`;
  return `<div class="swl">${switches.map(s => `<div class="sw" ${s.c.hypo ? `data-act="set-types" data-t="${s.c.hypoType}" title="Set your Pokémon to this type"` : `data-act="set-active" data-side="my" data-i="${s.c.idx}" title="Click when you switch to it"`}>
      ${s.c.hypo ? `<span class="tb sw-t" style="--c:${TYPE_COLOR[s.c.hypoType]}">${typeName(s.c.hypoType)}</span><div class="sw-n sw-why">${typeWhy(s)}</div>`
        : `${sprite(s.c.p?.id, "mspr")}<div class="sw-n"><b>${esc(s.c.name)}</b><div>${typeBadges(s.c.types)}</div></div>`}
      <div class="sw-e"><span title="Damage it takes from their likely move">takes ${eff(s.incoming ?? s.mu.T, "def")}</span><span title="Its best hit on them">hits ${eff(s.mu.O, "off")}</span>
      ${s.mu.spd.known ? `<span class="spd ${s.mu.spd.v > 0 ? "fast" : s.mu.spd.v < 0 ? "slow" : ""}">${s.mu.spd.v > 0 ? "faster" : s.mu.spd.v < 0 ? "slower" : "≈ speed"}</span>` : ""}</div>
      <span class="sw-v" style="background:${scoreColor(s.value)}">${s.value.toFixed(1)}</span></div>`).join("")}</div>`;
}

function singlesResults(me, foe) {
  if (!foe && !me) return `<div class="empty-results"><p>Pick the <b>opponent</b> (press <kbd>/</kbd>) and <b>your</b> Pokémon (press <kbd>1</kbd>–<kbd>6</kbd> or <kbd>M</kbd>).</p><p class="hint">Don't know the species? Tap its type(s) in the colored grid.</p></div>`;
  if (foe && !me) return answersFor(foe);
  if (me && !foe) return `<div class="empty-results"><p>Now pick the opponent (press <kbd>/</kbd>, or tap its types).</p></div>`;

  const bench = benchFor([S.act.my[0]]);
  const d = E.decide(me, foe, bench);
  const mu = d.mu;
  const cov = E.learnableCoverage(me, foe);
  const open = S.detailOpen !== false;
  return `${glance(me, foe, d)}
    ${typeColumns(me, foe)}
    <details class="panel detail" ${open ? "open" : ""}>
      <summary><h3>Move &amp; switch recommendations</h3><span class="hint">scores, damage estimates and every switch-in</span></summary>
      ${banner(d, mu.verdict)}
      <div class="speed ${mu.spd.v > 0 ? "fast" : mu.spd.v < 0 ? "slow" : ""}">${esc(mu.spd.label)}${me.moves.some(m => m.pr > 0 && m.c !== "X") ? ` · you have priority: ${me.moves.filter(m => m.pr > 0 && m.c !== "X").map(m => esc(m.n)).join(", ")}` : ""}</div>
      ${optionBars(d.options)}
      <div class="${d.hypothetical ? "grid2" : "grid3"}">
        <div class="panel"><h3>Your attacks on ${esc(foe.name)}</h3>${attacksTable(mu.atk.rows, mu.atk.known, me, foe)}
          ${!mu.atk.known && cov.length ? `<div class="sugg"><b>${esc(me.name)} can learn:</b> ${cov.slice(0, 4).map(r => `${moveChip(r.move)} ${eff(r.mult)}`).join(" ")}</div>` : ""}</div>
        <div class="panel"><h3>${esc(foe.name)}'s threats to you</h3>${threatsTable(mu.thr, foe)}</div>
        ${d.hypothetical ? "" : `<div class="panel"><h3>Switch-ins from your team</h3>${switchList(d.switches.slice(0, 6), foe)}</div>`}
      </div>
    </details>`;
}

function doublesResults(mine, foes) {
  const fs = foes.filter(Boolean);
  const ms = mine.filter(Boolean);
  if (!fs.length || !ms.length) {
    return `<div class="empty-results"><p>Doubles: pick both opponents (Slot A / B) and your two active Pokémon.</p></div>
      ${fs.length && !ms.length ? fs.map(answersFor).join("") : ""}`;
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
  return `<div class="grid2">${cards}</div>`;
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
  "set-types": d => setQuick("my", S.focus.my, { types: [d.t], tera: null, teraOn: false, moves: [], ability: null }),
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
    if (e.target.matches("details.detail")) {
      S.detailOpen = e.target.open; save();
    }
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
