// The page: board, game and the talk with the engine worker. License: GNU GPL v3
"use strict";
{
const $ = id => document.getElementById(id);
const here = new URL("./", location.href).href;

// ---------- openings for Stockfin against itself, so that games differ ----------
const OPENINGS = `e2e4 e7e5 g1f3 b8c6 f1b5 a7a6|e2e4 e7e5 g1f3 b8c6 f1c4 f8c5|e2e4 e7e5 g1f3 g8f6|e2e4 e7e5 f2f4 e5f4|e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6|e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g7g6|e2e4 c7c5 b1c3 b8c6 g2g3|e2e4 e7e6 d2d4 d7d5 b1c3 f8b4|e2e4 e7e6 d2d4 d7d5 e4e5 c7c5|e2e4 c7c6 d2d4 d7d5 e4e5 c8f5|e2e4 d7d5 e4d5 d8d5 b1c3 d5a5|e2e4 g8f6 e4e5 f6d5 d2d4 d7d6|e2e4 d7d6 d2d4 g8f6 b1c3 g7g6|e2e4 g7g6 d2d4 f8g7|d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5|d2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4|d2d4 d7d5 c2c4 d5c4|d2d4 g8f6 c2c4 e7e6 b1c3 f8b4|d2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6|d2d4 g8f6 c2c4 g7g6 b1c3 d7d5|d2d4 g8f6 c2c4 c7c5 d4d5 b7b5|d2d4 g8f6 c2c4 e7e6 g1f3 b7b6|d2d4 f7f5 g2g3 g8f6|d2d4 g8f6 c1g5|c2c4 e7e5 b1c3 g8f6|c2c4 c7c5 g1f3 g8f6|g1f3 d7d5 g2g3 g8f6|b2b3 e7e5 c1b2 b8c6|f2f4 d7d5 g1f3 g7g6|e2e4 e7e5 b1c3 g8f6 f2f4`.split("|");

// ---------- settings and state ----------
const cores = Math.max(1, Math.min(32, navigator.hardwareConcurrency || 1));
const many = self.crossOriginIsolated === true && typeof SharedArrayBuffer !== "undefined";
const set = { mode: "play", side: "w", time: 1000, level: 0, cores: many ? Math.max(1, cores - (cores > 2 ? 1 : 0)) : 1,
              hash: many && (navigator.deviceMemory || 4) >= 8 ? 256 : 64 };
let game = { start: START, moves: [] };    // moves in UCI form
let line = [new Position()], sans = [];    // every position, and the moves as written
let at = 0;                                // which position is on the board
let flipped = false, paused = false, picked = -1, live = true;
let infos = [], arrow = "";                // what the engine says about the position on the board

try { Object.assign(set, JSON.parse(localStorage.getItem("stockfin-set") || "{}")); } catch {}
if (!many) set.cores = 1;
if (!["play", "watch", "study"].includes(set.mode)) set.mode = "play";
if (set.cores > cores) set.cores = cores;
const keep = () => { try { localStorage.setItem("stockfin-set", JSON.stringify(set)); } catch {} };

function rebuild() {
  line = [new Position(game.start)]; sans = [];
  for (const u of game.moves) {
    const p = line[line.length - 1], m = p.find(u);
    if (!m) { game.moves.length = sans.length; break; }
    sans.push(p.san(m)); line.push(p.play(m));
  }
  at = line.length - 1;
}
function ending(i = line.length - 1) {
  const p = line[i];
  if (!p.moves().length) return p.inCheck() ? { text: `Checkmate. ${p.white ? "Black" : "White"} wins.`, score: p.white ? "0-1" : "1-0" }
                                            : { text: "Stalemate. It's a draw.", score: "1/2-1/2" };
  if (p.bare()) return { text: "Draw: not enough pieces left to mate.", score: "1/2-1/2" };
  if (p.half >= 100) return { text: "Draw: fifty moves without a capture or pawn move.", score: "1/2-1/2" };
  const k = p.key();
  let same = 0;
  for (let j = 0; j <= i; j++) if (line[j].key() === k) same++;
  return same >= 3 ? { text: "Draw: the same position came up three times.", score: "1/2-1/2" } : null;
}
const engineTurn = () => set.mode === "watch" || set.mode === "play" && (line[line.length - 1].white ? "w" : "b") !== set.side;

// ---------- the engine ----------
let worker = null, ready = false, failed = "", info = null, run = 0;
let job = null;          // the search that is running: { id, kind }
let sent = {};           // options already set
const say = cmd => worker.postMessage({ type: "cmd", cmd });
const option = (n, v) => { if (sent[n] !== v) { sent[n] = v; say(`setoption name ${n} value ${v}`); } };

function boot() {
  if (worker) worker.terminate();
  const mine = ++run;
  ready = false; failed = ""; job = null; sent = {}; info = null;
  $("load").hidden = false;
  const go = url => {
    const w = worker = new Worker(url);
    let heard = false;
    w.onmessage = e => { heard = true; if (mine === run) hear(e.data); };
    w.onerror = e => {
      if (mine !== run) return;
      if (!heard && !url.startsWith("blob:")) {   // some hosts refuse a worker file but allow the same code from memory
        w.terminate();
        fetch("engine.js").then(r => r.text()).then(t => go(URL.createObjectURL(new Blob([t], { type: "text/javascript" })))).catch(x => fail(x.message));
      } else fail(e.message || "The engine stopped.");
    };
    w.postMessage({ type: "start", base: here, threads: set.cores });
  };
  try { go("engine.js"); } catch (e) { fail(e.message); }
  show();
}
function fail(text) {
  failed = /memory|allocat|OOM/i.test(text) ? "There isn't enough free memory for Stockfin here. Close some tabs, or choose fewer cores below, then reload."
         : location.protocol === "file:" ? "Browsers don't run engines from a file. Open the page with the Stockfin Web starter that came with it."
         : `Stockfin couldn't start here. ${text}`;
  ready = false; job = null;
  $("load").hidden = true;
  show();
}
function hear(d) {
  if (d.type === "load") {
    $("loadtext").textContent = d.got === d.all ? "Starting the engine" : `Fetching the network: ${Math.round(d.got / 1e6)} of ${Math.round(d.all / 1e6)} MB`;
    $("track").firstChild.style.width = 100 * d.got / d.all + "%";
  } else if (d.type === "ready") {
    ready = true; info = d;
    $("load").hidden = true;
    about(); step(); show();
  } else if (d.type === "error") fail(d.text);
  else if (d.type === "line") listen(d.line);
}
function listen(s) {
  if (!job) return;
  if (s.startsWith("bestmove")) {
    const j = job; job = null;
    const u = s.split(" ")[1];
    if (!j.stale) {
      if (j.kind === "move") { if (u && u !== "(none)") push(u); }
      else if (j.ms < 1e6) { deeper = Math.min(j.ms * 2, 30000); if (many || spent < 120000) { spent += j.ms; } else done = true; }
    }
    step(); show();
  } else if (s.startsWith("info") && s.includes(" pv ") && !job.stale) {
    const g = (k, n = 1) => { const m = s.match(new RegExp(` ${k} (-?\\w+)`)); return m ? m[1] : ""; };
    const mate = s.includes("score mate"), v = +g(mate ? "mate" : "cp"), sign = job.white ? 1 : -1;
    const i = (+g("multipv") || 1) - 1;
    if (/bound/.test(s) && infos[i]) { infos[i].nodes = +g("nodes"); infos[i].nps = +g("nps"); }
    else infos[i] = { mate, v: v * sign, depth: +g("depth"), nodes: +g("nodes"), nps: +g("nps"), pv: s.split(" pv ")[1].split(" "), ply: job.ply };
    if (!drawing) { drawing = true; setTimeout(() => { drawing = false; think(); }, 80); }
  }
}
let drawing = false, deeper = 500, spent = 0, done = false, studied = "";

// drop the running search: it still has to say "bestmove" before the next one may start
function halt() {
  if (job && !job.stale) { job.stale = true; if (info.many) say("stop"); }
}
// start whatever search the page needs now
function step() {
  if (!ready || job) return;
  const last = line.length - 1;
  let kind, i;
  if (set.mode === "study") {
    i = at; kind = "study";
    const k = game.start + game.moves.slice(0, i);
    if (k !== studied) { studied = k; deeper = 500; spent = 0; done = false; }
    if (!line[i].moves().length || done) return;
  } else {
    if (!live || paused || ending() || !engineTurn()) return;
    i = last; kind = "move";
  }
  const weak = set.mode === "play" ? +set.level : 0;
  option("Hash", +set.hash);
  option("MultiPV", kind === "study" ? 3 : 1);
  option("UCI_LimitStrength", weak ? "true" : "false");
  if (weak) option("UCI_Elo", weak);
  const ms = kind === "study" ? (info.many ? 1e6 : deeper) : +set.time;
  job = { kind, ms, ply: i, white: line[i].white };
  if (kind === "move" || !infos.length) infos = [];
  say(`position fen ${game.start}${i ? " moves " + game.moves.slice(0, i).join(" ") : ""}`);
  say(`go movetime ${kind === "study" && info.many ? 600000 : ms}`);
}

// ---------- playing ----------
function push(u) {
  const p = line[line.length - 1], m = p.find(u);
  if (!m) return;
  const following = at === line.length - 1;
  game.moves.push(u); sans.push(p.san(m)); line.push(p.play(m));
  if (following) at++;
  save();
}
function human(u) {
  if (set.mode === "study" && at < line.length - 1) {   // a different move here starts a new branch
    if (game.moves[at] === u) { goTo(at + 1); return; }
    game.moves.length = at; rebuild();
  }
  halt();
  live = true;
  infos = [];
  push(u);
  step(); show();
}
function goTo(i) {
  at = Math.max(0, Math.min(line.length - 1, i));
  picked = -1;
  if (set.mode === "study") { halt(); infos = []; step(); }
  show();
}
function fresh(start = START, moves = []) {
  halt();
  game = { start, moves: moves.slice() };
  if (set.mode === "watch" && start === START && !moves.length) game.moves = OPENINGS[Math.random() * OPENINGS.length | 0].split(" ");
  infos = []; picked = -1; paused = false; live = true;
  rebuild();
  if (ready && !job) say("ucinewgame");
  save(); step(); show();
}

// ---------- drawing ----------
const piece = p => `<svg viewBox="0 0 45 45"><use href="#${isWhite(p) ? "w" : "b"}${p.toLowerCase()}"/></svg>`;
const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const cells = [];
for (let i = 0; i < 64; i++) {
  const b = document.createElement("button");
  $("squares").append(b); cells.push(b);
}
const seat = i => flipped ? 63 - i : i;     // place on screen <-> square
const text = x => x.mate ? (x.v > 0 ? "M" : "−M") + Math.abs(x.v) : (x.v < 0 ? "−" : x.v > 0 ? "+" : "") + (Math.abs(x.v) / 100).toFixed(2);
const mayMove = () => !ending(at) && (set.mode === "study" || set.mode === "play" && at === line.length - 1 && !engineTurn());
let holding = null;

function board() {
  const p = line[at], last = at ? game.moves[at - 1] : "", check = p.inCheck() ? p.king(p.white) : -1;
  const targets = picked >= 0 ? p.moves().filter(m => m.from === picked).map(m => m.to) : [];
  cells.forEach((c, i) => {
    const s = seat(i), q = p.b[s], n = sqName(s);
    c.className = "sq" + (((s & 7) + (s >> 3)) & 1 ? " d" : "") + (last && (last.slice(0, 2) === n || last.slice(2, 4) === n) ? " last" : "") +
      (s === picked ? " pick" : "") + (s === check ? " check" : "") + (targets.includes(s) ? " to" + (q ? " full" : "") : "");
    const html = (q && !(holding && holding.moved && s === picked) ? piece(q) : "") + (i > 55 ? `<i class="f">${n[0]}</i>` : "") + (i % 8 === 0 ? `<i class="r">${n[1]}</i>` : "");
    if (c.dataset.h !== html) { c.innerHTML = html; c.dataset.h = html; }
    c.setAttribute("aria-label", n + (q ? `, ${isWhite(q) ? "white" : "black"} ${NAMES[q.toLowerCase()]}` : ""));
  });
}
function think() {
  const x = infos[0], over = ending(at), p = line[at];
  const fits = x && (set.mode === "study" ? x.ply === at : true);
  const nice = n => n >= 1e6 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + " million" : n >= 1e3 ? Math.round(n / 1e3) + " thousand" : "" + n;
  let h = 50, t = "0.00";
  if (over && over.score !== "1/2-1/2") { h = over.score === "1-0" ? 100 : 0; t = over.score; }
  else if (over) t = "½–½";
  else if (fits) { t = text(x); h = x.mate ? (x.v > 0 ? 100 : 0) : 100 / (1 + Math.exp(-x.v / 180)); }
  $("score").textContent = t;
  $("fill").style.height = h + "%";
  $("bar").className = flipped ? "flip" : "";
  $("bar").setAttribute("aria-label", "Evaluation for White: " + t);
  $("facts").textContent = fits && !over ? `Depth ${x.depth}, ${nice(x.nodes)} positions, ${nice(x.nps)} a second` : over ? "Game over" : job && !job.stale ? "Thinking" : "Not thinking right now";
  $("pvs").replaceChildren(...(over ? [] : infos).filter(y => y && line[y.ply]).map(y => {
    let q = line[y.ply], out = [];
    for (const u of y.pv.slice(0, 12)) {
      const m = q.find(u);
      if (!m) break;
      out.push((q.white ? q.full + ". " : out.length ? "" : q.full + "... ") + q.san(m)); q = q.play(m);
    }
    const d = document.createElement("div"), b = document.createElement("b");
    d.className = "pv"; b.textContent = text(y); d.append(b, " " + out.join(" "));
    return d;
  }));
  const u = set.mode === "study" && fits && !over && x.pv[0];
  if (u !== arrow) {
    arrow = u;
    const c = n => { const s = seat(sqIndex(n)); return [(s & 7) + .5, (s >> 3) + .5]; };
    if (!u) $("arrow").innerHTML = "";
    else {
      const [x1, y1] = c(u), [x2, y2] = c(u.slice(2)), L = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
      $("arrow").innerHTML = `<path transform="translate(${x1} ${y1}) rotate(${a})" fill="#ff5a36" opacity=".8" d="M.25-.09H${L - .4}V-.27L${L} 0L${L - .4} .27V.09H.25Z"/>`;
    }
  }
}
let listed = "";
function list() {
  const key = game.start + sans.join(" ");
  if (key !== listed) {
    listed = key;
    const box = $("moves"), kids = [], p0 = line[0];
    if (!sans.length) { const p = document.createElement("p"); p.textContent = "Moves will appear here."; kids.push(p); }
    sans.forEach((s, i) => {
      const p = line[i];
      if (p.white || !i) { const n = document.createElement("span"); n.textContent = p.full + "."; kids.push(n); if (!p.white) kids.push(document.createElement("span")); }
      const b = document.createElement("button");
      b.textContent = s; b.dataset.i = i + 1; kids.push(b);
    });
    box.replaceChildren(...kids);
  }
  let cur = null;
  for (const b of $("moves").querySelectorAll("button")) { const on = +b.dataset.i === at; b.setAttribute("aria-current", on); if (on) cur = b; }
  const box = $("moves");
  if (cur) { const y = cur.offsetTop - box.offsetTop; if (y < box.scrollTop || y > box.scrollTop + box.clientHeight - 40) box.scrollTop = y - box.clientHeight / 2; }
}
function show() {
  const over = ending(), p = line[line.length - 1], who = p.white ? "White" : "Black";
  $("status").textContent = failed ? failed
    : set.mode === "study" ? (ending(at) || { text: `${line[at].white ? "White" : "Black"} to move. Move either side.` }).text
    : over ? over.text
    : !ready ? (engineTurn() ? "Stockfin moves as soon as it's ready." : "Your move.")
    : set.mode === "watch" ? (paused ? "Paused." : `Stockfin is thinking for ${who}.`)
    : engineTurn() ? (live ? "Stockfin is thinking." : "Press Forward or New game to go on.") : p.inCheck() ? "You're in check." : "Your move.";
  document.querySelectorAll("#modes button").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === set.mode));
  $("sideBox").hidden = $("levelBox").hidden = set.mode !== "play";
  $("timeBox").hidden = set.mode === "study";
  $("pause").hidden = set.mode !== "watch"; $("pause").textContent = paused ? "Go on" : "Pause"; $("pause").disabled = !!over;
  $("back").hidden = set.mode === "watch"; $("back").disabled = !game.moves.length;
  $("now").hidden = !(info && info.many && set.mode !== "study" && set.time >= 3000); $("now").disabled = !(job && !job.stale);
  $("first").disabled = $("prev").disabled = !at; $("next").disabled = $("last").disabled = at === line.length - 1;
  board(); think(); list();
}
function about() {
  $("about").textContent = !info ? "" : info.many ? `Stockfin 2.1 is running on ${info.threads} cores, inside this browser. Nothing is sent anywhere.`
    : "Stockfin 2.1 is running on 1 core, inside this browser. " + (many ? "" : "This site doesn't let pages use more; the downloaded version does.");
}

// ---------- moving pieces ----------
const under = e => {
  const r = $("board").getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8);
  return x < 0 || x > 7 || y < 0 || y > 7 ? -1 : seat(y * 8 + x);
};
const own = s => { const q = line[at].b[s]; return q && isWhite(q) === line[at].white; };
function attempt(from, to) {
  const ms = line[at].moves().filter(m => m.from === from && m.to === to);
  if (!ms.length) return false;
  picked = -1;
  if (ms.length === 1) human(sqName(from) + sqName(to));
  else {
    const box = document.createElement("div"), was = line[at];
    box.id = "promo";
    for (const k of "qrbn") {
      const b = document.createElement("button");
      b.innerHTML = piece(was.white ? k.toUpperCase() : k); b.setAttribute("aria-label", NAMES[k]);
      b.onclick = e => { e.stopPropagation(); box.remove(); if (line[at] === was && mayMove()) human(sqName(from) + sqName(to) + k); };
      box.append(b);
    }
    box.onclick = () => box.remove();
    box.onpointerdown = e => e.stopPropagation();
    $("board").append(box); box.firstChild.focus(); show();
  }
  return true;
}
function choose(s) {
  if (!mayMove()) { picked = -1; return board(); }
  if (picked >= 0 && picked !== s && attempt(picked, s)) return;
  picked = own(s) && picked !== s ? s : -1;
  board();
}
$("squares").addEventListener("pointerdown", e => {
  if (e.button) return;
  const s = under(e);
  if (s < 0 || !mayMove()) return;
  if (own(s)) {
    holding = { s, x: e.clientX, y: e.clientY, was: picked === s, moved: false, id: e.pointerId };
    picked = s; board();
    try { $("squares").setPointerCapture(e.pointerId); } catch {}
  } else holding = { s, id: e.pointerId, tap: true };
});
$("squares").addEventListener("pointermove", e => {
  const h = holding;
  if (!h || h.tap || h.id !== e.pointerId) return;
  if (!h.moved) {
    if (Math.hypot(e.clientX - h.x, e.clientY - h.y) < 6 || !line[at].b[h.s]) return;
    h.moved = true;
    h.el = document.createElement("div"); h.el.id = "drag"; h.el.innerHTML = piece(line[at].b[h.s]);
    $("board").append(h.el); board();
  }
  const r = $("board").getBoundingClientRect();
  h.el.style.left = (e.clientX - r.left) / r.width * 100 + "%"; h.el.style.top = (e.clientY - r.top) / r.height * 100 + "%";
});
const drop = e => {
  const h = holding;
  if (!h || h.id !== e.pointerId) return;
  holding = null;
  if (h.el) h.el.remove();
  if (e.type === "pointercancel") { picked = -1; return board(); }
  const s = under(e);
  if (h.moved) { if (s < 0 || s === h.s || !mayMove() || !attempt(h.s, s)) { if (s !== h.s) picked = -1; board(); } }
  else if (h.tap) { if (s === h.s) choose(s); }
  else if (h.was) { picked = -1; board(); }
};
$("squares").addEventListener("pointerup", drop);
$("squares").addEventListener("pointercancel", drop);
// keyboard: arrows walk the board, Enter picks and places
cells.forEach((c, i) => {
  c.tabIndex = i === 52 ? 0 : -1;
  c.onclick = e => { if (e.detail === 0) choose(seat(i)); };
  c.onkeydown = e => {
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const t = i + d;
    if (t >= 0 && t < 64 && (Math.abs(d) === 8 || t >> 3 === i >> 3)) { c.tabIndex = -1; cells[t].tabIndex = 0; cells[t].focus(); }
  };
});
addEventListener("keydown", e => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.key === "ArrowLeft") goTo(at - 1); else if (e.key === "ArrowRight") goTo(at + 1); else return;
  e.preventDefault();
});

// ---------- buttons ----------
$("modes").onclick = e => {
  const m = e.target.dataset.mode;
  if (!m || m === set.mode) return;
  halt(); set.mode = m; keep(); picked = -1; paused = false; live = true; infos = []; studied = "";
  if (m === "watch" && (!game.moves.length || ending())) return fresh();
  if (m !== "study") at = line.length - 1;
  // coming back to a game in progress: carry on as the side to move
  if (m === "play" && game.moves.length) { set.side = line[line.length - 1].white ? "w" : "b"; $("side").value = set.side; }
  step(); show();
};
$("new").onclick = () => { if (set.mode === "play") flipped = set.side === "b"; fresh(); };
$("pause").onclick = () => { paused = !paused; if (paused) halt(); step(); show(); };
$("back").onclick = () => {
  halt(); infos = [];
  game.moves.pop();
  if (set.mode === "play") { rebuild(); if (engineTurn() && game.moves.length) game.moves.pop(); }
  rebuild(); picked = -1; live = !(set.mode === "play" && engineTurn() && game.moves.length);
  save(); step(); show();
};
$("now").onclick = () => { if (job && !job.stale) say("stop"); };
$("flip").onclick = () => { flipped = !flipped; arrow = ""; show(); };
$("side").onchange = () => { set.side = $("side").value; keep(); flipped = set.side === "b"; arrow = ""; halt(); infos = []; live = true; at = line.length - 1; step(); show(); };
$("time").onchange = () => { set.time = +$("time").value; keep(); show(); };
$("level").onchange = () => { set.level = +$("level").value; keep(); };
$("hash").onchange = () => { set.hash = +$("hash").value; keep(); if (job) { halt(); step(); } };
$("cores").onchange = () => { set.cores = +$("cores").value; keep(); infos = []; boot(); };
$("moves").onclick = e => { if (e.target.dataset.i) goTo(+e.target.dataset.i); };
$("first").onclick = () => goTo(0);
$("prev").onclick = () => goTo(at - 1);
$("next").onclick = () => goTo(at + 1);
$("last").onclick = () => goTo(line.length - 1);

function pgn() {
  const end = ending(), me = "You", d = new Date(), names = set.mode === "watch" ? ["Stockfin 2.1", "Stockfin 2.1"] : set.mode === "study" ? ["?", "?"] : set.side === "w" ? [me, "Stockfin 2.1"] : ["Stockfin 2.1", me];
  const date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, 0)}.${String(d.getDate()).padStart(2, 0)}`, res = end ? end.score : "*";
  const tags = { Event: "Stockfin in the browser", Site: "?", Date: date, Round: "-", White: names[0], Black: names[1], Result: res };
  if (game.start !== START) { tags.SetUp = "1"; tags.FEN = game.start; }
  const body = sans.map((s, i) => (line[i].white ? line[i].full + ". " : i ? "" : line[i].full + "... ") + s).concat(res).join(" ");
  return Object.entries(tags).map(([k, v]) => `[${k} "${v}"]`).join("\n") + "\n\n" + body.replace(/(.{1,79})(\s|$)/g, "$1\n");
}
const copy = async (t, what) => {
  $("text").value = t;
  try { await navigator.clipboard.writeText(t); $("note").textContent = `${what} copied.`; }
  catch { $("text").focus(); $("text").select(); $("note").textContent = `Your browser blocked copying. The ${what} is in the box, ready to copy.`; }
};
$("fen").onclick = () => copy(line[at].fen(), "FEN");
$("pgn").onclick = () => copy(pgn(), "PGN");
$("use").onclick = () => {
  const t = $("text").value.trim();
  try {
    if (!t) throw Error("Paste a FEN or a PGN first.");
    if (/^[pnbrqkPNBRQK1-8]+\/[^\s]+\s*/.test(t) && t.split(/\s/)[0].split("/").length === 8) {
      const f = new Position(t).fen();
      if (set.mode === "play") { set.side = new Position(f).white ? "w" : "b"; $("side").value = set.side; flipped = set.side === "b"; }
      fresh(f);
    } else {
      const tag = t.match(/\[FEN\s+"([^"]+)"\]/i), from = tag ? new Position(tag[1]).fen() : START;
      let body = t.replace(/^\s*\[.*\]\s*$/gm, " ").replace(/\{[^}]*\}/g, " ").replace(/;.*$/gm, " ").replace(/\$\d+/g, " ");
      for (let old; old !== body;) { old = body; body = body.replace(/\([^()]*\)/g, " "); }
      let p = new Position(from);
      const out = [], tidy = s => s.replace(/[+#!?]/g, "").replace(/0/g, "O").replace(/=/, "");
      for (const w of body.replace(/\d+\s*\.+/g, " ").split(/\s+/)) {
        if (!w || /^(1-0|0-1|1\/2-1\/2|\*|½-½)$/.test(w) || w === "…") continue;
        const m = p.moves().find(m => tidy(p.san(m)) === tidy(w)) || (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(w) && p.find(w));
        if (!m) throw Error(`I can't read "${w.slice(0, 12)}" at move ${p.full}.`);
        out.push(sqName(m.from) + sqName(m.to) + m.promo); p = p.play(m);
      }
      if (!out.length) throw Error("I found no moves in that text.");
      if (set.mode === "play") { set.side = p.white ? "w" : "b"; $("side").value = set.side; flipped = set.side === "b"; }
      fresh(from, out);
    }
    $("note").textContent = "Loaded.";
  } catch (e) { $("note").textContent = e.message; }
};

// ---------- start ----------
const hot = self.claude && self.claude.hot;
const state = () => ({ game, mode: set.mode, side: set.side, flipped, at });
function save() { try { localStorage.setItem("stockfin-game", JSON.stringify(state())); } catch {} }
function restore(d) {
  if (!d || !d.game || !Array.isArray(d.game.moves)) return;
  try {
    new Position(d.game.start);
    game = { start: d.game.start, moves: d.game.moves };
    set.mode = d.mode || set.mode; set.side = d.side || set.side; flipped = !!d.flipped;
    rebuild();
    if (Number.isInteger(d.at) && set.mode === "study") at = Math.max(0, Math.min(line.length - 1, d.at));
  } catch { game = { start: START, moves: [] }; rebuild(); }
}
async function begin(d) {
  try { restore(JSON.parse(localStorage.getItem("stockfin-game"))); } catch {}
  restore(d);
  $("cores").replaceChildren(...Array.from({ length: many ? cores : 1 }, (_, i) => new Option(i + 1, i + 1)));
  $("side").value = set.side; $("time").value = set.time; $("level").value = set.level; $("cores").value = set.cores; $("hash").value = set.hash;
  for (const [id, v] of [["time", 1000], ["level", 0], ["hash", 64], ["side", "w"]]) if ($(id).selectedIndex < 0) { $(id).value = v; set[id] = $(id).value; }
  show();
  // static hosts without the two headers: let sw.js add them, once
  if (!many && self.isSecureContext && !hot && self === top && navigator.serviceWorker) {
    try {
      if (!sessionStorage.getItem("stockfin-sw")) {
        sessionStorage.setItem("stockfin-sw", "1");
        await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready;
        location.reload(); return;
      }
    } catch {}
  }
  boot();
}
if (hot && hot.snapshot) hot.snapshot(state);
if (hot && hot.ready) hot.ready(begin); else begin(hot && hot.data);
}
