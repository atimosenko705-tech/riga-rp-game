/* ============================================================
   RIGA RP — CITY LIFE  (part 1: core, world, AI, economy)
   GTA-style open world roleplay game. HTML5 Canvas, no backend.
   ============================================================ */
'use strict';

/* ================= helpers ================= */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
const angTo = (x1, y1, x2, y2) => Math.atan2(y2 - y1, x2 - x1);
const normAng = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const fmt$ = n => '$' + Math.round(n).toLocaleString('en-US');

/* ================= audio (tiny synth) ================= */
let AC = null;
function ensureAudio() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } }
function beep(freq, dur, type = 'square', vol = 0.06, slide = 0) {
  if (!AC) return;
  try {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.linearRampToValueAtTime(Math.max(40, freq + slide), AC.currentTime + dur);
    g.gain.value = vol; g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
    o.connect(g); g.connect(AC.destination);
    o.start(); o.stop(AC.currentTime + dur);
  } catch (e) {}
}
const sfx = {
  shot: () => beep(320, 0.09, 'sawtooth', 0.05, -200),
  punch: () => beep(140, 0.08, 'square', 0.05, -60),
  cash: () => { beep(880, 0.08, 'sine', 0.07); setTimeout(() => beep(1320, 0.12, 'sine', 0.07), 70); },
  honk: () => beep(400, 0.25, 'square', 0.07),
  hit: () => beep(200, 0.1, 'triangle', 0.06, -80),
  siren: () => beep(700, 0.3, 'sine', 0.03, 300),
  levelup: () => { beep(660, 0.1, 'sine', 0.08); setTimeout(() => beep(880, 0.1, 'sine', 0.08), 90); setTimeout(() => beep(1100, 0.18, 'sine', 0.08), 180); },
};

/* ================= persistence ================= */
const LS_USERS = 'rigarp_users_v1', LS_SESSION = 'rigarp_session_v1';
function loadUsers() { try { return JSON.parse(localStorage.getItem(LS_USERS)) || {}; } catch (e) { return {}; } }
function saveUsers(u) { try { localStorage.setItem(LS_USERS, JSON.stringify(u)); } catch (e) {} }
function hashPw(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return 'h' + h.toString(36); }
function defaultSave() {
  return { skin: 'A', clothes: 'A', job: 'none', wallet: 500, bank: 0, xp: 0, wanted: 0, hp: 100, ap: 0,
    x: 1800, y: 1300, biz: {}, playtime: 0, created: Date.now() };
}

/* ================= skins (player-provided PNG sprites) =================
   skin_X.png = character select portraits (exactly user's art, 32x48)
   {gender}_frame_{front|side|back}.png = direction views from skins_directions.png
   {gender}_cl_{A|B|C|D}.png = clothes variants (front view)
   walk_frames_sheet.png (optional) = 6 walk frames, cut in code at runtime
   If a file is missing, a placeholder with the filename is shown instead — no self-drawn characters. */
const SKIN_DIR = 'assets/characters/';
const SKINS = {
  A: { file: 'assets/characters/skin_A.png', name: 'Boy Orange',       gender: 'boy',  spd: 5, str: 5, drv: 5, desc: 'Balanced Riga guy. Good at everything.' },
  B: { file: 'assets/characters/skin_B.png', name: 'Boy Mohawk Green', gender: 'boy',  spd: 7, str: 4, drv: 5, desc: 'Fastest legs in the city. Great escape artist.' },
  C: { file: 'assets/characters/skin_C.png', name: 'Man Bald',         gender: 'boy',  spd: 3, str: 8, drv: 4, desc: 'Huge strength, devastating punches.' },
  D: { file: 'assets/characters/skin_D.png', name: 'Old Man',          gender: 'boy',  spd: 4, str: 4, drv: 8, desc: '30 years behind the wheel. Driving master.' },
  E: { file: 'assets/characters/skin_E.png', name: 'Girl Red Hair',    gender: 'girl', spd: 6, str: 3, drv: 7, desc: 'Cool head, fast hands, great driver.' },
  F: { file: 'assets/characters/skin_F.png', name: 'Girl Ponytail',    gender: 'girl', spd: 6, str: 7, drv: 6, desc: 'Grew up on Maskavas street. Tough and quick.' },
  G: { file: 'assets/characters/skin_G.png', name: 'Girl Brown Hair',  gender: 'girl', spd: 5, str: 5, drv: 6, desc: 'Riga student. Sharp mind, fair driver.' },
  H: { file: 'assets/characters/skin_H.png', name: 'Girl Blonde Bun',  gender: 'girl', spd: 4, str: 6, drv: 7, desc: 'Calm and steady. Never loses the car.' },
};
const SKIN_IDS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const CLOTHES = {
  A: { name: 'Striped Sweater', job: null },
  B: { name: 'Orange Jacket', job: null },
  C: { name: 'Medic Uniform', job: 'medic' },
  D: { name: 'Police Uniform', job: 'police' },
};
const CLOTHES_IDS = ['A', 'B', 'C', 'D'];
const SPR_W = 32, SPR_H = 48;
const SPR = { frames: {}, clothes: {}, skins: {}, walkSheet: null, walkFrames: null, missing: {} };
function loadSkinAssets() {
  const load = (key, src, store) => {
    const im = new Image();
    im.onload = () => { store[key] = im; };
    im.onerror = () => { SPR.missing[key] = src; };
    im.src = src;
  };
  for (const id of SKIN_IDS) load('skin_' + id, SKINS[id].file, SPR.skins);
  for (const g of ['boy', 'girl']) {
    for (const d of ['front', 'side', 'back']) load(g + '_' + d, SKIN_DIR + g + '_frame_' + d + '.png', SPR.frames);
    for (const cl of CLOTHES_IDS) load(g + '_cl_' + cl, SKIN_DIR + g + '_cl_' + cl + '.png', SPR.clothes);
  }
  const ws = new Image();
  ws.onload = () => {
    SPR.walkSheet = ws;
    SPR.walkFrames = [];
    for (let i = 0; i < 6; i++) SPR.walkFrames.push({ sx: (i % 3) * (ws.width / 3), sy: Math.floor(i / 3) * (ws.height / 2), sw: ws.width / 3, sh: ws.height / 2 });
  };
  ws.onerror = () => { SPR.walkSheet = null; };
  ws.src = SKIN_DIR + 'walk_frames_sheet.png';
}
function pickCharFrame(gender, dir, clothes) {
  let img = null, flip = false;
  if (dir === 'left') { img = SPR.frames[gender + '_side']; flip = true; }
  else if (dir === 'right') img = SPR.frames[gender + '_side'];
  else if (dir === 'up') img = SPR.frames[gender + '_back'];
  else img = SPR.frames[gender + '_front'];
  if (clothes && clothes !== 'A' && (dir === 'down' || !dir)) {
    const cv = SPR.clothes[gender + '_cl_' + clothes];
    if (cv) img = cv;
  }
  return { img, flip };
}

/* ================= jobs ================= */
const JOBS = [
  { id: 'none', name: 'Unemployed', salary: 0, desc: 'Free roam. No salary, no duties.' },
  { id: 'taxi', name: 'Taxi Driver', salary: 0, desc: 'Drive a taxi. Pick up passengers (yellow markers), drop them at the destination for cash based on distance.' },
  { id: 'police', name: 'Policeman', salary: 150, desc: 'Salary every minute. Your wanted level decays 2x faster. 50 armor on duty.' },
  { id: 'medic', name: 'Paramedic', salary: 120, desc: 'Salary every minute. Drive an ambulance to injured pedestrians (red cross markers) to heal them for $120.' },
  { id: 'fire', name: 'Firefighter', salary: 100, desc: 'Salary every minute. Drive a fire truck, hold ATTACK to spray water on fires. $250 per fire extinguished.' },
  { id: 'gangster', name: 'Gangster', salary: 60, desc: 'Street salary. You keep +50% more money from robberies.' },
  { id: 'biz', name: 'Businessman', salary: 0, desc: 'Pure capitalist: +25% business passive income. Buy and capture everything.' },
];
const JOB_BY_ID = id => JOBS.find(j => j.id === id) || JOBS[0];

/* ================= gangs ================= */
const GANGS = [
  { name: 'Left Bank Crew', color: '#e74c3c' },
  { name: 'Old Town Mafia', color: '#9b59b6' },
  { name: 'Dockside Syndicate', color: '#f39c12' },
];

/* ================= world constants ================= */
const W = 4200, H = 3200;
const ROAD_HALF = 30, SIDEWALK = 16, LANE = 14;
const VX = [300, 800, 1300, 1800, 2300, 2800, 3300, 3800];
const HY = [300, 750, 1200, 1460, 1740, 2000, 2450, 2900];
const BRIDGES = [800, 1800, 2800];
const RIVER = { y1: 1500, y2: 1700 };

const roads = [], intersections = [], blocks = [], specials = [];
const buildings = [], parks = [], trees = [];
const stations = { hospital: [], police: [], fire: [] };

const DISTRICT_COLORS = {
  old: '#7a6a55', central: '#3d434c', resid: '#4a4d43', indust: '#42464d',
};
function districtOf(ci, ri) {
  if (ri === 5 || ri === 6) return ci >= 6 ? 'indust' : 'resid';
  if (ci >= 5) return 'indust';
  if (ri >= 5) return 'resid';
  return 'central';
}

const SPECIAL = {
  '3,1': { t: 'plaza', name: 'Rātslaukums' },
  '4,1': { t: 'landmark', name: 'Rīgas Doms' },
  '5,1': { t: 'park', name: 'Vērmanes dārzs' },
  '6,1': { t: 'park', name: 'Esplanāde' },
  '5,2': { t: 'landmark', name: 'Nacionālā Opera' },
  '5,3': { t: 'park', name: 'Bastejkalns', monument: true },
  '2,3': { t: 'landmark', name: 'Rīgas pils' },
  '7,5': { t: 'landmark', name: 'Zinātņu Akadēmija', tall: true },
  '6,6': { t: 'hospital', name: 'Slimnīca' },
  '1,1': { t: 'hospital', name: 'Ātrā Palīdzība' },
  '6,7': { t: 'police', name: 'Policija' },
  '1,3': { t: 'police', name: 'Vecrīgas Policija' },
  '1,7': { t: 'fire', name: 'Ugunsdzēsība' },
  '7,3': { t: 'fire', name: 'Dienvidu Ugunsdzēsība' },
};

const BIZ_DEFS = [
  { name: 'Maxima X', type: 'shop', ci: 1, ri: 2, price: 1800, income: 120 },
  { name: 'Rimi Centrs', type: 'shop', ci: 2, ri: 1, price: 2200, income: 150 },
  { name: 'Narvesen Vecrīga', type: 'shop', ci: 3, ri: 2, price: 1500, income: 100 },
  { name: 'Old Town Souvenirs', type: 'shop', ci: 4, ri: 2, price: 1600, income: 110 },
  { name: 'Mūkusalas Veikals', type: 'shop', ci: 5, ri: 5, price: 1400, income: 100 },
  { name: 'Ķīpsala Shop', type: 'shop', ci: 1, ri: 5, price: 1400, income: 100 },
  { name: 'Left Bank Market', type: 'shop', ci: 2, ri: 6, price: 1900, income: 130 },
  { name: 'Maskavas Minimarket', type: 'shop', ci: 7, ri: 6, price: 1600, income: 110 },
  { name: 'Grīziņkalns Shop', type: 'shop', ci: 3, ri: 6, price: 1500, income: 110 },
  { name: 'Vecmīlgrāvis Veikals', type: 'shop', ci: 7, ri: 7, price: 1500, income: 110 },
  { name: 'Swedbank', type: 'bank', ci: 2, ri: 2, price: 7500, income: 500 },
  { name: 'SEB', type: 'bank', ci: 6, ri: 2, price: 6500, income: 420 },
  { name: 'Citadele', type: 'bank', ci: 4, ri: 5, price: 6000, income: 380 },
  { name: 'Luminor', type: 'bank', ci: 5, ri: 6, price: 5500, income: 350 },
  { name: 'Rīgas Banka', type: 'bank', ci: 4, ri: 7, price: 6500, income: 400 },
  { name: 'Central Bank', type: 'bank', ci: 7, ri: 1, price: 9000, income: 550 },
];
const BIZ_STORE_CAP = { shop: 900, bank: 3200 };
let bizs = [];

/* ================= canvas setup ================= */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let CW = 0, CH = 0, DPR = 1, zoom = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  CW = window.innerWidth; CH = window.innerHeight;
  canvas.width = Math.round(CW * DPR); canvas.height = Math.round(CH * DPR);
  canvas.style.width = CW + 'px'; canvas.style.height = CH + 'px';
  zoom = clamp(Math.min(CW, CH) / 760, 0.5, 1.05);
}
window.addEventListener('resize', resize); resize();

const $ = id => document.getElementById(id);
const ui = {
  hud: $('hud'), wallet: $('hudWallet'), bank: $('hudBank'), income: $('hudIncome'),
  biz: $('hudBiz'), stars: $('hudStars'), clock: $('hudClock'), job: $('hudJob'), level: $('hudLevel'),
  barHp: $('barHp'), barAp: $('barAp'), log: $('log'), banner: $('banner'), bannerText: $('bannerText'),
  toast: $('toast'), touch: $('touch'), overlay: $('overlay'),
  authPanel: $('authPanel'), charPanel: $('charPanel'), pausePanel: $('pausePanel'),
  bizPanel: $('bizPanel'), jobPanel: $('jobPanel'),
};
const PANELS = ['authPanel', 'charPanel', 'pausePanel', 'bizPanel', 'jobPanel'];

/* ================= game state ================= */
let state = 'auth';           // auth | chars | play
let menuOpen = false;
let gameTime = 8 * 60;        // in-game minutes; 1 real sec = 1 game min
let elapsed = 0;
let incomeTimer = 0;
let lastCrime = -999, lastDamage = -999;
const cam = { x: 1800, y: 1300 };
let war = null;
let gangTimer = 70;
let fireTimer = 45;
let amb = null;
let taxiMission = null;
let medicMissions = [];
let kills = 0, arrests = 0, firesOut = 0, robbed = 0;

const player = {
  x: 1800, y: 1300, angle: 0, spd: 5, str: 5, drv: 5,
  hp: 100, maxHp: 100, ap: 0, car: null, skin: 'A', clothes: 'A',
  faceDir: 'down', isMoving: false, walkTimer: 0,
  wallet: 500, bank: 0, xp: 0, wanted: 0, job: 'none', nickname: '', isGuest: false,
  attackCd: 0, sprayCd: 0, dead: false, anim: 0, loadApplied: false,
};

const vehicles = [], peds = [], cops = [], gangsters = [], bullets = [], floaters = [], particles = [], fires = [];
const trains = [];

function level() { return 1 + Math.floor(Math.sqrt(Math.max(0, player.xp) / 150)); }
function addXp(n) {
  const before = level();
  player.xp += n;
  if (level() > before) { sfx.levelup(); toast('⭐ LEVEL UP! You are now level ' + level()); }
}

/* ================= UI messaging ================= */
function addLog(text, color = '#00e5ff') {
  const d = document.createElement('div');
  d.className = 'logline'; d.textContent = text; d.style.borderLeftColor = color;
  ui.log.appendChild(d);
  setTimeout(() => d.remove(), 6100);
  while (ui.log.children.length > 6) ui.log.firstChild.remove();
}
let toastT = 0;
function toast(text) {
  ui.toast.textContent = text; ui.toast.classList.remove('hidden'); toastT = 3.4;
}
function floater(x, y, text, color = '#2ecc71') {
  floaters.push({ x, y, text, color, life: 2.2, vy: -26 });
}

/* ================= world generation ================= */
function inRiver(x, y) { return y > RIVER.y1 && y < RIVER.y2; }
function onBridge(x, y) {
  if (!inRiver(x, y)) return false;
  for (const bx of BRIDGES) if (Math.abs(x - bx) < ROAD_HALF + 12) return true;
  return false;
}
function riverBlocked(x, y) { return inRiver(x, y) && !onBridge(x, y); }
function pointInBuilding(x, y) {
  for (const b of buildings) {
    if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return b;
  }
  return null;
}
function circleHitsBuilding(x, y, r) {
  for (const b of buildings) {
    const cx = clamp(x, b.x, b.x + b.w), cy = clamp(y, b.y, b.y + b.h);
    if (dist(x, y, cx, cy) < r) return true;
  }
  return false;
}

function addBuilding(x, y, w, h, color, opt = {}) {
  const b = Object.assign({ x, y, w, h, color, ht: rand(6, 13) }, opt);
  buildings.push(b);
  return b;
}

function genCity() {
  for (const x of VX) {
    if (BRIDGES.includes(x)) {
      roads.push({ o: 'v', c: x, a: 230, b: H - 230, cross: HY.slice() });
    } else {
      roads.push({ o: 'v', c: x, a: 230, b: RIVER.y1 + 20, cross: HY.filter(h => h < 1470) });
      roads.push({ o: 'v', c: x, a: RIVER.y2 - 20, b: H - 230, cross: HY.filter(h => h > 1730) });
    }
  }
  for (const y of HY) {
    roads.push({ o: 'h', c: y, a: 230, b: W - 230, cross: VX.slice() });
  }
  for (const vr of roads) {
    if (vr.o !== 'v') continue;
    for (const h of vr.cross) intersections.push({ x: vr.c, y: h, off: (vr.c * 13 + h * 7) % 12 });
  }

  const half = ROAD_HALF + SIDEWALK;
  for (let ci = 0; ci <= VX.length; ci++) {
    for (let ri = 0; ri <= HY.length; ri++) {
      const x1 = ci === 0 ? 60 : VX[ci - 1] + half;
      const x2 = ci === VX.length ? W - 60 : VX[ci] - half;
      const y1 = ri === 0 ? 60 : HY[ri - 1] + half;
      const y2 = ri === HY.length ? H - 60 : HY[ri] - half;
      if (x2 - x1 < 90 || y2 - y1 < 90) continue;
      if (y1 < RIVER.y2 && y2 > RIVER.y1) continue;
      const sp = SPECIAL[ci + ',' + ri];
      const style = (ci >= 3 && ci <= 4 && ri >= 1 && ri <= 2) ? 'old' : districtOf(ci, ri);
      const blk = { x1, y1, x2, y2, ci, ri, style, special: sp || null };
      blocks.push(blk);
      if (sp) genSpecial(blk, sp);
      else genBlockBuildings(blk);
    }
  }
}

function genBlockBuildings(blk) {
  const { x1, y1, x2, y2, style } = blk;
  const w = x2 - x1, h = y2 - y1;
  if (style === 'old') {
    const cw = 92, chh = 82;
    const nx = Math.max(1, Math.floor(w / cw)), ny = Math.max(1, Math.floor(h / chh));
    const oldCols = ['#8a5a44', '#96705a', '#a8825f', '#7d5a50', '#9c8468', '#b0704f'];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const cx = x1 + (w / nx) * i, cy = y1 + (h / ny) * j;
      const bw = w / nx - rand(6, 18), bh = h / ny - rand(6, 16);
      if (bw < 34 || bh < 34) continue;
      addBuilding(cx + rand(2, 8), cy + rand(2, 8), bw, bh, pick(oldCols), { ht: rand(8, 15) });
    }
  } else {
    const base = { central: '#4a5160', resid: '#5c6052', indust: '#50555c' }[style] || '#4a5160';
    const nx = Math.max(1, Math.min(3, Math.floor(w / 150)));
    const ny = Math.max(1, Math.min(2, Math.floor(h / 160)));
    const cols = [base, '#454b58', '#3f4552', '#565b63'];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const cw = w / nx, chh = h / ny;
      const pad = rand(5, 14);
      addBuilding(x1 + cw * i + pad, y1 + chh * j + pad, cw - pad * 2, chh - pad * 2, pick(cols), { ht: rand(6, 14) });
    }
  }
}

function genSpecial(blk, sp) {
  const { x1, y1, x2, y2 } = blk;
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  if (sp.t === 'park') {
    parks.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1, name: sp.name });
    for (let i = 0; i < 14; i++) {
      trees.push({ x: rand(x1 + 20, x2 - 20), y: rand(y1 + 20, y2 - 20), r: rand(9, 16) });
    }
    if (sp.monument) specials.push({ t: 'monument', x: cx, y: y1 + 60 });
    specials.push({ t: 'label', x: cx, y: (y1 + y2) / 2, name: sp.name, park: true });
    return;
  }
  if (sp.t === 'plaza') {
    specials.push({ t: 'plaza', x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
    specials.push({ t: 'label', x: cx, y: y2 - 14, name: sp.name });
    addBuilding(x1 + 20, y1 + 16, (x2 - x1) * 0.62, 64, '#6d1a1a', { ht: 14, name: 'Melngalvju nams', landmark: true });
    return;
  }
  if (sp.t === 'hospital') {
    addBuilding(x1 + 30, y1 + 30, (x2 - x1) - 60, (y2 - y1) * 0.62, '#dfe6ec', { ht: 16, name: sp.name, kind: 'hospital' });
    stations.hospital.push({ x: cx, y: y1 + 40, spawn: { x: x1 - 46, y: y1 + 60 } });
    return;
  }
  if (sp.t === 'police') {
    addBuilding(x1 + 30, y1 + 30, (x2 - x1) - 60, (y2 - y1) * 0.55, '#274472', { ht: 13, name: sp.name, kind: 'police' });
    stations.police.push({ x: cx, y: y1 + 40, spawn: { x: x1 - 46, y: y1 + 60 } });
    return;
  }
  if (sp.t === 'fire') {
    addBuilding(x1 + 30, y1 + 30, (x2 - x1) - 60, (y2 - y1) * 0.55, '#8e2b25', { ht: 13, name: sp.name, kind: 'fire' });
    stations.fire.push({ x: cx, y: y1 + 40, spawn: { x: x1 - 46, y: y1 + 60 } });
    return;
  }
  if (sp.t === 'landmark') {
    if (sp.name === 'Rīgas Doms') {
      addBuilding(x1 + 40, y1 + 40, (x2 - x1) - 80, (y2 - y1) - 70, '#6e5b45', { ht: 20, name: sp.name, landmark: true, tower: true });
    } else if (sp.name === 'Rīgas pils') {
      addBuilding(x1 + 30, y1 + 30, (x2 - x1) - 60, (y2 - y1) - 50, '#7d6a4f', { ht: 15, name: sp.name, landmark: true });
    } else if (sp.tall) {
      addBuilding(x1 + 60, y1 + 40, (x2 - x1) - 120, (y2 - y1) - 60, '#4b4f58', { ht: 30, name: sp.name, landmark: true, tall: true });
    } else {
      addBuilding(x1 + 50, y1 + 40, (x2 - x1) - 100, (y2 - y1) - 70, '#8a7a62', { ht: 14, name: sp.name, landmark: true });
    }
    specials.push({ t: 'label', x: cx, y: y2 - 8, name: sp.name });
  }
}

function genBusinesses() {
  bizs = [];
  for (const d of BIZ_DEFS) {
    const blk = blocks.find(b => b.ci === d.ci && b.ri === d.ri);
    if (!blk) continue;
    const w = 130, h = 74;
    const bx = clamp((blk.x1 + blk.x2) / 2 - w / 2, blk.x1, blk.x2 - w);
    const by = blk.y2 - h - 4;
    for (let i = buildings.length - 1; i >= 0; i--) {
      const ob = buildings[i];
      if (ob.biz) continue;
      if (ob.x < bx + w && ob.x + ob.w > bx && ob.y < by + h && ob.y + ob.h > by) buildings.splice(i, 1);
    }
    buildings.push({ x: bx, y: by, w, h, color: d.type === 'bank' ? '#31527a' : '#3c6b4f', ht: 12, biz: true, bizType: d.type });
    bizs.push({
      id: bizs.length, name: d.name, type: d.type, price: d.price, income: d.income,
      x: bx + w / 2, y: by + h + 20, rect: { x: bx, y: by, w, h },
      owner: null, stored: 0, stopped: false, robUntil: 0,
    });
  }
  const gangStart = [[10, 13], [12, 14], [7, 15]];
  gangStart.forEach((ids, gi) => ids.forEach(id => { if (bizs[id]) bizs[id].owner = gi; }));
}

/* ================= vehicles ================= */
/* Transport sprites: ONLY player-provided images (assets/transport/).
   Size depends ONLY on TYPE (TRANSPORT_CONFIG) — never random, never per model.
   Missing file = placeholder with the filename (no self-drawn vehicles). */
const TRANSPORT_DIR = 'assets/transport/';
const TRANSPORT_CONFIG = {
  car:          { width: 32, length: 64,  image: 'assets/transport/car_sedan.png' },
  car_hatchback:{ width: 32, length: 64,  image: 'assets/transport/car_hatchback.png' },
  car_cabrio:   { width: 32, length: 64,  image: 'assets/transport/car_cabrio.png' },
  motorcycle:   { width: 16, length: 48,  image: 'assets/transport/motorcycle.png' },
  jeep:         { width: 32, length: 72,  image: 'assets/transport/jeep.png' },
  truck:        { width: 40, length: 100, image: 'assets/transport/truck.png' },
  bus:          { width: 40, length: 120, image: 'assets/transport/bus.png' },
  trolleybus:   { width: 40, length: 140, image: 'assets/transport/trolleybus.png' },
  tram:         { width: 40, length: 140, image: 'assets/transport/tram.png' },
  train:        { width: 44, wagonLength: 100, wagons: 4, image: 'assets/transport/train_w1.png' },
  taxi:         { width: 32, length: 64,  image: 'assets/transport/taxi.png' },
  police:       { width: 32, length: 64,  image: 'assets/transport/police.png' },
  ambulance:    { width: 40, length: 80,  image: 'assets/transport/ambulance.png' },
  firetruck:    { width: 40, length: 100, image: 'assets/transport/firetruck.png' },
};
const TRANS_SPRITES = {}, TRANS_MISSING = {};
function loadTransportAssets() {
  const seen = {};
  const load = src => {
    if (seen[src]) return;
    seen[src] = true;
    const im = new Image();
    im.onload = () => { TRANS_SPRITES[src] = im; };
    im.onerror = () => { TRANS_MISSING[src] = true; };
    im.src = src;
  };
  for (const k in TRANSPORT_CONFIG) load(TRANSPORT_CONFIG[k].image);
  load(TRANSPORT_DIR + 'train_w2.png');
}
const VTYPES = {
  sedan:      { cfg: 'car',           ms: 260, acc: 120, color: '#b8bcc4' },
  hatchback:  { cfg: 'car_hatchback', ms: 255, acc: 120, color: '#c9ccd2' },
  cabrio:     { cfg: 'car_cabrio',    ms: 295, acc: 145, color: '#e74c3c' },
  jeep:       { cfg: 'jeep',          ms: 240, acc: 110, color: '#d38b3d' },
  truck:      { cfg: 'truck',         ms: 200, acc: 80,  color: '#e6e6e6' },
  taxi:       { cfg: 'taxi',          ms: 250, acc: 120, color: '#f1c40f', taxi: true },
  moto:       { cfg: 'motorcycle',    ms: 320, acc: 180, color: '#27ae60' },
  bus:        { cfg: 'bus',           ms: 180, acc: 70,  color: '#f4f6f8' },
  trolleybus: { cfg: 'trolleybus',    ms: 170, acc: 65,  color: '#eef2f7' },
  tram:       { cfg: 'tram',          ms: 170, acc: 65,  color: '#eef2f7' },
  police:     { cfg: 'police',        ms: 300, acc: 150, color: '#22335c', police: true },
  ambulance:  { cfg: 'ambulance',     ms: 240, acc: 110, color: '#e8e8e8', medic: true },
  firetruck:  { cfg: 'firetruck',     ms: 200, acc: 90,  color: '#c0392b', fire: true },
};
function vehDims(type) {
  const c = TRANSPORT_CONFIG[VTYPES[type].cfg];
  return { w: c.width, l: c.length };
}
const TRAIN_CFG = TRANSPORT_CONFIG.train;
const TRAIN_WAGON_SPACING = 6;
const RAIL_Y = 3100;
function spawnTrain() {
  const wl = TRAIN_CFG.wagonLength;
  const total = TRAIN_CFG.wagons * (wl + TRAIN_WAGON_SPACING);
  trains.push({ x: -total - rand(0, 1200), y: RAIL_Y, dir: 1, speed: 150, total });
}

function makeVehicle(type, x, y, angle, driver) {
  const t = VTYPES[type];
  const dims = vehDims(type);
  const v = {
    type, x, y, angle, speed: 0, w: dims.w, l: dims.l, driver: driver || 'parked',
    axis: null, sign: 1, lane: 0, seg: null, cruise: rand(105, 145),
    color: t.color, turnCd: 0, arrestT: 0, avoidDir: Math.random() < 0.5 ? 1 : -1,
    target: null, hp: undefined, mode: null,
  };
  vehicles.push(v);
  return v;
}
function aiLaneFor(seg, sign) {
  return seg.c + (seg.o === 'v' ? (sign > 0 ? -LANE : LANE) : (sign > 0 ? LANE : -LANE));
}
function segAtPoint(x, y) {
  for (const s of roads) {
    if (s.o === 'v' && Math.abs(x - s.c) < ROAD_HALF && y > s.a - 10 && y < s.b + 10) return s;
    if (s.o === 'h' && Math.abs(y - s.c) < ROAD_HALF && x > s.a - 10 && x < s.b + 10) return s;
  }
  return null;
}
function spawnTraffic() {
  const seg = pick(roads);
  const sign = Math.random() < 0.5 ? 1 : -1;
  const lane = aiLaneFor(seg, sign);
  const m = rand(seg.a + 60, seg.b - 60);
  const x = seg.o === 'v' ? lane : m;
  const y = seg.o === 'v' ? m : lane;
  if (riverBlocked(x, y)) return;
  for (const v of vehicles) if (dist(v.x, v.y, x, y) < 90) return;
  const type = pick(['sedan', 'sedan', 'sedan', 'hatchback', 'taxi', 'cabrio', 'jeep', 'truck', 'moto', 'bus', 'trolleybus', 'tram']);
  const v = makeVehicle(type, x, y, 0, 'ai');
  v.axis = seg.o; v.sign = sign; v.lane = lane; v.seg = seg;
  v.speed = v.cruise;
  v.angle = seg.o === 'v' ? (sign > 0 ? Math.PI / 2 : -Math.PI / 2) : (sign > 0 ? 0 : Math.PI);
}
function spawnParked() {
  for (let i = 0; i < 34; i++) {
    const seg = pick(roads);
    const side = Math.random() < 0.5 ? 1 : -1;
    const lane = seg.c + side * (ROAD_HALF - 8);
    const m = rand(seg.a + 80, seg.b - 80);
    const x = seg.o === 'v' ? lane : m, y = seg.o === 'v' ? m : lane;
    if (riverBlocked(x, y)) continue;
    let ok = true;
    for (const v of vehicles) if (dist(v.x, v.y, x, y) < 70) { ok = false; break; }
    if (!ok) continue;
    const type = pick(['sedan', 'sedan', 'hatchback', 'taxi', 'cabrio', 'jeep', 'truck', 'moto']);
    makeVehicle(type, x, y, seg.o === 'v' ? Math.PI / 2 : 0, 'parked');
  }
}
function spawnPed(x, y) {
  if (x === undefined) {
    const seg = pick(roads);
    const side = Math.random() < 0.5 ? 1 : -1;
    const lane = seg.c + side * (ROAD_HALF + SIDEWALK / 2);
    const m = rand(seg.a + 40, seg.b - 40);
    x = seg.o === 'v' ? lane : m; y = seg.o === 'v' ? m : lane;
    if (riverBlocked(x, y)) return;
  }
  const p = {
    x, y, tx: x, ty: y, speed: rand(28, 55), hp: 40, fleeT: 0,
    skin: pick(['#e0ac69', '#c68642', '#f0c8a0', '#d9a066']),
    cloth: pick(['#8e44ad', '#2980b9', '#c0392b', '#16a085', '#d35400', '#2c3e50', '#f39c12']),
    injured: false, fare: false,
  };
  newPedTarget(p);
  peds.push(p);
}
function spawnPeds() {
  for (let i = 0; i < 70; i++) spawnPed();
}
function sidewalkPoint(nearX, nearY, maxR) {
  for (let i = 0; i < 8; i++) {
    const seg = pick(roads);
    const side = Math.random() < 0.5 ? 1 : -1;
    const lane = seg.c + side * (ROAD_HALF + SIDEWALK / 2);
    const m = rand(seg.a + 30, seg.b - 30);
    const x = seg.o === 'v' ? lane : m, y = seg.o === 'v' ? m : lane;
    if (!riverBlocked(x, y) && dist(x, y, nearX, nearY) < maxR) return { x, y };
  }
  return null;
}
function newPedTarget(p) {
  const t = sidewalkPoint(p.x, p.y, 500);
  if (t) { p.tx = t.x; p.ty = t.y; }
  else { p.tx = p.x + rand(-100, 100); p.ty = p.y + rand(-100, 100); }
}

/* traffic lights: NS green when (elapsed+offset)%12 < 5.5 */
function lightGreenNS(x, y) {
  const cyc = (elapsed + ((x * 13 + y * 7) % 12)) % 12;
  return cyc < 5.5;
}

/* ================= AI updates ================= */
function nextCrossOn(seg, m, sign) {
  let best = null;
  for (const c of seg.cross) {
    const d = (c - m) * sign;
    if (d > 4 && (best === null || d < best.d)) best = { c, d };
  }
  return best;
}

function updateTrafficCar(v, dt) {
  const m = v.axis === 'v' ? v.y : v.x;
  const nc = nextCrossOn(v.seg, m, v.sign);
  let target = v.cruise;

  if (nc && nc.d < 130) {
    const green = v.axis === 'v' ? lightGreenNS(v.seg.c, nc.c) : lightGreenNS(nc.c, v.seg.c);
    const stopPos = nc.c - v.sign * (ROAD_HALF + 14);
    const toStop = (stopPos - m) * v.sign;
    if (!green && toStop > -8 && toStop < 120) {
      target = Math.min(target, clamp((toStop - 4) * 2.2, 0, v.cruise));
    } else if (green && nc.d < 14 && v.turnCd <= 0) {
      tryTurn(v, nc.c);
      return;
    }
  }

  const dirX = v.axis === 'v' ? 0 : v.sign, dirY = v.axis === 'v' ? v.sign : 0;
  const px = v.x + dirX * (v.l / 2 + 34 + v.speed * 0.2);
  const py = v.y + dirY * (v.l / 2 + 34 + v.speed * 0.2);
  for (const o of vehicles) {
    if (o === v) continue;
    if (dist(o.x, o.y, px, py) < (o.l + v.w) / 2 + 16) { target = 0; break; }
  }
  if (target > 0 && !player.car && dist(player.x, player.y, px, py) < 34) target = 0;
  if (target > 0) {
    for (const p of peds) if (dist(p.x, p.y, px, py) < 26) { target = 0; break; }
  }

  if (v.speed < target) v.speed = Math.min(target, v.speed + 130 * dt);
  else v.speed = Math.max(target, v.speed - 260 * dt);
  if (v.speed < 0) v.speed = 0;

  const nm = m + v.sign * v.speed * dt;
  if (v.axis === 'v') { v.x = v.lane; v.y = nm; }
  else { v.x = nm; v.y = v.lane; }
  const ta = v.axis === 'v' ? (v.sign > 0 ? Math.PI / 2 : -Math.PI / 2) : (v.sign > 0 ? 0 : Math.PI);
  v.angle += normAng(ta - v.angle) * Math.min(1, 8 * dt);
  v.turnCd -= dt;

  if (v.x < 40 || v.x > W - 40 || v.y < 40 || v.y > H - 40) respawnTrafficCar(v);
}

function tryTurn(v, crossC) {
  const curX = v.x, curY = v.y;
  const opts = [];
  if (v.axis === 'v') {
    const hSegs = roads.filter(s => s.o === 'h' && s.c === crossC);
    for (const s of hSegs) {
      if (curX > s.a + 40 && curX < s.b - 40) {
        opts.push({ seg: s, sign: 1 });
        opts.push({ seg: s, sign: -1 });
      }
    }
  } else {
    const vSegs = roads.filter(s => s.o === 'v' && s.c === curX);
    for (const s of vSegs) {
      if (curY > s.a + 40 && curY < s.b - 40) {
        opts.push({ seg: s, sign: 1 });
        opts.push({ seg: s, sign: -1 });
      }
    }
  }
  if (Math.random() < 0.5 || opts.length === 0) { v.turnCd = 0.8; return; }
  const ch = pick(opts);
  v.axis = ch.seg.o; v.seg = ch.seg; v.sign = ch.sign;
  v.lane = aiLaneFor(ch.seg, ch.sign);
  v.turnCd = 1.2;
  if (v.axis === 'v') { v.x = v.lane; v.y = crossC + v.sign * 12; }
  else { v.y = v.lane; v.x = curX + v.sign * 12; }
}

function respawnTrafficCar(v) {
  for (let i = 0; i < 6; i++) {
    const seg = pick(roads);
    const sign = Math.random() < 0.5 ? 1 : -1;
    const lane = aiLaneFor(seg, sign);
    const m = rand(seg.a + 60, seg.b - 60);
    const x = seg.o === 'v' ? lane : m, y = seg.o === 'v' ? m : lane;
    if (riverBlocked(x, y)) continue;
    v.axis = seg.o; v.sign = sign; v.lane = lane; v.seg = seg;
    v.x = x; v.y = y; v.speed = v.cruise;
    v.angle = seg.o === 'v' ? (sign > 0 ? Math.PI / 2 : -Math.PI / 2) : (sign > 0 ? 0 : Math.PI);
    return;
  }
}

function nearestBridgePoint(x, y) {
  let best = BRIDGES[0], bd = 1e9;
  for (const bx of BRIDGES) {
    const d = Math.abs(x - bx);
    if (d < bd) { bd = d; best = bx; }
  }
  return { x: best, y: y < 1600 ? RIVER.y1 - 50 : RIVER.y2 + 50 };
}

function steerFree(v, tx, ty, dt, maxSp, arriveR = 30) {
  const d = dist(v.x, v.y, tx, ty);
  const da = normAng(angTo(v.x, v.y, tx, ty) - v.angle);
  const px = v.x + Math.cos(v.angle) * (v.l / 2 + 30);
  const py = v.y + Math.sin(v.angle) * (v.l / 2 + 30);
  const blocked = pointInBuilding(px, py) || riverBlocked(px, py);
  if (blocked) {
    const bt = nearestBridgePoint(v.x, v.y);
    const ta = angTo(v.x, v.y, bt.x, bt.y);
    v.angle += clamp(normAng(ta - v.angle), -1, 1) * 2.4 * dt;
  }
  else v.angle += clamp(da, -1, 1) * 2.6 * dt;
  const target = d < arriveR ? 0 : Math.min(maxSp, d * 0.6 + 40);
  if (v.speed < target) v.speed = Math.min(target, v.speed + 160 * dt);
  else v.speed = Math.max(target, v.speed - 300 * dt);
  v.x += Math.cos(v.angle) * v.speed * dt;
  v.y += Math.sin(v.angle) * v.speed * dt;
  v.x = clamp(v.x, 30, W - 30); v.y = clamp(v.y, 30, H - 30);
  if (blocked && v.speed < 12 && Math.random() < 0.03) v.avoidDir *= -1;
  return d;
}

function updateCop(c, dt) {
  if (player.wanted > 0 && c.mode !== 'chase') {
    c.mode = 'chase';
    if (dist(c.x, c.y, player.x, player.y) < 900) sfx.siren();
  }
  if (player.wanted === 0 && c.mode === 'chase') { c.mode = 'patrol'; c.arrestT = 0; }
  if (c.mode === 'chase' && !player.dead) {
    const d = steerFree(c, player.x, player.y, dt, 290, 26);
    const pSpeed = player.car ? Math.abs(player.car.speed) : 0;
    if (d < 80 && pSpeed < 55) c.arrestT += dt; else c.arrestT = Math.max(0, c.arrestT - dt * 0.7);
    if (c.arrestT > 1.6) arrestPlayer();
  } else if (c.mode === 'traffic' && c.seg) {
    c.cruise = 130;
    updateTrafficCar(c, dt);
    if (player.wanted > 0 && dist(c.x, c.y, player.x, player.y) < 700) c.mode = 'chase';
  } else {
    if (!c.target || dist(c.x, c.y, c.target.x, c.target.y) < 60) {
      c.target = { x: rand(400, W - 400), y: rand(300, H - 300) };
    }
    steerFree(c, c.target.x, c.target.y, dt, 160);
  }
}

function updateGangster(g, dt) {
  const d = dist(g.x, g.y, player.x, player.y);
  if (!player.dead && d < 420) {
    if (d > 130) {
      g.angle = angTo(g.x, g.y, player.x, player.y);
      const nx = g.x + Math.cos(g.angle) * 70 * dt, ny = g.y + Math.sin(g.angle) * 70 * dt;
      if (!circleHitsBuilding(nx, ny, 8)) { g.x = nx; g.y = ny; }
    }
    g.shootT -= dt;
    if (d < 300 && g.shootT <= 0) {
      g.shootT = rand(0.9, 1.6);
      const a = angTo(g.x, g.y, player.x, player.y) + rand(-0.12, 0.12);
      bullets.push({ x: g.x, y: g.y, vx: Math.cos(a) * 520, vy: Math.sin(a) * 520, life: 0.7, owner: 'gang', dmg: 9 });
      sfx.shot();
    }
  } else if (dist(g.x, g.y, g.home.x, g.home.y) > 60) {
    g.angle = angTo(g.x, g.y, g.home.x, g.home.y);
    const nx = g.x + Math.cos(g.angle) * 40 * dt, ny = g.y + Math.sin(g.angle) * 40 * dt;
    if (!circleHitsBuilding(nx, ny, 8)) { g.x = nx; g.y = ny; }
  }
  g.x = clamp(g.x, 40, W - 40); g.y = clamp(g.y, 40, H - 40);
}

/* ================= peds ================= */
function updatePed(p, dt) {
  if (p.injured) return;
  if (p.fleeT > 0) {
    p.fleeT -= dt;
    const nx = p.x + Math.cos(p.angle) * 90 * dt, ny = p.y + Math.sin(p.angle) * 90 * dt;
    if (!circleHitsBuilding(nx, ny, 6)) { p.x = nx; p.y = ny; }
    else p.angle += 2;
    p.x = clamp(p.x, 30, W - 30); p.y = clamp(p.y, 30, H - 30);
    return;
  }
  const d = dist(p.x, p.y, p.tx, p.ty);
  if (d < 12) newPedTarget(p);
  else {
    p.angle = angTo(p.x, p.y, p.tx, p.ty);
    const nx = p.x + Math.cos(p.angle) * p.speed * dt;
    const ny = p.y + Math.sin(p.angle) * p.speed * dt;
    if (circleHitsBuilding(nx, ny, 6) || riverBlocked(nx, ny)) newPedTarget(p);
    else { p.x = nx; p.y = ny; }
  }
}
function scarePeds(x, y, r) {
  for (const p of peds) {
    if (dist(p.x, p.y, x, y) < r) {
      p.fleeT = rand(2, 4);
      p.angle = angTo(x, y, p.x, p.y) + rand(-0.5, 0.5);
    }
  }
}
