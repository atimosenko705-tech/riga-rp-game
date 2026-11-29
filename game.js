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
const LS_MARKET = 'rigarp_market_v1';
function marketLoad() { try { return JSON.parse(localStorage.getItem(LS_MARKET)) || []; } catch (e) { return []; } }
function marketSaveListings(l) { try { localStorage.setItem(LS_MARKET, JSON.stringify(l)); } catch (e) {} }
let MARKET = marketLoad();
function marketListings() { return MARKET; }
function defaultSave() {
  return { skin: 'A', clothes: 'A', job: 'none', wallet: 500, bank: 0, xp: 0, wanted: 0, hp: 100, ap: 0,
    x: 2000, y: 1500, biz: {}, garage: [], estates: [], spawnAt: 'station', group: null, groupBots: [], playtime: 0, created: Date.now() };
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
  { id: 'busdriver', name: 'Bus Driver', salary: 90, desc: 'Drive a bus or trolleybus. Complete intercity routes: drive to the target city and stop for pay.' },
  { id: 'tramdriver', name: 'Tram Driver', salary: 80, desc: 'Drive a Riga tram (E near a tram, W/S to drive). Every stop with open doors pays $40.' },
  { id: 'traindriver', name: 'Train Driver', salary: 110, desc: 'Stand at a city station when a train arrives and collect your conductor pay.' },
  { id: 'trucker', name: 'Truck Delivery', salary: 0, desc: 'Drive a truck. Cargo orders: deliver between Latvian cities for big distance-based pay.' },
];
const JOB_BY_ID = id => JOBS.find(j => j.id === id) || JOBS[0];

/* ================= gangs ================= */
const GANGS = [
  { name: 'Left Bank Crew', color: '#e74c3c' },
  { name: 'Old Town Mafia', color: '#9b59b6' },
  { name: 'Dockside Syndicate', color: '#f39c12' },
];

/* ================= world: whole Latvia ================= */
let W = 4000, H = 3000;
const ROAD_HALF = 30, SIDEWALK = 16, LANE = 14;

const RIVER = { x1: 1350, y1: 1850, y2: 1950 };        /* Daugava through Riga, flows east */
const SEA_X = 300;                                     /* Baltic sea, west coast */
const GULF = { x1: 300, x2: 1900, y2: 420 };           /* Gulf of Riga, north coast */
const BEACH = { x1: 300, y1: 850, x2: 380, y2: 1650 }; /* Jurmala beach */
const BRIDGES = [1800, 2200, 3400];

const SPAWN = { x: 2000, y: 1500 };                    /* in front of Riga Central Station */
const STATION = { x: 1900, y: 1560, w: 200, h: 80, name: 'Rīgas Centrālā Stacija' };

const CITIES = [
  { name: 'RĪGA', x: 2000, y: 1300, big: true },
  { name: 'JŪRMALA', x: 700, y: 1250 },
  { name: 'VENTSPILS', x: 700, y: 620 },
  { name: 'LIEPĀJA', x: 500, y: 2500 },
  { name: 'JELGAVA', x: 1800, y: 2230 },
  { name: 'DAUGAVPILS', x: 3400, y: 2450 },
  { name: 'RĒZEKNE', x: 3520, y: 1700 },
  { name: 'VALMIERA', x: 2900, y: 700 },
  { name: 'CĒSIS', x: 2650, y: 950 },
  { name: 'KULDĪGA', x: 950, y: 2080 },
  { name: 'TALSI', x: 1080, y: 1000 },
  { name: 'TUKUMS', x: 1350, y: 1500 },
  { name: 'SALDUS', x: 1500, y: 2380 },
  { name: 'OGRE', x: 2650, y: 2380 },
];

/* highways: axis-aligned segments, all connected */
const HIGHWAYS = [
  { o: 'h', c: 1500, a: 1050, b: 1600 },  /* Riga west - Tukums */
  { o: 'v', c: 1050, a: 1250, b: 1500 },
  { o: 'h', c: 1250, a: 330, b: 1600 },   /* Jurmala - Riga */
  { o: 'v', c: 330, a: 850, b: 1250 },    /* beach road */
  { o: 'h', c: 850, a: 330, b: 650 },
  { o: 'v', c: 650, a: 550, b: 2500 },    /* coastal: Ventspils - Jurmala - Kuldiga - Liepaja */
  { o: 'h', c: 700, a: 650, b: 1080 },    /* Ventspils - Talsi */
  { o: 'v', c: 1080, a: 700, b: 1250 },   /* Talsi */
  { o: 'v', c: 950, a: 2080, b: 2500 },   /* Kuldiga */
  { o: 'h', c: 2080, a: 650, b: 950 },
  { o: 'h', c: 2500, a: 500, b: 1600 },   /* Liepaja - Saldus - Riga south */
  { o: 'v', c: 1500, a: 2300, b: 2500 },  /* Saldus */
  { o: 'h', c: 2300, a: 1500, b: 1800 },  /* Jelgava highway */
  { o: 'h', c: 2450, a: 1800, b: 3400 },  /* Riga south - Ogre - Daugavpils */
  { o: 'v', c: 3400, a: 1700, b: 2450 },
  { o: 'h', c: 1700, a: 3400, b: 3600 },  /* Rezekne */
  { o: 'h', c: 700, a: 1600, b: 2900 },   /* Riga north - Cesis - Valmiera */
  { o: 'v', c: 2650, a: 700, b: 950 },    /* Cesis */
];
/* Riga street grid */
const RIGA_V = [1600, 1800, 2200, 2400];
const RIGA_H = [900, 1100, 1300, 1500];
const RIGA_H_S = 2100;                    /* Mukusalas iela, left bank */

/* railway routes (polylines), trains ONLY on rails */
const RAIL_ROUTES = [
  { name: 'Rīga—Jelgava', pts: [[2000, 1650], [2010, 1900], [2010, 2260], [1830, 2260]] },
  { name: 'Rīga—Jūrmala—Tukums', pts: [[1900, 1650], [1400, 1620], [760, 1330], [380, 1200]] },
  { name: 'Rīga—Daugavpils', pts: [[2100, 1650], [2260, 1900], [2260, 2500], [3390, 2500]] },
  { name: 'Rīga—Valmiera', pts: [[1950, 1560], [1940, 1000], [2300, 820], [2880, 760]] },
];

/* tram routes (Riga, closed loops on street rails) + fixed stop lists */
const TRAM_ROUTES = [
  { num: '1', name: 'Centrālā stacija — Brīvības iela — Vecrīga',
    pts: [[1950, 1500], [1600, 1500], [1600, 900], [1800, 900], [1800, 1500], [1950, 1500]],
    stopDefs: [[1950, 1500, 'Centrālā stacija'], [1600, 1200, 'Brīvības iela'], [1600, 900, 'Vecrīga'], [1800, 1500, 'Stacijas laukums']] },
  { num: '2', name: 'Centrālā stacija — Pārdaugava',
    pts: [[1950, 1500], [1800, 1500], [1800, 2100], [2200, 2100], [2200, 1500], [1950, 1500]],
    stopDefs: [[1950, 1500, 'Centrālā stacija'], [1800, 1900, 'Daugava tilts'], [1800, 2100, 'Pārdaugava'], [2200, 2100, 'Mūkusalas iela'], [2200, 1900, 'Akmens tilts']] },
];
const TRAM_STOPS = [];
for (const rt of RAIL_ROUTES) {
  rt.segs = []; rt.len = 0;
  for (let i = 0; i < rt.pts.length - 1; i++) {
    const l = dist(rt.pts[i][0], rt.pts[i][1], rt.pts[i + 1][0], rt.pts[i + 1][1]);
    rt.segs.push(l); rt.len += l;
  }
}
function railPointAt(rt, s) {
  s = clamp(s, 0, rt.len);
  for (let i = 0; i < rt.segs.length; i++) {
    if (s <= rt.segs[i]) {
      const t = rt.segs[i] > 0 ? s / rt.segs[i] : 0;
      const a = rt.pts[i], b = rt.pts[i + 1];
      return { x: lerp(a[0], b[0], t), y: lerp(a[1], b[1], t), ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
    }
    s -= rt.segs[i];
  }
  const a = rt.pts[rt.pts.length - 2], b = rt.pts[rt.pts.length - 1];
  return { x: b[0], y: b[1], ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

const roads = [], intersections = [], blocks = [], specials = [];
const buildings = [], parks = [], trees = [];
const stations = { hospital: [], police: [], fire: [] };

const DISTRICT_COLORS = {
  old: '#7a6a55', central: '#3d434c', resid: '#4a4d43', indust: '#42464d',
};

/* named buildings in Riga (explicit rects, all with collision) */
const RIGA_SPECIALS = [
  { t: 'station', name: STATION.name, x: STATION.x, y: STATION.y, w: STATION.w, h: STATION.h },
  { t: 'police', name: 'Vecrīgas Policija', x: 1660, y: 960, w: 80, h: 60, spawn: { x: 1620, y: 990 } },
  { t: 'landmark', name: 'Rīgas Pils', x: 1650, y: 1660, w: 95, h: 90, col: '#7d6a4f' },
  { t: 'landmark', name: 'Rīgas Doms', x: 1655, y: 1160, w: 90, h: 80, col: '#6e5b45', tower: true },
  { t: 'market', name: 'Rīgas Centrāltirgus', x: 2050, y: 1998, w: 90, h: 48, col: '#7a5c43' },
  { t: 'hospital', name: 'Slimnīca', x: 2260, y: 960, w: 80, h: 70, spawn: { x: 2380, y: 990 } },
  { t: 'fire', name: 'Ugunsdzēsība', x: 2260, y: 1360, w: 80, h: 60, spawn: { x: 2380, y: 1390 } },
  { t: 'carshop', name: 'Autoveikals', x: 2000, y: 972, w: 140, h: 70, col: '#4a5160' },
  { t: 'plaza', name: 'Rātslaukums', x: 1646, y: 1346, w: 108, h: 108 },
];

const BIZ_DEFS = [
  { name: 'Maxima X', type: 'shop', price: 1800, income: 120, bx: 1860, by: 975, bw: 120, bh: 70 },
  { name: 'Rimi Centrs', type: 'shop', price: 2200, income: 150, bx: 2260, by: 1160, bw: 90, bh: 74 },
  { name: 'Narvesen Vecrīga', type: 'shop', price: 1500, income: 100, bx: 1656, by: 760, bw: 90, bh: 74 },
  { name: 'Old Town Souvenirs', type: 'shop', price: 1600, income: 110, bx: 1900, by: 1160, bw: 110, bh: 60 },
  { name: 'Mūkusalas Veikals', type: 'shop', price: 1400, income: 100, bx: 1900, by: 2000, bw: 110, bh: 48 },
  { name: 'Ķīpsala Shop', type: 'shop', price: 1400, income: 100, bx: 1656, by: 1560, bw: 90, bh: 60 },
  { name: 'Left Bank Market', type: 'shop', price: 1900, income: 130, bx: 700, by: 1330, bw: 110, bh: 60 },
  { name: 'Maskavas Minimarket', type: 'shop', price: 1600, income: 110, bx: 2260, by: 2000, bw: 90, bh: 48 },
  { name: 'Grīziņkalns Shop', type: 'shop', price: 1500, income: 110, bx: 2260, by: 760, bw: 90, bh: 74 },
  { name: 'Vecmīlgrāvis Veikals', type: 'shop', price: 1500, income: 110, bx: 1990, by: 760, bw: 120, bh: 74 },
  { name: 'Swedbank', type: 'bank', price: 7500, income: 500, bx: 1900, by: 1360, bw: 120, bh: 74 },
  { name: 'SEB', type: 'bank', price: 6500, income: 420, bx: 2260, by: 1600, bw: 90, bh: 74 },
  { name: 'Citadele', type: 'bank', price: 6000, income: 380, bx: 2020, by: 1700, bw: 130, bh: 74 },
  { name: 'Luminor', type: 'bank', price: 5500, income: 350, bx: 1652, by: 2350, bw: 90, bh: 60 },
  { name: 'Rīgas Banka', type: 'bank', price: 6500, income: 400, bx: 3240, by: 2530, bw: 110, bh: 60 },
  { name: 'Central Bank', type: 'bank', price: 9000, income: 550, bx: 3452, by: 1770, bw: 110, bh: 60 },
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
const PANELS = ['authPanel', 'charPanel', 'pausePanel', 'bizPanel', 'jobPanel', 'carPanel', 'tunePanel', 'estatePanel', 'garagePanel', 'marketPanel', 'groupPanel'];

/* ================= game state ================= */
let state = 'auth';           // auth | chars | play
let menuOpen = false;
let gameTime = 8 * 60;        // in-game minutes; 1 real sec = 1 game min
let elapsed = 0;
let incomeTimer = 0;
let lastCrime = -999, lastDamage = -999;
const cam = { x: 2000, y: 1500 };
let war = null;
let gangTimer = 70;
let fireTimer = 45;
let amb = null;
let taxiMission = null;
let medicMissions = [];
let kills = 0, arrests = 0, firesOut = 0, robbed = 0;

const player = {
  x: 1800, y: 1300, angle: 0, spd: 5, str: 5, drv: 5,
  hp: 100, maxHp: 100, ap: 0, car: null, tram: null, skin: 'A', clothes: 'A',
  faceDir: 'down', isMoving: false, walkTimer: 0,
  wallet: 500, bank: 0, xp: 0, wanted: 0, job: 'none', nickname: '', isGuest: false, garage: [],
  estates: [], spawnAt: 'station', group: null, groupBots: [],
  attackCd: 0, sprayCd: 0, dead: false, anim: 0, loadApplied: false,
};

const vehicles = [], peds = [], cops = [], gangsters = [], allies = [], bullets = [], floaters = [], particles = [], fires = [];
const trains = [];
const trams = [];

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
function inRiver(x, y) { return x > RIVER.x1 && y > RIVER.y1 && y < RIVER.y2; }
function inSea(x, y) { return x < SEA_X || (y < GULF.y2 && x > GULF.x1 && x < GULF.x2); }
function onBridge(x, y) {
  if (!inRiver(x, y)) return false;
  for (const bx of BRIDGES) if (Math.abs(x - bx) < ROAD_HALF + 12) return true;
  return false;
}
function riverBlocked(x, y) { return edWaterBlocked(x, y) || (inRiver(x, y) && !onBridge(x, y)) || inSea(x, y); }
function rectHitsRoad(x, y, w, h) {
  const m = ROAD_HALF + SIDEWALK + 4;
  for (const r of roads) {
    if (r.o === 'v') { if (x < r.c + m && x + w > r.c - m && y < r.b + 40 && y + h > r.a - 40) return true; }
    else { if (y < r.c + m && y + h > r.c - m && x < r.b + 40 && x + w > r.a - 40) return true; }
  }
  return false;
}
/* Step 7: editor-placed solids + water (collision for admin-placed objects) */
const ED_SOLID = [];
const ED_WATER = [];
function edSolidHit(x, y, r) {
  for (const s of ED_SOLID) {
    if (s.t === 'c') { if (dist(x, y, s.x, s.y) < r + s.r) return true; }
    else { const cx = clamp(x, s.x, s.x + s.w), cy = clamp(y, s.y, s.y + s.h); if (dist(x, y, cx, cy) < r) return true; }
  }
  return false;
}
function edWaterBlocked(x, y) {
  for (const w of ED_WATER) if (x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h) return true;
  return false;
}
function pointInBuilding(x, y) {
  for (const s of ED_SOLID) {
    if (s.t === 'r' && x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h) return { ed: true };
    if (s.t === 'c' && dist(x, y, s.x, s.y) < s.r) return { ed: true };
  }
  for (const b of buildings) {
    if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return b;
  }
  return null;
}
function circleHitsBuilding(x, y, r) {
  if (edSolidHit(x, y, r)) return true;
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
  roads.length = 0; intersections.length = 0; blocks.length = 0; specials.length = 0;
  buildings.length = 0; parks.length = 0; trees.length = 0;
  stations.hospital.length = 0; stations.police.length = 0; stations.fire.length = 0;

  for (const h of HIGHWAYS) roads.push({ o: h.o, c: h.c, a: h.a, b: h.b, cross: [] });
  for (const x of RIGA_V) {
    if (BRIDGES.includes(x)) {
      roads.push({ o: 'v', c: x, a: 700, b: 2450, cross: [] });
    } else {
      roads.push({ o: 'v', c: x, a: 700, b: RIVER.y1 - 20, cross: [] });
      roads.push({ o: 'v', c: x, a: RIVER.y2 + 20, b: x === 2400 ? 2450 : 2500, cross: [] });
    }
  }
  for (const y of RIGA_H) roads.push({ o: 'h', c: y, a: 1600, b: 2400, cross: [] });
  roads.push({ o: 'h', c: RIGA_H_S, a: 1600, b: 2400, cross: [] });

  for (const vr of roads) {
    if (vr.o !== 'v') continue;
    for (const hr of roads) {
      if (hr.o !== 'h') continue;
      if (vr.c >= hr.a - 1 && vr.c <= hr.b + 1 && hr.c >= vr.a - 1 && hr.c <= vr.b + 1) {
        intersections.push({ x: vr.c, y: hr.c, off: (vr.c * 13 + hr.c * 7) % 12 });
        vr.cross.push(hr.c); hr.cross.push(vr.c);
      }
    }
  }

  const half = ROAD_HALF + SIDEWALK;
  const pushBlock = (x1, y1, x2, y2, style, noGen) => {
    if (x2 - x1 < 40 || y2 - y1 < 40) return;
    const blk = { x1, y1, x2, y2, style, noGen: !!noGen };
    blocks.push(blk);
    if (!noGen) genBlockBuildings(blk);
  };
  for (let ci = 0; ci < RIGA_V.length - 1; ci++) {
    const x1 = RIGA_V[ci] + half, x2 = RIGA_V[ci + 1] - half;
    const col = ci === 0 ? 'old' : 'central';
    for (let ri = 0; ri < RIGA_H.length - 1; ri++) {
      pushBlock(x1, RIGA_H[ri] + half, x2, RIGA_H[ri + 1] - half, col === 'old' && ri >= 1 ? 'old' : col);
    }
    pushBlock(x1, 1500 + half, x2, RIVER.y1 - 40, ci === 1 ? 'central' : 'resid', ci === 1);
    pushBlock(x1, RIVER.y2 + 46, x2, RIGA_H_S - half, 'resid', true);
  }

  for (const sp of RIGA_SPECIALS) genRigaSpecial(sp);

  parks.push({ x: 1580, y: 1780, w: 860, h: 60, name: 'Daugavas promenāde' });
  for (let i = 0; i < 16; i++) trees.push({ x: rand(1600, 2420), y: rand(1786, 1838), r: rand(7, 12) });

  for (const city of CITIES) {
    if (city.big) {
      specials.push({ t: 'label', x: city.x, y: 880, name: city.name, city: true });
      continue;
    }
    genTown(city);
  }

  for (let i = 0; i < 260; i++) {
    const x = rand(60, W - 60), y = rand(60, H - 60);
    if (x > 1520 && x < 2480 && y > 620 && y < 2200) continue;
    if (inRiver(x, y) || inSea(x, y)) continue;
    if (circleHitsBuilding(x, y, 34)) continue;
    let nearRoad = false;
    for (const r of roads) {
      if (r.o === 'v' && Math.abs(x - r.c) < 70 && y > r.a - 40 && y < r.b + 40) { nearRoad = true; break; }
      if (r.o === 'h' && Math.abs(y - r.c) < 70 && x > r.a - 40 && x < r.b + 40) { nearRoad = true; break; }
    }
    if (nearRoad) continue;
    trees.push({ x, y, r: rand(8, 15) });
  }
}

function genTown(city) {
  const defs = [
    { name: city.name + ' Stacija', kind: null, col: '#6e5b45' },
    { name: 'Veikals', kind: 'shop', col: '#3c6b4f' },
    { name: 'Policija', kind: 'police', col: '#274472' },
    { name: 'Slimnīca', kind: 'hospital', col: '#dfe6ec' },
    { name: 'Kafejnīca', kind: null, col: '#8a5a44' },
    { name: 'Viesnīca', kind: null, col: '#565b63' },
  ];
  const offs = [[50, 50], [150, 50], [50, 120], [150, 120], [50, 190], [150, 190]];
  let placed = 0;
  for (let i = 0; i < offs.length && placed < 5; i++) {
    const bw = 84, bh = 52;
    const bx = city.x + offs[i][0], by = city.y + offs[i][1];
    if (rectHitsRoad(bx, by, bw, bh)) continue;
    if (inRiver(bx, by) || inSea(bx, by) || circleHitsBuilding(bx + bw / 2, by + bh / 2, 60)) continue;
    const d = defs[placed++];
    const b = addBuilding(bx, by, bw, bh, d.col, { ht: rand(7, 11), name: d.name, kind: d.kind || undefined });
    if (d.kind === 'police') stations.police.push({ x: bx + bw / 2, y: by, spawn: { x: bx - 40, y: by + bh / 2 } });
    if (d.kind === 'hospital') stations.hospital.push({ x: bx + bw / 2, y: by, spawn: { x: bx - 40, y: by + bh / 2 } });
  }
  specials.push({ t: 'citysign', x: city.x - 70, y: city.y - 80, name: city.name });
  specials.push({ t: 'label', x: city.x + 40, y: city.y - 30, name: city.name, city: true });
}

function genBlockBuildings(blk) {
  const { x1, y1, x2, y2, style } = blk;
  const w = x2 - x1, h = y2 - y1;
  if (style === 'old') {
    const nx = Math.max(1, Math.round(w / 100)), ny = Math.max(1, Math.round(h / 100));
    const oldCols = ['#8a5a44', '#96705a', '#a8825f', '#7d5a50', '#9c8468', '#b0704f'];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const cx = x1 + (w / nx) * i, cy = y1 + (h / ny) * j;
      const bw = Math.min(w / nx - rand(6, 18), x1 + (w / nx) * (i + 1) - cx - 4);
      const bh = Math.min(h / ny - rand(6, 16), y1 + (h / ny) * (j + 1) - cy - 4);
      if (bw < 34 || bh < 34) continue;
      addBuilding(cx + rand(2, 6), cy + rand(2, 6), bw, bh, pick(oldCols), { ht: rand(8, 15) });
    }
  } else {
    const base = { central: '#4a5160', resid: '#5c6052', indust: '#50555c' }[style] || '#4a5160';
    const nx = clamp(Math.round(w / 170), 1, 4), ny = clamp(Math.round(h / 150), 1, 3);
    const cols = [base, '#454b58', '#3f4552', '#565b63'];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const cw = w / nx, chh = h / ny;
      const pad = rand(5, 14);
      const bw = Math.min(cw - pad * 2, 230), bh = Math.min(chh - pad * 2, 170);
      if (bw < 34 || bh < 34) continue;
      addBuilding(x1 + cw * i + (cw - bw) / 2, y1 + chh * j + (chh - bh) / 2, bw, bh, pick(cols), { ht: rand(6, 14) });
    }
  }
}

function clearRectBuildings(x, y, w, h) {
  for (let i = buildings.length - 1; i >= 0; i--) {
    const ob = buildings[i];
    if (ob.x < x + w && ob.x + ob.w > x && ob.y < y + h && ob.y + ob.h > y) buildings.splice(i, 1);
  }
}
function genRigaSpecial(sp) {
  if (sp.t === 'plaza') {
    clearRectBuildings(sp.x, sp.y, sp.w, sp.h);
    specials.push({ t: 'plaza', x: sp.x, y: sp.y, w: sp.w, h: sp.h });
    specials.push({ t: 'label', x: sp.x + sp.w / 2, y: sp.y + sp.h / 2, name: sp.name });
    addBuilding(sp.x + 18, sp.y + 16, sp.w * 0.55, 56, '#6d1a1a', { ht: 14, name: 'Melngalvju nams', landmark: true });
    return;
  }
  clearRectBuildings(sp.x, sp.y, sp.w, sp.h);
  const col = sp.col || { hospital: '#dfe6ec', police: '#274472', fire: '#8e2b25' }[sp.t] || '#8a7a62';
  addBuilding(sp.x, sp.y, sp.w, sp.h, col, {
    ht: sp.t === 'station' ? 16 : 13, name: sp.name, landmark: sp.t === 'landmark',
    tower: !!sp.tower, kind: ['hospital', 'police', 'fire', 'station'].includes(sp.t) ? sp.t : undefined,
  });
  if (sp.t === 'hospital') stations.hospital.push({ x: sp.x + sp.w / 2, y: sp.y, spawn: sp.spawn });
  if (sp.t === 'police') stations.police.push({ x: sp.x + sp.w / 2, y: sp.y, spawn: sp.spawn });
  if (sp.t === 'fire') stations.fire.push({ x: sp.x + sp.w / 2, y: sp.y, spawn: sp.spawn });
  if (sp.t !== 'station' && sp.t !== 'plaza') specials.push({ t: 'label', x: sp.x + sp.w / 2, y: sp.y - 8, name: sp.name });
}

function genBusinesses() {
  bizs = [];
  for (const d of BIZ_DEFS) {
    const w = d.bw || 130, h = d.bh || 74;
    const bx = d.bx, by = d.by;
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
  tram:         { width: 40, length: 70, wagons: 3, image: 'assets/transport/tram.png' },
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
const TRAM_CFG = TRANSPORT_CONFIG.tram;
const TRAM_WAGON_LEN = TRAM_CFG.length;   /* 70px per wagon, 3 wagons = 210px total */
function wrapS(rt, s) { const L = rt.len; return ((s % L) + L) % L; }
function tramProjectS(rt, x, y) {
  let best = 0, bd = 1e9, acc = 0;
  for (let i = 0; i < rt.pts.length - 1; i++) {
    const ax = rt.pts[i][0], ay = rt.pts[i][1], bx = rt.pts[i + 1][0], by = rt.pts[i + 1][1];
    const dx = bx - ax, dy = by - ay;
    const L2 = dx * dx + dy * dy || 1;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / L2, 0, 1);
    const d = dist(x, y, ax + dx * t, ay + dy * t);
    if (d < bd) { bd = d; best = acc + Math.sqrt(L2) * t; }
    acc += Math.sqrt(L2);
  }
  return best;
}
/* ================= car shops + tuning salons (Step 4b) =================
   Buy cars with game money (prices shown in EUR). Bought cars spawn in the
   shop garage row. Tuning works ONLY on owned cars (job cars are blocked). */
const CAR_CATALOG = [
  { id: 'sedan',     name: 'Rīgas Sedāns',  type: 'sedan',     price: 2500, desc: 'Reliable city car' },
  { id: 'hatchback', name: 'Kompakts',      type: 'hatchback', price: 2000, desc: 'Cheap and nimble' },
  { id: 'cabrio',    name: 'Kabriolets',    type: 'cabrio',    price: 4800, desc: 'Open-roof cruiser' },
  { id: 'taxi',      name: 'Taksi',         type: 'taxi',      price: 3500, desc: 'Yellow city legend' },
  { id: 'moto',      name: 'Motocikls',     type: 'moto',      price: 1600, desc: 'Fast between lanes' },
  { id: 'jeep',      name: 'Džips',         type: 'jeep',      price: 5600, desc: 'Closed offroad 4x4' },
  { id: 'truck',     name: 'Pikaps',        type: 'truck',     price: 6400, desc: 'Workhorse pickup' },
];
const TUNING = {
  paint:      { price: 250 },
  roof:       { price: 120 },
  wheels:     { classic: 0, sport: 350, offroad: 300, chrome: 400, racing: 320 },
  spoiler:    { none: 0, ducktail: 220, gtwing: 380, rally: 300 },
  bumper:     { standard: 0, sport: 260 },
  neon:       { off: 0, on: 320 },
  tint:       { none: 0, light: 140, dark: 240 },
  exhaust:    { standard: 0, sport: 190 },
  suspension: { normal: 0, low: 280, high: 280 },
  vinyl:      { none: 0, stripes: 260, flames: 420, skull: 380, flag: 300, number: 200, camo: 450, tribal: 350, lightning: 320 },
  vinylUpload: 250,
};
const PAINT_COLORS = ['#c0392b', '#e74c3c', '#ff6b3d', '#f39c12', '#f1c40f', '#b8d64a', '#2ecc71', '#1abc9c', '#00e5c0', '#00bcd4', '#00a8ff', '#2f6fd0', '#274472', '#5b3fd4', '#8e44ad', '#b967ff', '#e84393', '#ff5ea8', '#7f8c8d', '#95a5a6', '#2d3436', '#eaeaea', '#6d4c2f', '#d4af37'];
const NEON_COLORS = ['#00e5ff', '#ff2d55', '#39ff14', '#ffb400', '#b967ff', '#ff5ea8'];
const WHEEL_KEYS = ['classic', 'sport', 'offroad', 'chrome', 'racing'];
const SPOILER_KEYS = ['none', 'ducktail', 'gtwing', 'rally'];
const TINT_KEYS = ['none', 'light', 'dark'];
const SUSP_KEYS = ['normal', 'low', 'high'];
const BUMPER_KEYS = ['standard', 'sport'];
const EXHAUST_KEYS = ['standard', 'sport'];
const VINYL_KEYS = ['none', 'stripes', 'flames', 'skull', 'flag', 'number', 'camo', 'tribal', 'lightning'];
function defaultTune() {
  return { paintColor: null, paintFinish: 'metallic', roofColor: null, wheels: 'classic', spoiler: 'none',
    bumper: 'standard', neonColor: null, tint: 'none', vinyl: 'none', suspension: 'normal', exhaust: 'standard', vinylData: null };
}
const CAR_SHOPS = [], TUNING_SPOTS = [];
function placeCityBuilding(city, name, kind, col, w, h) {
  const offs = [[-250, 70], [-250, 170], [150, 70], [150, 170], [-250, -190], [150, -190], [70, 260], [-170, 260], [280, -60], [280, 120], [-150, -260], [70, -260],
    [70, 340], [-170, 340], [280, 260], [-280, 260], [280, -260], [-280, -260], [-340, 60], [340, 200], [-160, 440], [60, 440], [-160, -340], [160, -340]];
  for (const o of offs) {
    const bx = city.x + o[0], by = city.y + o[1];
    if (bx < 40 || by < 40 || bx + w > W - 40 || by + h > H - 40) continue;
    if (rectHitsRoad(bx, by, w, h)) continue;
    if (inRiver(bx, by) || inSea(bx, by)) continue;
    if (circleHitsBuilding(bx + w / 2, by + h / 2, 46)) continue;
    clearRectBuildings(bx, by, w, h);
    addBuilding(bx, by, w, h, col, { ht: 11, name, kind });
    specials.push({ t: 'label', x: bx + w / 2, y: by - 8, name });
    const spot = { name, x: bx, y: by, w, h, kind, zone: { x: bx + w / 2, y: by + h + 36 }, garage: { x: bx - 40, y: by + h + 26, step: 76, n: 3 } };
    return spot;
  }
  return null;
}
function genCarPlaces() {
  CAR_SHOPS.length = 0; TUNING_SPOTS.length = 0;
  /* Riga: existing Autoveikals building next to Central Station (RIGA_SPECIALS) */
  const riga = { name: 'Rīgas Auto Tirgus', x: 2000, y: 972, w: 140, h: 70, kind: 'carshop',
    zone: { x: 2070, y: 1060 }, garage: { x: 2008, y: 1056, step: 76, n: 6 } };
  CAR_SHOPS.push(riga);
  const tRiga = placeCityBuilding({ x: 2210, y: 1100 }, 'Rīgas Tuning Salonis', 'tuning', '#6e3d78', 120, 60);
  if (tRiga) TUNING_SPOTS.push(tRiga);
  for (const c of CITIES) {
    if (c.big) continue;
    if (['DAUGAVPILS', 'LIEPĀJA', 'JELGAVA'].includes(c.name)) {
      const sp = placeCityBuilding(c, c.name + ' Auto Tirgus', 'carshop', '#4a5160', 120, 60);
      if (sp) CAR_SHOPS.push(sp);
    }
    if (['JŪRMALA', 'DAUGAVPILS', 'LIEPĀJA', 'JELGAVA'].includes(c.name)) {
      const sp = placeCityBuilding(c, c.name + ' Tuning Salonis', 'tuning', '#6e3d78', 110, 56);
      if (sp) TUNING_SPOTS.push(sp);
    }
  }
}

/* ================= real estate + garages (Step 5) =================
   Apartments (1 garage slot), houses (3 slots), villa (5 slots) across
   Latvia. Garage entry model: { type, tune, fuel, cond, where, pos }
   where='garage' -> stored, where='map' -> in world / left on map with
   pos = last known position for the minimap "Your car" marker. */
const ESTATE_KINDS = {
  apartment: { slots: 1, w: 100, h: 60, col: '#8a7a62' },
  house:     { slots: 3, w: 116, h: 70, col: '#a8825f' },
  villa:     { slots: 5, w: 132, h: 84, col: '#c9b98a' },
};
const ESTATE_DEFS = [
  { id: 'apt_riga',       kind: 'apartment', name: 'Rīgas Dzīvoklis',      price: 6000,  anchor: { x: 1830, y: 1390 } },
  { id: 'apt_jurmala',    kind: 'apartment', name: 'Jūrmalas Dzīvoklis',   price: 7500,  anchor: { x: 780,  y: 1330 } },
  { id: 'apt_daugavpils', kind: 'apartment', name: 'Daugavpils Dzīvoklis', price: 4000,  anchor: { x: 3300, y: 2530 } },
  { id: 'apt_liepaja',    kind: 'apartment', name: 'Liepājas Dzīvoklis',   price: 4200,  anchor: { x: 590,  y: 2580 } },
  { id: 'house_riga',     kind: 'house',     name: 'Rīgas Māja',            price: 15000, anchor: { x: 2160, y: 1450 } },
  { id: 'house_jelgava',  kind: 'house',     name: 'Jelgavas Māja',         price: 11000, anchor: { x: 1890, y: 2310 } },
  { id: 'house_valmiera', kind: 'house',     name: 'Valmieras Māja',        price: 9000,  anchor: { x: 2980, y: 780 } },
  { id: 'villa_jurmala',  kind: 'villa',     name: 'Jūrmalas Vila',         price: 30000, anchor: { x: 640,  y: 1180 } },
];
const ESTATE_SPOTS = [];
function genEstates() {
  ESTATE_SPOTS.length = 0;
  for (const def of ESTATE_DEFS) {
    const k = ESTATE_KINDS[def.kind];
    const spot = placeCityBuilding(def.anchor, def.name, 'estate', k.col, k.w, k.h);
    if (spot) {
      spot.id = def.id; spot.estate = def.kind; spot.price = def.price; spot.slots = k.slots;
      spot.door = { x: spot.x + spot.w / 2, y: spot.y + spot.h + 24 };
      spot.garage.n = Math.min(6, k.slots + 1);
      spot.garage.step = Math.max(60, Math.floor(260 / spot.garage.n));
      ESTATE_SPOTS.push(spot);
    }
  }
  return ESTATE_SPOTS.length;
}
function ownedEstates() {
  return player.estates.map(id => ESTATE_SPOTS.find(s => s.id === id)).filter(Boolean);
}
function garageCapacity() {
  let n = 0;
  for (const id of player.estates) {
    const sp = ESTATE_SPOTS.find(s => s.id === id);
    if (sp) n += sp.slots;
  }
  return n;
}
function carsInGarage() {
  return player.garage.filter(e => e && e.where === 'garage').length;
}

/* ================= job center + territories (Step 6) ================= */
let JOB_CENTER = null;
function genJobCenter() {
  JOB_CENTER = placeCityBuilding({ x: 2230, y: 1650 }, 'Rīgas Darba Centrs', 'jobcenter', '#3d5a80', 110, 56)
    || placeCityBuilding({ x: 2050, y: 1400 }, 'Rīgas Darba Centrs', 'jobcenter', '#3d5a80', 110, 56)
    || null;
}
const TERRITORIES = [
  { id: 'centre',     name: 'Centrs',     x: 2000, y: 1300, r: 170, income: 400 },
  { id: 'purvciems',  name: 'Purvciems',  x: 2700, y: 1300, r: 170, income: 280 },
  { id: 'imanta',     name: 'Imanta',     x: 1500, y: 1100, r: 170, income: 280 },
  { id: 'bolderaja',  name: 'Bolderāja', x: 1250, y: 800,  r: 150, income: 240 },
  { id: 'jurmala',    name: 'Jūrmala',   x: 700,  y: 1250, r: 180, income: 320 },
  { id: 'jelgava',    name: 'Jelgava',    x: 1800, y: 2230, r: 180, income: 300 },
  { id: 'daugavpils', name: 'Daugavpils', x: 3400, y: 2450, r: 180, income: 350 },
  { id: 'liepaja',    name: 'Liepāja',   x: 500,  y: 2500, r: 180, income: 320 },
  { id: 'ventspils',  name: 'Ventspils',  x: 700,  y: 620,  r: 160, income: 300 },
  { id: 'rezekne',    name: 'Rēzekne',   x: 3520, y: 1700, r: 160, income: 280 },
];
function genTerritories() {
  for (const t of TERRITORIES) t.owner = Math.random() < 0.4 ? randi(0, GANGS.length - 1) : null;
}
function playerTerritories() { return TERRITORIES.filter(t => t.owner === 'player'); }
function spawnTrams() {
  trams.length = 0; TRAM_STOPS.length = 0;
  TRAM_ROUTES.forEach((rt, ri) => {
    rt.segs = []; rt.len = 0;
    for (let i = 0; i < rt.pts.length - 1; i++) {
      const l = dist(rt.pts[i][0], rt.pts[i][1], rt.pts[i + 1][0], rt.pts[i + 1][1]);
      rt.segs.push(l); rt.len += l;
    }
    rt.stops = [];
    for (const sd of rt.stopDefs) {
      let s = tramProjectS(rt, sd[0], sd[1]);
      if (s >= rt.len - 0.5) s = 0;
      rt.stops.push({ s, name: sd[2] });
      TRAM_STOPS.push({ route: ri, num: rt.num, x: sd[0], y: sd[1], name: sd[2] });
    }
    rt.stops.sort((a, b) => a.s - b.s);
    const tm = {
      route: ri, s: rt.stops[0].s, speed: 0, cruise: 110, stopT: 2, stopIdx: 0,
      driver: 'ai', wagons: [],
    };
    for (let i = 0; i < TRAM_CFG.wagons; i++) tm.wagons.push(railPointAt(rt, wrapS(rt, tm.s - i * TRAM_WAGON_LEN)));
    trams.push(tm);
  });
}
function spawnTrains() {
  trains.length = 0;
  const total = TRAIN_CFG.wagons * (TRAIN_CFG.wagonLength + TRAIN_WAGON_SPACING);
  RAIL_ROUTES.forEach((rt, ri) => {
    trains.push({ route: ri, s: rand(total + 40, Math.max(total + 60, rt.len - total - 40)), dir: Math.random() < 0.5 ? 1 : -1, speed: 150, total });
  });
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
  const type = pick(['sedan', 'sedan', 'sedan', 'hatchback', 'taxi', 'cabrio', 'jeep', 'truck', 'moto', 'bus', 'trolleybus']);
  const v = makeVehicle(type, x, y, 0, 'ai');
  v.axis = seg.o; v.sign = sign; v.lane = lane; v.seg = seg;
  v.speed = v.cruise;
  v.angle = seg.o === 'v' ? (sign > 0 ? Math.PI / 2 : -Math.PI / 2) : (sign > 0 ? 0 : Math.PI);
}
function spawnParked() {
  const spawnCars = ['sedan', 'hatchback', 'cabrio', 'jeep', 'truck', 'taxi', 'moto', 'sedan'];
  spawnCars.forEach((tp, i) => makeVehicle(tp, 1780 + i * 56, 1540, 0, 'parked'));
  for (let i = 0; i < 34; i++) {
    const seg = pick(roads);
    const side = Math.random() < 0.5 ? 1 : -1;
    const lane = seg.c + side * (ROAD_HALF - 8);
    const m = rand(seg.a + 80, seg.b - 80);
    const x = seg.o === 'v' ? lane : m, y = seg.o === 'v' ? m : lane;
    if (riverBlocked(x, y) || dist(x, y, SPAWN.x, SPAWN.y) < 320) continue;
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
  for (let i = 0; i < 80; i++) spawnPed();
}
function nearestSegs(x, y, n) {
  const scored = roads.map(s => {
    const d = s.o === 'v'
      ? Math.hypot(Math.abs(x - s.c), clamp(y, s.a, s.b) - y)
      : Math.hypot(Math.abs(y - s.c), clamp(x, s.a, s.b) - x);
    return { s, d };
  }).sort((a, b) => a.d - b.d);
  return scored.slice(0, n).map(e => e.s);
}
function sidewalkPoint(nearX, nearY, maxR) {
  for (let i = 0; i < 10; i++) {
    const seg = (i < 7 && nearX != null) ? pick(nearestSegs(nearX, nearY, 4)) : pick(roads);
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
  if (target > 0) {
    outer: for (const tm of trams) {
      for (const wg of tm.wagons) {
        if (wg && dist(wg.x, wg.y, px, py) < 60) { target = 0; break outer; }
      }
    }
  }
  if (target > 0 && !player.car && dist(player.x, player.y, px, py) < 34) target = 0;
  if (target > 0) {
    for (const p of peds) if (dist(p.x, p.y, px, py) < 26) { target = 0; break; }
  }

  if (v.speed < target) v.speed = Math.min(target, v.speed + 130 * dt);
  else v.speed = Math.max(target, v.speed - 260 * dt);
  if (v.speed < 0) v.speed = 0;

  const nm = m + v.sign * v.speed * dt;
  if (nm < v.seg.a - 24 || nm > v.seg.b + 24) { respawnTrafficCar(v); return; }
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
  return { x: best, y: y < (RIVER.y1 + RIVER.y2) / 2 ? RIVER.y1 - 50 : RIVER.y2 + 50 };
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
