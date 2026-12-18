import { DEBUFF_BY_ID } from "./data.js";
import { ARENA } from "./combat.js";

function world(x, y) {
  return [ARENA.cx + x, ARENA.cy + y];
}

function poly(ctx, x, y, n, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawHazard(ctx, h, t) {
  const warning = h.warn > 0;
  const alpha = warning ? 0.22 + 0.16 * (0.5 + 0.5 * Math.sin(t * 7)) : 0.42;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = h.color || "#e6d3a1";
  ctx.strokeStyle = h.color || "#f4ead4";
  ctx.lineWidth = warning ? 3 : 2;
  const { cx, cy } = ARENA;
  if (h.kind === "band") {
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, h.r1), 0, Math.PI * 2);
    if (h.r0 > 1) ctx.arc(cx, cy, h.r0, 0, Math.PI * 2, true);
    ctx.fill("evenodd");
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, h.r1), 0, Math.PI * 2);
    ctx.stroke();
    if (h.r0 > 1) {
      ctx.beginPath();
      ctx.arc(cx, cy, h.r0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (h.kind === "disk" || h.kind === "mark") {
    const [x, y] = world(h.x, h.y);
    ctx.beginPath();
    ctx.arc(x, y, h.r || 16, 0, Math.PI * 2);
    if (h.kind === "mark") ctx.stroke();
    else ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(x, y, h.r || 16, 0, Math.PI * 2);
    ctx.stroke();
  } else if (h.kind === "wave") {
    const radius = warning ? 46 : Math.max(8, h.r);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    if (warning) ctx.fill();
    else ctx.stroke();
    ctx.lineWidth = warning ? 3 : (h.half || 18);
    if (!warning) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (h.kind === "sector") {
    const [x, y] = world(h.x, h.y);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, 330, h.ang - h.half, h.ang + h.half);
    ctx.closePath();
    ctx.fill();
  } else if (h.kind === "spoke") {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, ARENA.r - 2, h.ang - h.half, h.ang + h.half);
    ctx.closePath();
    ctx.fill();
  } else if (h.kind === "throne") {
    const [x, y] = world(h.x, h.y);
    ctx.beginPath();
    ctx.arc(x, y, h.r || 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#f7ecd4";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, (h.r || 34) + 10, -0.5, 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, (h.r || 34) + 10, 1.7, 3.0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, (h.r || 34) + 10, 3.9, 5.2);
    ctx.stroke();
  } else if (h.kind === "gaze") {
    const [x, y] = world(h.x, h.y);
    const len = h.r || ARENA.r;
    ctx.globalAlpha = warning ? 0.9 : 0.4;
    ctx.strokeStyle = "#f6e7ff";
    ctx.lineWidth = warning ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(h.ang) * len, y + Math.sin(h.ang) * len);
    ctx.stroke();
    ctx.fillStyle = "#f6e7ff";
    ctx.beginPath();
    ctx.arc(x + Math.cos(h.ang) * (ARENA.r - 8), y + Math.sin(h.ang) * (ARENA.r - 8), 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (h.kind === "twin") {
    const [x, y] = world(h.x, h.y);
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = h.color || "#d7c7ef";
    ctx.fillRect(x - 14, y - 28, 28, 56);
    ctx.strokeStyle = "#f7ecd4";
    ctx.strokeRect(x - 14, y - 28, 28, 56);
    ctx.fillRect(x - 20, y - 32, 40, 8);
    ctx.fillRect(x - 20, y + 24, 40, 8);
  }
  ctx.restore();
}

function drawBullet(ctx, b) {
  const [x, y] = world(b.x, b.y);
  const color = b.debuff ? DEBUFF_BY_ID[b.debuff]?.color || "#fff" : b.color || "#f4efe4";
  const shape = b.debuff ? DEBUFF_BY_ID[b.debuff]?.shape || b.shape : b.shape || "core";
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  const r = b.r || 6;
  if (shape === "diamond") {
    poly(ctx, 0, 0, 4, r, Math.PI / 4);
    ctx.fill();
  } else if (shape === "triangle") {
    poly(ctx, 0, 0, 3, r, -Math.PI / 2);
    ctx.fill();
  } else if (shape === "square") {
    ctx.fillRect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5);
  } else if (shape === "hex") {
    poly(ctx, 0, 0, 6, r, 0);
    ctx.fill();
  } else if (shape === "star") {
    poly(ctx, 0, 0, 5, r, -Math.PI / 2);
    ctx.fill();
  } else if (shape === "ring") {
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  } else if (shape === "shard") {
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.7, r * 0.8);
    ctx.lineTo(-r * 0.7, r * 0.8);
    ctx.closePath();
    ctx.fill();
  } else if (shape === "drop") {
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r, 0, 0, r);
    ctx.quadraticCurveTo(-r, 0, 0, -r);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawEnemy(ctx, e) {
  const [x, y] = world(e.x, e.y);
  ctx.save();
  ctx.translate(x, y);
  if (e.dead) ctx.globalAlpha = 0.35;
  else if (e.inside) ctx.globalAlpha = 0.72;
  if (e.flash) {
    ctx.strokeStyle = "#fff4d2";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, (e.shape === "boss" ? 40 : 28) + 6, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = e.color;
  ctx.strokeStyle = "#1a140f";
  ctx.lineWidth = 2;
  if (e.shape === "moth") {
    ctx.beginPath();
    ctx.ellipse(-12, 0, 16, 10, -0.4, 0, Math.PI * 2);
    ctx.ellipse(12, 0, 16, 10, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 0, 7, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.shape === "wasp" || e.shape === "needle") {
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-14, 7);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-14, -7);
    ctx.closePath();
    ctx.fill();
  } else if (e.shape === "lantern") {
    ctx.fillRect(-10, -12, 20, 22);
    ctx.fillStyle = "#1a140f";
    ctx.fillRect(-4, -16, 8, 5);
  } else if (e.shape === "hex" || e.shape === "weight") {
    poly(ctx, 0, 0, 6, e.shape === "weight" ? 20 : 16, 0);
    ctx.fill();
    ctx.stroke();
  } else if (e.shape === "eye") {
    ctx.beginPath();
    ctx.ellipse(0, 0, 20, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1a140f";
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.shape === "pyre") {
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(12, 12);
    ctx.lineTo(-12, 12);
    ctx.closePath();
    ctx.fill();
  } else if (e.shape === "seal") {
    ctx.fillRect(-12, -14, 24, 28);
    ctx.strokeStyle = "#1a140f";
    ctx.strokeRect(-12, -14, 24, 28);
  } else if (e.shape === "crack") {
    ctx.beginPath();
    ctx.moveTo(-16, -8);
    ctx.lineTo(0, -16);
    ctx.lineTo(8, 0);
    ctx.lineTo(16, 6);
    ctx.lineTo(0, 16);
    ctx.lineTo(-10, 4);
    ctx.closePath();
    ctx.fill();
  } else if (e.shape === "star") {
    poly(ctx, 0, 0, 8, 16, 0);
    ctx.fill();
  } else if (e.shape === "tag") {
    ctx.fillRect(-14, -12, 28, 22);
    ctx.beginPath();
    ctx.moveTo(-6, 10);
    ctx.lineTo(0, 18);
    ctx.lineTo(6, 10);
    ctx.fill();
  } else if (e.shape === "crown" || e.shape === "boss") {
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f7ecd4";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 34, -0.4, 0.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 34, 1.8, 3.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 34, 4.0, 5.2);
    ctx.stroke();
  } else if (e.shape === "pillar") {
    ctx.fillRect(-14, -28, 28, 56);
    ctx.strokeStyle = "#f7ecd4";
    ctx.strokeRect(-14, -28, 28, 56);
    ctx.fillRect(-20, -32, 40, 8);
    ctx.fillRect(-20, 24, 40, 8);
  } else if (e.shape === "tide") {
    if (e.inside) {
      ctx.globalAlpha = 0.34;
      ctx.beginPath();
      ctx.ellipse(0, 6, 34, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.9;
    }
    ctx.beginPath();
    ctx.arc(0, 0, e.inside ? 18 : 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f7ecd4";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, e.inside ? 18 : 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-18, 4);
    ctx.quadraticCurveTo(-8, -10, 0, 4);
    ctx.quadraticCurveTo(8, 16, 18, 4);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  if (!e.dead) {
    const [bx, by] = world(e.x, e.y - (e.shape === "boss" ? 48 : 34));
    const w = e.shape === "boss" ? 74 : 36;
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(bx - w / 2, by, w, 5);
    ctx.fillStyle = e.hp / e.maxHp > 0.35 ? "#d7c094" : "#c4493a";
    ctx.fillRect(bx - w / 2, by, w * Math.max(0, e.hp / e.maxHp), 5);
  }
}

function drawGauge(ctx, radius, ratio, fill, ring) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "#241c16";
  ctx.fillRect(-radius - 1, -radius - 1, radius * 2 + 2, radius * 2 + 2);
  ctx.fillStyle = fill;
  const h = radius * 2 * ratio;
  ctx.fillRect(-radius - 1, radius - h, radius * 2 + 2, h);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle = "#f6efe2";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius + 7, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(12,10,8,0.72)";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.lineCap = "round";
  ctx.strokeStyle = ring;
  ctx.lineWidth = 4;
  if (ratio >= 0.999) ctx.arc(0, 0, radius + 7, 0, Math.PI * 2);
  else ctx.arc(0, 0, radius + 7, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
  ctx.stroke();
}

function drawPlayer(ctx, p, radius, self) {
  const [x, y] = world(p.x, p.y);
  const reviving = p.down > 0 && p.hp <= 0 && !p.dead && !p.left;
  const ratio = reviving
    ? Math.max(0, Math.min(1, (p.revive || 0) / (p.reviveNeed || 1)))
    : p.maxHp
      ? Math.max(0, Math.min(1, p.hp / p.maxHp))
      : 0;
  ctx.save();
  ctx.translate(x, y);
  if (p.dead || p.left) ctx.globalAlpha = 0.35;
  if (reviving) {
    drawGauge(ctx, radius, ratio, "#3ecfb4", "#3ecfb4");
  } else if (p.hp > 0 && !p.dead && !p.left) {
    const low = ratio <= 0.35;
    drawGauge(ctx, radius, ratio, low ? "#c4493a" : p.color, low ? "#c4493a" : self ? "#e6d3a4" : p.color);
  } else {
    const bodyR = p.hp > 0 ? radius : 8;
    ctx.fillStyle = p.hp > 0 ? p.color : "#6b645b";
    ctx.beginPath();
    ctx.arc(0, 0, bodyR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f6efe2";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (p.hp > 0) {
    const aim = p.aim || 0;
    ctx.beginPath();
    ctx.strokeStyle = "#f6efe2";
    ctx.lineWidth = 2;
    ctx.lineCap = "butt";
    ctx.moveTo(Math.cos(aim) * 6, Math.sin(aim) * 6);
    ctx.lineTo(Math.cos(aim) * (radius + 10), Math.sin(aim) * (radius + 10));
    ctx.stroke();
  }
  if (p.hurt > 0.25 && !reviving) {
    ctx.fillStyle = "rgba(255,244,230,0.65)";
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.font = "12px 'Hiragino Sans', 'Noto Sans CJK JP', 'Noto Sans JP', sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(0,0,0,0.75)";
  ctx.strokeText(p.name || "", x, y + radius + 16);
  ctx.fillStyle = "#f6efe2";
  ctx.fillText(p.name || "", x, y + radius + 16);
}

export function draw(ctx, view, opt = {}) {
  const { w, h, cx, cy, r } = ARENA;
  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, w * 0.65);
  bg.addColorStop(0, "#2c261f");
  bg.addColorStop(0.55, "#14110e");
  bg.addColorStop(1, "#070605");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  if (opt.shake > 0) {
    ctx.translate((Math.sin(view.t * 40) * 5 * opt.shake), (Math.cos(view.t * 35) * 4 * opt.shake));
  }

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const floor = ctx.createRadialGradient(cx, cy - 30, 10, cx, cy, r);
  floor.addColorStop(0, "#5a4d3e");
  floor.addColorStop(1, "#2a241c");
  ctx.fillStyle = floor;
  ctx.fill();

  ctx.strokeStyle = "rgba(215, 192, 148, 0.16)";
  ctx.lineWidth = 1.5;
  for (const rr of [r * 0.35, r * 0.68]) {
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(196, 164, 106, 0.45)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const inner = i % 4 === 0 ? r - 16 : r - 7;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (r + 1), cy + Math.sin(a) * (r + 1));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  ctx.strokeStyle = "#a6844e";
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 12, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(166,132,78,0.35)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
  ctx.clip();
  for (const h of view.hazards || []) if (h.kind !== "mark" && h.kind !== "twin") drawHazard(ctx, h, view.t);
  ctx.restore();
  for (const h of view.hazards || []) if (h.kind === "mark" || h.kind === "twin") drawHazard(ctx, h, view.t);

  for (const laser of view.lasers || []) {
    const [x, y] = world(laser.x, laser.y);
    const len = laser.len || r + 120;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(laser.a);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, laser.color || "#fff");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(0, -7, len, 14);
    ctx.restore();
  }

  for (const b of view.bullets || []) drawBullet(ctx, b);
  for (const s of view.shots || []) {
    drawBullet(ctx, { x: s.x, y: s.y, r: s.r, color: s.color, shape: "core" });
  }
  const orbits = new Map();
  for (const b of view.blades || []) {
    const key = `${b.color}|${Math.round(b.fx ?? b.x)}|${Math.round(b.fy ?? b.y)}`;
    if (!orbits.has(key)) orbits.set(key, []);
    orbits.get(key).push(b);
  }
  for (const group of orbits.values()) {
    const focus = group[0];
    const fx = focus.fx ?? focus.x;
    const fy = focus.fy ?? focus.y;
    const ring = Math.hypot(focus.x - fx, focus.y - fy);
    const [gx, gy] = world(fx, fy);
    if (ring > 6) {
      ctx.beginPath();
      ctx.arc(gx, gy, ring, 0, Math.PI * 2);
      ctx.strokeStyle = focus.color || "#f2efe6";
      ctx.globalAlpha = 0.38;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const b of group) {
      const [x, y] = world(b.x, b.y);
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fillStyle = b.color || "#f2efe6";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 2, y - 2, 3, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,244,220,0.9)";
      ctx.fill();
    }
  }
  for (const boom of view.booms || []) {
    const [x, y] = world(boom.x, boom.y);
    ctx.beginPath();
    ctx.arc(x, y, boom.r * (0.4 + boom.age * 2), 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(242, 196, 120, ${1 - boom.age * 3})`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  for (const e of view.enemies || []) drawEnemy(ctx, e);
  for (const p of view.players || []) {
    const local = opt.localId && p.id === opt.localId && opt.ghost;
    const body = local
      ? { ...p, x: opt.ghost.x, y: opt.ghost.y, aim: opt.aim ?? p.aim }
      : p;
    const radius = local && opt.ghostRadius ? opt.ghostRadius : 11;
    if (!body.left) drawPlayer(ctx, body, radius, body.id === opt.localId);
  }

  for (const f of view.floats || []) {
    const [x, y] = world(f.x, f.y - f.age * 24);
    ctx.globalAlpha = 1 - f.age / 0.7;
    ctx.fillStyle = f.color || "#fff";
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(f.text, x, y);
    ctx.globalAlpha = 1;
  }

  if (view.t < 1.7 && view.name) {
    ctx.fillStyle = "rgba(12,10,8,0.55)";
    ctx.fillRect(w / 2 - 180, 14, 360, 40);
    ctx.fillStyle = "#f3ead7";
    ctx.font = "600 22px 'Iowan Old Style', 'Yu Mincho', 'Hiragino Mincho ProN', serif";
    ctx.textAlign = "center";
    ctx.fillText(view.name, w / 2, 41);
  }
  ctx.restore();
  const me = (view.players || []).find((p) => p.id === opt.localId);
  const blind = me?.debuffs?.blind?.potency || 0;
  if (me && blind > 0.05 && !me.dead && !me.left) {
    const gx = opt.ghost ? opt.ghost.x : me.x;
    const gy = opt.ghost ? opt.ghost.y : me.y;
    const [px, py] = world(gx, gy);
    const sight = 124;
    ctx.fillStyle = "#050403";
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.arc(px, py, sight, 0, Math.PI * 2, true);
    ctx.fill("evenodd");
  }
}

export function resizeCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = ARENA.w * dpr;
  canvas.height = ARENA.h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}
