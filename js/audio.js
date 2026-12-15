let ctx = null;
let enabled = true;

export function setEnabled(on) {
  enabled = !!on;
}

export function unlock() {
  if (!enabled) return;
  const ac = context();
  if (ac.state === "suspended") ac.resume();
}

function context() {
  if (!ctx) ctx = new AudioContext();
  return ctx;
}

function tone(freq, dur, type, gain) {
  if (!enabled) return;
  const ac = context();
  if (ac.state === "suspended") return;
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g);
  g.connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur);
}

export const sfx = {
  click() {
    tone(420, 0.04, "square", 0.03);
  },
  shot() {
    tone(560, 0.045, "square", 0.025);
  },
  hurt() {
    tone(110, 0.12, "sawtooth", 0.04);
  },
  win() {
    tone(523, 0.1, "triangle", 0.04);
    setTimeout(() => tone(659, 0.14, "triangle", 0.04), 90);
  },
  lose() {
    tone(140, 0.2, "triangle", 0.04);
  },
  chest() {
    tone(660, 0.06, "square", 0.03);
    setTimeout(() => tone(880, 0.08, "square", 0.03), 70);
  },
};
