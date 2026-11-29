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
      if (!rp) { rp = { id: r.id }; remotePlayers.set(r.id, rp); chatSysMsg((r.nickname || r.id) + ' \u0437\u0430\u0448\u0451\u043b \u0432 \u0438\u0433\u0440\u0443'); }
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
      if (!seen.has(id) && elapsed - (rp.seen || 0) > 10) { remotePlayers.delete(id); chatSysMsg(id + ' \u0432\u044b\u0448\u0435\u043b \u0438\u0437 \u0438\u0433\u0440\u044b'); }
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

/* ================= chat: world + private (Step 6.5) ================= */
let chatOpenFlag = false;
let chatTab = 'world';
let privTarget = null;
let unreadWorld = 0;
let lastWorldSendAt = 0;
const worldMsgs = [];
const privChats = {};
const privUnread = {};
let blockedNicks = [];
const botReplies = [];
const LS_PRIVCHAT = 'rigarp_privchat_v1';
const SB_PRIV_TABLE = typeof window.SUPABASE_PRIV_TABLE === 'string' ? window.SUPABASE_PRIV_TABLE : 'riga_privchat';
const BAD_WORDS = ['\u0431\u043b\u044f', '\u0445\u0443\u0439', '\u043f\u0438\u0437\u0434', '\u0441\u0443\u043a\u0430', '\u0435\u0431\u0430', '\u0435\u0431\u043b', '\u0431\u043b\u044f\u0434', '\u043c\u0430\u043d\u0434\u0430', 'fuck', 'shit', 'bitch', 'asshole'];

function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function chatTime(t) { const d = new Date(t || Date.now()); const h = d.getHours(), m = d.getMinutes(); return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m; }
function chatFilter(txt) {
  let out = txt;
  for (const w of BAD_WORDS) {
    const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    out = out.replace(re, '***');
  }
  return out;
}
function privStoreKey() { return LS_PRIVCHAT + '_' + (player.nickname || 'Guest'); }
function loadPrivData() {
  try {
    const d = JSON.parse(localStorage.getItem(privStoreKey()) || '{}');
    for (const k in privChats) delete privChats[k];
    const chats = d.chats || {};
    for (const k in chats) privChats[k] = chats[k];
    blockedNicks = Array.isArray(d.blocked) ? d.blocked : [];
  } catch (e) {}
}
function savePrivData() {
  try { localStorage.setItem(privStoreKey(), JSON.stringify({ chats: privChats, blocked: blockedNicks })); } catch (e) {}
}
function pushWorld(nick, msg, sys) {
  worldMsgs.push({ nick, msg, t: Date.now(), sys: !!sys });
  if (worldMsgs.length > 50) worldMsgs.splice(0, worldMsgs.length - 50);
  if (!sys && (!chatOpenFlag || chatTab !== 'world')) { unreadWorld++; updateChatBtn(); }
  renderWorldMsgs();
}
function chatSysMsg(msg) { pushWorld('', msg, true); }
function renderWorldMsgs() {
  const el = $('worldMsgs');
  if (!el) return;
  el.innerHTML = worldMsgs.map(m => m.sys
    ? '<div class="cmsg sys">[' + chatTime(m.t) + '] ' + escapeHtml(m.msg) + '</div>'
    : '<div class="cmsg">[' + chatTime(m.t) + '] <b>' + escapeHtml(m.nick) + ':</b> ' + escapeHtml(m.msg) + '</div>').join('');
  try { el.scrollTop = el.scrollHeight; } catch (e) {}
}
function sendWorldChat() {
  const el = $('chatInput');
  const txt = chatFilter(((el && el.value) || '').trim().slice(0, 90));
  if (!txt) return false;
  const now = Date.now();
  if (now - lastWorldSendAt < 1000) { toast('\u041d\u0435 \u0441\u043f\u0430\u043c\u0438 \u2014 1 \u0441\u043e\u043e\u0431\u0449\u0435\u043d\u0438\u0435 \u0432 \u0441\u0435\u043a\u0443\u043d\u0434\u0443'); return false; }
  lastWorldSendAt = now;
  const nick = player.nickname || 'Guest';
  pushWorld(nick, txt);
  if (el) el.value = '';
  if (!netOn) return true;
  fetch(SB_URL + '/rest/v1/' + SB_CHAT_TABLE, {
    method: 'POST', headers: sbHeaders(),
    body: JSON.stringify({ nick, msg: txt, t: now }),
  }).catch(() => {});
  return true;
}
function privConv(nick) {
  if (!privChats[nick]) privChats[nick] = { msgs: [] };
  return privChats[nick];
}
function sendPriv(nick, txtRaw) {
  if (!nick || nick === player.nickname) return false;
  txtRaw = chatFilter(String(txtRaw || '').trim().slice(0, 90));
  if (!txtRaw) return false;
  privConv(nick).msgs.push({ from: player.nickname || 'you', txt: txtRaw, t: Date.now() });
  savePrivData();
  if (chatOpenFlag && chatTab === 'priv' && privTarget === nick) renderPrivMsgs();
  if (typeof BOT_NAMES !== 'undefined' && BOT_NAMES.includes(nick)) botReplies.push({ nick, at: elapsed + 1 });
  if (!netOn) return true;
  fetch(SB_URL + '/rest/v1/' + SB_PRIV_TABLE, {
    method: 'POST', headers: sbHeaders(),
    body: JSON.stringify({ from: player.nickname, to: nick, msg: txtRaw, t: Date.now() }),
  }).catch(() => {});
  return true;
}
function receivePriv(from, txt, t) {
  if (!from || blockedNicks.includes(from)) return false;
  privConv(from).msgs.push({ from, txt: String(txt || ''), t: t || Date.now() });
  savePrivData();
  if (chatOpenFlag && chatTab === 'priv' && privTarget === from) { renderPrivMsgs(); return true; }
  privUnread[from] = (privUnread[from] || 0) + 1;
  updateChatBtn(); renderPrivList();
  return true;
}
function blockPlayer(nick) {
  if (!nick) return false;
  if (!blockedNicks.includes(nick)) blockedNicks.push(nick);
  savePrivData();
  renderPrivList();
  toast(nick + ' \u0437\u0430\u0431\u043b\u043e\u043a\u0438\u0440\u043e\u0432\u0430\u043d');
  return true;
}
function unblockPlayer(nick) {
  const i = blockedNicks.indexOf(nick);
  if (i < 0) return false;
  blockedNicks.splice(i, 1);
  savePrivData();
  renderPrivList();
  return true;
}
function onlineNicks() {
  const list = [{ nick: player.nickname || 'Guest', you: true, online: true }];
  for (const [id] of remotePlayers) if (id !== player.nickname) list.push({ nick: id, you: false, online: true });
  for (const b of bots) if (b.nickname && b.nickname !== player.nickname) list.push({ nick: b.nickname, you: false, online: true });
  return list;
}
function renderPrivList() {
  const el = $('privList');
  if (!el) return;
  const online = onlineNicks();
  const known = [];
  const seenN = new Set();
  for (const o of online) { known.push(o); seenN.add(o.nick); }
  for (const k in privChats) if (!seenN.has(k)) { known.push({ nick: k, you: false, online: false }); seenN.add(k); }
  let h = '<div class="pltitle">\u0418\u0433\u0440\u043e\u043a\u0438 \u043e\u043d\u043b\u0430\u0439\u043d / Sp\u0113l\u0113t\u0101ji tie\u0161saist\u0113</div>';
  for (const o of known) {
    const unread = privUnread[o.nick] || 0;
    const blocked = blockedNicks.includes(o.nick);
    h += '<div class="prow' + (privTarget === o.nick ? ' cur' : '') + (o.online ? '' : ' off') + '" data-pnick="' + escapeHtml(o.nick) + '">'
      + '<span class="pdot"></span><span class="pname">' + escapeHtml(o.nick) + (o.you ? ' (\u0442\u044b)' : '') + '</span>'
      + (unread ? '<span class="punread">' + unread + '</span>' : '')
      + (blocked ? '' : '<button class="pblock" data-pblock="' + escapeHtml(o.nick) + '" title="Block">\U0001F6AB</button>')
      + '</div>';
  }
  el.innerHTML = h;
  for (const row of el.querySelectorAll('[data-pnick]')) row.onclick = (e) => {
    if (e && e.target && e.target.getAttribute && e.target.getAttribute('data-pblock')) return;
    openPrivConv(row.getAttribute('data-pnick'));
  };
  for (const bb of el.querySelectorAll('[data-pblock]')) bb.onclick = (e) => { if (e && e.stopPropagation) e.stopPropagation(); blockPlayer(bb.getAttribute('data-pblock')); };
}
function renderPrivMsgs() {
  const el = $('privMsgs');
  if (!el || !privTarget) return;
  const me = player.nickname || 'you';
  const msgs = privConv(privTarget).msgs.slice(-50);
  el.innerHTML = msgs.map(m => '<div class="cmsg' + (m.from === me ? ' mine' : '') + '">[' + chatTime(m.t) + '] '
    + (m.from === me ? 'You -> ' + escapeHtml(privTarget) : escapeHtml(m.from)) + ': ' + escapeHtml(m.txt) + '</div>').join('');
  try { el.scrollTop = el.scrollHeight; } catch (e) {}
}
function openPrivConv(nick) {
  if (!nick) return;
  privTarget = nick;
  privUnread[nick] = 0;
  updateChatBtn();
  const pe = $('privEmpty');
  if (pe) pe.classList.add('hidden');
  const pm = $('privMsgs');
  if (pm) pm.classList.remove('hidden');
  const pr = $('privInputRow');
  if (pr) pr.classList.remove('hidden');
  const pi = $('privInput');
  if (pi) pi.placeholder = '\u041d\u0430\u043f\u0438\u0441\u0430\u0442\u044c ' + nick + '...';
  const pb = $('privBlock');
  if (pb) pb.textContent = blockedNicks.includes(nick) ? '\u2705' : '\U0001F6AB';
  renderPrivMsgs(); renderPrivList();
}
function showTab(tab) {
  chatTab = tab;
  const w = $('tabWorld'), p = $('tabPriv');
  if (w && w.classList) w.classList.toggle('cur', tab === 'world');
  if (p && p.classList) p.classList.toggle('cur', tab === 'priv');
  const wp = $('worldPane'), pp = $('privPane');
  if (wp && wp.classList) wp.classList.toggle('hidden', tab !== 'world');
  if (pp && pp.classList) pp.classList.toggle('hidden', tab !== 'priv');
  if (tab === 'priv') renderPrivList();
  else renderWorldMsgs();
}
function chatUnreadTotal() { let n = unreadWorld; for (const k in privUnread) n += privUnread[k]; return n; }
function updateChatBtn() {
  const lbl = $('chatBtnLabel');
  if (!lbl) return;
  const n = chatUnreadTotal();
  lbl.textContent = '\u0427\u0430\u0442 / \u010cats' + (n ? ' (' + n + ')' : '');
  const b = $('btnChatTop');
  if (b && b.classList) b.classList.toggle('unread', n > 0);
  const dot = $('privDot');
  if (dot && dot.classList) {
    let any = false;
    for (const k in privUnread) if (privUnread[k] > 0) any = true;
    dot.classList.toggle('hidden', !any);
  }
}
function chatIsOpen() { return chatOpenFlag; }
function openChat() {
  if (state !== 'play' || chatOpenFlag) return;
  chatOpenFlag = true;
  for (const k in keys) keys[k] = false;
  attackHeld = false;
  loadPrivData();
  const win = $('chatWin');
  if (win) win.classList.remove('hidden');
  const el = $('chatInput');
  if (el) { el.value = ''; if (typeof el.focus === 'function') { try { el.focus(); } catch (e) {} } }
  unreadWorld = 0;
  updateChatBtn();
  showTab(chatTab);
  renderPrivList();
}
function closeChat() {
  chatOpenFlag = false;
  const win = $('chatWin');
  if (win) win.classList.add('hidden');
  const el = $('chatInput');
  if (el && typeof el.blur === 'function') { try { el.blur(); } catch (e) {} }
}
function toggleChat() { if (chatOpenFlag) closeChat(); else openChat(); }
function chatTick() {
  for (let i = botReplies.length - 1; i >= 0; i--) {
    if (elapsed >= botReplies[i].at) {
      const r = botReplies.splice(i, 1)[0];
      receivePriv(r.nick, '\u041f\u0440\u0438\u0432\u0435\u0442!');
    }
  }
}
async function netPollChat() {
  if (!netOn || state !== 'play') return;
  try {
    const since = Date.now() - 15000;
    const res = await fetch(SB_URL + '/rest/v1/' + SB_CHAT_TABLE + '?select=*&t=gte.' + since + '&order=t.asc', { headers: sbHeaders() });
    if (res.ok) {
      const rows = await res.json();
      for (const r of rows) {
        if (!r || !r.msg) continue;
        const key = (r.t || 0) + '|' + (r.nick || '');
        if (chatSeen.has(key)) continue;
        chatSeen.add(key);
        if (r.nick === player.nickname) continue;
        pushWorld(r.nick || '?', r.msg);
      }
      if (chatSeen.size > 300) chatSeen.clear();
    }
  } catch (e) {}
  try {
    const res2 = await fetch(SB_URL + '/rest/v1/' + SB_PRIV_TABLE + '?select=*&to=eq.' + encodeURIComponent(player.nickname) + '&t=gte.' + (Date.now() - 60000) + '&order=t.asc', { headers: sbHeaders() });
    if (res2.ok) {
      const rows2 = await res2.json();
      for (const r of rows2) {
        if (!r || !r.msg || !r.from) continue;
        const key = 'p' + (r.t || 0) + '|' + r.from;
        if (chatSeen.has(key)) continue;
        chatSeen.add(key);
        if (r.from === player.nickname) continue;
        receivePriv(r.from, r.msg, r.t);
      }
    }
  } catch (e) {}
}
(function wireChat() {
  const el = $('chatInput');
  if (el && el.addEventListener) {
    el.addEventListener('keydown', e => {
      if (e.stopPropagation) e.stopPropagation();
      if (e.key === 'Enter') sendWorldChat();
      else if (e.key === 'Escape') closeChat();
    });
  }
  const pi = $('privInput');
  if (pi && pi.addEventListener) {
    pi.addEventListener('keydown', e => {
      if (e.stopPropagation) e.stopPropagation();
      if (e.key === 'Enter') { if (sendPriv(privTarget, pi.value)) pi.value = ''; }
      else if (e.key === 'Escape') closeChat();
    });
  }
  const on = (id, fn) => { const b = $(id); if (b && b.addEventListener) b.addEventListener('click', fn); };
  on('tabWorld', () => showTab('world'));
  on('tabPriv', () => showTab('priv'));
  on('chatCloseBtn', closeChat);
  on('btnChatTop', () => { if (chatOpenFlag) closeChat(); else openChat(); });
  on('chatSend', sendWorldChat);
  on('privSend', () => { const p = $('privInput'); if (sendPriv(privTarget, p ? p.value : '')) { if (p) p.value = ''; } });
  on('privBlock', () => {
    if (!privTarget) return;
    if (blockedNicks.includes(privTarget)) { unblockPlayer(privTarget); openPrivConv(privTarget); }
    else blockPlayer(privTarget);
  });
})();

/* ================= per-frame ================= */
function netUpdate(dt) {
  chatTick();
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
