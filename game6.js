'use strict';
/* ============================================================
   RIGA RP - part 6: admin map editor (Step 7)
   Admin login on start screen, F1 Play <-> Editor, 6 catalog
   categories (roads / buildings / routes / nature / transport /
   missions), properties panel, undo/redo, save/load/expand map.
   Placed objects collide (ED_SOLID in game.js) and are applied
   for ALL players on boot from localStorage rigarp_editor_v1.
   ============================================================ */

const LS_EDITOR = 'rigarp_editor_v1';
const LS_ADMIN = 'rigarp_admin_v1';
const SB_ED_TABLE = typeof window.SUPABASE_EDITOR_TABLE === 'string' ? window.SUPABASE_EDITOR_TABLE : 'riga_editor';

let editorActive = false;
let isAdmin = false;
let adminLoginOpen = false;
let edDirty = false;
let edSel = null;
let edCat = 0;
let edItem = null;
let edDrag = null;
let edGrid = false;
let edSnap = true;
let edMouse = { x: 0, y: 0, in: false };
const edUndo = [];
const edRedo = [];
let edPlacing = null;
let edMovers = [];
let edMissionRun = null;
let ED_ID = 1;
var ED = { mapW: 9000, mapH: 4000, objects: [], routes: [], missions: [] };

/* ================= admin ================= */
function adminData() {
  try {
    const d = JSON.parse(localStorage.getItem(LS_ADMIN));
    if (d && d.name && d.pw) return d;
  } catch (e) {}
  return { name: 'admin', pw: hashPw('admin123') };
}
function saveAdminData(d) { try { localStorage.setItem(LS_ADMIN, JSON.stringify(d)); } catch (e) {} }
function adminLogin(name, pass) {
  const d = adminData();
  return name === d.name && hashPw(pass) === d.pw;
}
function adminDoLogin() {
  const name = $('inAdminName').value.trim();
  const pass = $('inAdminPass').value;
  const err = $('adminError');
  if (!adminLogin(name, pass)) {
    err.textContent = 'Неверный пароль / Nepareiza parole';
    err.classList.remove('hidden');
    return;
  }
  err.classList.add('hidden');
  isAdmin = true;
  closeAllPanels();
  enterGame('admin', defaultSave(), true);
  startPlay();
  edEnter();
}
function openAdminLogin() {
  adminLoginOpen = true;
  const p = $('adminLoginPanel');
  if (p) p.classList.remove('hidden');
  const err = $('alError');
  if (err) { err.classList.add('hidden'); err.textContent = ''; }
  const n = $('alName');
  if (n) { n.value = ''; try { n.focus(); } catch (e) {} }
  const pw = $('alPass');
  if (pw) pw.value = '';
}
function closeAdminLogin() {
  adminLoginOpen = false;
  const p = $('adminLoginPanel');
  if (p) p.classList.add('hidden');
}
function adminLoginSubmit() {
  const name = ($('alName').value || '').trim();
  const pass = ($('alPass').value || '');
  const err = $('alError');
  if (!adminLogin(name, pass)) {
    if (err) { err.textContent = 'Неверный пароль / Nepareiza parole'; err.classList.remove('hidden'); }
    return;
  }
  if (err) err.classList.add('hidden');
  isAdmin = true;
  closeAdminLogin();
  edEnter();
  toast('Вы вошли как администратор / Jūs esat administrators');
}
function adminChangeCredentials(name, pass) {
  if (!name || !pass) { toast('Имя и пароль / Vārds un parole'); return; }
  saveAdminData({ name: name, pw: hashPw(pass) });
  toast('Админ обновлён / Admin atjaunināts');
}

/* ================= catalog ================= */
const ED_CATALOG = [
  { name: 'Дороги / Ceļi', items: [
    { kind: 'road_h', label: 'Дорога → / Ceļš →', w: 220, h: 60, color: '#33363c' },
    { kind: 'road_v', label: 'Дорога ↓ / Ceļš ↓', w: 60, h: 220, color: '#33363c' },
    { kind: 'road_turn', label: 'Поворот 90° / Pagrieziens 90°', w: 120, h: 120, color: '#33363c' },
    { kind: 'road_cross', label: 'Перекрёсток + / Krustojums +', w: 140, h: 140, color: '#33363c' },
    { kind: 'road_t', label: 'T-перекрёсток / T-krustojums', w: 140, h: 140, color: '#33363c' },
    { kind: 'highway', label: 'Шоссе / Maģistrāle', w: 280, h: 90, color: '#3d4048' },
    { kind: 'bridge', label: 'Мост / Tilts', w: 220, h: 60, color: '#6b6f7a' },
    { kind: 'sidewalk', label: 'Тротуар / Ietve', w: 180, h: 26, color: '#84878f' },
    { kind: 'zebra', label: 'Зебра / Pāreja', w: 64, h: 44, color: '#e8e8e8' },
    { kind: 'parking', label: 'Парковка / Stāvvieta', w: 150, h: 90, color: '#3a3f49' },
    { kind: 'rail_h', label: 'Ж/Д прямая / Dzelzceļš', w: 240, h: 26, color: '#5a5348' },
    { kind: 'rail_turn', label: 'Ж/Д поворот / Dz. pagrieziens', w: 120, h: 120, color: '#5a5348' },
    { kind: 'platform', label: 'Платформа / Perons', w: 170, h: 30, color: '#9a9484', solid: true },
  ]},
  { name: 'Дома / Mājas', items: [
    { kind: 'house_small', label: 'Малый дом / Mazā māja', w: 60, h: 50, color: '#b8a06a', solid: true, bld: true },
    { kind: 'house_big', label: 'Большой дом / Lielā māja', w: 90, h: 70, color: '#a98d5f', solid: true, bld: true },
    { kind: 'apartment', label: 'Дом 5 этажей / 5 stāvu māja', w: 70, h: 110, color: '#8d99a6', solid: true, bld: true },
    { kind: 'villa', label: 'Вилла / Vila', w: 110, h: 90, color: '#c9b98a', solid: true, bld: true },
    { kind: 'bank', label: 'Банк / Banka', w: 80, h: 60, color: '#d8c47a', solid: true, bld: true },
    { kind: 'shop', label: 'Магазин / Veikals', w: 70, h: 50, color: '#7ea3cc', solid: true, bld: true },
    { kind: 'tuning', label: 'Тюнинг / Tuning', w: 70, h: 50, color: '#b967ff', solid: true, bld: true },
    { kind: 'carshop', label: 'Автосалон / Autosalons', w: 80, h: 60, color: '#4fa3ff', solid: true, bld: true },
    { kind: 'clothes', label: 'Одежда / Apģērbs', w: 60, h: 50, color: '#cc7eb1', solid: true, bld: true },
    { kind: 'food', label: 'Еда / Ēdiens', w: 60, h: 46, color: '#e67e22', solid: true, bld: true },
    { kind: 'hospital', label: 'Больница / Slimnīca', w: 90, h: 70, color: '#e8e8e8', solid: true, bld: true },
    { kind: 'police', label: 'Полиция / Policija', w: 80, h: 60, color: '#22335c', solid: true, bld: true },
    { kind: 'fire', label: 'Пожарная / Ugunsdz.', w: 80, h: 60, color: '#c0392b', solid: true, bld: true },
    { kind: 'school', label: 'Школа / Skola', w: 100, h: 70, color: '#d9b96a', solid: true, bld: true },
    { kind: 'hotel', label: 'Отель / Viesnīca', w: 80, h: 90, color: '#9a6fb8', solid: true, bld: true },
    { kind: 'gas', label: 'АЗС / Degviela', w: 70, h: 50, color: '#e74c3c', solid: true, bld: true },
    { kind: 'garageb', label: 'Гараж / Garāža', w: 50, h: 40, color: '#6b7280', solid: true, bld: true },
  ]},
  { name: 'Рейсы / Maršruti', items: [
    { kind: 'route_train', label: 'Маршрут поезда / Vilciena maršruts', route: 'train' },
    { kind: 'route_tram', label: 'Маршрут трамвая / Tramvaja maršruts', route: 'tram' },
    { kind: 'route_bus', label: 'Маршрут автобуса / Autobusa maršruts', route: 'bus' },
    // TROLLEYBUS DISABLED
    //     { kind: 'route_trolley', label: 'Маршрут троллейбуса / Trolejbusa maršruts', route: 'trolley' },
  ]},
  { name: 'Природа / Daba', items: [
    { kind: 'river', label: 'Река (рисовать) / Upe (zīmēt)', river: true },
    { kind: 'lake', label: 'Озеро / Ezers', w: 160, h: 110, color: '#1d3a52', water: true },
    { kind: 'oak', label: 'Дуб / Ozols', shape: 'c', r: 15, color: '#2f6b33', solid: true },
    { kind: 'pine', label: 'Сосна / Priede', shape: 'c', r: 12, color: '#285e3c', solid: true },
    { kind: 'bush', label: 'Куст / Krūms', shape: 'c', r: 8, color: '#3e7a3e', solid: true },
    { kind: 'grass', label: 'Трава / Zāle', w: 60, h: 40, color: '#3e5a35' },
    { kind: 'flower', label: 'Цветы / Puķes', shape: 'c', r: 4, color: '#e05a8a' },
    { kind: 'bench', label: 'Скамейка / Soliņš', w: 26, h: 9, color: '#8a6a3f', solid: true },
    { kind: 'lamp', label: 'Фонарь / Lampa', shape: 'c', r: 3, color: '#ffe28a', solid: true },
    { kind: 'fence', label: 'Забор / Žogs', w: 90, h: 8, color: '#7a6a52', solid: true },
    { kind: 'trash', label: 'Урна / Miskaste', shape: 'c', r: 5, color: '#4a5261', solid: true },
    { kind: 'playground', label: 'Площадка / Laukums', w: 90, h: 60, color: '#c96a2f', solid: true },
  ]},
  { name: 'Транспорт / Transports', items: [
    { kind: 'v_sedan', label: 'Седан / Sedans', vtype: 'sedan' },
    { kind: 'v_hatchback', label: 'Хэтчбек / Hečbeks', vtype: 'hatchback' },
    { kind: 'v_cabrio', label: 'Кабрио / Kabriolets', vtype: 'cabrio' },
    { kind: 'v_moto', label: 'Мото / Moto', vtype: 'moto' },
    { kind: 'v_jeep', label: 'Джип / Džips', vtype: 'jeep' },
    { kind: 'v_truck', label: 'Грузовик / Kravas', vtype: 'truck' },
    { kind: 'v_bus', label: 'Автобус / Autobuss', vtype: 'bus' },
    // TROLLEYBUS DISABLED
    //     { kind: 'v_trolley', label: 'Троллейбус / Trolejbus', vtype: 'trolleybus' },
    { kind: 'v_tram', label: 'Трамвай (3 ваг.) / Tramvajs', vtype: 'tram' },
    { kind: 'v_train', label: 'Поезд / Vilciens', vtype: 'train' },
    { kind: 'v_taxi', label: 'Такси / Taksi', vtype: 'taxi' },
    { kind: 'v_police', label: 'Полиция / Policija', vtype: 'police' },
    { kind: 'v_ambulance', label: 'Скорая / Ātrā', vtype: 'ambulance' },
    { kind: 'v_firetruck', label: 'Пожарная / Ugunsdz.', vtype: 'firetruck' },
  ]},
  { name: 'Миссии / Misijas', items: [
    { kind: 'mission_bank', label: 'Ограбление банка / Bankas laupīšana', mission: 'bank' },
    { kind: 'mission_delivery', label: 'Доставка / Piegāde', mission: 'delivery' },
    { kind: 'mission_taxi', label: 'Такси-заказ / Taksometra pasūtījums', mission: 'taxi' },
    { kind: 'mission_race', label: 'Гонка / Sacensības', mission: 'race' },
    { kind: 'mission_chase', label: 'Погоня / Pētīšana', mission: 'chase' },
  ]},
];
const ED_MISSION_NAMES = { bank: 'Ограбление банка / Bankas laupīšana', delivery: 'Доставка / Piegāde', taxi: 'Такси / Taksi', race: 'Гонка / Sacensības', chase: 'Погоня / Pētīšana' };

/* ================= undo / redo ================= */
function edSnapshot() {
  return JSON.stringify({ mapW: ED.mapW, mapH: ED.mapH, objects: ED.objects, routes: ED.routes, missions: ED.missions });
}
function edRestore(snap) {
  const d = JSON.parse(snap);
  ED.mapW = d.mapW; ED.mapH = d.mapH;
  ED.objects = d.objects || []; ED.routes = d.routes || []; ED.missions = d.missions || [];
  edSel = null;
  edDirty = true;
  applyEditorMap();
}
function edPushUndo() {
  edDirty = true;
  edUndo.push(edSnapshot());
  if (edUndo.length > 50) edUndo.shift();
  edRedo.length = 0;
}
function edUndoAct() {
  if (!edUndo.length) { toast('Нет отмены / Nav atsaukšanas'); return; }
  edRedo.push(edSnapshot());
  edRestore(edUndo.pop());
}
function edRedoAct() {
  if (!edRedo.length) { toast('Нет повтора / Nav atkārtošanas'); return; }
  edUndo.push(edSnapshot());
  edRestore(edRedo.pop());
}

/* ================= persistence ================= */
function edSaveLocal() {
  try { localStorage.setItem(LS_EDITOR, JSON.stringify({ mapW: ED.mapW, mapH: ED.mapH, objects: ED.objects, routes: ED.routes, missions: ED.missions, t: Date.now() })); } catch (e) {}
}
function edServerSave() {
  if (typeof netOn === 'undefined' || !netOn) return;
  try {
    fetch(SB_URL + '/rest/v1/' + SB_ED_TABLE, {
      method: 'POST', headers: sbHeaders(),
      body: JSON.stringify({ id: 1, data: { mapW: ED.mapW, mapH: ED.mapH, objects: ED.objects, routes: ED.routes, missions: ED.missions }, t: Date.now() }),
    }).catch(() => {});
  } catch (e) {}
}
function saveEditorMap() {
  edSaveLocal();
  edServerSave();
  applyEditorMap();
  edDirty = false;
  toast('Сохранено / Saglabāts', '#2ecc71');
}
function edParseMap(d) {
  if (!d) return false;
  ED.mapW = d.mapW || 9000; ED.mapH = d.mapH || 4000;
  ED.objects = Array.isArray(d.objects) ? d.objects : [];
  ED.routes = Array.isArray(d.routes) ? d.routes : [];
  ED.missions = Array.isArray(d.missions) ? d.missions : [];
  for (const o of ED.objects) if (o.id >= ED_ID) ED_ID = o.id + 1;
  for (const r of ED.routes) if (r.id >= ED_ID) ED_ID = r.id + 1;
  for (const m of ED.missions) if (m.id >= ED_ID) ED_ID = m.id + 1;
  return true;
}
function edMapCount() { return ED.objects.length + ED.routes.length + ED.missions.length; }
function loadEditorMap() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(LS_EDITOR)); } catch (e) {}
  if (!edParseMap(d)) { toast('Нет сохранённой карты / Nav saglabātas kartes'); return; }
  applyEditorMap();
  edSyncTop();
  toast('Карта загружена - ' + edMapCount() + ' объектов / ielādēts', '#2ecc71');
  if (typeof netOn !== 'undefined' && netOn) {
    fetch(SB_URL + '/rest/v1/' + SB_ED_TABLE + '?id=eq.1&select=data,t&order=t.desc&limit=1', { headers: sbHeaders() })
      .then(r => (r.ok ? r.json() : []))
      .then(rows => {
        if (!Array.isArray(rows) || !rows.length || !rows[0].data) return;
        let localT = 0;
        try { localT = (JSON.parse(localStorage.getItem(LS_EDITOR)) || {}).t || 0; } catch (e) {}
        if ((rows[0].t || 0) > localT && edParseMap(rows[0].data)) {
          applyEditorMap();
          edSyncTop();
          toast('Карта загружена - ' + edMapCount() + ' объектов / ielādēts', '#2ecc71');
        }
      })
      .catch(() => {});
  }
}
function edLoadSilent() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(LS_EDITOR)); } catch (e) {}
  if (edParseMap(d)) applyEditorMap();
}
function edServerLoad() {
  if (typeof netOn === 'undefined' || !netOn) return;
  fetch(SB_URL + '/rest/v1/' + SB_ED_TABLE + '?id=eq.1&select=data,t&order=t.desc&limit=1', { headers: sbHeaders() })
    .then(r => (r.ok ? r.json() : []))
    .then(rows => {
      if (!Array.isArray(rows) || !rows.length || !rows[0].data) return;
      let localT = 0;
      try { localT = (JSON.parse(localStorage.getItem(LS_EDITOR)) || {}).t || 0; } catch (e) {}
      if ((rows[0].t || 0) > localT) { edParseMap(rows[0].data); applyEditorMap(); }
    })
    .catch(() => {});
}
function clearEditorMap() {
  if (typeof confirm === 'function' && !confirm('Удалить? Да / Нет — очистить ВСЮ карту?')) return;
  edPushUndo();
  ED.objects = []; ED.routes = []; ED.missions = [];
  edSel = null;
  applyEditorMap();
  edSyncTop();
  toast('Карта очищена / Karte notīrīta');
}
function expandEditorMap() {
  const nw = Math.min(10000, W + 500), nh = Math.min(6000, H + 500);
  if (nw === W && nh === H) { toast('Максимум 10000×6000'); return; }
  edPushUndo();
  W = nw; H = nh;
  ED.mapW = W; ED.mapH = H;
  applyEditorMap();
  edSyncTop();
  toast('Карта расширена: ' + W + '×' + H);
}

/* ================= apply to live world ================= */
function edObjRect(o) { return { x: o.x - o.w / 2, y: o.y - o.h / 2, w: o.w, h: o.h }; }
function buildEdWater() {
  ED_WATER.length = 0;
  for (const o of ED.objects) {
    if (o.kind === 'lake') { const r = edObjRect(o); ED_WATER.push(r); }
    else if (o.kind === 'river') {
      const pts = o.pts || [], wd = o.width || 60;
      for (let i = 1; i < pts.length; i++) {
        const x1 = Math.min(pts[i - 1][0], pts[i][0]), x2 = Math.max(pts[i - 1][0], pts[i][0]);
        const y1 = Math.min(pts[i - 1][1], pts[i][1]), y2 = Math.max(pts[i - 1][1], pts[i][1]);
        ED_WATER.push({ x: x1 - wd / 2, y: y1 - wd / 2, w: (x2 - x1) + wd, h: (y2 - y1) + wd });
      }
    }
  }
}
function edSetupTraffic(v) {
  let best = null, bd = 1e9;
  for (const r of roads) {
    const cx = r.o === 'v' ? r.c : clamp(v.x, r.a, r.b);
    const cy = r.o === 'v' ? clamp(v.y, r.a, r.b) : r.c;
    const d = dist(v.x, v.y, cx, cy);
    if (d < bd) { bd = d; best = r; }
  }
  if (!best || bd > 90) { v.driver = 'parked'; return; }
  const sign = Math.random() < 0.5 ? 1 : -1;
  v.driver = 'ai';
  v.axis = best.o; v.sign = sign;
  v.lane = aiLaneFor(best, sign);
  v.seg = best;
  v.speed = v.cruise;
  v.angle = best.o === 'v' ? (sign > 0 ? Math.PI / 2 : -Math.PI / 2) : (sign > 0 ? 0 : Math.PI);
}
function applyEditorMap() {
  W = Math.max(9000, ED.mapW || 9000); H = Math.max(4000, ED.mapH || 4000);
  ED_SOLID.length = 0;
  buildEdWater();
  const keep = [];
  for (const v of vehicles) if (!v.ed) keep.push(v);
  vehicles.length = 0;
  for (const v of keep) vehicles.push(v);
  for (const o of ED.objects) {
    if (o.cat === 'home') {
      const r = edObjRect(o);
      addBuilding(r.x, r.y, r.w, r.h, o.color, { name: (o.props && o.props.name) || '', kind: o.kind });
      ED_SOLID.push({ t: 'r', x: r.x, y: r.y, w: r.w, h: r.h });
    } else if (o.cat === 'nature') {
      if (o.kind === 'lake' || o.kind === 'river' || o.kind === 'grass' || o.kind === 'flower') continue;
      if (o.shape === 'c') ED_SOLID.push({ t: 'c', x: o.x, y: o.y, r: o.r || 8 });
      else { const r = edObjRect(o); ED_SOLID.push({ t: 'r', x: r.x, y: r.y, w: r.w, h: r.h }); }
    }
  }
  for (const o of ED.objects) {
    if (o.cat !== 'transport' || !o.vtype) continue;
    const v = makeVehicle(o.vtype, o.x, o.y, (o.angle || 0) * Math.PI / 180, 'parked');
    v.ed = true;
    if (o.props && o.props.role === 'traffic') edSetupTraffic(v);
    else if (o.props && o.props.role === 'job') v.edJob = true;
  }
  buildEdMovers();
  if (typeof renderMinimapStatic === 'function') renderMinimapStatic();
}

/* ================= route movers ================= */
function edPolyLen(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
  return L;
}
function edPolyPoint(rt, s) {
  const pts = rt.pts, L = edPolyLen(pts);
  s = ((s % L) + L) % L;
  for (let i = 1; i < pts.length; i++) {
    const segL = dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    if (s <= segL) {
      const t = segL > 0 ? s / segL : 0;
      return {
        x: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t,
        y: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t,
        a: Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]),
      };
    }
    s -= segL;
  }
  return { x: pts[0][0], y: pts[0][1], a: 0 };
}
const ED_WAGON_LEN = { train: 100, tram: 70, trolley: 70, bus: 0 };
function buildEdMovers() {
  edMovers.length = 0;
  for (const rt of ED.routes) {
    const L = edPolyLen(rt.pts);
    if (L < 120) continue;
    const m = {
      rt, len: L, s: 0, prevS: 0, stopT: 0, stopped: [],
      speed: rt.type === 'train' ? 120 : rt.type === 'tram' ? 90 : 80,
      wagons: rt.type === 'train' ? 4 : rt.type === 'tram' ? 3 : rt.type === 'trolley' ? 2 : 1,
      pos: edPolyPoint(rt, 0), ws: [],
    };
    for (const st of rt.stops || []) {
      let acc = 0;
      for (let i = 1; i < rt.pts.length; i++) {
        const segL = dist(rt.pts[i - 1][0], rt.pts[i - 1][1], rt.pts[i][0], rt.pts[i][1]);
        const dd = dist(rt.pts[i - 1][0], rt.pts[i - 1][1], st.x, st.y) + dist(st.x, st.y, rt.pts[i][0], rt.pts[i][1]);
        if (dd - segL < 8) { m.stopped.push(acc + dist(rt.pts[i - 1][0], rt.pts[i - 1][1], st.x, st.y)); break; }
        acc += segL;
      }
    }
    edMovers.push(m);
  }
}
function updateEdRoutes(dt) {
  for (const m of edMovers) {
    if (m.stopT > 0) { m.stopT -= dt; m.prevS = m.s; continue; }
    m.prevS = m.s;
    m.s += m.speed * dt;
    if (m.s >= m.len) { m.s = 0; m.prevS = 0; m.stopT = 5; }
    for (const ss of m.stopped) if (m.prevS < ss && m.s >= ss) { m.stopT = 5; break; }
    m.pos = edPolyPoint(m.rt, m.s);
    m.ws = [];
    const wl = ED_WAGON_LEN[m.rt.type] || 60;
    for (let i = 0; i < m.wagons; i++) m.ws.push(edPolyPoint(m.rt, m.s - i * wl));
  }
}

/* ================= missions ================= */
function edTryMission() {
  if (!ED.missions.length || editorActive) return false;
  for (const m of ED.missions) {
    if (dist(player.x, player.y, m.x, m.y) < 70) {
      if (edMissionRun) { toast('Миссия уже активна / Misija jau aktīva'); return true; }
      if (m.car && !player.car) { toast('Нужна машина / Vajag auto'); return true; }
      edMissionRun = { m: m, tLeft: m.time || 120 };
      toast((m.name || 'Миссия') + ' — GO! ' + Math.round(m.time || 120) + 's');
      return true;
    }
  }
  return false;
}
function updateEdMissions(dt) {
  if (!edMissionRun) return;
  const m = edMissionRun.m;
  edMissionRun.tLeft -= dt;
  if (dist(player.x, player.y, m.x2, m.y2) < 60) {
    const rw = m.reward || 0;
    player.wallet += rw;
    floater(player.x, player.y, '+' + fmt$(rw), '#ffd23f');
    toast('Миссия выполнена / Misija pabeigta: ' + (m.name || ''));
    edMissionRun = null;
    return;
  }
  if (edMissionRun.tLeft <= 0) {
    toast('Миссия провалена / Misija izgāzusies: ' + (m.name || ''));
    edMissionRun = null;
  }
}

/* ================= editor mode ================= */
function edEnter() {
  if (!isAdmin) return;
  editorActive = true;
  edSel = null; edItem = null; edPlacing = null;
  $('edTop').classList.remove('hidden');
  $('edLeft').classList.remove('hidden');
  $('edRight').classList.remove('hidden');
  $('hud').classList.add('hidden');
  ui.touch.classList.add('hidden');
  edRenderCats();
  edRenderItems();
  edRenderProps();
  edSyncTop();
  toast('РЕДАКТОР / REDAKTORS — F1 выход');
}
function edExit() {
  if (edDirty && typeof confirm === 'function' && confirm('Сохранить изменения? Да / Нет')) saveEditorMap();
  edDirty = false;
  editorActive = false;
  edSaveLocal();
  $('edTop').classList.add('hidden');
  $('edLeft').classList.add('hidden');
  $('edRight').classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (typeof isTouch !== 'undefined' && isTouch) ui.touch.classList.remove('hidden');
  toast('Игра / Spēle');
}
function toggleEditor() {
  if (adminLoginOpen) { closeAdminLogin(); return; }
  if (editorActive) { edExit(); return; }
  if (!isAdmin) { openAdminLogin(); return; }
  edEnter();
}
function edSyncTop() { $('edMapSize').textContent = W + '×' + H; }

/* ================= editor UI panels ================= */
function edRenderCats() {
  const el = $('edCats');
  let html = '';
  ED_CATALOG.forEach((c, i) => {
    html += '<button class="edcat' + (i === edCat ? ' cur' : '') + '" data-edcat="' + i + '">' + c.name + '</button>';
  });
  el.innerHTML = html;
  for (const b of el.querySelectorAll('[data-edcat]')) {
    b.onclick = () => { edCat = +b.getAttribute('data-edcat'); edItem = null; edRenderCats(); edRenderItems(); };
  }
}
function edRenderItems() {
  const el = $('edItems');
  if (edPlacing) {
    const p = edPlacing;
    let label = '';
    if (p.type === 'route') label = 'Маршрут ' + p.route + ': кликай точки на карте';
    if (p.type === 'river') label = 'Река: кликай точки (ширина ' + Math.round(p.width) + ')';
    if (p.type === 'append') label = 'Добавление точек маршрута';
    el.innerHTML = '<div class="edhint">' + label + '</div>' +
      '<button class="edbtn wide" id="edFinishPl">✓ Готов / Gatavs</button>' +
      '<button class="edbtn wide" id="edCancelPl">✖ Отмена / Atcelt</button>' +
      (p.type === 'river' ? '<label class="edlbl">Ширина / Platums<input id="edRiverW" type="range" min="30" max="200" value="' + p.width + '"></label>' : '');
    const fin = $('edFinishPl'), canc = $('edCancelPl');
    if (fin) fin.onclick = edFinishPlacing;
    if (canc) canc.onclick = () => { edPlacing = null; edRenderItems(); };
    const rw = $('edRiverW');
    if (rw) rw.oninput = () => { if (edPlacing) edPlacing.width = +rw.value; };
    return;
  }
  let html = '';
  ED_CATALOG[edCat].items.forEach((it, i) => {
    html += '<button class="editem' + (edItem === it ? ' cur' : '') + '" data-editm="' + i + '">' + it.label + '</button>';
  });
  el.innerHTML = html;
  for (const b of el.querySelectorAll('[data-editm]')) {
    b.onclick = () => {
      const it = ED_CATALOG[edCat].items[+b.getAttribute('data-editm')];
      if (it.route) { edPlacing = { type: 'route', route: it.route, num: 1, color: '#e74c3c', pts: [], stops: [] }; }
      else if (it.river) { edPlacing = { type: 'river', width: 60, pts: [] }; }
      else if (it.mission) { edPlacing = { type: 'mission', kind: it.mission }; }
      else edItem = edItem === it ? null : it;
      edRenderItems();
    };
  }
}
function edFinishPlacing() {
  const p = edPlacing;
  if (!p) return;
  if (p.type === 'route' && p.pts.length >= 2) {
    edPushUndo();
    ED.routes.push({ id: ED_ID++, type: p.route, num: p.num || 1, color: p.color || '#e74c3c', pts: p.pts.slice(), stops: (p.stops || []).slice() });
    buildEdMovers();
    toast('Маршрут создан / Maršruts izveidots');
  } else if (p.type === 'river' && p.pts.length >= 2) {
    edPushUndo();
    ED.objects.push({ id: ED_ID++, cat: 'nature', kind: 'river', x: p.pts[0][0], y: p.pts[0][1], angle: 0, w: 0, h: 0, color: '#1d3a52', pts: p.pts.slice(), width: p.width || 60, props: {} });
    applyEditorMap();
    toast('Река нарисована / Upe uzzīmēta');
  } else if (p.type !== 'mission') {
    toast('Мало точек / Pārāk maz punktu');
    edPlacing = null;
    edRenderItems();
    return;
  }
  edPlacing = null;
  edRenderItems();
}
function edEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function edRenderProps() {
  const el = $('edProps');
  if (!edSel) {
    const d = adminData();
    el.innerHTML = '<div class="edhint">Кликни объект / Klikšķini objektam</div>' +
      '<h4>Настройки админа / Admin iestatījumi</h4>' +
      '<label class="edlbl">Имя / Name<input id="edAdmName" type="text" value="' + edEsc(d.name) + '"></label>' +
      '<label class="edlbl">Новый пароль / Jauna parole<input id="edAdmPass" type="password" placeholder="••••••"></label>' +
      '<button class="edbtn wide" id="edAdmSave">💾 Сохранить админа</button>';
    const b = $('edAdmSave');
    if (b) b.onclick = () => adminChangeCredentials($('edAdmName').value.trim(), $('edAdmPass').value);
    return;
  }
  const o = edSel;
  let html = '<div class="edhint">' + edEsc(o.kind) + ' #' + o.id + '</div>';
  html += '<label class="edlbl">Name<input id="edPName" type="text" value="' + edEsc(o.props && o.props.name) + '"></label>';
  html += '<label class="edlbl">X<input id="edPX" type="number" value="' + Math.round(o.x) + '"></label>';
  html += '<label class="edlbl">Y<input id="edPY" type="number" value="' + Math.round(o.y) + '"></label>';
  html += '<label class="edlbl">Angle<input id="edPAngle" type="number" value="' + Math.round(o.angle || 0) + '"></label>';
  if (o.shape !== 'c' && o.cat !== 'route') {
    html += '<label class="edlbl">Size W<input id="edPW" type="number" value="' + Math.round(o.w) + '"></label>';
    html += '<label class="edlbl">Size H<input id="edPH" type="number" value="' + Math.round(o.h) + '"></label>';
  }
  html += '<label class="edlbl">Colour<input id="edPColor" type="color" value="' + edEsc(o.color || '#888888') + '"></label>';
  html += '<div class="row">' +
    '<button class="edbtn" id="edPCopy">Копия</button>' +
    '<button class="edbtn" id="edPRot">Повернуть</button>' +
    '<button class="edbtn" id="edPPlus">+</button>' +
    '<button class="edbtn" id="edPMinus">−</button>' +
    '<button class="edbtn danger" id="edPDel">Удалить</button></div>';
  if (o.cat === 'home') {
    html += '<h4>Здание / Ēka</h4>' +
      '<label class="edlbl">Price €<input id="edPPrice" type="number" value="' + (+((o.props && o.props.price) || 0)) + '"></label>' +
      '<label class="edlbl">Owner<input id="edPOwner" type="text" value="' + edEsc(o.props && o.props.owner) + '"></label>' +
      '<label class="edlbl">Job inside<input id="edPJob" type="text" value="' + edEsc(o.props && o.props.job) + '"></label>';
  }
  if (o.cat === 'transport') {
    const role = (o.props && o.props.role) || 'parked';
    html += '<h4>Роль / Loma</h4><div class="row">' +
      ['parked', 'traffic', 'job'].map(r => '<button class="edbtn' + (role === r ? ' cur' : '') + '" data-edrole="' + r + '">' + r + '</button>').join('') + '</div>';
  }
  if (o.cat === 'route') {
    const rt = o.rt;
    html = '<div class="edhint">Маршрут ' + rt.type + ' #' + rt.id + '</div>' +
      '<label class="edlbl">Номер / Nr.<input id="edRNum" type="number" value="' + (rt.num || 1) + '"></label>' +
      '<label class="edlbl">Colour<input id="edRColor" type="color" value="' + edEsc(rt.color || '#e74c3c') + '"></label>' +
      '<div class="edhint">Точек / Punkti: ' + rt.pts.length + '; остановок: ' + (rt.stops || []).length + '</div>' +
      '<div class="row"><button class="edbtn" id="edRAdd">+ Точка/Остановка</button>' +
      '<button class="edbtn" id="edRDelLast">− Точка</button>' +
      '<button class="edbtn danger" id="edRDel">Удалить маршрут</button></div>';
  }
  if (o.cat === 'mission') {
    html += '<h4>Миссия / Misija</h4>' +
      '<label class="edlbl">Name<input id="edMName" type="text" value="' + edEsc(o.name) + '"></label>' +
      '<label class="edlbl">Reward €<input id="edMReward" type="number" value="' + (o.reward || 0) + '"></label>' +
      '<label class="edlbl">End X<input id="edMX2" type="number" value="' + Math.round(o.x2) + '"></label>' +
      '<label class="edlbl">End Y<input id="edMY2" type="number" value="' + Math.round(o.y2) + '"></label>' +
      '<label class="edlbl">Time s<input id="edMTime" type="number" value="' + (o.time || 120) + '"></label>' +
      '<div class="row"><button class="edbtn' + (o.car ? ' cur' : '') + '" id="edMCar">Car needed: ' + (o.car ? 'YES' : 'NO') + '</button></div>';
  }
  el.innerHTML = html;
  const num = (id, fn) => { const e2 = $(id); if (e2) e2.oninput = () => fn(parseFloat(e2.value) || 0); };
  const txt = (id, fn) => { const e2 = $(id); if (e2) e2.oninput = () => fn(e2.value); };
  const wire = (id, fn) => { const e2 = $(id); if (e2) e2.onclick = fn; };
  txt('edPName', v => { if (edSel) { edSel.props = edSel.props || {}; edSel.props.name = v; } });
  num('edPX', v => { if (edSel) { edSel.x = v; applyEditorMap(); } });
  num('edPY', v => { if (edSel) { edSel.y = v; applyEditorMap(); } });
  num('edPAngle', v => { if (edSel) { edSel.angle = v; } });
  num('edPW', v => { if (edSel) { edSel.w = Math.max(8, v); applyEditorMap(); } });
  num('edPH', v => { if (edSel) { edSel.h = Math.max(8, v); applyEditorMap(); } });
  txt('edPColor', v => { if (edSel) { edSel.color = v; applyEditorMap(); } });
  txt('edPPrice', v => { if (edSel) { edSel.props = edSel.props || {}; edSel.props.price = v; } });
  txt('edPOwner', v => { if (edSel) { edSel.props = edSel.props || {}; edSel.props.owner = v; } });
  txt('edPJob', v => { if (edSel) { edSel.props = edSel.props || {}; edSel.props.job = v; } });
  wire('edPCopy', () => edCopySel());
  wire('edPRot', () => { if (edSel) { edSel.angle = (edSel.angle || 0) + 15; edRenderProps(); } });
  wire('edPPlus', () => edScaleSel(1.15));
  wire('edPMinus', () => edScaleSel(1 / 1.15));
  wire('edPDel', () => { if (edSel) edDeleteObj(edSel); });
  for (const b of el.querySelectorAll('[data-edrole]')) {
    b.onclick = () => { if (edSel) { edSel.props = edSel.props || {}; edSel.props.role = b.getAttribute('data-edrole'); applyEditorMap(); edRenderProps(); } };
  }
  if (o.cat === 'route') {
    num('edRNum', v => { o.rt.num = Math.max(1, Math.round(v)); buildEdMovers(); });
    txt('edRColor', v => { o.rt.color = v; buildEdMovers(); });
    wire('edRAdd', () => { edPlacing = { type: 'append', rt: o.rt }; edRenderItems(); });
    wire('edRDelLast', () => { edPushUndo(); if (o.rt.pts.length > 2) o.rt.pts.pop(); buildEdMovers(); edRenderProps(); });
    wire('edRDel', () => edDeleteObj(o));
  }
  if (o.cat === 'mission') {
    txt('edMName', v => { o.name = v; });
    num('edMReward', v => { o.reward = v; });
    num('edMX2', v => { o.x2 = v; });
    num('edMY2', v => { o.y2 = v; });
    num('edMTime', v => { o.time = v; });
    wire('edMCar', () => { o.car = !o.car; edRenderProps(); });
  }
}
function edScaleSel(k) {
  if (!edSel || edSel.shape === 'c') return;
  edSel.w = Math.max(8, Math.round(edSel.w * k));
  edSel.h = Math.max(8, Math.round(edSel.h * k));
  applyEditorMap();
  edRenderProps();
}
function edCopySel() {
  if (!edSel) return;
  edPushUndo();
  const c = JSON.parse(JSON.stringify(edSel));
  c.id = ED_ID++;
  c.x += 30; c.y += 30;
  ED.objects.push(c);
  edSel = c;
  applyEditorMap();
  edRenderProps();
}
function edDeleteObj(o) {
  if (typeof confirm === 'function' && !confirm('Удалить? Да / Нет')) return;
  edPushUndo();
  if (o.cat === 'route') ED.routes = ED.routes.filter(r => r !== o.rt);
  else if (o.cat === 'mission') ED.missions = ED.missions.filter(m => m !== o);
  else ED.objects = ED.objects.filter(x => x !== o);
  edSel = null;
  applyEditorMap();
  edRenderProps();
}

/* ================= placement / mouse ================= */
function edWorldFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  const mx = e.clientX - rect.left, my = e.clientY - rect.top;
  return { x: cam.x + (mx - CW / 2) / zoom, y: cam.y + (my - CH / 2) / zoom };
}
function edSnapV(v) { return edSnap ? Math.round(v / 20) * 20 : Math.round(v); }
function edFindObjAt(wx, wy) {
  for (let i = ED.missions.length - 1; i >= 0; i--) {
    const m = ED.missions[i];
    if (dist(wx, wy, m.x, m.y) < 20) return { cat: 'mission', mission: m, kind: m.kind, id: m.id, x: m.x, y: m.y, w: 30, h: 30, color: '#ffd23f', angle: 0, name: m.name, reward: m.reward, time: m.time, car: m.car, x2: m.x2, y2: m.y2, props: {} };
  }
  for (let i = ED.routes.length - 1; i >= 0; i--) {
    const rt = ED.routes[i];
    for (const p of rt.pts) if (dist(wx, wy, p[0], p[1]) < 14) return { cat: 'route', rt: rt };
  }
  for (let i = ED.objects.length - 1; i >= 0; i--) {
    const o = ED.objects[i];
    if (o.shape === 'c') { if (dist(wx, wy, o.x, o.y) < Math.max(10, o.r + 4)) return o; }
    else if (o.kind === 'river') {
      const wd = (o.width || 60) / 2 + 6;
      for (const p of o.pts || []) if (Math.abs(wx - p[0]) < wd && Math.abs(wy - p[1]) < wd) return o;
    } else if (Math.abs(wx - o.x) < o.w / 2 + 4 && Math.abs(wy - o.y) < o.h / 2 + 4) return o;
  }
  return null;
}
function edPlace(wx, wy) {
  const it = edItem;
  if (!it) return;
  edPushUndo();
  if (it.vtype) {
    ED.objects.push({ id: ED_ID++, cat: 'transport', kind: it.kind, vtype: it.vtype, x: edSnapV(wx), y: edSnapV(wy), angle: 0, w: 32, h: 64, color: '#b8bcc4', props: { role: 'parked' } });
  } else if (it.water) {
    ED.objects.push({ id: ED_ID++, cat: 'nature', kind: 'lake', x: edSnapV(wx), y: edSnapV(wy), angle: 0, w: it.w, h: it.h, color: it.color, props: {} });
  } else {
    ED.objects.push({ id: ED_ID++, cat: it.bld ? 'home' : 'nature', kind: it.kind, x: edSnapV(wx), y: edSnapV(wy), angle: 0, w: it.w || 40, h: it.h || 40, r: it.r, shape: it.shape, color: it.color || '#888888', props: {} });
  }
  applyEditorMap();
}
function edPlaceMission(wx, wy) {
  edPushUndo();
  ED.missions.push({
    id: ED_ID++, kind: edPlacing.kind, name: ED_MISSION_NAMES[edPlacing.kind] || 'Mission',
    reward: 500, x: edSnapV(wx), y: edSnapV(wy), x2: edSnapV(wx) + 250, y2: edSnapV(wy),
    time: 120, car: edPlacing.kind === 'delivery' || edPlacing.kind === 'race',
  });
  applyEditorMap();
  toast('Миссия поставлена / Misija novietota');
}
function edPointerDown(e) {
  if (!editorActive) return;
  e.preventDefault();
  const w = edWorldFromEvent(e);
  if (e.button === 2) {
    const hit = edFindObjAt(w.x, w.y);
    if (hit) edDeleteObj(hit);
    return;
  }
  if (edPlacing) {
    if (edPlacing.type === 'route') edPlacing.pts.push([edSnapV(w.x), edSnapV(w.y)]);
    else if (edPlacing.type === 'river') edPlacing.pts.push([Math.round(w.x), Math.round(w.y)]);
    else if (edPlacing.type === 'append') { edPlacing.rt.pts.push([edSnapV(w.x), edSnapV(w.y)]); buildEdMovers(); }
    else if (edPlacing.type === 'mission') { edPlaceMission(w.x, w.y); edPlacing = null; edRenderItems(); }
    return;
  }
  if (edItem) { edPlace(w.x, w.y); return; }
  const hit = edFindObjAt(w.x, w.y);
  if (hit) {
    edSel = hit;
    edRenderProps();
    edDrag = { mode: 'move', obj: hit, offx: w.x - hit.x, offy: w.y - hit.y, snap0: edSnapshot(), moved: false };
  } else {
    edSel = null;
    edRenderProps();
    edDrag = { mode: 'cam', sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y };
  }
}
function edPointerMove(e) {
  if (!editorActive) return;
  const w = edWorldFromEvent(e);
  edMouse.x = w.x; edMouse.y = w.y; edMouse.in = true;
  if (!edDrag) return;
  if (edDrag.mode === 'cam') {
    cam.x = edDrag.cx - (e.clientX - edDrag.sx) / zoom;
    cam.y = edDrag.cy - (e.clientY - edDrag.sy) / zoom;
  } else if (edDrag.mode === 'move' && edDrag.obj) {
    edDrag.obj.x = edSnapV(w.x - edDrag.offx);
    edDrag.obj.y = edSnapV(w.y - edDrag.offy);
    edDrag.moved = true;
  }
}
function edPointerUp() {
  if (!editorActive) return;
  if (edDrag && edDrag.mode === 'move' && edDrag.moved) {
    edUndo.push(edDrag.snap0);
    if (edUndo.length > 50) edUndo.shift();
    edRedo.length = 0;
    applyEditorMap();
    edRenderProps();
  }
  edDrag = null;
}
function edWheel(e) {
  if (!editorActive) return;
  e.preventDefault();
  const w = edWorldFromEvent(e);
  const over = edFindObjAt(w.x, w.y);
  if (over && over === edSel && over.shape !== 'c') {
    over.angle = ((over.angle || 0) + (e.deltaY > 0 ? 15 : -15) + 360) % 360;
    edRenderProps();
    return;
  }
  zoom = clamp(zoom * (e.deltaY > 0 ? 0.9 : 1.1), 0.3, 2.5);
}
function edKey(e) {
  if (!editorActive) return;
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (e.ctrlKey && e.code === 'KeyZ') { e.preventDefault(); edUndoAct(); }
  else if (e.ctrlKey && e.code === 'KeyY') { e.preventDefault(); edRedoAct(); }
  else if (e.code === 'Delete' || e.code === 'Backspace') { if (edSel) edDeleteObj(edSel); }
  else if (e.code === 'Equal' || e.code === 'NumpadAdd') edScaleSel(1.15);
  else if (e.code === 'Minus' || e.code === 'NumpadSubtract') edScaleSel(1 / 1.15);
  else if (e.code === 'KeyR') { if (edSel) { edSel.angle = (edSel.angle || 0) + 15; edRenderProps(); } }
  else if (e.code === 'KeyG') { edGrid = !edGrid; toast('Grid: ' + (edGrid ? 'ON' : 'OFF')); }
  else if (e.code === 'Enter' && edPlacing) edFinishPlacing();
}
function updateEditor() { /* editor mode: world frozen, camera free */ }

/* ================= rendering ================= */
function edStrokeRect(o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate((o.angle || 0) * Math.PI / 180);
  ctx.fillStyle = o.color || '#888888';
  ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h);
  if (o.cat === 'road' || o.kind === 'highway') {
    ctx.strokeStyle = 'rgba(255,220,80,0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    if (o.w >= o.h) { ctx.moveTo(-o.w / 2, 0); ctx.lineTo(o.w / 2, 0); }
    else { ctx.moveTo(0, -o.h / 2); ctx.lineTo(0, o.h / 2); }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (o.kind === 'rail_h' || o.kind === 'rail_turn') {
    ctx.strokeStyle = '#c8c2b4';
    ctx.lineWidth = 1;
    for (let i = -o.w / 2 + 8; i < o.w / 2; i += 16) { ctx.beginPath(); ctx.moveTo(i, -o.h / 2); ctx.lineTo(i, o.h / 2); ctx.stroke(); }
  }
  if (o.kind === 'zebra') {
    ctx.fillStyle = '#ffffff';
    for (let i = -o.w / 2 + 4; i < o.w / 2 - 4; i += 10) ctx.fillRect(i, -o.h / 2 + 4, 5, o.h - 8);
  }
  ctx.restore();
}
function edDrawWagon(x, y, a, w, l, color, label) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a + Math.PI / 2);
  ctx.fillStyle = color;
  ctx.fillRect(-w / 2, -l / 2, w, l);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(-w / 2 + 2, -l / 2 + 2, w - 4, l * 0.35);
  if (label) {
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, 0, -w / 2 + 12);
  }
  ctx.restore();
}
function renderEditorWorld() {
  worldToScreen();
  const hw = CW / 2 / zoom + 80, hh = CH / 2 / zoom + 80;
  const vis = (x1, y1, x2, y2) => x2 > cam.x - hw && x1 < cam.x + hw && y2 > cam.y - hh && y1 < cam.y + hh;
  for (const o of ED.objects) {
    if (o.cat === 'home') continue;
    if (o.kind === 'river') {
      const pts = o.pts || [];
      ctx.strokeStyle = o.color || '#1d3a52';
      ctx.lineWidth = o.width || 60;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
      ctx.lineCap = 'butt';
      continue;
    }
    if (o.cat === 'transport') continue;
    if (!vis(o.x - o.w, o.y - o.h, o.x + o.w, o.y + o.h)) continue;
    if (o.shape === 'c') {
      ctx.fillStyle = o.color || '#2f6b33';
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r || 8, 0, TAU); ctx.fill();
      if (o.kind === 'oak' || o.kind === 'pine') {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath(); ctx.arc(o.x + 2, o.y + 3, (o.r || 8) * 0.7, 0, TAU); ctx.fill();
      }
    } else edStrokeRect(o);
  }
  ctx.lineWidth = 3;
  for (const rt of ED.routes) {
    ctx.strokeStyle = rt.color || '#e74c3c';
    ctx.beginPath();
    ctx.moveTo(rt.pts[0][0], rt.pts[0][1]);
    for (let i = 1; i < rt.pts.length; i++) ctx.lineTo(rt.pts[i][0], rt.pts[i][1]);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((rt.type === 'tram' || rt.type === 'bus' || rt.type === 'trolley') ? String(rt.num || 1) : 'T', rt.pts[0][0], rt.pts[0][1] - 8);
    for (const st of rt.stops || []) { ctx.fillStyle = '#ffd23f'; ctx.fillRect(st.x - 3, st.y - 3, 6, 6); }
  }
  for (const m of edMovers) {
    const wl = ED_WAGON_LEN[m.rt.type] || 60;
    const ww = m.rt.type === 'train' ? 44 : 40;
    for (let i = 0; i < m.ws.length; i++) {
      const p = m.ws[i];
      edDrawWagon(p.x, p.y, p.a, ww, wl, m.rt.color || '#e74c3c', i === 0 && m.rt.type !== 'train' ? String(m.rt.num || 1) : null);
    }
  }
  for (const m of ED.missions) {
    drawMarker(m.x, m.y, '#ffd23f');
    drawMarker(m.x2, m.y2, '#2ecc71');
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(m.name || 'MISSION', m.x, m.y - 22);
  }
  if (edMissionRun) drawMarker(edMissionRun.m.x2, edMissionRun.m.y2, '#ffd23f');
}
function renderEditorUI() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (edGrid) {
    const s0 = 100 * zoom;
    if (s0 > 14) {
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1;
      const ox = (CW / 2 - cam.x * zoom) % s0, oy = (CH / 2 - cam.y * zoom) % s0;
      ctx.beginPath();
      for (let x = ox; x < CW; x += s0) { ctx.moveTo(x, 0); ctx.lineTo(x, CH); }
      for (let y = oy; y < CH; y += s0) { ctx.moveTo(0, y); ctx.lineTo(CW, y); }
      ctx.stroke();
    }
  }
  const w2s = (wx, wy) => ({ x: (wx - cam.x) * zoom + CW / 2, y: (wy - cam.y) * zoom + CH / 2 });
  if (edSel) {
    const o = edSel;
    if (o.cat === 'route') {
      for (const p of o.rt.pts) {
        const s = w2s(p[0], p[1]);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(s.x, s.y, 5, 0, TAU); ctx.stroke();
      }
    } else {
      const s = w2s(o.x, o.y);
      ctx.strokeStyle = '#7ef9ff'; ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      if (o.shape === 'c') { ctx.beginPath(); ctx.arc(s.x, s.y, (o.r || 8) * zoom + 4, 0, TAU); ctx.stroke(); }
      else { ctx.strokeRect(s.x - o.w / 2 * zoom - 4, s.y - o.h / 2 * zoom - 4, o.w * zoom + 8, o.h * zoom + 8); }
      ctx.setLineDash([]);
    }
  }
  if (edItem && edMouse.in && !edPlacing) {
    const s = w2s(edMouse.x, edMouse.y);
    ctx.strokeStyle = 'rgba(126,249,255,0.8)'; ctx.lineWidth = 1.5;
    if (edItem.shape === 'c') { ctx.beginPath(); ctx.arc(s.x, s.y, edItem.r || 8, 0, TAU); ctx.stroke(); }
    else ctx.strokeRect(s.x - (edItem.w || 40) / 2 * zoom, s.y - (edItem.h || 40) / 2 * zoom, (edItem.w || 40) * zoom, (edItem.h || 40) * zoom);
  }
  if (edPlacing && edMouse.in) {
    const s = w2s(edMouse.x, edMouse.y);
    ctx.fillStyle = 'rgba(126,249,255,0.9)';
    ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, TAU); ctx.fill();
  }
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7ef9ff';
  ctx.fillText('EDITOR — LMB place/select · RMB delete · wheel rotate/zoom · Ctrl+Z undo', 10, CH - 10);
}
function edDrawMinimap(c, s) {
  if (!ED || !ED.objects) return;
  for (const o of ED.objects) {
    if (o.cat === 'home') continue;
    if (o.shape === 'c') {
      c.fillStyle = o.color || '#2f6b33';
      c.beginPath(); c.arc(o.x * s, o.y * s, Math.max(1, (o.r || 8) * s), 0, TAU); c.fill();
    } else if (o.kind !== 'river') {
      const r = edObjRect(o);
      c.fillStyle = o.color || '#33363c';
      c.fillRect(r.x * s, r.y * s, Math.max(1, r.w * s), Math.max(1, r.h * s));
    } else {
      const pts = o.pts || [];
      c.strokeStyle = '#1d3a52';
      c.lineWidth = Math.max(1, (o.width || 60) * s);
      c.beginPath();
      c.moveTo(pts[0][0] * s, pts[0][1] * s);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0] * s, pts[i][1] * s);
      c.stroke();
    }
  }
  for (const rt of ED.routes) {
    c.strokeStyle = rt.color || '#e74c3c';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(rt.pts[0][0] * s, rt.pts[0][1] * s);
    for (let i = 1; i < rt.pts.length; i++) c.lineTo(rt.pts[i][0] * s, rt.pts[i][1] * s);
    c.stroke();
  }
  c.fillStyle = '#ffd23f';
  for (const m of ED.missions) c.fillRect(m.x * s - 2, m.y * s - 2, 4, 4);
}

/* ================= wiring ================= */
(function edWire() {
  const b = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  b('btnAdmin', () => openPanel('adminPanel'));
  b('adminBack', () => closeAllPanels());
  b('btnAdminLogin', adminDoLogin);
  const ap = $('inAdminPass');
  if (ap) ap.addEventListener('keydown', e => { if (e.key === 'Enter') adminDoLogin(); });
  b('alOk', adminLoginSubmit);
  b('alCancel', closeAdminLogin);
  const alp = $('alPass'), aln = $('alName');
  const alKeys = e => {
    if (e.key === 'Enter') { e.preventDefault(); adminLoginSubmit(); }
    else if (e.key === 'Escape') { e.preventDefault(); closeAdminLogin(); }
  };
  if (alp) alp.addEventListener('keydown', alKeys);
  if (aln) aln.addEventListener('keydown', alKeys);
  b('edSave', saveEditorMap);
  b('edLoad', loadEditorMap);
  b('edClear', clearEditorMap);
  b('edExit', edExit);
  b('edExpand', expandEditorMap);
  b('edGridBtn', () => { edGrid = !edGrid; toast('Grid: ' + (edGrid ? 'ON' : 'OFF')); });
  b('edSnapBtn', () => { edSnap = !edSnap; toast('Snap: ' + (edSnap ? 'ON' : 'OFF')); });
  b('edLeftToggle', () => $('edLeft').classList.toggle('hidden'));
  b('edRightToggle', () => $('edRight').classList.toggle('hidden'));
  canvas.addEventListener('pointerdown', edPointerDown);
  canvas.addEventListener('pointermove', edPointerMove);
  canvas.addEventListener('pointerup', edPointerUp);
  canvas.addEventListener('pointercancel', edPointerUp);
  canvas.addEventListener('wheel', edWheel, { passive: false });
  canvas.addEventListener('contextmenu', e => { if (editorActive) e.preventDefault(); });
  window.addEventListener('keydown', edKey);
})();

/* boot: apply saved editor map for ALL players (admin or not) */
edLoadSilent();
edServerLoad();
