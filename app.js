import { WORDS, SENTENCES } from "./words.js";
import { burst, clearConfetti } from "./confetti.js";
import { initMotion, countTo } from "./motion.js";

const $ = (id) => document.getElementById(id);
const el = {
  pills: [...document.querySelectorAll(".tab")], glider: document.querySelector(".tab-line"),
  ghostToggle: $("ghostToggle"), pbValue: $("pbValue"), themeBtn: $("themeBtn"),
  game: $("game"), results: $("results"),
  youDot: $("youDot"), youFill: $("youFill"), ghostDot: $("ghostDot"), ghostFill: $("ghostFill"), ghostLabel: $("ghostLabel"),
  liveWpm: $("liveWpm"), liveAcc: $("liveAcc"), liveTime: $("liveTime"), lead: $("leadChip"),
  textWindow: $("textWindow"), textInner: $("textInner"), text: $("text"),
  caret: $("caret"), ghostCaret: $("ghostCaret"), focusOverlay: $("focusOverlay"), hidden: $("hidden"),
  verdict: $("verdict"), pbTag: $("pbTag"), rWpm: $("rWpm"), rAcc: $("rAcc"), rRaw: $("rRaw"), rTime: $("rTime"), rDiff: $("rDiff"),
  chart: $("chart"), legendGhost: $("legendGhost"),
  nextBtn: $("nextBtn"), retryBtn: $("retryBtn"), shareBtn: $("shareBtn"), shareStatus: $("shareStatus"),
  historyList: $("historyList"), historyEmpty: $("historyEmpty"), resetBtn: $("resetBtn"),
};

const MODES = {
  w10: { label: "10 words", words: 10 },
  w25: { label: "25 words", words: 25 },
  w50: { label: "50 words", words: 50 },
  sent: { label: "Sentences", sentences: 2 },
};
const PACE_WPM = 40; // pace ghost used before you have a best run
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- storage (can throw in private mode) ----------
const store = {
  get(k, fallback) { try { const v = localStorage.getItem("ghosttyper." + k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem("ghosttyper." + k, JSON.stringify(v)); } catch {} },
  clear() { try { Object.keys(localStorage).filter((k) => k.startsWith("ghosttyper.")).forEach((k) => localStorage.removeItem(k)); } catch {} },
};

// ---------- state ----------
let mode = MODES[store.get("mode")] ? store.get("mode") : "w25";
let ghostOn = store.get("ghostOn", true);
let s; // current race
let chars = []; // char spans
let raf = 0;

function bests() { return store.get("bests", {}); }
function bestFor(m) { return bests()[m] || null; }

// ---------- text generation ----------
function makeText() {
  const m = MODES[mode];
  if (m.words) {
    const out = [];
    while (out.length < m.words) {
      const w = WORDS[(Math.random() * WORDS.length) | 0];
      if (w !== out[out.length - 1]) out.push(w);
    }
    return out.join(" ");
  }
  const pool = [...SENTENCES];
  const out = [];
  for (let i = 0; i < m.sentences; i++) out.push(pool.splice((Math.random() * pool.length) | 0, 1)[0]);
  return out.join(" ");
}

// ---------- ghost ----------
// A best run is stored as a log of [ms, position] pairs. The ghost replays that
// log on any text: same speed in characters per second, including the pauses
// and backspaces. Past the end of the log it keeps going at its average speed.
function makeGhost() {
  if (!ghostOn) return null;
  const best = bestFor(mode);
  if (!best) {
    const cps = (PACE_WPM * 5) / 60000;
    return { kind: "pace", label: `${PACE_WPM} wpm`, posAt: (t) => t * cps };
  }
  const log = best.log;
  const end = log[log.length - 1];
  const cps = end[1] / end[0];
  return {
    kind: "best", label: `${Math.round(best.wpm)} wpm`, log,
    posAt(t) {
      if (t >= end[0]) return end[1] + (t - end[0]) * cps;
      let lo = 0, hi = log.length - 1; // last entry with time <= t
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (log[mid][0] <= t) lo = mid; else hi = mid - 1; }
      return log[lo][0] <= t ? log[lo][1] : 0;
    },
  };
}
// When does the ghost reach `len` characters?
function ghostFinishTime(g, len) {
  if (!g) return null;
  if (g.kind === "pace") return len / ((PACE_WPM * 5) / 60000);
  for (const [t, p] of g.log) if (p >= len) return t;
  const end = g.log[g.log.length - 1];
  return end[0] + (len - end[1]) / (end[1] / end[0]);
}

// ---------- race lifecycle ----------
function newRace(text = makeText()) {
  cancelAnimationFrame(raf);
  clearConfetti();
  s = { text, typed: "", start: 0, keystrokes: 0, errors: 0, log: [], done: false, ghost: makeGhost() };
  renderText();
  el.hidden.value = "";
  el.results.hidden = true;
  el.game.hidden = false;
  el.game.classList.remove("racing");
  el.game.classList.toggle("no-ghost", !s.ghost);
  el.ghostLabel.textContent = s.ghost ? (s.ghost.kind === "pace" ? "Pace" : "Ghost") : "";
  el.ghostLabel.title = s.ghost ? `${s.ghost.kind === "pace" ? "Pace ghost" : "Your best"}: ${s.ghost.label}` : "";
  el.lead.dataset.state = "idle";
  el.lead.textContent = s.ghost ? (s.ghost.kind === "pace" ? `Pace ghost: ${s.ghost.label}` : `Your ghost: ${s.ghost.label}`) : "";
  el.caret.classList.add("idle");
  el.liveWpm.textContent = "0"; el.liveAcc.textContent = "100"; el.liveTime.textContent = "0.0";
  updatePb();
  paintCarets(0, 0);
  paintTrack(0, 0);
  focusInput();
}

function renderText() {
  el.text.textContent = "";
  chars = [];
  const frag = document.createDocumentFragment();
  let word = null;
  for (const c of s.text) {
    const span = document.createElement("span");
    span.className = "ch" + (c === " " ? " space" : "");
    span.textContent = c;
    chars.push(span);
    if (c === " ") { word = null; frag.append(span); continue; }
    if (!word) { word = document.createElement("span"); word.className = "w"; frag.append(word); }
    word.append(span);
  }
  el.text.append(frag);
  lastLine = 0;
  el.textInner.style.transform = "translateY(0)";
}

function onInput() {
  if (s.done) { el.hidden.value = s.typed; return; }
  let v = el.hidden.value.replace(/[\r\n]/g, "");
  if (v.length > s.text.length) v = v.slice(0, s.text.length);
  const prev = s.typed;
  if (!s.start && v.length) startRace();
  const now = performance.now() - s.start;

  let k = 0;
  while (k < prev.length && k < v.length && prev[k] === v[k]) k++;
  for (let i = k; i < v.length; i++) { s.keystrokes++; if (v[i] !== s.text[i]) s.errors++; }

  s.typed = v;
  el.hidden.value = v;
  if (s.start) s.log.push([Math.round(now), v.length]);
  for (let i = k; i < Math.max(prev.length, v.length); i++) {
    const span = chars[i];
    if (!span) continue;
    span.classList.remove("ok", "bad");
    if (i < v.length) span.classList.add(v[i] === s.text[i] ? "ok" : "bad");
  }
  paintCarets(v.length, s.ghost && s.start ? s.ghost.posAt(now) : 0);
  if (v.length === s.text.length) finishRace();
}

function startRace() {
  s.start = performance.now();
  revealRace(); // typing from the hero: bring the text into view
  el.caret.classList.remove("idle");
  el.game.classList.add("racing");
  const tick = () => {
    if (s.done) return;
    const t = performance.now() - s.start;
    const correct = countCorrect();
    el.liveTime.textContent = (t / 1000).toFixed(1);
    el.liveWpm.textContent = t > 800 ? Math.round(correct / 5 / (t / 60000)) : 0;
    el.liveAcc.textContent = s.keystrokes ? Math.round(((s.keystrokes - s.errors) / s.keystrokes) * 100) : 100;
    const gp = s.ghost ? s.ghost.posAt(t) : 0;
    paintCarets(s.typed.length, gp);
    paintTrack(s.typed.length, gp);
    paintLead(t, gp);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

function countCorrect() {
  let n = 0;
  for (let i = 0; i < s.typed.length; i++) if (s.typed[i] === s.text[i]) n++;
  return n;
}

function finishRace() {
  s.done = true;
  cancelAnimationFrame(raf);
  const ms = performance.now() - s.start;
  const correct = countCorrect();
  const wpm = correct / 5 / (ms / 60000);
  const raw = s.typed.length / 5 / (ms / 60000);
  const acc = s.keystrokes ? (s.keystrokes - s.errors) / s.keystrokes : 1;
  const gTime = ghostFinishTime(s.ghost, s.text.length);
  const diff = gTime == null ? null : (gTime - ms) / 1000; // + means you won
  const prevBest = bestFor(mode);
  const isPb = !prevBest || wpm > prevBest.wpm;

  paintTrack(s.text.length, s.ghost ? s.ghost.posAt(ms) : 0);

  if (isPb) {
    const all = bests();
    all[mode] = { wpm, acc, len: s.text.length, log: s.log, date: Date.now() };
    store.set("bests", all);
  }
  const hist = store.get("history", []);
  hist.unshift({ mode, wpm, acc, diff, ghost: s.ghost?.kind || null, pb: isPb, date: Date.now() });
  store.set("history", hist.slice(0, 15));
  const tot = store.get("totals", null) || totalsFromHistory(hist.slice(1));
  tot.races++; tot.accSum += acc; if (diff != null && diff >= 0) tot.wins++;
  store.set("totals", tot);

  showResults({ wpm, raw, acc, ms, diff, isPb, firstRun: !prevBest, ghostLog: s.ghost?.kind === "best" ? prevBest.log : null });
}

// ---------- painting ----------
function caretXY(pos) {
  if (!chars.length) return { x: 0, y: 0 };
  if (pos < chars.length) { const c = chars[pos]; return { x: c.offsetLeft, y: c.offsetTop }; }
  const last = chars[chars.length - 1];
  return { x: last.offsetLeft + last.offsetWidth, y: last.offsetTop };
}
let lastLine = 0;
function paintCarets(pos, ghostPos) {
  const me = caretXY(pos);
  el.caret.style.transform = `translate(${me.x}px, ${me.y}px)`;
  const gp = Math.min(Math.floor(ghostPos), s.text.length);
  const showGhost = !!s.ghost && s.start && gp < s.text.length;
  el.ghostCaret.classList.toggle("off", !showGhost);
  if (showGhost) {
    const g = caretXY(gp);
    el.ghostCaret.style.transform = `translate(${g.x}px, ${g.y}px)`;
  }
  // keep your current line in view: show one line above it
  const lh = chars[0] ? chars[0].offsetHeight || parseFloat(getComputedStyle(el.textWindow).lineHeight) : 0;
  const line = lh ? Math.round(me.y / lh) : 0;
  if (line !== lastLine) {
    lastLine = line;
    el.textInner.style.transform = `translateY(${-Math.max(0, line - 1) * lh}px)`;
  }
}
function paintTrack(pos, ghostPos) {
  const len = s.text.length || 1;
  const me = Math.min(pos / len, 1) * 100;
  const g = Math.min(ghostPos / len, 1) * 100;
  el.youDot.style.transform = `translateX(${me}%)`; el.youFill.style.transform = `scaleX(${me / 100})`;
  el.ghostDot.style.transform = `translateX(${g}%)`; el.ghostFill.style.transform = `scaleX(${g / 100})`;
}
function paintLead(t, ghostPos) {
  if (!s.ghost) return;
  const gap = s.typed.length - ghostPos; // characters
  const cps = s.typed.length / Math.max(t, 1); // your speed
  const secs = cps > 0 ? Math.abs(gap) / cps / 1000 : 0;
  if (t < 600 || Math.abs(gap) < 1) { el.lead.dataset.state = "idle"; el.lead.textContent = "Neck and neck"; return; }
  el.lead.dataset.state = gap > 0 ? "ahead" : "behind";
  el.lead.textContent = `${gap > 0 ? "Ahead" : "Behind"} by ${secs.toFixed(1)}s`;
}

// ---------- results ----------
function showResults(r) {
  el.game.hidden = true;
  el.results.hidden = false;
  el.results.style.animation = "none"; void el.results.offsetWidth; el.results.style.animation = "";

  let head, sub, cls = "";
  const secs = (n) => `${Math.abs(n).toFixed(1)} second${Math.abs(n).toFixed(1) === "1.0" ? "" : "s"}`;
  if (r.diff == null) { head = r.firstRun ? "First run" : "Nice run"; sub = r.firstRun ? "Meet your ghost" : "Solo race"; }
  else if (r.diff >= 0) { head = "You won"; sub = `by ${secs(r.diff)}`; cls = "won"; }
  else { head = "Ghost won"; sub = `by ${secs(r.diff)}`; cls = "lost"; }
  const verdict = `${head} ${sub}`;
  el.verdict.innerHTML = `<b>${head}</b> <span>${sub}</span>`;
  el.verdict.className = "verdict " + cls;
  el.pbTag.hidden = !r.isPb || r.firstRun;

  countUp(el.rWpm, Math.round(r.wpm));
  el.rAcc.textContent = Math.round(r.acc * 100) + "%";
  el.rRaw.textContent = Math.round(r.raw);
  el.rTime.textContent = (r.ms / 1000).toFixed(1) + "s";
  el.rDiff.textContent = r.diff == null ? "—" : (r.diff >= 0 ? "+" : "−") + Math.abs(r.diff).toFixed(1) + "s";
  el.rDiff.className = r.diff == null ? "" : r.diff >= 0 ? "pos" : "neg";

  drawChart(s.log, r.ghostLog, s.ghost?.kind === "pace");
  el.legendGhost.hidden = !s.ghost;
  el.shareStatus.textContent = "";
  s.result = { ...r, verdict };
  renderHistory();
  updatePb();
  if ((r.diff != null && r.diff >= 0) || (r.isPb && !r.firstRun)) burst();
  el.nextBtn.focus({ preventScroll: true });
  // bring the whole result into view once its panels start wiping in
  setTimeout(() => el.results.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" }), 120);
}

function countUp(node, to) {
  if (reduceMotion) { node.textContent = to; return; }
  const t0 = performance.now(), dur = 700;
  const step = (now) => {
    const p = Math.min((now - t0) / dur, 1);
    node.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// WPM over time, sampled from a keystroke log. Sampling starts once a few
// words are in, so the first second's burst doesn't spike the chart.
function series(log, until) {
  const pts = [];
  const end = until ?? log[log.length - 1][0];
  const warm = log.find((e) => e[1] >= 10);
  const from = Math.min(end, Math.max(1500, warm ? warm[0] : 1500));
  let i = 0, pos = 0;
  for (let t = from; t <= end + 1; t += 250) {
    while (i < log.length && log[i][0] <= t) pos = log[i++][1];
    pts.push([t, pos / 5 / (t / 60000)]);
  }
  if (!pts.length || pts[pts.length - 1][0] < end) pts.push([end, log[log.length - 1][1] / 5 / (end / 60000)]);
  return pts;
}
let lastChart = null;
function drawChart(myLog, ghostLog, pace) {
  lastChart = [myLog, ghostLog, pace];
  // The SVG is scaled to its box, so size labels in viewBox units that come
  // out at 12px on screen whatever the rendered width.
  const W = 600, H = 360;
  const k = W / (el.chart.getBoundingClientRect().width || W);
  const fs = +(12 * k).toFixed(2);
  const L = Math.ceil(fs * 2.7) + 6, R = Math.ceil(fs * 0.8), T = Math.ceil(fs * 0.7), B = Math.ceil(fs * 2);
  const mine = myLog.length ? series(myLog) : [];
  let ghost = [];
  if (ghostLog?.length) ghost = series(ghostLog);
  else if (pace && mine.length) ghost = [[1000, PACE_WPM], [mine[mine.length - 1][0], PACE_WPM]];
  const tMax = Math.max(mine.at(-1)?.[0] || 1000, ghost.at(-1)?.[0] || 0, 2000);
  const peak = Math.max(20, ...mine.map((p) => p[1]), ...ghost.map((p) => p[1])) * 1.1;
  const step = [10, 20, 25, 50, 100, 200, 250, 500].find((v) => peak / v <= 5) || 1000;
  const vMax = Math.ceil(peak / step) * step;
  const x = (t) => L + (t / tMax) * (W - L - R);
  const y = (v) => T + (1 - v / vMax) * (H - T - B);
  const path = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");

  let svg = `<defs><linearGradient id="gYou" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--you)" stop-opacity=".28"/><stop offset="1" stop-color="var(--you)" stop-opacity="0"/></linearGradient></defs>`;
  for (let v = 0; v <= vMax; v += step) svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - fs * 0.6}" y="${y(v) + fs * 0.35}" text-anchor="end" font-size="${fs}">${v}</text>`;
  // keep at least ~4 label-widths between time ticks
  const minGap = (fs * 4) / ((W - L - R) / tMax);
  const tStep = [1000, 2000, 5000, 10000, 15000, 30000, 60000].find((v) => v >= minGap) || 120000;
  for (let t = 0; t <= tMax; t += tStep) svg += `<text class="axis" x="${x(t)}" y="${H - fs * 0.4}" text-anchor="middle" font-size="${fs}">${t / 1000}s</text>`;
  if (mine.length) svg += `<path class="a-you" d="${path(mine)}L${x(mine.at(-1)[0])},${y(0)}L${x(mine[0][0])},${y(0)}Z"/>`;
  if (ghost.length) svg += `<path class="l-ghost" d="${path(ghost)}"/>`;
  if (mine.length) svg += `<path class="l-you${reduceMotion ? "" : " draw"}" d="${path(mine)}"/>`;
  el.chart.innerHTML = svg;
  const line = el.chart.querySelector(".l-you");
  if (line && !reduceMotion) line.style.setProperty("--len", Math.ceil(line.getTotalLength()));
}

// ---------- history & best ----------
function renderHistory() {
  const hist = store.get("history", []);
  el.historyEmpty.hidden = hist.length > 0;
  el.historyList.innerHTML = "";
  hist.slice(0, 8).forEach((h, i) => {
    const li = document.createElement("li");
    li.style.setProperty("--i", i);
    const tag = h.pb ? ["pb", "Best"] : h.diff == null ? ["solo", "Solo"] : h.diff >= 0 ? ["won", `Won +${h.diff.toFixed(1)}s`] : ["lost", `Lost −${Math.abs(h.diff).toFixed(1)}s`];
    li.innerHTML = `<span class="h-wpm">${Math.round(h.wpm)}<small>wpm</small></span>
      <span class="h-meta">${MODES[h.mode]?.label || h.mode} · ${Math.round(h.acc * 100)}% · ${timeAgo(h.date)}</span>
      <span class="h-tag ${tag[0]}">${tag[1]}</span>`;
    el.historyList.append(li);
  });
  renderStats(hist);
}
function totalsFromHistory(hist) {
  return { races: hist.length, accSum: hist.reduce((a, h) => a + h.acc, 0), wins: hist.filter((h) => h.diff != null && h.diff >= 0).length };
}
// Stats strip: values count up the first time the strip scrolls into view,
// and update in place after each race.
const statEls = { sBest: $("sBest"), sRaces: $("sRaces"), sAcc: $("sAcc"), sWins: $("sWins") };
function renderStats(hist) {
  const tot = store.get("totals", null) || totalsFromHistory(hist);
  const best = Math.max(0, ...Object.values(bests()).map((b) => b.wpm));
  const vals = { sBest: Math.round(best), sRaces: tot.races, sAcc: tot.races ? Math.round((tot.accSum / tot.races) * 100) : 0, sWins: tot.wins };
  for (const [id, v] of Object.entries(vals)) {
    const n = statEls[id];
    n.dataset.value = v;
    if (n.classList.contains("in")) countTo(n, v, { duration: 700 });
  }
}
for (const n of Object.values(statEls)) n.addEventListener("count", () => countTo(n, +n.dataset.value || 0));
function timeAgo(d) {
  const m = Math.round((Date.now() - d) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}
function updatePb() {
  const b = bestFor(mode);
  el.pbValue.textContent = b ? `${Math.round(b.wpm)} wpm` : "—";
}

// ---------- share ----------
async function share() {
  const r = s.result;
  if (!r) return;
  const url = location.href.split("#")[0];
  const text = `👻 Ghost Typer: ${Math.round(r.wpm)} WPM, ${Math.round(r.acc * 100)}% accuracy (${MODES[mode].label}). ${r.verdict}.`;
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ text, url }); return; }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    el.shareStatus.textContent = "Copied to clipboard. Paste it anywhere.";
  } catch {
    el.shareStatus.textContent = "Couldn't copy automatically. Here it is: " + text;
  }
}

// ---------- mode pills ----------
function syncPills() {
  for (const p of el.pills) p.setAttribute("aria-checked", String(p.dataset.mode === mode));
  const active = el.pills.find((p) => p.dataset.mode === mode);
  if (active) {
    el.glider.style.transform = `translateX(${active.offsetLeft}px) scaleX(${active.offsetWidth})`;
  }
}

// ---------- focus ----------
function focusInput() { el.hidden.focus({ preventScroll: true }); }
function inputFocused() { return document.activeElement === el.hidden; }

// ---------- events ----------
// New characters must always land at the end of what's typed. Browsers can
// move the hidden input's cursor (refocus, tab switch), so pin it there.
function caretToEnd() {
  const n = el.hidden.value.length;
  if (el.hidden.selectionStart !== n || el.hidden.selectionEnd !== n) el.hidden.setSelectionRange(n, n);
}
el.hidden.addEventListener("input", () => { onInput(); caretToEnd(); });
el.hidden.addEventListener("beforeinput", caretToEnd);
el.hidden.addEventListener("keydown", (e) => {
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) e.preventDefault();
  caretToEnd();
});
el.hidden.addEventListener("select", caretToEnd);
el.hidden.addEventListener("paste", (e) => e.preventDefault());
// Only nag when focus moved elsewhere on the page. If the whole window lost
// focus (switching apps), the input regains focus by itself on return.
el.hidden.addEventListener("blur", () => {
  setTimeout(() => { el.focusOverlay.hidden = inputFocused() || el.game.hidden || !document.hasFocus(); }, 0);
});
el.hidden.addEventListener("focus", () => { el.focusOverlay.hidden = true; caretToEnd(); });
el.focusOverlay.addEventListener("click", focusInput);
el.textWindow.addEventListener("click", focusInput);

document.addEventListener("keydown", (e) => {
  if (e.key === "Tab") { e.preventDefault(); newRace(); return; }
  if (e.key === "Escape") { e.preventDefault(); newRace(s.text); return; }
  if (!el.results.hidden) {
    if (e.key === "Enter" && document.activeElement === el.nextBtn) return; // button handles it
    if (e.key === "Enter" && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); newRace(); }
    return;
  }
  // Typing while focus is elsewhere (e.g. after clicking a pill): grab focus first.
  if (!inputFocused() && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
    focusInput();
    revealRace();
  }
});

el.nextBtn.addEventListener("click", () => newRace());
el.retryBtn.addEventListener("click", () => newRace(s.text));
el.shareBtn.addEventListener("click", share);
el.resetBtn.addEventListener("click", () => {
  if (!confirm("Delete your ghosts, best scores and race history from this browser?")) return;
  store.clear();
  store.set("mode", mode); store.set("ghostOn", ghostOn);
  renderHistory();
  newRace();
});

for (const p of el.pills) {
  p.addEventListener("click", () => {
    mode = p.dataset.mode;
    store.set("mode", mode);
    syncPills();
    newRace();
  });
}
el.ghostToggle.checked = ghostOn;
el.ghostToggle.addEventListener("change", () => {
  ghostOn = el.ghostToggle.checked;
  store.set("ghostOn", ghostOn);
  newRace(s.text);
});

// theme
const savedTheme = store.get("theme", null);
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
el.themeBtn.addEventListener("click", () => {
  const cur = document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const next = cur === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  store.set("theme", next);
});

addEventListener("resize", () => {
  syncPills();
  if (s) paintCarets(s.typed.length, 0);
  if (lastChart && !el.results.hidden) { const [a, b, c] = lastChart; drawChart(a, b, c); el.chart.querySelector(".draw")?.classList.remove("draw"); }
});
// Pill widths change with fonts and layout; keep the sliding highlight on them.
if ("ResizeObserver" in window) new ResizeObserver(syncPills).observe(document.querySelector(".tabs"));
document.fonts?.ready.then(() => { syncPills(); if (s) paintCarets(s.typed.length, 0); });

// ---------- page: reveal on scroll, sticky nav, back to top ----------
function revealRace() {
  document.getElementById("race").classList.add("live");
  // Keep the text you're typing comfortably in view: centred, not at an edge.
  const r = el.textWindow.getBoundingClientRect();
  if (r.top < 90 || r.bottom > innerHeight - 40) el.textWindow.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
}
const toTop = $("toTop");
toTop.addEventListener("click", () => scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" }));
$("startBtn").addEventListener("click", (e) => {
  e.preventDefault();
  if (el.game.hidden) newRace();
  document.getElementById("race").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  focusInput();
});

syncPills();
renderHistory();
initMotion();
newRace();
