'use strict';
/* ============================================================
   RIGA RP — part 5: optional online sync (Supabase) + remote players
   ============================================================
   Enable by defining BEFORE the scripts load:
     <script>window.SUPABASE_URL = 'https://xxxx.supabase.co';
             window.SUPABASE_ANON_KEY = 'anon-key';
             window.SUPABASE_TABLE = 'riga_players'; // optional</script>
   Table (SQL editor):
     create table riga_players (
       id text primary key, nickname text,
       skin_id text, clothes_id text, direction text,
       x int, y int, is_moving boolean, t bigint);
   When not configured the game stays fully offline (localStorage only).
   Remote players are drawn with the EXACT same skin + clothes PNG sprites,
   same direction frames and walk animation, nickname above the head. */

const SB_URL = (typeof window.SUPABASE_URL === 'string' ? window.SUPABASE_URL : '').replace(/\/+$/, '');
const SB_KEY = typeof window.SUPABASE_ANON_KEY === 'string' ? window.SUPABASE_ANON_KEY : '';
const SB_TABLE = typeof window.SUPABASE_TABLE === 'string' ? window.SUPABASE_TABLE : 'riga_players';
const netOn = !!(SB_URL && SB_KEY);

const remotePlayers = new Map();

function sbHeaders() {
  return {
    'Content-Type': 'application/json',
    apikey: SB_KEY,
    Authorization: 'Bearer ' + SB_KEY,
    Prefer: 'resolution=merge-duplicates',
  };
}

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
      rp.nickname = r.nickname || r.id;
      rp.skin = SKINS[r.skin_id] ? r.skin_id : 'A';
      rp.clothes = CLOTHES[r.clothes_id] ? r.clothes_id : 'A';
      rp.dir = r.direction || 'down';
      rp.moving = !!r.is_moving;
      rp.seen = elapsed;
    }
    for (const [id, rp] of remotePlayers) {
      if (!seen.has(id) && elapsed - (rp.seen || 0) > 10) remotePlayers.delete(id);
    }
  } catch (e) {}
}

function netUpdate(dt) {
  for (const rp of remotePlayers.values()) {
    if (rp.tx != null) {
      rp.x = (rp.x == null) ? rp.tx : rp.x + (rp.tx - rp.x) * Math.min(1, dt * 8);
      rp.y = (rp.y == null) ? rp.ty : rp.y + (rp.ty - rp.y) * Math.min(1, dt * 8);
    }
    if (rp.moving) rp.walkTimer = (rp.walkTimer || 0) + dt;
    else rp.walkTimer = 0;
  }
}

function drawRemotePlayers() {
  if (!remotePlayers.size) return;
  for (const rp of remotePlayers.values()) {
    if (rp.x == null || rp.y == null) continue;
    drawCharSprite(rp.x, rp.y, rp.skin, rp.clothes, rp.dir, rp.moving, rp.walkTimer, rp.nickname, 0);
  }
}

if (netOn) {
  setInterval(netSend, 250);
  setInterval(netPoll, 400);
}
