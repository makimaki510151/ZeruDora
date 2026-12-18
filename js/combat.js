import { SKILLS } from "./data.js";

export const ARENA = { w: 960, h: 640, cx: 480, cy: 320, r: 214 };
const STEP = 1 / 60;
const BASE_SPEED = 172;

export function resistFactor(res) {
  return 1 - Math.max(0, Math.min(100, res || 0)) / 100;
}

export function potencyOf(power, res) {
  return (power || 0) * resistFactor(res);
}

export function speedOf(body) {
  const spd = body.stats?.spd || 0;
  let m = 1 + spd * 0.12;
  m *= 1 - 0.9 * Math.min(1, body.debuffs?.freeze?.potency || 0);
  m *= 1 - 0.48 * Math.min(1, body.debuffs?.pressure?.potency || 0);
  m *= 1 - 0.5 * Math.min(1, body.debuffs?.curse?.potency || 0);
  return BASE_SPEED * Math.max(0.1, m);
}

export function bodyRadius(body) {
  const pr = Math.min(1, body.debuffs?.pressure?.potency || 0);
  return 11 * (1 + 0.9 * pr);
}

export function enemyPos(enemy) {
  if (enemy?.inside) return { x: enemy.ix || 0, y: enemy.iy || 0 };
  const rad = ARENA.r + enemy.gap;
  return { x: Math.cos(enemy.ang) * rad, y: Math.sin(enemy.ang) * rad };
}

function clampBody(body) {
  const max = ARENA.r - bodyRadius(body) - 3;
  const dist = Math.hypot(body.x, body.y);
  if (dist > max && dist > 0) {
    body.x *= max / dist;
    body.y *= max / dist;
  }
}

export function stepBody(body, input, dt) {
  if (!body || body.dead || body.left || body.hp <= 0) return;
  let mx = input?.mx || 0;
  let my = input?.my || 0;
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  if ((body.debuffs?.confuse?.potency || 0) > 0.38) {
    mx = -mx;
    my = -my;
  }
  const sp = speedOf(body);
  body.x += mx * sp * dt;
  body.y += my * sp * dt;
  body.moving = len > 0.2;
  clampBody(body);
}

export function applyArenaForces(body, drift, hazards, dt) {
  if (!body || body.dead || body.left || body.hp <= 0) return;
  const step = Math.max(0, dt || 0);
  if (drift?.pull) {
    const dx = (drift.cx || 0) - body.x;
    const dy = (drift.cy || 0) - body.y;
    const dist = Math.hypot(dx, dy) || 1;
    const dir = drift.pull > 0 ? 1 : -1;
    const mag = Math.abs(drift.pull);
    body.x += (dx / dist) * dir * mag * step;
    body.y += (dy / dist) * dir * mag * step;
  } else if (drift) {
    body.x += (drift.x || 0) * step;
    body.y += (drift.y || 0) * step;
  }
  for (const h of hazards || []) {
    if (!h.pull || h.warn <= 0) continue;
    const dx = h.x - body.x;
    const dy = h.y - body.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1 || dist > h.pull) continue;
    const force = 88 * (1 - dist / h.pull);
    body.x += (dx / dist) * force * step;
    body.y += (dy / dist) * force * step;
  }
  clampBody(body);
}

function livingPlayers(state) {
  return state.players.filter((p) => !p.dead && !p.left && p.hp > 0);
}

function damageTakenMul(body) {
  let m = 1;
  m *= 1 + 2.6 * Math.min(1.4, body.debuffs?.vulnerable?.potency || 0);
  m *= 1 + 0.9 * Math.min(1.2, body.debuffs?.curse?.potency || 0);
  return m;
}

function attackScale(body) {
  let atk = body.stats?.atk || 8;
  atk *= 1 - 0.5 * Math.min(1, body.debuffs?.burn?.potency || 0);
  atk *= 1 - 0.55 * Math.min(1, body.debuffs?.curse?.potency || 0);
  atk *= body.bless || 1;
  return Math.max(1, atk);
}

function rateMul(body) {
  const seal = body.debuffs?.seal?.potency || 0;
  return Math.max(0.12, 1 / (1 + 3.2 * seal));
}

function activeSkill(body) {
  const seal = body.debuffs?.seal?.potency || 0;
  const id = seal > 0.42 ? "basic" : body.stats?.skill || "basic";
  return SKILLS[id] || SKILLS.basic;
}

function applyDebuff(body, id, power) {
  if (!id || !power) return;
  const pot = potencyOf(power, body.stats?.res?.[id] || 0);
  if (pot < 0.04) return;
  const prev = body.debuffs[id];
  const dur = id === "blind" ? 1.4 + 4.4 * Math.min(1, pot) : 4.8;
  body.debuffs[id] = {
    potency: Math.max(prev?.potency || 0, pot),
    time: Math.max(prev?.time || 0, dur),
  };
}

export function reviveNeedFor(downs) {
  return 36 * Math.max(1, downs || 1);
}

function knockDown(state, body) {
  body.hp = 0;
  if (state.players.filter((p) => !p.left).length <= 1) {
    body.dead = true;
    body.down = 0;
    return;
  }
  body.dead = false;
  body.downs = (body.downs || 0) + 1;
  body.revive = 0;
  body.reviveNeed = reviveNeedFor(body.downs);
  body.down = 16;
}

function reviveGain(state, ally, owner, gain, mark) {
  if (!owner || owner === ally.id || gain <= 0) return;
  if (ally.dead || ally.left || ally.hp > 0 || ally.down <= 0) return;
  ally.revive += gain;
  if (mark) state.floats.push({ x: ally.x, y: ally.y - 16, text: "＋", age: 0, color: "#9ff3e4" });
  if (ally.revive < (ally.reviveNeed || reviveNeedFor(ally.downs))) return;
  ally.down = 0;
  ally.hp = Math.max(1, Math.round(ally.maxHp * 0.35));
  ally.revive = 0;
  ally.hurt = 0.7;
  ally.debuffs = {};
  state.floats.push({ x: ally.x, y: ally.y - 18, text: "復活", age: 0, color: "#9ff3e4" });
}

function downedAllies(state, owner) {
  return state.players.filter((p) => p.id !== owner && !p.dead && !p.left && p.hp <= 0 && p.down > 0);
}

function hurtPlayer(state, body, dmg, debuff, power) {
  if (body.dead || body.left || body.hp <= 0 || body.hurt > 0) return;
  const amount = dmg * damageTakenMul(body);
  if (amount > 0) {
    body.hp -= amount;
    body.hurt = 0.52;
    state.floats.push({ x: body.x, y: body.y - 16, text: String(Math.max(1, Math.round(amount))), age: 0, color: "#ffe1c4" });
  }
  applyDebuff(body, debuff, power);
  if (body.hp <= 0) knockDown(state, body);
}

function hurtEnemy(state, enemy, amount, owner) {
  if (enemy.hp <= 0 || amount <= 0) return;
  enemy.hp -= amount;
  if (owner) state.hits.push(owner);
  if (enemy.hp <= 0) {
    enemy.hp = 0;
    enemy.deadAt = state.t;
  }
}

function nearestEnemy(state, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    const p = enemyPos(e);
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

function makeShot(body, skill, ang, x, y, dmgMul) {
  const speed = skill.speed || 420;
  const life = skill.life || (skill.explode ? 1.9 : skill.mine ? 2.6 : 1.45);
  return {
    x,
    y,
    vx: Math.cos(ang) * speed,
    vy: Math.sin(ang) * speed,
    head: ang,
    r: skill.size || 5,
    dmg: attackScale(body) * skill.dmg * dmgMul,
    life,
    life0: life,
    pierce: !!skill.pierce,
    homing: skill.homing || 0,
    explode: skill.explode || 0,
    bounce: skill.bounce || 0,
    spiral: skill.spiral || 0,
    wave: skill.wave || 0,
    waveT: 0,
    boomerang: skill.boomerang ? 1 : 0,
    split: skill.split || 0,
    chain: skill.chain || 0,
    slow: skill.slow || 0,
    mine: skill.mine ? 1 : 0,
    planted: false,
    mineAcc: 0,
    owner: body.id,
    color: body.color,
    hit: new Set(),
  };
}

function spawnShots(state, body, skill, aim) {
  const pellets = skill.pellets || 1;
  const angles = [];
  for (let i = 0; i < pellets; i++) {
    let ang = aim;
    if (pellets > 1) ang += (i - (pellets - 1) / 2) * ((skill.spread || 0) / Math.max(1, pellets - 1));
    angles.push(ang);
  }
  if (skill.back) angles.push(aim + Math.PI);
  for (const ang of angles) state.shots.push(makeShot(body, skill, ang, body.x, body.y, 1));
}

function coolFire(state, body, skill, aim, step) {
  body.fireCd -= step;
  if (body.fireCd <= 0) {
    spawnShots(state, body, skill, aim);
    body.fireCd = skill.cd / rateMul(body);
  }
}

const ORBIT_REACH = ARENA.r;
const ORBIT_RING = 34;

function placeBlades(p, aim) {
  const reach = Math.min(ORBIT_REACH, Math.max(0, p.input.reach || 0));
  const fx = p.x + Math.cos(aim) * reach;
  const fy = p.y + Math.sin(aim) * reach;
  const spin = p.orbitAng || 0;
  const blades = [];
  for (let i = 0; i < 3; i++) {
    const a = spin + (i * Math.PI * 2) / 3;
    blades.push({
      x: fx + Math.cos(a) * ORBIT_RING,
      y: fy + Math.sin(a) * ORBIT_RING,
      fx,
      fy,
    });
  }
  return blades;
}

function stepShot(state, shot, step) {
  if (shot.mine && !shot.planted && Math.hypot(shot.x, shot.y) >= ARENA.r + 6) {
    shot.planted = true;
    shot.vx = 0;
    shot.vy = 0;
    shot.life = 2.3;
  }
  if (shot.planted) {
    shot.mineAcc += step;
    if (shot.mineAcc >= 0.42) {
      shot.mineAcc = 0;
      for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        const ep = enemyPos(e);
        if (Math.hypot(ep.x - shot.x, ep.y - shot.y) <= 40 + e.hitR) hurtEnemy(state, e, shot.dmg * 0.45, shot.owner);
      }
      for (const ally of downedAllies(state, shot.owner)) {
        if (Math.hypot(ally.x - shot.x, ally.y - shot.y) <= 40 + bodyRadius(ally)) reviveGain(state, ally, shot.owner, 12, true);
      }
    }
    return;
  }
  if (shot.homing) {
    const e = nearestEnemy(state, shot.x, shot.y);
    if (e) {
      const ep = enemyPos(e);
      const desired = Math.atan2(ep.y - shot.y, ep.x - shot.x);
      const current = Math.atan2(shot.vy, shot.vx);
      let diff = desired - current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxTurn = shot.homing * step;
      const next = current + Math.max(-maxTurn, Math.min(maxTurn, diff));
      const sp = Math.hypot(shot.vx, shot.vy);
      shot.vx = Math.cos(next) * sp;
      shot.vy = Math.sin(next) * sp;
      shot.head = next;
    }
  }
  if (shot.spiral) {
    const a = Math.atan2(shot.vy, shot.vx) + shot.spiral * step;
    const sp = Math.hypot(shot.vx, shot.vy);
    shot.vx = Math.cos(a) * sp;
    shot.vy = Math.sin(a) * sp;
  }
  if (shot.wave) {
    shot.waveT += step * 7;
    const sp = Math.hypot(shot.vx, shot.vy);
    const a = shot.head + Math.sin(shot.waveT) * shot.wave;
    shot.vx = Math.cos(a) * sp;
    shot.vy = Math.sin(a) * sp;
  }
  shot.x += shot.vx * step;
  shot.y += shot.vy * step;
  const rad = Math.hypot(shot.x, shot.y) || 1;
  if (shot.bounce > 0 && rad > ARENA.r + 36) {
    const nx = shot.x / rad;
    const ny = shot.y / rad;
    const dot = shot.vx * nx + shot.vy * ny;
    if (dot > 0) {
      shot.vx -= 2 * dot * nx;
      shot.vy -= 2 * dot * ny;
      shot.head = Math.atan2(shot.vy, shot.vx);
      shot.bounce -= 1;
      const pull = ARENA.r + 24;
      shot.x = nx * pull;
      shot.y = ny * pull;
    }
  }
  if (shot.boomerang && shot.life < shot.life0 * 0.46) {
    shot.boomerang = 0;
    shot.vx *= -1;
    shot.vy *= -1;
    shot.head = Math.atan2(shot.vy, shot.vx);
    shot.hit = new Set();
  }
}

function onShotHit(state, shot, enemy) {
  if (shot.slow) enemy.slowUntil = state.t + shot.slow;
  if (shot.chain) {
    let near = null;
    let best = 220;
    const ep = enemyPos(enemy);
    for (const other of state.enemies) {
      if (other === enemy || other.hp <= 0) continue;
      const op = enemyPos(other);
      const d = Math.hypot(op.x - ep.x, op.y - ep.y);
      if (d < best) {
        best = d;
        near = other;
      }
    }
    if (near) hurtEnemy(state, near, shot.dmg * shot.chain, shot.owner);
  }
  if (shot.split) {
    const tangent = Math.atan2(shot.vy, shot.vx) + Math.PI / 2;
    for (const ang of [tangent, tangent + Math.PI]) {
      state.shots.push({
        x: shot.x,
        y: shot.y,
        vx: Math.cos(ang) * 340,
        vy: Math.sin(ang) * 340,
        head: ang,
        r: 4,
        dmg: shot.dmg * shot.split,
        life: 0.42,
        life0: 0.42,
        pierce: false,
        homing: 0,
        explode: 0,
        bounce: 0,
        spiral: 0,
        wave: 0,
        waveT: 0,
        boomerang: 0,
        split: 0,
        chain: 0,
        slow: 0,
        mine: 0,
        planted: false,
        mineAcc: 0,
        owner: shot.owner,
        color: shot.color,
        hit: new Set([enemy.id]),
      });
    }
  }
}

function explode(state, shot) {
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    const p = enemyPos(e);
    const dist = Math.hypot(p.x - shot.x, p.y - shot.y);
    const reach = shot.explode + e.hitR;
    if (dist <= reach) {
      const fall = 1 - 0.6 * (dist / reach);
      hurtEnemy(state, e, shot.dmg * fall, shot.owner);
    }
  }
  for (const ally of downedAllies(state, shot.owner)) {
    if (shot.revived?.has(ally.id)) continue;
    if (Math.hypot(ally.x - shot.x, ally.y - shot.y) <= shot.explode + bodyRadius(ally)) {
      reviveGain(state, ally, shot.owner, 12, true);
    }
  }
  state.booms.push({ x: shot.x, y: shot.y, r: shot.explode, age: 0 });
}

function touchRevive(state, shot) {
  if (!shot.owner) return;
  shot.revived = shot.revived || new Set();
  for (const ally of downedAllies(state, shot.owner)) {
    if (shot.revived.has(ally.id)) continue;
    if (Math.hypot(shot.x - ally.x, shot.y - ally.y) <= shot.r + bodyRadius(ally) + 4) {
      shot.revived.add(ally.id);
      reviveGain(state, ally, shot.owner, 12, true);
    }
  }
}

function beamHits(body, ally, aim) {
  const dx = ally.x - body.x;
  const dy = ally.y - body.y;
  const dist = Math.hypot(dx, dy) || 1;
  const ang = Math.atan2(dy, dx);
  let diff = ang - aim;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const lateral = Math.abs(Math.sin(diff)) * dist;
  return Math.cos(diff) > 0 && lateral < bodyRadius(ally) + 12 && dist < ARENA.r + 30;
}

function fireGun(state, enemy, g) {
  const pos = enemyPos(enemy);
  const targets = livingPlayers(state);
  if (!targets.length && g.kind !== "ring" && g.kind !== "gaps" && g.kind !== "spiral") return;
  const target = targets.length ? targets[Math.floor(state.rng() * targets.length)] : null;
  const aim = target ? Math.atan2(target.y - pos.y, target.x - pos.x) : g.spin || 0;
  const make = (x, y, ang) => {
    state.bullets.push({
      x,
      y,
      vx: Math.cos(ang) * g.speed,
      vy: Math.sin(ang) * g.speed,
      r: g.r || 6,
      dmg: g.dmg,
      debuff: g.debuff,
      power: g.power || 0,
      life: g.life || 4.5,
      color: g.debuff ? null : "#f4efe4",
      shape: g.debuff || "core",
    });
  };
  if (g.kind === "aimed") {
    make(pos.x, pos.y, aim);
  } else if (g.kind === "spread") {
    const n = g.n || 3;
    for (let i = 0; i < n; i++) {
      const ang = aim + (i - (n - 1) / 2) * (g.spread || 0.3);
      make(pos.x, pos.y, ang);
    }
  } else if (g.kind === "ring") {
    const n = g.n || 10;
    for (let i = 0; i < n; i++) make(pos.x, pos.y, g.spin + (i / n) * Math.PI * 2);
  } else if (g.kind === "spiral") {
    const n = g.n || 2;
    for (let i = 0; i < n; i++) make(pos.x, pos.y, g.spin + (i * Math.PI * 2) / n);
    g.spin += g.turn || 0.35;
  } else if (g.kind === "gaps") {
    const n = g.n || 18;
    const gapAt = g.spin || 0;
    const gap = g.gap || 0.6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      let d = a - gapAt;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) < gap) continue;
      const rad = ARENA.r - 6;
      make(Math.cos(a) * rad, Math.sin(a) * rad, a + Math.PI);
    }
    g.spin += g.turn || 0.4;
  }
  if (state.bullets.length > 240) state.bullets.splice(0, state.bullets.length - 240);
}

function copyGuns(guns, rng) {
  return (guns || []).map((g) => ({
    ...g,
    acc: -(0.35 + rng() * 0.75),
    spin: rng() * Math.PI * 2,
  }));
}

const BOSS_MOVE = {
  shade1: [
    { orbit: 0.2, gap: 76 },
    { orbit: 0, gap: 108 },
    { orbit: 0.11, gap: 92 },
    { orbit: 0, gap: 40 },
  ],
  shade2: [
    { orbit: 0, gap: 78 },
    { orbit: 0, gap: 78 },
    { orbit: 0, gap: 78 },
    { orbit: 0, gap: 70 },
  ],
  shade3: [
    { orbit: 0.38, gap: 70 },
    { orbit: 0, gap: 62 },
    { orbit: -0.34, gap: 84 },
    { orbit: 0.8, gap: 58 },
  ],
};

function scaledDmg(enemy, n) {
  return Math.round(n * (enemy.dmgScale || 1) * 10) / 10;
}

function bossTarget(state) {
  const targets = livingPlayers(state);
  if (!targets.length) return null;
  return targets[Math.floor(state.rng() * targets.length)];
}

function spawnBullet(state, x, y, ang, opt) {
  state.bullets.push({
    x,
    y,
    vx: Math.cos(ang) * opt.speed,
    vy: Math.sin(ang) * opt.speed,
    r: opt.r || 6,
    dmg: opt.dmg,
    debuff: opt.debuff || null,
    power: opt.power || 0,
    life: opt.life || 5.2,
    color: opt.debuff ? null : "#f4efe4",
    shape: opt.debuff || "core",
  });
  if (state.bullets.length > 420) state.bullets.splice(0, state.bullets.length - 420);
}

function debuffCurtain(state, enemy, step, opts) {
  if (!opts || enemy.clock < (opts.delay || 0)) return;
  enemy.veilAcc = (enemy.veilAcc || 0) + step;
  if (enemy.veilAcc < opts.every) return;
  enemy.veilAcc -= opts.every;
  const shot = {
    speed: opts.speed,
    dmg: 0,
    r: opts.r || 5,
    debuff: opts.debuff,
    power: opts.power,
    life: opts.life || 6.2,
  };
  if (opts.kind === "fan") {
    aimedShot(state, enemy, { ...shot, n: opts.n, spread: opts.spread });
    return;
  }
  const count = opts.n;
  const gapAt = enemy.veilSpin || 0;
  const gap = opts.gap || 0.45;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + gapAt * 0.15;
    let d = a - gapAt;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) < gap / 2) continue;
    const rad = ARENA.r - 8;
    spawnBullet(state, Math.cos(a) * rad, Math.sin(a) * rad, a + Math.PI, shot);
  }
  enemy.veilSpin = gapAt + (opts.turn || 0.32);
}

function addHazard(state, h) {
  state.hazards.push({
    owner: h.owner,
    kind: h.kind,
    x: h.x || 0,
    y: h.y || 0,
    r: h.r != null ? h.r : h.r0 || 0,
    r0: h.r0 || 0,
    r1: h.r1 || 0,
    ang: h.ang || 0,
    half: h.half || 0,
    warn: h.warn || 0,
    warn0: h.warn || 0.01,
    life: h.life || 0,
    life0: h.life || 0.01,
    spin: h.spin || 0,
    dmg: h.dmg || 0,
    debuff: h.debuff || null,
    power: h.power || 0,
    pull: h.pull || 0,
    color: h.color || "#e6d3a1",
  });
}

function aimedShot(state, enemy, opt) {
  const target = bossTarget(state);
  if (!target) return;
  const pos = enemyPos(enemy);
  const aim = Math.atan2(target.y - pos.y, target.x - pos.x);
  const n = opt.n || 1;
  for (let i = 0; i < n; i++) {
    const ang = n === 1 ? aim : aim + (i - (n - 1) / 2) * (opt.spread || 0.4);
    spawnBullet(state, pos.x, pos.y, ang, opt);
  }
}

const SHADE2_CURTAIN = {
  kind: "fan",
  every: 0.46,
  n: 9,
  spread: 0.24,
  speed: 132,
  debuff: "confuse",
  power: 0.7,
  delay: 0.55,
  r: 5,
  life: 5.4,
};

function shade2Barrage(state, enemy, step, spec) {
  enemy.barrageAcc = (enemy.barrageAcc || 0) + step;
  if (enemy.clock < (spec.delay || 0)) return;
  if (enemy.barrageAcc < spec.every) return;
  enemy.barrageAcc -= spec.every;
  enemy.barrageSpin = (enemy.barrageSpin || 0) + spec.turn;
  const pos = enemyPos(enemy);
  const n = spec.n;
  const spread = spec.spread;
  for (let i = 0; i < n; i++) {
    const ang = enemy.barrageSpin + (i - (n - 1) / 2) * spread;
    shotFrom(state, pos.x, pos.y, ang, {
      speed: spec.speed,
      dmg: scaledDmg(enemy, spec.dmg),
      r: spec.r || 6.5,
      life: spec.life || 4.4,
    });
  }
  if (!spec.twin) return;
  const rad = ARENA.r + enemy.gap;
  const twin = { x: Math.cos(enemy.ang + Math.PI) * rad, y: Math.sin(enemy.ang + Math.PI) * rad };
  for (let i = 0; i < n; i++) {
    const ang = enemy.barrageSpin + Math.PI + (i - (n - 1) / 2) * spread;
    shotFrom(state, twin.x, twin.y, ang, {
      speed: spec.speed * 0.92,
      dmg: scaledDmg(enemy, spec.dmg),
      r: spec.r || 6.5,
      life: spec.life || 4.4,
    });
  }
}

function keepInArena(enemy, pad) {
  const max = ARENA.r - pad;
  const dist = Math.hypot(enemy.ix || 0, enemy.iy || 0);
  if (dist > max && dist > 0) {
    enemy.ix *= max / dist;
    enemy.iy *= max / dist;
  }
}

function shotFrom(state, x, y, ang, opt) {
  spawnBullet(state, x, y, ang, opt);
}

function patternEcho(state, enemy, step) {
  enemy.trail = enemy.trail || [];
  enemy.trailAcc = (enemy.trailAcc || 0) + step;
  if (enemy.trailAcc >= 0.18) {
    enemy.trailAcc = 0;
    for (const p of livingPlayers(state)) enemy.trail.push({ id: p.id, x: p.x, y: p.y, t: state.t });
  }
  enemy.trail = enemy.trail.filter((s) => state.t - s.t < 1.8);
  enemy.echoAcc = (enemy.echoAcc || 0) + step;
  if (enemy.clock > 0.35 && enemy.echoAcc >= 0.62) {
    enemy.echoAcc = 0;
    for (const p of livingPlayers(state)) {
      let past = null;
      for (const sample of enemy.trail) {
        if (sample.id === p.id && state.t - sample.t >= 1.05) past = sample;
      }
      if (!past) continue;
      const crowded = state.hazards.some((h) => h.owner === enemy.id && h.kind === "disk" && Math.hypot(h.x - past.x, h.y - past.y) < 18);
      if (crowded) continue;
      addHazard(state, {
        owner: enemy.id,
        kind: "disk",
        x: past.x,
        y: past.y,
        r: 28,
        warn: 0.88,
        life: 0.72,
        dmg: scaledDmg(enemy, 11),
        debuff: "bleed",
        power: 0.42,
        color: enemy.color,
      });
    }
  }
}

function patternThrone(state, enemy, step) {
  let throne = state.hazards.find((h) => h.owner === enemy.id && h.kind === "throne");
  if (!throne) {
    addHazard(state, {
      owner: enemy.id,
      kind: "throne",
      x: 0,
      y: 0,
      r: 34,
      warn: 1.05,
      life: 90,
      dmg: scaledDmg(enemy, 12),
      color: enemy.color,
    });
    throne = state.hazards[state.hazards.length - 1];
  }
  const slot = Math.floor(enemy.clock / 2.8);
  if (enemy.slot !== slot) {
    enemy.slot = slot;
    addHazard(state, {
      owner: enemy.id,
      kind: "band",
      r0: 132,
      r1: 230,
      warn: 0.95,
      life: 1.05,
      dmg: scaledDmg(enemy, 10),
      color: enemy.color,
    });
  }
  enemy.shotAcc = (enemy.shotAcc || 0) + step;
  if (enemy.clock > 1.15 && enemy.shotAcc >= 0.38) {
    enemy.shotAcc = 0;
    enemy.spin = (enemy.spin || 0) + 0.46;
    for (let i = 0; i < 3; i++) {
      shotFrom(state, 0, 0, enemy.spin + (i * Math.PI * 2) / 3, {
        speed: 86,
        dmg: scaledDmg(enemy, 9),
        r: 6,
        debuff: "bleed",
        power: 0.4,
        life: 4.6,
      });
    }
  }
  if (throne.warn <= 0) throne.life = Math.max(throne.life, 2);
}

function patternCoronation(state, enemy, step) {
  let spokes = state.hazards.filter((h) => h.owner === enemy.id && h.kind === "spoke");
  if (spokes.length < 3) {
    const base = enemy.ang || 0;
    for (let i = 0; i < 3; i++) {
      addHazard(state, {
        owner: enemy.id,
        kind: "spoke",
        ang: base + (i * Math.PI * 2) / 3,
        half: 0.36,
        spin: 0.58,
        warn: 0.95,
        life: 90,
        dmg: scaledDmg(enemy, 12),
        color: enemy.color,
      });
    }
    spokes = state.hazards.filter((h) => h.owner === enemy.id && h.kind === "spoke");
  }
  const beat = enemy.clock % 4.4;
  const turning = beat > 0.55;
  const dir = Math.floor(enemy.clock / 4.4) % 2 === 0 ? 1 : -1;
  for (const spoke of spokes) {
    spoke.spin = turning ? dir * 0.62 : 0;
    if (spoke.warn <= 0) spoke.life = Math.max(spoke.life, 2);
  }
  enemy.echoAcc = (enemy.echoAcc || 0) + step;
  if (enemy.echoAcc >= 1.35) {
    enemy.echoAcc = 0;
    const target = bossTarget(state);
    if (target) {
      addHazard(state, {
        owner: enemy.id,
        kind: "disk",
        x: target.x,
        y: target.y,
        r: 26,
        warn: 0.9,
        life: 0.6,
        dmg: scaledDmg(enemy, 10),
        color: enemy.color,
      });
    }
  }
}

function patternGaze(state, enemy, step) {
  const cycle = 2.35;
  const slot = Math.floor(enemy.clock / cycle);
  const t = enemy.clock - slot * cycle;
  if (enemy.slot !== slot) {
    enemy.slot = slot;
    enemy.shotDone = false;
    enemy.gazes = livingPlayers(state).map((p) => ({ id: p.id, ang: p.input.aim || 0, x: p.x, y: p.y }));
    for (const gaze of enemy.gazes) {
      addHazard(state, {
        owner: enemy.id,
        kind: "gaze",
        x: gaze.x,
        y: gaze.y,
        ang: gaze.ang,
        r: ARENA.r,
        warn: 0.92,
        life: 0.28,
        dmg: 0,
        color: enemy.color,
      });
    }
  }
  if (!enemy.shotDone) {
    const marks = state.hazards.filter((h) => h.owner === enemy.id && h.kind === "gaze");
    livingPlayers(state).forEach((p, i) => {
      const mark = marks[i];
      if (!mark) return;
      mark.x = p.x;
      mark.y = p.y;
      mark.ang = p.input.aim || 0;
    });
  }
  if (!enemy.shotDone && t >= 0.92) {
    enemy.shotDone = true;
    for (const p of livingPlayers(state)) {
      const ang = p.input.aim || 0;
      const rad = ARENA.r - 8;
      for (let i = -3; i <= 3; i++) {
        shotFrom(state, Math.cos(ang) * rad, Math.sin(ang) * rad, ang + Math.PI + i * 0.1, {
          speed: 176,
          dmg: scaledDmg(enemy, 11),
          r: 6.5,
          life: 4.2,
        });
      }
    }
  }
  debuffCurtain(state, enemy, step, SHADE2_CURTAIN);
  shade2Barrage(state, enemy, step, { every: 0.3, n: 5, spread: 0.16, speed: 168, dmg: 9, turn: 0.58, delay: 0.4 });
}

function patternWell(state, enemy, step) {
  const cycle = 2.9;
  const slot = Math.floor(enemy.clock / cycle);
  if (enemy.slot !== slot) {
    enemy.slot = slot;
    const target = bossTarget(state);
    const base = target ? Math.atan2(target.y, target.x) : 0;
    for (let i = 0; i < 2; i++) {
      const a = base + Math.PI * (0.7 + i * 0.55);
      const rad = 96 + i * 28;
      addHazard(state, {
        owner: enemy.id,
        kind: "disk",
        x: Math.cos(a) * rad,
        y: Math.sin(a) * rad,
        r: 32,
        pull: 118,
        warn: 1.05,
        life: 0.7,
        dmg: scaledDmg(enemy, 12),
        debuff: "confuse",
        power: 0.55,
        color: enemy.color,
      });
    }
  }
  for (const well of state.hazards) {
    if (well.owner !== enemy.id || well.kind !== "disk" || well.opened || well.warn > 0) continue;
    well.opened = true;
    for (let i = 0; i < 14; i++) {
      shotFrom(state, well.x, well.y, (i / 14) * Math.PI * 2, {
        speed: 148,
        dmg: scaledDmg(enemy, 11),
        r: 6.5,
        life: 2.6,
      });
    }
  }
  debuffCurtain(state, enemy, step, SHADE2_CURTAIN);
  shade2Barrage(state, enemy, step, { every: 0.24, n: 6, spread: 0.14, speed: 176, dmg: 10, turn: 0.5, delay: 0.25 });
}

function patternTwin(state, enemy, step) {
  const rad = ARENA.r + enemy.gap;
  let twin = state.hazards.find((h) => h.owner === enemy.id && h.kind === "twin");
  if (!twin) {
    addHazard(state, {
      owner: enemy.id,
      kind: "twin",
      x: Math.cos(enemy.ang + Math.PI) * rad,
      y: Math.sin(enemy.ang + Math.PI) * rad,
      r: 22,
      warn: 0,
      life: 90,
      dmg: 0,
      color: enemy.color,
    });
    twin = state.hazards[state.hazards.length - 1];
  }
  twin.x = Math.cos(enemy.ang + Math.PI) * rad;
  twin.y = Math.sin(enemy.ang + Math.PI) * rad;
  twin.life = Math.max(twin.life, 2);
  const cycle = 3.15;
  const slot = Math.floor(enemy.clock / cycle);
  const t = enemy.clock - slot * cycle;
  if (enemy.slot !== slot) {
    enemy.slot = slot;
    enemy.shotDone = false;
    addHazard(state, {
      owner: enemy.id,
      kind: "mark",
      x: twin.x,
      y: twin.y,
      r: 20,
      warn: 0,
      life: 0.95,
      dmg: 0,
      color: enemy.color,
    });
  }
  if (!enemy.shotDone && t >= 0.95) {
    enemy.shotDone = true;
    enemy.ang += Math.PI;
    const pos = enemyPos(enemy);
    const twinPos = { x: Math.cos(enemy.ang + Math.PI) * rad, y: Math.sin(enemy.ang + Math.PI) * rad };
    const target = bossTarget(state);
    if (target) {
      const aim = Math.atan2(target.y - pos.y, target.x - pos.x);
      const aim2 = Math.atan2(target.y - twinPos.y, target.x - twinPos.x);
      for (let i = -3; i <= 3; i++) {
        shotFrom(state, pos.x, pos.y, aim + i * 0.14, {
          speed: 168,
          dmg: scaledDmg(enemy, 11),
          r: 6.5,
          life: 4.2,
        });
        shotFrom(state, twinPos.x, twinPos.y, aim2 + i * 0.14, {
          speed: 154,
          dmg: scaledDmg(enemy, 11),
          r: 6.5,
          life: 4.2,
        });
      }
    }
  }
  debuffCurtain(state, enemy, step, { ...SHADE2_CURTAIN, every: 0.58 });
  shade2Barrage(state, enemy, step, { every: 0.34, n: 4, spread: 0.18, speed: 160, dmg: 10, turn: 0.46, delay: 0.3, twin: true });
}

function tideSpiral(state, enemy, step, opts) {
  enemy.shotAcc = (enemy.shotAcc || 0) + step;
  if (enemy.clock > 1.2 && enemy.shotAcc >= opts.shot) {
    enemy.shotAcc = 0;
    const pos = enemyPos(enemy);
    for (let i = 0; i < opts.n; i++) {
      spawnBullet(state, pos.x, pos.y, (enemy.spin || 0) + (i * Math.PI * 2) / opts.n, {
        speed: opts.speed,
        dmg: scaledDmg(enemy, 3),
        r: 5.5,
        debuff: "pressure",
        power: 0.35,
        life: 5.4,
      });
    }
    enemy.spin = (enemy.spin || 0) + opts.turn;
  }
}

function patternUndertow(state, enemy, step) {
  const pos = enemyPos(enemy);
  const len = Math.hypot(pos.x, pos.y) || 1;
  state.drift = { x: (pos.x / len) * 74, y: (pos.y / len) * 74, pull: 0 };
  const slot = Math.floor(enemy.clock / 3.2);
  if (enemy.slot !== slot) {
    enemy.slot = slot;
    addHazard(state, {
      owner: enemy.id,
      kind: "band",
      r0: 126,
      r1: 230,
      warn: 1.05,
      life: 1.45,
      dmg: scaledDmg(enemy, 10),
      color: enemy.color,
    });
  }
  tideSpiral(state, enemy, step, { shot: 0.7, speed: 84, turn: 0.55, n: 4 });
}

function patternDive(state, enemy, step) {
  if (!enemy.inside) {
    const pos = { x: Math.cos(enemy.ang) * (ARENA.r + enemy.gap), y: Math.sin(enemy.ang) * (ARENA.r + enemy.gap) };
    enemy.inside = true;
    enemy.ix = pos.x * 0.62;
    enemy.iy = pos.y * 0.62;
    enemy.diveMode = "swim";
    enemy.swim = 0;
  }
  const target = bossTarget(state);
  if (enemy.diveMode === "swim") {
    const tx = target ? target.x : 0;
    const ty = target ? target.y : 0;
    const dx = tx - enemy.ix;
    const dy = ty - enemy.iy;
    const dist = Math.hypot(dx, dy) || 1;
    const spd = 92;
    enemy.ix += (dx / dist) * spd * step;
    enemy.iy += (dy / dist) * spd * step;
    keepInArena(enemy, 30);
    enemy.swim += step;
    if (enemy.swim >= 2.15) {
      enemy.diveMode = "rise";
      enemy.swim = 0;
      addHazard(state, {
        owner: enemy.id,
        kind: "disk",
        x: enemy.ix,
        y: enemy.iy,
        r: 40,
        warn: 0.95,
        life: 0.55,
        dmg: scaledDmg(enemy, 13),
        color: enemy.color,
      });
    }
  } else if (enemy.diveMode === "rise") {
    enemy.swim += step;
    if (enemy.swim >= 0.95) {
      enemy.diveMode = "surface";
      enemy.swim = 0;
      if (target) {
        const aim = Math.atan2(target.y - enemy.iy, target.x - enemy.ix);
        for (let i = -1; i <= 1; i++) {
          shotFrom(state, enemy.ix, enemy.iy, aim + i * 0.28, {
            speed: 128,
            dmg: scaledDmg(enemy, 8),
            r: 6,
            debuff: "blind",
            power: 0.7,
            life: 3.6,
          });
        }
      }
    }
  } else {
    enemy.swim += step;
    if (enemy.swim >= 1.25) {
      enemy.diveMode = "swim";
      enemy.swim = 0;
    }
  }
}

function patternWhirl(state, enemy, step) {
  enemy.inside = false;
  state.drift = { pull: 44, cx: 0, cy: 0 };
  const slot = Math.floor(enemy.clock / 3.6);
  if (enemy.slot !== slot) {
    enemy.slot = slot;
    const outer = slot % 2 === 0;
    addHazard(state, {
      owner: enemy.id,
      kind: "band",
      r0: outer ? 124 : 0,
      r1: outer ? 230 : 86,
      warn: 1.0,
      life: 1.2,
      dmg: scaledDmg(enemy, 10),
      color: enemy.color,
    });
  }
  tideSpiral(state, enemy, step, { shot: 0.62, speed: 90, turn: 0.5, n: 5 });
  let sector = state.hazards.find((h) => h.owner === enemy.id && h.kind === "sector");
  if (!sector) {
    const target = bossTarget(state);
    const pos = enemyPos(enemy);
    const away = target ? Math.atan2(target.y - pos.y, target.x - pos.x) + Math.PI : Math.PI;
    addHazard(state, {
      owner: enemy.id,
      kind: "sector",
      x: pos.x,
      y: pos.y,
      ang: away,
      half: 0.3,
      spin: 0.5,
      warn: 0.8,
      life: 90,
      dmg: scaledDmg(enemy, 11),
      color: enemy.color,
    });
    sector = state.hazards[state.hazards.length - 1];
  }
  if (sector.warn <= 0) sector.life = Math.max(sector.life, 2);
  enemy.poolAcc = (enemy.poolAcc || 0) + step;
  if (enemy.poolAcc < 2.5) return;
  enemy.poolAcc = 0;
  const target = bossTarget(state);
  if (!target) return;
  const dist = Math.hypot(target.x, target.y);
  const ang = (dist < 18 ? 0.4 : Math.atan2(target.y, target.x)) + 1.2;
  const rad = Math.min(ARENA.r - 56, Math.max(70, dist));
  addHazard(state, {
    owner: enemy.id,
    kind: "disk",
    x: Math.cos(ang) * rad,
    y: Math.sin(ang) * rad,
    r: 30,
    warn: 0.88,
    life: 1.6,
    dmg: scaledDmg(enemy, 8),
    debuff: "poison",
    power: 0.7,
    color: enemy.color,
  });
}

function patternRuin(state, enemy, step) {
  if (!enemy.inside) {
    enemy.inside = true;
    enemy.ix = 0;
    enemy.iy = 0;
    enemy.spin = enemy.ang || 0;
  }
  enemy.shotAcc = (enemy.shotAcc || 0) + step;
  if (enemy.clock < 0.15 || enemy.shotAcc < 0.48) return;
  enemy.shotAcc = 0;
  enemy.spin += 0.62;
  const n = 16;
  const gap = 0.72;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + enemy.spin;
    let d = a - enemy.spin;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) < gap / 2) continue;
    shotFrom(state, 0, 0, a, {
      speed: 128,
      dmg: scaledDmg(enemy, 8),
      r: 6,
      debuff: "bleed",
      power: 0.28,
      life: 2.6,
    });
  }
}

function patternFrenzy(state, enemy, step) {
  shade2Barrage(state, enemy, step, { every: 0.26, n: 4, spread: 0.16, speed: 184, dmg: 8, turn: 0.78, delay: 0.12, twin: true });
}

function patternThrash(state, enemy, step) {
  enemy.inside = false;
  state.drift = { pull: 58, cx: 0, cy: 0 };
  let sector = state.hazards.find((h) => h.owner === enemy.id && h.kind === "sector");
  if (!sector) {
    addHazard(state, {
      owner: enemy.id,
      kind: "sector",
      x: 0,
      y: 0,
      ang: enemy.ang || 0,
      half: 0.55,
      spin: 1.05,
      warn: 0.55,
      life: 90,
      dmg: scaledDmg(enemy, 12),
      color: enemy.color,
    });
    sector = state.hazards[state.hazards.length - 1];
  }
  if (sector.warn <= 0) sector.life = Math.max(sector.life, 2);
  tideSpiral(state, enemy, step, { shot: 0.42, speed: 104, turn: 0.66, n: 5 });
}

const BOSS_PATTERNS = {
  echo: (state, enemy, step) => patternEcho(state, enemy, step),
  throne: (state, enemy, step) => patternThrone(state, enemy, step),
  coronation: (state, enemy, step) => patternCoronation(state, enemy, step),
  gaze: (state, enemy, step) => patternGaze(state, enemy, step),
  well: (state, enemy, step) => patternWell(state, enemy, step),
  twin: (state, enemy, step) => patternTwin(state, enemy, step),
  undertow: (state, enemy, step) => patternUndertow(state, enemy, step),
  dive: (state, enemy, step) => patternDive(state, enemy, step),
  whirl: (state, enemy, step) => patternWhirl(state, enemy, step),
  ruin: (state, enemy, step) => patternRuin(state, enemy, step),
  frenzy: (state, enemy, step) => patternFrenzy(state, enemy, step),
  thrash: (state, enemy, step) => patternThrash(state, enemy, step),
};

function hazardHits(h, body) {
  if (!h.dmg) return false;
  const rad = bodyRadius(body);
  if (h.kind === "band") {
    const dist = Math.hypot(body.x, body.y);
    return dist + rad > h.r0 && dist - rad < h.r1;
  }
  if (h.kind === "disk" || h.kind === "throne") return Math.hypot(body.x - h.x, body.y - h.y) < h.r + rad;
  if (h.kind === "wave") return Math.abs(Math.hypot(body.x, body.y) - h.r) < h.half + rad;
  if (h.kind === "sector" || h.kind === "spoke") {
    const ox = h.kind === "spoke" ? 0 : h.x;
    const oy = h.kind === "spoke" ? 0 : h.y;
    const dx = body.x - ox;
    const dy = body.y - oy;
    const dist = Math.hypot(dx, dy);
    if (dist > 340 || dist < (h.kind === "spoke" ? 18 : 24)) return false;
    let a = Math.atan2(dy, dx) - h.ang;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return Math.abs(a) < h.half;
  }
  return false;
}

function stepHazards(state, step) {
  for (const h of state.hazards) {
    if (h.kind === "sector") {
      const enemy = state.enemies[h.owner];
      if (enemy && enemy.hp > 0) {
        const pos = enemyPos(enemy);
        h.x = pos.x;
        h.y = pos.y;
      }
    }
    if (h.warn > 0) {
      h.warn -= step;
      if (h.warn > 0) continue;
      h.warn = 0;
    }
    if (h.kind === "wave") {
      const u = 1 - h.life / h.life0;
      h.r = h.r0 + (h.r1 - h.r0) * Math.min(1, Math.max(0, u));
    }
    if (h.kind === "sector" || h.kind === "spoke") h.ang += h.spin * step;
    h.life -= step;
    if (h.life <= 0 || h.dmg <= 0) continue;
    for (const body of state.players) {
      if (body.dead || body.left || body.hp <= 0 || body.hurt > 0) continue;
      if (hazardHits(h, body)) hurtPlayer(state, body, h.dmg, h.debuff, h.power);
    }
  }
  state.hazards = state.hazards.filter((h) => h.life > 0 || h.warn > 0);
}

function stepBoss(state, enemy, step) {
  const ratio = enemy.hp / enemy.maxHp;
  let idx = enemy.phases.length - 1;
  for (let i = 0; i < enemy.phases.length; i++) {
    if (ratio > enemy.phases[i].until) {
      idx = i;
      break;
    }
  }
  if (enemy.pose !== idx) {
    const changed = enemy.pose !== undefined;
    enemy.pose = idx;
    enemy.phase = idx;
    const move = BOSS_MOVE[enemy.script][idx];
    enemy.orbit = move.orbit;
    enemy.gap = move.gap;
    enemy.slot = -1;
    enemy.shotDone = false;
    enemy.shotAcc = 0;
    enemy.poolAcc = 0;
    enemy.veilAcc = 0;
    enemy.veilSpin = 0;
    enemy.echoAcc = 0;
    enemy.trail = [];
    enemy.trailAcc = 0;
    enemy.barrageAcc = 0;
    enemy.barrageSpin = 0;
    enemy.inside = false;
    enemy.diveMode = null;
    enemy.swim = 0;
    state.drift = { x: 0, y: 0, pull: 0, cx: 0, cy: 0 };
    if (changed) {
      enemy.clock = 0;
      enemy.warmup = enemy.phases[idx].until < 0 ? 0.4 : 1.15;
      state.hazards = state.hazards.filter((h) => h.owner !== enemy.id);
    }
  }
  const slow = enemy.slowUntil > state.t ? 0.38 : 1;
  if (!enemy.inside && (enemy.script !== "shade2" || enemy.phase < 2)) enemy.ang += enemy.orbit * step * slow;
  if (enemy.warmup > 0) {
    enemy.warmup -= step;
    state.drift = { x: 0, y: 0, pull: 0, cx: 0, cy: 0 };
    return;
  }
  enemy.clock += step;
  const pattern = enemy.phases[idx].pattern;
  BOSS_PATTERNS[pattern]?.(state, enemy, step);
}

export function createCombat({ players, spec, seed, trap }) {
  let s = seed >>> 0;
  const rng = () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const count = Math.max(1, spec.enemies.length);
  const enemies = spec.enemies.map((def, i) => ({
    id: i,
    name: def.name,
    shape: def.shape,
    color: def.color,
    hp: def.hp,
    maxHp: def.hp,
    orbit: def.orbit * (i % 2 === 0 ? 1 : -1),
    gap: def.gap,
    hitR: def.hitR,
    ang: (i / count) * Math.PI * 2 + 0.4,
    phases: def.phases,
    phase: 0,
    script: def.script || null,
    dmgScale: def.dmgScale || 1,
    clock: 0,
    slot: -1,
    guns: copyGuns(def.phases ? def.phases[0].guns : def.guns, rng),
    warmup: 1.05 + i * 0.08,
    deadAt: 0,
    bladeStamp: {},
  }));
  const state = {
    t: 0,
    rng,
    result: null,
    name: spec.name,
    elite: !!spec.elite,
    boss: !!spec.boss,
    bossId: spec.bossId || null,
    players: players.map((p, i) => {
      const ang = (i / Math.max(1, players.length)) * Math.PI * 2;
      const body = {
        id: p.id,
        name: p.name,
        color: p.color,
        stats: p.stats,
        bless: p.bless || 1,
        x: Math.cos(ang) * 28,
        y: Math.sin(ang) * 28,
        hp: Math.min(p.stats.maxHp, p.hp ?? p.stats.maxHp),
        maxHp: p.stats.maxHp,
        hurt: 0,
        down: 0,
        dead: false,
        left: false,
        downs: p.downs || 0,
        revive: 0,
        reviveNeed: 0,
        fireCd: 0,
        orbitAng: rng() * 6,
        debuffs: {},
        moving: false,
        input: { mx: 0, my: 0, aim: 0, fire: false },
      };
      if (trap?.debuff) {
        applyDebuff(body, trap.debuff, trap.power || 0.7);
        if (body.debuffs[trap.debuff]) body.debuffs[trap.debuff].time = trap.dur || 8;
      }
      return body;
    }),
    enemies,
    hazards: [],
    drift: { x: 0, y: 0, pull: 0, cx: 0, cy: 0 },
    bullets: [],
    shots: [],
    floats: [],
    booms: [],
    lasers: [],
    blades: [],
    hits: [],
  };

  function setInput(id, input) {
    const p = state.players.find((pl) => pl.id === id);
    if (!p) return;
    p.input = {
      mx: input?.mx || 0,
      my: input?.my || 0,
      aim: input?.aim || 0,
      fire: !!input?.fire,
      reach: Math.max(0, Number(input?.reach) || 0),
    };
  }

  function drop(id) {
    const p = state.players.find((pl) => pl.id === id);
    if (p) p.left = true;
  }

  function tick(dt) {
    if (state.result) return;
    const step = Math.max(0, Math.min(0.05, dt || STEP));
    state.t += step;
    state.lasers = [];
    state.blades = [];

    for (const p of state.players) {
      if (p.hurt > 0) p.hurt -= step;
      for (const id of Object.keys(p.debuffs)) {
        p.debuffs[id].time -= step;
        if (p.debuffs[id].time <= 0) delete p.debuffs[id];
      }
      if (p.dead || p.left || p.hp <= 0) continue;
      const poison = p.debuffs.poison?.potency || 0;
      const burn = p.debuffs.burn?.potency || 0;
      if (poison) p.hp -= p.maxHp * 0.075 * Math.min(1.3, poison) * step;
      if (burn) p.hp -= p.maxHp * 0.048 * Math.min(1.3, burn) * step;
      if (p.hp <= 0) knockDown(state, p);
    }

    for (const p of state.players) {
      if (p.down > 0 && !p.dead && !p.left) {
        p.down -= step;
        if (p.down <= 0 && p.hp <= 0) {
          p.dead = true;
          p.down = 0;
        }
        continue;
      }
      const before = p.moving;
      stepBody(p, p.input, step);
      const bleed = p.debuffs.bleed?.potency || 0;
      if (bleed && (before || p.moving) && p.hp > 0) {
        p.hp -= p.maxHp * 0.09 * Math.min(1.3, bleed) * step;
        if (p.hp <= 0) knockDown(state, p);
      }
    }

    for (const p of state.players) {
      if (p.dead || p.left || p.hp <= 0) continue;
      const skill = activeSkill(p);
      let aim = p.input.aim || 0;
      if ((p.debuffs.confuse?.potency || 0) > 0.38) aim += Math.PI;
      if (skill.type === "laser") {
        const atk = attackScale(p) * skill.dmg;
        state.lasers.push({ x: p.x, y: p.y, a: aim, color: p.color, w: 16 });
        for (const e of state.enemies) {
          if (e.hp <= 0) continue;
          const ep = enemyPos(e);
          const dx = ep.x - p.x;
          const dy = ep.y - p.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ang = Math.atan2(dy, dx);
          let diff = ang - aim;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const lateral = Math.abs(Math.sin(diff)) * dist;
          if (Math.cos(diff) > 0 && lateral < e.hitR + 12 && dist < ARENA.r + e.gap + 30) {
            hurtEnemy(state, e, atk * step, p.id);
          }
        }
        for (const ally of downedAllies(state, p.id)) {
          if (beamHits(p, ally, aim)) reviveGain(state, ally, p.id, 40 * step, false);
        }
      } else if (skill.type === "orbit") {
        p.orbitAng = (p.orbitAng || 0) + step * 2.8;
        const blades = placeBlades(p, aim);
        blades.forEach((blade, i) => {
          state.blades.push({ x: blade.x, y: blade.y, fx: blade.fx, fy: blade.fy, color: p.color });
          for (const e of state.enemies) {
            if (e.hp <= 0) continue;
            const ep = enemyPos(e);
            const key = `${p.id}:${i}`;
            if (Math.hypot(ep.x - blade.x, ep.y - blade.y) < e.hitR + 16 && (e.bladeStamp[key] || 0) <= state.t) {
              hurtEnemy(state, e, attackScale(p) * skill.dmg, p.id);
              e.bladeStamp[key] = state.t + 0.48;
            }
          }
        });
        for (const ally of downedAllies(state, p.id)) {
          ally.bladeStamp = ally.bladeStamp || {};
          blades.forEach((blade, i) => {
            const key = `${p.id}:${i}`;
            if (Math.hypot(ally.x - blade.x, ally.y - blade.y) < bodyRadius(ally) + 16 && (ally.bladeStamp[key] || 0) <= state.t) {
              reviveGain(state, ally, p.id, 12, true);
              ally.bladeStamp[key] = state.t + 0.48;
            }
          });
        }
      } else if (skill.type === "ward") {
        state.lasers.push({ x: p.x, y: p.y, a: aim, color: p.color, w: 34, len: 108 });
        for (const b of state.bullets) {
          const dx = b.x - p.x;
          const dy = b.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 118 || dist < 1) continue;
          let diff = Math.atan2(dy, dx) - aim;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) < 0.4) b.life = 0;
        }
        coolFire(state, p, skill, aim, step);
      } else {
        coolFire(state, p, skill, aim, step);
      }
    }

    for (const e of state.enemies) {
      if (e.hp <= 0) {
        if (e.script) {
          state.hazards = state.hazards.filter((h) => h.owner !== e.id);
          state.drift = { x: 0, y: 0, pull: 0, cx: 0, cy: 0 };
        }
        continue;
      }
      if (e.script) {
        stepBoss(state, e, step);
        continue;
      }
      e.ang += e.orbit * step * (e.slowUntil > state.t ? 0.38 : 1);
      if (e.phases) {
        const ratio = e.hp / e.maxHp;
        let idx = e.phases.length - 1;
        for (let i = 0; i < e.phases.length; i++) {
          if (ratio > e.phases[i].until) {
            idx = i;
            break;
          }
        }
        if (idx !== e.phase) {
          e.phase = idx;
          e.guns = copyGuns(e.phases[idx].guns, state.rng);
        }
      }
      if (e.warmup > 0) {
        e.warmup -= step;
        continue;
      }
      for (const g of e.guns) {
        g.acc += step;
        const every = g.every;
        if (g.acc >= every) {
          g.acc -= every;
          fireGun(state, e, g);
        }
      }
    }

    for (const p of state.players) applyArenaForces(p, state.drift, state.hazards, step);

    stepHazards(state, step);

    for (const b of state.bullets) {
      b.x += b.vx * step;
      b.y += b.vy * step;
      b.life -= step;
    }
    state.bullets = state.bullets.filter((b) => b.life > 0 && Math.hypot(b.x, b.y) < ARENA.r + 200);

    for (const shot of state.shots) {
      stepShot(state, shot, step);
      shot.life -= step;
    }

    for (const b of state.bullets) {
      for (const p of state.players) {
        if (p.dead || p.left || p.hp <= 0 || p.hurt > 0) continue;
        if (Math.hypot(b.x - p.x, b.y - p.y) <= b.r + bodyRadius(p)) {
          hurtPlayer(state, p, b.dmg, b.debuff, b.power);
          b.life = 0;
          break;
        }
      }
    }
    state.bullets = state.bullets.filter((b) => b.life > 0);

    const kept = [];
    for (const shot of state.shots) {
      if (shot.life <= 0) {
        if (shot.explode) explode(state, shot);
        continue;
      }
      if (shot.explode && Math.hypot(shot.x, shot.y) >= ARENA.r + 20) {
        explode(state, shot);
        continue;
      }
      touchRevive(state, shot);
      let consumed = false;
      for (const e of state.enemies) {
        if (e.hp <= 0 || shot.hit.has(e.id)) continue;
        const ep = enemyPos(e);
        if (Math.hypot(shot.x - ep.x, shot.y - ep.y) <= shot.r + e.hitR) {
          if (shot.explode) {
            explode(state, shot);
            consumed = true;
            break;
          }
          hurtEnemy(state, e, shot.dmg, shot.owner);
          onShotHit(state, shot, e);
          shot.hit.add(e.id);
          if (!shot.pierce) {
            consumed = true;
            break;
          }
        }
      }
      if (!consumed && Math.hypot(shot.x, shot.y) < ARENA.r + 190) kept.push(shot);
      else if (!consumed && shot.explode) explode(state, shot);
    }
    state.shots = kept;
    state.floats = state.floats.filter((f) => (f.age += step) < 0.7);
    state.booms = state.booms.filter((b) => (b.age += step) < 0.28);
    if (state.floats.length > 24) state.floats.splice(0, state.floats.length - 24);

    const party = state.players.filter((p) => !p.left);
    if (state.enemies.every((e) => e.hp <= 0)) state.result = "win";
    else if (party.length && !party.some((p) => !p.dead && p.hp > 0)) {
      for (const p of party) {
        if (p.hp <= 0) {
          p.dead = true;
          p.down = 0;
        }
      }
      state.result = "lose";
    }
  }

  function view() {
    return {
      t: state.t,
      result: state.result,
      name: state.name,
      elite: state.elite,
      boss: state.boss,
      bossId: state.bossId,
      players: state.players.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        hp: p.hp,
        maxHp: p.maxHp,
        hurt: p.hurt,
        down: p.down,
        dead: p.dead,
        left: p.left,
        downs: p.downs || 0,
        revive: p.revive,
        reviveNeed: p.reviveNeed || 0,
        aim: p.input.aim,
        debuffs: Object.fromEntries(
          Object.entries(p.debuffs).map(([id, v]) => [id, { potency: v.potency, time: v.time }]),
        ),
      })),
      enemies: state.enemies
        .filter((e) => e.hp > 0 || state.t - e.deadAt < 0.35)
        .map((e) => {
          const pos = enemyPos(e);
          const flashing =
            e.hp > 0 &&
            ((e.guns || []).some((g) => g.acc > g.every - 0.28 && e.warmup <= 0) ||
              state.hazards.some((h) => h.owner === e.id && h.dmg > 0 && h.warn > 0 && h.warn < 0.34));
          return {
            id: e.id,
            name: e.name,
            shape: e.shape,
            color: e.color,
            x: pos.x,
            y: pos.y,
            hp: e.hp,
            maxHp: e.maxHp,
            flash: flashing,
            dead: e.hp <= 0,
            inside: !!e.inside,
          };
        }),
      drift: { ...(state.drift || { x: 0, y: 0, pull: 0 }) },
      hazards: state.hazards.map((h) => ({
        kind: h.kind,
        x: h.x,
        y: h.y,
        r: h.r,
        r0: h.r0,
        r1: h.r1,
        ang: h.ang,
        half: h.half,
        warn: h.warn,
        warn0: h.warn0,
        life: h.life,
        dmg: h.dmg,
        pull: h.pull || 0,
        color: h.color,
      })),
      bullets: state.bullets.map((b) => ({
        x: b.x,
        y: b.y,
        vx: b.vx,
        vy: b.vy,
        r: b.r,
        debuff: b.debuff,
        shape: b.shape,
        color: b.color,
      })),
      shots: state.shots.map((s) => ({
        x: s.x,
        y: s.y,
        vx: s.vx,
        vy: s.vy,
        r: s.r,
        color: s.color,
      })),
      lasers: state.lasers.map((l) => ({ ...l })),
      blades: state.blades.map((b) => ({ ...b })),
      floats: state.floats.map((f) => ({ ...f })),
      booms: state.booms.map((b) => ({ ...b })),
    };
  }

  function takeHits() {
    const ids = state.hits;
    state.hits = [];
    return ids;
  }

  return { state, setInput, tick, view, drop, takeHits };
}

export function packSnap(view) {
  const round = (n) => Math.round(n);
  return {
    t: Math.round(view.t * 100) / 100,
    result: view.result,
    players: view.players.map((p) => ({
      id: p.id,
      x: round(p.x),
      y: round(p.y),
      hp: Math.ceil(p.hp),
      maxHp: p.maxHp,
      hurt: Math.round(p.hurt * 100) / 100,
      down: Math.round(p.down * 10) / 10,
      dead: p.dead ? 1 : 0,
      left: p.left ? 1 : 0,
      downs: p.downs || 0,
      revive: Math.round(p.revive * 100) / 100,
      rn: p.reviveNeed || 0,
      aim: Math.round((p.aim || 0) * 100) / 100,
      db: Object.entries(p.debuffs).map(([id, v]) => [id, Math.round(v.potency * 100) / 100, Math.round(v.time * 10) / 10]),
    })),
    enemies: view.enemies.map((e) => ({
      id: e.id,
      x: round(e.x),
      y: round(e.y),
      hp: Math.ceil(e.hp),
      maxHp: e.maxHp,
      flash: e.flash ? 1 : 0,
      dead: e.dead ? 1 : 0,
      inside: e.inside ? 1 : 0,
    })),
    drift: [
      Math.round((view.drift?.x || 0) * 10) / 10,
      Math.round((view.drift?.y || 0) * 10) / 10,
      Math.round((view.drift?.pull || 0) * 10) / 10,
      Math.round((view.drift?.cx || 0) * 10) / 10,
      Math.round((view.drift?.cy || 0) * 10) / 10,
    ],
    hazards: (view.hazards || []).map((h) => [
      h.kind,
      round(h.x),
      round(h.y),
      round(h.r),
      round(h.r0),
      round(h.r1),
      Math.round(h.ang * 100) / 100,
      Math.round((h.half || 0) * 100) / 100,
      Math.round(h.warn * 100) / 100,
      Math.round(h.life * 100) / 100,
      h.dmg ? 1 : 0,
      h.color,
      Math.round(h.pull || 0),
    ]),
    bullets: view.bullets.map((b) => [round(b.x), round(b.y), round(b.vx), round(b.vy), round(b.r), b.debuff || "", b.shape || "core"]),
    shots: view.shots.map((s) => [round(s.x), round(s.y), round(s.vx), round(s.vy), round(s.r), s.color]),
    lasers: view.lasers.map((l) => [round(l.x), round(l.y), Math.round(l.a * 100) / 100, l.color]),
    blades: view.blades.map((b) => [round(b.x), round(b.y), b.color, round(b.fx || b.x), round(b.fy || b.y)]),
  };
}

export function unpackSnap(snap, meta, roster) {
  const byId = Object.fromEntries((roster || []).map((p) => [p.id, p]));
  const enemiesMeta = meta?.enemies || [];
  return {
    t: snap.t,
    result: snap.result,
    name: meta?.name || "",
    elite: !!meta?.elite,
    boss: !!meta?.boss,
    bossId: meta?.bossId || null,
    players: (snap.players || []).map((p) => {
      const who = byId[p.id] || {};
      const debuffs = {};
      for (const [id, pot, time] of p.db || []) debuffs[id] = { potency: pot, time };
      return {
        id: p.id,
        name: who.name || "探索者",
        color: who.color || "#d2a04a",
        x: p.x,
        y: p.y,
        hp: p.hp,
        maxHp: p.maxHp,
        hurt: p.hurt,
        down: p.down,
        dead: !!p.dead,
        left: !!p.left,
        downs: p.downs || 0,
        revive: p.revive,
        reviveNeed: p.rn || 0,
        aim: p.aim,
        debuffs,
      };
    }),
    enemies: (snap.enemies || []).map((e) => {
      const info = enemiesMeta[e.id] || {};
      return {
        id: e.id,
        name: info.name || "敵",
        shape: info.shape || "core",
        color: info.color || "#ccc",
        x: e.x,
        y: e.y,
        hp: e.hp,
        maxHp: e.maxHp,
        flash: !!e.flash,
        dead: !!e.dead,
        inside: !!e.inside,
      };
    }),
    drift: {
      x: snap.drift?.[0] || 0,
      y: snap.drift?.[1] || 0,
      pull: snap.drift?.[2] || 0,
      cx: snap.drift?.[3] || 0,
      cy: snap.drift?.[4] || 0,
    },
    hazards: (snap.hazards || []).map(([kind, x, y, r, r0, r1, ang, half, warn, life, dmg, color, pull]) => ({
      kind,
      x,
      y,
      r,
      r0,
      r1,
      ang,
      half,
      warn,
      life,
      dmg,
      color,
      pull: pull || 0,
    })),
    bullets: (snap.bullets || []).map(([x, y, vx, vy, r, debuff, shape]) => ({
      x,
      y,
      vx,
      vy,
      r,
      debuff: debuff || null,
      shape: shape || "core",
      color: debuff ? null : "#f4efe4",
    })),
    shots: (snap.shots || []).map(([x, y, vx, vy, r, color]) => ({ x, y, vx, vy, r, color })),
    lasers: (snap.lasers || []).map(([x, y, a, color]) => ({ x, y, a, color, w: 16 })),
    blades: (snap.blades || []).map(([x, y, color, fx, fy]) => ({ x, y, color, fx: fx ?? x, fy: fy ?? y })),
    floats: [],
    booms: [],
  };
}

export function combatMeta(spec) {
  return {
    name: spec.name,
    elite: !!spec.elite,
    boss: !!spec.boss,
    bossId: spec.bossId || null,
    enemies: spec.enemies.map((e) => ({
      name: e.name,
      shape: e.shape,
      color: e.color,
      maxHp: e.hp,
    })),
  };
}
