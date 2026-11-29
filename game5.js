'use strict';
/* ============================================================
   RIGA RP — part 5: online multiplayer (Supabase REST), chat, bots
   ============================================================
   Enable by defining BEFORE the scripts load:
     <script>window.SUPABASE_URL = 'https://xxxx.supabase.co';
             window.SUPABASE_ANON_KEY = 'anon-key';</script>
   Tables (SQL editor):
     create table riga_players (
       id text primary key, nickname text,
       skin_id text, clothes_id text, direction text,
       x int, y int, is_moving boolean,
       car jsonb, t bigint);
     create table riga_chat (
       nick text, msg text, t bigint);
   When not configured the game stays fully offline: bots simulate
   other players, chat works locally, NO black screen ever.
   Remote players are drawn with the EXACT same skin + clothes PNG
   sprites, same direction frames and walk animation, nickname above
   the head. Cars are synced too: others see the car type, position
   and rotation while you drive.
   ============================================================ */

const SB_URL = (typeof window.SUPABASE_URL === 'string' ? window.SUPABASE_URL : '').replace(/\/+$/, '');
const SB_KEY = typeof window.SUPABASE_ANON_KEY === 'string' ? window.SUPABASE_ANON_KEY : '';
const SB_TABLE = typeof window.SUPABASE_TABLE === 'string' ? window.SUPABASE_TABLE : 'riga_players';
const SB_CHAT_TABLE = typeof window.SUPABASE_CHAT_TABLE === 'string' ? window.SUPABASE_CHAT_TABLE : 'riga_chat';
const netOn = !!(SB_URL && SB_KEY);

const remotePlayers = new Map();
const chatSeen = new Set();
const bots = [];
const BOT_NAMES = ['aleks', 'Zane', 'Martins', 'Lība', 'Gusts', 'Roberts'];

function sbHeaders() {
  return {
    'Content-Type': 'application/json',
    apikey: SB_KEY,
    Authorization: 'Bearer ' + SB_KEY,
    Prefer: 'resolution=merge-duplicates',
  };
}

/* ================= state sync ================= */
function netSend() {
  if (!netOn || state !== 'play' || !player.nickname) return;
  const row = {
    id: player.nickname,
    nickname: player.nickname,
    skin_id: player.skin,
    clothes_id: player.clothes,
    direction: player.faceDir || 'down',
    x: Math.round(player.x),
    y: Math.round(player.y),
    is_moving: !!player.isMoving,
    car: player.car ? { type: player.car.type, x: Math.round(player.car.x), y: Math.round(player.car.y), angle: +player.car.angle.toFixed(2), tune: player.car.tune || null } : null,
    group: player.group ? player.group.name : null,
    group_color: player.group ? player.group.color : null,
    t: Date.now(),
  };
  fetch(SB_URL + '/rest/v1/' + SB_TABLE, { method: 'POST', headers: sbHeaders(), body: JSON.stringify(row) }).catch(() => {});
}

async function netPoll() {
  if (!netOn || state !== 'play') return;
  try {
    const since = Date.now() - 8000;
    const res = await fetch(SB_URL + '/rest/v1/' + SB_TABLE + '?select=*&t=gte.' + since, {
      headers: sbHeaders(),
    });
    if (!res.ok) return;
    const rows = await res.json();
    const seen = new Set();
    for (const r of rows) {
      if (!r || r.id === player.nickname) continue;
      seen.add(r.id);
      let rp = remotePlayers.get(r.id);
      if (!rp) { rp = { id: r.id }; remotePlayers.set(r.id, rp); }
      rp.tx = r.x; rp.ty = r.y;
      rp.nickname = (r.nickname || r.id) + (r.group ? ' [' + r.group + ']' : '');
      rp.skin = SKINS[r.skin_id] ? r.skin_id : 'A';
      rp.clothes = CLOTHES[r.clothes_id] ? r.clothes_id : 'A';
      rp.dir = r.direction || 'down';
      rp.moving = !!r.is_moving;
      rp.car = r.car && VTYPES[r.car.type] ? r.car : null;
      rp.seen = elapsed;
    }
    for (const [id, rp] of remotePlayers) {
      if (!seen.has(id) && elapsed - (rp.seen || 0) > 10) remotePlayers.delete(id);
    }
  } catch (e) {}
}

/* ================= bots (offline "other players") ================= */
function spawnBots() {
  const towns = CITIES.filter(c => !c.big);
  for (let i = 0; i < BOT_NAMES.length; i++) {
    const base = i < 2 ? CITIES[0] : towns[i % towns.length];
    const t = sidewalkPoint(base.x, base.y, 300) || { x: base.x, y: base.y };
    bots.push({
      x: t.x, y: t.y, tx: t.x, ty: t.y,
      nickname: BOT_NAMES[i], skin: pick(SKIN_IDS), clothes: pick(CLOTHES_IDS),
      dir: 'down', moving: false, walkTimer: 0, speed: rand(28, 55), retarget: rand(1, 5),
    });
  }
}
function updateBots(dt) {
  for (const b of bots) {
    b.retarget -= dt;
    if (dist(b.x, b.y, b.tx, b.ty) < 14 || b.retarget <= 0) {
      const t = sidewalkPoint(b.x, b.y, 600) || { x: b.x + rand(-140, 140), y: b.y + rand(-140, 140) };
      b.tx = t.x; b.ty = t.y;
      b.retarget = rand(4, 10);
    }
    const d = dist(b.x, b.y, b.tx, b.ty);
    if (d > 6) {
      const a = angTo(b.x, b.y, b.tx, b.ty);
      const nx = b.x + Math.cos(a) * b.speed * dt, ny = b.y + Math.sin(a) * b.speed * dt;
      if (!circleHitsBuilding(nx, ny, 8) && !riverBlocked(nx, ny)) { b.x = nx; b.y = ny; }
      else { b.tx = b.x; b.ty = b.y; b.retarget = 0; }
      b.moving = true;
      b.walkTimer += dt;
      b.dir = Math.abs(Math.sin(a)) >= Math.abs(Math.cos(a)) ? (Math.sin(a) > 0 ? 'down' : 'up') : (Math.cos(a) > 0 ? 'right' : 'left');
    } else {
      b.moving = false;
      b.walkTimer = 0;
    }
  }
}

/* ================= chat (T) ================= */
let chatOpenFlag = false;
function chatIsOpen() { return chatOpenFlag; }
function openChat() {
  if (state !== 'play' || chatOpenFlag) return;
  const el = $('chatInput');
  if (!el) return;
  chatOpenFlag = true;
  for (const k in keys) keys[k] = false;
  attackHeld = false;
  el.value = '';
  el.classList.remove('hidden');
  if (typeof el.focus === 'function') { try { el.focus(); } catch (e) {} }
}
function closeChat() {
  const el = $('chatInput');
  if (!el) return;
  chatOpenFlag = false;
  el.classList.add('hidden');
  if (typeof el.blur === 'function') { try { el.blur(); } catch (e) {} }
}
function sendChat() {
  const el = $('chatInput');
  if (!el) return;
  const txt = (el.value || '').trim().slice(0, 90);
  closeChat();
  if (!txt) return;
  const nick = player.nickname || 'Guest';
  addLog(nick + ': ' + txt, '#ffd32a');
  if (!netOn) return;
  fetch(SB_URL + '/rest/v1/' + SB_CHAT_TABLE, {
    method: 'POST', headers: sbHeaders(),
    body: JSON.stringify({ nick, msg: txt, t: Date.now() }),
  }).catch(() => {});
}
async function netPollChat() {
  if (!netOn || state !== 'play') return;
  try {
    const since = Date.now() - 15000;
    const res = await fetch(SB_URL + '/rest/v1/' + SB_CHAT_TABLE + '?select=*&t=gte.' + since + '&order=t.asc', { headers: sbHeaders() });
    if (!res.ok) return;
    const rows = await res.json();
    for (const r of rows) {
      if (!r || !r.msg) continue;
      const key = (r.t || 0) + '|' + (r.nick || '');
      if (chatSeen.has(key)) continue;
      chatSeen.add(key);
      if (r.nick === player.nickname) continue;
      addLog((r.nick || '?') + ': ' + r.msg, '#9bdeac');
    }
    if (chatSeen.size > 300) chatSeen.clear();
  } catch (e) {}
}
(function wireChat() {
  const el = $('chatInput');
  if (!el || !el.addEventListener) return;
  el.addEventListener('keydown', e => {
    if (e.stopPropagation) e.stopPropagation();
    if (e.key === 'Enter') { sendChat(); }
    else if (e.key === 'Escape') { closeChat(); }
  });
})();

/* ================= per-frame ================= */
function netUpdate(dt) {
  for (const rp of remotePlayers.values()) {
    if (rp.tx != null) {
      rp.x = (rp.x == null) ? rp.tx : rp.x + (rp.tx - rp.x) * Math.min(1, dt * 8);
      rp.y = (rp.y == null) ? rp.ty : rp.y + (rp.ty - rp.y) * Math.min(1, dt * 8);
    }
    if (rp.moving) rp.walkTimer = (rp.walkTimer || 0) + dt;
    else rp.walkTimer = 0;
  }
  updateBots(dt);
  const el = document.getElementById('hudOnline');
  if (el) el.textContent = '👥 ' + (1 + remotePlayers.size + bots.length);
}

function drawRemotePlayers() {
  for (const rp of remotePlayers.values()) {
    if (rp.x == null || rp.y == null) continue;
    if (rp.car && VTYPES[rp.car.type]) {
      const dims = vehDims(rp.car.type);
      drawVehicle({ type: rp.car.type, x: rp.car.x, y: rp.car.y, angle: rp.car.angle || 0, w: dims.w, l: dims.l, tune: rp.car.tune });
    } else {
      drawCharSprite(rp.x, rp.y, rp.skin, rp.clothes, rp.dir, rp.moving, rp.walkTimer, rp.nickname, 0);
    }
  }
  for (const b of bots) {
    drawCharSprite(b.x, b.y, b.skin, b.clothes, b.dir, b.moving, b.walkTimer, b.nickname, 0);
  }
}

if (netOn) {
  setInterval(netSend, 250);
  setInterval(netPoll, 400);
  setInterval(netPollChat, 2000);
}
spawnBots();
