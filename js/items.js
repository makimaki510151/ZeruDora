import { DEBUFFS, DEBUFF_BY_ID, SKILLS, skillPool } from "./data.js";
import { hashStr, irange, mulberry32, pick, shuffle } from "./rng.js";

export const SLOTS = ["head", "arms", "body", "waist", "legs", "acc"];
export const SLOT_LABEL = {
  acc: "アクセ",
  head: "頭",
  body: "体",
  arms: "腕",
  legs: "足",
  waist: "腰",
};

const NOUN = {
  acc: ["首飾り", "耳飾り", "指輪", "護符"],
  head: ["頭冠", "面", "鉢金", "兜"],
  body: ["胴着", "胸当て", "衣", "鎧"],
  arms: ["籠手", "腕輪", "手袋", "手甲"],
  legs: ["具足", "脚絆", "靴", "すね当て"],
  waist: ["帯", "腰当て", "紐飾り", "腰布"],
};

const PREFIX = ["古い", "細い", "厚い", "静かな", "丸い", "白い", "長い", "短い"];

const HP_VALUES = [10, 20, 30, 40, 50];

function dropSkills() {
  const seen = new Set();
  const all = [];
  for (const tier of [1, 2, 3]) {
    for (const id of skillPool(tier)) {
      if (seen.has(id) || id === "basic") continue;
      seen.add(id);
      all.push(id);
    }
  }
  return all;
}

export function emptyEquip() {
  return { acc: null, head: null, body: null, arms: null, legs: null, waist: null };
}

export function baseStats() {
  return {
    atk: 8,
    maxHp: 100,
    spd: 0,
    res: Object.fromEntries(DEBUFFS.map((d) => [d.id, 0])),
    skill: "basic",
  };
}

function effectKey(kind) {
  return kind.k === "res" ? `res:${kind.id}` : kind.k;
}

function repeatablePool(slot) {
  const pool = [];
  if (slot === "arms") pool.push({ k: "atk" });
  if (slot === "body") pool.push({ k: "hp" });
  if (slot === "legs") pool.push({ k: "spd" });
  for (const d of DEBUFFS) {
    if (d.slots.includes(slot)) pool.push({ k: "res", id: d.id });
  }
  return pool;
}

function rollLine(kind, rng) {
  if (kind.k === "atk") return { k: "atk", v: irange(rng, 1, 5) };
  if (kind.k === "hp") return { k: "hp", v: pick(HP_VALUES, rng) };
  if (kind.k === "spd") return { k: "spd", v: irange(rng, 1, 5) };
  if (kind.k === "skill") return { k: "skill", v: pick(dropSkills(), rng) };
  return { k: "res", id: kind.id, v: irange(rng, 8, 60) };
}

function chooseKinds(pool, count, rng) {
  if (!pool.length || count <= 0) return [];
  if (count === 1) return [pick(pool, rng)];
  const others = (kind) => pool.filter((k) => effectKey(k) !== effectKey(kind));
  if (count === 2) {
    const a = pick(pool, rng);
    const rest = others(a);
    const b = rng() < 0.45 || !rest.length ? a : pick(rest, rng);
    return [a, b];
  }
  const a = pick(pool, rng);
  const rest = others(a);
  const roll = rng();
  if (roll < 0.28 || !rest.length) return [a, a, a];
  if (roll < 0.68) {
    const b = pick(rest, rng);
    return shuffle([a, a, b], rng);
  }
  const picked = [a];
  const bag = shuffle(rest, rng);
  for (const kind of bag) {
    if (picked.length >= 3) break;
    if (!picked.some((k) => effectKey(k) === effectKey(kind))) picked.push(kind);
  }
  while (picked.length < 3) picked.push(pick(pool, rng));
  return picked;
}

export function rollItem(_tier, rng, forceSlot) {
  const slot = forceSlot || pick(SLOTS, rng);
  const count = rng() < 0.4 ? 2 : 3;
  const effects = [];
  if (slot === "acc") effects.push(rollLine({ k: "skill" }, rng));
  for (const kind of chooseKinds(repeatablePool(slot), count - effects.length, rng)) {
    effects.push(rollLine(kind, rng));
  }

  const name = `${pick(PREFIX, rng)}${pick(NOUN[slot], rng)}`;
  return {
    uid: `g${((rng() * 0xffffffff) >>> 0).toString(16)}${irange(rng, 10, 99)}`,
    slot,
    tier: 1,
    name,
    effects: effects.slice(0, 3),
  };
}

export function rollItemFromSeed(seed, tier, slot) {
  return rollItem(tier, mulberry32(hashStr(`${seed}|${tier}|${slot || ""}`)), slot || null);
}

export function chestItem(seed, index, tier) {
  const rng = mulberry32(hashStr(`${seed}:chest:${index}:${tier}`));
  return rollItem(tier, rng);
}

export function computeStats(equip) {
  const stats = baseStats();
  for (const slot of SLOTS) {
    const item = equip?.[slot];
    if (!item) continue;
    for (const ef of item.effects) {
      if (ef.k === "atk") stats.atk += ef.v * 4;
      else if (ef.k === "hp") stats.maxHp += ef.v;
      else if (ef.k === "spd") stats.spd += ef.v;
      else if (ef.k === "res" && ef.id in stats.res) stats.res[ef.id] += ef.v;
      else if (ef.k === "skill" && SKILLS[ef.v]) stats.skill = ef.v;
    }
  }
  for (const id of Object.keys(stats.res)) stats.res[id] = Math.min(100, stats.res[id]);
  return stats;
}

export function effectText(ef) {
  if (ef.k === "atk") return `攻撃力上昇 +${ef.v}`;
  if (ef.k === "hp") return `体力上昇 +${ef.v}`;
  if (ef.k === "spd") return `移動速度上昇 +${ef.v}`;
  if (ef.k === "res") return `${DEBUFF_BY_ID[ef.id]?.name || ef.id}耐性 +${ef.v}%`;
  if (ef.k === "skill") return `攻撃変化：${SKILLS[ef.v]?.name || ef.v}`;
  return "";
}

export function skillInfo(id) {
  return SKILLS[id] || SKILLS.basic;
}

export function movePercent(spd) {
  return 100 + spd * 12;
}

export function giftCandidates(equip, stash) {
  const list = [];
  for (const slot of SLOTS) {
    const item = equip?.[slot];
    if (item?.effects?.some((e) => e.k === "res" && e.v < 75)) list.push({ where: "equip", slot, item });
  }
  (stash || []).forEach((item, index) => {
    if (item?.effects?.some((e) => e.k === "res" && e.v < 75)) list.push({ where: "stash", index, item });
  });
  return list;
}

export function raiseResistLine(item, index) {
  const ef = item?.effects?.[index];
  if (!ef || ef.k !== "res" || ef.v >= 75) return null;
  const before = ef.v;
  ef.v = 75;
  return { id: ef.id, before, v: ef.v };
}

export function grindItem(item, rng) {
  if (!item) return null;
  const resists = item.effects.filter((e) => e.k === "res");
  if (!resists.length) return null;
  const ef = pick(resists, rng);
  const gain = 8 + irange(rng, 0, 4);
  ef.v = Math.min(75, ef.v + gain);
  return { id: ef.id, v: ef.v, gain };
}

export function publicStats(stats) {
  return {
    atk: stats.atk,
    maxHp: stats.maxHp,
    spd: stats.spd,
    skill: stats.skill,
    res: { ...stats.res },
  };
}
