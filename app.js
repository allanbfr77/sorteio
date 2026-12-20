(() => {
'use strict';

const LS = 'sorteio.v1';
const $ = s => document.querySelector(s);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- aleatório seguro ---------- */
function rnd(n) {
  const a = new Uint32Array(1), lim = Math.floor(4294967296 / n) * n;
  let x; do { crypto.getRandomValues(a); x = a[0]; } while (x >= lim);
  return x % n;
}

/* ---------- bolinhas ---------- */
const PAL = [
  ['#FFE55C', '#E6B23E', '#2a1d00', 'rgba(0,0,0,.25)'],
  ['#F8DB93', '#C98A2B', '#2a1d00', 'rgba(0,0,0,.25)'],
  ['#FFF7DA', '#D6C187', '#2a1d00', 'rgba(0,0,0,.2)'],
  ['#4a3f2c', '#13100a', '#FFD700', '#E6B23E'],
  ['#E6B23E', '#8a5a12', '#fff6d6', 'rgba(0,0,0,.3)'],
  ['#FFD700', '#B8860B', '#1c1400', 'rgba(0,0,0,.25)'],
];
const pal = n => PAL[n % PAL.length];
function ballEl(n, cls) {           // n = número exibido (1..N)
  const p = pal(n), b = el('span', 'bf' + (n > 99 ? ' sm' : '') + (cls ? ' ' + cls : ''), n);
  b.style.cssText = `--b0:${p[0]};--b1:${p[1]};--tx:${p[2]};--bd:${p[3]}`;
  return b;
}

/* ---------- estado ---------- */
let draft = { title: '', sizeMode: '2', customSize: 5, teams: 4, maxGames: '', text: '' };
let run = null;               // { cfg, plan, order:[bola,...] }
let busy = false, auto = false, curTab = 'config';

function save() { try { localStorage.setItem(LS, JSON.stringify({ draft, run: run && { cfg: run.cfg, order: run.order, assign: run.assign } })); } catch (e) {} }
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(LS) || 'null');
    if (!d) return;
    if (d.draft) draft = Object.assign(draft, d.draft);
    if (d.run && d.run.cfg && d.run.assign) run = { cfg: d.run.cfg, plan: buildPlan(d.run.cfg), order: d.run.order || [], assign: d.run.assign };
  } catch (e) {}
}

/* ---------- plano: colunas (jogos) > equipes > posições ---------- */
function buildPlan(cfg) {
  const P = cfg.players.length, K = cfg.size, T = cfg.teams, cap = K * T;
  let G = Math.ceil(P / cap);
  if (cfg.maxGames) G = Math.min(G, cfg.maxGames);
  const cols = []; let slot = 0, left = P;
  const range = (a, n) => Array.from({ length: n }, (_, i) => a + i);
  for (let g = 0; g < G; g++) {
    let n = Math.min(cap, left); left -= n;
    const teams = [];
    while (n > 0) { const c = Math.min(K, n); n -= c; teams.push({ name: 'Equipe ' + (teams.length + 1), slots: range(slot, c) }); slot += c; }
    cols.push({ label: 'Jogo ' + (g + 1), teams });
  }
  if (left > 0) { cols.push({ label: 'Reservas', reserve: true, teams: [{ name: 'Reservas', slots: range(slot, left) }] }); slot += left; }
  // ordem do sorteio: posição 1 de todas as equipes do jogo, depois posição 2, etc.
  const order = [], teamOf = new Array(slot).fill(-1), teamSlots = [];
  cols.forEach(col => {
    if (col.reserve) { col.teams[0].slots.forEach(i => order.push(i)); return; }
    const base = teamSlots.length;
    col.teams.forEach((t, ti) => { teamSlots.push(t.slots); t.slots.forEach(i => teamOf[i] = base + ti); });
    for (let p = 0; p < K; p++) col.teams.forEach(t => { if (t.slots[p] !== undefined) order.push(t.slots[p]); });
  });
  const rank = new Array(slot); order.forEach((s, r) => rank[s] = r);
  return { cols, total: slot, games: G, order, rank, teamOf, teamSlots };
}

// Distribui jogadores nas vagas evitando ao máximo repetir duplas de companheiros entre jogos.
function buildAssign(plan, P) {
  const assign = Array.from({ length: P }, (_, i) => i);
  for (let i = P - 1; i > 0; i--) { const j = rnd(i + 1); [assign[i], assign[j]] = [assign[j], assign[i]]; }
  const cnt = new Uint16Array(P * P), { teamOf, teamSlots } = plan;
  let cost = 0;
  teamSlots.forEach(sl => { for (let a = 0; a < sl.length; a++) for (let b = a + 1; b < sl.length; b++) {
    const x = assign[sl[a]], y = assign[sl[b]]; cost += cnt[x * P + y]; cnt[x * P + y]++; cnt[y * P + x]++; } });
  const adj = (t, self, p, sign) => {
    if (t < 0) return 0; let d = 0;
    for (const s of teamSlots[t]) { if (s === self) continue; const q = assign[s], c = cnt[p * P + q];
      if (sign < 0) { d -= c - 1; cnt[p * P + q]--; cnt[q * P + p]--; } else { d += c; cnt[p * P + q]++; cnt[q * P + p]++; } }
    return d;
  };
  const iters = Math.min(150000, 2500 * P);
  for (let it = 0; it < iters && cost > 0; it++) {
    const s1 = rnd(P), s2 = rnd(P), t1 = teamOf[s1], t2 = teamOf[s2];
    if (s1 === s2 || t1 === t2) continue;
    const a = assign[s1], b = assign[s2];
    let d = adj(t1, s1, a, -1) + adj(t2, s2, b, -1);
    assign[s1] = b; assign[s2] = a;
    d += adj(t1, s1, b, 1) + adj(t2, s2, a, 1);
    if (d > 0) { adj(t1, s1, b, -1); adj(t2, s2, a, -1); assign[s1] = a; assign[s2] = b; adj(t1, s1, a, 1); adj(t2, s2, b, 1); }
    else cost += d;
  }
  return { assign, repeats: cost };
}
function newRun(cfg) {
  const plan = buildPlan(cfg), r = buildAssign(plan, cfg.players.length);
  return { cfg, plan, order: [], assign: r.assign, repeats: r.repeats };
}

function formatName(k) { return k === 2 ? 'Duplas' : k === 3 ? 'Trios' : k === 4 ? 'Squads' : `Equipes de ${k}`; }

/* ---------- abas ---------- */
function showTab(t) {
  curTab = t;
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + t));
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  if (t === 'result') renderResult();
  if (t === 'draw') cage.start(); else cage.stop();
  window.scrollTo(0, 0);
}
function updateTabs() {
  const has = !!run, done = has && run.order.length === run.plan.total;
  document.querySelector('[data-tab=draw]').disabled = !has;
  document.querySelector('[data-tab=result]').disabled = !done;
}
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { if (!b.disabled) { if (b.dataset.tab !== 'draw') auto = false; showTab(b.dataset.tab); } });

/* ---------- configuração ---------- */
const F = { title: $('#title'), custom: $('#customSize'), teams: $('#teams'), maxGames: $('#maxGames'), players: $('#players') };

function readCfg() {
  const players = F.players.value.split('\n').map(s => s.trim()).filter(Boolean);
  const size = draft.sizeMode === 'x' ? Math.max(1, parseInt(F.custom.value) || 1) : parseInt(draft.sizeMode);
  const teams = Math.max(1, parseInt(F.teams.value) || 1);
  const mg = parseInt(F.maxGames.value);
  return { title: F.title.value.trim(), size, teams, maxGames: mg > 0 ? mg : 0, players };
}

function refreshConfig() {
  const cfg = readCfg(), plan = buildPlan(cfg), P = cfg.players.length;
  draft = { title: F.title.value, sizeMode: draft.sizeMode, customSize: F.custom.value, teams: F.teams.value, maxGames: F.maxGames.value, text: F.players.value };
  save();
  $('#count').textContent = P + (P === 1 ? ' jogador' : ' jogadores');

  const nTeams = plan.cols.filter(c => !c.reserve).reduce((a, c) => a + c.teams.length, 0);
  const reserves = plan.cols.filter(c => c.reserve).reduce((a, c) => a + c.teams[0].slots.length, 0);
  $('#summary').innerHTML = '';
  [[P, 'jogadores'], [plan.games, plan.games === 1 ? 'jogo' : 'jogos'], [nTeams, nTeams === 1 ? 'equipe' : 'equipes']].forEach(([v, l]) => {
    const s = el('div', 'stat'); s.append(el('b', '', v), el('span', '', l)); $('#summary').append(s);
  });

  const w = $('#warnings'); w.innerHTML = '';
  const add = (t, bad) => w.append(el('div', 'warn' + (bad ? ' bad' : ''), t));
  if (!P) add('Adicione ao menos um jogador.', true);
  const incomplete = plan.cols.filter(c => !c.reserve).flatMap(c => c.teams.map(t => ({ c, t }))).filter(x => x.t.slots.length < cfg.size);
  if (incomplete.length) add(`${incomplete[0].c.label}, ${incomplete[0].t.name} ficará com ${incomplete[0].t.slots.length} de ${cfg.size} jogadores.`);
  if (reserves) add(`${reserves} jogador(es) vão para as reservas (limite de jogos).`);
  const seen = new Map(); cfg.players.forEach(p => seen.set(p.toLowerCase(), (seen.get(p.toLowerCase()) || 0) + 1));
  const dups = [...seen].filter(([, n]) => n > 1).map(([k]) => k);
  if (dups.length) add('Nomes repetidos: ' + dups.slice(0, 5).join(', ') + (dups.length > 5 ? '…' : ''));

  const pv = $('#preview'); pv.innerHTML = '';
  cfg.players.forEach((name, i) => { const c = el('div', 'chip'); c.append(ballEl(i + 1), el('span', '', name)); pv.append(c); });
  $('#btnStart').disabled = !P;
}

function initConfig() {
  F.title.value = draft.title; F.teams.value = draft.teams; F.maxGames.value = draft.maxGames; F.custom.value = draft.customSize; F.players.value = draft.text;
  const setSeg = () => {
    document.querySelectorAll('#sizeSeg button').forEach(b => b.classList.toggle('on', b.dataset.size === draft.sizeMode));
    F.custom.classList.toggle('hidden', draft.sizeMode !== 'x');
  };
  setSeg();
  document.querySelectorAll('#sizeSeg button').forEach(b => b.onclick = () => { draft.sizeMode = b.dataset.size; setSeg(); refreshConfig(); });
  Object.values(F).forEach(i => i.addEventListener('input', refreshConfig));
  $('#btnExample').onclick = () => {
    F.players.value = ['Ana', 'Bruno', 'Carla', 'Diego', 'Eduarda', 'Felipe', 'Gabriela', 'Henrique', 'Isabela', 'João', 'Karina', 'Lucas', 'Mariana', 'Nicolas', 'Olívia', 'Pedro', 'Quésia', 'Rafael', 'Sofia', 'Tiago', 'Úrsula', 'Victor', 'Wesley', 'Yasmin'].join('\n');
    refreshConfig();
  };
  $('#btnClear').onclick = () => { F.players.value = ''; refreshConfig(); };
  $('#btnStart').onclick = () => {
    const cfg = readCfg(); if (!cfg.players.length) return;
    if (run && run.order.length && !confirm('Já existe um sorteio. Iniciar um novo apaga o atual. Continuar?')) return;
    run = newRun(cfg);
    save(); setupDraw(); showTab('draw');
  };
  refreshConfig();
}

/* ---------- quadro ---------- */
function slotFilled(slot, i, mode) {
  const ball = run.plan.rank[i] < run.order.length ? run.assign[i] : undefined;
  slot.innerHTML = '';
  if (ball === undefined) { slot.classList.remove('filled'); return; }
  slot.classList.add('filled');
  if (mode === 'num') slot.append(ballEl(ball + 1));
  else { slot.append(ballEl(ball + 1), el('span', 'nm', run.cfg.players[ball])); }
}
function renderBoard(container, mode) {
  container.innerHTML = '';
  run.plan.cols.forEach(col => {
    const c = el('div', 'col' + (col.reserve ? ' reserve' : ''));
    c.append(el('div', 'col-h', col.label));
    col.teams.forEach(t => {
      const tm = el('div', 'team');
      if (!col.reserve) tm.append(el('div', 'team-h', t.name));
      const sl = el('div', 'slots');
      t.slots.forEach(i => { const s = el('div', 'slot'); s.dataset.i = i; slotFilled(s, i, mode); sl.append(s); });
      tm.append(sl); c.append(tm);
    });
    container.append(c);
  });
}
function markNext() {
  document.querySelectorAll('#boardNum .slot.next').forEach(s => s.classList.remove('next'));
  const s = $(`#boardNum .slot[data-i="${run.plan.order[run.order.length]}"]`);
  if (s) s.classList.add('next');
}

/* ---------- gaiola (física das bolinhas) ---------- */
class Cage {
  constructor(canvas, size) {
    this.c = canvas; this.size = size;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.height = size * dpr; canvas.style.width = canvas.style.height = size + 'px';
    this.ctx = canvas.getContext('2d'); this.ctx.scale(dpr, dpr);
    this.cx = this.cy = size / 2; this.R = size / 2 - 16;
    this.balls = []; this.rot = 0; this.raf = 0;
  }
  setBalls(nums) {
    const n = nums.length, R = this.R;
    const r = Math.max(6, Math.min(30, R * Math.sqrt(0.42 / Math.max(n, 1))));
    this.r = r;
    this.balls = nums.map(num => {
      const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * (R - r - 4);
      return { num, r, x: this.cx + Math.cos(a) * d, y: this.cy + Math.sin(a) * d, vx: (Math.random() - .5) * 4, vy: (Math.random() - .5) * 4 };
    });
  }
  take(i) { return this.balls.splice(i, 1)[0]; }
  start() { if (!this.raf) { const f = () => { this.step(); this.draw(); this.raf = requestAnimationFrame(f); }; this.raf = requestAnimationFrame(f); } }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  step() {
    const { cx, cy, R, balls } = this;
    this.rot += 0.012;
    for (let s = 0; s < 2; s++) {
      for (const b of balls) {
        b.vy += 0.2;
        if (b.y > cy + R * 0.3) { b.vy -= 0.38 + Math.random() * 0.45; b.vx += (Math.random() - .5) * 0.9; }   // jato de ar
        const sp = Math.hypot(b.vx, b.vy); if (sp > 9) { b.vx *= 9 / sp; b.vy *= 9 / sp; }
        b.x += b.vx; b.y += b.vy; b.vx *= 0.997; b.vy *= 0.997;
        const dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy), m = R - b.r;
        if (d > m) {
          const nx = dx / d, ny = dy / d; b.x = cx + nx * m; b.y = cy + ny * m;
          const vn = b.vx * nx + b.vy * ny;
          if (vn > 0) { b.vx -= 1.65 * vn * nx; b.vy -= 1.65 * vn * ny; }
          b.vx += -ny * 0.09; b.vy += nx * 0.09;    // arrasto da gaiola girando
        }
      }
      for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i], b = balls[j], dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r, d2 = dx * dx + dy * dy;
        if (d2 < min * min && d2 > 0.0001) {
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, ov = (min - d) / 2;
          a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv < 0) { const j2 = -rv * 0.95; a.vx -= j2 * nx; a.vy -= j2 * ny; b.vx += j2 * nx; b.vy += j2 * ny; }
        }
      }
    }
  }
  draw() {
    const g = this.ctx, { cx, cy, R, size } = this;
    g.clearRect(0, 0, size, size);
    // vidro
    const bg = g.createRadialGradient(cx, cy - R * .2, R * .1, cx, cy, R);
    bg.addColorStop(0, 'rgba(60,48,26,.55)'); bg.addColorStop(1, 'rgba(8,7,6,.9)');
    g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fillStyle = bg; g.fill();
    // pás giratórias
    g.save(); g.translate(cx, cy); g.rotate(this.rot);
    g.strokeStyle = 'rgba(230,178,62,.18)'; g.lineWidth = 3; g.lineCap = 'round';
    for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(R - 4, 0); g.lineTo(R - 34, 0); g.stroke(); }
    g.restore();
    // bolinhas
    [...this.balls].sort((a, b) => a.y - b.y).forEach(b => this.ball(b));
    // aro
    const rg = g.createLinearGradient(0, 0, size, size);
    rg.addColorStop(0, '#FFE98A'); rg.addColorStop(.5, '#B8860B'); rg.addColorStop(1, '#FFD700');
    g.lineWidth = 9; g.strokeStyle = rg; g.beginPath(); g.arc(cx, cy, R + 4, 0, 7); g.stroke();
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(cx, cy, R - .5, 0, 7); g.stroke();
    // brilho do vidro
    g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(cx, cy, R - 10, Math.PI * 1.1, Math.PI * 1.45); g.stroke();
    // eixo
    g.fillStyle = rg; g.beginPath(); g.arc(cx, cy, 7, 0, 7); g.fill();
  }
  ball(b) {
    const g = this.ctx, p = pal(b.num + 1);
    const gr = g.createRadialGradient(b.x - b.r * .3, b.y - b.r * .35, b.r * .1, b.x, b.y, b.r);
    gr.addColorStop(0, p[0]); gr.addColorStop(1, p[1]);
    g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7); g.fillStyle = gr; g.fill();
    g.lineWidth = 1; g.strokeStyle = p[3]; g.stroke();
    g.beginPath(); g.arc(b.x - b.r * .35, b.y - b.r * .4, b.r * .22, 0, 7); g.fillStyle = 'rgba(255,255,255,.55)'; g.fill();
    if (b.r >= 9) {
      const t = String(b.num + 1);
      g.fillStyle = p[2]; g.font = `800 ${Math.round(b.r * (t.length > 2 ? .75 : t.length > 1 ? .95 : 1.15))}px Inter,sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, b.x, b.y + 1);
    }
  }
}
const cage = new Cage($('#cage'), 420);

/* ---------- sorteio ---------- */
function updateProgress() {
  const P = run.plan.total, n = run.order.length;
  $('#progTitle').textContent = run.cfg.title || 'Sorteio';
  $('#progNum').textContent = `${n} / ${P} bolinhas`;
  $('#progBar').style.width = (P ? n / P * 100 : 0) + '%';
  const done = n === P;
  $('#cageEmpty').classList.toggle('hidden', !done);
  $('#btnNext').disabled = done || busy || auto;
  $('#btnAuto').disabled = done || (busy && !auto);
  $('#btnAuto').textContent = auto ? 'Pausar' : 'Sortear tudo';
  $('#btnSeeResult').classList.toggle('hidden', !done);
  $('#btnNext').classList.toggle('hidden', done);
  $('#btnAuto').classList.toggle('hidden', done);
  const last = run.order[n - 1];
  $('#lastBall').textContent = last === undefined ? '—' : 'Nº ' + (last + 1);
  markNext(); updateTabs();
}

function setupDraw() {
  auto = false; busy = false;
  const drawn = new Set(run.order);
  cage.setBalls(run.cfg.players.map((_, i) => i).filter(i => !drawn.has(i)));
  renderBoard($('#boardNum'), 'num');
  updateProgress();
}

function center(r) { return [r.left + r.width / 2, r.top + r.height / 2]; }

async function drawOne() {
  const dur = auto ? 380 : 1900;
  if (busy || !run || !cage.balls.length) return;
  busy = true; updateProgress();
  const idx = run.plan.order[run.order.length], want = run.assign[idx];
  const slot = $(`#boardNum .slot[data-i="${idx}"]`);
  slot.scrollIntoView({ block: 'nearest', inline: 'nearest' });

  const b = cage.take(cage.balls.findIndex(x => x.num === want));
  run.order.push(b.num); save();

  const cr = cage.c.getBoundingClientRect(), k = cr.width / cage.size;
  const x0 = cr.left + b.x * k, y0 = cr.top + b.y * k, s0 = (2 * b.r * k) / 56;
  const [x1, y1] = center($('#tray').getBoundingClientRect());
  const [x2, y2] = center(slot.getBoundingClientRect());
  const s2 = slot.getBoundingClientRect().width / 56;

  const fly = ballEl(b.num + 1, 'fly');
  document.body.append(fly);
  const T = (x, y, s) => `translate(${x - 28}px,${y - 28}px) scale(${s})`;
  const anim = fly.animate([
    { transform: T(x0, y0, s0), offset: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
    { transform: T(x1, y1, 1.7), offset: .36 },
    { transform: T(x1, y1, 1.7), offset: .62, easing: 'cubic-bezier(.55,0,.25,1)' },
    { transform: T(x2, y2, s2), offset: 1 },
  ], { duration: dur, fill: 'forwards' });
  $('#lastBall').textContent = 'Nº ' + (b.num + 1);
  await anim.finished.catch(() => {});
  fly.remove();
  slotFilled(slot, idx, 'num');
  const nb = slot.firstChild; if (nb) nb.classList.add('land');
  busy = false;
  updateProgress();
  if (run.order.length === run.plan.total) { auto = false; updateProgress(); await sleep(dur < 1000 ? 800 : 1800); if (curTab === 'draw' && run.order.length === run.plan.total) showTab('result'); }
}

async function drawAll() {
  if (auto) { auto = false; updateProgress(); return; }
  auto = true; updateProgress();
  while (auto && run.order.length < run.plan.total) { await drawOne(); await sleep(40); }
  auto = false; if (run) updateProgress();
}

$('#btnNext').onclick = drawOne;
$('#btnAuto').onclick = drawAll;
$('#btnSeeResult').onclick = () => showTab('result');
$('#btnRestart').onclick = () => { if (run.order.length && !confirm('Reiniciar o sorteio atual?')) return; redo(); };
document.addEventListener('keydown', e => {
  if (e.code === 'Space' && curTab === 'draw' && !/INPUT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); if (!auto) drawOne(); }
});
function redo() { run = newRun(run.cfg); save(); setupDraw(); showTab('draw'); }

/* ---------- resultado ---------- */
function assigned(i) { return run.cfg.players[run.assign[i]]; }
function subtitle() {
  const c = run.cfg, g = run.plan.games;
  return `${formatName(c.size)} · ${g} ${g === 1 ? 'jogo' : 'jogos'} · ${c.players.length} jogadores`;
}
function renderResult() {
  if (!run) return;
  $('#resTitle').textContent = run.cfg.title || 'Resultado do sorteio';
  $('#resSub').textContent = subtitle() + (run.repeats ? ` · ${run.repeats} repetição(ões) de dupla inevitável(is)` : '');
  renderBoard($('#boardName'), 'name');
}
$('#btnRedo').onclick = () => { if (confirm('Refazer o sorteio com os mesmos jogadores?')) redo(); };
$('#btnNew').onclick = () => showTab('config');

function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2000); }

function buildText() {
  const L = [(run.cfg.title || 'Sorteio').toUpperCase(), subtitle(), ''];
  run.plan.cols.forEach(col => {
    L.push(col.label.toUpperCase());
    col.teams.forEach(t => {
      const names = t.slots.map(assigned);
      L.push(col.reserve ? names.join(', ') : `${t.name}: ${names.join(' + ')}`);
    });
    L.push('');
  });
  return L.join('\n').trim() + '\n';
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const fileBase = () => (run.cfg.title || 'sorteio').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sorteio';

$('#btnTxt').onclick = () => { download(new Blob([buildText()], { type: 'text/plain;charset=utf-8' }), fileBase() + '.txt'); toast('Texto salvo'); };
$('#btnCopyTxt').onclick = async () => {
  const t = buildText();
  try { await navigator.clipboard.writeText(t); }
  catch (e) { const a = el('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
  toast('Texto copiado');
};

/* ---------- imagem (PNG) ---------- */
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function fit(g, text, maxW, px, weight) {
  let s = px; g.font = `${weight} ${s}px Inter,Segoe UI,Arial,sans-serif`;
  while (g.measureText(text).width > maxW && s > 16) { s -= 1; g.font = `${weight} ${s}px Inter,Segoe UI,Arial,sans-serif`; }
  if (g.measureText(text).width > maxW) { while (text.length > 1 && g.measureText(text + '…').width > maxW) text = text.slice(0, -1); text += '…'; }
  return text;
}
async function buildImage() {
  if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) {} }
  const cols = run.plan.cols, CW = 400, GAP = 30, PAD = 70, ROW = 42, SERIF = 'Cinzel,Georgia,serif';
  const perRow = Math.min(cols.length, 4);
  const cardH = col => 76 + col.teams.reduce((a, t) => a + (col.reserve ? 0 : 38) + t.slots.length * ROW + 18, 0) + 10;
  const rows = []; for (let i = 0; i < cols.length; i += perRow) rows.push(cols.slice(i, i + perRow));
  const W = Math.max(900, PAD * 2 + perRow * CW + (perRow - 1) * GAP);
  const rowHs = rows.map(r => Math.max(...r.map(cardH)));
  const H = 190 + rowHs.reduce((a, h) => a + h, 0) + (rows.length - 1) * GAP + 90;
  const S = (W * H * 4 > 120e6) ? 1 : 2;

  const cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
  const g = cv.getContext('2d'); g.scale(S, S);
  g.fillStyle = '#080706'; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, 0, 0, W / 2, 0, W * .7);
  glow.addColorStop(0, 'rgba(230,178,62,.22)'); glow.addColorStop(1, 'rgba(230,178,62,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(230,178,62,.5)'; g.lineWidth = 2; rr(g, 20, 20, W - 40, H - 40, 18); g.stroke();

  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const tt = (run.cfg.title || 'Sorteio').toUpperCase();
  g.fillStyle = '#FFD700'; let fs = 46; g.font = `700 ${fs}px ${SERIF}`;
  while (g.measureText(tt).width > W - 160 && fs > 24) { fs -= 2; g.font = `700 ${fs}px ${SERIF}`; }
  g.fillText(tt, W / 2, 100);
  g.fillStyle = '#9a8f74'; g.font = '500 20px Inter,Segoe UI,Arial,sans-serif';
  g.fillText(subtitle(), W / 2, 136);

  let y = 170;
  rows.forEach((r, ri) => {
    const rowW = r.length * CW + (r.length - 1) * GAP; let x = (W - rowW) / 2;
    r.forEach(col => {
      const h = cardH(col);
      const bg = g.createLinearGradient(0, y, 0, y + h); bg.addColorStop(0, '#1a160e'); bg.addColorStop(1, '#100d08');
      rr(g, x, y, CW, h, 16); g.fillStyle = bg; g.fill(); g.strokeStyle = 'rgba(230,178,62,.3)'; g.lineWidth = 1.5; g.stroke();
      g.textAlign = 'center'; g.fillStyle = col.reserve ? '#9a8f74' : '#FFD700'; g.font = `700 22px ${SERIF}`;
      g.fillText(col.label.toUpperCase(), x + CW / 2, y + 42);
      g.strokeStyle = 'rgba(230,178,62,.25)'; g.beginPath(); g.moveTo(x + 24, y + 58); g.lineTo(x + CW - 24, y + 58); g.stroke();
      let cy = y + 76;
      col.teams.forEach(t => {
        if (!col.reserve) { g.textAlign = 'left'; g.fillStyle = '#E6B23E'; g.font = '700 14px Inter,Segoe UI,Arial,sans-serif'; g.fillText(t.name.toUpperCase().split('').join('\u200A'), x + 24, cy + 18); cy += 38; }
        t.slots.forEach(i => {
          const ball = run.assign[i], p = pal(ball + 1);
          rr(g, x + 20, cy, CW - 40, ROW - 6, 10); g.fillStyle = '#0a0806'; g.fill();
          const bx = x + 42, by = cy + (ROW - 6) / 2;
          const gr = g.createRadialGradient(bx - 4, by - 5, 2, bx, by, 14); gr.addColorStop(0, p[0]); gr.addColorStop(1, p[1]);
          g.beginPath(); g.arc(bx, by, 14, 0, 7); g.fillStyle = gr; g.fill(); g.strokeStyle = p[3]; g.lineWidth = 1; g.stroke();
          g.fillStyle = p[2]; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${ball + 1 > 99 ? 9 : ball + 1 > 9 ? 12 : 14}px Inter,Segoe UI,Arial,sans-serif`; g.fillText(ball + 1, bx, by + 1);
          g.textAlign = 'left'; g.fillStyle = '#f4ecd4';
          const nm = fit(g, run.cfg.players[ball], CW - 40 - 56, 21, 500); g.fillText(nm, x + 66, by + 1);
          g.textBaseline = 'alphabetic';
          cy += ROW;
        });
        cy += 18;
      });
      x += CW + GAP;
    });
    y += rowHs[ri] + GAP;
  });
  g.textAlign = 'center'; g.fillStyle = 'rgba(154,143,116,.8)'; g.font = '500 15px Inter,Segoe UI,Arial,sans-serif';
  g.fillText(new Date().toLocaleDateString('pt-BR'), W / 2, H - 44);
  return cv;
}
$('#btnPng').onclick = async () => {
  const cv = await buildImage();
  cv.toBlob(b => { download(b, fileBase() + '.png'); toast('Imagem salva'); }, 'image/png');
};
$('#btnCopyImg').onclick = async () => {
  try {
    const cv = await buildImage();
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Imagem copiada');
  } catch (e) { toast('Não foi possível copiar. Use "Baixar imagem".'); }
};

/* ---------- início ---------- */
load();
initConfig();
if (run) {
  setupDraw();
  showTab(run.order.length === run.plan.total ? 'result' : 'draw');
} else showTab('config');
updateTabs();
})();
