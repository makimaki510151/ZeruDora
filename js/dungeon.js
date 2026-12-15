import { DEBUFFS, rollFight } from "./data.js";
import { mulberry32, pick } from "./rng.js";

export const FLOOR_NAME = ["", "表層", "回廊", "暗渠", "深部", "宝物庫"];
export const FLOOR_STEPS = [3, 3, 4, 4];

const TYPE_META = {
  battle: ["通常戦闘", "勝つと宝箱が1〜2個"],
  elite: ["強敵戦闘", "デバフが重い。宝箱は2〜4個"],
  box1: ["宝箱 I", "粗末な装備"],
  box2: ["宝箱 II", "上質な装備"],
  box3: ["宝箱 III", "深環の装備"],
  event: ["イベント", "入ってから中身がわかる"],
  mystery: ["謎", "得か、損か、戦闘か"],
  spring: ["癒しの泉", "最大体力の七割が戻る"],
};

const EVENTS = ["spring", "grind", "trade", "gamble", "purify", "echo"];

function chestTier(elite, floor, rng) {
  const r = rng();
  const bump = (floor - 1) * 0.06;
  if (elite) {
    if (r < 0.2 + bump) return 3;
    if (r < 0.75) return 2;
    return floor >= 3 ? 2 : 1;
  }
  if (r < 0.07 + bump * 0.6) return 3;
  if (r < 0.36 + bump) return 2;
  return 1;
}

function battleChests(elite, floor, rng) {
  const n = elite ? 2 + Math.floor(rng() * 3) : 1 + (rng() < 0.62 ? 1 : 0);
  const chests = [];
  for (let i = 0; i < n; i++) chests.push({ tier: chestTier(elite, floor, rng) });
  return chests;
}

function rollType(floor, step, steps, rng) {
  const t = (floor - 1 + step / Math.max(1, steps)) / 4;
  const weights = {
    battle: 34 - t * 12,
    elite: 6 + t * 24,
    box1: 16 - t * 10,
    box2: 8 + t * 5,
    box3: 2 + t * 9,
    event: 14,
    mystery: 10 + t * 5,
    spring: 10,
  };
  let total = 0;
  for (const w of Object.values(weights)) total += Math.max(0, w);
  let r = rng() * total;
  for (const [type, w] of Object.entries(weights)) {
    r -= Math.max(0, w);
    if (r <= 0) return type;
  }
  return "battle";
}

function makeNode(type, floor, rng) {
  const [label, note] = TYPE_META[type];
  const node = { type, label, note, fight: null, chests: [], event: null, mystery: null };
  if (type === "battle" || type === "elite") {
    const elite = type === "elite";
    node.fight = rollFight(floor, elite, rng);
    node.chests = battleChests(elite, floor, rng);
  } else if (type === "box1") {
    node.chests = [{ tier: rng() < 0.22 ? 2 : 1 }];
  } else if (type === "box2") {
    node.chests = [{ tier: rng() < 0.3 ? 3 : 2 }];
  } else if (type === "box3") {
    node.chests = [{ tier: 3 }];
  } else if (type === "event") {
    node.event = pick(EVENTS, rng);
  } else if (type === "spring") {
    node.event = "fountain";
  } else if (type === "mystery") {
    const r = rng();
    if (r < 0.36) {
      node.mystery = { kind: "chest", chests: [{ tier: rng() < 0.3 ? 3 : 2 }] };
    } else if (r < 0.62) {
      node.mystery = {
        kind: "ambush",
        fight: rollFight(floor, true, rng),
        chests: battleChests(true, floor, rng),
      };
    } else if (r < 0.76) {
      node.mystery = {
        kind: "trap",
        debuff: pick(DEBUFFS, rng).id,
        power: 0.7,
        dur: 8,
      };
    } else if (r < 0.88) {
      node.mystery = { kind: "heal" };
    } else {
      node.mystery = { kind: "bless" };
    }
  }
  return node;
}

export function generateDungeon(seed) {
  const rng = mulberry32(seed >>> 0);
  const floors = [];
  for (let floor = 1; floor <= 4; floor++) {
    const steps = FLOOR_STEPS[floor - 1];
    const rows = [];
    for (let step = 0; step < steps; step++) {
      const used = new Set();
      const choices = [];
      for (let i = 0; i < 3; i++) {
        let type = "battle";
        for (let guard = 0; guard < 8; guard++) {
          type = rollType(floor, step, steps, rng);
          if (!used.has(type) || guard === 7) break;
        }
        used.add(type);
        choices.push(makeNode(type, floor, rng));
      }
      rows.push(choices);
    }
    floors.push(rows);
  }
  return { seed: seed >>> 0, floors, steps: FLOOR_STEPS.slice() };
}

export function hoardChests() {
  return [{ tier: 2 }, { tier: 3 }, { tier: 2 }, { tier: 3 }, { tier: 3 }];
}

export function choiceAt(dungeon, floor, step, index) {
  return dungeon.floors[floor - 1][step][index];
}

export const EVENT_COPY = {
  spring: {
    title: "癒しの泉",
    body: "冷たい水が環の縁を伝っている。飲めば傷が半分近く戻る。",
  },
  grind: {
    title: "研磨台",
    body: "砥石が置いてある。各自の装備についている耐性を、少しだけ厚くできる。",
  },
  trade: {
    title: "交換の棚",
    body: "見知らぬ品が一つだけ、自分の前に置かれる。持つなら、今の装備と引き換えてもいい。",
  },
  gamble: {
    title: "賭け壺",
    body: "各自が壺に手を入れる。古い宝が出るか、牙に噛まれるか。",
  },
  purify: {
    title: "浄化の香",
    body: "次の戦闘に持ち越す罠の変調を払い、少し息を整える。",
  },
  echo: {
    title: "戦の残響",
    body: "次の戦闘だけ、敵の体力が落ちる。",
  },
};
