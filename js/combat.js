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
  body.debuffs[id] = {
    potency: Math.max(prev?.potency || 0, pot),
    time: Math.max(prev?.time || 0, 4.8),
  };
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
  if (body.hp <= 0) {
    body.hp = 0;
    if (state.players.filter((p) => !p.left).length <= 1) body.dead = true;
    else body.down = 12;
  }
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
    if (skill.ring) ang = (i / pellets) * Math.PI * 2;
    else if (pellets > 1) ang += (i - (pellets - 1) / 2) * (skill.spread / Math.max(1, pellets - 1));
    angles.push(ang);
  }
  if (skill.back) angles.push(aim + Math.PI);
  for (const ang of angles) state.shots.push(makeShot(body, skill, ang, body.x, body.y, 1));
}

function coolFire(state, body, skill, aim, step) {
  if (!body.input.fire) {
    if (body.fireCd > 0) body.fireCd -= step;
    return;
  }
  body.fireCd -= step;
  if (body.fireCd <= 0) {
    spawnShots(state, body, skill, aim);
    body.fireCd = skill.cd / rateMul(body);
  }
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
  state.booms.push({ x: shot.x, y: shot.y, r: shot.explode, age: 0 });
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
        revive: 0,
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
      if (p.hp <= 0) {
        p.hp = 0;
        if (state.players.filter((pl) => !pl.left).length <= 1) p.dead = true;
        else p.down = 12;
      }
    }

    for (const p of state.players) {
      if (p.down > 0 && !p.dead && !p.left) {
        p.down -= step;
        const helper = state.players.find(
          (o) => o !== p && !o.dead && !o.left && o.hp > 0 && Math.hypot(o.x - p.x, o.y - p.y) < 54,
        );
        p.revive = helper ? p.revive + step : 0;
        if (p.revive >= 1.15) {
          p.down = 0;
          p.hp = Math.max(1, p.maxHp * 0.35);
          p.revive = 0;
          p.hurt = 0.7;
          p.debuffs = {};
        } else if (p.down <= 0 && p.hp <= 0) {
          p.dead = true;
        }
        continue;
      }
      const before = p.moving;
      stepBody(p, p.input, step);
      const bleed = p.debuffs.bleed?.potency || 0;
      if (bleed && (before || p.moving) && p.hp > 0) {
        p.hp -= p.maxHp * 0.09 * Math.min(1.3, bleed) * step;
        if (p.hp <= 0) {
          p.hp = 0;
          if (state.players.filter((pl) => !pl.left).length <= 1) p.dead = true;
          else p.down = 12;
        }
      }
    }

    for (const p of state.players) {
      if (p.dead || p.left || p.hp <= 0) continue;
      const skill = activeSkill(p);
      let aim = p.input.aim || 0;
      if ((p.debuffs.confuse?.potency || 0) > 0.38) aim += Math.PI;
      if (skill.type === "laser" && p.input.fire) {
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
      } else if (skill.type === "orbit") {
        const firing = !!p.input.fire;
        const targetR = firing ? ARENA.r + 34 : 78;
        p.orbitRad = p.orbitRad == null ? targetR : p.orbitRad + (targetR - p.orbitRad) * Math.min(1, step * 9);
        p.orbitAng += step * (firing ? 2.45 : 0.65);
        for (let i = 0; i < 3; i++) {
          const a = p.orbitAng + (i * Math.PI * 2) / 3;
          const x = Math.cos(a) * p.orbitRad;
          const y = Math.sin(a) * p.orbitRad;
          state.blades.push({ x, y, color: p.color });
          if (!firing || p.orbitRad < ARENA.r + 8) continue;
          for (const e of state.enemies) {
            if (e.hp <= 0) continue;
            const ep = enemyPos(e);
            let diff = Math.atan2(ep.y, ep.x) - aim;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) > 0.8) continue;
            const key = `${p.id}:${i}`;
            if (Math.hypot(ep.x - x, ep.y - y) < e.hitR + 14 && (e.bladeStamp[key] || 0) <= state.t) {
              hurtEnemy(state, e, attackScale(p) * skill.dmg, p.id);
              e.bladeStamp[key] = state.t + 0.48;
            }
          }
        }
      } else if (skill.type === "ward") {
        if (p.input.fire) {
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
        }
        coolFire(state, p, skill, aim, step);
      } else {
        coolFire(state, p, skill, aim, step);
      }
    }

    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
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
    else if (party.length && party.every((p) => p.dead || (p.hp <= 0 && p.down <= 0))) state.result = "lose";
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
        revive: p.revive,
        aim: p.input.aim,
        debuffs: Object.fromEntries(
          Object.entries(p.debuffs).map(([id, v]) => [id, { potency: v.potency, time: v.time }]),
        ),
      })),
      enemies: state.enemies
        .filter((e) => e.hp > 0 || state.t - e.deadAt < 0.35)
        .map((e) => {
          const pos = enemyPos(e);
          const flashing = e.hp > 0 && e.guns.some((g) => g.acc > g.every - 0.28 && e.warmup <= 0);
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
          };
        }),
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
      revive: Math.round(p.revive * 100) / 100,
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
    })),
    bullets: view.bullets.map((b) => [round(b.x), round(b.y), round(b.vx), round(b.vy), round(b.r), b.debuff || "", b.shape || "core"]),
    shots: view.shots.map((s) => [round(s.x), round(s.y), round(s.vx), round(s.vy), round(s.r), s.color]),
    lasers: view.lasers.map((l) => [round(l.x), round(l.y), Math.round(l.a * 100) / 100, l.color]),
    blades: view.blades.map((b) => [round(b.x), round(b.y), b.color]),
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
        revive: p.revive,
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
      };
    }),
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
    blades: (snap.blades || []).map(([x, y, color]) => ({ x, y, color })),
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
