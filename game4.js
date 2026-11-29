/* ============================================================
   RIGA RP — part 4: input, panels, auth, game flow, boot loop
   ============================================================ */
'use strict';

/* ================= input wiring ================= */
const keys = {};
let attackHeld = false;
const touchState = { run: false, brake: false };
const joyState = { active: false, dx: 0, dy: 0 };

window.addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  onKeyPress(e.code);
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

function onKeyPress(code) {
  if (state !== 'play') return;
  if (code === 'KeyE') tryEnterExit();
  else if (code === 'KeyH') honk();
  else if (code === 'KeyJ') doAttack();
  else if (code === 'KeyT') { if (typeof openChat === 'function') openChat(); }
  else if (code === 'KeyB') { const b = nearbyBiz(95); if (b) openBizMenu(b); else toast('Stand near a shop or bank'); }
  else if (code === 'Escape') { if (menuOpen) closeAllPanels(); else openPause(); }
}

canvas.addEventListener('mousedown', e => {
  if (state !== 'play') return;
  ensureAudio();
  if (e.button === 0) { attackHeld = true; doAttack(); }
});
window.addEventListener('mouseup', () => { attackHeld = false; });

const joy = $('joy'), joyKnob = $('joyKnob');
function joyUpdate(e) {
  const r = joy.getBoundingClientRect();
  let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  const max = r.width / 2 - 10;
  const mag = Math.hypot(dx, dy);
  if (mag > max) { dx = dx / mag * max; dy = dy / mag * max; }
  joyState.dx = dx / max; joyState.dy = dy / max;
  joyKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
}
joy.addEventListener('pointerdown', e => {
  ensureAudio(); joyState.active = true;
  try { joy.setPointerCapture(e.pointerId); } catch (err) {}
  joyUpdate(e); e.preventDefault();
});
joy.addEventListener('pointermove', e => { if (joyState.active) joyUpdate(e); });
const joyEnd = () => { joyState.active = false; joyState.dx = 0; joyState.dy = 0; joyKnob.style.transform = ''; };
joy.addEventListener('pointerup', joyEnd);
joy.addEventListener('pointercancel', joyEnd);

function bindBtn(id, down, up) {
  const el = $(id);
  el.addEventListener('pointerdown', e => { ensureAudio(); e.preventDefault(); down && down(); });
  if (up) {
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }
}
bindBtn('btnRun', () => { touchState.run = true; }, () => { touchState.run = false; });
bindBtn('btnCar', () => tryEnterExit());
bindBtn('btnAtk', () => { attackHeld = true; doAttack(); }, () => { attackHeld = false; });
bindBtn('btnCap', () => captureAction());
bindBtn('btnRob', () => robAction());
bindBtn('btnHorn', () => honk());
bindBtn('btnPause', () => openPause());

const isTouch = ('ontouchstart' in window) || (window.matchMedia && matchMedia('(pointer: coarse)').matches);
if (isTouch) ui.touch.classList.remove('hidden');

/* ================= panels ================= */
function openPanel(id) {
  ui.overlay.classList.remove('hidden');
  for (const p of PANELS) $(p).classList.add('hidden');
  $(id).classList.remove('hidden');
  menuOpen = (id !== 'authPanel' && id !== 'charPanel');
}
function closeAllPanels() {
  ui.overlay.classList.add('hidden');
  for (const p of PANELS) $(p).classList.add('hidden');
  menuOpen = false;
}
function openPause() {
  $('statGrid').innerHTML = [
    ['Nickname', player.nickname || 'Guest'], ['Level', level()], ['XP', Math.round(player.xp)],
    ['Wallet', fmt$(player.wallet)], ['Bank', fmt$(player.bank)],
    ['Businesses', playerOwnedBizs().length], ['Income/min', fmt$(playerIncomePerMin())],
    ['Wanted', player.wanted + '★'], ['Job', JOB_BY_ID(player.job).name],
    ['Kills', kills], ['Robberies', robbed], ['Arrests', arrests], ['Fires out', firesOut],
  ].map(r => '<div>' + r[0] + ' <b>' + r[1] + '</b></div>').join('');
  openPanel('pausePanel');
}
$('btnResume').onclick = closeAllPanels;
$('btnSkins').onclick = () => { renderCharSelect(); openPanel('charPanel'); menuOpen = true; };
$('btnSave').onclick = () => { saveGame(); toast('Game saved'); };
$('btnLogout').onclick = () => { saveGame(); try { localStorage.removeItem(LS_SESSION); } catch (e) {} location.reload(); };
$('btnReset').onclick = () => {
  if (!confirm('Reset ALL progress for this account?')) return;
  const users = loadUsers();
  if (users[player.nickname]) { users[player.nickname].save = defaultSave(); saveUsers(users); }
  applySave(defaultSave());
  saveGame();
  toast('Progress reset');
  closeAllPanels();
};
$('btnBankDep').onclick = () => {
  const amt = Math.min(500, player.wallet);
  if (amt <= 0) return toast('No cash to deposit');
  player.wallet -= amt; player.bank += amt;
  sfx.cash(); toast('Deposited ' + fmt$(amt));
};
$('btnBankWdr').onclick = () => {
  const amt = Math.min(500, player.bank);
  if (amt <= 0) return toast('Bank account empty');
  player.bank -= amt; player.wallet += amt;
  sfx.cash(); toast('Withdrew ' + fmt$(amt));
};
$('btnJobs').onclick = () => { renderJobs(); openPanel('jobPanel'); };
$('jobClose').onclick = () => openPanel('pausePanel');
function applyJobUniform() {
  for (const cl of CLOTHES_IDS) {
    if (CLOTHES[cl].job === player.job && player.clothes !== cl) {
      player.clothes = cl;
      toast('🧥 Uniform on: ' + CLOTHES[cl].name);
    }
  }
}
function renderJobs() {
  $('jobList').innerHTML = JOBS.map(j =>
    '<button class="jobopt' + (player.job === j.id ? ' cur' : '') + '" data-job="' + j.id + '"><b>' + j.name + '</b>' +
    (j.salary ? ' · $' + j.salary + '/min' : '') + '<small>' + j.desc + '</small></button>'
  ).join('');
  $('jobList').querySelectorAll('.jobopt').forEach(el => {
    el.onclick = () => {
      player.job = el.dataset.job;
      if (player.job === 'police') player.ap = Math.max(player.ap, 50);
      applyJobUniform();
      addLog('Job changed: ' + JOB_BY_ID(player.job).name, '#c8b6ff');
      toast('💼 New job: ' + JOB_BY_ID(player.job).name);
      sfx.cash();
      setTimeout(closeAllPanels, 500);
    };
  });
}
$('bizClose').onclick = closeAllPanels;

function openBizMenu(b) {
  const ownerTxt = b.owner === null ? '<span class="ok">FOR SALE — no owner</span>'
    : b.owner === 'player' ? '<span class="ok">YOU own this</span>'
    : '<span class="bad" style="color:' + GANGS[b.owner].color + '">' + GANGS[b.owner].name + '</span>';
  const incomeTxt = b.stopped
    ? '<span class="bad">INCOME STOPPED (robbed — recapture to restore)</span>'
    : '<span class="ok">+$' + b.income + '/min active</span>';
  const robLeft = Math.max(0, Math.ceil((b.robUntil - elapsed) / 60));
  let btns = '';
  if (b.owner === null) btns += '<button class="mid" id="bizCap">CAPTURE ' + fmt$(b.price) + '</button>';
  else if (b.owner !== 'player') btns += '<button class="mid" id="bizAtk">ATTACK ' + fmt$(Math.round(b.price * 0.5)) + '</button>';
  if (b.owner !== null) btns += '<button class="mid" id="bizRob">ROB (' + fmt$(Math.round(b.stored)) + ' in till)</button>';
  if (b.owner === 'player') btns += '<button class="mid" id="bizSell">SELL ' + fmt$(Math.round(b.price * 0.7)) + '</button>';
  $('bizTitle').textContent = (b.type === 'bank' ? '🏦 ' : '🛒 ') + b.name;
  $('bizBody').innerHTML =
    'Owner: ' + ownerTxt + '<br>' +
    'Income: ' + incomeTxt + '<br>' +
    'Till (robbery loot): <b>' + fmt$(Math.round(b.stored)) + '</b><br>' +
    (b.robUntil > elapsed
      ? '<span class="warn">Robbery cooldown: ' + robLeft + ' min left (1 robbery per cycle)</span>'
      : '<span class="ok">Robbery available (once per 10 min cycle)</span>');
  $('bizBtns').innerHTML = btns;
  const cap = $('bizCap'), atk = $('bizAtk'), rob = $('bizRob'), sell = $('bizSell');
  if (cap) cap.onclick = () => { closeAllPanels(); captureAction(); };
  if (atk) atk.onclick = () => { closeAllPanels(); captureAction(); };
  if (rob) rob.onclick = () => { closeAllPanels(); robAction(); };
  if (sell) sell.onclick = () => {
    player.wallet += Math.round(b.price * 0.7);
    b.owner = null; b.stopped = false;
    addLog('Sold ' + b.name, '#f1c40f');
    closeAllPanels();
  };
  openPanel('bizPanel');
}

/* ================= auth UI ================= */
let authMode = 'login';
$('tabLogin').onclick = () => { authMode = 'login'; $('tabLogin').classList.add('active'); $('tabReg').classList.remove('active'); $('authError').classList.add('hidden'); };
$('tabReg').onclick = () => { authMode = 'reg'; $('tabReg').classList.add('active'); $('tabLogin').classList.remove('active'); $('authError').classList.add('hidden'); };
$('btnAuth').onclick = doAuth;
$('inPass').addEventListener('keydown', e => { if (e.key === 'Enter') doAuth(); });
function authError(msg) {
  const el = $('authError');
  el.textContent = msg; el.classList.remove('hidden');
}
function doAuth() {
  const nick = $('inNick').value.trim();
  const pass = $('inPass').value;
  if (nick.length < 2) return authError('Nickname must be at least 2 characters.');
  if (pass.length < 3) return authError('Password must be at least 3 characters.');
  const users = loadUsers();
  if (authMode === 'reg') {
    if (users[nick]) return authError('Nickname already registered. Log in instead.');
    users[nick] = { pw: hashPw(pass), save: defaultSave() };
    saveUsers(users);
    try { localStorage.setItem(LS_SESSION, JSON.stringify({ nick })); } catch (e) {}
    enterGame(nick, users[nick].save, false);
  } else {
    if (!users[nick]) return authError('No such nickname. Register first.');
    if (users[nick].pw !== hashPw(pass)) return authError('Wrong password.');
    try { localStorage.setItem(LS_SESSION, JSON.stringify({ nick })); } catch (e) {}
    enterGame(nick, users[nick].save, false);
  }
}
$('btnGuest').onclick = () => enterGame('Guest', defaultSave(), true);

/* ================= character select ================= */
let selSkin = 'A', selClothes = 'A';
function renderCharSelect() {
  const grid = $('charGrid');
  grid.innerHTML = '';
  for (const id of SKIN_IDS) {
    const def = SKINS[id];
    const card = document.createElement('div');
    card.className = 'charcard' + (id === selSkin ? ' sel' : '');
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 96;
    drawSkinThumb(cv.getContext('2d'), id);
    card.appendChild(cv);
    const nm = document.createElement('div');
    nm.className = 'nm'; nm.textContent = def.name + ' (' + id + ')';
    card.appendChild(nm);
    card.onclick = () => { selSkin = id; renderCharSelect(); };
    grid.appendChild(card);
  }
  const c = SKINS[selSkin];
  const clBtns = CLOTHES_IDS.map(cl =>
    '<button class="mid cloth' + (cl === selClothes ? ' sel' : '') + '" data-cl="' + cl + '">' + cl + ' · ' + CLOTHES[cl].name + '</button>'
  ).join('');
  $('charInfo').innerHTML = '<b>' + c.name + '</b> — skin ' + selSkin + '<br>Speed ' + bars(c.spd) + ' · Strength ' + bars(c.str) + ' · Driving ' + bars(c.drv) + '<br>' + c.desc +
    '<br><br><b>CLOTHES:</b><div class="row" id="clothRow">' + clBtns + '</div>';
  $('charInfo').querySelectorAll('.cloth').forEach(el => {
    el.onclick = () => { selClothes = el.dataset.cl; renderCharSelect(); };
  });
}
function bars(n) { return '●'.repeat(n) + '○'.repeat(8 - n); }
function drawSkinThumb(c2, id) {
  c2.clearRect(0, 0, 64, 96);
  c2.fillStyle = '#101728'; c2.fillRect(0, 0, 64, 96);
  c2.fillStyle = 'rgba(0,229,255,0.08)'; c2.fillRect(0, 76, 64, 20);
  const im = SPR.skins['skin_' + id];
  if (im) {
    c2.imageSmoothingEnabled = false;
    c2.drawImage(im, 0, 0, 32, 48, 0, 0, 64, 96);
  } else {
    c2.strokeStyle = '#ff4757'; c2.strokeRect(0.5, 0.5, 63, 95);
    c2.fillStyle = '#9aa3b2'; c2.font = '7px sans-serif'; c2.textAlign = 'center';
    c2.fillText(SPR.missing['skin_' + id] || SKINS[id].file, 32, 50);
  }
}

$('btnStart').onclick = () => {
  player.skin = selSkin; player.clothes = selClothes;
  const c = SKINS[selSkin];
  player.spd = c.spd; player.str = c.str; player.drv = c.drv;
  player.maxHp = 70 + player.str * 7.5;
  player.hp = clamp(player.hp, player.maxHp * 0.5, player.maxHp);
  startPlay();
};

/* ================= game flow ================= */
function enterGame(nick, save, guest) {
  player.nickname = nick;
  player.isGuest = guest;
  applySave(save);
  renderCharSelect();
  openPanel('charPanel');
  state = 'chars';
}
function applySave(save) {
  save = save || defaultSave();
  player.wallet = save.wallet != null ? save.wallet : 500;
  player.bank = save.bank || 0;
  player.xp = save.xp || 0;
  player.wanted = save.wanted || 0;
  player.job = save.job || 'none';
  player.skin = SKINS[save.skin] ? save.skin : (save.charId != null ? (SKIN_IDS[save.charId] || 'A') : 'A');
  player.clothes = CLOTHES[save.clothes] ? save.clothes : 'A';
  selSkin = player.skin; selClothes = player.clothes;
  const sc = SKINS[player.skin];
  player.spd = sc.spd; player.str = sc.str; player.drv = sc.drv;
  player.maxHp = 70 + player.str * 7.5;
  player.hp = save.hp != null ? clamp(save.hp, 20, player.maxHp) : player.maxHp;
  player.ap = save.ap || 0;
  player.x = save.x != null ? clamp(save.x, 40, W - 40) : 1800;
  player.y = save.y != null ? clamp(save.y, 40, H - 40) : 1300;
  player.loadApplied = true;
  if (player.job === 'police') player.ap = Math.max(player.ap, 50);
  for (const b of bizs) {
    const st = save.biz && save.biz[b.id];
    if (st && st.o !== undefined) { b.owner = st.o; b.stopped = !!st.s; b.stored = st.v || 0; }
  }
}
function saveGame() {
  if (player.isGuest) return;
  const users = loadUsers();
  if (!users[player.nickname]) return;
  const bizState = {};
  for (const b of bizs) bizState[b.id] = { o: b.owner, s: b.stopped, v: Math.round(b.stored) };
  users[player.nickname].save = {
    skin: player.skin, clothes: player.clothes, job: player.job,
    wallet: Math.round(player.wallet), bank: Math.round(player.bank),
    xp: Math.round(player.xp), wanted: player.wanted,
    hp: Math.round(player.hp), ap: Math.round(player.ap),
    x: Math.round(player.x), y: Math.round(player.y),
    biz: bizState, playtime: Math.round(elapsed),
    created: (users[player.nickname].save && users[player.nickname].save.created) || Date.now(),
  };
  saveUsers(users);
}
function fixPlayerPos() {
  if (!circleHitsBuilding(player.x, player.y, 12) && !pointInBuilding(player.x, player.y)) return;
  for (let r = 20; r < 500; r += 20) {
    for (let a = 0; a < TAU; a += TAU / 12) {
      const x = player.x + Math.cos(a) * r, y = player.y + Math.sin(a) * r;
      if (x > 30 && y > 30 && x < W - 30 && y < H - 30 && !circleHitsBuilding(x, y, 12) && !pointInBuilding(x, y)) {
        player.x = x; player.y = y;
        return;
      }
    }
  }
}

function startPlay() {
  fixPlayerPos();
  closeAllPanels();
  ui.hud.classList.remove('hidden');
  state = 'play';
  cam.x = player.x; cam.y = player.y;
  addLog('Welcome to RIGA, ' + (player.nickname || 'Guest') + '!', '#7ef9ff');
  addLog('Capture shops and banks, earn passive income, rob them (once per cycle!) and defend them from AI gangs.', '#8892a6');
  toast(player.isGuest ? 'Guest mode: progress will NOT be saved.' : 'Progress of "' + player.nickname + '" loaded. ESC = menu.');
}

setInterval(() => { if (state === 'play') saveGame(); }, 15000);
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') saveGame(); });

/* ================= boot ================= */
loadSkinAssets();
loadTransportAssets();
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
    return this;
  };
}
genCity();
genBusinesses();
spawnParked();
spawnTrains();
spawnTrams();
spawnPeds();
for (let i = 0; i < 3; i++) spawnCop();
for (let i = 0; i < 22; i++) spawnTraffic();
renderMinimapStatic();

openPanel('authPanel');
ui.hud.classList.add('hidden');

try {
  const session = JSON.parse(localStorage.getItem(LS_SESSION));
  if (session && session.nick) {
    const users = loadUsers();
    if (users[session.nick]) enterGame(session.nick, users[session.nick].save, false);
  }
} catch (e) {}

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (state === 'play') {
    if (!menuOpen) update(dt);
    if (typeof netUpdate === 'function') netUpdate(dt);
    render();
    renderMinimap();
    updateHud(dt);
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b0d12';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const s = zoom * DPR * 0.9;
    ctx.setTransform(s, 0, 0, s, (CW / 2) * DPR - SPAWN.x * s, (CH / 2) * DPR - 1350 * s);
    ctx.fillStyle = '#2b372a'; ctx.fillRect(0, 0, W, H);
    for (const blk of blocks) { ctx.fillStyle = DISTRICT_COLORS[blk.style]; ctx.fillRect(blk.x1, blk.y1, blk.x2 - blk.x1, blk.y2 - blk.y1); }
    for (const p of parks) { ctx.fillStyle = '#3e5a35'; ctx.fillRect(p.x, p.y, p.w, p.h); }
    ctx.fillStyle = '#1d3a52'; ctx.fillRect(0, RIVER.y1, W, RIVER.y2 - RIVER.y1);
    ctx.fillStyle = '#33363c';
    for (const r of roads) {
      if (r.o === 'v') ctx.fillRect(r.c - ROAD_HALF, r.a, ROAD_HALF * 2, r.b - r.a);
      else ctx.fillRect(r.a, r.c - ROAD_HALF, r.b - r.a, ROAD_HALF * 2);
    }
    for (const b of buildings) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(b.x + 3, b.y + 4, b.w, b.h);
      ctx.fillStyle = b.color; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = shade(b.color, 12); ctx.fillRect(b.x - (b.ht || 10) * 0.5, b.y - (b.ht || 10), b.w, b.h);
    }
    for (const v of vehicles) drawVehicle(v);
    for (const p of peds) drawPed(p.x, p.y, p.angle, p.skin, p.cloth, 1, null);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
