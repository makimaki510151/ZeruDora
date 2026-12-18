import { DEBUFFS, ENEMIES, BOSSES, PATCHES, SKILLS, debuffMark, realizeFight, rollFight, statMark } from "../js/data.js";
import { FLOOR_STEPS, generateDungeon, hoardChests } from "../js/dungeon.js";
import { SLOTS, baseStats, chestItem, computeStats, emptyEquip, giftCandidates, raiseResistLine, rollItem } from "../js/items.js";
import { ARENA, createCombat, enemyPos, resistFactor, reviveNeedFor, speedOf, stepBody } from "../js/combat.js";
import { mulberry32 } from "../js/rng.js";

let failed = 0;
function check(name, cond) {
  if (!cond) {
    failed += 1;
    console.error("FAIL", name);
  }
}

check("patch notes exist", PATCHES.length >= 4);
check("patch ids unique", new Set(PATCHES.map((p) => p.id)).size === PATCHES.length);
check(
  "newest patch first",
  PATCHES.every((p, i) => i === 0 || p.date <= PATCHES[i - 1].date),
);
for (const note of PATCHES) {
  check(`${note.id} readable`, note.title && note.date && note.items.length >= 1 && note.items.every((line) => line.length > 8));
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
  const mark = debuffMark(d.id);
  check(`${d.id} has a mark`, mark.includes("<svg") && mark.includes(d.color) && mark.includes("currentColor"));
}
check("resistance marks differ", new Set(DEBUFFS.map((d) => debuffMark(d.id))).size === DEBUFFS.length);
for (const id of ["atk", "hp", "spd"]) {
  const mark = statMark(id);
  check(`${id} has a mark`, mark.includes("<svg") && mark.includes("currentColor") && mark.includes("color:"));
}
check("stat marks differ", new Set(["atk", "hp", "spd"].map((id) => statMark(id))).size === 3);
check("stat marks differ from resistances", ["atk", "hp", "spd"].every((id) => !DEBUFFS.some((d) => debuffMark(d.id) === statMark(id))));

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
const ranked = [];
for (let i = 0; i < 40; i++) ranked.push(rollItem((i % 3) + 1, mulberry32(80 + i), "head").name);
check("drops have no rank name", ranked.every((n) => !/粗末|上質|深環/.test(n)));
const hoard = hoardChests();
check("hoard is five equal chests", hoard.length === 5 && hoard.every((c) => c.tier === 1));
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
      if (node.type === "battle" || node.type === "elite") check("fight drops are unranked", node.chests.every((c) => c.tier === 1));
      if (node.type === "box1") check("one chest", node.label === "宝箱1" && node.chests.length === 1 && node.chests.every((c) => c.tier === 1));
      if (node.type === "box2") check("two chests", node.label === "宝箱2" && node.chests.length === 2);
      if (node.type === "box3") check("three chests", node.label === "宝箱3" && node.chests.length === 3);
      if (node.fight) check("fight ids", node.fight.enemies.every((id) => ENEMIES[id]));
      if (node.mystery?.fight) check("mystery ids", node.mystery.fight.enemies.every((id) => ENEMIES[id]));
    }
  }
});

const bossPatterns = new Set();
for (const boss of BOSSES) {
  const spec = realizeFight(boss, 1, 1, 1);
  const enemy = spec.enemies[0];
  check(`${boss.id} phases`, enemy.phases?.length >= 3);
  check(`${boss.id} script`, enemy.script === boss.id);
  const shapes = { shade1: "crown", shade2: "pillar", shade3: "tide" };
  check(`${boss.id} shape`, enemy.shape === shapes[boss.id]);
  for (const phase of enemy.phases) {
    check(`${boss.id} own pattern`, phase.pattern && !bossPatterns.has(phase.pattern));
    bossPatterns.add(phase.pattern);
  }
}
check("boss patterns differ", bossPatterns.size === 12);

function watchBoss(boss, seconds) {
  const stats = {
    atk: 8,
    maxHp: 100,
    spd: 0,
    skill: "basic",
    res: Object.fromEntries(DEBUFFS.map((d) => [d.id, 0])),
  };
  const c = createCombat({
    players: [{ id: "p", name: "t", color: "#fff", stats, hp: 100 }],
    spec: realizeFight(boss, 1, 1, 1),
    seed: 4,
  });
  let first = null;
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) {
    c.setInput("p", { mx: 0, my: 0, aim: 0, fire: false });
    c.tick(1 / 60);
    if (!first && c.state.hazards.length) first = c.state.hazards.map((h) => ({ ...h }));
  }
  return { hp: c.state.players[0].hp, hazards: c.state.hazards, bullets: c.state.bullets, first };
}

for (const boss of BOSSES) {
  const seen = watchBoss(boss, 3.2);
  check(`${boss.id} tells before it hurts`, seen.first?.some((h) => h.warn >= 0.7 && (h.dmg > 0 || h.kind === "gaze")));
  check(`${boss.id} telegraph holds`, seen.first?.some((h) => h.warn >= 0.7));
}
{
  const echo = watchBoss(BOSSES[0], 2.4);
  const gaze = watchBoss(BOSSES[1], 1.6);
  const tide = watchBoss(BOSSES[2], 2.2);
  check("shade1 burns the ground just left behind", echo.hazards.some((h) => h.kind === "disk") || echo.first?.some((h) => h.kind === "disk"));
  check("shade2 marks the line you are looking along", gaze.hazards.some((h) => h.kind === "gaze") || gaze.first?.some((h) => h.kind === "gaze"));
  check("shade3 tide opens on the rim", tide.first.some((h) => h.kind === "band" && h.r0 >= 120 && h.r1 > 200));
  const later = watchBoss(BOSSES[2], 3.4);
  const tideShots = later.bullets.filter((b) => b.debuff === "pressure" && b.dmg > 0);
  check("shade3 spiral stays visible", tideShots.length >= 3);
  const fan = watchBoss(BOSSES[1], 2.4);
  const curses = fan.bullets.filter((b) => b.dmg === 0 && b.debuff === "confuse");
  const hurting = fan.bullets.filter((b) => b.dmg > 0 && !b.debuff);
  check("shade2 curtain is a harmless confuse fan", curses.length >= 9);
  check("shade2 damage barrage is separate from the curtain", hurting.length >= 8);
  const still = watchBoss(BOSSES[1], 8);
  check("shade2 damage barrage punishes standing still", still.hp < 70);
}
{
  const fight = realizeFight(BOSSES[0], 1, 1, 1);
  check("boss hp is quadrupled", fight.enemies[0].hp === Math.round(3400 * (0.62 + 0.42) * 4));
  const floor = realizeFight(rollFight(1, false, mulberry32(1)), 1, 1, 1);
  const base = ENEMIES[floor.enemies[0].tid].hp;
  check("floor enemy hp is quadrupled", floor.enemies[0].hp === base * 4);
}
{
  const crowned = createCombat({
    players: [{ id: "p", name: "t", color: "#fff", stats: { atk: 8, maxHp: 100, spd: 0, skill: "basic", res: {} }, hp: 100 }],
    spec: realizeFight(BOSSES[0], 1, 1, 1),
    seed: 2,
  });
  crowned.state.enemies[0].hp = crowned.state.enemies[0].maxHp * 0.5;
  for (let i = 0; i < 160; i++) crowned.tick(1 / 60);
  check("shade1 claims the middle", crowned.state.hazards.some((h) => h.kind === "throne"));
  check("shade1 shots leave the middle", crowned.state.bullets.some((b) => Math.hypot(b.x, b.y) < 80 && b.dmg > 0));
  crowned.state.enemies[0].hp = crowned.state.enemies[0].maxHp * 0.2;
  for (let i = 0; i < 160; i++) crowned.tick(1 / 60);
  check("shade1 crowns the floor with turning arms", crowned.state.hazards.filter((h) => h.kind === "spoke").length === 3);
}
{
  const mirrored = createCombat({
    players: [{ id: "p", name: "t", color: "#fff", stats: { atk: 8, maxHp: 100, spd: 0, skill: "basic", res: {} }, hp: 100 }],
    spec: realizeFight(BOSSES[1], 1, 1, 1),
    seed: 3,
  });
  mirrored.state.enemies[0].hp = mirrored.state.enemies[0].maxHp * 0.5;
  for (let i = 0; i < 160; i++) mirrored.tick(1 / 60);
  check("shade2 wells pull before they burst", mirrored.state.hazards.some((h) => h.kind === "disk" && h.pull > 40));
  check("shade2 wells burst into damaging shots", mirrored.state.bullets.filter((b) => b.dmg > 0 && !b.debuff).length >= 10);
  mirrored.state.enemies[0].hp = mirrored.state.enemies[0].maxHp * 0.2;
  for (let i = 0; i < 160; i++) mirrored.tick(1 / 60);
  check("shade2 stands in two places", mirrored.state.hazards.some((h) => h.kind === "twin"));
  check("shade2 twin also fires damaging shots", mirrored.state.bullets.filter((b) => b.dmg > 0).length >= 8);
}
{
  const c = createCombat({
    players: [{ id: "p", name: "t", color: "#fff", stats: { atk: 8, maxHp: 100, spd: 0, skill: "basic", res: {} }, hp: 100 }],
    spec: realizeFight(BOSSES[2], 1, 1, 1),
    seed: 1,
  });
  for (let i = 0; i < 90; i++) c.tick(1 / 60);
  check("shade3 current pulls toward the rim", Math.hypot(c.state.drift?.x || 0, c.state.drift?.y || 0) > 40);
  c.state.enemies[0].hp = c.state.enemies[0].maxHp * 0.5;
  for (let i = 0; i < 160; i++) c.tick(1 / 60);
  const under = enemyPos(c.state.enemies[0]);
  check("shade3 dives under the floor", c.state.enemies[0].inside && Math.hypot(under.x, under.y) < ARENA.r - 8);
  c.state.enemies[0].hp = c.state.enemies[0].maxHp * 0.2;
  for (let i = 0; i < 160; i++) c.tick(1 / 60);
  check("shade3 sweeps in the last phase", c.state.hazards.some((h) => h.kind === "sector"));
  check("shade3 whirl pulls toward the middle", (c.state.drift?.pull || 0) > 20);
}
function atFivePercent(boss) {
  const c = createCombat({
    players: [{ id: "p", name: "t", color: "#fff", stats: { atk: 8, maxHp: 5000, spd: 0, skill: "basic", res: {} }, hp: 5000 }],
    spec: realizeFight(boss, 1, 1, 1),
    seed: 6,
  });
  c.state.enemies[0].hp = c.state.enemies[0].maxHp * 0.04;
  for (let i = 0; i < 120; i++) c.tick(1 / 60);
  return c;
}
{
  const last1 = atFivePercent(BOSSES[0]);
  const pos = enemyPos(last1.state.enemies[0]);
  check("shade1 breaks into the middle", last1.state.enemies[0].inside && Math.hypot(pos.x, pos.y) < 8);
  check("shade1 last stand rings the middle", last1.state.bullets.filter((b) => b.dmg > 0).length >= 8);
  const last2 = atFivePercent(BOSSES[1]);
  check("shade2 last stand sprays damaging shots", last2.state.bullets.filter((b) => b.dmg > 0 && !b.debuff).length >= 8);
  const last3 = atFivePercent(BOSSES[2]);
  const sweep = last3.state.hazards.find((h) => h.kind === "sector");
  check("shade3 last stand sweeps wider", !!sweep && sweep.half >= 0.5 && sweep.spin >= 1 && (last3.state.drift?.pull || 0) > 50);
}
{
  const worn = { uid: "a", slot: "body", name: "胴", effects: [{ k: "hp", v: 20 }, { k: "res", id: "poison", v: 18 }] };
  const kept = { uid: "b", slot: "head", name: "冠", effects: [{ k: "res", id: "blind", v: 40 }, { k: "res", id: "seal", v: 75 }] };
  const bare = { uid: "c", slot: "arms", name: "手", effects: [{ k: "atk", v: 3 }] };
  const pool = giftCandidates({ acc: null, head: null, body: worn, arms: bare, legs: null, waist: null }, [kept, bare]);
  check("gift draws from worn gear and the stash", pool.length === 2 && pool.some((p) => p.where === "equip" && p.item.uid === "a") && pool.some((p) => p.where === "stash" && p.item.uid === "b"));
  check("gift skips gear with no resist under 75", giftCandidates(emptyEquip(), [bare]).length === 0);
  const raised = raiseResistLine(kept, 0);
  check("chosen resist rises to 75", raised?.v === 75 && kept.effects[0].v === 75 && kept.effects[1].v === 75 && worn.effects[1].v === 18);
  check("a resist already at 75 is left alone", raiseResistLine(kept, 1) == null);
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

const idle = skillFight("orbit", 4, () => ({ mx: 0, my: 0, aim: 0, fire: false, reach: 0 }));
const aimed = skillFight("orbit", 4, (state, p) => {
  const pos = enemyPos(state.enemies[0]);
  const aim = Math.atan2(pos.y - p.y, pos.x - p.x);
  const reach = Math.hypot(pos.x - p.x, pos.y - p.y);
  return { mx: 0, my: 0, aim, reach, fire: false };
});
const away = skillFight("orbit", 4, (state, p) => {
  const pos = enemyPos(state.enemies[0]);
  const aim = Math.atan2(pos.y - p.y, pos.x - p.x) + Math.PI;
  return { mx: 0, my: 0, aim, reach: ARENA.r, fire: false };
});
check("orbit stays on you when the pointer is close", idle[0] < 1);
check("orbit misses when the pointer is the other way", away[0] < 1);
check("orbit hits where the pointer reaches", aimed[0] > 40);

function orbitFocus(blades) {
  return {
    x: blades.reduce((s, b) => s + b.fx, 0) / blades.length,
    y: blades.reduce((s, b) => s + b.fy, 0) / blades.length,
  };
}

{
  const c = createCombat({
    players: [{ id: "p", name: "t", color: "#c4493a", stats: { ...geared, skill: "orbit" }, hp: 100 }],
    spec: { name: "的", enemies: [{ name: "的", shape: "core", color: "#fff", hp: 5000, orbit: 0, gap: 80, hitR: 10, guns: [] }] },
    seed: 4,
  });
  const p = c.state.players[0];
  p.x = 40;
  p.y = -20;
  c.setInput("p", { mx: 0, my: 0, aim: 0.4, fire: false, reach: 80 });
  c.tick(1 / 60);
  const near = orbitFocus(c.state.blades);
  check("three orbs circle the pointer", c.state.blades.length === 3 && c.state.blades.every((b) => {
    const around = Math.hypot(b.x - near.x, b.y - near.y);
    return Math.abs(around - 34) < 1;
  }) && Math.abs(Math.hypot(near.x - p.x, near.y - p.y) - 80) < 1);
  const spun = c.state.blades.map((b) => Math.atan2(b.y - near.y, b.x - near.x)).sort((a, b) => a - b);
  const gaps = [spun[1] - spun[0], spun[2] - spun[1], spun[0] + Math.PI * 2 - spun[2]];
  check("orbs are spaced around the pointer", gaps.every((g) => Math.abs(g - (Math.PI * 2) / 3) < 0.05));
  c.setInput("p", { mx: 0, my: 0, aim: 0.4, fire: false, reach: 900 });
  c.tick(1 / 60);
  const far = orbitFocus(c.state.blades);
  check("pointer reach stops at half the stage", Math.abs(Math.hypot(far.x - p.x, far.y - p.y) - ARENA.r) < 1);
  p.x = 110;
  p.y = 25;
  c.tick(1 / 60);
  const moved = orbitFocus(c.state.blades);
  check("orbs follow the player", Math.abs(moved.x - (p.x + Math.cos(0.4) * ARENA.r)) < 1 && Math.abs(moved.y - (p.y + Math.sin(0.4) * ARENA.r)) < 1);
  const shotc = createCombat({
    players: [{ id: "p", name: "t", color: "#c4493a", stats: { ...geared, skill: "basic" }, hp: 100 }],
    spec: { name: "的", enemies: [{ name: "的", shape: "core", color: "#fff", hp: 5000, orbit: 0, gap: 80, hitR: 10, guns: [] }] },
    seed: 4,
  });
  const shooter = shotc.state.players[0];
  shooter.x = 120;
  shooter.y = -30;
  shotc.setInput("p", { mx: 0, my: 0, aim: Math.PI / 2, fire: false });
  shotc.tick(1 / 60);
  const shot = shotc.state.shots[0];
  check("shots leave from the player along the aim", !!shot && Math.hypot(shot.x - shooter.x, shot.y - shooter.y) < 12 && shot.vy > 0 && Math.abs(shot.vx) < 20);
}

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

function lineFight(skill) {
  const c = createCombat({
    players: [{ id: "p", name: "t", color: "#c4493a", stats: { ...geared, atk: 10, skill }, hp: 100 }],
    spec: {
      name: "的",
      enemies: [
        { name: "前", shape: "core", color: "#fff", hp: 5000, orbit: 0, gap: 20, hitR: 18, guns: [] },
        { name: "奥", shape: "core", color: "#fff", hp: 5000, orbit: 0, gap: 70, hitR: 18, guns: [] },
      ],
    },
    seed: 1,
  });
  const p = c.state.players[0];
  p.x = 0;
  p.y = 0;
  for (const e of c.state.enemies) e.ang = 0;
  for (let i = 0; i < 120; i++) {
    c.setInput("p", { mx: 0, my: 0, aim: 0, fire: false });
    c.tick(1 / 60);
  }
  return c.state.enemies.map((e) => 5000 - e.hp);
}
const pierced = lineFight("pierce");
const straight = lineFight("basic");
check("pierce hits the enemy behind", pierced[0] > 40 && pierced[1] > 40);
check("a normal shot stops on the first enemy", straight[0] > 40 && straight[1] < 1);
check("one pierce arrow outweighs a straight shot", pierced[0] > straight[0] && pierced[1] > straight[0] * 0.5);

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

function hazardEscape(h, p) {
  if (!h.dmg || h.warn > 1.05) return null;
  const rad = 14;
  if (h.kind === "band") {
    const dist = Math.hypot(p.x, p.y);
    if (dist + rad <= h.r0 || dist - rad >= h.r1) return null;
    const ux = dist < 1 ? 1 : p.x / dist;
    const uy = dist < 1 ? 0 : p.y / dist;
    if (h.r1 >= ARENA.r - 8) return { mx: -ux, my: -uy };
    if (h.r0 <= 1) return { mx: ux, my: uy };
    const inward = dist - h.r0 < h.r1 - dist;
    return inward ? { mx: -ux, my: -uy } : { mx: ux, my: uy };
  }
  if (h.kind === "disk" || h.kind === "throne") {
    const dx = p.x - h.x;
    const dy = p.y - h.y;
    const dist = Math.hypot(dx, dy);
    const reach = h.kind === "disk" && h.pull && h.warn > 0 ? h.pull : h.r + rad;
    if (dist >= reach) return null;
    if (dist < 1) return { mx: 1, my: 0 };
    return { mx: dx / dist, my: dy / dist };
  }
  if (h.kind === "spoke") {
    const dist = Math.hypot(p.x, p.y);
    if (dist < 22) return null;
    let a = Math.atan2(p.y, p.x) - h.ang;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    if (Math.abs(a) > h.half + 0.2) return null;
    const s = a >= 0 ? 1 : -1;
    const ang = Math.atan2(p.y, p.x);
    return { mx: -Math.sin(ang) * s, my: Math.cos(ang) * s };
  }
  if (h.kind === "wave") {
    const dist = Math.hypot(p.x, p.y);
    const radius = h.warn > 0 ? 46 : h.r;
    if (Math.abs(dist - radius) > (h.half || 22) + 28 && !(h.warn > 0 && dist < 60)) return null;
    const ux = dist < 1 ? 1 : p.x / dist;
    const uy = dist < 1 ? 0 : p.y / dist;
    if (h.warn > 0 || radius <= dist) return { mx: ux, my: uy };
    return { mx: -ux, my: -uy };
  }
  if (h.kind === "sector") {
    const dx = p.x - h.x;
    const dy = p.y - h.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 340 || dist < 24) return null;
    let a = Math.atan2(dy, dx) - h.ang;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    if (Math.abs(a) > h.half + 0.22) return null;
    const s = a >= 0 ? 1 : -1;
    const ang = Math.atan2(dy, dx);
    return { mx: -Math.sin(ang) * s, my: Math.cos(ang) * s };
  }
  return null;
}

function bot(fightSpec, playerStats, seconds, party = 1) {
  const c = createCombat({
    players: Array.from({ length: party }, (_, i) => ({
      id: "p" + i,
      name: "bot",
      color: "#c4493a",
      stats: playerStats,
      hp: playerStats.maxHp,
    })),
    spec: fightSpec,
    seed: 11,
  });
  let t = 0;
  while (!c.state.result && t < seconds) {
    for (const p of c.state.players) {
      if (p.dead || p.left || p.hp <= 0) continue;
    let mx = 0;
    let my = 0;
    let flee = null;
    for (const h of c.state.hazards) {
      const esc = hazardEscape(h, p);
      if (!esc) continue;
      if (!flee || h.warn <= 0) flee = esc;
    }
    let nearest = null;
    let nd = 1e9;
    for (const b of c.state.bullets) {
      if (b.dmg <= 0) continue;
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d < nd) {
        nd = d;
        nearest = b;
      }
    }
    const drift = c.state.drift || {};
    if (flee) {
      mx = flee.mx;
      my = flee.my;
    } else if (nearest && nd < 78) {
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
    } else if (drift.pull) {
      const dist = Math.hypot(p.x, p.y) || 1;
      const out = drift.pull > 0 ? 1 : -1;
      mx = (p.x / dist) * out;
      my = (p.y / dist) * out;
    } else if (drift.x || drift.y) {
      mx = -drift.x;
      my = -drift.y;
    }
    let aim = 0;
    let best = 1e9;
    for (const e of c.state.enemies) {
      if (e.hp <= 0) continue;
      const pos = enemyPos(e);
      const d = e.hp + Math.hypot(pos.x - p.x, pos.y - p.y) * 0.01;
      if (d < best) {
        best = d;
        const rad = ARENA.r + e.gap;
        const omega = (e.orbit || 0) * (e.slowUntil > c.state.t ? 0.38 : 1);
        const lead = Math.hypot(pos.x - p.x, pos.y - p.y) / 520;
        const ax = pos.x - Math.sin(e.ang) * rad * omega * lead;
        const ay = pos.y + Math.cos(e.ang) * rad * omega * lead;
        aim = Math.atan2(ay - p.y, ax - p.x);
      }
    }
      c.setInput(p.id, { mx, my, aim, fire: true });
    }
    c.tick(1 / 60);
    t += 1 / 60;
  }
  return {
    result: c.state.result,
    hp: Math.round(Math.max(...c.state.players.map((p) => p.hp))),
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
const f4party = realizeFight(rollFight(4, true, mulberry32(8)), 4, 4, 1);
const r1 = bot(f1, naked, 40);
const r4n = bot(f4, naked, 45);
const r4solo = bot(f4, armed, 50);
const r4g = bot(f4party, armed, 70, 4);
console.log("floor1", f1.name, r1);
console.log("floor4 elite naked", r4n);
console.log("floor4 elite solo geared", r4solo);
console.log("floor4 elite party", r4g);
const bossRuns = BOSSES.map((boss) => bot(realizeFight(boss, 1, 4, 1), armed, 210, 4));
const nakedBoss = bot(realizeFight(BOSSES[0], 1, 1, 1), naked, 40);
bossRuns.forEach((run, i) => console.log(`boss${i + 1} party`, run));
console.log("boss1 naked", nakedBoss);
check("floor1 clearable", r1.result === "win");
check("floor4 naked does not clear", r4n.result !== "win");
check("solo geared does not clear floor4 in a short fight", r4solo.result !== "win");
check("prepared party clears floor4", r4g.result === "win");
check("unprepared boss does not fall", nakedBoss.result !== "win");
bossRuns.forEach((run, i) => check(`prepared party clears boss${i + 1}`, run.result === "win" && run.hp > 0));

function quietFight(players) {
  return createCombat({
    players,
    spec: {
      name: "試",
      enemies: [{ name: "的", shape: "core", color: "#ccc", hp: 99999, orbit: 0, gap: 40, hitR: 16, guns: [] }],
    },
    seed: 5,
  });
}
const fresh = baseStats();
const duo = quietFight([
  { id: "a", name: "a", color: "#c4493a", stats: fresh, hp: fresh.maxHp },
  { id: "b", name: "b", color: "#1f7a68", stats: fresh, hp: fresh.maxHp },
]);
const allyA = duo.state.players[0];
const allyB = duo.state.players[1];
duo.state.bullets.push({ x: allyB.x, y: allyB.y, vx: 0, vy: 0, r: 20, dmg: 400, life: 1, debuff: null, power: 0 });
duo.tick(1 / 60);
check("ally goes down", allyB.hp === 0 && !allyB.dead && allyB.down > 0 && allyB.downs === 1 && allyB.reviveNeed === reviveNeedFor(1));
allyA.x = allyB.x + 48;
allyA.y = allyB.y;
duo.setInput("a", { mx: 0, my: 0, aim: 0, fire: false });
for (let i = 0; i < 90; i++) duo.tick(1 / 60);
check("standing near an ally does not revive", allyB.hp === 0 && allyB.revive === 0 && !allyB.dead);
allyA.x = 80;
allyA.y = 0;
allyB.x = 0;
allyB.y = 0;
duo.setInput("a", { mx: 0, my: 0, aim: Math.PI, fire: true });
for (let i = 0; i < 180 && allyB.hp <= 0; i++) duo.tick(1 / 60);
check("shots fill the revive gauge", allyB.hp > 0 && allyB.down === 0);
allyB.hurt = 0;
duo.state.bullets.push({ x: allyB.x, y: allyB.y, vx: 0, vy: 0, r: 30, dmg: 400, life: 1, debuff: null, power: 0 });
duo.tick(1 / 60);
check("later falls take a longer gauge", allyB.hp === 0 && allyB.downs === 2 && allyB.reviveNeed === reviveNeedFor(2) && reviveNeedFor(2) > reviveNeedFor(1));
const solo = quietFight([{ id: "a", name: "a", color: "#c4493a", stats: fresh, hp: fresh.maxHp }]);
const loner = solo.state.players[0];
solo.state.bullets.push({ x: loner.x, y: loner.y, vx: 0, vy: 0, r: 20, dmg: 400, life: 1, debuff: null, power: 0 });
solo.tick(1 / 60);
check("solo knockout has no revive gauge", loner.dead && loner.hp === 0 && loner.down === 0);
{
  const wipe = quietFight([
    { id: "a", name: "a", color: "#c4493a", stats: fresh, hp: fresh.maxHp },
    { id: "b", name: "b", color: "#1f7a68", stats: fresh, hp: fresh.maxHp },
  ]);
  for (const p of wipe.state.players) {
    wipe.state.bullets.push({ x: p.x, y: p.y, vx: 0, vy: 0, r: 20, dmg: 400, life: 1, debuff: null, power: 0 });
  }
  wipe.tick(1 / 60);
  check("full party wipe ends at once", wipe.state.result === "lose" && wipe.state.players.every((p) => p.dead && p.down === 0));
  const hold = quietFight([
    { id: "a", name: "a", color: "#c4493a", stats: fresh, hp: fresh.maxHp },
    { id: "b", name: "b", color: "#1f7a68", stats: fresh, hp: fresh.maxHp },
  ]);
  const up = hold.state.players[0];
  const fallen = hold.state.players[1];
  hold.state.bullets.push({ x: fallen.x, y: fallen.y, vx: 0, vy: 0, r: 20, dmg: 400, life: 1, debuff: null, power: 0 });
  hold.tick(1 / 60);
  check("one ally still standing keeps the fight", hold.state.result == null && up.hp > 0 && fallen.hp === 0 && !fallen.dead);
}

if (failed) {
  console.error(failed, "failed");
  process.exit(1);
}
console.log("checks ok");
