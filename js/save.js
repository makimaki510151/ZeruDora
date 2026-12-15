import { emptyEquip } from "./items.js";

const KEY = "zerudora-save-v1";

function fresh() {
  return {
    v: 1,
    name: "探索者",
    equip: emptyEquip(),
    stash: [],
    codex: {},
    clears: 0,
    bosses: {},
    sound: true,
    lastClearSeed: 0,
    seenNote: "",
  };
}

function itemOk(item) {
  return item && typeof item.uid === "string" && typeof item.slot === "string" && Array.isArray(item.effects);
}

export function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!raw || raw.v !== 1) return fresh();
    const profile = fresh();
    profile.name = String(raw.name || "探索者").slice(0, 10);
    profile.clears = raw.clears | 0;
    profile.sound = raw.sound !== false;
    profile.lastClearSeed = raw.lastClearSeed | 0;
    profile.seenNote = typeof raw.seenNote === "string" ? raw.seenNote : "";
    profile.codex = raw.codex && typeof raw.codex === "object" ? raw.codex : {};
    profile.bosses = raw.bosses && typeof raw.bosses === "object" ? raw.bosses : {};
    for (const slot of Object.keys(profile.equip)) {
      if (itemOk(raw.equip?.[slot]) && raw.equip[slot].slot === slot) profile.equip[slot] = raw.equip[slot];
    }
    if (Array.isArray(raw.stash)) profile.stash = raw.stash.filter(itemOk).slice(0, 16);
    return profile;
  } catch {
    return fresh();
  }
}

export function save(profile) {
  localStorage.setItem(KEY, JSON.stringify(profile));
}
