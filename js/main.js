import { BOSSES, DEBUFFS, DEBUFF_BY_ID, PATCHES, debuffMark, getBoss, realizeFight, statMark } from "./data.js";
import { FLOOR_NAME, FLOOR_STEPS, EVENT_COPY, choiceAt, generateDungeon, hoardChests } from "./dungeon.js";
import {
  ARENA,
  applyArenaForces,
  bodyRadius,
  combatMeta,
  createCombat,
  packSnap,
  stepBody,
  unpackSnap,
} from "./combat.js";
import {
  SLOT_LABEL,
  SLOTS,
  baseStats,
  chestItem,
  computeStats,
  effectText,
  emptyEquip,
  giftCandidates,
  grindItem,
  movePercent,
  raiseResistLine,
  publicStats,
  rollItem,
  skillInfo,
} from "./items.js";
import { hashStr, mulberry32, pick } from "./rng.js";
import { draw, resizeCanvas } from "./render.js";
import { setEnabled, sfx, unlock } from "./audio.js";
import { load, save } from "./save.js";
import { connectRoom } from "./net.js";

const COLORS = ["#c4493a", "#1f7a68", "#c4923a", "#5c6bb5"];
const GEAR_ORDER = ["head", "body", "arms", "waist", "legs", "acc"];
const app = document.querySelector("#app");

const S = {
  screen: "title",
  profile: load(),
  net: null,
  wantHost: false,
  hostId: null,
  roomCode: "",
  prefill: "",
  banner: "",
  run: null,
  dungeon: null,
  sim: null,
  snap: null,
  snapAt: 0,
  ghost: null,
  phaseKey: "",
  lootIndex: 0,
  lootLock: false,
  personal: null,
  ending: false,
  paused: false,
  looping: false,
  raf: 0,
  ctx: null,
  keys: new Set(),
  pointer: { down: false, aim: 0, mx: 0, my: 0, reach: 0, joy: false },
  pad: { mx: 0, my: 0, aim: 0, reach: 0, aimOn: false, fire: false, seen: false, key: "" },
  joy: null,
  askRetreat: false,
  askAbort: false,
  remote: new Map(),
  lastInput: 0,
  lastSnap: 0,
  unsentHits: [],
  notedBoss: "",
  toast: "",
};

setEnabled(S.profile.sound);
S.prefill = (new URLSearchParams(location.search).get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function selfId() {
  return S.net ? S.net.selfId : "solo";
}

function amHost() {
  if (!S.net) return true;
  return S.hostId === S.net.selfId;
}

function colorFor(id, ids) {
  const sorted = [...ids].sort();
  return COLORS[Math.max(0, sorted.indexOf(id)) % COLORS.length];
}

function party() {
  if (!S.net) {
    const stats = normalizeStats(computeStats(S.profile.equip));
    return [{ id: "solo", name: S.profile.name || "探索者", color: COLORS[0], stats, self: true, ready: true, vote: null, ack: 0, host: true }];
  }
  const all = S.net.getAll();
  const ids = Object.keys(all);
  return Object.entries(all)
    .filter(([, v]) => v && v.stats)
    .map(([id, v]) => ({
      id,
      name: String(v.name || "探索者").slice(0, 10),
      color: colorFor(id, ids),
      stats: normalizeStats(v.stats),
      self: id === S.net.selfId,
      ready: !!v.ready,
      vote: v.vote || null,
      ack: v.ack || 0,
      host: id === S.hostId,
    }));
}

function normalizeStats(stats) {
  const res = { ...baseStats().res, ...(stats?.res || {}) };
  for (const k of Object.keys(res)) res[k] = Math.max(0, Math.min(100, res[k] | 0));
  return {
    atk: stats?.atk || 8,
    maxHp: stats?.maxHp || 100,
    spd: stats?.spd || 0,
    skill: stats?.skill || "basic",
    res,
  };
}

function myPresence() {
  const stats = publicStats(computeStats(S.profile.equip));
  const prev = S.net?.getAll()?.[S.net.selfId] || {};
  return {
    name: (S.profile.name || "探索者").slice(0, 10),
    host: S.wantHost,
    claim: prev.claim || Date.now(),
    ready: prev.ready || false,
    stats,
    vote: prev.vote || null,
    ack: prev.ack || 0,
  };
}

function publishPresence(patch) {
  if (!S.net) return;
  const next = { ...myPresence(), ...patch };
  if (patch && Object.prototype.hasOwnProperty.call(patch, "host")) S.wantHost = !!patch.host;
  S.net.setPresence(next);
}

function publish() {
  if (!S.net || !amHost()) return;
  S.net.send({ t: "run", run: S.run ? JSON.parse(JSON.stringify(S.run)) : null });
}

function refreshHost() {
  if (!S.net) {
    S.hostId = "solo";
    return;
  }
  const all = S.net.getAll();
  const hosts = Object.entries(all).filter(([, v]) => v?.host);
  hosts.sort((a, b) => (a[1].claim || 0) - (b[1].claim || 0) || (a[0] < b[0] ? -1 : 1));
  S.hostId = hosts[0]?.[0] || null;
  const mine = all[S.net.selfId];
  if (mine?.host && S.hostId && S.hostId !== S.net.selfId) publishPresence({ host: false });
}

function screenFor(phase) {
  if (phase === "map") return "map";
  if (phase === "combat") return "combat";
  if (phase === "loot") return "loot";
  if (phase === "story") return "story";
  if (phase === "wipe") return "wipe";
  if (phase === "clear") return "clear";
  if (phase === "bossdone" || phase === "bosslose") return "bossresult";
  return "hub";
}

function onEnterPhase() {
  if (!S.run) return;
  const key = `${S.run.nonce}:${S.run.phase}`;
  if (S.phaseKey === key) return;
  S.phaseKey = key;
  S.lootIndex = 0;
  S.lootLock = false;
  S.personal = null;
  S.bossGift = null;
  S.ending = false;
  S.paused = false;
  S.askAbort = false;
  if (S.run.phase === "clear") noteClear();
  if (S.run.phase === "bossdone") noteBoss();
  if (S.run.phase === "story") setupPersonal();
  if (S.run.phase === "combat") {
    S.ghost = null;
    S.snap = null;
    S.prevHp = null;
    S.acc = 0;
    S.unsentHits = [];
  }
}

function noteClear() {
  if (S.profile.lastClearSeed === S.run.seed) return;
  S.profile.clears += 1;
  S.profile.lastClearSeed = S.run.seed;
  save(S.profile);
}

function ensureBossGift() {
  if (S.bossGift || S.run?.phase !== "bossdone") return;
  const pool = giftCandidates(S.profile.equip, S.profile.stash);
  if (!pool.length) {
    S.bossGift = { empty: true };
    return;
  }
  const rng = mulberry32(hashStr(`${S.run.seed}:gift:${S.run.bossId}:${selfId()}`));
  const chosen = pool[Math.floor(rng() * pool.length)];
  S.bossGift = {
    where: chosen.where,
    slot: chosen.slot || null,
    index: chosen.index ?? null,
    uid: chosen.item.uid,
    done: false,
  };
}

function bossGiftItem() {
  const gift = S.bossGift;
  if (!gift || gift.empty || gift.done) return null;
  const item = gift.where === "equip" ? S.profile.equip?.[gift.slot] : S.profile.stash?.[gift.index];
  if (!item || item.uid !== gift.uid) return null;
  return item;
}

function noteBoss() {
  const id = S.run.bossId;
  const key = `${S.run.seed}:${id}`;
  if (!id || S.notedBoss === key) return;
  S.notedBoss = key;
  S.profile.bosses[id] = (S.profile.bosses[id] || 0) + 1;
  save(S.profile);
  sfx.win();
}

function setupPersonal() {
  const kind = S.run.story?.kind;
  const rng = mulberry32(hashStr(`${S.run.seed}:ev:${S.run.nonce}:${selfId()}`));
  if (kind === "trade") S.personal = { item: rollItem(rng() < 0.35 ? 3 : 2, rng), taken: false };
  if (kind === "gamble") {
    if (gambleOf(selfId()) === "win") S.personal = { gamble: "win", item: rollItem(3, rng), taken: false };
    else S.personal = { gamble: "lose" };
  }
}

function gambleOf(id) {
  const rng = mulberry32(hashStr(`${S.run.seed}:gamble:${S.run.nonce}:${id}`));
  return rng() < 0.5 ? "win" : "lose";
}

function showPhase() {
  S.screen = screenFor(S.run?.phase || "hub");
  onEnterPhase();
  paint();
}

function paint() {
  if (S.screen !== "hub" && S.screen !== "loot" && S.screen !== "story") S.dropAsk = null;
  if (S.screen !== "combat") stopLoop();
  const kept = [...app.querySelectorAll("[data-scroll]")].map((el) => [el.dataset.scroll, el.scrollTop]);
  const html = VIEWS[S.screen]?.() || "";
  app.innerHTML = html;
  for (const [key, top] of kept) {
    const el = app.querySelector(`[data-scroll="${key}"]`);
    if (el) el.scrollTop = top;
  }
  if (S.screen === "combat") mountCombat();
  if (S.pad.seen && !(S.screen === "combat" && !S.paused)) restorePadFocus();
}

function stopLoop() {
  S.looping = false;
  if (S.raf) cancelAnimationFrame(S.raf);
}

function mountCombat() {
  const canvas = document.getElementById("cv");
  if (!canvas) return;
  S.ctx = resizeCanvas(canvas);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    const pos = eventToWorld(e, canvas);
    const coarse = matchMedia("(pointer: coarse)").matches;
    if (coarse && (e.clientX - canvas.getBoundingClientRect().left) < canvas.getBoundingClientRect().width * 0.42) {
      S.joy = { id: e.pointerId, x: e.clientX, y: e.clientY };
      S.pointer.joy = true;
    } else {
      S.pointer.down = true;
      aimAt(pos);
      if (coarse) S.joy = { id: e.pointerId, aim: true, x: e.clientX, y: e.clientY };
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    const pos = eventToWorld(e, canvas);
    if (S.joy && S.joy.id === e.pointerId && !S.joy.aim) {
      const dx = e.clientX - S.joy.x;
      const dy = e.clientY - S.joy.y;
      const len = Math.hypot(dx, dy) || 1;
      const mag = Math.min(1, len / 48);
      S.pointer.mx = (dx / len) * mag;
      S.pointer.my = (dy / len) * mag;
      S.pointer.joy = true;
    } else {
      aimAt(pos);
      if (S.pointer.down) S.pointer.down = true;
    }
  });
  const up = (e) => {
    if (S.joy && e.pointerId === S.joy.id) {
      S.joy = null;
      S.pointer.joy = false;
      S.pointer.mx = 0;
      S.pointer.my = 0;
      S.pointer.down = false;
    } else S.pointer.down = false;
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  startLoop();
}

function aimAt(pos) {
  const me = myPos();
  S.pointer.aim = Math.atan2(pos.y - me.y, pos.x - me.x);
  S.pointer.reach = Math.hypot(pos.x - me.x, pos.y - me.y);
}

function eventToWorld(e, canvas) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * ARENA.w - ARENA.cx,
    y: ((e.clientY - rect.top) / rect.height) * ARENA.h - ARENA.cy,
  };
}

function myPos() {
  if (S.sim) {
    const p = S.sim.state.players.find((pl) => pl.id === selfId());
    if (p) return p;
  }
  if (S.ghost) return S.ghost;
  return { x: 0, y: 0 };
}

function gatherInput() {
  let mx = 0;
  let my = 0;
  if (S.keys.has("w") || S.keys.has("arrowup")) my -= 1;
  if (S.keys.has("s") || S.keys.has("arrowdown")) my += 1;
  if (S.keys.has("a") || S.keys.has("arrowleft")) mx -= 1;
  if (S.keys.has("d") || S.keys.has("arrowright")) mx += 1;
  if (S.pointer.joy) {
    mx = S.pointer.mx;
    my = S.pointer.my;
  }
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  mx += S.pad.mx || 0;
  my += S.pad.my || 0;
  const len2 = Math.hypot(mx, my);
  if (len2 > 1) {
    mx /= len2;
    my /= len2;
  }
  if (S.keys.has("q")) S.pointer.aim -= 0.04;
  if (S.keys.has("e")) S.pointer.aim += 0.04;
  let reach = S.pointer.reach || 0;
  if (S.pad.aimOn) {
    S.pointer.aim = S.pad.aim;
    reach = (S.pad.reach || 0) * ARENA.r;
  }
  const fire = S.pointer.down || S.keys.has(" ") || S.keys.has("j") || S.pad.fire;
  return { mx, my, aim: S.pointer.aim, fire, reach };
}

function stickAxis(x, y) {
  const m = Math.hypot(x || 0, y || 0);
  if (m < 0.22) return { x: 0, y: 0 };
  const s = Math.min(1, (m - 0.22) / 0.78);
  return { x: (x / m) * s, y: (y / m) * s };
}

function buttonOn(gp, index) {
  const b = gp?.buttons?.[index];
  return !!(b && (b.pressed || b.value > 0.45));
}

function focusables() {
  return [...app.querySelectorAll("button:not(:disabled)")].filter((el) => {
    if (el.closest(".hidden")) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

function padToken(el) {
  return [el.dataset.act || "", el.dataset.id || "", el.dataset.i || "", el.dataset.slot || ""].join("|");
}

function markFocus(el) {
  for (const node of app.querySelectorAll(".pad-focus")) node.classList.remove("pad-focus");
  if (!el) return;
  el.classList.add("pad-focus");
  S.pad.key = padToken(el);
  el.focus({ preventScroll: true });
}

function restorePadFocus() {
  const nodes = focusables();
  if (!nodes.length) return;
  const kept = nodes.find((n) => padToken(n) === S.pad.key);
  markFocus(kept || nodes.find((n) => n.classList.contains("primary")) || nodes[0]);
}

function moveFocus(dx, dy) {
  const nodes = focusables();
  if (!nodes.length) return;
  const cur = nodes.find((n) => n.classList.contains("pad-focus")) || (nodes.includes(document.activeElement) ? document.activeElement : null);
  if (!cur) {
    markFocus(nodes[0]);
    return;
  }
  const r = cur.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  let best = null;
  let bestScore = Infinity;
  for (const n of nodes) {
    if (n === cur) continue;
    const b = n.getBoundingClientRect();
    const nx = b.left + b.width / 2 - cx;
    const ny = b.top + b.height / 2 - cy;
    const along = nx * dx + ny * dy;
    if (along <= 12) continue;
    const dist = Math.hypot(nx, ny) || 1;
    if (along / dist < 0.4) continue;
    const score = dist / (along / dist);
    if (score < bestScore) {
      bestScore = score;
      best = n;
    }
  }
  if (best) markFocus(best);
}

function confirmFocus() {
  const nodes = focusables();
  const cur = nodes.find((n) => n.classList.contains("pad-focus")) || (nodes.includes(document.activeElement) ? document.activeElement : null);
  const target = cur || nodes.find((n) => n.classList.contains("primary")) || nodes[0];
  if (target) target.click();
}

let padNavKey = "";
let padNavAt = 0;

function pollGamepad(now) {
  const list = navigator.getGamepads?.() || [];
  let gp = null;
  for (const pad of list) {
    if (pad && pad.connected) {
      gp = pad;
      break;
    }
  }
  if (!gp) {
    S.pad.mx = 0;
    S.pad.my = 0;
    S.pad.aimOn = false;
    S.pad.fire = false;
    return;
  }
  const play = S.screen === "combat" && !S.paused;
  const stick = stickAxis(gp.axes?.[0], gp.axes?.[1]);
  let mx = stick.x;
  let my = stick.y;
  if (play) {
    if (buttonOn(gp, 14)) mx -= 1;
    if (buttonOn(gp, 15)) mx += 1;
    if (buttonOn(gp, 12)) my -= 1;
    if (buttonOn(gp, 13)) my += 1;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
  }
  S.pad.mx = mx;
  S.pad.my = my;
  const aim = stickAxis(gp.axes?.[2], gp.axes?.[3]);
  S.pad.aimOn = aim.x !== 0 || aim.y !== 0;
  if (S.pad.aimOn) {
    S.pad.aim = Math.atan2(aim.y, aim.x);
    S.pad.reach = Math.hypot(aim.x, aim.y);
  }
  S.pad.fire = play && (buttonOn(gp, 0) || buttonOn(gp, 5) || buttonOn(gp, 6) || buttonOn(gp, 7));
  const edges = [];
  for (let i = 0; i < (gp.buttons?.length || 0); i++) {
    const on = buttonOn(gp, i);
    if (on && !S.padPrev?.[i]) edges.push(i);
  }
  S.padPrev = [...(gp.buttons || [])].map((_, i) => buttonOn(gp, i));
  if (edges.includes(9) && S.screen === "combat" && !S.net) S.paused = !S.paused;
  if (play) return;
  if (!S.pad.seen) {
    S.pad.seen = true;
    restorePadFocus();
  }
  if (edges.includes(0)) confirmFocus();
  if (edges.includes(1)) {
    const back = app.querySelector("[data-act='back-title'], [data-act='to-hub'], [data-act='unpause']");
    if (back && !back.disabled && back.getBoundingClientRect().width > 0) back.click();
  }
  let dir = null;
  if (buttonOn(gp, 12)) dir = [0, -1];
  else if (buttonOn(gp, 13)) dir = [0, 1];
  else if (buttonOn(gp, 14)) dir = [-1, 0];
  else if (buttonOn(gp, 15)) dir = [1, 0];
  else if (Math.hypot(gp.axes?.[0] || 0, gp.axes?.[1] || 0) > 0.55) {
    const ax = gp.axes[0];
    const ay = gp.axes[1];
    dir = Math.abs(ax) > Math.abs(ay) ? [Math.sign(ax), 0] : [0, Math.sign(ay)];
  }
  const key = dir ? dir.join(",") : "";
  if (!key) {
    padNavKey = "";
  } else if (key !== padNavKey) {
    padNavKey = key;
    padNavAt = now + 320;
    moveFocus(dir[0], dir[1]);
  } else if (now >= padNavAt) {
    padNavAt = now + 160;
    moveFocus(dir[0], dir[1]);
  }
}

function startLoop() {
  if (S.looping) return;
  S.looping = true;
  let last = performance.now();
  const loop = (now) => {
    if (!S.looping) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (S.screen !== "combat") {
      stopLoop();
      return;
    }
    frame(dt, now);
    S.raf = requestAnimationFrame(loop);
  };
  S.raf = requestAnimationFrame(loop);
}

function frame(dt, now) {
  const input = gatherInput();
  if (S.sim && amHost()) {
    if (!S.paused) {
      S.acc = (S.acc || 0) + dt;
      while (S.acc >= 1 / 60) {
        S.sim.setInput(selfId(), input);
        for (const [id, inp] of S.remote) S.sim.setInput(id, inp);
        S.sim.tick(1 / 60);
        S.acc -= 1 / 60;
        if (S.sim.state.result) break;
      }
      if (S.sim.state.result && !S.ending) {
        S.ending = true;
        const result = S.sim.state.result;
        sfx[result === "win" ? "win" : "lose"]();
        setTimeout(() => {
          if (S.sim && S.sim.state.result === result) finishCombat(result);
        }, 880);
      }
    }
    const view = S.sim.view();
    noteCodex(view);
    const hits = S.sim.takeHits();
    noteHits(hits);
    if (hits.length) S.unsentHits.push(...hits);
    if (S.net && now - S.lastSnap > 40) {
      S.lastSnap = now;
      const snap = packSnap(view);
      snap.hits = [...new Set(S.unsentHits)];
      S.unsentHits = [];
      S.net.send({ t: "snap", snap });
    }
    drawFrame(view, input);
    updateHud(view);
    return;
  }
  if (S.net && !amHost()) {
    if (now - S.lastInput > 40) {
      S.lastInput = now;
      S.net.send({ t: "input", input });
    }
    const view = presented(now);
    if (view) {
      predict(view, input, dt);
      noteCodex(view);
      drawFrame(view, input);
      updateHud(view);
    }
  }
}

function presented(now) {
  if (!S.snap || !S.run?.combat) return null;
  const age = Math.min(0.12, (now - S.snapAt) / 1000);
  const view = unpackSnap(S.snap, S.run.combat, S.run.combat.roster || []);
  for (const b of view.bullets) {
    b.x += (b.vx || 0) * age;
    b.y += (b.vy || 0) * age;
  }
  for (const s of view.shots) {
    s.x += (s.vx || 0) * age;
    s.y += (s.vy || 0) * age;
  }
  return view;
}

function predict(view, input, dt) {
  const me = view.players.find((p) => p.id === selfId());
  if (!me) return;
  if (!S.ghost) S.ghost = { x: me.x, y: me.y, debuffs: me.debuffs, stats: normalizeStats(computeStats(S.profile.equip)), hp: me.hp, dead: me.dead, left: false };
  const err = Math.hypot(me.x - S.ghost.x, me.y - S.ghost.y);
  if (err > 96) {
    S.ghost.x = me.x;
    S.ghost.y = me.y;
  } else {
    S.ghost.x += (me.x - S.ghost.x) * 0.2;
    S.ghost.y += (me.y - S.ghost.y) * 0.2;
  }
  S.ghost.debuffs = me.debuffs;
  S.ghost.stats = normalizeStats(computeStats(S.profile.equip));
  S.ghost.hp = me.hp;
  S.ghost.dead = me.dead || me.hp <= 0;
  if (!S.paused) {
    stepBody(S.ghost, input, dt);
    applyArenaForces(S.ghost, view.drift, view.hazards, dt);
  }
}

function drawFrame(view, input) {
  if (!S.ctx) return;
  const me = view.players.find((p) => p.id === selfId());
  const ghost = S.sim ? null : S.ghost;
  draw(S.ctx, view, {
    localId: selfId(),
    ghost,
    aim: input.aim,
    ghostRadius: ghost ? bodyRadius(ghost) : 11,
    shake: me && me.hurt > 0.35 ? me.hurt : 0,
  });
}

function noteCodex(view) {
  const me = view.players.find((p) => p.id === selfId());
  if (!me) return;
  let changed = false;
  for (const id of Object.keys(me.debuffs || {})) {
    if (!S.profile.codex[id]) {
      S.profile.codex[id] = 1;
      changed = true;
    }
  }
  if (changed) save(S.profile);
  if (S.prevHp != null && me.hp < S.prevHp - 0.5) sfx.hurt();
  S.prevHp = me.hp;
}

const hitHeard = { self: 0, ally: 0 };

function noteHits(ids) {
  if (!ids?.length) return;
  const now = performance.now();
  const me = selfId();
  let self = false;
  let ally = false;
  for (const id of ids) {
    if (id === me) self = true;
    else ally = true;
  }
  if (self && now - hitHeard.self > 90) {
    sfx.hitSelf();
    hitHeard.self = now;
  }
  if (ally && now - hitHeard.ally > 140) {
    sfx.hitAlly();
    hitHeard.ally = now;
  }
}

function updateHud(view) {
  const hud = document.getElementById("hud");
  if (!hud) return;
  const me = view.players.find((p) => p.id === selfId());
  const enemies = (view.enemies || [])
    .filter((e) => !e.dead)
    .map((e) => {
      const ratio = Math.max(0, e.hp / e.maxHp);
      return `<div class="ebar"><span>${esc(e.name)}</span><div class="track"><div style="width:${ratio * 100}%"></div></div><em>${Math.ceil(e.hp)}</em></div>`;
    })
    .join("");
  const dbs = me
    ? Object.entries(me.debuffs)
        .map(([id, v]) => {
          const d = DEBUFF_BY_ID[id];
          return `<span class="debuff" style="--c:${d?.color || "#fff"}">${debuffMark(id)}<span>${esc(d?.name || id)} ${Math.ceil(v.time)}s</span></span>`;
        })
        .join("")
    : "";
  const skill = skillInfo(me ? computeStats(S.profile.equip).skill : "basic");
  const partyHtml = view.players
    .filter((p) => !p.left)
    .map((p) => {
      const reviving = p.down > 0 && p.hp <= 0 && !p.dead;
      const ratio = reviving
        ? Math.max(0, Math.min(1, (p.revive || 0) / (p.reviveNeed || 1)))
        : p.maxHp
          ? Math.max(0, p.hp / p.maxHp)
          : 0;
      const label = p.dead ? "脱落" : reviving ? "復活" : `${Math.ceil(p.hp)}`;
      return `<div class="pchip"><i style="background:${esc(p.color)}"></i><b>${esc(p.name)}</b><div class="track"><div class="${reviving ? "revive" : ""}" style="width:${ratio * 100}%"></div></div><em>${label}</em></div>`;
    })
    .join("");
  const banner = view.result === "win" ? "勝った" : view.result === "lose" ? "倒れた" : "";
  const meReviving = me && me.down > 0 && me.hp <= 0 && !me.dead;
  const selfNum = !me
    ? ""
    : meReviving
      ? `復活 ${Math.ceil(me.revive || 0)} / ${me.reviveNeed || 0}`
      : `${Math.ceil(Math.max(0, me.hp))} / ${me.maxHp}`;
  hud.innerHTML = `
    <div class="hud-top">${enemies}</div>
    <div class="hud-banner">${banner}</div>
    <div class="hud-bottom">
      <div class="hud-self">
        <strong>${esc(S.profile.name)}</strong>
        <div class="hp-num${meReviving ? " revive" : ""}">${selfNum}</div>
        <div class="debuffs">${dbs || `<span class="muted">変調なし ・ ${esc(skill.name)}</span>`}</div>
      </div>
      <div class="hud-party">${partyHtml}</div>
    </div>`;
  const leave = document.getElementById("leave-btn");
  if (leave) leave.textContent = S.askAbort ? "中断する" : "離脱";
  const pause = document.getElementById("pause");
  if (pause) pause.classList.toggle("hidden", !S.paused);
}

function syncPartyGear() {
  if (!amHost() || !S.run || S.run.phase === "combat") return;
  let changed = false;
  for (const m of party()) {
    const before = S.run.party[m.id];
    const prevMax = S.run.maxSeen?.[m.id] || m.stats.maxHp;
    let hp = S.run.party[m.id];
    if (hp == null) hp = m.stats.maxHp;
    if (m.stats.maxHp > prevMax) hp += m.stats.maxHp - prevMax;
    hp = Math.min(m.stats.maxHp, Math.max(1, hp));
    S.run.maxSeen[m.id] = m.stats.maxHp;
    S.run.party[m.id] = hp;
    if (hp !== before) changed = true;
  }
  if (changed) publish();
}

function hostMaybeAdvance() {
  if (!amHost() || !S.run || S.advancing) return;
  if (S.run.phase === "map") {
    const members = party();
    const votes = members.map((m) => m.vote).filter((v) => v && v.n === S.run.voteNonce && v.c >= 0 && v.c <= 2);
    if (!S.net) return;
    const all = members.length > 0 && votes.length >= members.length;
    const timed = Date.now() > (S.run.voteUntil || 0) && votes.length > 0;
    if (all || timed) {
      const tally = [0, 0, 0];
      for (const v of votes) tally[v.c] += 1;
      let best = 0;
      for (let i = 1; i < 3; i++) if (tally[i] > tally[best]) best = i;
      const tops = tally.map((n, i) => (n === tally[best] ? i : -1)).filter((i) => i >= 0);
      const mine = members.find((m) => m.self)?.vote;
      if (tops.length > 1 && mine && tops.includes(mine.c)) best = mine.c;
      S.advancing = true;
      commitChoice(best);
      S.advancing = false;
    }
  } else if (S.run.phase === "loot" || S.run.phase === "story" || S.run.phase === "clear" || S.run.phase === "bossdone" || S.run.phase === "bosslose") {
    if (!S.net) return;
    const members = party();
    if (members.length && members.every((m) => (m.ack || 0) >= S.run.nonce)) {
      S.advancing = true;
      afterBarrier();
      S.advancing = false;
    }
  }
}

function commitChoice(index) {
  const node = choiceAt(S.dungeon, S.run.floor, S.run.step, index);
  S.run.history.push({ f: S.run.floor, s: S.run.step, c: index });
  openNode(node);
}

function openNode(node) {
  if (node.type === "battle" || node.type === "elite") beginCombat(node.fight, node.chests);
  else if (node.type === "box1" || node.type === "box2" || node.type === "box3") beginLoot(node.label, node.chests, false);
  else if (node.type === "event" || node.type === "spring") beginStory(node.event);
  else if (node.type === "mystery") openMystery(node.mystery);
}

function openMystery(m) {
  if (!m) return;
  if (m.kind === "ambush") beginCombat(m.fight, m.chests, true);
  else if (m.kind === "chest") beginLoot("謎の宝", m.chests, false);
  else if (m.kind === "trap") beginStory("trap", m);
  else if (m.kind === "heal") beginStory("mheal");
  else if (m.kind === "bless") beginStory("mbless");
}

function beginCombat(fight, chests, mystery) {
  const members = party();
  const spec = realizeFight(fight, S.run.floor || 1, members.length, S.run.weaken || 1);
  if (mystery && spec) spec.name = `謎・${spec.name}`;
  const trap = S.run.trap;
  S.run.weaken = 1;
  S.run.trap = null;
  S.run.reward = chests || [];
  const ids = members.map((m) => m.id);
  S.run.combat = {
    ...combatMeta(spec),
    roster: members.map((m) => ({ id: m.id, name: m.name, color: colorFor(m.id, ids) })),
  };
  S.run.phase = "combat";
  S.run.nonce += 1;
  if (amHost()) {
    S.sim = createCombat({
      players: members.map((m) => ({
        id: m.id,
        name: m.name,
        color: colorFor(m.id, ids),
        stats: m.stats,
        hp: Math.min(m.stats.maxHp, S.run.party[m.id] ?? m.stats.maxHp),
        downs: S.run.downs?.[m.id] || 0,
        bless: 1 + (S.run.bless || 0),
      })),
      spec,
      seed: hashStr(`${S.run.seed}:c:${S.run.nonce}`),
      trap,
    });
    S.remote.clear();
  }
  publish();
  showPhase();
}

function finishCombat(result) {
  if (!S.sim) return;
  S.run.downs = S.run.downs || {};
  for (const p of S.sim.state.players) {
    if (p.left) continue;
    S.run.downs[p.id] = p.downs || 0;
    S.run.party[p.id] = p.hp > 0 ? Math.ceil(p.hp) : Math.ceil(p.maxHp * 0.35);
  }
  const reward = S.run.reward || [];
  S.sim = null;
  if (result !== "win") {
    S.run.phase = S.run.mode === "boss" ? "bosslose" : "wipe";
    S.run.nonce += 1;
    publish();
    showPhase();
    return;
  }
  if (S.run.mode === "boss") {
    S.run.phase = "bossdone";
    S.run.nonce += 1;
    publish();
    showPhase();
    return;
  }
  if (reward.length) beginLoot("勝利の宝箱", reward, false);
  else advanceStep();
}

function beginLoot(title, chests, final) {
  S.run.phase = "loot";
  S.run.loot = { title, chests, final: !!final };
  S.run.nonce += 1;
  publish();
  showPhase();
  sfx.chest();
}

function beginStory(kind, extra) {
  S.run.phase = "story";
  S.run.story = {
    kind,
    debuff: extra?.debuff || null,
    power: extra?.power || 0.7,
    dur: extra?.dur || 8,
  };
  S.run.nonce += 1;
  if (amHost()) applyStoryEffects();
  publish();
  showPhase();
}

function applyStoryEffects() {
  const kind = S.run.story?.kind;
  const key = `${S.run.nonce}:fx`;
  if (S.hostFx === key) return;
  S.hostFx = key;
  if (kind === "spring") healAll(0.45);
  if (kind === "fountain") healAll(0.7);
  if (kind === "purify") {
    S.run.trap = null;
    healAll(0.2);
  }
  if (kind === "echo") S.run.weaken = 0.82;
  if (kind === "mheal") healAll(0.4);
  if (kind === "mbless") S.run.bless = Math.min(0.45, (S.run.bless || 0) + 0.15);
  if (kind === "gamble") {
    for (const m of party()) {
      if (gambleOf(m.id) === "lose") {
        const max = m.stats.maxHp;
        S.run.party[m.id] = Math.max(1, Math.round((S.run.party[m.id] ?? max) * 0.7));
      }
    }
  }
  if (kind === "trap") {
    S.run.trap = { debuff: S.run.story.debuff, power: S.run.story.power, dur: S.run.story.dur };
    for (const m of party()) {
      const max = m.stats.maxHp;
      S.run.party[m.id] = Math.max(1, Math.round((S.run.party[m.id] ?? max) * 0.75));
    }
  }
}

function healAll(frac) {
  for (const m of party()) {
    const max = m.stats.maxHp;
    const hp = S.run.party[m.id] ?? max;
    S.run.party[m.id] = Math.min(max, Math.round(hp + max * frac));
  }
}

function advanceStep() {
  const steps = FLOOR_STEPS[S.run.floor - 1] || 0;
  S.run.step += 1;
  if (S.run.step >= steps) {
    S.run.floor += 1;
    S.run.step = 0;
    S.run.bless = 0;
    if (S.run.floor >= 5) {
      beginLoot("最下層の宝物庫", hoardChests(), true);
      return;
    }
  }
  S.run.phase = "map";
  S.run.voteNonce += 1;
  S.run.voteUntil = Date.now() + 20000;
  S.run.story = null;
  S.run.loot = null;
  S.run.combat = null;
  publish();
  showPhase();
}

function afterBarrier() {
  if (!S.run) return;
  if (S.run.phase === "loot") {
    if (S.run.loot?.final) {
      S.run.phase = "clear";
      S.run.nonce += 1;
      publish();
      showPhase();
      return;
    }
    advanceStep();
    return;
  }
  if (S.run.phase === "story") {
    advanceStep();
    return;
  }
  if (S.run.phase === "clear" || S.run.phase === "bossdone" || S.run.phase === "bosslose") endToHub();
}

function acknowledge() {
  if (!S.run) return;
  if (!S.net) {
    afterBarrier();
    return;
  }
  publishPresence({ ack: S.run.nonce });
  if (amHost()) hostMaybeAdvance();
}

function endToHub() {
  stopLoop();
  S.sim = null;
  S.run = null;
  S.dungeon = null;
  S.screen = "hub";
  S.askRetreat = false;
  if (S.net && amHost()) S.net.send({ t: "run", run: null });
  paint();
}

function retryFloor() {
  S.run.step = 0;
  S.run.history = S.run.history.filter((h) => h.f < S.run.floor);
  S.run.bless = 0;
  S.run.trap = null;
  S.run.weaken = 1;
  for (const m of party()) {
    S.run.party[m.id] = m.stats.maxHp;
    S.run.maxSeen[m.id] = m.stats.maxHp;
  }
  S.run.phase = "map";
  S.run.voteNonce += 1;
  S.run.voteUntil = Date.now() + 20000;
  S.run.nonce += 1;
  publish();
  showPhase();
}

function beginDungeon() {
  const members = party();
  const seed = (Math.random() * 0xffffffff) >>> 0;
  const partyHp = {};
  const maxSeen = {};
  for (const m of members) {
    partyHp[m.id] = m.stats.maxHp;
    maxSeen[m.id] = m.stats.maxHp;
  }
  S.dungeon = generateDungeon(seed);
  S.run = {
    seed,
    mode: "dungeon",
    floor: 1,
    step: 0,
    phase: "map",
    history: [],
    voteNonce: 1,
    voteUntil: Date.now() + 20000,
    nonce: 1,
    party: partyHp,
    maxSeen,
    downs: {},
    bless: 0,
    trap: null,
    weaken: 1,
    combat: null,
    reward: [],
    loot: null,
    story: null,
    bossId: null,
  };
  S.phaseKey = "";
  publish();
  showPhase();
}

function beginBoss(id) {
  const fight = getBoss(id);
  if (!fight) return;
  const members = party();
  const ids = members.map((m) => m.id);
  const seed = (Math.random() * 0xffffffff) >>> 0;
  const partyHp = {};
  const maxSeen = {};
  for (const m of members) {
    partyHp[m.id] = m.stats.maxHp;
    maxSeen[m.id] = m.stats.maxHp;
  }
  S.dungeon = null;
  S.run = {
    seed,
    mode: "boss",
    bossId: id,
    floor: 0,
    step: 0,
    phase: "combat",
    history: [],
    voteNonce: 0,
    voteUntil: 0,
    nonce: 1,
    party: partyHp,
    maxSeen,
    downs: {},
    bless: 0,
    trap: null,
    weaken: 1,
    reward: [],
    loot: null,
    story: null,
    combat: null,
  };
  const spec = realizeFight(fight, 1, members.length, 1);
  S.run.combat = {
    ...combatMeta(spec),
    roster: members.map((m) => ({ id: m.id, name: m.name, color: colorFor(m.id, ids) })),
  };
  if (amHost()) {
    S.sim = createCombat({
      players: members.map((m) => ({
        id: m.id,
        name: m.name,
        color: colorFor(m.id, ids),
        stats: m.stats,
        hp: m.stats.maxHp,
        downs: S.run.downs?.[m.id] || 0,
        bless: 1,
      })),
      spec,
      seed: hashStr(`${seed}:boss:${id}`),
      trap: null,
    });
    S.remote.clear();
  }
  S.phaseKey = "";
  publish();
  showPhase();
}

function applyRun(data) {
  if (!data || data.phase === "hub") {
    stopLoop();
    S.run = null;
    S.dungeon = null;
    S.sim = null;
    if (data?.phase === "hub" || (S.screen !== "title" && S.screen !== "help" && S.screen !== "notes" && S.screen !== "lobby")) {
      S.screen = "hub";
      paint();
    }
    return;
  }
  const prev = S.run;
  S.run = data;
  if (data.seed && data.mode === "dungeon") S.dungeon = generateDungeon(data.seed);
  if (data.phase !== "combat") S.sim = null;
  const same = prev && prev.phase === data.phase && prev.nonce === data.nonce && prev.voteNonce === data.voteNonce;
  if (same && S.screen === "combat") return;
  showPhase();
}

function onNet(ev) {
  if (!S.net) return;
  if (ev.type === "presence" || ev.type === "join") {
    refreshHost();
    syncPartyGear();
    if (ev.type === "join" && amHost() && S.run) publish();
    if (S.screen === "lobby" || S.screen === "hub" || S.screen === "map" || S.screen === "bosses") paint();
    else if (S.screen === "loot" && S.lootLock) paint();
    hostMaybeAdvance();
  } else if (ev.type === "leave") {
    refreshHost();
    if (S.sim) S.sim.drop(ev.userId);
    if (ev.userId === S.hostId || (S.wantHost === false && S.hostId && ev.userId === S.hostId)) {
      abortRoom("部屋主が離れた。装備は残っている。");
      return;
    }
    if (!amHost() && ev.userId === S.hostId) abortRoom("部屋主が離れた。装備は残っている。");
  } else if (ev.type === "error") {
    const code = ev.error?.code || "";
    S.banner = code === "room-full" ? "この部屋は満員だ（最大4人）。" : "通信に失敗した。コードを確認して、もう一度。";
    if (S.screen === "lobby" || S.screen === "title") paint();
  } else if (ev.type === "mail") {
    refreshHost();
    const fromHost = ev.userId === S.hostId;
    if (ev.data?.t === "input" && amHost()) S.remote.set(ev.userId, ev.data.input);
    if (!fromHost) return;
    if (ev.data?.t === "run") applyRun(ev.data.run);
    if (ev.data?.t === "snap") {
      S.snap = ev.data.snap;
      S.snapAt = performance.now();
      if (!amHost()) noteHits(ev.data.snap.hits);
    }
  }
}

async function openRoom(code, wantHost) {
  S.banner = "部屋を結んでいる…";
  S.screen = "lobby";
  S.roomCode = code;
  S.wantHost = wantHost;
  paint();
  try {
    if (S.net) await S.net.leave();
    S.net = await connectRoom({
      code,
      presence: {
        name: (S.profile.name || "探索者").slice(0, 10),
        host: wantHost,
        claim: Date.now(),
        ready: false,
        stats: publicStats(computeStats(S.profile.equip)),
        vote: null,
        ack: 0,
      },
      onEvent: (ev) => onNet(ev),
    });
    S.wantHost = wantHost;
    refreshHost();
    const url = new URL(location.href);
    url.searchParams.set("room", code);
    history.replaceState(null, "", url);
    S.banner = "";
    paint();
  } catch (err) {
    console.error(err);
    S.net = null;
    S.banner = "部屋を開けなかった。通信できる状態で、もう一度。";
    S.screen = "title";
    paint();
  }
}

async function abortRoom(msg) {
  stopLoop();
  const net = S.net;
  S.net = null;
  S.run = null;
  S.sim = null;
  S.dungeon = null;
  S.screen = "title";
  S.banner = msg;
  if (net) await net.leave().catch(() => {});
  paint();
}

function persistName() {
  const input = document.querySelector("#player-name");
  if (!input) return;
  S.profile.name = input.value.trim().slice(0, 10) || "探索者";
  save(S.profile);
}

function takeItem(item, mode) {
  if (mode === "stash") {
    if (S.profile.stash.length >= 16) return false;
    S.profile.stash.push(item);
  } else {
    const prev = S.profile.equip[item.slot];
    S.profile.equip[item.slot] = item;
    if (prev && S.profile.stash.length < 16) S.profile.stash.push(prev);
  }
  save(S.profile);
  publishPresence();
  return true;
}

function currentChestItem() {
  const chest = S.run?.loot?.chests?.[S.lootIndex];
  if (!chest) return null;
  return chestItem(S.run.seed, `${S.run.nonce}:${S.lootIndex}`, chest.tier);
}

function finishCurrentLoot() {
  if (S.lootLock) return;
  const chests = S.run?.loot?.chests || [];
  if (S.lootIndex < chests.length - 1) {
    S.lootIndex += 1;
    sfx.chest();
    paint();
    return;
  }
  if (S.net) {
    S.lootLock = true;
    paint();
  }
  acknowledge();
}


function noteMark() {
  return S.profile.seenNote === PATCHES[0]?.id ? "" : `<i class="note-dot" aria-hidden="true"></i>`;
}

const VIEWS = {
  title() {
    return `<section class="sheet center-sheet title-sheet">
      <p class="kicker">円の内で生き、円の外を撃て</p>
      <h1>ZeruDora</h1>
      <p class="lead">分かれ道を読み、装備を重ね、弾幕の環を潜る。ひとりでも、四人まででも。</p>
      <label class="name-label">名前<input id="player-name" maxlength="10" value="${esc(S.profile.name)}"></label>
      ${S.banner ? `<p class="banner">${esc(S.banner)}</p>` : ""}
      <div class="row">
        <button class="primary" type="button" data-act="solo">ひとりで潜る</button>
        <button type="button" data-act="make-room">部屋を作る</button>
        <button type="button" data-act="help">遊び方</button>
        <button type="button" data-act="notes">更新履歴${noteMark()}</button>
      </div>
      <form class="join" data-act="join-form">
        <input id="room-code" maxlength="4" placeholder="部屋コード" value="${esc(S.prefill)}" autocapitalize="characters">
        <button type="submit">入室</button>
      </form>
      <p class="fine">最大4人。ブラウザ同士でつながる。ホストが離れると、その探索は終わる。</p>
    </section>`;
  },
  help() {
    return `<section class="sheet">
      <header class="sheet-head"><h2>遊び方</h2></header>
      <div class="sheet-scroll"><ul class="help">
        <li>分かれ道はいつも三つ。通常戦闘、強敵戦闘、宝箱1〜3、癒しの泉、イベント、謎。種類は入る前に見える。宝箱の数字は、出る装備の数で、品に優劣はない。泉は最大体力の七割を戻す。</li>
        <li>体力は、姿を見れば分かる。自分も仲間も、体の満ち方と周りの環が残り。立っている人がいなくなると、その場で敗北になる。</li>
        <li>攻撃の型はアクセに一つ。連射や光槍や榴弾は抑えめで、跳ねる・戻る・渦を巻く・盾になる、といった変わり種もある。</li>
        <li>戦闘は円の中。自分は円の内側を自由に動き、敵は外側を回って弾を撃つ。照準のほうへ撃って倒す。</li>
        <li>操作は WASD か矢印、または左スティックで移動。照準はマウス、右スティック、Q と E。攻撃は向いているあいだ、自分の位置から出続ける。環刃は、マウスで指した場所を中心に三つの玉が回る。距離は指した場所に合わせ、ステージの半分まで。右スティックは倒すほど遠くなる。メニューは十字か左スティックで動き、A で決める。選んでいるボタンは色が反転する。触れる画面は左で移動、右で照準。</li>
        <li>通常戦闘の宝箱は1〜2個、強敵は2〜4個。中身はアクセ、頭、体、腕、足、腰。</li>
        <li>攻撃力は腕、体力は体、移動速度は足、攻撃の変化はアクセだけ。デバフ耐性は、種類ごとに決まっている三部位にしか付かない。同じ効果は一つの装備に2つ、または3つ重なることがある。攻撃の変化はアクセに一つだけ付く。</li>
        <li>被弾はそのまま痛い。強いデバフは、耐性を積まないとまず勝てない。耐性は100%まで積める。</li>
        <li>階層は5つ。4階層を抜けると、5階層は宝箱だけの宝物庫で、踏破になる。倒れるとその階層の入口に戻る。装備は残る。</li>
        <li>深層の影は三体で、戦い方そのものが別々だ。光っているあいだはまだ傷つかない。ダメージのない厚い弾でも変調が付く。暗闇は、自分の周りだけが見え、外側はまったく見えなくなる。残りがわずかになると、動きが荒くなる。</li>
        <li>深層の影を倒すと、持ち物と装備から一つが選ばれる。その装備についている耐性を、一つだけ75%にできる。</li>
        <li>マルチは投票で進路を決める。宝箱は全員に同じ品が出て、装備する・しまう・手放すは各自で選ぶ。倒れた仲間に攻撃を当てると復活ゲージが貯まる。倒れるほど、その人のゲージは長くなる。</li>
      </ul></div>
      <div class="sheet-actions"><button class="primary" type="button" data-act="back-title">戻る</button></div>
    </section>`;
  },
  notes() {
    const body = PATCHES.map(
      (note) => `<article class="note">
        <header><h3>${esc(note.title)}</h3><time>${esc(note.date)}</time></header>
        <ul>${note.items.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>
      </article>`,
    ).join("");
    return `<section class="sheet">
      <header class="sheet-head">
        <p class="kicker">ZeruDora</p>
        <h2>更新履歴</h2>
        <p class="lead">新しいものから並んでいる。</p>
      </header>
      <div class="sheet-scroll notes" data-scroll="notes">${body}</div>
      <div class="sheet-actions"><button class="primary" type="button" data-act="notes-back">戻る</button></div>
    </section>`;
  },
  lobby() {
    const members = S.net ? party() : [];
    const cards = members
      .map((m) => `<li><i style="background:${esc(m.color)}"></i>${esc(m.name)}${m.host ? " ・ 部屋主" : ""}${m.ready ? " ・ 準備" : ""}</li>`)
      .join("");
    return `<section class="sheet center-sheet">
      <p class="kicker">部屋</p>
      <h2 class="code">${esc(S.roomCode || "····")}</h2>
      <p class="lead">${S.banner || (amHost() ? "このコードを渡す。最大4人。" : "部屋主の開始を待っている。")}</p>
      <ul class="roster">${cards || "<li>接続を待っている…</li>"}</ul>
      <div class="row">
        ${amHost() ? `<button class="primary" type="button" data-act="start-run" ${members.length ? "" : "disabled"}>探索を始める</button>` : `<button class="primary" type="button" data-act="ready">${party().find((m) => m.self)?.ready ? "準備を取り消す" : "準備した"}</button>`}
        <button type="button" data-act="copy-code">コードをコピー</button>
        <button type="button" data-act="leave-room">出る</button>
      </div>
    </section>`;
  },
  hub() {
    const stats = computeStats(S.profile.equip);
    const members = S.net ? party() : [];
    const ready = !S.net || members.every((m) => m.ready || m.host);
    return `<section class="sheet hub">
      <header class="hub-head">
        <div><p class="kicker">${S.net ? `部屋 ${esc(S.roomCode)}` : "単独"}</p><h2>${esc(S.profile.name)}</h2></div>
        <div class="row">
          ${amHost() ? `<button class="primary" type="button" data-act="start-dungeon" ${S.net && !ready ? "disabled" : ""}>ダンジョンへ</button>` : `<button class="primary" type="button" data-act="ready">${party().find((m) => m.self)?.ready ? "準備を取り消す" : "準備した"}</button>`}
          <button type="button" data-act="bosses">深層の影</button>
          <button type="button" data-act="codex">体験録</button>
          <button type="button" data-act="notes">更新履歴${noteMark()}</button>
          <button type="button" data-act="toggle-sound">${S.profile.sound ? "音あり" : "音なし"}</button>
          ${S.net ? `<button type="button" data-act="leave-room">部屋を出る</button>` : `<button type="button" data-act="back-title">タイトル</button>`}
        </div>
      </header>
      ${S.net ? `<ul class="roster compact">${members.map((m) => `<li><i style="background:${esc(m.color)}"></i>${esc(m.name)}${m.host ? " ・ 主" : ""}${m.ready ? " ・ 準備" : ""}</li>`).join("")}</ul>` : ""}
      <div class="hub-body">
        <section class="panel">
          <h3>装備</h3>
          <div class="panel-scroll" data-scroll="gear"><ul class="gear-list">${GEAR_ORDER.map((slot) => gearRow(slot)).join("")}</ul></div>
        </section>
        <section class="panel">
          <h3>ステータス</h3>
          <div class="panel-scroll" data-scroll="stats">
            <ul class="stats">
              <li><span class="mark-label">${statMark("atk")}<span>攻撃力</span></span><b>${stats.atk}</b><small>基礎8 / 腕の上昇×4</small></li>
              <li><span class="mark-label">${statMark("hp")}<span>体力</span></span><b>${stats.maxHp}</b><small>基礎100 + 体</small></li>
              <li><span class="mark-label">${statMark("spd")}<span>移動速度</span></span><b>${movePercent(stats.spd)}%</b><small>足の上昇×12%</small></li>
              <li>攻撃 <b>${esc(skillInfo(stats.skill).name)}</b><small>${esc(skillInfo(stats.skill).blurb)}</small></li>
            </ul>
            <ul class="resists">
              ${DEBUFFS.map((d) => `<li style="--c:${d.color}"><span class="mark-label">${debuffMark(d.id)}<span>${esc(d.name)}</span></span><div class="track"><div style="width:${stats.res[d.id]}%"></div></div><em>${stats.res[d.id]}%</em></li>`).join("")}
            </ul>
            <p class="fine">踏破 ${S.profile.clears} 回。耐性は100%で頭打ち。</p>
          </div>
        </section>
        <section class="panel">
          <h3>持ち物 ${S.profile.stash.length}/16</h3>
          <div class="panel-scroll" data-scroll="stash">
            <ul class="stash-list">${S.profile.stash.map((item, i) => stashRow(item, i)).join("") || `<li class="empty-row"><p class="muted">まだない。宝箱から入る。</p></li>`}</ul>
            <p class="fine">深層の影に説明書きはない。ダンジョンで耐性を積んでから挑む。</p>
          </div>
        </section>
      </div>
    </section>`;
  },
  bosses() {
    return `<section class="sheet">
      <header class="sheet-head">
        <p class="kicker">別枠</p>
        <h2>深層の影</h2>
        <p class="lead">何を撃ってきて、どの変調を載せるかは書いていない。当たって、倒れて、装備を変えて、また来る。</p>
      </header>
      <div class="sheet-scroll boss-list">
        ${BOSSES.map((b) => `<article><h3>${esc(b.name)}</h3><p>${S.profile.bosses[b.id] ? `討伐 ${S.profile.bosses[b.id]}` : "記録なし"}</p>${amHost() ? `<button class="primary" type="button" data-act="fight-boss" data-id="${b.id}">挑む</button>` : `<p class="fine">部屋主が挑む。</p>`}</article>`).join("")}
      </div>
      <div class="sheet-actions"><button type="button" data-act="to-hub">拠点へ</button></div>
    </section>`;
  },
  codex() {
    return `<section class="sheet">
      <header class="sheet-head">
        <h2>体験録</h2>
        <p class="lead">受けた変調だけ、ここに残る。</p>
      </header>
      <div class="sheet-scroll codex">
        ${DEBUFFS.map((d) => {
          const known = S.profile.codex[d.id];
          return `<article><h3 style="color:${d.color}">${known ? `${debuffMark(d.id)}<span>${esc(d.name)}</span>` : "？？？"}</h3><p>${known ? esc(d.text) : "まだ受けていない。"}</p></article>`;
        }).join("")}
      </div>
      <div class="sheet-actions"><button type="button" data-act="to-hub">戻る</button></div>
    </section>`;
  },
  map() {
    const floor = S.run.floor;
    const step = S.run.step;
    const steps = FLOOR_STEPS[floor - 1] || 1;
    const choices = S.dungeon.floors[floor - 1][step];
    const mine = party().find((m) => m.self)?.vote;
    const left = Math.max(0, Math.ceil(((S.run.voteUntil || 0) - Date.now()) / 1000));
    const doors = choices
      .map((node, i) => {
        const voted = mine && mine.n === S.run.voteNonce && mine.c === i;
        const pips = party()
          .filter((m) => m.vote && m.vote.n === S.run.voteNonce && m.vote.c === i)
          .map((m) => `<i style="background:${esc(m.color)}"></i>`)
          .join("");
        return `<button type="button" class="door door-${node.type}${voted ? " voted" : ""}" data-act="pick" data-i="${i}">
          <small>${["左", "中", "右"][i]}</small>
          <strong>${esc(node.label)}</strong>
          <em>${esc(node.note)}</em>
          <span class="pips">${pips}</span>
        </button>`;
      })
      .join("");
    const bars = party()
      .map((m) => {
        const hp = S.run.party?.[m.id] ?? m.stats.maxHp;
        const ratio = Math.max(0, Math.min(1, hp / m.stats.maxHp));
        return `<div class="pchip"><i style="background:${esc(m.color)}"></i><b>${esc(m.name)}</b><div class="track"><div style="width:${ratio * 100}%"></div></div><em>${Math.ceil(hp)}</em></div>`;
      })
      .join("");
    return `<section class="sheet map-sheet">
      <header class="hub-head">
        <div><p class="kicker">${floor} / 5 階層 ・ ${esc(FLOOR_NAME[floor] || "")}</p><h2>分岐 ${step + 1} / ${steps}</h2></div>
        <div id="vote-count" class="fine">${S.net ? `投票 ${left}秒` : "進路を選ぶ"}</div>
      </header>
      <div class="party">${bars}</div>
      <p class="trail">${esc(trailText())}</p>
      <div class="fork">${doors}</div>
      <div class="sheet-actions">
        ${S.net && !amHost() ? `<p class="fine">票が割れたら部屋主の票が優先される。</p>` : ""}
        ${amHost() ? `<div class="row">${S.askRetreat ? `<button class="danger" type="button" data-act="retreat">装備を持って戻る</button>` : ""}<button type="button" data-act="ask-retreat">${S.askRetreat ? "やめる" : "撤収"}</button></div>` : ""}
      </div>
    </section>`;
  },
  combat() {
    const leave = amHost()
      ? `<button id="leave-btn" class="hud-leave" type="button" data-act="ask-abort">離脱</button>`
      : `<button class="hud-leave" type="button" data-act="leave-room">部屋を出る</button>`;
    return `<section class="combat-wrap">
      <canvas id="cv" width="960" height="640" aria-label="戦闘の円"></canvas>
      <div id="hud"></div>
      ${leave}
      <div id="pause" class="pause${S.paused ? "" : " hidden"}"><p>中断中</p><button type="button" data-act="unpause">再開</button><button type="button" data-act="retreat">拠点へ</button></div>
      <p class="combat-hint">移動 WASD・左スティック。照準はマウス・右スティック・Q/E。攻撃は向いているあいだ出続ける。</p>
    </section>`;
  },
  loot() {
    const chests = S.run.loot?.chests || [];
    const waiting = S.net ? party().filter((m) => (m.ack || 0) < (S.run.nonce || 0)) : [];
    if (S.lootLock) {
      return `<section class="sheet center-sheet">
        <p class="kicker">${esc(S.run.loot?.title || "宝箱")}</p>
        <h2>選択した</h2>
        <p class="lead">この品の扱いは決めた。仲間が選び終えると先へ進む。</p>
        <ul class="roster">${waiting.map((m) => `<li><i style="background:${esc(m.color)}"></i>${esc(m.name)}が選んでいる</li>`).join("") || "<li>全員が決めた。</li>"}</ul>
      </section>`;
    }
    const item = currentChestItem();
    if (!item) {
      return `<section class="sheet center-sheet"><p>空だった。</p><div class="sheet-actions"><button class="primary" type="button" data-act="skip-loot">先へ</button></div></section>`;
    }
    const overflow = S.profile.equip[item.slot] && S.profile.stash.length >= 16;
    return `<section class="sheet loot-sheet">
      <header class="sheet-head">
        <div>
          <p class="kicker">${esc(S.run.loot?.title || "宝箱")} ${S.lootIndex + 1} / ${chests.length}</p>
          <h2>${esc(item.name)}</h2>
        </div>
        <p class="fine">${S.net ? "全員に同じ品。装備する・しまう・手放すは自分で決める。" : "装備する、しまう、手放すから選ぶ。"}</p>
      </header>
      ${offerHtml(item)}
      <div class="row sheet-actions">
        <button class="primary" type="button" data-act="equip-loot">${overflow ? "装備する（今のは消える）" : "装備する"}</button>
        <button type="button" data-act="stash-loot" ${S.profile.stash.length >= 16 ? "disabled" : ""}>しまう</button>
        <button type="button" data-act="skip-loot">手放す</button>
      </div>
    </section>`;
  },
  story() {
    const kind = S.run.story?.kind;
    const copy = storyCopy(kind);
    let body = "";
    let actions = `<button class="primary" type="button" data-act="ack">先へ</button>`;
    if (kind === "grind") {
      if (S.personal?.done) body = `<p>${esc(S.personal.text)}</p>`;
      else actions = `<button class="primary" type="button" data-act="grind">磨く</button>`;
    } else if ((kind === "trade" || (kind === "gamble" && S.personal?.gamble === "win")) && S.personal?.item && !S.personal.taken) {
      body = offerHtml(S.personal.item);
      actions = `<button class="primary" type="button" data-act="equip-personal">装備する</button><button type="button" data-act="stash-personal" ${S.profile.stash.length >= 16 ? "disabled" : ""}>しまう</button><button type="button" data-act="ack">いらない</button>`;
    } else if (kind === "gamble" && S.personal?.gamble === "lose") {
      body = `<p>牙が当たった。体力が減っている。</p>`;
      actions = `<button class="primary" type="button" data-act="ack">耐える</button>`;
    }
    const plain = body && !body.startsWith("<div class=\"loot-layout\"");
    return `<section class="sheet">
      <header class="sheet-head"><p class="kicker">出来事</p><h2>${esc(copy.title)}</h2><p class="lead">${esc(copy.body)}</p></header>
      ${plain || !body ? `<div class="sheet-scroll">${body}</div>` : body}
      <div class="row sheet-actions">${actions}</div>
    </section>`;
  },
  wipe() {
    return `<section class="sheet center-sheet">
      <h2>この階層で倒れた</h2>
      <p class="lead">${esc(FLOOR_NAME[S.run.floor] || "")}の入口まで戻される。体力は全快する。装備はそのまま。</p>
      ${amHost() ? `<div class="row"><button class="primary" type="button" data-act="retry">やり直す</button><button type="button" data-act="retreat">拠点へ</button></div>` : `<p>部屋主の判断を待っている。</p>`}
    </section>`;
  },
  clear() {
    return `<section class="sheet center-sheet">
      <p class="kicker">踏破</p>
      <h2>宝物庫を抜けた</h2>
      <p class="lead">五階層の底まで届いた。持った装備は、次の探索と深層に残る。</p>
      <button class="primary" type="button" data-act="ack">拠点へ戻る</button>
    </section>`;
  },
  bossresult() {
    const win = S.run.phase === "bossdone";
    const boss = getBoss(S.run.bossId);
    if (!win) {
      return `<section class="sheet center-sheet">
        <h2>戻された</h2>
        <p class="lead">まだ、届いていない。受けた変調は体験録に残る。</p>
        <button class="primary" type="button" data-act="ack">拠点へ</button>
      </section>`;
    }
    ensureBossGift();
    const gift = S.bossGift;
    const item = bossGiftItem();
    let body = `<p class="lead">${esc(boss?.name || "影")}は砕け、説明を残さなかった。</p>`;
    let actions = `<button class="primary" type="button" data-act="ack">拠点へ</button>`;
    if (gift?.done) {
      body += `<p>${esc(gift.text)}</p>`;
    } else if (!item) {
      body += `<p>引き上げられる耐性は、持ち物にも装備にもなかった。</p>`;
    } else {
      const where = gift.where === "equip" ? `装備の${SLOT_LABEL[gift.slot]}` : "持ち物";
      const choices = item.effects
        .map((ef, i) => {
          if (ef.k !== "res" || ef.v >= 75) return "";
          const name = DEBUFF_BY_ID[ef.id]?.name || ef.id;
          return `<button class="gift-res" type="button" data-act="raise-res" data-i="${i}">${debuffMark(ef.id)}<span>${esc(name)}耐性を75%にする（今 ${ef.v}%）</span></button>`;
        })
        .join("");
      body += `<p>褒美が一つ選ばれた。${esc(where)}の耐性を、一つだけ75%にできる。</p>
        <article class="item"><p class="kicker">${esc(where)}</p><div class="gear-name">${slotBadge(item.slot)}<h3>${esc(item.name)}</h3></div><ul class="gear-fx">${effectItems(item)}</ul></article>`;
      actions = `<div class="row">${choices}</div>`;
    }
    return `<section class="sheet center-sheet">
      <h2>影が沈んだ</h2>
      ${body}
      <div class="row sheet-actions">${actions}</div>
    </section>`;
  },
};

function trailText() {
  if (!S.dungeon || !S.run) return "";
  return S.run.history
    .map((h) => S.dungeon.floors[h.f - 1]?.[h.s]?.[h.c]?.label)
    .filter(Boolean)
    .join(" → ");
}

function storyCopy(kind) {
  if (EVENT_COPY[kind]) return EVENT_COPY[kind];
  if (kind === "trap") {
    const name = DEBUFF_BY_ID[S.run.story?.debuff]?.name || "変調";
    return { title: "罠だった", body: `${name}の棘が刺さった。体力が減り、次の戦闘の最初だけそれが残る。` };
  }
  if (kind === "fountain") return { title: "癒しの泉", body: "分かれた道の先に冷たい水が湧いている。最大体力の七割が戻る。" };
  if (kind === "mheal") return { title: "隠れた泉", body: "謎の先に水があった。体力が戻る。" };
  if (kind === "mbless") return { title: "攻撃の祝福", body: "この階層のあいだ、攻撃が強くなる。" };
  return { title: "出来事", body: "" };
}

function resistLabel(debuff, tail = "") {
  return `<span class="mark-label">${debuffMark(debuff.id)}<span>${esc(debuff.name)}${tail}</span></span>`;
}

const STAT_EFFECT = {
  atk: ["atk", "攻撃力上昇"],
  hp: ["hp", "体力上昇"],
  spd: ["spd", "移動速度上昇"],
};

function effectItems(item) {
  return item.effects
    .map((ef) => {
      if (ef.k === "res") {
        const debuff = DEBUFF_BY_ID[ef.id];
        const name = debuff?.name || ef.id;
        return `<li>${debuff ? debuffMark(debuff.id) : ""}<span>${esc(name)}耐性 +${ef.v}%</span></li>`;
      }
      const stat = STAT_EFFECT[ef.k];
      if (stat) return `<li>${statMark(stat[0])}<span>${esc(stat[1])} +${ef.v}</span></li>`;
      return `<li>${esc(effectText(ef))}</li>`;
    })
    .join("");
}

function slotBadge(slot) {
  const shape = {
    head: `<circle cx="12" cy="11" r="5.5"/>`,
    body: `<rect x="7" y="3.5" width="10" height="17" rx="3"/>`,
    arms: `<path d="M3 17 L12 7 L21 17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
    waist: `<rect x="3" y="10" width="18" height="4.5" rx="1.5"/>`,
    legs: `<path d="M8 4 V20 M16 4 V20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`,
    acc: `<circle cx="12" cy="12" r="6.2" fill="none" stroke="currentColor" stroke-width="2.2"/>`,
  };
  return `<span class="slot-badge slot-${slot}">${`<svg class="slot-svg" viewBox="0 0 24 24" aria-hidden="true">${shape[slot] || ""}</svg>`}<span>${esc(SLOT_LABEL[slot] || slot)}</span></span>`;
}

function stashList() {
  if (!S.profile.stash.length) return `<p class="muted">まだない。</p>`;
  return `<ul class="stash-list">${S.profile.stash.map((item, i) => stashRow(item, i)).join("")}</ul>`;
}

function gearRow(slot) {
  const item = S.profile.equip[slot];
  const full = S.profile.stash.length >= 16;
  const action = item
    ? `<button type="button" data-act="unequip" data-slot="${slot}" ${full ? "disabled" : ""}>${full ? "持ち物がいっぱい" : "外す"}</button>`
    : "";
  return `<li class="${item ? `tier-${item.tier}` : "empty-row"}">
    <div>
      <div class="gear-name">${slotBadge(slot)}${item ? `<b>${esc(item.name)}</b>` : `<b class="muted">空</b>`}</div>
      ${item ? `<ul class="gear-fx">${effectItems(item)}</ul>` : ""}
    </div>
    ${action}
  </li>`;
}

function stashRow(item, index) {
  const worn = S.profile.equip[item.slot];
  return `<li class="tier-${item.tier}">
    <div>
      <div class="gear-name">${slotBadge(item.slot)}<b>${esc(item.name)}</b></div>
      <ul class="gear-fx">${effectItems(item)}</ul>
      ${worn ? `<p class="fine">いまの${esc(SLOT_LABEL[item.slot])}は ${esc(worn.name)}</p>` : ""}
    </div>
    <div class="stash-actions">
      <button type="button" data-act="stash" data-i="${index}">${worn ? "入れ替える" : "装備する"}</button>
      <button class="danger" type="button" data-act="drop-stash" data-i="${index}">${S.dropAsk === index ? "消す" : "捨てる"}</button>
    </div>
  </li>`;
}

function offerPiece(item, title, slot) {
  const part = slot || item?.slot;
  if (!item) {
    return `<article class="item empty"><p class="kicker">${esc(title)}</p>${part ? slotBadge(part) : ""}<h3>空</h3><p class="fine">この部位には何もついていない。</p></article>`;
  }
  return `<article class="item tier-${item.tier}">
    <p class="kicker">${esc(title)}</p>
    <div class="gear-name">${slotBadge(part)}<h3>${esc(item.name)}</h3></div>
    <ul class="gear-fx">${effectItems(item)}</ul>
  </article>`;
}

function offerHtml(item) {
  const before = computeStats(S.profile.equip);
  const after = computeStats({ ...S.profile.equip, [item.slot]: item });
  const rows = [
    [`<span class="mark-label">${statMark("atk")}<span>攻撃力</span></span>`, String(before.atk), String(after.atk), true],
    [`<span class="mark-label">${statMark("hp")}<span>体力</span></span>`, String(before.maxHp), String(after.maxHp), true],
    [`<span class="mark-label">${statMark("spd")}<span>移動速度</span></span>`, `${movePercent(before.spd)}%`, `${movePercent(after.spd)}%`, true],
    ["攻撃", skillInfo(before.skill).name, skillInfo(after.skill).name],
    ...DEBUFFS.map((d) => [resistLabel(d, "耐性"), `${before.res[d.id]}%`, `${after.res[d.id]}%`, true]),
  ];
  const board = rows
    .map(([label, now, next, html]) => {
      const changed = now !== next;
      const name = html ? label : esc(label);
      return `<div class="statrow${changed ? " changed" : ""}"><span>${name}</span><b>${esc(now)}</b><b>${esc(next)}</b></div>`;
    })
    .join("");
  return `<div class="loot-layout">
    <section class="panel loot-stats">
      <h3>ステータス</h3>
      <div class="panel-scroll" data-scroll="loot-stats">
        <div class="statboard">
          <div class="statboard-head"><span></span><b>いま</b><b>装備後</b></div>
          ${board}
        </div>
      </div>
    </section>
    <section class="loot-gear" data-scroll="loot-gear">
      ${offerPiece(S.profile.equip[item.slot], "いまの装備", item.slot)}
      ${offerPiece(item, "手に入れた装備", item.slot)}
    </section>
    <section class="panel loot-stash">
      <h3>持ち物 ${S.profile.stash.length}/16</h3>
      <div class="panel-scroll" data-scroll="loot-stash">${stashList()}</div>
    </section>
  </div>`;
}

const ACT = {
  solo() {
    persistName();
    S.screen = "hub";
    paint();
  },
  help() {
    S.screen = "help";
    paint();
  },
  notes() {
    if (S.screen === "title" || S.screen === "hub") S.noteBack = S.screen;
    const latest = PATCHES[0]?.id || "";
    if (latest && S.profile.seenNote !== latest) {
      S.profile.seenNote = latest;
      save(S.profile);
    }
    S.screen = "notes";
    paint();
  },
  "notes-back"() {
    S.screen = S.noteBack === "hub" ? "hub" : "title";
    paint();
  },
  "back-title"() {
    S.screen = "title";
    paint();
  },
  "make-room"() {
    persistName();
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    const buf = new Uint32Array(4);
    crypto.getRandomValues(buf);
    for (let i = 0; i < 4; i++) code += alphabet[buf[i] % alphabet.length];
    openRoom(code, true);
  },
  "join-form"(_b, e) {
    e.preventDefault();
    persistName();
    const code = (document.querySelector("#room-code")?.value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
    S.prefill = code;
    if (code.length < 4) {
      S.banner = "コードは4文字。";
      paint();
      const input = document.querySelector("#room-code");
      input?.focus();
      input?.setSelectionRange(input.value.length, input.value.length);
      return;
    }
    openRoom(code, false);
  },
  "copy-code"() {
    const url = new URL(location.href);
    url.searchParams.set("room", S.roomCode);
    navigator.clipboard?.writeText(`${S.roomCode} ${url.toString()}`).then(
      () => {
        S.banner = "コードとURLをコピーした。";
        paint();
      },
      () => {
        S.banner = S.roomCode;
        paint();
      },
    );
  },
  "leave-room"() {
    abortRoom("");
  },
  ready() {
    const mine = party().find((m) => m.self);
    publishPresence({ ready: !mine?.ready });
  },
  "start-run"() {
    const members = party();
    if (S.net && members.some((m) => !m.host && !m.ready)) {
      S.banner = "まだ準備していない仲間がいる。";
      paint();
      return;
    }
    S.screen = "hub";
    S.run = null;
    publishPresence({ ready: false });
    if (S.net) S.net.send({ t: "run", run: { phase: "hub" } });
    paint();
  },
  "start-dungeon"() {
    if (S.net) {
      const members = party();
      if (members.some((m) => !m.host && !m.ready)) return;
    }
    beginDungeon();
  },
  bosses() {
    S.screen = "bosses";
    paint();
  },
  "to-hub"() {
    S.screen = "hub";
    paint();
  },
  codex() {
    S.screen = "codex";
    paint();
  },
  "toggle-sound"() {
    S.profile.sound = !S.profile.sound;
    setEnabled(S.profile.sound);
    save(S.profile);
    paint();
  },
  unequip(b) {
    const slot = b.dataset.slot;
    const item = S.profile.equip[slot];
    if (!item || S.profile.stash.length >= 16) return;
    S.profile.stash.push(item);
    S.profile.equip[slot] = null;
    save(S.profile);
    publishPresence();
    paint();
  },
  stash(b) {
    const index = Number(b.dataset.i);
    const item = S.profile.stash[index];
    S.dropAsk = null;
    if (!item) return;
    const prev = S.profile.equip[item.slot];
    S.profile.equip[item.slot] = item;
    S.profile.stash.splice(index, 1);
    if (prev) S.profile.stash.splice(index, 0, prev);
    save(S.profile);
    publishPresence();
    sfx.click();
    paint();
  },
  "drop-stash"(b) {
    const index = Number(b.dataset.i);
    if (!S.profile.stash[index]) return;
    if (S.dropAsk !== index) {
      S.dropAsk = index;
      paint();
      return;
    }
    S.profile.stash.splice(index, 1);
    S.dropAsk = null;
    save(S.profile);
    paint();
  },
  "fight-boss"(b) {
    if (!amHost()) return;
    beginBoss(b.dataset.id);
  },
  pick(b) {
    const i = Number(b.dataset.i);
    if (!S.run || S.run.phase !== "map") return;
    if (!S.net) {
      commitChoice(i);
      return;
    }
    publishPresence({ vote: { n: S.run.voteNonce, c: i } });
    if (amHost()) hostMaybeAdvance();
  },
  "ask-retreat"() {
    S.askRetreat = !S.askRetreat;
    paint();
  },
  retreat() {
    if (amHost()) endToHub();
  },
  retry() {
    if (amHost()) retryFloor();
  },
  ack() {
    acknowledge();
  },
  "equip-loot"() {
    if (S.lootLock) return;
    const item = currentChestItem();
    if (!item) return;
    takeItem(item, "equip");
    sfx.click();
    finishCurrentLoot();
  },
  "stash-loot"() {
    if (S.lootLock) return;
    const item = currentChestItem();
    if (!item) return;
    if (!takeItem(item, "stash")) return;
    sfx.click();
    finishCurrentLoot();
  },
  "skip-loot"() {
    if (S.lootLock) return;
    finishCurrentLoot();
  },
  "raise-res"(b) {
    const item = bossGiftItem();
    if (!item) return;
    const result = raiseResistLine(item, Number(b.dataset.i));
    if (!result) return;
    save(S.profile);
    publishPresence();
    const name = DEBUFF_BY_ID[result.id]?.name || result.id;
    S.bossGift.done = true;
    S.bossGift.text = `${item.name}の${name}耐性を75%にした。`;
    sfx.click();
    paint();
  },
  grind() {
    const rng = mulberry32(hashStr(`${S.run.seed}:grind:${S.run.nonce}:${selfId()}`));
    const slots = SLOTS.filter((s) => S.profile.equip[s]?.effects?.some((e) => e.k === "res"));
    if (!slots.length) S.personal = { done: true, text: "磨ける耐性が、まだ装備にない。" };
    else {
      const slot = pick(slots, rng);
      const result = grindItem(S.profile.equip[slot], rng);
      save(S.profile);
      publishPresence();
      const name = DEBUFF_BY_ID[result?.id]?.name || "";
      S.personal = { done: true, text: result ? `${SLOT_LABEL[slot]}の${name}耐性が +${result.gain}（今 ${result.v}%）。` : "磨けなかった。" };
    }
    paint();
  },
  "equip-personal"() {
    if (!S.personal?.item) return;
    takeItem(S.personal.item, "equip");
    S.personal.taken = true;
    acknowledge();
  },
  "stash-personal"() {
    if (!S.personal?.item) return;
    if (!takeItem(S.personal.item, "stash")) return;
    S.personal.taken = true;
    acknowledge();
  },
  "ask-abort"() {
    if (!amHost()) return;
    if (!S.askAbort) {
      S.askAbort = true;
      return;
    }
    if (S.run?.mode === "boss") finishCombat("lose");
    else endToHub();
  },
  unpause() {
    S.paused = false;
  },
};

document.body.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || !app.contains(el) || el.tagName === "FORM") return;
  unlock();
  const fn = ACT[el.dataset.act];
  if (fn) fn(el, e);
});

document.body.addEventListener("submit", (e) => {
  const form = e.target.closest("[data-act='join-form']");
  if (!form) return;
  e.preventDefault();
  ACT["join-form"](form, e);
});

window.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  const key = e.key.toLowerCase();
  S.keys.add(key);
  if (S.screen === "combat" && (key === " " || key.startsWith("arrow"))) e.preventDefault();
  if (key === "escape" && S.screen === "combat" && !S.net) S.paused = !S.paused;
  if (S.screen === "map" && ["1", "2", "3"].includes(e.key)) ACT.pick({ dataset: { i: String(Number(e.key) - 1) } });
});
window.addEventListener("keyup", (e) => S.keys.delete(e.key.toLowerCase()));

setInterval(() => {
  hostMaybeAdvance();
  const el = document.getElementById("vote-count");
  if (el && S.run?.phase === "map") {
    const left = Math.max(0, Math.ceil(((S.run.voteUntil || 0) - Date.now()) / 1000));
    el.textContent = S.net ? `投票 ${left}秒` : "進路を選ぶ";
  }
}, 350);

window.addEventListener("resize", () => {
  const canvas = document.getElementById("cv");
  if (canvas && S.screen === "combat") S.ctx = resizeCanvas(canvas);
});

if (new URLSearchParams(location.search).get("debug") === "1") {
  window.__Z = S;
  window.__ZPaint = paint;
}
const padLoop = (now) => {
  pollGamepad(now);
  requestAnimationFrame(padLoop);
};
requestAnimationFrame(padLoop);
paint();
