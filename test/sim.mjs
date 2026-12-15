import { DEBUFFS, ENEMIES, BOSSES, SKILLS, realizeFight, rollFight } from "../js/data.js";
import { FLOOR_STEPS, generateDungeon } from "../js/dungeon.js";
import { SLOTS, chestItem, computeStats, emptyEquip, rollItem } from "../js/items.js";
import { ARENA, createCombat, enemyPos, resistFactor, speedOf, stepBody } from "../js/combat.js";
import { mulberry32 } from "../js/rng.js";

let failed = 0;
function check(name, cond) {
  if (!cond) {
    failed += 1;
    console.error("FAIL", name);
  }
}

const sharedA = chestItem(11, "3:0", 2);
const sharedB = chestItem(11, "3:0", 2);
const sharedC = chestItem(11, "3:1", 2);
check("same chest for everyone", sharedA.name === sharedB.name && JSON.stringify(sharedA.effects) === JSON.stringify(sharedB.effects));
check("chest index changes the drop", sharedA.uid !== sharedC.uid || JSON.stringify(sharedA.effects) !== JSON.stringify(sharedC.effects));

const slots = new Set(SLOTS);
for (const d of DEBUFFS) {
  check(`${d.id} has 3 slots`, d.slots.length === 3 && new Set(d.slots).size === 3);
  check(`${d.id} slots exist`, d.slots.every((s) => slots.has(s)));
}

const rng = mulberry32(7);
for (let i = 0; i < 240; i++) {
  const tier = (i % 3) + 1;
  const item = rollItem(tier, rng);
  check("effect count", item.effects.length >= 2 && item.effects.length <= 3);
  const skills = item.effects.filter((e) => e.k === "skill");
  if (item.slot === "acc") check("acc skill", skills.length === 1 && skills[0].v !== "basic");
  else check("skill only on acc", skills.length === 0);
  for (const ef of item.effects) {
    if (ef.k === "atk") check("atk on arms", item.slot === "arms" && ef.v >= 1 && ef.v <= 5);
    if (ef.k === "hp") check("hp on body", item.slot === "body" && [10, 20, 30, 40, 50].includes(ef.v));
    if (ef.k === "spd") check("spd on legs", item.slot === "legs" && ef.v >= 1 && ef.v <= 5);
    if (ef.k === "res") {
      const debuff = DEBUFFS.find((d) => d.id === ef.id);
      check("res range", ef.v >= 1 && ef.v <= 75);
      check("res slot", debuff.slots.includes(item.slot));
    }
  }
}

const patterns = { triple: false, pair: false, distinct: false, varied: false };
for (let i = 0; i < 900; i++) {
  const slot = i % 2 === 0 ? "head" : "arms";
  const item = rollItem(3, mulberry32(1000 + i), slot);
  const groups = new Map();
  for (const ef of item.effects) {
    const key = ef.k === "res" ? ef.id : ef.k;
    const group = groups.get(key) || [];
    group.push(ef.v);
    groups.set(key, group);
  }
  if (item.effects.length !== 3) continue;
  const sizes = [...groups.values()].map((g) => g.length);
  if (Math.max(...sizes) === 3) {
    patterns.triple = true;
    if (new Set(groups.values().next().value).size > 1) patterns.varied = true;
  }
  if (sizes.includes(2) && groups.size === 2) patterns.pair = true;
  if (groups.size === 3) patterns.distinct = true;
}
check("three of the same effect", patterns.triple);
check("same effect can differ", patterns.varied);
check("two same and one other", patterns.pair);
check("three different effects", patterns.distinct);

for (let i = 0; i < 60; i++) {
  const item = rollItem(3, mulberry32(4000 + i), "acc");
  const skills = item.effects.filter((e) => e.k === "skill");
  check("accessory keeps one skill", skills.length === 1);
  check("skill is known", Object.hasOwn(SKILLS, skills[0].v));
}

const summed = emptyEquip();
summed.arms = {
  slot: "arms",
  effects: [
    { k: "atk", v: 4 },
    { k: "atk", v: 2 },
    { k: "res", id: "bleed", v: 30 },
  ],
};
const summedStats = computeStats(summed);
check("duplicate attack adds", summedStats.atk === 8 + 24);
check("bleed from mixed piece", summedStats.res.bleed === 30);
summed.head = {
  slot: "head",
  effects: [
    { k: "res", id: "poison", v: 75 },
    { k: "res", id: "poison", v: 75 },
    { k: "res", id: "poison", v: 75 },
  ],
};
check("triplicate resist clamps", computeStats(summed).res.poison === 100);

function findWith(slot, key) {
  for (let i = 0; i < 40; i++) {
    const item = rollItem(3, mulberry32(i + 11), slot);
    if (item.effects.some((e) => e.k === key)) return item;
  }
  return null;
}
const equip = emptyEquip();
equip.arms = findWith("arms", "atk");
equip.body = findWith("body", "hp");
equip.legs = findWith("legs", "spd");
equip.acc = findWith("acc", "skill");
check("primary effects still drop", !!(equip.arms && equip.body && equip.legs && equip.acc));
const stats = computeStats(equip);
check("atk grows", stats.atk > 8);
check("hp grows", stats.maxHp > 100);
check("spd grows", stats.spd > 0);
check("skill changes", stats.skill !== "basic");
check("res cap", Object.values(stats.res).every((n) => n <= 100));
const stacked = emptyEquip();
stacked.head = { slot: "head", effects: [{ k: "res", id: "poison", v: 75 }] };
stacked.body = { slot: "body", effects: [{ k: "res", id: "poison", v: 75 }] };
stacked.waist = { slot: "waist", effects: [{ k: "res", id: "poison", v: 75 }] };
check("res clamps at 100", computeStats(stacked).res.poison === 100);
check("full resist blocks", resistFactor(100) === 0);
check("partial resist", resistFactor(75) === 0.25);

let springs = 0;
for (let s = 1; s <= 30; s++) {
  for (const floor of generateDungeon(s).floors) {
    for (const row of floor) {
      for (const node of row) if (node.type === "spring") springs += 1;
    }
  }
}
check("springs show up on forks", springs > 0);

const d1 = generateDungeon(42);
const d2 = generateDungeon(42);
check("stable dungeon", JSON.stringify(d1) === JSON.stringify(d2));
check("four floors", d1.floors.length === 4);
d1.floors.forEach((floor, i) => {
  check(`floor ${i + 1} steps`, floor.length === FLOOR_STEPS[i]);
  for (const row of floor) {
    check("three choices", row.length === 3);
    for (const node of row) {
      check("known type", ["battle", "elite", "box1", "box2", "box3", "event", "mystery", "spring"].includes(node.type));
      if (node.type === "spring") check("spring is a fountain", node.event === "fountain" && node.label === "癒しの泉" && !node.fight);
      if (node.type === "battle") check("normal chests", node.chests.length >= 1 && node.chests.length <= 2);
      if (node.type === "elite") check("elite chests", node.chests.length >= 2 && node.chests.length <= 4);
      if (node.type === "box1" || node.type === "box2" || node.type === "box3") check("one box", node.chests.length === 1);
      if (node.fight) check("fight ids", node.fight.enemies.every((id) => ENEMIES[id]));
      if (node.mystery?.fight) check("mystery ids", node.mystery.fight.enemies.every((id) => ENEMIES[id]));
    }
  }
});

for (const boss of BOSSES) {
  const spec = realizeFight(boss, 1, 1, 1);
  check(`${boss.id} phases`, spec.enemies[0].phases?.length >= 3);
  for (const phase of spec.enemies[0].phases) {
    for (const g of phase.guns) {
      if (g.debuff) check(`${boss.id} debuff`, DEBUFFS.some((d) => d.id === g.debuff));
    }
  }
}

const geared = {
  atk: 36,
  maxHp: 100,
  spd: 0,
  skill: "basic",
  res: Object.fromEntries(DEBUFFS.map((d) => [d.id, 0])),
};
const spec = {
  name: "的",
  elite: false,
  boss: false,
  enemies: [{ name: "的", shape: "core", color: "#fff", hp: 40, orbit: 0, gap: 48, hitR: 24, guns: [] }],
};
const fight = createCombat({
  players: [{ id: "p", name: "t", color: "#c4493a", stats: geared, hp: 100 }],
  spec,
  seed: 3,
});
let guard = 0;
while (!fight.state.result && guard < 600) {
  const e = fight.state.enemies[0];
  const pos = enemyPos(e);
  const p = fight.state.players[0];
  fight.setInput("p", { mx: 0, my: 0, aim: Math.atan2(pos.y - p.y, pos.x - p.x), fire: true });
  fight.tick(1 / 60);
  guard += 1;
}
check("kills target", fight.state.result === "win");

const body = { x: 0, y: 0, hp: 100, dead: false, left: false, stats: { spd: 0 }, debuffs: {} };
stepBody(body, { mx: 1, my: 0, aim: 0, fire: false }, 1);
const open = body.x;
body.x = 0;
body.debuffs = { freeze: { potency: 1, time: 5 } };
stepBody(body, { mx: 1, my: 0, aim: 0, fire: false }, 1);
check("freeze slows", body.x < open * 0.25);
check("speed helper", speedOf({ stats: { spd: 0 }, debuffs: { freeze: { potency: 1 } } }) < 40);

body.x = 900;
body.y = 0;
body.debuffs = {};
stepBody(body, { mx: 1, my: 0, aim: 0, fire: false }, 0.1);
check("stays inside", Math.hypot(body.x, body.y) < ARENA.r);

function poisonLoss(res) {
  const c = createCombat({
    players: [{ id: "p", name: "t", color: "#fff", stats: { ...geared, atk: 1, res: { ...geared.res, poison: res } }, hp: 100 }],
    spec: { name: "毒", elite: false, boss: false, enemies: [{ name: "x", shape: "core", color: "#fff", hp: 9999, orbit: 0, gap: 80, hitR: 10, guns: [] }] },
    seed: 9,
  });
  const p = c.state.players[0];
  c.state.bullets.push({ x: p.x, y: p.y, vx: 0, vy: 0, r: 20, dmg: 0, debuff: "poison", power: 1, life: 1, shape: "drop" });
  for (let i = 0; i < 180; i++) c.tick(1 / 60);
  return 100 - c.state.players[0].hp;
}
const raw = poisonLoss(0);
const resisted = poisonLoss(75);
check("poison hurts", raw > 20);
check("resist cuts poison", resisted < raw * 0.45);
check("full resist stops poison", poisonLoss(100) < 1);

{
  const owners = new Set();
  const hitc = createCombat({
    players: [
      { id: "me", name: "me", color: "#f00", stats: { atk: 40, maxHp: 100, spd: 0, skill: "basic", res: {} }, hp: 100 },
      { id: "ally", name: "ally", color: "#0f0", stats: { atk: 40, maxHp: 100, spd: 0, skill: "basic", res: {} }, hp: 100 },
    ],
    spec: { name: "的", enemies: [{ name: "的", shape: "core", color: "#fff", hp: 800, orbit: 0, gap: 24, hitR: 36, guns: [] }] },
    seed: 3,
  });
  for (let i = 0; i < 120 && hitc.state.enemies[0].hp > 0; i++) {
    const pos = enemyPos(hitc.state.enemies[0]);
    const aim = Math.atan2(pos.y, pos.x);
    hitc.setInput("me", { mx: 0, my: 0, aim, fire: true });
    hitc.setInput("ally", { mx: 0, my: 0, aim: aim + (i < 30 ? 2.4 : 0), fire: true });
    hitc.tick(1 / 60);
    for (const id of hitc.takeHits()) owners.add(id);
  }
  check("own hit is marked", owners.has("me"));
  check("ally hit is marked", owners.has("ally"));
}

function skillFight(skill, seconds, inputFor, enemies) {
  const c = createCombat({
    players: [{ id: "p", name: "t", color: "#c4493a", stats: { ...geared, atk: 24, skill }, hp: 100 }],
    spec: {
      name: "的",
      enemies: enemies || [{ name: "的", shape: "core", color: "#fff", hp: 5000, orbit: 0, gap: 48, hitR: 24, guns: [] }],
    },
    seed: 5,
  });
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) {
    const p = c.state.players[0];
    c.setInput("p", inputFor(c.state, p));
    c.tick(1 / 60);
  }
  return c.state.enemies.map((e) => 5000 - e.hp);
}

const idle = skillFight("orbit", 4, () => ({ mx: 0, my: 0, aim: 0, fire: false }));
const aimed = skillFight("orbit", 4, (state) => {
  const pos = enemyPos(state.enemies[0]);
  return { mx: 0, my: 0, aim: Math.atan2(pos.y, pos.x), fire: true };
});
const away = skillFight("orbit", 4, (state) => {
  const pos = enemyPos(state.enemies[0]);
  return { mx: 0, my: 0, aim: Math.atan2(pos.y, pos.x) + Math.PI, fire: true };
});
check("orbit idles", idle[0] < 1);
check("orbit needs the aim", away[0] < 1);
check("orbit cuts what you aim at", aimed[0] > 40);

{
  const names = ["pair", "bounce", "return", "spiral", "wave", "split", "chain", "slow", "mine", "ward"];
  check("new attacks exist", names.every((id) => SKILLS[id]?.name));
  const c = createCombat({
    players: [{ id: "p", name: "t", color: "#c4493a", stats: { ...geared, atk: 8, skill: "bounce" }, hp: 100 }],
    spec: { name: "的", enemies: [{ name: "的", shape: "core", color: "#fff", hp: 5000, orbit: 0, gap: 80, hitR: 10, guns: [] }] },
    seed: 2,
  });
  c.setInput("p", { mx: 0, my: 0, aim: 0, fire: true });
  for (let i = 0; i < 40; i++) c.tick(1 / 60);
  const shot = c.state.shots.find((s) => s.bounce === 0 && s.vx < 0);
  check("bounce comes back", !!shot);
}

const bombed = skillFight("bomb", 3, (state) => {
  const pos = enemyPos(state.enemies[0]);
  return { mx: 0, my: 0, aim: Math.atan2(pos.y, pos.x), fire: true };
});
check("bomb direct hits hard", bombed[0] > 55);

{
  const splash = createCombat({
    players: [{ id: "p", name: "t", color: "#c4493a", stats: { ...geared, atk: 24, skill: "bomb" }, hp: 100 }],
    spec: {
      name: "的",
      enemies: [
        { name: "的", shape: "core", color: "#fff", hp: 5000, orbit: 0, gap: 48, hitR: 24, guns: [] },
        { name: "隣", shape: "core", color: "#fff", hp: 5000, orbit: 0, gap: 48, hitR: 24, guns: [] },
      ],
    },
    seed: 5,
  });
  splash.state.enemies[1].ang = splash.state.enemies[0].ang + 0.26;
  for (let i = 0; i < 180; i++) {
    const pos = enemyPos(splash.state.enemies[0]);
    splash.setInput("p", { mx: 0, my: 0, aim: Math.atan2(pos.y, pos.x), fire: true });
    splash.tick(1 / 60);
  }
  const direct = 5000 - splash.state.enemies[0].hp;
  const near = 5000 - splash.state.enemies[1].hp;
  check("bomb splash reaches a neighbor", near > 18);
  check("bomb direct outdamages the splash", direct > near);
}

function bot(fightSpec, playerStats, seconds) {
  const c = createCombat({
    players: [{ id: "p", name: "bot", color: "#c4493a", stats: playerStats, hp: playerStats.maxHp }],
    spec: fightSpec,
    seed: 11,
  });
  let t = 0;
  while (!c.state.result && t < seconds) {
    const p = c.state.players[0];
    let mx = 0;
    let my = 0;
    let nearest = null;
    let nd = 1e9;
    for (const b of c.state.bullets) {
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d < nd) {
        nd = d;
        nearest = b;
      }
    }
    if (nearest && nd < 78) {
      let px = -nearest.vy;
      let py = nearest.vx;
      const plen = Math.hypot(px, py) || 1;
      px /= plen;
      py /= plen;
      const a = Math.hypot(nearest.x - (p.x + px * 12), nearest.y - (p.y + py * 12));
      const b = Math.hypot(nearest.x - (p.x - px * 12), nearest.y - (p.y - py * 12));
      if (b > a) {
        px = -px;
        py = -py;
      }
      mx = px;
      my = py;
    }
    let aim = 0;
    let best = 1e9;
    for (const e of c.state.enemies) {
      if (e.hp <= 0) continue;
      const pos = enemyPos(e);
      const d = e.hp + Math.hypot(pos.x - p.x, pos.y - p.y) * 0.01;
      if (d < best) {
        best = d;
        aim = Math.atan2(pos.y - p.y, pos.x - p.x);
      }
    }
    c.setInput("p", { mx, my, aim, fire: true });
    c.tick(1 / 60);
    t += 1 / 60;
  }
  return {
    result: c.state.result,
    hp: Math.round(c.state.players[0].hp),
    t: Math.round(t * 10) / 10,
    left: c.state.enemies.map((e) => Math.ceil(e.hp)),
  };
}

const naked = computeStats(emptyEquip());
const armed = {
  ...naked,
  atk: 8 + 5 * 4,
  maxHp: 150,
  spd: 4,
  skill: "basic",
  res: Object.fromEntries(DEBUFFS.map((d) => [d.id, 70])),
};
const f1 = realizeFight(rollFight(1, false, mulberry32(3)), 1, 1, 1);
const f4 = realizeFight(rollFight(4, true, mulberry32(8)), 4, 1, 1);
const r1 = bot(f1, naked, 40);
const r4n = bot(f4, naked, 45);
const r4g = bot(f4, armed, 50);
console.log("floor1", f1.name, r1);
console.log("floor4 elite naked", r4n);
console.log("floor4 elite geared", r4g);
console.log("boss1 geared", bot(realizeFight(BOSSES[0], 1, 1, 1), armed, 95));
check("floor1 clearable", r1.result === "win");
check("floor4 naked does not clear", r4n.result !== "win");
check("prepared floor4 clears", r4g.result === "win");

if (failed) {
  console.error(failed, "failed");
  process.exit(1);
}
console.log("checks ok");
