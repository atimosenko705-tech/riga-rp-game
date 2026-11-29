/* ============================================================
   RIGA RP — part 2: combat, driving, economy, wars, missions
   ============================================================ */
'use strict';

/* ================= combat ================= */
function crime(stars, why) {
  player.wanted = Math.min(5, player.wanted + stars);
  lastCrime = elapsed;
  if (why) addLog('Wanted level up! ' + why, '#ff6b6b');
}
function damagePlayer(dmg, why) {
  if (player.dead) return;
  lastDamage = elapsed;
  if (player.ap > 0) {
    const absorbed = Math.min(player.ap, dmg * 0.7);
    player.ap -= absorbed; dmg -= absorbed;
  }
  player.hp -= dmg;
  if (why) addLog(why, '#ff6b6b');
  if (player.hp <= 0) diePlayer();
}
function diePlayer() {
  player.dead = true;
  const loss = Math.round(player.wallet * 0.1);
  player.wallet -= loss;
  addLog('You died. Hospital bill: ' + fmt$(loss), '#ff6b6b');
  const st = stations.hospital[0];
  if (player.car) {
    const dc = player.car;
    dc.driver = 'parked'; dc.speed = 0;
    autoReturnToGarage(dc);
    player.car = null;
    $('btnCar').textContent = '🚗'; $('btnRun').textContent = 'RUN'; $('btnHorn').classList.add('hidden');
  }
  if (player.tram) { player.tram.driver = 'ai'; player.tram.speed = 50; player.tram.stopT = 0; player.tram = null; }
  setTimeout(() => {
    const home = homeSpawnPoint();
    if (home) { player.x = home.x; player.y = home.y; }
    else if (st) { player.x = st.spawn.x + 30; player.y = st.spawn.y + 80; }
    else { player.x = SPAWN.x; player.y = SPAWN.y; }
    player.hp = player.maxHp; player.ap = 0; player.wanted = 0; player.dead = false;
    if (war) failWar(war.mode === 'gangAttack' ? '' : 'You died — attack failed.');
    if (twar) failTerrWar(twar.defense ? '' : 'You died — capture failed.');
  }, 1800);
}
function arrestPlayer() {
  const fine = Math.min(player.wallet, 300 + 250 * player.wanted);
  player.wallet -= fine;
  arrests++;
  addLog('ARRESTED! Fine: ' + fmt$(fine), '#ff6b6b');
  toast('🚔 BUSTED! Fine ' + fmt$(fine));
  beep(200, 0.5, 'sawtooth', 0.08, -100);
  const st = stations.police[0];
  if (player.car) {
    const dc = player.car;
    dc.driver = 'parked'; dc.speed = 0;
    autoReturnToGarage(dc);
    player.car = null;
    $('btnCar').textContent = '🚗'; $('btnRun').textContent = 'RUN'; $('btnHorn').classList.add('hidden');
  }
  if (player.tram) { player.tram.driver = 'ai'; player.tram.speed = 50; player.tram.stopT = 0; player.tram = null; }
  const home = homeSpawnPoint();
  if (home) { player.x = home.x; player.y = home.y; }
  else if (st) { player.x = st.spawn.x + 30; player.y = st.spawn.y + 70; }
  player.wanted = 0; player.hp = player.maxHp;
  if (war && war.mode === 'playerAttack') failWar('Arrested — attack failed.');
}

function doAttack() {
  if (player.attackCd > 0 || player.dead || state !== 'play') return;
  if (player.car || player.tram) return;
  player.attackCd = 0.34;
  let best = null, bd = 52;
  for (const p of peds) { const d = dist(p.x, p.y, player.x, player.y); if (d < bd) { bd = d; best = { kind: 'ped', e: p }; } }
  for (const c of cops) { const d = dist(c.x, c.y, player.x, player.y); if (d < bd + 8) { bd = d; best = { kind: 'cop', e: c }; } }
  for (const g of gangsters) { const d = dist(g.x, g.y, player.x, player.y); if (d < bd + 8) { bd = d; best = { kind: 'gang', e: g }; } }
  if (best && bd < 50) {
    const dmg = 12 + player.str * 2.5;
    sfx.punch();
    if (best.kind === 'ped') {
      best.e.hp -= dmg;
      scarePeds(player.x, player.y, 150);
      if (best.e.hp <= 0) { killPed(best.e); crime(1, 'Assault witnessed!'); }
    } else if (best.kind === 'cop') {
      best.e.hp = (best.e.hp === undefined ? 80 : best.e.hp) - dmg;
      crime(2, 'Assaulting a police officer!');
    } else {
      best.e.hp -= dmg;
      if (best.e.hp <= 0) removeGangster(best.e);
    }
  } else {
    sfx.shot();
    scarePeds(player.x, player.y, 260);
    const a = player.angle;
    bullets.push({ x: player.x + Math.cos(a) * 14, y: player.y + Math.sin(a) * 14, vx: Math.cos(a) * 640, vy: Math.sin(a) * 640, life: 0.62, owner: 'player', dmg: 30 });
  }
}
function killPed(p) {
  const i = peds.indexOf(p);
  if (i >= 0) peds.splice(i, 1);
  kills++;
  addXp(5);
  setTimeout(() => { if (peds.length < 70 && state === 'play') spawnPed(); }, 8000);
}
function removeGangster(g) {
  const i = gangsters.indexOf(g);
  if (i >= 0) gangsters.splice(i, 1);
  addXp(15);
  if (war && gangsters.length === 0) resolveWar(true);
}

function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.life -= dt;
    const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
    let dead = b.life <= 0 || pointInBuilding(nx, ny) || nx < 0 || ny < 0 || nx > W || ny > H;
    if (!dead) {
      if (b.owner === 'player') {
        for (const p of peds) {
          if (dist(p.x, p.y, nx, ny) < 12) {
            p.hp -= b.dmg; dead = true;
            if (p.hp <= 0) { killPed(p); crime(1, 'Murder witnessed!'); }
            break;
          }
        }
        if (!dead) for (const g of gangsters) {
          if (dist(g.x, g.y, nx, ny) < 13) { g.hp -= b.dmg; dead = true; if (g.hp <= 0) removeGangster(g); break; }
        }
      } else if (b.owner === 'ally') {
        for (const g of gangsters) {
          if (dist(g.x, g.y, nx, ny) < 13) { g.hp -= b.dmg; dead = true; if (g.hp <= 0) removeGangster(g); break; }
        }
      } else if (b.owner === 'gang') {
        for (const a of allies) {
          if (dist(a.x, a.y, nx, ny) < 13) {
            a.hp -= b.dmg; dead = true;
            if (a.hp <= 0) { const ai = allies.indexOf(a); if (ai >= 0) allies.splice(ai, 1); }
            break;
          }
        }
        if (!dead && !player.dead && dist(player.x, player.y, nx, ny) < 13) { damagePlayer(b.dmg, 'Shot by a gangster!'); dead = true; }
      } else if (!player.dead && dist(player.x, player.y, nx, ny) < 13) {
        damagePlayer(b.dmg, 'Shot by police!');
        dead = true;
      }
    }
    if (dead) bullets.splice(i, 1);
    else { b.x = nx; b.y = ny; }
  }
}

/* ================= car shop + tuning (Step 4b) ================= */
function autoReturnToGarage(v) {
  if (!v || v.gid === undefined) return false;
  const e = player.garage[v.gid];
  if (!e || carsInGarage() >= garageCapacity()) return false;
  e.pos = { x: Math.round(v.x), y: Math.round(v.y) };
  e.where = 'garage';
  const vi = vehicles.indexOf(v);
  if (vi >= 0) vehicles.splice(vi, 1);
  return true;
}
function homeSpawnPoint() {
  if (player.spawnAt !== 'home') return null;
  const h = ownedEstates()[0];
  return h ? { x: h.door.x, y: h.door.y + 16 } : null;
}

/* ================= real estate (Step 5) ================= */
function nearEstateSpot() {
  for (const sp of ESTATE_SPOTS) {
    if (sp.door && dist(player.x, player.y, sp.door.x, sp.door.y) < 110) return sp;
  }
  return null;
}
function buyEstate(id) {
  if (state !== 'play') return false;
  const sp = ESTATE_SPOTS.find(s => s.id === id);
  if (!sp) return false;
  if (player.estates.includes(id)) { toast('You already own this property'); return false; }
  if (player.wallet < sp.price) { toast('Not enough money \u2014 need ' + fmt$(sp.price)); beep(180, 0.2, 'square', 0.05); return false; }
  player.wallet -= sp.price;
  player.estates.push(id);
  addLog('Bought ' + sp.name + ' for \u20ac' + sp.price + ' \u2014 garage slots: ' + sp.slots, '#2ecc71');
  toast('🏠 ' + sp.name + ' is yours!');
  sfx.cash();
  if (typeof chatSysMsg === 'function') chatSysMsg((player.nickname || 'Someone') + ' \u043a\u0443\u043f\u0438\u043b ' + sp.name);
  saveGame();
  return true;
}
function sellEstate(id) {
  const i = player.estates.indexOf(id);
  if (i < 0) return false;
  const sp = ESTATE_SPOTS.find(s => s.id === id);
  const refund = Math.round(sp.price * 0.6);
  player.estates.splice(i, 1);
  player.wallet += refund;
  for (const e of player.garage) {
    if (e && e.where === 'garage') { e.where = 'map'; e.pos = { x: Math.round(sp.door.x), y: Math.round(sp.door.y + 10) }; }
  }
  if (player.spawnAt === 'home' && ownedEstates().length === 0) player.spawnAt = 'station';
  addLog('Sold ' + sp.name + ' for ' + fmt$(refund) + ' (60% refund).', '#f1c40f');
  toast('🏠 Sold \u2014 +' + fmt$(refund));
  sfx.cash();
  saveGame();
  return true;
}
function enterHouse(sp) {
  if (!sp || !player.estates.includes(sp.id)) return false;
  player.hp = player.maxHp;
  addLog('You rest at home \u2014 health restored.', '#2ecc71');
  toast('🏠 Health restored');
  sfx.cash();
  return true;
}
function setSpawnAt(mode) {
  if (mode !== 'home' && mode !== 'station') return false;
  if (mode === 'home' && ownedEstates().length === 0) { toast('Buy a home first'); return false; }
  player.spawnAt = mode;
  addLog(mode === 'home' ? 'Spawn point set: HOME' : 'Spawn point set: RIGA CENTRAL STATION', '#7ef9ff');
  saveGame();
  return true;
}

function nearShopSpot() {
  for (const sp of CAR_SHOPS) {
    if (sp.zone && dist(player.x, player.y, sp.zone.x, sp.zone.y) < 110) return sp;
  }
  return null;
}
function inTuningZone(x, y) {
  for (const sp of TUNING_SPOTS) {
    if (sp.zone && dist(x, y, sp.zone.x, sp.zone.y) < 110) return sp;
  }
  return null;
}
function spawnOwnedCarAt(idx, spot) {
  if (!spot || !spot.garage || !player.garage[idx]) return null;
  const g = spot.garage;
  for (let i = 0; i < g.n; i++) {
    const x = g.x + i * g.step, y = g.y;
    if (pointInBuilding(x, y) || riverBlocked(x, y)) continue;
    let occupied = false;
    for (const v of vehicles) if (dist(v.x, v.y, x, y) < 70) { occupied = true; break; }
    if (occupied) continue;
    const v = makeVehicle(player.garage[idx].type, x, y, 0, 'parked');
    v.gid = idx; v.tune = player.garage[idx].tune; v.owner = player.nickname;
    player.garage[idx].where = 'map';
    return v;
  }
  return null;
}
function spawnOwnedCar(idx, near) {
  let base = null, bd = 1e9;
  for (const sp of CAR_SHOPS) {
    if (!sp.garage) continue;
    const d = dist(near.x, near.y, sp.x, sp.y);
    if (d < bd) { bd = d; base = sp; }
  }
  return base ? spawnOwnedCarAt(idx, base) : null;
}
function spawnOwnedCarNearPos(idx, pos) {
  const e = player.garage[idx];
  if (!e || !pos) return null;
  let base = null, bd = 1e9;
  for (const sp of ESTATE_SPOTS.concat(CAR_SHOPS)) {
    if (!sp.garage) continue;
    const d = dist(pos.x, pos.y, sp.x, sp.y);
    if (d < bd) { bd = d; base = sp; }
  }
  if (base && bd < 500) return spawnOwnedCarAt(idx, base);
  const tryAt = (x, y) => {
    if (x < 30 || y < 30 || x > W - 30 || y > H - 30) return null;
    if (pointInBuilding(x, y) || riverBlocked(x, y)) return null;
    for (const v of vehicles) if (dist(v.x, v.y, x, y) < 40) return null;
    const v = makeVehicle(e.type, x, y, 0, 'parked');
    v.gid = idx; v.tune = e.tune; v.owner = player.nickname;
    e.where = 'map';
    return v;
  };
  let v = tryAt(pos.x, pos.y);
  if (v) return v;
  for (let r = 30; r < 420; r += 30) {
    for (let a = 0; a < TAU; a += TAU / 8) {
      v = tryAt(pos.x + Math.cos(a) * r, pos.y + Math.sin(a) * r);
      if (v) return v;
    }
  }
  return null;
}
function spawnFromGarage(idx) {
  const e = player.garage[idx];
  if (!e) return null;
  if (e.where !== 'garage') { toast('This car is already on the map \u2014 follow the minimap marker'); return null; }
  const home = ownedEstates()[0];
  if (!home) return null;
  const v = spawnOwnedCarAt(idx, home);
  if (v) { addLog('Car spawned near ' + home.name, '#2ecc71'); saveGame(); }
  return v;
}
function returnToGarage(idx) {
  const e = player.garage[idx];
  if (!e) return false;
  if (e.where === 'garage') return true;
  if (carsInGarage() >= garageCapacity()) { toast('Garage is full \u2014 buy a bigger property'); return false; }
  const vi = vehicles.findIndex(v => v.gid === idx);
  if (vi >= 0) {
    const v = vehicles[vi];
    if (player.car === v) { toast('Exit the car first'); return false; }
    e.pos = { x: Math.round(v.x), y: Math.round(v.y) };
    vehicles.splice(vi, 1);
  }
  e.where = 'garage';
  addLog('Car returned to garage.', '#2ecc71');
  saveGame();
  return true;
}
function buyCar(catId) {
  if (state !== 'play') return null;
  const c = CAR_CATALOG.find(k => k.id === catId);
  if (!c) return null;
  if (player.wallet < c.price) { toast('Not enough money \u2014 need ' + fmt$(c.price)); beep(180, 0.2, 'square', 0.05); return null; }
  player.wallet -= c.price;
  const entry = { type: c.type, tune: defaultTune(), fuel: 100, cond: 100, where: 'garage', pos: null };
  player.garage.push(entry);
  const idx = player.garage.length - 1;
  let v = null;
  if (carsInGarage() > garageCapacity()) {
    entry.where = 'map';
    v = spawnOwnedCar(idx, { x: player.x, y: player.y });
  }
  addLog('Bought ' + c.name + ' for \u20ac' + c.price + (entry.where === 'garage' ? ' \u2014 stored in your garage' : ' \u2014 no garage space, delivered to the street'), '#2ecc71');
  toast('\ud83d\ude97 ' + c.name + ' is yours!');
  sfx.cash();
  saveGame();
  return v;
}
let tuning = null;
let tuneExitCd = 0;
function openTuningSession() {
  const v = player.car;
  if (!v || v.gid === undefined || !player.garage[v.gid]) return;
  tuning = { v, orig: JSON.parse(JSON.stringify(v.tune || defaultTune())), cost: 0 };
  v.tune = JSON.parse(JSON.stringify(tuning.orig));
  openPanel('tunePanel');
  if (typeof renderTuning === 'function') renderTuning();
  addLog('Tuning Salon \u2014 press SAVE TUNING to pay, EXIT to cancel.', '#b967ff');
}
function tuneSet(key, val) {
  if (!tuning) return;
  tuning.v.tune[key] = val;
  recomputeTuneCost();
  if (typeof renderTuning === 'function') renderTuning();
}
function recomputeTuneCost() {
  if (!tuning) return;
  const t = tuning.v.tune, o = tuning.orig;
  let c = 0;
  if (t.paintColor !== o.paintColor || t.paintFinish !== o.paintFinish) c += TUNING.paint.price;
  if (t.roofColor !== o.roofColor) c += TUNING.roof.price;
  if (t.wheels !== o.wheels) c += TUNING.wheels[t.wheels] || 0;
  if (t.spoiler !== o.spoiler) c += TUNING.spoiler[t.spoiler] || 0;
  if (t.bumper !== o.bumper) c += TUNING.bumper[t.bumper] || 0;
  if (t.neonColor !== o.neonColor) c += TUNING.neon[t.neonColor ? 'on' : 'off'];
  if (t.tint !== o.tint) c += TUNING.tint[t.tint] || 0;
  if (t.exhaust !== o.exhaust) c += TUNING.exhaust[t.exhaust] || 0;
  if (t.suspension !== o.suspension) c += TUNING.suspension[t.suspension] || 0;
  if (t.vinyl !== o.vinyl) c += TUNING.vinyl[t.vinyl] || 0;
  if (t.vinylData !== o.vinylData) c += TUNING.vinylUpload;
  tuning.cost = c;
}
function saveTuning() {
  if (!tuning) return;
  recomputeTuneCost();
  if (tuning.cost > player.wallet) { toast('Not enough money \u2014 need ' + fmt$(tuning.cost)); beep(180, 0.2, 'square', 0.05); return; }
  player.wallet -= tuning.cost;
  const se = player.garage[tuning.v.gid];
  if (se) se.tune = JSON.parse(JSON.stringify(tuning.v.tune));
  addLog('Tuning saved \u2014 paid ' + fmt$(tuning.cost), '#2ecc71');
  toast('\ud83d\udd27 Tuning saved!');
  sfx.cash();
  tuning = null;
  tuneExitCd = 4;
  saveGame();
  closeAllPanels();
}
function cancelTuning() {
  if (!tuning) return;
  tuning.v.tune = tuning.orig;
  const ce = player.garage[tuning.v.gid];
  if (ce) ce.tune = tuning.orig;
  tuning = null;
  tuneExitCd = 4;
  closeAllPanels();
}

/* ================= enter/exit + driving ================= */
function tryEnterExit() {
  if (state !== 'play' || player.dead || menuOpen) return;
  if (player.tram) {
    const tm = player.tram;
    const h = tm.wagons[0];
    const ex = h.x - Math.sin(h.ang) * (TRAM_CFG.width / 2 + 18);
    const ey = h.y + Math.cos(h.ang) * (TRAM_CFG.width / 2 + 18);
    if (!pointInBuilding(ex, ey) && !riverBlocked(ex, ey)) { player.x = ex; player.y = ey; }
    else { player.x = h.x + Math.sin(h.ang) * (TRAM_CFG.width / 2 + 18); player.y = h.y - Math.cos(h.ang) * (TRAM_CFG.width / 2 + 18); }
    tm.driver = 'ai'; tm.speed = 40; tm.stopT = 0;
    player.tram = null;
    $('btnCar').textContent = '🚗'; $('btnHorn').classList.add('hidden'); $('btnRun').textContent = 'RUN';
    addLog('Left the tram.', '#7ef9ff');
    return;
  }
  if (player.car) {
    if (tuneExitCd <= 0 && inTuningZone(player.car.x, player.car.y)) {
      if (player.car.gid !== undefined && player.garage[player.car.gid]) {
        openTuningSession();
      } else {
        toast('Only YOUR owned car can be tuned here');
      }
      return;
    }
    const v = player.car;
    const ex = v.x - Math.sin(v.angle) * (v.w / 2 + 16), ey = v.y + Math.cos(v.angle) * (v.w / 2 + 16);
    if (!pointInBuilding(ex, ey) && !riverBlocked(ex, ey)) { player.x = ex; player.y = ey; }
    else { player.x = v.x; player.y = v.y - v.l / 2 - 20; }
    v.driver = 'parked'; v.speed = 0; player.car = null;
    if (autoReturnToGarage(v)) addLog('Car returned to your garage.', '#2ecc71');
    $('btnCar').textContent = '🚗'; $('btnHorn').classList.add('hidden'); $('btnRun').textContent = 'RUN';
    return;
  }
  let best = null, bd = 1e9;
  for (const v of vehicles) {
    const d = dist(player.x, player.y, v.x, v.y) - v.l / 2;
    if (d < 34 && d < bd) { bd = d; best = v; }
  }
  let bt = null, btd = 1e9;
  for (const tm of trams) {
    for (const wg of tm.wagons) {
      const d = dist(player.x, player.y, wg.x, wg.y) - TRAM_CFG.width / 2;
      if (d < 34 && d < btd) { btd = d; bt = tm; }
    }
  }
  if (bt && (btd < bd || !best)) {
    bt.driver = 'player'; bt.speed = 0; player.tram = bt;
    $('btnCar').textContent = '🚪'; $('btnHorn').classList.add('hidden'); $('btnRun').textContent = 'BRK';
    addLog('Entered Tram ' + TRAM_ROUTES[bt.route].num + ' \u2014 W drive, S stop', '#7ef9ff');
    return;
  }
  if (!best && !bt) {
    const shop = nearShopSpot();
    if (shop) {
      openPanel('carPanel');
      if (typeof renderCarShop === 'function') renderCarShop();
      return;
    }
    const es = nearEstateSpot();
    if (es) {
      openPanel('estatePanel');
      if (typeof renderEstateMenu === 'function') renderEstateMenu(es);
      return;
    }
    const jc = nearJobCenter();
    if (jc) {
      openPanel('jobPanel');
      if (typeof renderJobs === 'function') renderJobs();
      return;
    }
  }
  if (best) {
    if (best.driver === 'ai') {
      peds.push({ x: best.x, y: best.y + 30, tx: best.x, ty: best.y + 30, speed: 50, hp: 40, fleeT: 4, angle: angTo(best.x, best.y, player.x, player.y), skin: '#e0ac69', cloth: '#555', injured: false, fare: false });
      crime(1, 'Carjacking!');
    } else if (best.driver === 'cop') {
      const i = cops.indexOf(best);
      if (i >= 0) cops.splice(i, 1);
      crime(2, 'Stealing a police car!');
    }
    best.driver = 'player';
    best.speed = 0;
    player.car = best;
    $('btnCar').textContent = '🚪'; $('btnHorn').classList.remove('hidden'); $('btnRun').textContent = 'BRK';
    addLog('Entered ' + best.type.toUpperCase(), '#7ef9ff');
  }
}
function nearJobCenter(r = 130) {
  if (!JOB_CENTER || !JOB_CENTER.zone) return null;
  return dist(player.x, player.y, JOB_CENTER.zone.x, JOB_CENTER.zone.y) <= r ? JOB_CENTER : null;
}
function honk() {
  if (!player.car) return;
  sfx.honk();
  scarePeds(player.x, player.y, 140);
}

function updatePlayer(dt) {
  if (player.dead) return;
  player.attackCd = Math.max(0, player.attackCd - dt);
  player.sprayCd = Math.max(0, player.sprayCd - dt);
  tuneExitCd = Math.max(0, tuneExitCd - dt);
  if (player.tram) {
    player.isMoving = false; player.walkTimer = 0;
    return;
  }
  const iz = getMoveInput();

  if (player.car) {
    const v = player.car;
    const t = VTYPES[v.type];
    const ge = (v.gid !== undefined && player.garage[v.gid]) ? player.garage[v.gid] : null;
    if (ge) {
      if (ge.where !== 'map') ge.where = 'map';
      if (ge.fuel === undefined) ge.fuel = 100;
      if (ge.cond === undefined) ge.cond = 100;
    }
    let throttle = 0;
    if (keys.KeyW || keys.ArrowUp) throttle = 1;
    else if (keys.KeyS || keys.ArrowDown) throttle = -1;
    else if (iz.active && Math.abs(iz.y) > 0.2) throttle = clamp(-iz.y * 1.5, -1, 1);
    let steer = 0;
    if (keys.KeyA || keys.ArrowLeft) steer -= 1;
    if (keys.KeyD || keys.ArrowRight) steer += 1;
    if (iz.active && Math.abs(iz.x) > 0.15) steer += iz.x;
    steer = clamp(steer, -1, 1);
    const braking = keys.Space || touchState.run;
    if (ge && ge.fuel <= 0 && throttle !== 0) {
      throttle = 0;
      if (!ge.fuelWarn) { ge.fuelWarn = true; toast('\u26FD Out of fuel! Open GARAGE in the pause menu to refuel'); beep(180, 0.3, 'square', 0.05); }
    }
    if (ge && ge.fuel > 1) ge.fuelWarn = false;
    const acc = t.acc * (0.8 + player.drv * 0.05);
    if (braking) v.speed *= Math.pow(0.02, dt);
    else if (throttle > 0) v.speed += acc * dt * throttle;
    else if (throttle < 0) v.speed += (v.speed > 0 ? -acc * 2.2 : acc * 0.7) * dt * (-throttle);
    v.speed *= Math.pow(0.5, dt);
    const condMul = ge ? 0.55 + 0.45 * (ge.cond === undefined ? 100 : ge.cond) / 100 : 1;
    const maxSp = t.ms * (0.75 + player.drv * 0.05) * condMul;
    v.speed = clamp(v.speed, -maxSp * 0.4, maxSp);
    const grip = clamp(Math.abs(v.speed) / 90, 0, 1);
    v.angle += steer * (2.4 - player.drv * 0.06) * dt * grip * (v.speed < 0 ? -1 : 1) * (braking ? 1.6 : 1);
    const nx = v.x + Math.cos(v.angle) * v.speed * dt;
    const ny = v.y + Math.sin(v.angle) * v.speed * dt;
    const ca = Math.cos(v.angle), sa = Math.sin(v.angle);
    const corners = [
      [nx + ca * v.l / 2, ny + sa * v.l / 2],
      [nx - ca * v.l / 2, ny - sa * v.l / 2],
      [nx - sa * v.w / 2, ny + ca * v.w / 2],
      [nx + sa * v.w / 2, ny - ca * v.w / 2],
    ];
    let blocked = false;
    for (const c of corners) { if (pointInBuilding(c[0], c[1]) || riverBlocked(c[0], c[1])) { blocked = true; break; } }
    if (blocked) {
      if (Math.abs(v.speed) > 140) {
        damagePlayer(Math.abs(v.speed) * 0.04, 'Crash!');
        if (ge) ge.cond = Math.max(0, ge.cond - Math.abs(v.speed) * 0.03);
      }
      v.speed *= -0.25;
      sfx.hit();
    } else { v.x = nx; v.y = ny; }
    v.x = clamp(v.x, 20, W - 20); v.y = clamp(v.y, 20, H - 20);
    player.x = v.x; player.y = v.y; player.angle = v.angle;
    if (ge) {
      ge.pos = { x: Math.round(v.x), y: Math.round(v.y) };
      if (throttle !== 0 && !braking) ge.fuel = Math.max(0, ge.fuel - dt * (0.25 + Math.abs(v.speed) * 0.0012));
    }

    if (t.fire && attackHeld) trySprayWater();
    if (Math.abs(v.speed) > 60) {
      for (let i = peds.length - 1; i >= 0; i--) {
        const p = peds[i];
        if (dist(p.x, p.y, v.x, v.y) < v.l / 2 + 8) {
          killPed(p); crime(1, 'Hit and run!');
          v.speed *= 0.85;
        }
      }
    }
  } else {
    let ix = iz.x, iy = iz.y;
    if (keys.KeyW || keys.ArrowUp) iy -= 1;
    if (keys.KeyS || keys.ArrowDown) iy += 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;
    const mag = Math.hypot(ix, iy);
    if (mag > 0.15) {
      ix /= mag; iy /= mag;
      const sprint = keys.ShiftLeft || keys.ShiftRight || touchState.run;
      const inWater = inRiver(player.x, player.y);
      const spd = (105 + player.spd * 8) * (sprint ? 1.65 : 1) * (inWater ? 0.35 : 1);
      const nx = player.x + ix * spd * dt, ny = player.y + iy * spd * dt;
      if (inWater || (!circleHitsBuilding(nx, player.y, 9) && !riverBlocked(nx, player.y))) player.x = nx;
      if (inWater || (!circleHitsBuilding(player.x, ny, 9) && !riverBlocked(player.x, ny))) player.y = ny;
      player.x = clamp(player.x, 16, W - 16); player.y = clamp(player.y, 16, H - 16);
      player.angle = Math.atan2(iy, ix);
      player.anim += dt * (sprint ? 12 : 7);
      player.isMoving = true;
      player.walkTimer = (player.walkTimer || 0) + dt;
      player.faceDir = Math.abs(iy) >= Math.abs(ix) ? (iy > 0 ? 'down' : 'up') : (ix > 0 ? 'right' : 'left');
    } else {
      player.isMoving = false;
      player.walkTimer = 0;
    }
  }

  if (attackHeld && !player.car) doAttack();

  if (player.wanted > 0 && elapsed - lastCrime > 55) {
    player.wanted--;
    lastCrime = elapsed;
    if (player.wanted === 0) addLog('You lost the cops. Wanted level clear.', '#2ecc71');
  }
  if (player.hp < player.maxHp && elapsed - lastDamage > 12 && !player.dead) {
    player.hp = Math.min(player.maxHp, player.hp + 1.5 * dt);
  }
}

function getMoveInput() {
  if (joyState.active) return { x: joyState.dx, y: joyState.dy, active: true };
  return { x: 0, y: 0, active: false };
}

function trySprayWater() {
  const f = fires.find(f => dist(player.x, player.y, f.x, f.y) < 150);
  if (!f) return;
  player.sprayCd = 0.08;
  const v = player.car;
  const a = v.angle;
  const wx = v.x + Math.cos(a) * (v.l / 2 + 26), wy = v.y + Math.sin(a) * (v.l / 2 + 26);
  for (let i = 0; i < 3; i++) {
    particles.push({ x: wx, y: wy, vx: Math.cos(a) * rand(180, 300) + rand(-40, 40), vy: Math.sin(a) * rand(180, 300) + rand(-40, 40), life: rand(0.3, 0.6), color: '#9ad0ff', r: rand(2, 4), kind: 'water' });
  }
  f.hp -= 48 * 0.08;
  f.byPlayer = true;
  if (f.hp <= 0) extinguishFire(f);
}

/* ================= fires ================= */
function spawnFire() {
  const cand = buildings.filter(b => !b.biz && b.w > 70 && b.h > 50);
  const b = pick(cand);
  if (!b) return;
  const f = { x: b.x + b.w / 2, y: b.y + b.h + 6, hp: 100, max: 100, byPlayer: false, t: 0 };
  fires.push(f);
  addLog('🔥 FIRE REPORTED in the city! Fire truck dispatched.', '#ff7f50');
  const st = stations.fire[0];
  if (st) makeVehicle('firetruck', st.spawn.x, st.spawn.y, 0, 'fire').target = f;
}
function extinguishFire(f) {
  const i = fires.indexOf(f);
  if (i < 0) return;
  fires.splice(i, 1);
  for (let k = 0; k < 10; k++) {
    particles.push({ x: f.x + rand(-16, 16), y: f.y + rand(-10, 10), vx: rand(-20, 20), vy: rand(-60, -20), life: rand(0.5, 1.2), color: '#777', r: rand(3, 7), kind: 'smoke' });
  }
  if (f.byPlayer) {
    player.wallet += 250;
    firesOut++;
    addXp(40);
    sfx.cash();
    floater(player.x, player.y - 20, '+$250 Fire Extinguished', '#ff7f50');
    addLog('🔥 Fire extinguished! +$250', '#ff7f50');
  } else {
    addLog('Firefighters put out the fire.', '#8892a6');
  }
}
function updateFires(dt) {
  fireTimer -= dt;
  if (fireTimer <= 0) {
    fireTimer = rand(70, 130);
    if (fires.length < 2) spawnFire();
  }
  for (const f of fires.slice()) {
    f.t += dt;
    if (Math.random() < dt * 8) {
      particles.push({ x: f.x + rand(-14, 14), y: f.y + rand(-8, 8), vx: rand(-15, 15), vy: rand(-70, -30), life: rand(0.4, 0.9), color: pick(['#ff6b35', '#f7b733', '#e84118']), r: rand(3, 6), kind: 'fire' });
    }
    const truck = vehicles.find(v => v.driver === 'fire' && v.target === f && dist(v.x, v.y, f.x, f.y) < 120);
    if (truck) {
      f.hp -= 22 * dt;
      if (Math.random() < dt * 6) {
        particles.push({ x: truck.x + rand(-10, 10), y: truck.y - 20, vx: rand(-30, 30), vy: rand(-120, -60), life: 0.5, color: '#9ad0ff', r: rand(2, 4), kind: 'water' });
      }
      if (f.hp <= 0) extinguishFire(f);
    }
  }
  for (let i = vehicles.length - 1; i >= 0; i--) {
    const v = vehicles[i];
    if (v.driver !== 'fire' || !v.target) continue;
    if (!fires.includes(v.target)) { vehicles.splice(i, 1); continue; }
    const d = steerFree(v, v.target.x, v.target.y, dt, 220, 80);
    if (d < 85) v.speed = 0;
  }
}

/* ================= ambulance auto-heal ================= */
function updateAmbulance(dt) {
  if (!amb && player.hp < 35 && !player.dead && elapsed - lastDamage > 6 && !player.car && stations.hospital.length) {
    const st = stations.hospital[0];
    const v = makeVehicle('ambulance', st.spawn.x, st.spawn.y, 0, 'medic');
    amb = { car: v, phase: 'go', t: 0 };
    addLog('🚑 Ambulance is on the way to you!', '#7ef9ff');
  }
  if (!amb) return;
  const v = amb.car;
  if (!vehicles.includes(v)) { amb = null; return; }
  if (player.dead || (player.hp > 70 && amb.phase === 'go')) {
    vehicles.splice(vehicles.indexOf(v), 1);
    amb = null;
    return;
  }
  if (amb.phase === 'go') {
    const d = steerFree(v, player.x, player.y, dt, 260, 40);
    if (d < 55) { amb.phase = 'heal'; amb.t = 0; }
  } else {
    v.speed = 0;
    amb.t += dt;
    player.hp = Math.min(player.maxHp, player.hp + 22 * dt);
    if (Math.random() < dt * 3) {
      particles.push({ x: player.x + rand(-10, 10), y: player.y + rand(-14, 4), vx: 0, vy: -30, life: 0.6, color: '#2ecc71', r: 2.5, kind: 'heal' });
    }
    if (player.hp >= player.maxHp || amb.t > 6) {
      toast('🚑 Healed by paramedics!');
      vehicles.splice(vehicles.indexOf(v), 1);
      amb = null;
    }
  }
}

/* ================= businesses: capture / rob / income / war ================= */
function nearbyBiz(r = 95) {
  let best = null, bd = r;
  for (const b of bizs) {
    const d = dist(player.x, player.y, b.x, b.y);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}
function playerOwnedBizs() { return bizs.filter(b => b.owner === 'player'); }
function playerIncomePerMin() {
  let sum = 0;
  for (const b of bizs) if (b.owner === 'player' && !b.stopped) sum += b.income;
  return Math.round(sum * (player.job === 'biz' ? 1.25 : 1));
}
function incomeTick() {
  const mul = player.job === 'biz' ? 1.25 : 1;
  const jb = JOB_BY_ID(player.job);
  if (jb && jb.salary > 0) {
    player.wallet += jb.salary;
    floater(player.x, player.y - 42, '+$' + jb.salary + ' ' + jb.name + ' Salary', '#2ecc71');
    sfx.cash();
  }
  for (const t of TERRITORIES) {
    if (t.owner !== 'player') continue;
    player.wallet += t.income;
    floater(t.x, t.y - 40, '+$' + t.income + ' ' + t.name + ' Income (hourly)', '#e67e22');
  }
  for (const b of bizs) {
    if (b.owner === null || b.stopped) continue;
    if (b.owner === 'player') {
      const amt = Math.round(b.income * mul);
      player.wallet += amt;
      floater(b.x, b.y - 34, '+$' + amt + ' Business Income', '#f1c40f');
      sfx.cash();
    }
    b.stored = Math.min(BIZ_STORE_CAP[b.type], b.stored + b.income * 0.6);
  }
}
function captureAction() {
  if (state !== 'play' || player.dead || menuOpen) return;
  const terr = nearbyTerritory(130);
  const b = nearbyBiz();
  if (terr && (!b || dist(player.x, player.y, terr.x, terr.y) < dist(player.x, player.y, b.x, b.y))) { captureTerritory(terr); return; }
  if (!b) { toast('Stand near a shop, bank or territory to capture it'); return; }
  if (war && war.biz === b) { toast('Battle already in progress here!'); return; }
  if (b.owner === 'player') { openBizMenu(b); return; }
  if (b.owner === null) {
    if (player.wallet < b.price) { toast('Not enough money! Need ' + fmt$(b.price)); return; }
    player.wallet -= b.price;
    b.owner = 'player'; b.stopped = false; b.robUntil = 0;
    addXp(80);
    sfx.cash();
    addLog('🏢 You captured ' + b.name + ' for ' + fmt$(b.price) + '!', '#2ecc71');
    toast('🏢 ' + b.name + ' is yours! Income +$' + b.income + '/min');
    floater(b.x, b.y - 34, 'CAPTURED!', '#2ecc71');
  } else {
    const cost = Math.round(b.price * 0.5);
    if (war) { toast('A battle is already happening elsewhere!'); return; }
    if (player.wallet < cost) { toast('Not enough money to attack! Need ' + fmt$(cost)); return; }
    player.wallet -= cost;
    startWar(b, b.owner, 'playerAttack');
  }
}
function robAction() {
  if (state !== 'play' || player.dead || menuOpen) return;
  const b = nearbyBiz();
  if (!b) { toast('Stand near a shop or bank to rob it'); return; }
  if (b.robUntil > elapsed) {
    const left = Math.ceil((b.robUntil - elapsed) / 60);
    toast('🚫 Robbed recently. Cooldown: ' + left + ' min (1 robbery per cycle).');
    return;
  }
  if (b.stored < 20) { toast('Nothing valuable inside — the till is empty.'); return; }
  let take = Math.round(b.stored);
  if (player.job === 'gangster') take = Math.round(take * 1.5);
  player.wallet += take;
  b.stored = 0;
  b.stopped = true;
  b.robUntil = elapsed + 600;
  robbed++;
  addXp(30);
  sfx.cash();
  crime(2, 'Robbery in progress!');
  addLog('💰 You robbed ' + b.name + ' for ' + fmt$(take) + '!', '#f1c40f');
  toast('💰 You robbed everything! No more % income from this business until you recapture it.');
  floater(b.x, b.y - 34, 'ROBBED +$' + take, '#f1c40f');
}

/* ================= territory capture + wars (Step 6) ================= */
let twar = null;
function nearbyTerritory(r = 130) {
  let best = null, bd = r;
  for (const t of TERRITORIES) {
    const d = dist(player.x, player.y, t.x, t.y);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}
function territoryCapturePrice(t) { return 800 + t.income * 3; }
function captureTerritory(t) {
  if (state !== 'play' || player.dead || menuOpen) return;
  if (twar) { toast('A territory battle is already happening!'); return; }
  if (t.owner === 'player') { toast(t.name + ' is already yours.'); return; }
  if (typeof t.owner === 'number' && war) { toast('A battle is already happening elsewhere!'); return; }
  const price = territoryCapturePrice(t);
  if (player.wallet < price) { toast('Not enough money! Need ' + fmt$(price)); return; }
  player.wallet -= price;
  startTerrWar(t, typeof t.owner === 'number' ? t.owner : randi(0, GANGS.length - 1), false);
}
function spawnAllies(t) {
  allies.length = 0;
  if (!player.group || !player.groupBots || !player.groupBots.length) return;
  for (let i = 0; i < player.groupBots.length; i++) {
    const a = rand(0, TAU);
    allies.push({
      x: t.x + Math.cos(a) * rand(40, 90), y: t.y + Math.sin(a) * rand(40, 90),
      hp: 90 + level() * 8, angle: 0, shootT: rand(0.6, 1.6),
      name: player.groupBots[i], color: player.group.color,
    });
  }
}
function spawnTerrAttackers(t, gangId) {
  for (let i = 0; i < 3 + Math.min(3, level()); i++) {
    const a = rand(0, TAU);
    gangsters.push({
      x: t.x + Math.cos(a) * rand(40, 110), y: t.y + Math.sin(a) * rand(40, 110),
      hp: 85 + level() * 6, angle: 0, shootT: rand(0.5, 1.5),
      home: { x: t.x, y: t.y }, color: GANGS[gangId].color, terr: true,
    });
  }
}
function startTerrWar(t, gangId, defense) {
  twar = { ter: t, prevOwner: t.owner, defense: !!defense, gang: gangId, t: defense ? 90 : 120 };
  spawnTerrAttackers(t, gangId);
  if (!defense) spawnAllies(t);
  if (defense) {
    showBanner('\u26a0 YOUR TERRITORY UNDER ATTACK! \u26a0<br>' + GANGS[gangId].name + ' is attacking ' + t.name + '. Defend it!');
    addLog('\u26a0 ' + GANGS[gangId].name + ' attacks your territory ' + t.name + '!', '#ff6b6b');
    beep(300, 0.4, 'sawtooth', 0.08, 200);
  } else {
    showBanner('\u2694 CAPTURING ' + t.name.toUpperCase() + ' \u2694<br>Defeat all ' + GANGS[gangId].name + ' defenders!');
    addLog('\u2694 You are capturing ' + t.name + ' from ' + GANGS[gangId].name + '.', '#ffd32a');
  }
}
function startTerrDefense(t, gangId) { startTerrWar(t, gangId, true); }
function failTerrWar(msg) {
  if (!twar) return;
  const t = twar.ter;
  if (twar.defense) {
    t.owner = twar.gang;
    addLog('\ud83d\udc80 You LOST territory ' + t.name + ' to ' + GANGS[twar.gang].name + '!', '#ff6b6b');
    toast('\ud83d\udc80 You lost ' + t.name + ' to ' + GANGS[twar.gang].name + '!');
  } else {
    t.owner = twar.prevOwner;
    addLog('\ud83d\udc80 Capture of ' + t.name + ' failed.', '#ff6b6b');
    toast('\ud83d\udc80 ' + (msg || 'Capture failed.'));
  }
  hideBanner();
  for (let i = gangsters.length - 1; i >= 0; i--) if (gangsters[i].terr) gangsters.splice(i, 1);
  allies.length = 0;
  twar = null;
}
function resolveTerrWar(playerWon) {
  if (!twar) return;
  const t = twar.ter;
  if (twar.defense) {
    if (playerWon) {
      const reward = 250 + Math.round(t.income * 0.8);
      player.wallet += reward;
      addXp(90);
      sfx.cash();
      addLog('\ud83d\udee1 Territory ' + t.name + ' defended! +' + fmt$(reward), '#2ecc71');
      toast('\ud83d\udee1 ' + t.name + ' defended! +' + fmt$(reward));
      floater(t.x, t.y - 40, 'DEFENDED +$' + reward, '#2ecc71');
    } else { failTerrWar(); return; }
  } else if (playerWon) {
    t.owner = 'player';
    addXp(130);
    sfx.cash();
    addLog('\u2694 You captured territory ' + t.name + ' from ' + GANGS[twar.gang].name + '! Income +$' + t.income + '/hour.', '#2ecc71');
    toast('\u2694 ' + t.name + ' captured! Income +$' + t.income + '/hour');
    floater(t.x, t.y - 40, 'TERRITORY CAPTURED!', '#2ecc71');
  }
  hideBanner();
  allies.length = 0;
  twar = null;
}
function updateTerrWar(dt) {
  if (!twar) return;
  twar.t -= dt;
  const t = twar.ter;
  const remaining = gangsters.filter(g => g.terr).length;
  if (remaining === 0) { resolveTerrWar(true); return; }
  if (twar.t <= 0) { resolveTerrWar(false); return; }
  if (twar.defense) {
    ui.bannerText.innerHTML = '\u26a0 <b>' + t.name + '</b> UNDER ATTACK by ' + GANGS[twar.gang].name + ' \u2014 ' + Math.ceil(twar.t) + 's \u2014 ' + remaining + ' attackers left!';
  } else {
    ui.bannerText.innerHTML = '\u2694 Capturing <b>' + t.name + '</b> \u2014 defeat all defenders! ' + remaining + ' left, ' + Math.ceil(twar.t) + 's';
  }
}
function updateAllies(dt) {
  for (const a of allies) {
    let best = null, bd = 260;
    for (const g of gangsters) {
      const d = dist(a.x, a.y, g.x, g.y);
      if (d < bd) { bd = d; best = g; }
    }
    if (best) {
      a.angle = Math.atan2(best.y - a.y, best.x - a.x);
      if (bd > 120) { a.x += Math.cos(a.angle) * 60 * dt; a.y += Math.sin(a.angle) * 60 * dt; }
      a.shootT -= dt;
      if (a.shootT <= 0) {
        a.shootT = rand(0.7, 1.4);
        bullets.push({ x: a.x, y: a.y, vx: Math.cos(a.angle) * 320, vy: Math.sin(a.angle) * 320, life: 0.9, dmg: 11, owner: 'ally' });
        beep(1400, 0.03, 'square', 0.015);
      }
    }
  }
}

/* ================= market / sell / transfer (Step 6) ================= */
function catalogPrice(type) {
  const c = CAR_CATALOG.find(k => k.type === type);
  return c ? c.price : 2000;
}
function sellCarToShop(gid) {
  const e = player.garage[gid];
  if (!e) return false;
  const price = Math.round(catalogPrice(e.type) * 0.6);
  player.garage[gid] = null;
  const vi = vehicles.findIndex(v => v.gid === gid);
  if (vi >= 0) vehicles.splice(vi, 1);
  player.wallet += price;
  sfx.cash();
  addLog('\ud83d\udcb0 Sold car to the shop for ' + fmt$(price) + '.', '#2ecc71');
  toast('Car sold to shop: +' + fmt$(price));
  return true;
}
function paySeller(nick, amount) {
  const us = loadUsers();
  if (!us || !us[nick] || !us[nick].save) return false;
  us[nick].save.wallet = (us[nick].save.wallet || 0) + amount;
  saveUsers(us);
  return true;
}
function listCarOnMarket(gid, price) {
  const e = player.garage[gid];
  if (!e) return null;
  const p = Math.max(100, Math.round(price || catalogPrice(e.type) * 0.8));
  const lid = 'c' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  const l = { id: lid, kind: 'car', type: e.type, tune: e.tune || null, price: p, seller: player.nickname, name: e.name || e.type };
  marketListings().push(l);
  marketSaveListings(marketListings());
  player.garage[gid] = null;
  const vi = vehicles.findIndex(v => v.gid === gid);
  if (vi >= 0) vehicles.splice(vi, 1);
  addLog('\ud83d\udce2 Ad created: sell ' + (e.name || e.type) + ' for ' + fmt$(p) + '.', '#f1c40f');
  toast('Car listed on market: ' + fmt$(p));
  if (typeof marketBroadcast === 'function') { try { marketBroadcast(l); } catch (err) {} }
  return l;
}
function listEstateOnMarket(id, price) {
  const sp = ESTATE_SPOTS.find(s => s.id === id);
  if (!sp || !player.estates.includes(id)) return null;
  const p = Math.max(500, Math.round(price || sp.price * 0.8));
  const lid = 'h' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  const l = { id: lid, kind: 'house', estate: id, name: sp.name, price: p, seller: player.nickname };
  marketListings().push(l);
  marketSaveListings(marketListings());
  player.estates.splice(player.estates.indexOf(id), 1);
  for (const e of player.garage) {
    if (e && e.where === 'garage') {
      e.where = 'map';
      if (sp.door) e.pos = { x: Math.round(sp.door.x), y: Math.round(sp.door.y) };
    }
  }
  addLog('\ud83c\udfe0 ' + sp.name + ' listed on market for ' + fmt$(p) + '.', '#f1c40f');
  toast('House listed on market: ' + fmt$(p));
  if (typeof marketBroadcast === 'function') { try { marketBroadcast(l); } catch (err) {} }
  return l;
}
function buyMarketListing(lid) {
  const l = marketListings().find(x => x.id === lid);
  if (!l) { toast('Ad no longer available.'); return false; }
  if (l.seller === player.nickname) { toast('This is your own ad \u2014 use Cancel.'); return false; }
  if (player.wallet < l.price) { toast('Not enough money! Need ' + fmt$(l.price)); return false; }
  if (l.kind === 'car') {
    const inGarage = carsInGarage() < garageCapacity();
    player.garage.push({ type: l.type, tune: l.tune || defaultTune(), fuel: 100, cond: 100, where: inGarage ? 'garage' : 'map', pos: inGarage ? null : { x: Math.round(player.x) + 40, y: Math.round(player.y) } });
    if (!inGarage) {
      const idx = player.garage.length - 1;
      spawnOwnedCar(idx, { x: player.x, y: player.y });
      toast('No garage slot \u2014 the car is parked next to you.');
    }
  } else {
    if (player.estates.includes(l.estate)) { toast('You already own this estate.'); return false; }
    player.estates.push(l.estate);
  }
  player.wallet -= l.price;
  paySeller(l.seller, l.price);
  marketListings().splice(marketListings().indexOf(l), 1);
  marketSaveListings(marketListings());
  sfx.cash();
  addLog('\ud83d\udcb0 Bought from market: ' + l.name + ' for ' + fmt$(l.price) + '.', '#2ecc71');
  toast('Purchased: ' + l.name + ' for ' + fmt$(l.price));
  if (typeof marketBroadcastRemoved === 'function') { try { marketBroadcastRemoved(l); } catch (err) {} }
  return true;
}
function cancelMarketListing(lid) {
  const l = marketListings().find(x => x.id === lid);
  if (!l || l.seller !== player.nickname) { toast('Not your ad.'); return false; }
  if (l.kind === 'car') {
    player.garage.push({ type: l.type, tune: l.tune || defaultTune(), fuel: 100, cond: 100, where: 'garage', pos: null });
  } else {
    player.estates.push(l.estate);
  }
  marketListings().splice(marketListings().indexOf(l), 1);
  marketSaveListings(marketListings());
  toast('Ad cancelled \u2014 item returned to you.');
  if (typeof marketBroadcastRemoved === 'function') { try { marketBroadcastRemoved(l); } catch (err) {} }
  return true;
}
function transferMoney(nick, amount) {
  amount = Math.floor(amount);
  if (!nick || nick === player.nickname) { toast('Invalid transfer.'); return false; }
  const us = loadUsers();
  if (!us || !us[nick]) { toast('No registered player with that nickname.'); return false; }
  if (!amount || amount <= 0 || player.wallet < amount) { toast('Invalid amount.'); return false; }
  player.wallet -= amount;
  us[nick].save.wallet = (us[nick].save.wallet || 0) + amount;
  saveUsers(us);
  addLog('\ud83d\udcb8 Sent ' + fmt$(amount) + ' to ' + nick + '.', '#2ecc71');
  toast('Sent ' + fmt$(amount) + ' to ' + nick + '.');
  return true;
}

/* ================= groups (Step 6) ================= */
const GROUP_COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#e67e22', '#1abc9c', '#ff6b9d'];
function createGroup(name, color) {
  if (player.group) { toast('You are already in a group: ' + player.group.name); return false; }
  name = (name || '').trim().slice(0, 18);
  if (!name) { toast('Enter a group name.'); return false; }
  if (player.wallet < 1000) { toast('Creating a group costs ' + fmt$(1000) + '.'); return false; }
  player.wallet -= 1000;
  player.group = { name, color: color || GROUP_COLORS[0] };
  player.groupBots = [];
  addLog('\ud83d\udc65 Group created: ' + name + '!', '#2ecc71');
  toast('Group created: ' + name);
  return true;
}
function leaveGroup() {
  if (!player.group) { toast('You are not in a group.'); return false; }
  addLog('\ud83d\udc65 You left group ' + player.group.name + '.', '#ff6b6b');
  player.group = null;
  player.groupBots = [];
  allies.length = 0;
  return true;
}
function inviteGroupBot() {
  if (!player.group) { toast('Create a group first.'); return false; }
  if (player.groupBots.length >= 3) { toast('Group is full (3 members).'); return false; }
  if (player.wallet < 500) { toast('Inviting a member costs ' + fmt$(500) + '.'); return false; }
  player.wallet -= 500;
  const used = new Set(player.groupBots);
  const pool = (typeof BOT_NAMES !== 'undefined' ? BOT_NAMES : []).filter(n => !used.has(n));
  const n = pool.length ? pick(pool) : 'Member ' + (player.groupBots.length + 1);
  player.groupBots.push(n);
  toast(n + ' joined ' + player.group.name + '!');
  return true;
}

function startWar(b, gangId, mode) {
  war = { biz: b, gang: gangId, mode, t: mode === 'gangAttack' ? 90 : 120 };
  const n = mode === 'gangAttack' ? 3 + Math.min(3, level()) : 4;
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU);
    gangsters.push({
      x: b.x + Math.cos(a) * rand(30, 70), y: b.y + Math.sin(a) * rand(30, 70),
      hp: 80 + level() * 6, angle: 0, shootT: rand(0.5, 1.5),
      home: { x: b.x, y: b.y }, color: GANGS[gangId].color,
    });
  }
  if (mode === 'gangAttack') {
    showBanner('⚠ YOUR BUSINESS UNDER ATTACK! ⚠<br>' + GANGS[gangId].name + ' is attacking ' + b.name + '. Get there and defend it!');
    addLog('⚠ ' + GANGS[gangId].name + ' attacks ' + b.name + '! Defend it!', '#ff6b6b');
    beep(300, 0.4, 'sawtooth', 0.08, 200);
  } else {
    showBanner('⚔ YOU ARE ATTACKING ' + b.name + ' ⚔<br>Defeat all ' + GANGS[gangId].name + ' guards to take it!');
    addLog('⚔ Attacking ' + b.name + ' owned by ' + GANGS[gangId].name, '#ffd32a');
  }
}
function failWar(msg) {
  if (!war) return;
  const b = war.biz;
  if (war.mode === 'gangAttack') {
    b.owner = war.gang; b.stopped = false;
    addLog('💀 ' + GANGS[war.gang].name + ' took ' + b.name + '!', '#ff6b6b');
    toast('💀 You LOST ' + b.name + ' to ' + GANGS[war.gang].name + '!');
  } else {
    addLog('💀 Attack on ' + b.name + ' failed.', '#ff6b6b');
    toast('💀 ' + (msg || 'Attack failed.'));
  }
  hideBanner();
  gangsters.length = 0;
  war = null;
}
function resolveWar(playerWon) {
  if (!war) return;
  const b = war.biz;
  if (war.mode === 'gangAttack') {
    if (playerWon) {
      const reward = 300 + level() * 60;
      player.wallet += reward;
      addXp(100);
      sfx.cash();
      addLog('🛡 Defended ' + b.name + '! Reward +' + fmt$(reward), '#2ecc71');
      toast('🛡 Business defended! +' + fmt$(reward));
      floater(b.x, b.y - 34, 'DEFENDED +$' + reward, '#2ecc71');
    } else {
      failWar();
      return;
    }
  } else if (playerWon) {
    b.owner = 'player'; b.stopped = false;
    addXp(120);
    sfx.cash();
    addLog('⚔ You took ' + b.name + ' from ' + GANGS[war.gang].name + '!', '#2ecc71');
    toast('⚔ ' + b.name + ' captured! Income +$' + b.income + '/min');
  }
  hideBanner();
  war = null;
}
function updateWar(dt) {
  if (!war) return;
  war.t -= dt;
  const b = war.biz;
  if (war.t <= 0) {
    if (war.mode === 'gangAttack') failWar();
    else failWar('Too slow — the gang called reinforcements.');
    return;
  }
  if (war.mode === 'gangAttack') {
    ui.bannerText.innerHTML = '⚠ <b>' + b.name + '</b> UNDER ATTACK by ' + GANGS[war.gang].name + ' — ' + Math.ceil(war.t) + 's — go defend it!';
  } else {
    ui.bannerText.innerHTML = '⚔ Attacking <b>' + b.name + '</b> — defeat all ' + gangsters.length + ' guards! ' + Math.ceil(war.t) + 's';
  }
}
function showBanner(text) {
  ui.bannerText.innerHTML = text;
  ui.banner.classList.remove('hidden');
}
function hideBanner() { ui.banner.classList.add('hidden'); }

function updateGangs(dt) {
  gangTimer -= dt;
  if (gangTimer > 0) return;
  gangTimer = rand(110, 190);
  if (war || twar) return;
  const playerBiz = playerOwnedBizs();
  if (playerBiz.length && Math.random() < 0.7) {
    startWar(pick(playerBiz), randi(0, GANGS.length - 1), 'gangAttack');
    return;
  }
  const playerTerr = playerTerritories();
  if (playerTerr.length && Math.random() < 0.45) {
    startTerrDefense(pick(playerTerr), randi(0, GANGS.length - 1));
    return;
  }
  const free = bizs.filter(b => b.owner === null);
  const gangOwned = bizs.filter(b => typeof b.owner === 'number');
  if (free.length && Math.random() < 0.5) {
    const b = pick(free);
    b.owner = randi(0, GANGS.length - 1); b.stopped = false;
    addLog(GANGS[b.owner].name + ' captured ' + b.name + '.', '#9b59b6');
  } else if (gangOwned.length >= 2) {
    const b = pick(gangOwned);
    let g2 = randi(0, GANGS.length - 1);
    if (g2 === b.owner) g2 = (g2 + 1) % GANGS.length;
    addLog(GANGS[g2].name + ' took ' + b.name + ' from ' + GANGS[b.owner].name + '.', '#9b59b6');
    b.owner = g2;
  }
}

/* ================= driver jobs (Step 6) ================= */
let driveJob = null;
let trainPayCd = 0;
function driveJobVehicleOk() {
  const c = player.car;
  if (!c) return false;
  if (player.job === 'busdriver') return c.type === 'bus' || c.type === 'trolleybus';
  if (player.job === 'trucker') return c.type === 'truck';
  return false;
}
function newDriveJob() {
  const far = CITIES.filter(c => dist(player.x, player.y, c.x, c.y) > 900);
  const c = far.length ? pick(far) : pick(CITIES);
  driveJob = { x: c.x, y: c.y, name: c.name };
  addLog('\ud83d\ude9b ' + (player.job === 'trucker' ? 'Cargo order: deliver to ' : 'Route order: drive to ') + c.name + '!', '#f1c40f');
  toast((player.job === 'trucker' ? 'Cargo delivery: ' : 'Bus route: ') + c.name);
}
function updateDriveJobs(dt) {
  if (driveJob) {
    trainPayCd = 0;
    if (!driveJobVehicleOk()) { driveJob = null; return; }
    const d = dist(player.x, player.y, driveJob.x, driveJob.y);
    if (d < 160 && Math.abs(player.car.speed) < 15) {
      const base = dist(SPAWN.x, SPAWN.y, driveJob.x, driveJob.y);
      const pay = Math.round((player.job === 'trucker' ? 200 : 100) + base * (player.job === 'trucker' ? 0.14 : 0.09));
      player.wallet += pay;
      addXp(60);
      sfx.cash();
      addLog('\ud83d\udcb0 Delivery to ' + driveJob.name + ' complete! +' + fmt$(pay), '#2ecc71');
      toast('\ud83d\udcb0 Delivered to ' + driveJob.name + '! +' + fmt$(pay));
      floater(player.x, player.y - 44, '+$' + pay + ' DELIVERY', '#2ecc71');
      driveJob = null;
      newDriveJob();
    }
    return;
  }
  if ((player.job === 'busdriver' || player.job === 'trucker') && driveJobVehicleOk()) newDriveJob();
  if (player.job === 'tramdriver' && player.tram && player.tram.justStopped) {
    player.tram.justStopped = false;
    player.wallet += 40;
    sfx.cash();
    floater(player.x, player.y - 40, '+$40 TRAM STOP', '#7ef9ff');
  }
  if (player.job === 'traindriver') {
    trainPayCd -= dt;
    if (trainPayCd <= 0) {
      for (const tr of trains) {
        const rt = RAIL_ROUTES[tr.route];
        if (!rt) continue;
        const p = railPointAt(rt, tr.s);
        if (dist(player.x, player.y, p.x, p.y) < 130) {
          trainPayCd = 30;
          player.wallet += 130;
          addXp(30);
          sfx.cash();
          addLog('\ud83d\ude82 Train conductor pay +$130', '#2ecc71');
          floater(player.x, player.y - 40, '+$130 TRAIN PAY', '#2ecc71');
          break;
        }
      }
    }
  }
}

/* ================= missions (taxi / medic) ================= */
function updateMissions(dt) {
  if (player.job === 'taxi' && player.car && player.car.type === 'taxi') {
    if (!taxiMission) {
      let best = null, bd = 900;
      for (const p of peds) {
        if (p.fare || p.injured) continue;
        const d = dist(p.x, p.y, player.x, player.y);
        if (d < bd) { bd = d; best = p; }
      }
      if (best) {
        best.fare = true;
        taxiMission = { phase: 'pickup', fare: best };
        addLog('🚕 Passenger waiting (yellow marker). Pick them up!', '#f1c40f');
      }
    } else if (taxiMission.phase === 'pickup') {
      const f = taxiMission.fare;
      if (!peds.includes(f)) { taxiMission = null; return; }
      if (dist(f.x, f.y, player.x, player.y) < 48 && Math.abs(player.car.speed) < 15) {
        taxiMission.phase = 'drop';
        taxiMission.dest = sidewalkPoint(rand(500, W - 500), rand(300, H - 300), 1e9) || { x: 1000, y: 1000 };
        peds.splice(peds.indexOf(f), 1);
        addLog('🚕 Passenger aboard. Drive to the destination marker!', '#f1c40f');
      }
    } else if (dist(player.x, player.y, taxiMission.dest.x, taxiMission.dest.y) < 60 && Math.abs(player.car.speed) < 15) {
      const pay = Math.round(dist(player.x, player.y, taxiMission.dest.x, taxiMission.dest.y) * 0.12 + 60);
      player.wallet += pay;
      addXp(50);
      sfx.cash();
      floater(player.x, player.y - 24, '+$' + pay + ' Taxi Fare', '#f1c40f');
      addLog('🚕 Ride complete! +' + fmt$(pay), '#f1c40f');
      taxiMission = null;
    }
  } else if (taxiMission) {
    if (taxiMission.fare) taxiMission.fare.fare = false;
    taxiMission = null;
  }

  if (player.job === 'medic') {
    if (medicMissions.length < 2 && Math.random() < dt * 0.05) {
      const t = sidewalkPoint(clamp(player.x + rand(-900, 900), 100, W - 100), clamp(player.y + rand(-900, 900), 100, H - 100), 1200);
      if (t) {
        const p = { x: t.x, y: t.y, tx: t.x, ty: t.y, speed: 0, hp: 30, fleeT: 0, angle: 0, skin: '#e0ac69', cloth: '#888', injured: true, fare: false };
        peds.push(p);
        medicMissions.push({ ped: p });
        addLog('🚑 Injured person needs help (red cross marker)!', '#ff6b6b');
      }
    }
    if (player.car && player.car.type === 'ambulance') {
      for (let i = medicMissions.length - 1; i >= 0; i--) {
        const m = medicMissions[i];
        if (!peds.includes(m.ped)) { medicMissions.splice(i, 1); continue; }
        if (dist(player.x, player.y, m.ped.x, m.ped.y) < 60 && Math.abs(player.car.speed) < 15) {
          player.wallet += 120;
          addXp(45);
          sfx.cash();
          floater(m.ped.x, m.ped.y - 20, '+$120 Patient Saved', '#2ecc71');
          addLog('🚑 Patient saved! +$120', '#2ecc71');
          peds.splice(peds.indexOf(m.ped), 1);
          medicMissions.splice(i, 1);
        }
      }
    }
  } else if (medicMissions.length) {
    for (const m of medicMissions) {
      const i = peds.indexOf(m.ped);
      if (i >= 0) peds.splice(i, 1);
    }
    medicMissions.length = 0;
  }
}

/* ================= police management ================= */
function spawnCop() {
  if (!stations.police.length) return;
  const st = pick(stations.police);
  const v = makeVehicle('police', st.spawn.x, st.spawn.y, 0, 'cop');
  v.hp = 80;
  v.mode = 'traffic';
  v.seg = segAtPoint(st.spawn.x, st.spawn.y);
  if (v.seg) {
    v.axis = v.seg.o; v.sign = Math.random() < 0.5 ? 1 : -1;
    v.lane = aiLaneFor(v.seg, v.sign);
    if (v.seg.o === 'v') v.x = v.lane; else v.y = v.lane;
  } else {
    v.mode = 'patrol';
  }
  cops.push(v);
}
function updatePolice(dt) {
  const want = player.wanted >= 3 ? 5 : player.wanted >= 1 ? 4 : 3;
  if (cops.length < want && Math.random() < dt * 0.5) spawnCop();
  else if (cops.length > want && Math.random() < dt * 0.05) {
    const c = cops.find(c => c.mode !== 'chase');
    if (c) { cops.splice(cops.indexOf(c), 1); vehicles.splice(vehicles.indexOf(c), 1); }
  }
  for (let i = cops.length - 1; i >= 0; i--) {
    const c = cops[i];
    if (!vehicles.includes(c)) { cops.splice(i, 1); continue; }
    if (c.hp <= 0) {
      cops.splice(i, 1); vehicles.splice(vehicles.indexOf(c), 1);
      addXp(25); crime(1, 'Officer down!');
      continue;
    }
    updateCop(c, dt);
  }
}

/* ================= main update ================= */
function updateTrains(dt) {
  for (const t of trains) {
    const rt = RAIL_ROUTES[t.route];
    if (!rt) continue;
    t.s += t.dir * t.speed * dt;
    if (t.s > rt.len - 30) { t.s = rt.len - 30; t.dir = -1; }
    if (t.s < t.total + 30) { t.s = t.total + 30; t.dir = 1; }
  }
}

/* tram: ONE vehicle, 3 wagons on a rail path (trail logic like train),
   wagons touching (gap 0-2px), accordion joints, fixed routes with 5s door stops */
function updateTrams(dt) {
  for (const tm of trams) {
    const rt = TRAM_ROUTES[tm.route];
    if (!rt) continue;
    let target = tm.driver === 'player' ? tm.speed : tm.cruise;
    if (tm.driver === 'player') {
      const iz = getMoveInput();
      if (keys.KeyW || keys.ArrowUp || (iz.active && iz.y < -0.25)) target = tm.cruise;
      if (keys.KeyS || keys.ArrowDown || keys.Space || touchState.run || (iz.active && iz.y > 0.25)) target = 0;
    }
    if (tm.stopT > 0) {
      tm.stopT -= dt;
      tm.speed = 0; target = 0;
      if (tm.stopT <= 0) {
        tm.stopT = 0;
        tm.stopIdx = (tm.stopIdx + 1) % rt.stops.length;
        if (tm.driver === 'player') addLog('Tram ' + rt.num + ': doors closed.', '#7ef9ff');
      }
    } else {
      const st = rt.stops[tm.stopIdx] !== undefined ? rt.stops[tm.stopIdx] : rt.stops[0];
      const d = ((st.s - tm.s) % rt.len + rt.len) % rt.len;
      if (d < 90) target = Math.min(target, Math.max(9, d * 1.5));
      if (target * dt >= d) {
        tm.s = st.s; tm.speed = 0; tm.stopT = 5; tm.justStopped = true;
        floater(tm.wagons[0].x, tm.wagons[0].y - 30, '\ud83d\udeaa ' + st.name, '#ffd23f');
        if (tm.driver === 'player') addLog('Tram ' + rt.num + ': doors open \u2014 ' + st.name, '#ffd23f');
      } else {
        tm.speed = target;
        tm.s = wrapS(rt, tm.s + tm.speed * dt);
      }
    }
    for (let i = 0; i < TRAM_CFG.wagons; i++) {
      tm.wagons[i] = railPointAt(rt, wrapS(rt, tm.s - i * TRAM_WAGON_LEN));
    }
    if (tm.driver === 'player') {
      const h = tm.wagons[0];
      player.x = h.x; player.y = h.y; player.angle = h.ang;
    }
  }
}

function update(dt) {
  elapsed += dt;
  gameTime = (gameTime + dt * 60) % 1440;
  incomeTimer += dt;
  if (incomeTimer >= 60) { incomeTimer -= 60; incomeTick(); }

  updatePlayer(dt);
  updateTrains(dt);
  updateTrams(dt);

  for (const v of vehicles) {
    if (v.driver === 'ai') updateTrafficCar(v, dt);
  }
  for (const p of peds) updatePed(p, dt);
  updatePolice(dt);
  for (const g of gangsters.slice()) updateGangster(g, dt);
  updateBullets(dt);
  updateFires(dt);
  updateAmbulance(dt);
  updateWar(dt);
  updateTerrWar(dt);
  updateAllies(dt);
  updateGangs(dt);
  updateMissions(dt);
  updateDriveJobs(dt);
  if (typeof updateEdRoutes === 'function') updateEdRoutes(dt);
  if (typeof updateEdMissions === 'function') updateEdMissions(dt);

  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.life -= dt; f.y += f.vy * dt;
    if (f.life <= 0) floaters.splice(i, 1);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt;
    if (p.kind === 'fire') p.vy -= 40 * dt;
    if (p.kind === 'water') p.vy += 250 * dt;
    if (p.life <= 0) particles.splice(i, 1);
  }

  if (vehicles.filter(v => v.driver === 'ai').length < 22 && Math.random() < 0.3) spawnTraffic();

  const tx = player.car ? player.car.x : player.x, ty = player.car ? player.car.y : player.y;
  cam.x = lerp(cam.x, tx, Math.min(1, 6 * dt));
  cam.y = lerp(cam.y, ty, Math.min(1, 6 * dt));

  if (toastT > 0) { toastT -= dt; if (toastT <= 0) ui.toast.classList.add('hidden'); }
}
