import { pick } from "./rng.js";

export const DEBUFFS = [
  {
    id: "poison",
    name: "毒",
    slots: ["head", "body", "waist"],
    color: "#b06bff",
    shape: "drop",
    text: "紫の弾。当たると数秒間、体力が減り続ける。当たり直すと時間が延びる。耐性はその効きを弱める。付く部位は頭・体・腰だけ。",
  },
  {
    id: "freeze",
    name: "凍結",
    slots: ["legs", "head", "waist"],
    color: "#8fd4ff",
    shape: "diamond",
    text: "水色の弾。動きが極端に遅くなる。耐性がないと弾幕を避けられない。付く部位は足・頭・腰だけ。",
  },
  {
    id: "burn",
    name: "火傷",
    slots: ["body", "arms", "acc"],
    color: "#ff7a3c",
    shape: "triangle",
    text: "橙の弾。体力が減り、攻撃力も落ちる。付く部位は体・腕・アクセだけ。",
  },
  {
    id: "blind",
    name: "暗闇",
    slots: ["head", "acc", "waist"],
    color: "#d9d3c5",
    shape: "ring",
    text: "白い環の弾。当たると、自分の周りだけが見え、その外側はまったく見えなくなる。耐性があると短く済む。付く部位は頭・アクセ・腰だけ。",
  },
  {
    id: "seal",
    name: "封印",
    slots: ["acc", "arms", "head"],
    color: "#e6c15a",
    shape: "square",
    text: "金の四角い弾。攻撃変化が直球に戻り、連射も鈍る。付く部位はアクセ・腕・頭だけ。",
  },
  {
    id: "vulnerable",
    name: "脆弱",
    slots: ["body", "waist", "legs"],
    color: "#ff4d6a",
    shape: "shard",
    text: "紅の弾。受けるダメージが大きく増える。防御力はないので、この耐性が被弾の保険になる。付く部位は体・腰・足だけ。",
  },
  {
    id: "pressure",
    name: "重圧",
    slots: ["legs", "body", "arms"],
    color: "#a3b56a",
    shape: "hex",
    text: "苔色の弾。移動が鈍り、当たり判定が膨らむ。付く部位は足・体・腕だけ。",
  },
  {
    id: "confuse",
    name: "混乱",
    slots: ["head", "legs", "acc"],
    color: "#e45cff",
    shape: "star",
    text: "マゼンタの弾。移動と照準が反転する。付く部位は頭・足・アクセだけ。",
  },
  {
    id: "bleed",
    name: "出血",
    slots: ["body", "arms", "waist"],
    color: "#d32020",
    shape: "drop",
    text: "深紅の弾。動いている間だけ体力が減る。立ち止まれば止む。付く部位は体・腕・腰だけ。",
  },
  {
    id: "curse",
    name: "呪縛",
    slots: ["acc", "waist", "legs"],
    color: "#7fbf86",
    shape: "ring",
    text: "病んだ緑の弾。攻撃・移動が落ち、受けるダメージも増える。付く部位はアクセ・腰・足だけ。",
  },
];

export const DEBUFF_BY_ID = Object.fromEntries(DEBUFFS.map((d) => [d.id, d]));

const MARK_BODY = {
  poison: `<path fill="currentColor" d="M8 1.1C8 1.1 13.1 6.8 13.1 10.1a5.1 5.1 0 1 1-10.2 0C2.9 6.8 8 1.1 8 1.1Z"/>`,
  freeze: `<path fill="currentColor" d="M8 .8 9.7 6.3 15.2 8 9.7 9.7 8 15.2 6.3 9.7.8 8 6.3 6.3Z"/>`,
  burn: `<path fill="currentColor" d="M8.1.7c0 0 5.5 4.8 5.5 8.7 0 3.2-2.4 5.6-5.5 5.6S2.6 12.6 2.6 9.4C2.6 6.7 4.6 6 6 7.5 6 4.6 7 2.4 8.1.7Z"/>`,
  blind: `<path fill="currentColor" d="M11.4 2.1a6.3 6.3 0 1 0 0 11.8 5.1 5.1 0 1 1 0-11.8Z"/>`,
  seal: `<path fill="currentColor" fill-rule="evenodd" d="M3 1.7h10a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 13.2V3.2A1.5 1.5 0 0 1 3 1.7Zm5 3.1a3.2 3.2 0 1 0 .02 0Z"/>`,
  vulnerable: `<path fill="currentColor" d="M8 1.1 14.7 14.6H9.2L8 11.2 6.8 14.6H1.3Z"/>`,
  pressure: `<rect x="1.6" y="1.7" width="12.8" height="2.7" rx="0.8" fill="currentColor"/><ellipse cx="8" cy="11.3" rx="5.3" ry="2.8" fill="currentColor"/>`,
  confuse: `<polygon points="1.1,8 6.6,4.2 6.6,11.8" fill="currentColor"/><polygon points="14.9,8 9.4,4.2 9.4,11.8" fill="currentColor"/>`,
  bleed: `<path fill="currentColor" d="M6 1.2C6 1.2 10.6 6 10.6 8.7A4.6 4.6 0 1 1 1.4 8.7C1.4 6 6 1.2 6 1.2Z"/><path fill="currentColor" d="M12.2 8.8c0 0 2.6 2.4 2.6 3.8a2.6 2.6 0 1 1-5.2 0c0-1.4 2.6-3.8 2.6-3.8Z"/>`,
  curse: `<circle cx="5.8" cy="8" r="3.7" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="10.4" cy="8" r="3.7" fill="none" stroke="currentColor" stroke-width="1.7"/>`,
};

export function debuffMark(id) {
  const body = MARK_BODY[id];
  const color = DEBUFF_BY_ID[id]?.color;
  if (!body || !color) return "";
  return `<svg class="mark" viewBox="0 0 16 16" aria-hidden="true" style="color:${color}">${body}</svg>`;
}

const STAT_MARK = {
  atk: {
    color: "#e07a4a",
    body: `<path fill="currentColor" d="M8 .8 10.2 7.2H12.4V9H9.3v5.8H6.7V9H3.6V7.2h2.2Z"/>`,
  },
  hp: {
    color: "#3ecfb4",
    body: `<path fill="currentColor" d="M8 13.9C5.2 11.7 1.8 9.4 1.8 6.3 1.8 4.1 3.5 2.6 5.4 2.6c1.2 0 2.1.7 2.6 1.8.5-1.1 1.4-1.8 2.6-1.8 1.9 0 3.6 1.5 3.6 3.7 0 3.1-3.4 5.4-6.2 7.6Z"/>`,
  },
  spd: {
    color: "#6aa2ff",
    body: `<polygon fill="currentColor" points="1.2,3.2 6.8,8 1.2,12.8 2.9,14.2 9.8,8 2.9,1.8"/><polygon fill="currentColor" points="6.2,3.2 11.8,8 6.2,12.8 7.9,14.2 14.8,8 7.9,1.8"/>`,
  },
};

export function statMark(id) {
  const mark = STAT_MARK[id];
  if (!mark) return "";
  return `<svg class="mark" viewBox="0 0 16 16" aria-hidden="true" style="color:${mark.color}">${mark.body}</svg>`;
}

export const SKILLS = {
  basic: {
    id: "basic",
    name: "直球",
    blurb: "正面へ弾を一つ。装備がないときの攻撃。",
    cd: 0.3,
    speed: 540,
    dmg: 1,
    pellets: 1,
    spread: 0,
    size: 7,
  },
  tri: {
    id: "tri",
    name: "三叉",
    blurb: "三方へ広がる。複数の敵に届きやすい。",
    cd: 0.42,
    speed: 450,
    dmg: 0.4,
    pellets: 3,
    spread: 0.55,
    size: 5,
  },
  rapid: {
    id: "rapid",
    name: "連射",
    blurb: "細い弾を連射する。当て続けても、一発の重さはない。",
    cd: 0.12,
    speed: 520,
    dmg: 0.24,
    pellets: 1,
    spread: 0.06,
    size: 3.4,
  },
  fan: {
    id: "fan",
    name: "扇打",
    blurb: "広い扇状。近い敵の群れに向く。",
    cd: 0.58,
    speed: 420,
    dmg: 0.3,
    pellets: 5,
    spread: 1.05,
    size: 4.2,
  },
  pierce: {
    id: "pierce",
    name: "貫通矢",
    blurb: "直球より重い一本。当たっても止まらず、後ろの敵も貫く。",
    cd: 0.4,
    speed: 640,
    dmg: 1.65,
    pellets: 1,
    spread: 0,
    size: 8,
    pierce: true,
  },
  homing: {
    id: "homing",
    name: "追弾",
    blurb: "敵のほうへ曲がる。外しにくいが、一発は軽い。",
    cd: 0.42,
    speed: 280,
    dmg: 0.62,
    pellets: 1,
    spread: 0,
    size: 6,
    homing: 2.4,
  },
  bomb: {
    id: "bomb",
    name: "榴弾",
    blurb: "敵の環で爆ぜる。直撃より、近くを巻くための弾。",
    cd: 0.8,
    speed: 360,
    dmg: 1.35,
    pellets: 1,
    spread: 0,
    size: 8,
    explode: 84,
  },
  ring: {
    id: "ring",
    name: "波紋",
    blurb: "自分から、見ているほうへ広い波を放つ。",
    cd: 1.02,
    speed: 250,
    dmg: 0.66,
    pellets: 16,
    spread: 1.9,
    size: 4.2,
  },
  orbit: {
    id: "orbit",
    name: "環刃",
    blurb: "マウスで指した位置を中心に、三つの玉が回る。距離は指した場所に合わせ、ステージの半分まで。",
    type: "orbit",
    dmg: 1.05,
  },
  laser: {
    id: "laser",
    name: "光槍",
    blurb: "照準の先を焼き続ける。外すと当たらない。焼きは細くなった。",
    type: "laser",
    dmg: 1.55,
  },
  pair: {
    id: "pair",
    name: "双発",
    blurb: "前と後ろへ同時に撃つ。背中側の敵も削れる。",
    cd: 0.5,
    speed: 460,
    dmg: 0.48,
    pellets: 1,
    spread: 0,
    size: 5,
    back: true,
  },
  bounce: {
    id: "bounce",
    name: "跳弾",
    blurb: "円の外で一度跳ね返り、別の角度から戻る。",
    cd: 0.46,
    speed: 500,
    dmg: 0.62,
    pellets: 1,
    spread: 0,
    size: 5,
    bounce: 1,
  },
  return: {
    id: "return",
    name: "帰矢",
    blurb: "飛んだあと、同じ線を戻ってくる。往復で二度当たることがある。",
    cd: 0.55,
    speed: 420,
    dmg: 0.5,
    pellets: 1,
    spread: 0,
    size: 5,
    boomerang: true,
    life: 1.35,
  },
  spiral: {
    id: "spiral",
    name: "渦糸",
    blurb: "弾が渦を巻きながら外へ進む。直線では届かない位置を撫でる。",
    cd: 0.4,
    speed: 340,
    dmg: 0.55,
    pellets: 1,
    spread: 0,
    size: 5,
    spiral: 2.4,
  },
  wave: {
    id: "wave",
    name: "蛇行",
    blurb: "左右に揺れながら飛ぶ。読みが合うと、避けた敵にも触れる。",
    cd: 0.36,
    speed: 480,
    dmg: 0.58,
    pellets: 1,
    spread: 0,
    size: 5,
    wave: 0.42,
  },
  split: {
    id: "split",
    name: "裂弾",
    blurb: "当たると二つに割れ、環に沿って散る。",
    cd: 0.52,
    speed: 460,
    dmg: 0.58,
    pellets: 1,
    spread: 0,
    size: 6,
    split: 0.45,
  },
  chain: {
    id: "chain",
    name: "伝雷",
    blurb: "当たった相手から、近い敵へ雷が移る。",
    cd: 0.5,
    speed: 520,
    dmg: 0.64,
    pellets: 1,
    spread: 0,
    size: 5,
    chain: 0.55,
  },
  slow: {
    id: "slow",
    name: "重矢",
    blurb: "ダメージは細い。当たると、しばらく敵の回りが鈍る。",
    cd: 0.58,
    speed: 400,
    dmg: 0.42,
    pellets: 1,
    spread: 0,
    size: 6,
    slow: 1.6,
  },
  mine: {
    id: "mine",
    name: "置針",
    blurb: "敵の環に針を置き、しばらくそこを刺し続ける。",
    cd: 0.9,
    speed: 360,
    dmg: 0.36,
    pellets: 1,
    spread: 0,
    size: 5,
    mine: true,
  },
  ward: {
    id: "ward",
    name: "盾射",
    blurb: "照準の前で敵の弾を割り、細い弾も出す。守りながら削る。",
    type: "ward",
    cd: 0.36,
    speed: 440,
    dmg: 0.36,
    pellets: 1,
    spread: 0,
    size: 4,
  },
};

const SKILL_POOL = {
  1: ["tri", "rapid", "fan", "pair", "wave"],
  2: ["pierce", "homing", "bomb", "bounce", "split", "slow", "spiral", "pair"],
  3: ["ring", "orbit", "laser", "chain", "mine", "return", "ward", "bounce", "split"],
};

export function skillPool(tier) {
  return SKILL_POOL[tier] || SKILL_POOL[1];
}

function gun(partial) {
  return {
    every: 1.2,
    kind: "aimed",
    n: 1,
    speed: 140,
    dmg: 8,
    debuff: null,
    power: 0,
    spread: 0.3,
    life: 4.6,
    r: 6,
    turn: 0.33,
    gap: 0.6,
    ...partial,
  };
}

export const ENEMIES = {
  lantern: {
    name: "灯籠",
    shape: "lantern",
    color: "#f2efe6",
    hp: 86,
    orbit: 0.16,
    gap: 46,
    hitR: 30,
    guns: [gun({ every: 1.28, kind: "aimed", speed: 128, dmg: 8, r: 8, debuff: null })],
  },
  wasp: {
    name: "針蜂",
    shape: "wasp",
    color: "#f4e2a8",
    hp: 64,
    orbit: 0.34,
    gap: 44,
    hitR: 22,
    guns: [gun({ every: 0.48, kind: "aimed", speed: 210, dmg: 5, r: 4, life: 3.2 })],
  },
  dust: {
    name: "塵蛾",
    shape: "moth",
    color: "#c7a4ff",
    hp: 104,
    orbit: 0.22,
    gap: 50,
    hitR: 28,
    guns: [gun({ every: 1.45, kind: "spread", n: 3, spread: 0.48, speed: 118, dmg: 7, debuff: "poison", power: 0.48, r: 7 })],
  },
  mite: {
    name: "血蚊",
    shape: "needle",
    color: "#e05050",
    hp: 78,
    orbit: 0.4,
    gap: 44,
    hitR: 20,
    guns: [gun({ every: 0.72, kind: "aimed", speed: 190, dmg: 6, r: 4.5, debuff: "bleed", power: 0.5 })],
  },
  frost: {
    name: "霜環",
    shape: "hex",
    color: "#9fd8ff",
    hp: 130,
    orbit: 0.38,
    gap: 56,
    hitR: 26,
    guns: [gun({ every: 1.7, kind: "ring", n: 10, speed: 112, dmg: 8, r: 6, debuff: "freeze", power: 0.55 })],
  },
  pyre: {
    name: "焚き火",
    shape: "pyre",
    color: "#ff7a3c",
    hp: 140,
    orbit: 0.46,
    gap: 54,
    hitR: 26,
    guns: [gun({ every: 1.15, kind: "spread", n: 4, spread: 0.7, speed: 150, dmg: 8, debuff: "burn", power: 0.52 })],
  },
  weight: {
    name: "重錘",
    shape: "weight",
    color: "#b7c48a",
    hp: 170,
    orbit: 0.28,
    gap: 60,
    hitR: 30,
    guns: [gun({ every: 1.55, kind: "aimed", speed: 100, dmg: 13, r: 11, debuff: "pressure", power: 0.58 })],
  },
  veil: {
    name: "闇帳",
    shape: "eye",
    color: "#d9d3c5",
    hp: 150,
    orbit: 0.34,
    gap: 58,
    hitR: 26,
    guns: [gun({ every: 1.35, kind: "spiral", n: 2, speed: 130, dmg: 8, r: 6, debuff: "blind", power: 0.62, turn: 0.45 })],
  },
  seal: {
    name: "緘口",
    shape: "seal",
    color: "#e6c15a",
    hp: 146,
    orbit: 0.4,
    gap: 55,
    hitR: 24,
    guns: [gun({ every: 1.25, kind: "aimed", speed: 165, dmg: 9, r: 6, debuff: "seal", power: 0.66 })],
  },
  crack: {
    name: "裂目",
    shape: "crack",
    color: "#ff4d6a",
    hp: 156,
    orbit: 0.44,
    gap: 52,
    hitR: 24,
    guns: [gun({ every: 1.05, kind: "spread", n: 3, spread: 0.4, speed: 170, dmg: 8, debuff: "vulnerable", power: 0.58 })],
  },
  invert: {
    name: "逆矢",
    shape: "star",
    color: "#e45cff",
    hp: 168,
    orbit: 0.62,
    gap: 48,
    hitR: 22,
    guns: [gun({ every: 0.95, kind: "aimed", speed: 175, dmg: 9, debuff: "confuse", power: 0.72, r: 6 })],
  },
  talisman: {
    name: "呪札",
    shape: "tag",
    color: "#7fbf86",
    hp: 180,
    orbit: 0.36,
    gap: 58,
    hitR: 26,
    guns: [gun({ every: 1.3, kind: "spread", n: 3, spread: 0.55, speed: 140, dmg: 9, debuff: "curse", power: 0.7 })],
  },
  queen: {
    name: "塵蛾の親",
    shape: "moth",
    color: "#d7b0ff",
    hp: 240,
    orbit: 0.32,
    gap: 64,
    hitR: 32,
    guns: [
      gun({ every: 1.2, kind: "spread", n: 5, spread: 0.7, speed: 130, dmg: 8, debuff: "poison", power: 0.78, r: 7 }),
      gun({ every: 1.8, kind: "aimed", speed: 160, dmg: 10, debuff: "bleed", power: 0.55, r: 5 }),
    ],
  },
  glacier: {
    name: "双霜",
    shape: "hex",
    color: "#b7e6ff",
    hp: 280,
    orbit: 0.3,
    gap: 66,
    hitR: 32,
    guns: [
      gun({ every: 1.55, kind: "ring", n: 14, speed: 120, dmg: 9, debuff: "freeze", power: 0.82 }),
      gun({ every: 2.1, kind: "aimed", speed: 90, dmg: 14, r: 12, debuff: "pressure", power: 0.6 }),
    ],
  },
  inferno: {
    name: "大火",
    shape: "pyre",
    color: "#ff5a1f",
    hp: 300,
    orbit: 0.34,
    gap: 62,
    hitR: 32,
    guns: [
      gun({ every: 0.95, kind: "spread", n: 5, spread: 0.85, speed: 155, dmg: 8, debuff: "burn", power: 0.8 }),
      gun({ every: 1.7, kind: "spiral", n: 3, speed: 140, dmg: 9, debuff: "vulnerable", power: 0.72, turn: 0.4 }),
    ],
  },
  censor: {
    name: "盲法官",
    shape: "eye",
    color: "#efe6c9",
    hp: 270,
    orbit: 0.3,
    gap: 68,
    hitR: 30,
    guns: [
      gun({ every: 1.15, kind: "spiral", n: 3, speed: 145, dmg: 8, debuff: "blind", power: 0.85, turn: 0.5 }),
      gun({ every: 1.45, kind: "aimed", speed: 180, dmg: 10, debuff: "seal", power: 0.8 }),
    ],
  },
  hex: {
    name: "呪核",
    shape: "core",
    color: "#9fd9a6",
    hp: 340,
    orbit: 0.26,
    gap: 70,
    hitR: 34,
    guns: [
      gun({ every: 1.25, kind: "spread", n: 4, spread: 0.6, speed: 150, dmg: 10, debuff: "curse", power: 0.9 }),
      gun({ every: 1.05, kind: "aimed", speed: 175, dmg: 9, debuff: "confuse", power: 0.85 }),
      gun({ every: 1.7, kind: "ring", n: 12, speed: 130, dmg: 8, debuff: "seal", power: 0.75 }),
    ],
  },
};

const NORMAL = {
  1: [
    ["灯籠", ["lantern"]],
    ["灯籠", ["lantern"]],
    ["塵蛾", ["dust"]],
    ["血蚊", ["mite"]],
    ["灯と蜂", ["lantern", "wasp"]],
  ],
  2: [
    ["霜環", ["frost"]],
    ["焚き火", ["pyre"]],
    ["重錘", ["weight"]],
    ["蛾と蚊", ["dust", "mite"]],
    ["灯と火", ["lantern", "pyre"]],
    ["霜と蜂", ["frost", "wasp"]],
  ],
  3: [
    ["闇帳", ["veil"]],
    ["緘口", ["seal"]],
    ["裂目", ["crack"]],
    ["霜と錘", ["frost", "weight"]],
    ["火と蜂", ["pyre", "wasp"]],
    ["帳と蛾", ["veil", "dust"]],
  ],
  4: [
    ["逆矢", ["invert"]],
    ["呪札", ["talisman"]],
    ["裂目と緘口", ["crack", "seal"]],
    ["帳と錘", ["veil", "weight"]],
    ["火と逆矢", ["pyre", "invert"]],
    ["呪と蚊", ["talisman", "mite"]],
  ],
};

const ELITE = {
  1: [
    ["塵蛾の親", ["queen", "mite"]],
    ["親と塵", ["queen", "dust"]],
  ],
  2: [
    ["双霜", ["glacier", "frost"]],
    ["大火", ["inferno", "pyre"]],
    ["親と錘", ["queen", "weight"]],
  ],
  3: [
    ["盲法官", ["censor", "veil"]],
    ["大火と裂目", ["inferno", "crack"]],
    ["双霜と緘口", ["glacier", "seal"]],
  ],
  4: [
    ["呪核", ["hex", "talisman"]],
    ["呪核の列", ["hex", "invert", "censor"]],
    ["火と霜", ["inferno", "glacier"]],
    ["四つの針", ["dust", "mite", "frost", "pyre"]],
  ],
};

export function rollFight(floor, elite, rng) {
  const table = (elite ? ELITE : NORMAL)[floor] || NORMAL[1];
  const [name, enemies] = pick(table, rng);
  return { name, elite: !!elite, boss: false, bossId: null, enemies };
}

export const BOSSES = [
  {
    id: "shade1",
    name: "深層の影・壱",
    elite: true,
    boss: true,
    bossId: "shade1",
    enemies: ["shade1"],
  },
  {
    id: "shade2",
    name: "深層の影・弐",
    elite: true,
    boss: true,
    bossId: "shade2",
    enemies: ["shade2"],
  },
  {
    id: "shade3",
    name: "深層の影・参",
    elite: true,
    boss: true,
    bossId: "shade3",
    enemies: ["shade3"],
  },
];

ENEMIES.shade1 = {
  name: "深層の影・壱",
  shape: "crown",
  color: "#e6d3a1",
  hp: 3400,
  orbit: 0.24,
  gap: 74,
  hitR: 36,
  script: "shade1",
  phases: [
    { until: 0.66, pattern: "echo" },
    { until: 0.33, pattern: "throne" },
    { until: 0.05, pattern: "coronation" },
    { until: -1, pattern: "ruin" },
  ],
};

ENEMIES.shade2 = {
  name: "深層の影・弐",
  shape: "pillar",
  color: "#d7c7ef",
  hp: 4100,
  orbit: 0,
  gap: 76,
  hitR: 34,
  script: "shade2",
  phases: [
    { until: 0.66, pattern: "gaze" },
    { until: 0.33, pattern: "well" },
    { until: 0.05, pattern: "twin" },
    { until: -1, pattern: "frenzy" },
  ],
};

ENEMIES.shade3 = {
  name: "深層の影・参",
  shape: "tide",
  color: "#f0c9c2",
  hp: 6400,
  orbit: 0.46,
  gap: 68,
  hitR: 36,
  script: "shade3",
  phases: [
    { until: 0.66, pattern: "undertow" },
    { until: 0.33, pattern: "dive" },
    { until: 0.05, pattern: "whirl" },
    { until: -1, pattern: "thrash" },
  ],
};

export function getBoss(id) {
  return BOSSES.find((b) => b.id === id) || null;
}

function scaleGun(g, dmgF, powF, spdF) {
  return {
    ...g,
    dmg: Math.round(g.dmg * dmgF * 10) / 10,
    power: g.power ? Math.round(g.power * powF * 1000) / 1000 : 0,
    speed: g.speed * spdF,
  };
}

export function realizeFight(fight, floor, party, weaken = 1) {
  const safeFloor = fight.boss ? 1 : Math.max(1, floor || 1);
  const n = Math.max(1, party || 1);
  const hpF =
    4 * (fight.boss ? 0.62 + 0.42 * n : (1 + (safeFloor - 1) * 0.68) * (1 + (n - 1) * 0.18)) * (weaken || 1);
  const dmgF = fight.boss ? 1 + (n - 1) * 0.05 : 1 + (safeFloor - 1) * 0.16;
  const powF = fight.boss ? 1 : 1 + (safeFloor - 1) * 0.08;
  const spdF = fight.boss ? 1 : 1 + (safeFloor - 1) * 0.045;
  const enemies = fight.enemies.map((id) => {
    const src = ENEMIES[id];
    const copyGuns = (guns) => (guns || []).map((g) => scaleGun(g, dmgF, powF, spdF));
    return {
      tid: id,
      name: src.name,
      shape: src.shape,
      color: src.color,
      hp: Math.max(1, Math.round(src.hp * hpF)),
      orbit: src.orbit,
      gap: src.gap,
      hitR: src.hitR,
      script: src.script || null,
      dmgScale: src.script ? dmgF : 1,
      phases: src.phases
        ? src.phases.map((p) => ({ until: p.until, pattern: p.pattern || null, guns: copyGuns(p.guns) }))
        : null,
      guns: src.phases ? null : copyGuns(src.guns),
    };
  });
  return {
    name: fight.name,
    elite: !!fight.elite,
    boss: !!fight.boss,
    bossId: fight.bossId || null,
    enemies,
  };
}

export const PATCHES = [
  {
    id: "2026-12-18-last-gift",
    date: "2026.12.18",
    title: "悪あがきと褒美",
    items: [
      "深層の影は、残りが5%を切ると暴れる。",
      "深層の影を倒すと、持ち物と装備から一つが選ばれ、その耐性を一つ75%にできる。",
    ],
  },
  {
    id: "2026-12-18-shade2-pad",
    date: "2026.12.18",
    title: "影・弐と選択",
    items: [
      "深層の影・弐は、混乱の幕とは別に、傷の付く弾を厚く出した。",
      "コントローラーで選んでいるボタンは、色が反転して残る。",
    ],
  },
  {
    id: "2026-12-18-room-code",
    date: "2026.12.18",
    title: "入室コード",
    items: [
      "部屋コードの欄を押しても、すぐには入室しない。4文字入れてから入室する。",
    ],
  },
  {
    id: "2026-12-18-party-down",
    date: "2026.12.18",
    title: "仲間の体力",
    items: [
      "立っている人が一人もいなくなったら、その場で敗北になる。復活を待っているあいだは、戦いは終わらない。",
      "仲間の体力も、姿の満ち方と周りの環で分かる。",
    ],
  },
  {
    id: "2026-12-18-boss-surprise",
    date: "2026.12.18",
    title: "深層の影",
    items: [
      "深層の影の三体は、動きも床も弾の出方も、それぞれ別の戦いになった。",
      "光っているあいだは、まだ傷が付かない。",
    ],
  },
  {
    id: "2026-12-18-stat-marks",
    date: "2026.12.18",
    title: "基礎能力の印",
    items: [
      "攻撃力、体力、移動速度にも色のついた印を付けた。ステータス、装備、持ち物、比較の行に、名前と並ぶ。",
    ],
  },
  {
    id: "2026-12-18-marks",
    date: "2026.12.18",
    title: "耐性の印",
    items: [
      "十種の耐性に、色のついた印を付けた。ステータス、装備、持ち物、比較の行に、名前と並ぶ。",
    ],
  },
  {
    id: "2026-12-17-pierce",
    date: "2026.12.17",
    title: "貫通矢",
    items: [
      "貫通矢は一本が重くなり、弾も大きくなった。敵が重ならなくても直球より強く、並んだ敵はそのまま貫く。",
    ],
  },
  {
    id: "2026-12-17-hub-stash",
    date: "2026.12.17",
    title: "拠点の持ち物",
    items: [
      "拠点の持ち物も、効果と説明を一行に収め、操作はその下に置いた。",
    ],
  },
  {
    id: "2026-12-17-orbit-reach",
    date: "2026.12.17",
    title: "環刃の玉",
    items: [
      "環刃は、マウスで指した位置を中心に三つの玉が回る。",
      "中心までの距離はマウスの位置で変わり、ステージの半分が上限。",
    ],
  },
  {
    id: "2026-12-17-aim",
    date: "2026.12.17",
    title: "照準と環刃",
    items: [
      "環刃は自分について回り、見ているほうを往復する。離れた場所では届かない。",
      "攻撃はクリックしなくても、自分の位置から照準のほうへ出続ける。",
    ],
  },
  {
    id: "2026-12-17-stash-lines",
    date: "2026.12.17",
    title: "持ち物の並び",
    items: [
      "装備を選ぶ画面の持ち物は、効果と説明を一行に収め、操作はその下に置いた。",
    ],
  },
  {
    id: "2026-12-17-hands",
    date: "2026.12.17",
    title: "操作と復活",
    items: [
      "装備を上下に並べたときの「いまの装備」「手に入れた装備」を、背景から読み分けられる色にした。",
      "コントローラーで移動、照準、射撃、メニューの移動と決定ができる。",
      "宝箱1、宝箱2、宝箱3は、出る装備の数。宝箱にも品にも優劣は付けない。",
      "マルチで倒れた仲間に攻撃を当てると、復活ゲージが貯まる。倒れた回数が多いほど、その人のゲージは長くなる。体力のゲージを使い、色を変えて示す。",
    ],
  },
  {
    id: "2026-12-16-pressure",
    date: "2026.12.16",
    title: "暗闇と耐久",
    items: [
      "暗闇は、自分の周りだけが見え、その外側はまったく見えなくなる。耐性があると、暗い時間は短くなる。",
      "深層の影は、ダメージのない弾を厚く撃つ。避けるのは難しい。当たっても体力は減らず、変調が付く。",
      "すべての敵の体力を4倍にした。複数人で挑む長さに合わせている。",
    ],
  },
  {
    id: "2026-12-16-shade",
    date: "2026.12.16",
    title: "深層の影",
    items: [
      "深層の影は三体で、動き、弾の出方、床の仕掛けが別々になった。",
      "床や印が光っているあいだは、まだ傷が付かない。光が満ちてから当たる。",
      "被弾で付くことがあるのは、出血、混乱、封印、暗闇、毒。封印は攻撃の型を奪わない強さ。混乱は耐性があると、操作が反転しない。",
    ],
  },
  {
    id: "2026-12-15-hub",
    date: "2026.12.15",
    title: "拠点と攻撃",
    items: [
      "拠点は装備、ステータス、持ち物を、同じ高さの三列で横に並べる。",
      "分かれ道のカードは、中身のぶんだけの高さになった。",
      "装備を拾う画面は、左にステータス、その右にいまの装備と手に入れた装備を上下に置く。右の持ち物から、その場で装備したり捨てたりできる。",
      "装備には、どの部位かの印が付く。",
      "「捨てる」を押したあと、持ち物のスクロール位置は残る。確認の「消す」は、押した場所にある。",
      "連射、扇打、三叉、追弾、榴弾、環刃、光槍の威力を抑えた。",
      "双発、跳弾、帰矢、渦糸、蛇行、裂弾、伝雷、重矢、置針、盾射を足した。",
    ],
  },
  {
    id: "2026-12-15-together",
    date: "2026.12.15",
    title: "一緒に潜る",
    items: [
      "マルチの宝箱は、全員に同じ品が出る。装備する、しまう、手放すは各自で選ぶ。",
      "ページ全体はスクロールしない。長い一覧は、その欄の中で動く。",
      "環刃は、照準して撃っているあいだだけ当たる。",
      "榴弾は、敵のいる環の上で爆ぜる。近いほど痛い。",
      "自分の体力は、自分の姿の満ち方と、周りの環で分かる。",
      "分かれ道に癒しの泉を足した。最大体力の七割が戻る。",
      "持ち物の装備を捨てられる。一度押すと「消す」になり、もう一度で消える。",
    ],
  },
  {
    id: "2026-12-15-gear",
    date: "2026.12.15",
    title: "装備",
    items: [
      "装備を拾うとき、いまのステータスと、装備したあとのステータスを並べて見られる。",
      "装備欄と持ち物を、効果が見える一覧にした。",
      "同じ効果は、一つの装備に二つ、または三つ重なることがある。攻撃の変化はアクセに一つだけ。",
      "自分に当たった音と、味方に当たった音を分けた。",
      "耐性は100%で頭打ちになる。",
    ],
  },
  {
    id: "2026-12-15-open",
    date: "2026.12.15",
    title: "公開",
    items: [
      "円の中で避け、円の外を撃つダンジョンを公開した。ひとりでも、四人まででも。",
      "分かれ道はいつも三つ。階層は五つで、最後は宝箱だけの宝物庫。",
      "部位はアクセ、頭、体、腕、足、腰。変調は十種。強いものは、耐性を積んでから向かう。",
    ],
  },
];
