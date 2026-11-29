/* ============================================================
   RIGA RP — part 3: rendering, minimap, HUD, input, UI, boot
   ============================================================ */
'use strict';

/* ================= rendering ================= */
function worldToScreen() {
  const s = zoom * DPR;
  ctx.setTransform(s, 0, 0, s, (CW / 2) * DPR - cam.x * s, (CH / 2) * DPR - cam.y * s);
}
function viewRect() {
  const hw = CW / 2 / zoom + 60, hh = CH / 2 / zoom + 60;
  return { x1: cam.x - hw, y1: cam.y - hh, x2: cam.x + hw, y2: cam.y + hh };
}

/* grass texture noise, prerendered once (dark green with lighter/darker speckles) */
let GRASS_PATTERN = null;
function grassPattern() {
  if (GRASS_PATTERN !== null) return GRASS_PATTERN;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = '#2b372a'; g.fillRect(0, 0, 96, 96);
    for (let i = 0; i < 420; i++) {
      g.fillStyle = (i % 2) ? 'rgba(56,80,48,0.45)' : 'rgba(36,50,34,0.45)';
      g.fillRect(Math.random() * 96, Math.random() * 96, 2, 2);
    }
    GRASS_PATTERN = ctx.createPattern(c, 'repeat') || false;
  } catch (e) { GRASS_PATTERN = false; }
  return GRASS_PATTERN;
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#1d3a52';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  worldToScreen();
  const vr = viewRect();
  const vis = (x1, y1, x2, y2) => x2 > vr.x1 && x1 < vr.x2 && y2 > vr.y1 && y1 < vr.y2;

  /* land: REAL Latvia border polygon from latvia.geojson (outside = sea) */
  if (vis(LV_BB.x1, LV_BB.y1, LV_BB.x2, LV_BB.y2)) {
    const gp = grassPattern();
    ctx.fillStyle = gp || '#2b372a';
    ctx.beginPath();
    ctx.moveTo(LV_BORDER[0][0], LV_BORDER[0][1]);
    for (let i = 1; i < LV_BORDER.length; i++) ctx.lineTo(LV_BORDER[i][0], LV_BORDER[i][1]);
    ctx.closePath(); ctx.fill();
  }

  for (const blk of blocks) {
    if (!vis(blk.x1, blk.y1, blk.x2, blk.y2)) continue;
    ctx.fillStyle = DISTRICT_COLORS[blk.style];
    ctx.fillRect(blk.x1, blk.y1, blk.x2 - blk.x1, blk.y2 - blk.y1);
  }
  for (const p of parks) {
    if (!vis(p.x, p.y, p.x + p.w, p.y + p.h)) continue;
    ctx.fillStyle = '#3e5a35';
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.fillStyle = '#46663c';
    ctx.fillRect(p.x + 8, p.y + 8, p.w - 16, p.h - 16);
  }

  if (vis(BEACH.x1, BEACH.y1, BEACH.x2, BEACH.y2)) {
    ctx.fillStyle = '#d9c98d';
    ctx.fillRect(BEACH.x1, BEACH.y1, BEACH.x2 - BEACH.x1, BEACH.y2 - BEACH.y1);
  }
  /* rivers: bank stroke + water stroke, segment-culled */
  ctx.lineCap = 'round';
  for (const rv of RIVERS) {
    for (let i = 1; i < rv.pts.length; i++) {
      const ax = rv.pts[i - 1][0], ay = rv.pts[i - 1][1], bx = rv.pts[i][0], by = rv.pts[i][1];
      const sx1 = Math.min(ax, bx) - rv.w, sy1 = Math.min(ay, by) - rv.w, sx2 = Math.max(ax, bx) + rv.w, sy2 = Math.max(ay, by) + rv.w;
      if (!vis(sx1, sy1, sx2, sy2)) continue;
      ctx.strokeStyle = '#55565c'; ctx.lineWidth = rv.w + 16;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = '#1d3a52'; ctx.lineWidth = rv.w;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
  }
  ctx.lineCap = 'butt';

  for (const b of BRIDGE_RECTS) {
    if (!vis(b.x1 - 30, b.y1 - 30, b.x2 + 30, b.y2 + 30)) continue;
    const bw = b.x2 - b.x1, bh = b.y2 - b.y1;
    ctx.fillStyle = '#5a5c63';
    ctx.fillRect(b.x1 - 12, b.y1 - 12, bw + 24, bh + 24);
    ctx.fillStyle = '#3a3d44';
    ctx.fillRect(b.x1, b.y1, bw, bh);
    ctx.fillStyle = '#8b8e96';
    ctx.fillRect(b.x1 - 14, b.y1 - 10, 5, bh + 20);
    ctx.fillRect(b.x2 + 9, b.y1 - 10, 5, bh + 20);
  }

  for (const r of roads) {
    if (r.local && zoom < 0.55) continue;                 /* LOD: far away only highways */
    if (r.o === 'v') {
      if (!vis(r.c - ROAD_HALF - SIDEWALK, r.a, r.c + ROAD_HALF + SIDEWALK, r.b)) continue;
      ctx.fillStyle = '#585c64';
      ctx.fillRect(r.c - ROAD_HALF - SIDEWALK, r.a - 8, (ROAD_HALF + SIDEWALK) * 2, r.b - r.a + 16);
      ctx.fillStyle = '#33363c';
      ctx.fillRect(r.c - ROAD_HALF, r.a, ROAD_HALF * 2, r.b - r.a);
    } else {
      if (!vis(r.a, r.c - ROAD_HALF - SIDEWALK, r.b, r.c + ROAD_HALF + SIDEWALK)) continue;
      ctx.fillStyle = '#585c64';
      ctx.fillRect(r.a - 8, r.c - ROAD_HALF - SIDEWALK, r.b - r.a + 16, (ROAD_HALF + SIDEWALK) * 2);
      ctx.fillStyle = '#33363c';
      ctx.fillRect(r.a, r.c - ROAD_HALF, r.b - r.a, ROAD_HALF * 2);
    }
  }

  /* roundabouts: circular ring road + grass island with a tree */
  for (const ra of ROUNDABOUTS) {
    if (!vis(ra.x - ra.r - 60, ra.y - ra.r - 60, ra.x + ra.r + 60, ra.y + ra.r + 60)) continue;
    ctx.fillStyle = '#585c64';
    ctx.beginPath(); ctx.arc(ra.x, ra.y, ra.r + ROAD_HALF + SIDEWALK, 0, TAU); ctx.fill();
    ctx.fillStyle = '#33363c';
    ctx.beginPath(); ctx.arc(ra.x, ra.y, ra.r + ROAD_HALF, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3f5c33';
    ctx.beginPath(); ctx.arc(ra.x, ra.y, ra.r - 6, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#6d8a4f'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(ra.x, ra.y, ra.r - 7, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(220,190,80,0.5)'; ctx.lineWidth = 2; ctx.setLineDash([10, 12]);
    ctx.beginPath(); ctx.arc(ra.x, ra.y, ra.r, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
  }
  drawTramRails(vr);
  drawTramStops(vr);
  drawRails(vr);
  drawTrains(vr);

  ctx.strokeStyle = 'rgba(220,190,80,0.5)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 16]);
  for (const r of roads) {
    if (r.o === 'v') {
      if (!vis(r.c - 20, r.a, r.c + 20, r.b)) continue;
      ctx.beginPath(); ctx.moveTo(r.c, r.a + 30); ctx.lineTo(r.c, r.b - 30); ctx.stroke();
    } else {
      if (!vis(r.a, r.c - 20, r.b, r.c + 20)) continue;
      ctx.beginPath(); ctx.moveTo(r.a + 30, r.c); ctx.lineTo(r.b - 30, r.c); ctx.stroke();
    }
  }
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(240,240,240,0.7)';
  for (const it of intersections) {
    if (!vis(it.x - 60, it.y - 60, it.x + 60, it.y + 60)) continue;
    if (ROUNDABOUTS.some(ra => dist(it.x, it.y, ra.x, ra.y) < ra.r + 60)) continue;   /* roundabout instead of lights */
    for (let i = 0; i < 4; i++) {
      const off = -ROAD_HALF + 6 + i * 13;
      ctx.fillRect(it.x + off, it.y - ROAD_HALF - 16, 7, 12);
      ctx.fillRect(it.x + off, it.y + ROAD_HALF + 4, 7, 12);
      ctx.fillRect(it.x - ROAD_HALF - 16, it.y + off, 12, 7);
      ctx.fillRect(it.x + ROAD_HALF + 4, it.y + off, 12, 7);
    }
  }

  for (const it of intersections) {
    if (!vis(it.x - 40, it.y - 40, it.x + 40, it.y + 40)) continue;
    if (ROUNDABOUTS.some(ra => dist(it.x, it.y, ra.x, ra.y) < ra.r + 60)) continue;   /* roundabout instead of lights */
    const ns = lightGreenNS(it.x, it.y);
    drawLight(it.x - ROAD_HALF - 22, it.y - ROAD_HALF - 22, ns);
    drawLight(it.x + ROAD_HALF + 14, it.y + ROAD_HALF + 14, ns);
    drawLight(it.x + ROAD_HALF + 14, it.y - ROAD_HALF - 22, !ns);
    drawLight(it.x - ROAD_HALF - 22, it.y + ROAD_HALF + 14, !ns);
  }

  for (const t of trees) {
    if (zoom < 0.35) break;                    /* LOD: skip trees zoomed far out */
    if (!vis(t.x - 20, t.y - 20, t.x + 20, t.y + 20)) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.arc(t.x + 3, t.y + 4, t.r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3f6b35';
    ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4d7d3f';
    ctx.beginPath(); ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.6, 0, TAU); ctx.fill();
  }

  for (const b of buildings) {
    if (!vis(b.x - 30, b.y - 40, b.x + b.w + 30, b.y + b.h + 30)) continue;
    const ht = b.ht || 10;
    const ox = -ht * 0.55, oy = -ht;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(b.x + 4, b.y + 5, b.w, b.h);
    ctx.fillStyle = shade(b.color, -30);
    ctx.beginPath();
    ctx.moveTo(b.x, b.y + b.h); ctx.lineTo(b.x, b.y);
    ctx.lineTo(b.x + ox, b.y + oy); ctx.lineTo(b.x + ox + b.w, b.y + oy);
    ctx.lineTo(b.x + b.w + ox, b.y + b.h + oy); ctx.lineTo(b.x + b.w, b.y + b.h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = b.color;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1.5;   /* curb outline */
    ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    ctx.fillStyle = shade(b.color, 14);
    ctx.fillRect(b.x + ox, b.y + oy, b.w, b.h);
    ctx.strokeStyle = shade(b.color, -45); ctx.lineWidth = 2;   /* roof ridge */
    ctx.beginPath();
    ctx.moveTo(b.x + ox + 3, b.y + oy + b.h / 2); ctx.lineTo(b.x + ox + b.w - 3, b.y + oy + b.h / 2);
    ctx.stroke();
    if (b.w > 50 && b.h > 40) {
      ctx.fillStyle = 'rgba(255,235,150,0.22)';
      for (let wx = b.x + 8; wx < b.x + b.w - 10; wx += 16) {
        for (let wy = b.y + 8; wy < b.y + b.h - 10; wy += 14) {
          if ((wx * 7 + wy * 13) % 5 < 2) ctx.fillRect(wx, wy, 6, 5);
        }
      }
    }
    if (b.tower) {
      ctx.fillStyle = shade(b.color, -20);
      ctx.fillRect(b.x + b.w / 2 - 8, b.y - ht - 26, 16, 30);
      ctx.fillStyle = '#c9b98a';
      ctx.beginPath(); ctx.moveTo(b.x + b.w / 2, b.y - ht - 40); ctx.lineTo(b.x + b.w / 2 + 9, b.y - ht - 24); ctx.lineTo(b.x + b.w / 2 - 9, b.y - ht - 24); ctx.closePath(); ctx.fill();
    }
    if (b.door) {                                  /* door faces the nearest road/sidewalk */
      ctx.fillStyle = 'rgba(30,24,18,0.85)';
      if (b.door === 's') ctx.fillRect(b.x + b.w / 2 - 5, b.y + b.h - 12, 10, 12);
      else if (b.door === 'n') ctx.fillRect(b.x + b.w / 2 - 5, b.y, 10, 12);
      else if (b.door === 'w') ctx.fillRect(b.x, b.y + b.h / 2 - 5, 12, 10);
      else ctx.fillRect(b.x + b.w - 12, b.y + b.h / 2 - 5, 12, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      if (b.door === 's') ctx.fillRect(b.x + b.w / 2 - 7, b.y + b.h, 14, 3);
      else if (b.door === 'n') ctx.fillRect(b.x + b.w / 2 - 7, b.y - 3, 14, 3);
      else if (b.door === 'w') ctx.fillRect(b.x - 3, b.y + b.h / 2 - 7, 3, 14);
      else ctx.fillRect(b.x + b.w, b.y + b.h / 2 - 7, 3, 14);
    }
    if (b.name) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.name, b.x + b.w / 2, b.y + b.h / 2 + 4);
    }
  }

  for (const sp of specials) {
    if (sp.t === 'plaza') {
      if (!vis(sp.x, sp.y, sp.x + sp.w, sp.y + sp.h)) continue;
      ctx.fillStyle = '#8d8578';
      ctx.fillRect(sp.x, sp.y, sp.w, sp.h);
    } else if (sp.t === 'busstop') {
      if (!vis(sp.x - 20, sp.y - 26, sp.x + 20, sp.y + 10)) continue;
      ctx.fillStyle = '#3d434c';
      ctx.fillRect(sp.x - 14, sp.y - 16, 28, 12);
      ctx.fillStyle = '#e8b84a';
      ctx.fillRect(sp.x - 11, sp.y - 13, 22, 3);
      ctx.fillStyle = '#5a5c63';
      ctx.fillRect(sp.x - 13, sp.y - 4, 3, 8);
      ctx.fillRect(sp.x + 10, sp.y - 4, 3, 8);
    } else if (sp.t === 'citysign') {
      if (!vis(sp.x - 60, sp.y - 40, sp.x + 60, sp.y + 30)) continue;
      ctx.fillStyle = '#5a4632';
      ctx.fillRect(sp.x - 2, sp.y - 4, 4, 26);
      ctx.fillStyle = '#2e6b3e';
      ctx.strokeStyle = '#e8f2e8'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(sp.x - 46, sp.y - 30, 92, 26, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(sp.name, sp.x, sp.y - 12);
    } else if (sp.t === 'monument') {
      if (!vis(sp.x - 30, sp.y - 70, sp.x + 30, sp.y + 30)) continue;
      ctx.fillStyle = '#7d7466';
      ctx.fillRect(sp.x - 3, sp.y - 42, 6, 48);
      ctx.fillStyle = '#9a8f7c';
      ctx.fillRect(sp.x - 9, sp.y + 6, 18, 8);
      ctx.fillStyle = '#c9b98a';
      ctx.beginPath(); ctx.moveTo(sp.x, sp.y - 58); ctx.lineTo(sp.x + 6, sp.y - 42); ctx.lineTo(sp.x - 6, sp.y - 42); ctx.closePath(); ctx.fill();
    } else if (sp.t === 'label' && sp.name) {
      if (!vis(sp.x - 140, sp.y - 30, sp.x + 140, sp.y + 30)) continue;
      ctx.font = sp.city ? 'bold 22px sans-serif' : sp.park ? 'bold 15px sans-serif' : 'bold 12px sans-serif';
      ctx.fillStyle = sp.city ? 'rgba(255,255,255,0.7)' : sp.park ? 'rgba(190,230,170,0.55)' : 'rgba(200,210,230,0.45)';
      ctx.textAlign = 'center';
      ctx.fillText(sp.name, sp.x, sp.y);
    }
  }

  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(230,200,160,0.5)';
  if (vis(3545, 1720, 3745, 1780)) ctx.fillText('V E C R Ī G A', 3645, 1750);
  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = 'rgba(200,210,230,0.35)';
  if (vis(3645, 2520, 4245, 2565)) ctx.fillText('Mūkusalas iela', 3945, 2555);
  if (vis(3545, 1175, 3945, 1210)) ctx.fillText('Brīvības iela', 3745, 1200);

  for (const b of bizs) {
    if (!vis(b.x - 70, b.y - 100, b.x + 70, b.y + 40)) continue;
    const col = b.owner === null ? '#9aa7bf' : b.owner === 'player' ? '#2ecc71' : GANGS[b.owner].color;
    const bob = Math.sin(elapsed * 3 + b.id) * 3;
    const by2 = b.y - 58 + bob;
    ctx.fillStyle = 'rgba(10,14,22,0.78)';
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(b.x - 13, by2, 26, 26, 6); ctx.fill(); ctx.stroke();
    ctx.font = '14px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(b.type === 'bank' ? '🏦' : '🛒', b.x, by2 + 18);
    if (war && war.biz === b) {
      ctx.strokeStyle = Math.sin(elapsed * 10) > 0 ? '#ff4757' : '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(b.x, b.y, 46 + Math.sin(elapsed * 6) * 6, 0, TAU); ctx.stroke();
    }
    ctx.font = 'bold 10px sans-serif';
    if (b.robUntil > elapsed) {
      ctx.fillStyle = 'rgba(255,107,87,0.95)';
      ctx.fillText('ROBBED · ' + Math.ceil((b.robUntil - elapsed) / 60) + 'm', b.x, by2 - 6);
    } else if (b.stopped && b.owner === 'player') {
      ctx.fillStyle = 'rgba(241,196,15,0.95)';
      ctx.fillText('INCOME STOPPED', b.x, by2 - 6);
    }
  }

  for (const f of fires) {
    if (!vis(f.x - 60, f.y - 60, f.x + 60, f.y + 60)) continue;
    const pulse = 1 + Math.sin(f.t * 9) * 0.2;
    ctx.fillStyle = 'rgba(255,107,53,0.22)';
    ctx.beginPath(); ctx.arc(f.x, f.y, 34 * pulse, 0, TAU); ctx.fill();
  }

  for (const p of peds) {
    if (!vis(p.x - 20, p.y - 20, p.x + 20, p.y + 20)) continue;
    drawPed(p.x, p.y, p.angle, p.skin, p.cloth, p.injured ? 0.6 : 1,
      p.fare ? '#f1c40f' : p.injured ? '#ff4757' : null);
  }
  for (const g of gangsters) {
    if (!vis(g.x - 20, g.y - 20, g.x + 20, g.y + 20)) continue;
    drawPed(g.x, g.y, g.angle, '#c68642', g.color, 1, '#ff4757');
  }

  for (const v of vehicles) {
    if (!vis(v.x - 60, v.y - 60, v.x + 60, v.y + 60)) continue;
    drawVehicle(v);
  }
  drawTrams(vr);

  if (!player.car && !player.tram && !player.dead) drawPlayer();
  if (typeof drawRemotePlayers === 'function') drawRemotePlayers();

  for (const sp of ESTATE_SPOTS) {
    if (!player.estates.includes(sp.id)) continue;
    if (!vis(sp.x, sp.y, sp.x + sp.w, sp.y + sp.h)) continue;
    const label = '\u{1F3E0} ' + (player.nickname || 'You');
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,12,20,0.75)';
    const twE = ctx.measureText(label).width;
    ctx.fillRect(sp.x + sp.w / 2 - twE / 2 - 6, sp.y - 34, twE + 12, 16);
    ctx.fillStyle = '#2ecc71';
    ctx.fillText(label, sp.x + sp.w / 2, sp.y - 22);
  }

  for (const sp of CAR_SHOPS.concat(TUNING_SPOTS)) {
    if (!sp.zone) continue;
    if (dist(player.x, player.y, sp.zone.x, sp.zone.y) > 130) continue;
    const txt = sp.kind === 'carshop' ? 'E \u2014 CAR SHOP' : 'E \u2014 TUNING SALON';
    ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,12,20,0.75)';
    const tw2 = ctx.measureText(txt).width;
    ctx.fillRect(sp.zone.x - tw2 / 2 - 6, sp.zone.y - 34, tw2 + 12, 16);
    ctx.fillStyle = sp.kind === 'carshop' ? '#7ef9ff' : '#b967ff';
    ctx.fillText(txt, sp.zone.x, sp.zone.y - 22);
  }

  for (const sp of ESTATE_SPOTS) {
    if (!sp.door) continue;
    if (dist(player.x, player.y, sp.door.x, sp.door.y) > 130) continue;
    const txt = player.estates.includes(sp.id) ? 'E \u2014 MY HOME' : 'E \u2014 ' + sp.name.toUpperCase() + ' (\u20ac' + sp.price + ')';
    ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,12,20,0.75)';
    const tw3 = ctx.measureText(txt).width;
    ctx.fillRect(sp.door.x - tw3 / 2 - 6, sp.door.y - 46, tw3 + 12, 16);
    ctx.fillStyle = '#2ecc71';
    ctx.fillText(txt, sp.door.x, sp.door.y - 34);
  }

  ctx.fillStyle = '#ffe28a';
  for (const b of bullets) {
    ctx.beginPath(); ctx.arc(b.x, b.y, 2.5, 0, TAU); ctx.fill();
  }

  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life * 2, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (const f of floaters) {
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(f.text, f.x + 1, f.y + 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  if (taxiMission && taxiMission.phase === 'drop' && taxiMission.dest) drawMarker(taxiMission.dest.x, taxiMission.dest.y, '#f1c40f');
  for (const m of medicMissions) if (peds.includes(m.ped)) drawMarker(m.ped.x, m.ped.y, '#ff4757');

  const nb = nearbyBiz();
  if (nb && dist(player.x, player.y, nb.x, nb.y) < 95) {
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = '#7ef9ff'; ctx.textAlign = 'center';
    const ownerTxt = nb.owner === 'player' ? 'YOURS' : nb.owner === null ? 'FOR SALE' : GANGS[nb.owner].name;
    ctx.fillText(nb.name + ' · ' + ownerTxt, nb.x, nb.y + 36);
  }

  const hour = Math.floor(gameTime / 60);
  if (hour < 6 || hour >= 21) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = 'rgba(10,16,48,0.28)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  if (typeof renderEditorWorld === 'function') renderEditorWorld();
  if (typeof editorActive !== 'undefined' && editorActive && typeof renderEditorUI === 'function') renderEditorUI();
}

function drawMarker(x, y, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  const r = 16 + Math.sin(elapsed * 5) * 4;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - r - 12); ctx.lineTo(x - 7, y - r - 24); ctx.lineTo(x + 7, y - r - 24); ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
}

function drawLight(x, y, green) {
  ctx.fillStyle = '#1a1d24';
  ctx.fillRect(x - 4, y - 4, 8, 8);
  ctx.fillStyle = green ? '#2ecc71' : '#e74c3c';
  ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

function drawPed(x, y, angle, skin, cloth, alpha, ring) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x + 2, y + 3, 8, 6, 0, 0, TAU); ctx.fill();
  if (ring) {
    ctx.strokeStyle = ring; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 13 + Math.sin(elapsed * 5) * 2, 0, TAU); ctx.stroke();
  }
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = cloth;
  ctx.beginPath(); ctx.ellipse(0, 0, 7, 5.5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(4.5, 0, 3.6, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawCharSprite(x, y, skinId, clothes, faceDir, isMoving, walkTimer, nickname, wanted) {
  const def = SKINS[skinId] || SKINS.A;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(x + 2, y + 6, 9, 5, 0, 0, TAU); ctx.fill();
  if (wanted > 0) {
    ctx.strokeStyle = 'rgba(255,71,87,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 15 + Math.sin(elapsed * 4) * 2, 0, TAU); ctx.stroke();
  }
  const dir = faceDir || 'down';
  const fr = pickCharFrame(def.gender, dir, clothes);
  let bob = 0;
  if (isMoving) bob = Math.sin((walkTimer || 0) * 10) * 1;
  const dx = x - SPR_W / 2, dy = y - SPR_H + 12 + bob;
  if (fr.img) {
    ctx.save();
    if (fr.flip) { ctx.translate(x, 0); ctx.scale(-1, 1); ctx.translate(-x, 0); }
    ctx.drawImage(fr.img, dx, dy, SPR_W, SPR_H);
    ctx.restore();
  } else {
    ctx.fillStyle = '#20242e';
    ctx.fillRect(dx, dy, SPR_W, SPR_H);
    ctx.strokeStyle = '#ff4757'; ctx.lineWidth = 1;
    ctx.strokeRect(dx + 0.5, dy + 0.5, SPR_W - 1, SPR_H - 1);
    ctx.fillStyle = '#9aa3b2';
    ctx.font = '4px sans-serif'; ctx.textAlign = 'center';
    const missKey = 'skin_' + skinId;
    ctx.fillText(SPR.missing[missKey] || (SKIN_DIR + missKey + '.png'), x, y + 2);
  }
  if (nickname) {
    ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const tw = ctx.measureText(nickname).width;
    ctx.fillRect(x - tw / 2 - 4, dy - 13, tw + 8, 11);
    ctx.fillStyle = '#00e5ff';
    ctx.fillText(nickname, x, dy - 4.5);
  }
}
function drawPlayer() {
  drawCharSprite(player.x, player.y, player.skin, player.clothes, player.faceDir, player.isMoving, player.walkTimer, player.nickname, player.wanted);
}

const vinylImgCache = {};
function getVinylImg(dataUrl) {
  if (!dataUrl) return null;
  if (!vinylImgCache[dataUrl]) {
    const im = new Image();
    im.onload = () => { vinylImgCache[dataUrl].ready = true; };
    im.onerror = () => {};
    im.src = dataUrl;
    vinylImgCache[dataUrl] = { img: im, ready: false };
  }
  const o = vinylImgCache[dataUrl];
  return o.ready ? o.img : null;
}
function drawVinylShape(g, l, w, kind) {
  g.save();
  if (kind === 'stripes') {
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.fillRect(-l / 2, -w * 0.24, l, w * 0.14);
    g.fillRect(-l / 2, w * 0.10, l, w * 0.14);
  } else if (kind === 'flames') {
    for (let i = 0; i < 3; i++) {
      const fx = l / 2 - 4 - i * 9;
      g.fillStyle = i === 1 ? '#ffd23f' : '#ff7a1a';
      g.beginPath();
      g.moveTo(fx + 9, -w * 0.3 + i * 3);
      g.lineTo(fx - 6, -w * 0.1 + i * 2);
      g.lineTo(fx + 4, w * 0.08 - i * 2);
      g.closePath(); g.fill();
    }
  } else if (kind === 'skull') {
    g.fillStyle = '#fff';
    g.font = 'bold ' + Math.round(w * 0.95) + 'px sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('\u2620', 0, 0);
  } else if (kind === 'flag') {
    g.fillStyle = '#9e1b2f'; g.fillRect(l * 0.02, -w * 0.36, l * 0.42, w * 0.72);
    g.fillStyle = '#fff'; g.fillRect(l * 0.02, -w * 0.13, l * 0.42, w * 0.26);
  } else if (kind === 'number') {
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(-l * 0.05, 0, w * 0.34, 0, TAU); g.fill();
    g.fillStyle = '#15171c';
    g.font = 'bold ' + Math.round(w * 0.52) + 'px sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('7', -l * 0.05, 0.5);
  } else if (kind === 'camo') {
    const cols = ['#4a5d3a', '#6b7a4e', '#333d2a'];
    const spots = [[-0.3, -0.2, 0.16, 0.13], [0.05, 0.15, 0.15, 0.11], [0.3, -0.15, 0.13, 0.12], [-0.12, 0.02, 0.18, 0.1], [0.18, 0.24, 0.11, 0.09]];
    for (let i = 0; i < spots.length; i++) {
      g.fillStyle = cols[i % 3];
      g.beginPath();
      g.ellipse(spots[i][0] * l, spots[i][1] * w, spots[i][2] * l, spots[i][3] * w, 0, 0, TAU);
      g.fill();
    }
  } else if (kind === 'tribal') {
    g.strokeStyle = 'rgba(10,10,14,0.9)'; g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(-l * 0.4, -w * 0.25);
    g.quadraticCurveTo(-l * 0.1, -w * 0.45, l * 0.3, -w * 0.15);
    g.quadraticCurveTo(l * 0.05, -w * 0.1, -l * 0.15, w * 0.2);
    g.stroke();
    g.beginPath();
    g.moveTo(-l * 0.4, w * 0.25);
    g.quadraticCurveTo(-l * 0.05, w * 0.4, l * 0.32, w * 0.1);
    g.stroke();
  } else if (kind === 'lightning') {
    g.fillStyle = '#ffd23f';
    g.beginPath();
    g.moveTo(-w * 0.05, -w * 0.38); g.lineTo(w * 0.14, -w * 0.08); g.lineTo(w * 0.02, -w * 0.06);
    g.lineTo(w * 0.18, w * 0.34); g.lineTo(-w * 0.04, w * 0.04); g.lineTo(w * 0.08, w * 0.02);
    g.lineTo(-w * 0.12, -w * 0.34);
    g.closePath(); g.fill();
  }
  g.restore();
}
function drawCarTuned(g, l, w, img, tune, label) {
  tune = tune || {};
  const susp = tune.suspension === 'low' ? 0.94 : tune.suspension === 'high' ? 1.08 : 1;
  if (tune.neonColor) {
    g.save();
    g.globalAlpha = 0.45; g.fillStyle = tune.neonColor;
    g.beginPath(); g.ellipse(0, 0, l * 0.62, w * 0.9, 0, 0, TAU); g.fill();
    g.globalAlpha = 0.22;
    g.beginPath(); g.ellipse(0, 0, l * 0.76, w * 1.15, 0, 0, TAU); g.fill();
    g.restore();
  }
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(-l / 2 + 3, -w / 2 + 4, l, w);
  const wheels = tune.wheels || 'classic';
  const ww = wheels === 'offroad' ? 9 : 6, wh = wheels === 'offroad' ? 5 : 4;
  const wy = (w / 2) * susp + (wheels === 'offroad' ? 2 : 0);
  g.fillStyle = wheels === 'chrome' ? '#cfd8e2' : '#15171c';
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    g.fillRect(sx * l * 0.28 - ww / 2, sy * wy - wh / 2, ww, wh);
  }
  if (wheels === 'racing') {
    g.fillStyle = '#d9b23c';
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) g.fillRect(sx * l * 0.28 - 1, sy * wy - 1, 2, 2);
  }
  if (img) {
    g.drawImage(img, -l / 2, (-w / 2) * susp, l, w * susp);
  } else {
    g.fillStyle = '#20242e';
    g.fillRect(-l / 2, -w / 2, l, w);
    g.strokeStyle = '#ff4757'; g.lineWidth = 1;
    g.strokeRect(-l / 2 + 0.5, -w / 2 + 0.5, l - 1, w - 1);
    g.fillStyle = '#9aa3b2'; g.font = '6px sans-serif'; g.textAlign = 'center';
    g.fillText(label || 'car', 0, 3);
  }
  if (tune.paintColor) {
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = tune.paintFinish === 'matte' ? 0.85 : 0.55;
    g.fillStyle = tune.paintColor;
    g.fillRect(-l / 2, -w / 2, l, w);
    if (tune.paintFinish !== 'matte') {
      g.globalCompositeOperation = 'screen';
      g.globalAlpha = 0.16;
      g.fillRect(-l / 2, -w / 2, l, w);
    }
    g.restore();
  }
  if (tune.roofColor) {
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = 0.7;
    g.fillStyle = tune.roofColor;
    g.fillRect(-l * 0.16, -w / 2, l * 0.42, w);
    g.restore();
  }
  if (tune.tint && tune.tint !== 'none') {
    g.fillStyle = tune.tint === 'dark' ? 'rgba(10,12,18,0.5)' : 'rgba(10,12,18,0.24)';
    g.fillRect(-l * 0.16, -w / 2, l * 0.42, w);
  }
  if (tune.vinylData) {
    const vi = getVinylImg(tune.vinylData);
    if (vi) { g.save(); g.globalAlpha = 0.9; g.drawImage(vi, -l / 2, -w / 2, l, w); g.restore(); }
  }
  if (tune.vinyl && tune.vinyl !== 'none') drawVinylShape(g, l, w, tune.vinyl);
  if (tune.spoiler && tune.spoiler !== 'none') {
    g.fillStyle = tune.paintColor || '#15171c';
    if (tune.spoiler === 'ducktail') g.fillRect(-l / 2 - 3, -w * 0.32, 6, w * 0.64);
    else if (tune.spoiler === 'gtwing') { g.fillRect(-l / 2 - 6, -w * 0.42, 8, w * 0.84); g.fillRect(-l / 2, -w * 0.16, 6, w * 0.32); }
    else { g.fillRect(-l / 2 - 4, -w * 0.38, 7, w * 0.76); }
  }
  if (tune.bumper === 'sport') {
    g.fillStyle = '#15171c';
    g.fillRect(l / 2 - 3, -w / 2 + 2, 4, w - 4);
    g.fillRect(-l / 2 - 1, -w / 2 + 2, 4, w - 4);
  }
  if (tune.exhaust === 'sport') {
    g.fillStyle = '#9aa3b2';
    g.fillRect(-l / 2 - 3, w * 0.24, 4, 3);
  }
}
function drawVehicle(v) {
  const t = VTYPES[v.type];
  const cfg = TRANSPORT_CONFIG[t.cfg];
  const img = TRANS_SPRITES[cfg.image];
  ctx.save();
  ctx.translate(v.x, v.y); ctx.rotate(v.angle);
  if (v.tune) drawCarTuned(ctx, v.l, v.w, img, v.tune, cfg.image);
  else drawCarTuned(ctx, v.l, v.w, img, null, cfg.image);
  if (t.police) {
    const on = player.wanted > 0;
    const tt = Math.floor(elapsed * 6) % 2;
    ctx.fillStyle = on && tt === 0 ? 'rgba(255,71,87,0.9)' : 'rgba(90,32,48,0.9)';
    ctx.fillRect(-v.l * 0.06, -v.w / 2 + 2, 6, v.w / 2 - 3);
    ctx.fillStyle = on && tt === 1 ? 'rgba(79,163,255,0.9)' : 'rgba(30,51,80,0.9)';
    ctx.fillRect(-v.l * 0.06, 1, 6, v.w / 2 - 3);
  }
  ctx.restore();
}
function drawTrains(vr) {
  const inView = (x1, y1, x2, y2) => x2 > vr.x1 && x1 < vr.x2 && y2 > vr.y1 && y1 < vr.y2;
  const wl = TRAIN_CFG.wagonLength, tw = TRAIN_CFG.width;
  for (const t of trains) {
    const rt = RAIL_ROUTES[t.route];
    if (!rt) continue;
    for (let i = 0; i < TRAIN_CFG.wagons; i++) {
      const p = railPointAt(rt, t.s - i * (wl + TRAIN_WAGON_SPACING) * t.dir);
      if (!inView(p.x - wl, p.y - tw, p.x + wl, p.y + tw)) continue;
      const src = (i === 0 || i === TRAIN_CFG.wagons - 1) ? TRAIN_CFG.image : TRANSPORT_DIR + 'train_w2.png';
      const img = TRANS_SPRITES[src];
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.ang + (t.dir < 0 ? Math.PI : 0) + (i === TRAIN_CFG.wagons - 1 ? Math.PI : 0));
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(-wl / 2 + 3, -tw / 2 + 4, wl, tw);
      if (img) {
        ctx.drawImage(img, -wl / 2, -tw / 2, wl, tw);
      } else {
        ctx.fillStyle = '#20242e'; ctx.fillRect(-wl / 2, -tw / 2, wl, tw);
        ctx.strokeStyle = '#ff4757'; ctx.strokeRect(-wl / 2 + 0.5, -tw / 2 + 0.5, wl - 1, tw - 1);
        ctx.fillStyle = '#9aa3b2'; ctx.font = '6px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(src, 0, 3);
      }
      ctx.restore();
    }
  }
}
function drawTrams(vr) {
  const inView = (x1, y1, x2, y2) => x2 > vr.x1 && x1 < vr.x2 && y2 > vr.y1 && y1 < vr.y2;
  const wl = TRAM_CFG.length, tw = TRAM_CFG.width;
  const img = TRANS_SPRITES[TRAM_CFG.image];
  for (const tm of trams) {
    const rt = TRAM_ROUTES[tm.route];
    if (!rt) continue;
    for (let i = 0; i < TRAM_CFG.wagons; i++) {
      const p = tm.wagons[i];
      if (!p) continue;
      if (!inView(p.x - wl, p.y - tw, p.x + wl, p.y + tw)) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.ang);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(-wl / 2 + 3, -tw / 2 + 4, wl, tw);
      if (img) {
        ctx.drawImage(img, -wl / 2, -tw / 2, wl, tw);
      } else {
        ctx.fillStyle = '#dfe6ee'; ctx.fillRect(-wl / 2, -tw / 2, wl, tw);
        ctx.strokeStyle = '#2f6f4f'; ctx.lineWidth = 2; ctx.strokeRect(-wl / 2 + 1, -tw / 2 + 1, wl - 2, tw - 2);
        ctx.fillStyle = '#39506a'; ctx.fillRect(-wl / 2 + 6, -tw / 2 + 6, wl - 12, 8);
        ctx.fillStyle = '#39506a'; ctx.fillRect(-wl / 2 + 6, tw / 2 - 14, wl - 12, 8);
      }
      if (i === 0) {
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath(); ctx.arc(wl / 2 - 11, 0, 7, 0, TAU); ctx.fill();
        ctx.fillStyle = '#1b1e26'; ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(rt.num, wl / 2 - 11, 0.5);
      }
      ctx.restore();
    }
    ctx.fillStyle = '#0b0d12';
    for (let i = 0; i < TRAM_CFG.wagons - 1; i++) {
      const p = tm.wagons[i], q = tm.wagons[i + 1];
      if (!p || !q) continue;
      const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
      const ma = Math.atan2(q.y - p.y, q.x - p.x);
      if (!inView(mx - 12, my - 12, mx + 12, my + 12)) continue;
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(ma);
      ctx.fillRect(-5, -(tw - 8) / 2, 10, tw - 8);
      ctx.restore();
    }
  }
}
function drawTramRails(vr) {
  for (const rt of TRAM_ROUTES) {
    for (let i = 0; i < rt.pts.length - 1; i++) {
      const ax = rt.pts[i][0], ay = rt.pts[i][1], bx = rt.pts[i + 1][0], by = rt.pts[i + 1][1];
      if (Math.max(ax, bx) + 20 < vr.x1 || Math.min(ax, bx) - 20 > vr.x2 || Math.max(ay, by) + 20 < vr.y1 || Math.min(ay, by) - 20 > vr.y2) continue;
      const L = Math.max(1, Math.hypot(bx - ax, by - ay));
      const px = -(by - ay) / L * 7, py = (bx - ax) / L * 7;
      ctx.strokeStyle = '#5b5952'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ax + px, ay + py); ctx.lineTo(bx + px, by + py);
      ctx.moveTo(ax - px, ay - py); ctx.lineTo(bx - px, by - py);
      ctx.stroke();
    }
  }
}
function drawTramStops(vr) {
  for (const st of TRAM_STOPS) {
    if (!vr || st.x < vr.x1 - 20 || st.x > vr.x2 + 20 || st.y < vr.y1 - 24 || st.y > vr.y2 + 20) continue;
    ctx.fillStyle = '#20242e'; ctx.fillRect(st.x - 1.5, st.y - 12, 3, 14);
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(st.x, st.y - 15, 6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1b1e26'; ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('T', st.x, st.y - 12);
  }
}
function drawRails(vr) {
  for (const rt of RAIL_ROUTES) {
    for (let i = 0; i < rt.pts.length - 1; i++) {
      const ax = rt.pts[i][0], ay = rt.pts[i][1], bx = rt.pts[i + 1][0], by = rt.pts[i + 1][1];
      if (Math.max(ax, bx) + 20 < vr.x1 || Math.min(ax, bx) - 20 > vr.x2 || Math.max(ay, by) + 20 < vr.y1 || Math.min(ay, by) - 20 > vr.y2) continue;
      const L = Math.max(1, Math.hypot(bx - ax, by - ay));
      const px = -(by - ay) / L * 5, py = (bx - ax) / L * 5;
      ctx.strokeStyle = '#4a463f'; ctx.lineWidth = 26;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = '#7a756a'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax + px, ay + py); ctx.lineTo(bx + px, by + py);
      ctx.moveTo(ax - px, ay - py); ctx.lineTo(bx - px, by - py);
      ctx.stroke();
    }
  }
}
function roundRectPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ================= minimap ================= */
const mmc = document.getElementById('minimap');
const mmx = mmc.getContext('2d');
let MMS = 200 / W;
const mmStatic = document.createElement('canvas');
mmStatic.width = 200; mmStatic.height = Math.round(H * MMS);
function renderMinimapStatic() {
  MMS = 200 / W;
  mmStatic.width = 200; mmStatic.height = Math.max(1, Math.round(H * MMS));
  const c = mmStatic.getContext('2d');
  const s = MMS;
  c.fillStyle = '#1d3a52'; c.fillRect(0, 0, mmStatic.width, mmStatic.height);
  /* land: REAL Latvia border polygon from latvia.geojson */
  c.fillStyle = '#31502f';
  c.beginPath();
  c.moveTo(LV_BORDER[0][0] * s, LV_BORDER[0][1] * s);
  for (let i = 1; i < LV_BORDER.length; i++) c.lineTo(LV_BORDER[i][0] * s, LV_BORDER[i][1] * s);
  c.closePath(); c.fill();
  c.strokeStyle = '#1d3a52'; c.lineCap = 'round';
  for (const rv of RIVERS) {
    c.lineWidth = Math.max(1, rv.w * s);
    c.beginPath();
    c.moveTo(rv.pts[0][0] * s, rv.pts[0][1] * s);
    for (let i = 1; i < rv.pts.length; i++) c.lineTo(rv.pts[i][0] * s, rv.pts[i][1] * s);
    c.stroke();
  }
  c.lineCap = 'butt';
  c.fillStyle = '#d9c98d';
  c.fillRect(BEACH.x1 * s, BEACH.y1 * s, (BEACH.x2 - BEACH.x1) * s, (BEACH.y2 - BEACH.y1) * s);
  c.strokeStyle = '#6a655c'; c.lineWidth = 1;
  for (const rt of RAIL_ROUTES) {
    c.beginPath();
    c.moveTo(rt.pts[0][0] * s, rt.pts[0][1] * s);
    for (let i = 1; i < rt.pts.length; i++) c.lineTo(rt.pts[i][0] * s, rt.pts[i][1] * s);
    c.stroke();
  }
  c.strokeStyle = '#ffd23f'; c.lineWidth = 1;
  for (const rt of TRAM_ROUTES) {
    c.beginPath();
    c.moveTo(rt.pts[0][0] * s, rt.pts[0][1] * s);
    for (let i = 1; i < rt.pts.length; i++) c.lineTo(rt.pts[i][0] * s, rt.pts[i][1] * s);
    c.stroke();
  }
  c.fillStyle = '#ffd23f';
  for (const st of TRAM_STOPS) c.fillRect(st.x * s - 1, st.y * s - 1, 2, 2);
  c.fillStyle = '#4fa3ff';
  for (const sp of CAR_SHOPS) c.fillRect(sp.x * s - 2, sp.y * s - 2, 4, 4);
  c.fillStyle = '#b967ff';
  for (const sp of TUNING_SPOTS) c.fillRect(sp.x * s - 2, sp.y * s - 2, 4, 4);
  c.fillStyle = '#e8d9a0';
  for (const sp of ESTATE_SPOTS) c.fillRect(sp.x * s - 2, sp.y * s - 2, 4, 4);
  c.fillStyle = '#454a54';
  for (const r of roads) {
    if (r.o === 'v') c.fillRect((r.c - ROAD_HALF) * s, r.a * s, Math.max(1, ROAD_HALF * 2 * s), (r.b - r.a) * s);
    else c.fillRect(r.a * s, (r.c - ROAD_HALF) * s, (r.b - r.a) * s, Math.max(1, ROAD_HALF * 2 * s));
  }
  c.fillStyle = 'rgba(190,160,110,0.55)';
  for (const b of blocks) if (b.style === 'old') c.fillRect(b.x1 * s, b.y1 * s, (b.x2 - b.x1) * s, (b.y2 - b.y1) * s);
  c.textAlign = 'center';
  for (const city of CITIES) {
    c.fillStyle = '#e8b84a';
    c.beginPath(); c.arc(city.x * s, city.y * s, city.big ? 3 : 2, 0, TAU); c.fill();
    c.fillStyle = city.big ? '#ffffff' : 'rgba(255,255,255,0.85)';
    c.font = city.big ? 'bold 8px sans-serif' : '6px sans-serif';
    c.fillText(city.name, city.x * s, city.y * s - 4);
  }
  if (typeof edDrawMinimap === 'function') edDrawMinimap(c, s);
}
function renderMinimap() {
  mmx.clearRect(0, 0, mmc.width, mmc.height);
  mmx.drawImage(mmStatic, 0, 0);
  const s = MMS;
  for (const b of bizs) {
    mmx.fillStyle = b.owner === null ? '#9aa7bf' : b.owner === 'player' ? '#2ecc71' : GANGS[b.owner].color;
    const r = war && war.biz === b ? 3.5 : 2.5;
    mmx.fillRect(b.x * s - r, b.y * s - r, r * 2, r * 2);
  }
  mmx.fillStyle = '#2ecc71';
  for (const sp of ESTATE_SPOTS) {
    if (player.estates.includes(sp.id)) mmx.fillRect(sp.x * s - 3, sp.y * s - 3, 6, 6);
  }
  for (let i = 0; i < player.garage.length; i++) {
    const e = player.garage[i];
    if (!e || e.where === 'garage' || !e.pos) continue;
    if (vehicles.some(v => v.gid === i)) continue;
    mmx.fillStyle = '#ff9f1a';
    mmx.fillRect(e.pos.x * s - 2.5, e.pos.y * s - 2.5, 5, 5);
    mmx.strokeStyle = '#ffffff'; mmx.lineWidth = 0.8;
    mmx.strokeRect(e.pos.x * s - 2.5, e.pos.y * s - 2.5, 5, 5);
  }
  mmx.fillStyle = '#4fa3ff';
  for (const c of cops) mmx.fillRect(c.x * s - 1.5, c.y * s - 1.5, 3, 3);
  mmx.fillStyle = '#ff7f50';
  for (const f of fires) { mmx.beginPath(); mmx.arc(f.x * s, f.y * s, 3, 0, TAU); mmx.fill(); }
  if (war) {
    const b = war.biz;
    mmx.strokeStyle = Math.sin(elapsed * 8) > 0 ? '#fff' : '#ff4757';
    mmx.lineWidth = 1.5;
    mmx.strokeRect(b.x * s - 5, b.y * s - 5, 10, 10);
  }
  mmx.save();
  mmx.translate(player.x * s, player.y * s);
  mmx.rotate(player.angle + Math.PI / 2);
  mmx.fillStyle = '#fff';
  mmx.beginPath(); mmx.moveTo(0, -5); mmx.lineTo(3.6, 4); mmx.lineTo(-3.6, 4); mmx.closePath(); mmx.fill();
  mmx.restore();
}

/* ================= HUD ================= */
let hudT = 0;
function updateHud(dt) {
  hudT -= dt;
  if (hudT > 0) return;
  hudT = 0.12;
  ui.wallet.textContent = Math.round(player.wallet).toLocaleString('en-US');
  ui.bank.textContent = Math.round(player.bank).toLocaleString('en-US');
  ui.income.textContent = playerIncomePerMin();
  ui.biz.textContent = playerOwnedBizs().length;
  ui.stars.textContent = '★'.repeat(player.wanted) + '☆'.repeat(5 - player.wanted);
  const h = Math.floor(gameTime / 60), m = Math.floor(gameTime % 60);
  ui.clock.textContent = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  ui.job.textContent = JOB_BY_ID(player.job).name;
  ui.level.textContent = level();
  ui.barHp.style.width = clamp(player.hp / player.maxHp * 100, 0, 100) + '%';
  ui.barAp.style.width = clamp(player.ap, 0, 100) + '%';
}
