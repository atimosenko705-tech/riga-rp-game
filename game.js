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
    x: SPAWN.x, y: SPAWN.y, biz: {}, garage: [], estates: [], spawnAt: 'station', playtime: 0, created: Date.now() };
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

/* ================= world: REAL-SCALE Latvia (Step 8 + 8b) =================
   9000 x 4000 px. Scale: 1 km real = 20 px. Map border = REAL Latvia border
   from latvia.geojson (glynnbird/countriesgeojson, 21-vertex polygon).
   Projection: x = (lng - 20.9) / 7.3 * 9000, y = (58.0 - lat) / 2.4 * 4000
   (lat 55.6-58.0 -> y 0-4000, lng 20.9-28.2 -> x 0-9000).
   Outside the polygon = sea / abroad: player blocked, 'Iziet no Latvijas' msg. */
let W = 9000, H = 4000;
const ROAD_HALF = 30, SIDEWALK = 16, LANE = 14;

/* REAL Latvia border polygon, projected from lat/lng of latvia.geojson
   (21.0558,56.0311)->(21.0904,56.7839)->...->(22.2012,56.3378), ring closed */
const LV_BORDER = [
  [192, 3282], [235, 2027], [841, 980], [2003, 411], [2981, 1656],
  [3970, 1624], [4208, 344], [5258, 50], [5798, 254], [6858, 873],
  [7875, 876], [8468, 1260], [8571, 2068], [8971, 3051], [7644, 3695],
  [6896, 3975], [5712, 3166], [5056, 3059], [4883, 2712], [3671, 2877],
  [1604, 2770],
];
const LV_BB = (() => {
  let x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
  for (const p of LV_BORDER) { x1 = Math.min(x1, p[0]); y1 = Math.min(y1, p[1]); x2 = Math.max(x2, p[0]); y2 = Math.max(y2, p[1]); }
  return { x1, y1, x2, y2 };
})();

/* rivers: polylines east -> west, widths in px (Daugava Daugavpils->Riga->sea,
   Gauja north, Lielupe south of Riga; mouths on the real geojson coast) */
const RIVERS = [
  { name: 'Daugava', w: 60, pts: [[8250, 3200], [7800, 3350], [7300, 3300], [6927, 3550], [6500, 3400], [6115, 2560], [5600, 2560], [5257, 2450], [4800, 2380], [4553, 2350], [4300, 2380], [4145, 2370], [3945, 2370], [3720, 2360], [3665, 2340], [3700, 2100], [3900, 1800], [3950, 1625]] },
  { name: 'Gauja', w: 32, pts: [[7400, 1000], [6800, 900], [6300, 700], [5900, 900], [5387, 1200], [5100, 1330], [4870, 1500], [4600, 1100], [4400, 800], [4210, 400]] },
  { name: 'Lielupe', w: 26, pts: [[4600, 2700], [4400, 2740], [4145, 2730], [3900, 2740], [3600, 2650], [3350, 2400], [3400, 2000], [3550, 1800], [3600, 1640]] },
];
for (const rv of RIVERS) {
  let x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
  for (const p of rv.pts) { x1 = Math.min(x1, p[0]); y1 = Math.min(y1, p[1]); x2 = Math.max(x2, p[0]); y2 = Math.max(y2, p[1]); }
  rv.bb = { x1: x1 - rv.w, y1: y1 - rv.w, x2: x2 + rv.w, y2: y2 + rv.w };
}

const RIVER = { x1: 3665, y1: 2340, y2: 2400 };        /* Daugava main band through Riga (compat) */
const BEACH = { x1: 3020, y1: 1616, x2: 3950, y2: 1670 }; /* Jurmala beach, gulf shore west of Riga */
const BRIDGES = [3745, 4145, 4345];
const BRIDGE_RECTS = [];

const SPAWN = { x: 3945, y: 1950 };                    /* in front of Riga Central Station */
const STATION = { x: 3845, y: 2010, w: 200, h: 80, name: 'Rīgas Centrālā Stacija' };

const CITIES = [
  { name: 'RĪGA', x: 3945, y: 1750, big: true },
  { name: 'JŪRMALA', x: 3268, y: 1750 },
  { name: 'VENTSPILS', x: 900, y: 1080 },
  { name: 'LIEPĀJA', x: 320, y: 2483 },
  { name: 'JELGAVA', x: 3420, y: 2180 },
  { name: 'DAUGAVPILS', x: 6927, y: 3480 },
  { name: 'RĒZEKNE', x: 7915, y: 2500 },
  { name: 'VALMIERA', x: 5572, y: 767 },
  { name: 'CĒSIS', x: 5387, y: 1150 },
  { name: 'SIGULDA', x: 4870, y: 1417 },
  { name: 'KULDĪGA', x: 1319, y: 1717 },
  { name: 'TALSI', x: 2079, y: 1267 },
  { name: 'TUKUMS', x: 2774, y: 1717 },
  { name: 'SALDUS', x: 1956, y: 2233 },
  { name: 'OGRE', x: 4553, y: 1967 },
  { name: 'BAUSKA', x: 4145, y: 2620 },
  { name: 'MADONA', x: 6575, y: 1917 },
  { name: 'JEKABPILS', x: 6115, y: 2470 },
  { name: 'LUDZA', x: 8408, y: 2417 },
  { name: 'KRASLAVA', x: 7742, y: 3480 },
  { name: 'AL\u016aKSNE', x: 7364, y: 967 },
  { name: 'GULBENE', x: 7218, y: 1367 },
  { name: 'BALVI', x: 7825, y: 1450 },
  { name: 'DOBELE', x: 2934, y: 2300 },
  { name: 'AIZKRAUKLE', x: 5219, y: 2333 },
];

/* villages along the highways: main street, 5-15 houses, shop, bus stop, name sign */
const VILLAGES = [
  { name: '\u0100da\u017ei', x: 4550, y: 1430 },
  { name: 'Saulkrasti', x: 4400, y: 1233 },
  { name: 'Olaine', x: 3300, y: 2140 },
  { name: 'Skrunda', x: 1307, y: 2100 },
  { name: 'Ug\u0101le', x: 1270, y: 1480 },
  { name: 'Ik\u0161\u0137ile', x: 4640, y: 2160 },
  { name: 'Lielv\u0101rde', x: 5000, y: 2160 },
  { name: 'P\u013cavi\u0146as', x: 5740, y: 2380 },
  { name: 'Il\u016bkste', x: 6682, y: 3360 },
  { name: 'Karsava', x: 8148, y: 2060 },
  { name: 'Vi\u013c\u0101ni', x: 7504, y: 2380 },
  { name: 'Prei\u013ci', x: 7151, y: 2620 },
  { name: 'St\u0101meriena', x: 6805, y: 1700 },
  { name: 'Kandava', x: 2306, y: 1600 },
  { name: 'T\u011brvete', x: 2684, y: 2660 },
];

/* roundabouts at big crossroads: circular ring road + grass island */
const ROUNDABOUTS = [
  { x: 4145, y: 1950, r: 62 },   /* R\u012bga centre */
  { x: 3420, y: 2180, r: 62 },   /* Jelgava centre */
  { x: 6647, y: 3480, r: 62 },   /* Daugavpils centre */
  { x: 320, y: 2233, r: 62 },    /* Liep\u0101ja centre */
];

/* street name pool for towns/villages */
const STREET_NAMES = ['Skolas iela', 'Parks iela', 'Dzirnavu iela', 'Jaun\u0101 iela', 'B\u0113rzu iela', 'Kalna iela', 'Celtnieku iela', 'Stacijas iela', 'Daugavas iela', 'Rajona iela'];

/* highways: waypoint chains expanded to axis-aligned staircase segments
   A6 Riga-Daugavpils, A9 Riga-Liepaja, A10 Riga-Ventspils, A1/A2 north,
   A7 Riga-Bauska, A8 Riga-Jurmala, A11 coast, A12 Jekabpils-Rezekne */
const HIGHWAY_CHAINS = [
  { n: 'A2', pts: [[4345, 1550], [4870, 1550], [4870, 1417]] },
  { n: 'A1', pts: [[4870, 1417], [5387, 1417], [5387, 1150], [5572, 1150], [5572, 767]] },
  { n: 'A6', pts: [[4345, 1950], [4553, 1950], [4553, 2500], [6115, 2500], [6115, 3480], [6927, 3480]] },
  { n: 'A12', pts: [[6115, 2500], [6115, 1917], [6575, 1917], [6575, 2500], [7915, 2500], [7915, 2183], [8148, 2183], [8148, 2417], [8408, 2417]] },
  { n: 'A9', pts: [[3545, 1950], [3420, 1950], [3420, 2180], [1956, 2180], [1956, 2233], [320, 2233], [320, 2483]] },
  { n: 'A8', pts: [[3545, 1750], [3268, 1750]] },
  { n: 'A7', pts: [[4145, 1950], [4145, 2620]] },
  { n: 'A10', pts: [[3545, 1750], [2774, 1750], [2774, 1717], [2079, 1717], [2079, 1267], [900, 1267], [900, 1080]] },
  { n: 'A11', pts: [[900, 1080], [900, 1717], [1319, 1717], [1319, 2233]] },
  /* regional roads to the new cities (real Latvian P-numbering) */
  { n: 'P37', pts: [[6575, 1917], [6575, 1583], [7218, 1583], [7218, 1367]] },   /* Madona-Gulbene */
  { n: 'P40', pts: [[7218, 1367], [7364, 1367], [7364, 967]] },                  /* Gulbene-Aluksne */
  { n: 'P43', pts: [[7364, 967], [7825, 967], [7825, 1450]] },                   /* Aluksne-Balvi */
  { n: 'P60', pts: [[6927, 3480], [7742, 3480]] },                               /* Daugavpils-Kraslava */
  { n: 'P103', pts: [[2934, 2180], [2934, 2300]] },                              /* A9-Dobele */
  { n: 'P104', pts: [[5219, 2500], [5219, 2333]] },                              /* A6-Aizkraukle */
];
function pushHighwayChain(pts) {
  for (let i = 0; i < pts.length - 1; i++) {
    const x1 = pts[i][0], y1 = pts[i][1], x2 = pts[i + 1][0], y2 = pts[i + 1][1];
    if (y1 !== y2) roads.push({ o: 'v', c: x1, a: Math.min(y1, y2), b: Math.max(y1, y2), cross: [] });
    if (x1 !== x2) roads.push({ o: 'h', c: y2, a: Math.min(x1, x2), b: Math.max(x1, x2), cross: [] });
  }
}
/* Riga street grid (re-projected to Riga lat 56.95 / lng 24.10).
   Real gulf coast (latvia.geojson) runs at y~1624-1656 through Riga, so the
   grid starts at y=1700; row 1550 only exists east of x=4020 where the coast
   turns NE toward Vidzeme. */
const RIGA_V = [3545, 3745, 4145, 4345];
const RIGA_H = [1750, 1950, 2150];
const RIGA_H_N = 1700;                    /* grid north edge (south of coast) */
const RIGA_H_S = 2550;                    /* Mukusalas iela, left bank */

/* railway routes (polylines), trains ONLY on rails */
const RAIL_ROUTES = [
  { name: 'Rīga—Jelgava', pts: [[3945, 1920], [3800, 2050], [3420, 2180]] },
  { name: 'Rīga—Jūrmala—Tukums', pts: [[3945, 1820], [3268, 1750], [2774, 1717]] },
  { name: 'Rīga—Daugavpils', pts: [[3945, 1950], [4300, 2100], [4700, 2260], [6115, 2500], [6927, 3480]] },
  { name: 'Rīga—Valmiera', pts: [[3945, 1830], [4400, 1600], [4870, 1417], [5387, 1150], [5572, 767]] },
];

/* tram routes (Riga, closed loops on street rails) + fixed stop lists */
const TRAM_ROUTES = [
  { num: '1', name: 'Centrālā stacija — Brīvības iela — Vecrīga',
    pts: [[3895, 1950], [3545, 1950], [3545, 1750], [3745, 1750], [3745, 1950], [3895, 1950]],
    stopDefs: [[3895, 1950, 'Centrālā stacija'], [3545, 1850, 'Brīvības iela'], [3545, 1750, 'Vecrīga'], [3745, 1950, 'Stacijas laukums']] },
  { num: '2', name: 'Centrālā stacija — Pārdaugava',
    pts: [[3895, 1950], [3745, 1950], [3745, 2550], [4145, 2550], [4145, 1950], [3895, 1950]],
    stopDefs: [[3895, 1950, 'Centrālā stacija'], [3745, 2350, 'Daugava tilts'], [3745, 2550, 'Pārdaugava'], [4145, 2550, 'Mūkusalas iela'], [4145, 2350, 'Akmens tilts']] },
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
  { t: 'police', name: 'Vecrīgas Policija', x: 3605, y: 1810, w: 80, h: 60, spawn: { x: 3545, y: 1850 } },
  { t: 'landmark', name: 'Rīgas Pils', x: 3600, y: 2410, w: 95, h: 88, col: '#7d6a4f' },
  { t: 'landmark', name: 'Rīgas Doms', x: 3600, y: 2120, w: 90, h: 80, col: '#6e5b45', tower: true },
  { t: 'market', name: 'Rīgas Centrāltirgus', x: 3995, y: 2448, w: 90, h: 48, col: '#7a5c43' },
  { t: 'hospital', name: 'Slimnīca', x: 4205, y: 1410, w: 80, h: 70, spawn: { x: 4325, y: 1440 } },
  { t: 'fire', name: 'Ugunsdzēsība', x: 4205, y: 1810, w: 80, h: 60, spawn: { x: 4325, y: 1840 } },
  { t: 'carshop', name: 'Autoveikals', x: 3945, y: 1830, w: 140, h: 70, col: '#4a5160' },
  { t: 'plaza', name: 'Rātslaukums', x: 3591, y: 2010, w: 108, h: 108 },
];

const BIZ_DEFS = [
  { name: 'Maxima X', type: 'shop', price: 1800, income: 120, bx: 3795, by: 1225, bw: 120, bh: 70 },
  { name: 'Rimi Centrs', type: 'shop', price: 2200, income: 150, bx: 4205, by: 1610, bw: 90, bh: 74 },
  { name: 'Narvesen Vecrīga', type: 'shop', price: 1500, income: 100, bx: 3601, by: 1210, bw: 90, bh: 74 },
  { name: 'Old Town Souvenirs', type: 'shop', price: 1600, income: 110, bx: 3845, by: 1610, bw: 110, bh: 60 },
  { name: 'Mūkusalas Veikals', type: 'shop', price: 1400, income: 100, bx: 3845, by: 2450, bw: 110, bh: 48 },
  { name: 'Ķīpsala Shop', type: 'shop', price: 1400, income: 100, bx: 3601, by: 2010, bw: 90, bh: 60 },
  { name: 'Jūrmalas Veikals', type: 'shop', price: 1900, income: 130, bx: 3180, by: 1860, bw: 110, bh: 60 },
  { name: 'Maskavas Minimarket', type: 'shop', price: 1600, income: 110, bx: 4205, by: 2225, bw: 90, bh: 48 },
  { name: 'Grīziņkalns Shop', type: 'shop', price: 1500, income: 110, bx: 4205, by: 1210, bw: 90, bh: 74 },
  { name: 'Vecmīlgrāvis Veikals', type: 'shop', price: 1500, income: 110, bx: 3935, by: 1210, bw: 120, bh: 74 },
  { name: 'Swedbank', type: 'bank', price: 7500, income: 500, bx: 4400, by: 1210, bw: 120, bh: 74 },
  { name: 'SEB', type: 'bank', price: 6500, income: 420, bx: 4205, by: 2050, bw: 90, bh: 74 },
  { name: 'Citadele', type: 'bank', price: 6000, income: 380, bx: 4395, by: 2460, bw: 130, bh: 74 },
  { name: 'Luminor', type: 'bank', price: 5500, income: 350, bx: 3597, by: 2900, bw: 90, bh: 60 },
  { name: 'Rīgas Banka', type: 'bank', price: 6500, income: 400, bx: 3805, by: 2600, bw: 110, bh: 60 },
  { name: 'Central Bank', type: 'bank', price: 9000, income: 550, bx: 7790, by: 2600, bw: 110, bh: 60 },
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
const PANELS = ['authPanel', 'charPanel', 'pausePanel', 'bizPanel', 'jobPanel', 'carPanel', 'tunePanel', 'estatePanel', 'garagePanel'];

/* ================= game state ================= */
let state = 'auth';           // auth | chars | play
let menuOpen = false;
let gameTime = 8 * 60;        // in-game minutes; 1 real sec = 1 game min
let elapsed = 0;
let incomeTimer = 0;
let lastCrime = -999, lastDamage = -999;
let lastBorderMsg = -9;
const cam = { x: SPAWN.x, y: SPAWN.y };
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
  estates: [], spawnAt: 'station',
  attackCd: 0, sprayCd: 0, dead: false, anim: 0, loadApplied: false,
};

const vehicles = [], peds = [], cops = [], gangsters = [], bullets = [], floaters = [], particles = [], fires = [];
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
function toast(text, color) {
  ui.toast.textContent = text;
  if (color) ui.toast.style.color = color; else ui.toast.style.color = '';
  ui.toast.classList.remove('hidden'); toastT = 3.4;
}
function floater(x, y, text, color = '#2ecc71') {
  floaters.push({ x, y, text, color, life: 2.2, vy: -26 });
}

/* ================= world generation ================= */
function pipPoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
function inRiver(x, y) {
  const rv = RIVERS[0];
  if (x < rv.bb.x1 || x > rv.bb.x2 || y < rv.bb.y1 || y > rv.bb.y2) return false;
  const hw = rv.w / 2;
  for (let i = 1; i < rv.pts.length; i++) {
    if (segDist(x, y, rv.pts[i - 1][0], rv.pts[i - 1][1], rv.pts[i][0], rv.pts[i][1]) < hw) return true;
  }
  return false;
}
function inLV(x, y) {
  if (x < LV_BB.x1 || x > LV_BB.x2 || y < LV_BB.y1 || y > LV_BB.y2) return false;
  return pipPoly(LV_BORDER, x, y);
}
function inWater(x, y) {
  if (!inLV(x, y)) return true;                 /* outside Latvia = sea / border */
  for (const rv of RIVERS) {
    if (x < rv.bb.x1 || x > rv.bb.x2 || y < rv.bb.y1 || y > rv.bb.y2) continue;
    const hw = rv.w / 2;
    for (let i = 1; i < rv.pts.length; i++) {
      if (segDist(x, y, rv.pts[i - 1][0], rv.pts[i - 1][1], rv.pts[i][0], rv.pts[i][1]) < hw) return true;
    }
  }
  return false;
}
function inSea(x, y) { return !inLV(x, y); }
function onBridge(x, y) {
  for (const b of BRIDGE_RECTS) if (x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2) return true;
  return false;
}
/* bridges are auto-detected: roads sampled every 6px where they cross water */
function buildBridges() {
  BRIDGE_RECTS.length = 0;
  for (const r of roads) {
    const horiz = r.o === 'h';
    let start = null, last = null;
    const flush = () => {
      if (start === null) return;
      const pad = ROAD_HALF + 14;
      if (horiz) BRIDGE_RECTS.push({ x1: start - 12, y1: r.c - pad, x2: last + 12, y2: r.c + pad });
      else BRIDGE_RECTS.push({ x1: r.c - pad, y1: start - 12, x2: r.c + pad, y2: last + 12 });
      start = null;
    };
    for (let m = Math.min(r.a, r.b); m <= Math.max(r.a, r.b); m += 6) {
      const x = horiz ? m : r.c, y = horiz ? r.c : m;
      if (inWater(x, y)) { if (start === null) start = m; last = m; }
      else flush();
    }
    flush();
  }
}
function riverBlocked(x, y) { return edWaterBlocked(x, y) || (inWater(x, y) && !onBridge(x, y)); }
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

  for (const ch of HIGHWAY_CHAINS) pushHighwayChain(ch.pts);
  for (const x of RIGA_V) {
    const a = x === 4345 ? 1500 : RIGA_H_N;   /* 4345 reaches north to meet A2 */
    if (BRIDGES.includes(x)) {
      roads.push({ o: 'v', c: x, a, b: 2750, cross: [] });
    } else {
      roads.push({ o: 'v', c: x, a, b: RIVER.y1 - 20, cross: [] });
      roads.push({ o: 'v', c: x, a: RIVER.y2 + 20, b: 2750, cross: [] });
    }
  }
  for (const y of RIGA_H) roads.push({ o: 'h', c: y, a: 3545, b: 4345, cross: [] });
  roads.push({ o: 'h', c: RIGA_H_S, a: 3545, b: 4345, cross: [] });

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
    pushBlock(x1, RIGA_H[RIGA_H.length - 1] + half, x2, RIVER.y1 - 40, ci === 1 ? 'central' : 'resid', ci === 1);
    pushBlock(x1, RIVER.y2 + 46, x2, RIGA_H_S - half, 'resid', true);
  }

  for (const sp of RIGA_SPECIALS) genRigaSpecial(sp);

  parks.push({ x: 3525, y: 2230, w: 860, h: 60, name: 'Daugavas promenāde' });
  for (let i = 0; i < 16; i++) trees.push({ x: rand(3545, 4365), y: rand(2236, 2288), r: rand(7, 12) });

  for (const city of CITIES) {
    if (city.big) {
      specials.push({ t: 'label', x: city.x, y: 1685, name: city.name, city: true });
      continue;
    }
    genTown(city);
  }

  fixVillages();
  for (const v of VILLAGES) genVillage(v);

  buildBridges();

  /* Latvia is ~50% forest: dense tree cover between cities */
  for (let i = 0; i < 12000; i++) {
    const x = rand(60, W - 60), y = rand(60, H - 60);
    if (x > 3465 && x < 4425 && y > 1070 && y < 2650) continue;
    if (inWater(x, y)) continue;
    if (circleHitsBuilding(x, y, 34)) continue;
    let nearRoad = false;
    for (const r of roads) {
      if (r.o === 'v' && Math.abs(x - r.c) < 70 && y > r.a - 40 && y < r.b + 40) { nearRoad = true; break; }
      if (r.o === 'h' && Math.abs(y - r.c) < 70 && x > r.a - 40 && x < r.b + 40) { nearRoad = true; break; }
    }
    if (nearRoad) continue;
    trees.push({ x, y, r: rand(8, 15) });
  }

  for (const ra of ROUNDABOUTS) trees.push({ x: ra.x, y: ra.y, r: 16 });

  sweepBuildingsOffRoads();
  assignDoors();
}

/* villages were hand-placed near highways: snap each onto a real road spot
   that is dry, inside the border and as far as possible from city cores, so
   village streets never sweep city houses */
function fixVillages() {
  for (const v of VILLAGES) {
    let best = null;
    for (let dy = -600; dy <= 600; dy += 20) for (let dx = -600; dx <= 600; dx += 20) {
      const x = v.x + dx, y = v.y + dy;
      if (!segAtPoint(x, y) || inWater(x, y)) continue;
      const dc = Math.min(...CITIES.map(c => dist(x, y, c.x, c.y)));
      const score = (dc >= 780 ? 0 : (780 - dc) * 10) + Math.hypot(dx, dy);
      if (!best || score < best[2]) best = [x, y, score];
    }
    if (best) { v.x = Math.round(best[0]); v.y = Math.round(best[1]); }
  }
}

/* towns whose local streets would reach a neighbouring town's core get their
   span trimmed - a road pushed after another town's houses would get those
   houses swept off the map (Aluksne/Gulbene are only ~426px apart) */
function trimRoadFromCities(o, c, a, b, self) {
  for (const oc of CITIES) {
    if (oc === self) continue;
    const perp = o === 'v' ? c - oc.x : c - oc.y;
    if (Math.abs(perp) >= 510) continue;
    const reach = Math.sqrt(510 * 510 - perp * perp);
    const fc = o === 'v' ? oc.y : oc.x;
    const f1 = fc - reach, f2 = fc + reach;
    if (f1 <= a && f2 >= b) return null;
    if (b > f1 && b < f2) b = f1;
    if (a < f2 && a > f1) a = f2;
    if (b - a < 120) return null;
  }
  return [a, b];
}

function genTown(city) {
  /* local streets: 2 vertical + 2 horizontal, sampled for water and skipped if they would cross it */
  const lroads = [
    { o: 'v', c: city.x - 280, a: city.y - 380, b: city.y + 380 },
    { o: 'v', c: city.x + 280, a: city.y - 380, b: city.y + 380 },
    { o: 'h', c: city.y - 280, a: city.x - 380, b: city.x + 380 },
    { o: 'h', c: city.y + 280, a: city.x - 380, b: city.x + 380 },
  ];
  for (const r of lroads) {
    let wet = false;
    for (let m = Math.min(r.a, r.b); m <= Math.max(r.a, r.b) && !wet; m += 40) {
      const x = r.o === 'v' ? r.c : m, y = r.o === 'v' ? m : r.c;
      if (inWater(x, y)) wet = true;
    }
    if (!wet) {
      const tr = trimRoadFromCities(r.o, r.c, r.a, r.b, city);
      if (!tr) wet = true; else { r.a = tr[0]; r.b = tr[1]; }
    }
    if (wet) continue;
    roads.push({ o: r.o, c: r.c, a: r.a, b: r.b, cross: [], local: true });
  }
  const defs = [
    { name: city.name + ' Stacija', kind: null, col: '#6e5b45' },
    { name: 'Veikals', kind: 'shop', col: '#3c6b4f' },
    { name: 'Policija', kind: 'police', col: '#274472' },
    { name: 'Slimnīca', kind: 'hospital', col: '#dfe6ec' },
    { name: 'Kafejnīca', kind: null, col: '#8a5a44' },
    { name: 'Viesnīca', kind: null, col: '#565b63' },
  ];
  const offs = [];
  for (let gy = -7; gy <= 7; gy++) for (let gx = -7; gx <= 7; gx++) {
    if (!gx && !gy) continue;
    offs.push([gx * 110 + (Math.abs(gy) % 2 ? 40 : 0), gy * 110]);
  }
  offs.sort((a, b) => (a[0] * a[0] + a[1] * a[1]) - (b[0] * b[0] + b[1] * b[1]));
  const target = 10 + Math.floor(Math.random() * 15);
  let placed = 0;
  const tryHouse = (bx, by) => {
    const bw = 84, bh = 52;
    if (rectHitsRoad(bx, by, bw, bh)) return false;
    if (riverBlocked(bx, by) || riverBlocked(bx + bw, by) || riverBlocked(bx, by + bh) || riverBlocked(bx + bw, by + bh)) return false;
    for (const ob of buildings) if (ob.x < bx + bw + 6 && ob.x + ob.w > bx - 6 && ob.y < by + bh + 6 && ob.y + ob.h > by - 6) return false;
    const d = defs[Math.min(placed, defs.length - 1)];
    addBuilding(bx, by, bw, bh, d.col, { ht: rand(7, 11), name: d.name, kind: d.kind || undefined });
    if (d.kind === 'police') stations.police.push({ x: bx + bw / 2, y: by, spawn: { x: bx - 40, y: by + bh / 2 } });
    if (d.kind === 'hospital') stations.hospital.push({ x: bx + bw / 2, y: by, spawn: { x: bx - 40, y: by + bh / 2 } });
    placed++;
    return true;
  };
  for (let i = 0; i < offs.length && placed < target; i++) {
    tryHouse(city.x + offs[i][0], city.y + offs[i][1]);
  }
  /* river/road-squeezed towns (e.g. Bauska between A7 + Lielupe): dense scan,
     nearest valid spots to the centre first */
  const nearCnt = buildings.filter(b => Math.abs(b.x + b.w / 2 - city.x) < 460 && Math.abs(b.y + b.h / 2 - city.y) < 460).length;
  if (nearCnt < 12) {
    const cap = Math.max(target, placed + (12 - nearCnt));
    const cands = [];
    for (let yy = city.y - 600; yy <= city.y + 600; yy += 20) {
      for (let xx = city.x - 600; xx <= city.x + 600; xx += 20) {
        if (rectHitsRoad(xx, yy, 84, 52)) continue;
        if (riverBlocked(xx, yy) || riverBlocked(xx + 84, yy) || riverBlocked(xx, yy + 52) || riverBlocked(xx + 84, yy + 52)) continue;
        let clash = false;
        for (const ob of buildings) if (ob.x < xx + 90 && ob.x + ob.w > xx - 6 && ob.y < yy + 58 && ob.y + ob.h > yy - 6) { clash = true; break; }
        if (!clash) cands.push([xx, yy, (xx - city.x) * (xx - city.x) + (yy - city.y) * (yy - city.y)]);
      }
    }
    cands.sort((p, q) => p[2] - q[2]);
    const taken = [];
    for (const [xx, yy] of cands) {
      if (placed >= cap) break;
      if (taken.some(([tx, ty]) => Math.abs(tx - xx) < 92 && Math.abs(ty - yy) < 58)) continue;
      if (tryHouse(xx, yy)) taken.push([xx, yy]);
    }
  }
  if (!riverBlocked(city.x + 90, city.y + 326)) specials.push({ t: 'busstop', x: city.x + 90, y: city.y + 326 });
  specials.push({ t: 'citysign', x: city.x - 70, y: city.y - 80, name: city.name });
  const sn = STREET_NAMES[(city.x + city.y) % STREET_NAMES.length];
  specials.push({ t: 'label', street: true, name: sn, x: city.x - 200, y: city.y - 88 });
  specials.push({ t: 'label', street: true, name: STREET_NAMES[(city.x + city.y + 3) % STREET_NAMES.length], x: city.x + 150, y: city.y + 22 });
}

/* villages: main street + spur to the nearest road, 5-15 houses along it,
   shop, bus stop, entrance name sign */
function genVillage(v) {
  let a = v.x - 260, b = v.x + 260;
  let wet = false;
  for (let m = a; m <= b && !wet; m += 30) if (inWater(m, v.y)) wet = true;
  const hasStreet = roads.some(r => r.o === 'h' && Math.abs(r.c - v.y) < 40 && r.a <= v.x && r.b >= v.x);
  if (!wet && !hasStreet) {
    const tr = trimRoadFromCities('h', v.y, a, b, null) || [a, b];
    a = tr[0]; b = tr[1];
    roads.push({ o: 'h', c: v.y, a, b, cross: [], local: true });
  }
  let best = null, bd = 1e9;
  for (const r of roads) {
    const d = r.o === 'h' ? (r.c === v.y ? 0 : Math.abs(r.c - v.y)) : Math.abs(r.c - v.x);
    if (d > 4 && d < bd) { bd = d; best = r; }
  }
  if (best && bd <= 420) {
    if (best.o === 'v') {
      if (v.y > best.a - 40 && v.y < best.b + 40 && !(best.c > a && best.c < b)) roads.push({ o: 'h', c: v.y, a: Math.min(v.x, best.c), b: Math.max(v.x, best.c), cross: [], local: true });
    } else if (v.x > best.a - 40 && v.x < best.b + 40) {
      roads.push({ o: 'v', c: v.x, a: Math.min(v.y, best.c), b: Math.max(v.y, best.c), cross: [], local: true });
    }
  }
  const defs = [
    { name: 'Veikals', kind: 'shop', col: '#3c6b4f' },
    { name: 'Kalvis', kind: null, col: '#8a5a44' },
    { name: 'Fermas nams', kind: null, col: '#96705a' },
  ];
  const target = 5 + Math.floor(Math.random() * 11);
  let placed = 0;
  const tryHouse = (bx, by) => {
    const bw = 76, bh = 50;
    if (rectHitsRoad(bx, by, bw, bh)) return false;
    if (riverBlocked(bx, by) || riverBlocked(bx + bw, by) || riverBlocked(bx, by + bh) || riverBlocked(bx + bw, by + bh)) return false;
    for (const ob of buildings) if (ob.x < bx + bw + 6 && ob.x + ob.w > bx - 6 && ob.y < by + bh + 6 && ob.y + ob.h > by - 6) return false;
    const d = defs[Math.min(placed, defs.length - 1)];
    addBuilding(bx, by, bw, bh, d.col, { ht: rand(5, 9), name: placed < 3 ? d.name : undefined, kind: d.kind && placed === 0 ? d.kind : undefined });
    placed++;
    return true;
  };
  for (const row of [v.y - 110, v.y + 110]) {
    for (let hx = v.x - 220; hx <= v.x + 220 && placed < target; hx += 110) tryHouse(hx + (row === v.y - 110 ? 30 : 0), row);
  }
  if (placed < 5) {
    const cands = [];
    for (let yy = v.y - 400; yy <= v.y + 400; yy += 20) for (let xx = v.x - 400; xx <= v.x + 400; xx += 20) {
      if (rectHitsRoad(xx, yy, 76, 50)) continue;
      if (riverBlocked(xx, yy) || riverBlocked(xx + 76, yy) || riverBlocked(xx, yy + 50) || riverBlocked(xx + 76, yy + 50)) continue;
      let clash = false;
      for (const ob of buildings) if (ob.x < xx + 82 && ob.x + ob.w > xx - 6 && ob.y < yy + 56 && ob.y + ob.h > yy - 6) { clash = true; break; }
      if (!clash) cands.push([xx, yy, (xx - v.x) * (xx - v.x) + (yy - v.y) * (yy - v.y)]);
    }
    cands.sort((p, q) => p[2] - q[2]);
    const taken = [];
    for (const [xx, yy] of cands) {
      if (placed >= target) break;
      if (taken.some(([tx, ty]) => Math.abs(tx - xx) < 84 && Math.abs(ty - yy) < 56)) continue;
      if (tryHouse(xx, yy)) taken.push([xx, yy]);
    }
  }
  specials.push({ t: 'busstop', x: v.x + 180, y: v.y + 40 });
  specials.push({ t: 'citysign', x: v.x - 300, y: v.y + 30, name: v.name });
  specials.push({ t: 'label', street: true, name: STREET_NAMES[(v.x + v.y) % STREET_NAMES.length], x: v.x - 60, y: v.y - 44 });
}

/* hard rule: NO building may touch/overlap a road — offenders are pushed
   back from the road (12 m setback) or deleted */
function sweepBuildingsOffRoads() {
  for (let i = buildings.length - 1; i >= 0; i--) {
    const b = buildings[i];
    if (!rectHitsRoad(b.x, b.y, b.w, b.h)) continue;
    let fixed = false;
    for (let d = 8; d <= 96 && !fixed; d += 8) {
      for (const [dx, dy] of [[0, -d], [0, d], [-d, 0], [d, 0]]) {
        const nx = b.x + dx, ny = b.y + dy;
        if (rectHitsRoad(nx, ny, b.w, b.h)) continue;
        if (inSea(nx, ny) || riverBlocked(nx, ny) || riverBlocked(nx + b.w, ny) || riverBlocked(nx, ny + b.h) || riverBlocked(nx + b.w, ny + b.h)) continue;
        let clash = false;
        for (const ob of buildings) if (ob !== b && ob.x < nx + b.w + 4 && ob.x + ob.w > nx - 4 && ob.y < ny + b.h + 4 && ob.y + ob.h > ny - 4) { clash = true; break; }
        if (clash) continue;
        b.x = nx; b.y = ny; fixed = true; break;
      }
    }
    if (!fixed) buildings.splice(i, 1);
  }
}

/* every building faces the nearest road: door side stored for rendering */
function assignDoors() {
  for (const b of buildings) {
    let best = null, bd = 1e9;
    for (const r of roads) {
      if (r.o === 'v') {
        if (b.y + b.h < r.a - 40 || b.y > r.b + 40) continue;
        const d = Math.abs(b.x + b.w / 2 - r.c);
        if (d < bd) { bd = d; best = { side: r.c < b.x + b.w / 2 ? 'w' : 'e' }; }
      } else {
        if (b.x + b.w < r.a - 40 || b.x > r.b + 40) continue;
        const d = Math.abs(b.y + b.h / 2 - r.c);
        if (d < bd) { bd = d; best = { side: r.c < b.y + b.h / 2 ? 'n' : 's' }; }
      }
    }
    b.door = best ? best.side : 's';
  }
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
    tower: !!sp.tower, kind: ['hospital', 'police', 'fire', 'station', 'carshop'].includes(sp.t) ? sp.t : undefined,
  });
  if (sp.t === 'hospital') stations.hospital.push({ x: sp.x + sp.w / 2, y: sp.y, spawn: sp.spawn });
  if (sp.t === 'police') stations.police.push({ x: sp.x + sp.w / 2, y: sp.y, spawn: sp.spawn });
  if (sp.t === 'fire') stations.fire.push({ x: sp.x + sp.w / 2, y: sp.y, spawn: sp.spawn });
  if (sp.t !== 'station' && sp.t !== 'plaza') specials.push({ t: 'label', x: sp.x + sp.w / 2, y: sp.y - 8, name: sp.name });
}

/* biz anchor must be inside the Latvia polygon, off roads, out of water and
   clear of protected buildings (specials, estates, shops) */
function bizSpotOK(bx, by, w, h) {
  if (bx < 40 || by < 40 || bx + w > W - 40 || by + h > H - 40) return false;
  if (!inLV(bx + w / 2, by + h / 2)) return false;
  if (rectHitsRoad(bx, by, w, h)) return false;
  for (const cx of [bx, bx + w, bx + w / 2]) for (const cy of [by, by + h, by + h / 2]) if (inWater(cx, cy)) return false;
  for (const ob of buildings) {
    if (!ob.biz && !ob.kind && !ob.landmark) continue;
    if (ob.x < bx + w && ob.x + ob.w > bx && ob.y < by + h && ob.y + ob.h > by) return false;
  }
  return true;
}
function findBizSpot(bx, by, w, h) {
  if (bizSpotOK(bx, by, w, h)) return { x: bx, y: by };
  for (let d = 30; d <= 1500; d += 30) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      const nx = Math.round((bx + Math.cos(ang) * d) / 10) * 10;
      const ny = Math.round((by + Math.sin(ang) * d) / 10) * 10;
      if (bizSpotOK(nx, ny, w, h)) return { x: nx, y: ny };
    }
  }
  return { x: bx, y: by };
}
function genBusinesses() {
  bizs = [];
  for (const d of BIZ_DEFS) {
    const w = d.bw || 130, h = d.bh || 74;
    const sp = findBizSpot(d.bx, d.by, w, h);
    const bx = sp.x, by = sp.y;
    for (let i = buildings.length - 1; i >= 0; i--) {
      const ob = buildings[i];
      if (ob.biz || ob.kind === 'estate' || ob.kind === 'carshop' || ob.kind === 'tuning') continue;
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
  // TROLLEYBUS DISABLED: broken half-trolley overlapping cars/buildings — re-enable later
  // trolleybus: { width: 40, length: 140, image: 'assets/transport/trolleybus.png' },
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
  // TROLLEYBUS DISABLED
  // trolleybus: { cfg: 'trolleybus',  ms: 170, acc: 65,  color: '#eef2f7' },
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
  const offs = [[0, 0], [-250, 70], [-250, 170], [150, 70], [150, 170], [-250, -190], [150, -190], [70, 260], [-170, 260], [280, -60], [280, 120], [-150, -260], [70, -260],
    [70, 340], [-170, 340], [280, 260], [-280, 260], [280, -260], [-280, -260], [-340, 60], [340, 200], [-160, 440], [60, 440], [-160, -340], [160, -340]];
  function tryAt(bx, by, allowRemove) {
    if (bx < 40 || by < 40 || bx + w > W - 40 || by + h > H - 40) return null;
    if (rectHitsRoad(bx, by, w, h)) return null;
    if (riverBlocked(bx, by) || riverBlocked(bx + w, by) || riverBlocked(bx, by + h) || riverBlocked(bx + w, by + h)) return null;
    const pad = allowRemove ? 50 : 0;
    const removed = [];
    for (let i = buildings.length - 1; i >= 0; i--) {
      const ob = buildings[i];
      if (ob.biz || ob.kind === 'estate' || ob.kind === 'carshop' || ob.kind === 'tuning') continue;
      if (ob.x < bx + w + pad && ob.x + ob.w > bx - pad && ob.y < by + h + pad && ob.y + ob.h > by - pad) {
        if (!allowRemove) return null;
        removed.push(buildings.splice(i, 1)[0]);
      }
    }
    if (circleHitsBuilding(bx + w / 2, by + h / 2, 46)) {
      buildings.push(...removed);
      return null;
    }
    addBuilding(bx, by, w, h, col, { ht: 11, name, kind });
    specials.push({ t: 'label', x: bx + w / 2, y: by - 8, name });
    return { name, x: bx, y: by, w, h, kind, zone: { x: bx + w / 2, y: by + h + 36 }, garage: { x: bx - 40, y: by + h + 26, step: 76, n: 3 } };
  }
  function tryPlace(allowRemove) {
    for (const o of offs) {
      const r = tryAt(city.x + o[0], city.y + o[1], allowRemove);
      if (r) return r;
    }
    return null;
  }
  const spot = tryPlace(false) || tryPlace(true);
  if (spot) return spot;
  for (let d = 60; d <= 720; d += 60) {
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      const bx = Math.round((city.x + Math.cos(ang) * d) / 10) * 10;
      const by = Math.round((city.y + Math.sin(ang) * d) / 10) * 10;
      const r = tryAt(bx, by, true);
      if (r) return r;
    }
  }
  return null;
}
function genCarPlaces() {
  CAR_SHOPS.length = 0; TUNING_SPOTS.length = 0;
  /* Riga: existing Autoveikals building next to Central Station (RIGA_SPECIALS) */
  const riga = { name: 'Rīgas Auto Tirgus', x: 3945, y: 1830, w: 140, h: 70, kind: 'carshop',
    zone: { x: 4015, y: 1936 }, garage: { x: 3890, y: 1906, step: 76, n: 6 } };
  CAR_SHOPS.push(riga);
  const tRiga = placeCityBuilding({ x: 4395, y: 1320 }, 'Rīgas Tuning Salonis', 'tuning', '#6e3d78', 120, 60);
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
  { id: 'apt_riga',       kind: 'apartment', name: 'Rīgas Dzīvoklis',      price: 6000,  anchor: { x: 3845, y: 2180 } },
  { id: 'apt_jurmala',    kind: 'apartment', name: 'Jūrmalas Dzīvoklis',   price: 7500,  anchor: { x: 3320, y: 1830 } },
  { id: 'apt_daugavpils', kind: 'apartment', name: 'Daugavpils Dzīvoklis', price: 4000,  anchor: { x: 6737, y: 3170 } },
  { id: 'apt_liepaja',    kind: 'apartment', name: 'Liepājas Dzīvoklis',   price: 4200,  anchor: { x: 380,  y: 2553 } },
  { id: 'house_riga',     kind: 'house',     name: 'Rīgas Māja',            price: 15000, anchor: { x: 4395, y: 1870 } },
  { id: 'house_jelgava',  kind: 'house',     name: 'Jelgavas Māja',         price: 11000, anchor: { x: 3230, y: 2180 } },
  { id: 'house_valmiera', kind: 'house',     name: 'Valmieras Māja',        price: 9000,  anchor: { x: 5402, y: 607 } },
  { id: 'villa_jurmala',  kind: 'villa',     name: 'Jūrmalas Vila',         price: 30000, anchor: { x: 3180, y: 1690 } },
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
  const type = pick(['sedan', 'sedan', 'sedan', 'hatchback', 'taxi', 'cabrio', 'jeep', 'truck', 'moto', 'bus']); // TROLLEYBUS DISABLED
  const v = makeVehicle(type, x, y, 0, 'ai');
  v.axis = seg.o; v.sign = sign; v.lane = lane; v.seg = seg;
  v.speed = v.cruise;
  v.angle = seg.o === 'v' ? (sign > 0 ? Math.PI / 2 : -Math.PI / 2) : (sign > 0 ? 0 : Math.PI);
}
function spawnParked() {
  const spawnCars = ['sedan', 'hatchback', 'cabrio', 'jeep', 'truck', 'taxi', 'moto', 'sedan'];
  spawnCars.forEach((tp, i) => makeVehicle(tp, 3725 + i * 56, 1990, 0, 'parked'));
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
  for (let i = 0; i < 120; i++) spawnPed();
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

function roundaboutAt(x, y) {
  for (const ra of ROUNDABOUTS) if (dist(x, y, ra.x, ra.y) < ra.r + 110) return ra;
  return null;
}

function updateTrafficCar(v, dt) {
  v.orbitCd = (v.orbitCd || 0) - dt;

  /* drive AROUND roundabouts: enter the ring, circulate, exit on a road */
  if (v.orbit) {
    const ra = v.orbit;
    v.orbR = Math.max(ra.r, (v.orbR || ra.r) - 24 * dt);
    const phi0 = Math.atan2(v.y - ra.y, v.x - ra.x);
    const dphi = (v.speed / v.orbR) * dt;
    const phi = phi0 - dphi;                     /* right-hand traffic: screen counter-clockwise */
    v.x = ra.x + Math.cos(phi) * v.orbR;
    v.y = ra.y + Math.sin(phi) * v.orbR;
    v.angle = Math.atan2(-Math.cos(phi), Math.sin(phi));
    v.orbAng += dphi;
    const tgt = v.cruise * 0.55;
    if (v.speed < tgt) v.speed = Math.min(tgt, v.speed + 110 * dt); else v.speed = Math.max(tgt, v.speed - 200 * dt);
    if (v.orbAng > Math.PI) {
      let bestR = null, bd = 1e9;
      for (const r of roads) {
        if (r.o === 'h') { if (Math.abs(v.y - r.c) < 60 && v.x > r.a - 10 && v.x < r.b + 10) { const d = Math.abs(v.y - r.c); if (d < bd) { bd = d; bestR = r; } } }
        else { if (Math.abs(v.x - r.c) < 60 && v.y > r.a - 10 && v.y < r.b + 10) { const d = Math.abs(v.x - r.c); if (d < bd) { bd = d; bestR = r; } } }
      }
      if (bestR) {
        v.orbit = null; v.orbitCd = 4; v.turnCd = 1.5;
        v.axis = bestR.o; v.seg = bestR; v.lane = aiLaneFor(bestR, v.sign);
        if (bestR.o === 'v') v.x = v.lane; else v.y = v.lane;
      } else if (v.orbAng > Math.PI * 1.8) { v.orbit = null; respawnTrafficCar(v); }
    }
    return;
  }

  const m = v.axis === 'v' ? v.y : v.x;
  const nc = nextCrossOn(v.seg, m, v.sign);
  let target = v.cruise;

  /* roundabout ahead: skip traffic lights / turns, merge into the ring */
  const ra = roundaboutAt(v.x, v.y);
  if (ra && dist(v.x, v.y, ra.x, ra.y) < ra.r + 60) {
    if (nc && nc.d < 130) {
      v.orbit = ra; v.orbAng = 0;
      v.orbR = clamp(dist(v.x, v.y, ra.x, ra.y), ra.r, ra.r + 34);
      return;
    }
  } else if (ra && (v.orbitCd || 0) <= 0) {
    const dirX = v.axis === 'v' ? 0 : v.sign, dirY = v.axis === 'v' ? v.sign : 0;
    const approaching = (ra.x - v.x) * dirX + (ra.y - v.y) * dirY > 0;
    const perp = Math.abs((ra.y - v.y) * dirX - (ra.x - v.x) * dirY);
    if (approaching && perp < ra.r * 0.8) { v.orbit = ra; v.orbAng = 0; v.orbR = clamp(dist(v.x, v.y, ra.x, ra.y), ra.r, ra.r + 34); return; }
  }

  if (nc && nc.d < 130 && !(ra && dist(v.x, v.y, ra.x, ra.y) < ra.r + 60)) {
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
  v.orbit = null; v.orbAng = 0; v.orbitCd = 2;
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
