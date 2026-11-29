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
  if (code === 'KeyE') { if (typeof edTryMission === 'function' && edTryMission()) return; tryEnterExit(); }
  else if (code === 'KeyH') honk();
  else if (code === 'KeyJ') doAttack();
  else if (code === 'KeyT') { if (typeof toggleChat === 'function') toggleChat(); else if (typeof openChat === 'function') openChat(); }
  else if (code === 'KeyB') { const b = nearbyBiz(95); if (b) openBizMenu(b); else toast('Stand near a shop or bank'); }
  else if (code === 'F1') { if (typeof toggleEditor === 'function') toggleEditor(); }
  else if (code === 'Escape') { if (typeof chatIsOpen === 'function' && chatIsOpen()) closeChat(); else if (menuOpen) closeAllPanels(); else openPause(); }
}

canvas.addEventListener('mousedown', e => {
  if (state !== 'play') return;
  if (typeof editorActive !== 'undefined' && editorActive) return;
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
  if (typeof tuning !== 'undefined' && tuning) { const keep = tuning; tuning = null; keep.v.tune = keep.orig; if (keep.v.gid !== undefined && player.garage[keep.v.gid]) player.garage[keep.v.gid].tune = keep.orig; }
  ui.overlay.classList.add('hidden');
  for (const p of PANELS) $(p).classList.add('hidden');
  menuOpen = false;
}
function openPause() {
  $('statGrid').innerHTML = [
    ['Nickname', player.nickname || 'Guest'], ['Level', level()], ['XP', Math.round(player.xp)],
    ['Wallet', fmt$(player.wallet)], ['Bank', fmt$(player.bank)],
    ['Businesses', playerOwnedBizs().length], ['Income/min', fmt$(playerIncomePerMin())],
    ['Cars owned', player.garage.length], ['Estates', player.estates.length], ['Garage slots', garageCapacity()],
    ['Territories', playerTerritories().length], ['Group', player.group ? player.group.name : '\u2014'],
    ['Market ads', marketListings().filter(l => l.seller === player.nickname).length],
    ['Wanted', player.wanted + '★'], ['Job', JOB_BY_ID(player.job).name],
    ['Kills', kills], ['Robberies', robbed], ['Arrests', arrests], ['Fires out', firesOut],
  ].map(r => '<div>' + r[0] + ' <b>' + r[1] + '</b></div>').join('');
  openPanel('pausePanel');
  updateSpawnBtn();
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
$('btnGarage').onclick = () => { renderGarage(); openPanel('garagePanel'); };
$('btnSpawnAt').onclick = () => { setSpawnAt(player.spawnAt === 'home' ? 'station' : 'home'); updateSpawnBtn(); };
$('estateClose').onclick = closeAllPanels;
$('garageClose').onclick = closeAllPanels;
$('btnMarket').onclick = () => { renderMarket(); openPanel('marketPanel'); };
$('btnGroup').onclick = () => { renderGroup(); openPanel('groupPanel'); };
$('marketClose').onclick = closeAllPanels;
$('groupClose').onclick = closeAllPanels;
$('btnTransfer').onclick = () => {
  const nick = $('inTransferNick').value.trim();
  const amt = Math.floor(+$('inTransferAmt').value);
  if (transferMoney(nick, amt)) { $('inTransferNick').value = ''; $('inTransferAmt').value = ''; renderMarket(); }
};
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
/* ================= car shop + tuning panels (Step 4b) ================= */
function tuneCostLabel(c) { return c === 0 ? 'included' : '\u20ac' + c; }
function renderCarShop() {
  const grid = $('carGrid');
  if (!grid) return;
  const shop = nearShopSpot();
  $('carShopTitle').textContent = (shop ? shop.name : 'CAR SHOP') + ' \u00b7 WALLET ' + fmt$(player.wallet);
  let html = '';
  for (const c of CAR_CATALOG) {
    const cfg = TRANSPORT_CONFIG[VTYPES[c.type].cfg];
    const can = player.wallet >= c.price;
    html += '<div class="carcard' + (can ? '' : ' locked') + '">'
      + '<div class="carthumb"><img src="' + cfg.image + '" alt="' + cfg.image + '" onerror="this.style.display=\'none\';this.parentNode.classList.add(\'missing\')"></div>'
      + '<b>' + c.name + '</b><span>' + c.desc + '</span>'
      + '<span class="price">\u20ac' + c.price + '</span>'
      + '<button data-buy="' + c.id + '"' + (can ? '' : ' disabled') + '>BUY</button>'
      + '</div>';
  }
  grid.innerHTML = html;
  for (const btn of grid.querySelectorAll('[data-buy]')) {
    btn.onclick = () => { buyCar(btn.getAttribute('data-buy')); renderCarShop(); };
  }
  const own = $('carOwned');
  if (own) {
    own.innerHTML = player.garage.length
      ? '<h3>YOUR CARS (' + player.garage.length + ')</h3>' + player.garage.map((g, i) => {
          const tn = g.tune || {};
          return '<div class="owncar">' + g.type.toUpperCase() + ' #' + (i + 1)
            + (tn.paintColor ? ' \u00b7 <span style="color:' + tn.paintColor + '">\u25cf</span>' : '')
            + (tn.vinyl && tn.vinyl !== 'none' ? ' \u00b7 vinyl: ' + tn.vinyl : '')
            + (tn.wheels && tn.wheels !== 'classic' ? ' \u00b7 wheels: ' + tn.wheels : '')
            + '</div>';
        }).join('')
      : '<h3>YOUR CARS</h3><div class="owncar">No cars yet \u2014 buy one above.</div>';
  }
}
function renderTuning() {
  if (!tuning) return;
  const t = tuning.v.tune;
  const body = $('tuneBody');
  if (!body) return;
  const mk = (label, inner) => '<div class="tunesec"><h4>' + label + '</h4>' + inner + '</div>';
  let html = '';
  html += mk('PAINT (' + TUNING.paint.price + '\u20ac) \u00b7 ' + (t.paintFinish || 'metallic'),
    '<div class="swatches">' + PAINT_COLORS.map(c => '<button class="swatch' + (t.paintColor === c ? ' sel' : '') + '" style="background:' + c + '" data-paint="' + c + '"></button>').join('')
    + '<button class="tbtn" data-finish="metallic">METALLIC</button><button class="tbtn" data-finish="matte">MATTE</button></div>');
  html += mk('ROOF COLOR (' + TUNING.roof.price + '\u20ac)',
    '<div class="swatches"><button class="swatch' + (!t.roofColor ? ' sel' : '') + '" data-roof="">AUTO</button>'
    + PAINT_COLORS.map(c => '<button class="swatch' + (t.roofColor === c ? ' sel' : '') + '" style="background:' + c + '" data-roof="' + c + '"></button>').join('') + '</div>');
  html += mk('WHEELS', WHEEL_KEYS.map(k => '<button class="tbtn' + (t.wheels === k ? ' sel' : '') + '" data-wheels="' + k + '">' + k.toUpperCase() + ' (' + tuneCostLabel(TUNING.wheels[k]) + ')</button>').join(' '));
  html += mk('SPOILER', SPOILER_KEYS.map(k => '<button class="tbtn' + (t.spoiler === k ? ' sel' : '') + '" data-spoiler="' + k + '">' + k.toUpperCase() + ' (' + tuneCostLabel(TUNING.spoiler[k]) + ')</button>').join(' '));
  html += mk('BUMPERS', BUMPER_KEYS.map(k => '<button class="tbtn' + (t.bumper === k ? ' sel' : '') + '" data-bumper="' + k + '">' + k.toUpperCase() + ' (' + tuneCostLabel(TUNING.bumper[k]) + ')</button>').join(' '));
  html += mk('LIGHTS / NEON (' + TUNING.neon.on + '\u20ac)',
    '<button class="tbtn' + (!t.neonColor ? ' sel' : '') + '" data-neon="">NEON OFF</button>'
    + NEON_COLORS.map(c => '<button class="swatch' + (t.neonColor === c ? ' sel' : '') + '" style="background:' + c + '" data-neon="' + c + '"></button>').join('') + '</div>');
  html += mk('WINDOWS TINT', TINT_KEYS.map(k => '<button class="tbtn' + (t.tint === k ? ' sel' : '') + '" data-tint="' + k + '">' + k.toUpperCase() + ' (' + tuneCostLabel(TUNING.tint[k]) + ')</button>').join(' '));
  html += mk('EXHAUST', EXHAUST_KEYS.map(k => '<button class="tbtn' + (t.exhaust === k ? ' sel' : '') + '" data-exhaust="' + k + '">' + k.toUpperCase() + ' (' + tuneCostLabel(TUNING.exhaust[k]) + ')</button>').join(' '));
  html += mk('SUSPENSION', SUSP_KEYS.map(k => '<button class="tbtn' + (t.suspension === k ? ' sel' : '') + '" data-susp="' + k + '">' + k.toUpperCase() + ' (' + tuneCostLabel(TUNING.suspension[k]) + ')</button>').join(' '));
  html += mk('VINYL / STICKER',
    VINYL_KEYS.map(k => '<button class="tbtn' + (t.vinyl === k ? ' sel' : '') + '" data-vinyl="' + k + '">' + k.toUpperCase() + ' (' + tuneCostLabel(TUNING.vinyl[k]) + ')</button>').join(' ')
    + '<label class="tbtn filebtn">UPLOAD PNG<input type="file" id="vinylFile" accept="image/png,image/jpeg" class="hidden"></label>');
  body.innerHTML = html;
  for (const el of body.querySelectorAll('[data-paint]')) el.onclick = () => tuneSet('paintColor', el.getAttribute('data-paint'));
  for (const el of body.querySelectorAll('[data-finish]')) el.onclick = () => tuneSet('paintFinish', el.getAttribute('data-finish'));
  for (const el of body.querySelectorAll('[data-roof]')) el.onclick = () => tuneSet('roofColor', el.getAttribute('data-roof') || null);
  for (const el of body.querySelectorAll('[data-wheels]')) el.onclick = () => tuneSet('wheels', el.getAttribute('data-wheels'));
  for (const el of body.querySelectorAll('[data-spoiler]')) el.onclick = () => tuneSet('spoiler', el.getAttribute('data-spoiler'));
  for (const el of body.querySelectorAll('[data-bumper]')) el.onclick = () => tuneSet('bumper', el.getAttribute('data-bumper'));
  for (const el of body.querySelectorAll('[data-neon]')) el.onclick = () => tuneSet('neonColor', el.getAttribute('data-neon') || null);
  for (const el of body.querySelectorAll('[data-tint]')) el.onclick = () => tuneSet('tint', el.getAttribute('data-tint'));
  for (const el of body.querySelectorAll('[data-exhaust]')) el.onclick = () => tuneSet('exhaust', el.getAttribute('data-exhaust'));
  for (const el of body.querySelectorAll('[data-susp]')) el.onclick = () => tuneSet('suspension', el.getAttribute('data-susp'));
  for (const el of body.querySelectorAll('[data-vinyl]')) el.onclick = () => tuneSet('vinyl', el.getAttribute('data-vinyl'));
  const vf = document.getElementById('vinylFile');
  if (vf && vf.addEventListener) vf.addEventListener('change', () => { if (typeof uploadVinyl === 'function') uploadVinyl(vf); });
  recomputeTuneCost();
  $('tuneCost').textContent = 'TO PAY: ' + fmt$(tuning.cost) + ' \u00b7 WALLET ' + fmt$(player.wallet);
  drawTunePreview();
}
function drawTunePreview() {
  if (!tuning) return;
  const cv = document.getElementById('tunePreview');
  if (!cv || !cv.getContext) return;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#15171e'; g.fillRect(0, 0, cv.width, cv.height);
  const cfg = TRANSPORT_CONFIG[VTYPES[tuning.v.type].cfg];
  const img = TRANS_SPRITES[cfg.image];
  g.save();
  g.translate(cv.width / 2, cv.height / 2);
  g.scale(2.6, 2.6);
  drawCarTuned(g, tuning.v.l, tuning.v.w, img, tuning.v.tune, cfg.image);
  g.restore();
}
window.uploadVinyl = function (fileOrUrl) {
  if (!tuning) { toast('Sit in YOUR tuned car inside the salon first'); return; }
  const apply = dataUrl => {
    if (dataUrl.length > 140000) { toast('Vinyl image too large (max ~100KB)'); return; }
    tuneSet('vinylData', dataUrl);
    toast('\ud83d\udcbc Custom vinyl loaded \u2014 SAVE TUNING to keep it');
  };
  if (typeof fileOrUrl === 'string') { apply(fileOrUrl); return; }
  const f = fileOrUrl && fileOrUrl.files ? fileOrUrl.files[0] : fileOrUrl;
  if (!f) return;
  const r = new FileReader();
  r.onload = () => apply(String(r.result));
  r.readAsDataURL(f);
};
$('tuneSave').onclick = () => saveTuning();
$('tuneClose').onclick = () => cancelTuning();
$('carClose').onclick = closeAllPanels;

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
/* ================= real estate + garage menus (Step 5) ================= */
let estateMenuSpot = null;
function estateTuneSummary(t) {
  if (!t) return 'stock';
  const parts = [];
  if (t.paintColor) parts.push('<span style="color:' + t.paintColor + '">\u25cf</span> paint');
  if (t.roofColor) parts.push('roof');
  if (t.wheels && t.wheels !== 'classic') parts.push(t.wheels + ' wheels');
  if (t.spoiler && t.spoiler !== 'none') parts.push(t.spoiler);
  if (t.bumper && t.bumper !== 'standard') parts.push(t.bumper + ' bumper');
  if (t.neonColor) parts.push('neon');
  if (t.tint && t.tint !== 'none') parts.push(t.tint + ' tint');
  if (t.exhaust && t.exhaust !== 'standard') parts.push('sport exhaust');
  if (t.suspension && t.suspension !== 'normal') parts.push(t.suspension);
  if (t.vinyl && t.vinyl !== 'none') parts.push('vinyl: ' + t.vinyl);
  if (t.vinylData) parts.push('custom vinyl');
  return parts.length ? parts.join(', ') : 'stock';
}
function renderEstateMenu(sp) {
  estateMenuSpot = sp;
  if (!sp) return;
  const k = ESTATE_KINDS[sp.estate] || ESTATE_KINDS.apartment;
  const owned = player.estates.includes(sp.id);
  $('estateTitle').textContent = sp.name;
  let h = '<div class="estinfo">' + String(sp.estate).toUpperCase() + ' \u00b7 ' + k.slots + ' garage slot' + (k.slots > 1 ? 's' : '') + '</div>';
  h += '<div class="estinfo">Price: <b>\u20ac' + sp.price + '</b> \u00b7 Wallet: ' + fmt$(player.wallet) + '</div>';
  const btns = [];
  if (owned) {
    h += '<div class="estinfo owned">\u2714 YOU OWN THIS PROPERTY</div>';
    h += '<div class="estinfo">Respawn point: <b>' + (player.spawnAt === 'home' ? 'HOME' : 'RIGA CENTRAL STATION') + '</b></div>';
    btns.push('<button id="estateEnter" class="mid">ENTER HOUSE (rest)</button>');
    btns.push('<button id="estateSpawnT" class="mid">SPAWN AT: ' + (player.spawnAt === 'home' ? 'STATION' : 'HOME') + '</button>');
    btns.push('<button id="estateGar" class="mid">GARAGE</button>');
    btns.push('<button id="estateSell" class="mid danger">SELL (' + fmt$(Math.round(sp.price * 0.6)) + ')</button>');
    btns.push('<button id="estateMk" class="mid">SELL ON MARKET (' + fmt$(Math.round(sp.price * 0.8)) + ')</button>');
  } else {
    h += '<div class="estinfo">Buying it gives you a garage with ' + k.slots + ' car slot' + (k.slots > 1 ? 's' : '') + '.</div>';
    btns.push('<button id="estateBuy" class="mid"' + (player.wallet >= sp.price ? '' : ' disabled') + '>BUY FOR \u20ac' + sp.price + '</button>');
  }
  $('estateBody').innerHTML = h;
  $('estateBtns').innerHTML = btns.join('');
  const w = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
  w('estateBuy', () => { buyEstate(sp.id); renderEstateMenu(sp); updateSpawnBtn(); });
  w('estateEnter', () => { if (enterHouse(sp)) closeAllPanels(); });
  w('estateSpawnT', () => { setSpawnAt(player.spawnAt === 'home' ? 'station' : 'home'); updateSpawnBtn(); renderEstateMenu(sp); });
  w('estateGar', () => { renderGarage(); openPanel('garagePanel'); });
  w('estateSell', () => { if (sellEstate(sp.id)) { updateSpawnBtn(); closeAllPanels(); } else renderEstateMenu(sp); });
  w('estateMk', () => { if (listEstateOnMarket(sp.id)) closeAllPanels(); });
}
function renderGarage() {
  const body = $('garageBody');
  if (!body) return;
  const cap = garageCapacity();
  let h = '';
  if (cap === 0) {
    h += '<div class="estinfo warn">You have NO garage / house. Your cars stay EXACTLY where you left them \u2014 follow the orange \u201cYour car\u201d marker on the minimap and walk/drive to it.</div>';
  } else {
    const home = ownedEstates()[0];
    h += '<div class="estinfo">Garage: ' + carsInGarage() + '/' + cap + ' slots used' + (home ? ' \u00b7 ' + home.name : '') + '</div>';
  }
  if (!player.garage.length) {
    h += '<div class="estinfo">No cars yet \u2014 visit a car shop.</div>';
  } else {
    h += '<div class="cargrid">';
    player.garage.forEach((e, i) => {
      const fuel = e.fuel === undefined ? 100 : e.fuel;
      const cond = e.cond === undefined ? 100 : e.cond;
      const inGarage = e.where === 'garage';
      h += '<div class="carcard">'
        + '<b>' + String(e.type || '?').toUpperCase() + ' #' + (i + 1) + '</b>'
        + '<span class="where' + (inGarage ? ' ing' : '') + '">' + (inGarage ? 'IN GARAGE' : 'ON MAP') + '</span>'
        + '<div class="gbar"><i style="width:' + clamp(fuel, 0, 100) + '%"></i></div>'
        + '<div class="gbar cond"><i style="width:' + clamp(cond, 0, 100) + '%"></i></div>'
        + '<div class="tunesum">Fuel ' + Math.round(fuel) + '% \u00b7 Condition ' + Math.round(cond) + '%</div>'
        + '<div class="tunesum">Tuning: ' + estateTuneSummary(e.tune) + '</div>'
        + '<div class="row">'
        + (inGarage
          ? '<button class="mid" data-gspawn="' + i + '">SPAWN</button>'
          : '<button class="mid" data-greturn="' + i + '">RETURN TO GARAGE</button>')
        + '<button class="mid" data-grepair="' + i + '"' + (cond >= 100 ? ' disabled' : '') + '>REPAIR ' + fmt$(Math.round((100 - cond) * 5)) + '</button>'
        + '<button class="mid" data-grefuel="' + i + '"' + (fuel >= 100 ? ' disabled' : '') + '>REFUEL ' + fmt$(Math.round((100 - fuel) * 1.5)) + '</button>'
        + '<button class="mid" data-gsell="' + i + '">SELL TO SHOP ' + fmt$(Math.round(catalogPrice(e.type) * 0.6)) + '</button>'
        + '<button class="mid" data-gmarket="' + i + '">CREATE AD</button>'
        + '</div></div>';
    });
    h += '</div>';
  }
  body.innerHTML = h;
  for (const btn of body.querySelectorAll('[data-gspawn]')) btn.onclick = () => { spawnFromGarage(+btn.getAttribute('data-gspawn')); renderGarage(); };
  for (const btn of body.querySelectorAll('[data-greturn]')) btn.onclick = () => { returnToGarage(+btn.getAttribute('data-greturn')); renderGarage(); };
  for (const btn of body.querySelectorAll('[data-grepair]')) btn.onclick = () => { garageRepair(+btn.getAttribute('data-grepair')); renderGarage(); };
  for (const btn of body.querySelectorAll('[data-grefuel]')) btn.onclick = () => { garageRefuel(+btn.getAttribute('data-grefuel')); renderGarage(); };
  for (const btn of body.querySelectorAll('[data-gsell]')) btn.onclick = () => { if (sellCarToShop(+btn.getAttribute('data-gsell'))) renderGarage(); };
  for (const btn of body.querySelectorAll('[data-gmarket]')) btn.onclick = () => { if (listCarOnMarket(+btn.getAttribute('data-gmarket'))) renderGarage(); };
}
function garageRepair(idx) {
  const e = player.garage[idx];
  if (!e) return;
  const cond = e.cond === undefined ? 100 : e.cond;
  const missing = Math.round(100 - cond);
  if (missing <= 0) { toast('Condition is perfect'); return; }
  const cost = missing * 5;
  if (player.wallet < cost) { toast('Not enough money \u2014 need ' + fmt$(cost)); beep(180, 0.2, 'square', 0.05); return; }
  player.wallet -= cost;
  e.cond = 100;
  sfx.cash();
  toast('\u{1F527} Repaired for ' + fmt$(cost));
  saveGame();
}
function garageRefuel(idx) {
  const e = player.garage[idx];
  if (!e) return;
  const fuel = e.fuel === undefined ? 100 : e.fuel;
  const missing = Math.round(100 - fuel);
  if (missing <= 0) { toast('Tank is full'); return; }
  const cost = missing * 1.5;
  if (player.wallet < cost) { toast('Not enough money \u2014 need ' + fmt$(cost)); beep(180, 0.2, 'square', 0.05); return; }
  player.wallet -= cost;
  e.fuel = 100;
  e.fuelWarn = false;
  sfx.cash();
  toast('\u26FD Refueled for ' + fmt$(cost));
  saveGame();
}
function updateSpawnBtn() {
  const b = $('btnSpawnAt');
  if (b) b.textContent = player.spawnAt === 'home' ? 'SPAWN AT: HOME' : 'SPAWN AT: STATION';
}

function renderMarket() {
  const list = marketListings();
  const other = list.filter(l => l.seller !== player.nickname);
  const mine = list.filter(l => l.seller === player.nickname);
  let h = '';
  if (!list.length) h += '<div class="estinfo">No ads yet. Sell your car or house from the GARAGE / home menu to create an ad visible in whole Latvia.</div>';
  if (other.length) {
    h += '<div class="estinfo">AVAILABLE ADS (whole Latvia)</div><div class="cargrid">';
    for (const l of other) {
      h += '<div class="carcard"><b>' + (l.kind === 'car' ? '\u{1F697} ' : '\u{1F3E0} ') + (l.name || l.type) + '</b>'
        + '<span class="where ing">SELLER: ' + l.seller + '</span>'
        + '<div class="tunesum">Price: <b>' + fmt$(l.price) + '</b></div>'
        + '<div class="row"><button class="mid" data-mbuy="' + l.id + '">BUY</button></div></div>';
    }
    h += '</div>';
  }
  if (mine.length) {
    h += '<div class="estinfo">YOUR ADS</div><div class="cargrid">';
    for (const l of mine) {
      h += '<div class="carcard"><b>' + (l.kind === 'car' ? '\u{1F697} ' : '\u{1F3E0} ') + (l.name || l.type) + '</b>'
        + '<span class="where">PRICE: ' + fmt$(l.price) + '</span>'
        + '<div class="row"><button class="mid danger" data-mcancel="' + l.id + '">CANCEL AD</button></div></div>';
    }
    h += '</div>';
  }
  const ml = $('marketList');
  ml.innerHTML = h;
  for (const btn of ml.querySelectorAll('[data-mbuy]')) btn.onclick = () => { if (buyMarketListing(btn.getAttribute('data-mbuy'))) renderMarket(); };
  for (const btn of ml.querySelectorAll('[data-mcancel]')) btn.onclick = () => { if (cancelMarketListing(btn.getAttribute('data-mcancel'))) renderMarket(); };
}
let selGroupColor = GROUP_COLORS[0];
function renderGroup() {
  const body = $('groupBody');
  if (!body) return;
  if (player.group) {
    let h = '<div class="estinfo owned">GROUP: <b style="color:' + player.group.color + '">' + player.group.name + '</b></div>';
    h += '<div class="estinfo">Members: ' + (1 + player.groupBots.length) + ' / 4 (you + ' + player.groupBots.length + ' friends)</div>';
    if (player.groupBots.length) h += '<div class="estinfo">' + player.groupBots.map(b => '\u{1F465} ' + b).join('<br>') + '</div>';
    h += '<div class="estinfo">Group members fight beside you in territory captures. Territories pay income every hour.</div>';
    h += '<div class="row">' + (player.groupBots.length < 3 ? '<button id="groupInvite" class="mid">INVITE FRIEND (' + fmt$(500) + ')</button>' : '')
      + '<button id="groupLeave" class="mid danger">LEAVE GROUP</button></div>';
    body.innerHTML = h;
    const inv = $('groupInvite');
    if (inv) inv.onclick = () => { inviteGroupBot(); renderGroup(); };
    $('groupLeave').onclick = () => { leaveGroup(); renderGroup(); };
  } else {
    let h = '<div class="estinfo">Create your group (costs ' + fmt$(1000) + '): pick a color and a name.</div>';
    h += '<div class="swatches">' + GROUP_COLORS.map(c => '<div class="swatch' + (c === selGroupColor ? ' sel' : '') + '" data-gcol="' + c + '" style="background:' + c + '"></div>').join('') + '</div>';
    h += '<input id="inGroupName" maxlength="18" placeholder="Group name">';
    h += '<div class="row"><button id="groupCreate" class="mid">CREATE GROUP (' + fmt$(1000) + ')</button></div>';
    body.innerHTML = h;
    for (const sw of body.querySelectorAll('[data-gcol]')) sw.onclick = () => { selGroupColor = sw.getAttribute('data-gcol'); renderGroup(); };
    $('groupCreate').onclick = () => { if (createGroup($('inGroupName').value, selGroupColor)) renderGroup(); };
  }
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
  player.estates = Array.isArray(save.estates) ? save.estates : [];
  player.spawnAt = (save.spawnAt === 'home' && player.estates.length > 0) ? 'home' : 'station';
  player.group = (save.group && save.group.name) ? { name: String(save.group.name).slice(0, 18), color: save.group.color || GROUP_COLORS[0] } : null;
  player.groupBots = Array.isArray(save.groupBots) ? save.groupBots.slice(0, 3) : [];
  if (Array.isArray(save.terr)) {
    for (let i = 0; i < TERRITORIES.length && i < save.terr.length; i++) {
      const o = save.terr[i];
      TERRITORIES[i].owner = (o === 'player' || o === null || (typeof o === 'number' && o >= 0 && o < GANGS.length)) ? o : null;
    }
  }
  player.garage = Array.isArray(save.garage) ? save.garage : [];
  for (let i = 0; i < player.garage.length; i++) {
    const e = player.garage[i];
    if (!e || !e.type) continue;
    if (e.where === undefined) e.where = 'map';
    if (e.fuel === undefined) e.fuel = 100;
    if (e.cond === undefined) e.cond = 100;
    if (e.where === 'garage') continue;
    if (e.pos) spawnOwnedCarNearPos(i, e.pos);
    else spawnOwnedCar(i, { x: 2070, y: 1000 });
  }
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
    biz: bizState, garage: player.garage, estates: player.estates, spawnAt: player.spawnAt, playtime: Math.round(elapsed),
    group: player.group, groupBots: player.groupBots, terr: TERRITORIES.map(t => t.owner),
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
genCarPlaces();
genEstates();
genJobCenter();
genTerritories();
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
    if (!menuOpen) { if (typeof editorActive !== 'undefined' && editorActive && typeof updateEditor === 'function') updateEditor(dt); else update(dt); }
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
