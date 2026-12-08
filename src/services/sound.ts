// 효과음 · 배경음악 · 진동.
// 소리 파일 없이 Web Audio로 직접 합성한다 (용량 0, 저작권 걱정 없음).
// 브라우저는 사용자가 한 번 터치해야 소리를 낼 수 있어서, 첫 터치 때 AudioContext를 만든다.

export interface Settings {
  music: boolean;
  sfx: boolean;
  vibe: boolean;
}

const KEY = 'sot.settings';
const settings: Settings = { music: true, sfx: true, vibe: true, ...load() };

function load(): Partial<Settings> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
  } catch {
    return {};
  }
}

export function getSettings(): Readonly<Settings> {
  return settings;
}

export function setSetting(key: keyof Settings, on: boolean) {
  settings[key] = on;
  localStorage.setItem(KEY, JSON.stringify(settings));
  if (key === 'music' && musicBus && ctx) musicBus.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ctx.currentTime, 0.05);
  if (key === 'sfx' && on) sfx.click();
  if (key === 'vibe' && on) haptic(30);
}

export const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;

export function haptic(pattern: number | number[]) {
  if (settings.vibe && canVibrate) navigator.vibrate(pattern);
}

// ---------------- 오디오 기본 ----------------

const MUSIC_VOL = 0.42;
const SFX_VOL = 0.7;

let ctx: AudioContext | null = null;
let sfxBus: GainNode;
let musicBus: GainNode;
let noiseBuf: AudioBuffer;

function unlock() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0.8;
    // 소리가 겹쳐도 찢어지지 않게 살짝 눌러준다
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = SFX_VOL;
    sfxBus.connect(master);
    musicBus = ctx.createGain();
    musicBus.gain.value = settings.music ? MUSIC_VOL : 0;
    musicBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended' && !document.hidden) void ctx.resume();
}

if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, unlock, { capture: true });
  // 앱을 내리면 소리도 멈춘다
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else void ctx.resume();
  });
}

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

function tone(
  dest: AudioNode,
  freq: number,
  start: number,
  dur: number,
  opt: { type?: OscillatorType; vol?: number; to?: number; attack?: number } = {},
) {
  const c = ctx!;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = opt.type ?? 'square';
  osc.frequency.setValueAtTime(freq, start);
  if (opt.to) osc.frequency.exponentialRampToValueAtTime(opt.to, start + dur);
  const vol = opt.vol ?? 0.2;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + (opt.attack ?? 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(g).connect(dest);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

function noise(dest: AudioNode, start: number, dur: number, vol: number, filter: BiquadFilterType, freq: number) {
  const c = ctx!;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f).connect(g).connect(dest);
  src.start(start, Math.random() * 0.5);
  src.stop(start + dur + 0.02);
}

/** 효과음을 낼 수 있으면 지금 시각을 돌려준다 */
function now(): number | null {
  if (!ctx || ctx.state !== 'running' || !settings.sfx) return null;
  return ctx.currentTime;
}

// ---------------- 효과음 ----------------

// 콤보가 오를수록 한 칸씩 올라가는 음계 (도레미솔라 …)
const COMBO_SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
let lastCollect = 0;

export const sfx = {
  jump() {
    const t = now();
    if (t === null) return;
    tone(sfxBus, 330, t, 0.14, { type: 'square', vol: 0.12, to: 720 });
  },
  doubleJump() {
    const t = now();
    if (t === null) return;
    tone(sfxBus, 520, t, 0.16, { type: 'square', vol: 0.11, to: 1200 });
    tone(sfxBus, 780, t + 0.05, 0.12, { type: 'triangle', vol: 0.1, to: 1560 });
  },
  /** 간식 먹을 때: 콤보가 쌓일수록 음이 높아진다 */
  collect(combo: number, star = false) {
    const t = now();
    if (t === null || t - lastCollect < 0.035) return; // 피버 간식 비가 쏟아질 때 소리가 뭉개지지 않게
    lastCollect = t;
    const step = COMBO_SCALE[Math.min(Math.max(combo - 1, 0), COMBO_SCALE.length - 1)];
    const base = midi(76 + step);
    if (star) {
      [0, 4, 7, 12].forEach((s, i) => tone(sfxBus, base * 2 ** (s / 12), t + i * 0.045, 0.16, { type: 'triangle', vol: 0.16 }));
      return;
    }
    tone(sfxBus, base, t, 0.07, { type: 'square', vol: 0.08 });
    tone(sfxBus, base * 1.5, t + 0.045, 0.12, { type: 'triangle', vol: 0.14 });
  },
  comboBreak() {
    const t = now();
    if (t === null) return;
    tone(sfxBus, 392, t, 0.1, { type: 'triangle', vol: 0.12 });
    tone(sfxBus, 294, t + 0.09, 0.16, { type: 'triangle', vol: 0.12 });
  },
  fever() {
    const t = now();
    if (t === null) return;
    [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => tone(sfxBus, midi(n), t + i * 0.05, 0.22, { type: 'square', vol: 0.1 }));
    tone(sfxBus, midi(84), t + 0.36, 0.5, { type: 'triangle', vol: 0.18 });
    noise(sfxBus, t, 0.5, 0.12, 'highpass', 5000);
  },
  smash() {
    const t = now();
    if (t === null) return;
    tone(sfxBus, 160, t, 0.22, { type: 'sine', vol: 0.45, to: 45 });
    noise(sfxBus, t, 0.18, 0.35, 'lowpass', 1800);
    tone(sfxBus, 1400, t + 0.02, 0.08, { type: 'square', vol: 0.05, to: 2400 });
  },
  die() {
    const t = now();
    if (t === null) return;
    noise(sfxBus, t, 0.12, 0.3, 'lowpass', 1200);
    tone(sfxBus, 520, t, 0.55, { type: 'sawtooth', vol: 0.13, to: 90 });
    tone(sfxBus, 392, t + 0.12, 0.45, { type: 'square', vol: 0.07, to: 70 });
  },
  revive() {
    const t = now();
    if (t === null) return;
    [67, 72, 76, 79].forEach((n, i) => tone(sfxBus, midi(n), t + i * 0.07, 0.2, { type: 'triangle', vol: 0.16 }));
  },
  best() {
    const t = now();
    if (t === null) return;
    [72, 76, 79, 84].forEach((n, i) => tone(sfxBus, midi(n), t + i * 0.09, 0.25, { type: 'square', vol: 0.09 }));
    tone(sfxBus, midi(88), t + 0.38, 0.6, { type: 'triangle', vol: 0.15 });
  },
  click() {
    const t = now();
    if (t === null) return;
    tone(sfxBus, 880, t, 0.05, { type: 'triangle', vol: 0.1, to: 1320 });
  },
};

// ---------------- 배경음악 (8비트 루프) ----------------
// 16분음표 단위 스텝 시퀀서. 4마디(C - Am - F - G) 반복.

const _ = -1;
// prettier-ignore
const LEAD = [
  72, _, 76, _, 79, _, 76, _, 81, _, 79, 76, 74, _, _, _,
  72, _, 76, _, 81, _, 79, _, 76, _, 74, 72, 69, _, _, _,
  69, _, 72, _, 77, _, 76, _, 74, _, 72, _, 74, 76, 77, _,
  79, _, 77, _, 76, _, 74, _, 71, _, 74, _, 79, _, _, _,
];
const ROOTS = [48, 45, 41, 43];
const BPM = 132;
const BPM_FEVER = 160;

let playing = false;
let feverMusic = false;
let step = 0;
let nextAt = 0;
let timer: ReturnType<typeof setInterval> | null = null;

function playStep(s: number, t: number, len: number) {
  const bar = Math.floor(s / 16) % 4;
  const i = s % 16;
  const root = ROOTS[bar];

  // 베이스: 쿵-짝 + 옥타브 튕기기
  if (i % 4 === 0) tone(musicBus, midi(root), t, len * 1.6, { type: 'triangle', vol: 0.32 });
  if (i % 4 === 2) tone(musicBus, midi(root + 12), t, len * 0.9, { type: 'triangle', vol: 0.22 });

  // 드럼
  if (i === 0 || i === 8 || (feverMusic && i === 10)) tone(musicBus, 150, t, 0.12, { type: 'sine', vol: 0.5, to: 45 });
  if (i === 4 || i === 12) noise(musicBus, t, 0.1, 0.16, 'bandpass', 1800);
  if (i % 2 === 0 || feverMusic) noise(musicBus, t, 0.03, feverMusic ? 0.07 : 0.05, 'highpass', 7000);

  // 멜로디 (피버 때는 한 옥타브 위로)
  const n = LEAD[s % LEAD.length];
  if (n !== _) tone(musicBus, midi(n + (feverMusic ? 12 : 0)), t, len * 1.8, { type: 'square', vol: 0.07 });
  // 피버 때는 화음 아르페지오를 깔아서 더 신나게
  if (feverMusic && i % 2 === 1) {
    const third = bar === 1 ? 3 : 4; // Am 마디만 단조
    const arp = [0, third, 7, 12][(i >> 1) % 4];
    tone(musicBus, midi(root + 24 + arp), t, len * 0.8, { type: 'square', vol: 0.035 });
  }
}

function schedule() {
  if (!ctx || !playing) return;
  // 화면을 내렸다 돌아오면 밀린 음을 몰아서 치지 않게 지금으로 맞춘다
  if (nextAt < ctx.currentTime - 0.05) nextAt = ctx.currentTime + 0.05;
  while (nextAt < ctx.currentTime + 0.12) {
    const len = 60 / (feverMusic ? BPM_FEVER : BPM) / 4;
    playStep(step, nextAt, len);
    nextAt += len;
    step++;
  }
}

export const music = {
  start() {
    unlock();
    if (!ctx) return;
    playing = true;
    feverMusic = false;
    step = 0;
    nextAt = ctx.currentTime + 0.08;
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.setValueAtTime(settings.music ? MUSIC_VOL : 0, ctx.currentTime);
    if (!timer) timer = setInterval(schedule, 25);
    schedule();
  },
  stop() {
    playing = false;
    if (timer) clearInterval(timer);
    timer = null;
  },
  setFever(on: boolean) {
    feverMusic = on;
  },
};
