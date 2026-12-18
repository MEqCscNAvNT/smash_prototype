// =============================================================================
// config.js : ステージ定義・キャラ定義・技データ・スロット色・効果音・シンセBGM
// =============================================================================

const SLOT_THEMES = [
  {
    index: 0,
    tag: '1P',
    primary: 0x1d4ed8,
    accent: 0x38bdf8,
    darkArmor: 0x0f172a,
    cssColor: '#38bdf8',
    badgeBg: 'bg-blue-600',
    border: 'border-sky-400/75',
    cardGrad: 'from-blue-950/85 via-slate-900/85 to-slate-950/90',
    stockDot: 'bg-sky-400 shadow-[0_0_8px_#38bdf8]',
    shieldBar: 'bg-sky-400',
    text: 'text-sky-300'
  },
  {
    index: 1,
    tag: '2P',
    primary: 0xbe123c,
    accent: 0xfb7185,
    darkArmor: 0x1c1017,
    cssColor: '#fb7185',
    badgeBg: 'bg-rose-600',
    border: 'border-rose-400/75',
    cardGrad: 'from-rose-950/85 via-slate-900/85 to-slate-950/90',
    stockDot: 'bg-rose-400 shadow-[0_0_8px_#fb7185]',
    shieldBar: 'bg-rose-400',
    text: 'text-rose-300'
  },
  {
    index: 2,
    tag: '3P',
    primary: 0xb45309,
    accent: 0xfbbf24,
    darkArmor: 0x1c160d,
    cssColor: '#fbbf24',
    badgeBg: 'bg-amber-600',
    border: 'border-amber-400/75',
    cardGrad: 'from-amber-950/85 via-slate-900/85 to-slate-950/90',
    stockDot: 'bg-amber-400 shadow-[0_0_8px_#fbbf24]',
    shieldBar: 'bg-amber-400',
    text: 'text-amber-300'
  },
  {
    index: 3,
    tag: '4P',
    primary: 0x047857,
    accent: 0x34d399,
    darkArmor: 0x0b1c17,
    cssColor: '#34d399',
    badgeBg: 'bg-emerald-600',
    border: 'border-emerald-400/75',
    cardGrad: 'from-emerald-950/85 via-slate-900/85 to-slate-950/90',
    stockDot: 'bg-emerald-400 shadow-[0_0_8px_#34d399]',
    shieldBar: 'bg-emerald-400',
    text: 'text-emerald-300'
  }
];

const CHARACTER_LIST = [
  {
    id: 'balanced',
    name: 'バランサー',
    enName: 'VALKYRIE-01',
    role: 'バランス型',
    desc: '癖がなく扱いやすい汎用サイバー機。攻守と復帰が高水準。',
    stats: { speed: 3, power: 3, weight: 3, air: 3 },
    shape: 'standard',
    walkSpeed: 6.4,
    dashSpeed: 11.4,
    airSpeed: 7.6,
    jumpForce: 14.2,
    doubleJumpForce: 13.2,
    maxJumps: 2,
    gravity: 31.0,
    weight: 1.0,
    dmgMult: 1.0,
    kbMult: 1.0,
    upBForce: 17.8,
    projSpeed: 13.5,
    projRadius: 0.25,
    projDmg: 5,
    projLife: 0.78,
    maxProjectiles: 1
  },
  {
    id: 'speed',
    name: 'ストライカー',
    enName: 'PHANTOM-X',
    role: 'スピード型',
    desc: '超高速ダッシュと2連射プラズマで翻弄するステルス機。',
    stats: { speed: 5, power: 2, weight: 2, air: 4 },
    shape: 'slim',
    walkSpeed: 8.0,
    dashSpeed: 14.2,
    airSpeed: 9.2,
    jumpForce: 15.4,
    doubleJumpForce: 14.2,
    maxJumps: 2,
    gravity: 33.5,
    weight: 0.84,
    dmgMult: 0.9,
    kbMult: 0.94,
    upBForce: 18.8,
    projSpeed: 17.5,
    projRadius: 0.19,
    projDmg: 4,
    projLife: 0.65,
    maxProjectiles: 2
  },
  {
    id: 'power',
    name: 'タイタン',
    enName: 'AEGIS-HVY',
    role: 'パワー重量型',
    desc: '重装甲フレームで吹っ飛びにくく一撃が強烈。大型弾を搭載。',
    stats: { speed: 2, power: 5, weight: 5, air: 2 },
    shape: 'heavy',
    walkSpeed: 5.2,
    dashSpeed: 9.4,
    airSpeed: 6.3,
    jumpForce: 13.4,
    doubleJumpForce: 12.2,
    maxJumps: 2,
    gravity: 34.5,
    weight: 1.26,
    dmgMult: 1.25,
    kbMult: 1.22,
    upBForce: 16.6,
    projSpeed: 9.8,
    projRadius: 0.38,
    projDmg: 9,
    projLife: 0.95,
    maxProjectiles: 1
  },
  {
    id: 'floaty',
    name: 'エアロ',
    enName: 'SERAPH-04',
    role: '空中戦・多段',
    desc: '4段ジャンプとジャイロ浮遊で驚異の復帰力＆空中追撃性能。',
    stats: { speed: 3, power: 3, weight: 1, air: 5 },
    shape: 'round',
    walkSpeed: 6.2,
    dashSpeed: 10.8,
    airSpeed: 8.8,
    jumpForce: 13.0,
    doubleJumpForce: 12.6,
    maxJumps: 4,
    gravity: 24.5,
    weight: 0.78,
    dmgMult: 0.96,
    kbMult: 1.02,
    upBForce: 19.2,
    projSpeed: 12.2,
    projRadius: 0.26,
    projDmg: 5,
    projLife: 0.85,
    maxProjectiles: 1
  }
];

const CHARACTERS = {};
CHARACTER_LIST.forEach((c) => { CHARACTERS[c.id] = c; });

const STAGE_LIST = [
  {
    id: 'battlefield',
    name: '戦場',
    subName: 'AETHER CITADEL',
    desc: '浮遊要塞・すり抜け床3枚の王道ステージ。',
    badgeColor: 'text-cyan-300 border-cyan-400/60',
    skyTop: '#030a1c',
    skyMid: '#0c2344',
    skyHorizon: '#1d4f78',
    skyBottom: '#060c18',
    sunColor: '#7dd3fc',
    fogHex: 0x081529,
    fogDensity: 0.009,
    deckColor: 0x263248,
    trimColor: 0x38bdf8,
    trimEmissive: 0x0ea5e9,
    platColor: 0x22d3ee,
    platEmissive: 0x06b6d4,
    ringColor: 0x38bdf8,
    ambientBounce: 0x0ea5e9,
    main: { left: -7.5, right: 7.5, top: 0.0, bottom: -3.2 },
    passThrough: [
      { id: 'left',  x: -4.4, y: 2.6, width: 3.4, left: -6.1, right: -2.7 },
      { id: 'right', x:  4.4, y: 2.6, width: 3.4, left:  2.7, right:  6.1 },
      { id: 'top',   x:  0.0, y: 5.0, width: 3.4, left: -1.7, right:  1.7 }
    ],
    blastZones: { left: -22.5, right: 22.5, top: 18.0, bottom: -13.5 },
    spawns: [-4.6, 4.6, -1.7, 1.7]
  },
  {
    id: 'final',
    name: '終点',
    subName: 'ORBITAL SINGULARITY',
    desc: '宇宙軌道・フラット1枚足場の真剣勝負。',
    badgeColor: 'text-fuchsia-300 border-fuchsia-400/60',
    skyTop: '#04010c',
    skyMid: '#180833',
    skyHorizon: '#3b0c5c',
    skyBottom: '#060212',
    sunColor: '#e879f9',
    fogHex: 0x0c051c,
    fogDensity: 0.008,
    deckColor: 0x1c172b,
    trimColor: 0xd946ef,
    trimEmissive: 0xa21caf,
    platColor: 0xe879f9,
    platEmissive: 0xc026d3,
    ringColor: 0xc084fc,
    ambientBounce: 0xa855f7,
    main: { left: -8.8, right: 8.8, top: 0.0, bottom: -2.8 },
    passThrough: [],
    blastZones: { left: -23.5, right: 23.5, top: 18.0, bottom: -13.5 },
    spawns: [-5.6, 5.6, -2.0, 2.0]
  },
  {
    id: 'twin_peaks',
    name: 'ツインピーク',
    subName: 'SOLAR FORGE',
    desc: '溶岩炉上空・2段高台の大型乱闘ステージ。',
    badgeColor: 'text-amber-300 border-amber-400/60',
    skyTop: '#120509',
    skyMid: '#3a1110',
    skyHorizon: '#8c2d13',
    skyBottom: '#1a0605',
    sunColor: '#fb923c',
    fogHex: 0x1c0a0a,
    fogDensity: 0.0095,
    deckColor: 0x2c2220,
    trimColor: 0xfb923c,
    trimEmissive: 0xea580c,
    platColor: 0xfbbf24,
    platEmissive: 0xd97706,
    ringColor: 0xf97316,
    ambientBounce: 0xf97316,
    main: { left: -8.4, right: 8.4, top: 0.0, bottom: -3.2 },
    passThrough: [
      { id: 'l1', x: -5.2, y: 2.3, width: 3.6, left: -7.0, right: -3.4 },
      { id: 'r1', x:  5.2, y: 2.3, width: 3.6, left:  3.4, right:  7.0 },
      { id: 'l2', x: -3.2, y: 4.8, width: 2.8, left: -4.6, right: -1.8 },
      { id: 'r2', x:  3.2, y: 4.8, width: 2.8, left:  1.8, right:  4.6 }
    ],
    blastZones: { left: -24.0, right: 24.0, top: 19.0, bottom: -14.0 },
    spawns: [-5.8, 5.8, -2.2, 2.2]
  }
];

const STAGES = {};
STAGE_LIST.forEach((st) => {
  st.ledges = [
    { side: -1, x: st.main.left,  y: st.main.top, grabX: st.main.left - 0.35,  grabY: st.main.top - 0.45 },
    { side:  1, x: st.main.right, y: st.main.top, grabX: st.main.right + 0.35, grabY: st.main.top - 0.45 }
  ];
  STAGES[st.id] = st;
});

const ATTACK_DATA = {
  forward: {
    name: 'SIDE TILT',
    startup: 4, active: 6, recovery: 10,
    damage: 9, baseKB: 7.2, kbGrowth: 0.11, angleDeg: 35,
    radius: 0.68, offsetX: 0.95, offsetY: 0.85, heavy: false, color: 0x38bdf8
  },
  up: {
    name: 'UP TILT',
    startup: 5, active: 6, recovery: 11,
    damage: 10, baseKB: 8.2, kbGrowth: 0.12, angleDeg: 84,
    radius: 0.74, offsetX: 0.25, offsetY: 1.62, heavy: false, color: 0xa855f7
  },
  down: {
    name: 'DOWN TILT',
    startup: 4, active: 6, recovery: 10,
    damage: 8, baseKB: 6.8, kbGrowth: 0.105, angleDeg: 30,
    radius: 0.76, offsetX: 0.85, offsetY: 0.35, heavy: false, color: 0x22d3ee
  },
  fair: {
    name: 'FORWARD AIR',
    startup: 5, active: 7, recovery: 11,
    damage: 11, baseKB: 7.8, kbGrowth: 0.12, angleDeg: 36,
    radius: 0.74, offsetX: 0.98, offsetY: 0.82, heavy: false, color: 0x38bdf8
  },
  uair: {
    name: 'UP AIR',
    startup: 5, active: 7, recovery: 11,
    damage: 11, baseKB: 8.4, kbGrowth: 0.125, angleDeg: 85,
    radius: 0.78, offsetX: 0.1, offsetY: 1.68, heavy: false, color: 0xc084fc
  },
  dair: {
    name: 'DOWN AIR (METEOR)',
    startup: 7, active: 7, recovery: 13,
    damage: 13, baseKB: 8.8, kbGrowth: 0.135, angleDeg: -78,
    radius: 0.75, offsetX: 0.05, offsetY: -0.25, heavy: true, color: 0xf43f5e
  },
  fsmash: {
    name: 'FORWARD SMASH',
    startup: 10, active: 6, recovery: 18,
    damage: 19, baseKB: 11.8, kbGrowth: 0.17, angleDeg: 38,
    radius: 0.92, offsetX: 1.15, offsetY: 0.9, heavy: true, color: 0xf97316
  },
  usmash: {
    name: 'UP SMASH',
    startup: 9, active: 7, recovery: 18,
    damage: 18, baseKB: 11.4, kbGrowth: 0.168, angleDeg: 86,
    radius: 0.95, offsetX: 0.15, offsetY: 1.75, heavy: true, color: 0xf97316
  },
  dsmash: {
    name: 'DOWN SMASH',
    startup: 8, active: 8, recovery: 17,
    damage: 17, baseKB: 10.8, kbGrowth: 0.16, angleDeg: 28,
    radius: 1.18, offsetX: 0.0, offsetY: 0.45, heavy: true, color: 0xf97316
  },
  neutralB: {
    name: 'ENERGY SHOT',
    startup: 8, active: 4, recovery: 14,
    damage: 0, baseKB: 0, kbGrowth: 0, angleDeg: 0,
    radius: 0, offsetX: 0, offsetY: 0, heavy: false, color: 0x10b981
  },
  upB: {
    name: 'RISING UPPER (UP-B)',
    startup: 4, active: 14, recovery: 6,
    damage: 13, baseKB: 9.5, kbGrowth: 0.135, angleDeg: 76,
    radius: 0.85, offsetX: 0.45, offsetY: 1.25, heavy: true, color: 0x34d399
  },
  grab: {
    name: 'GRAB',
    startup: 5, active: 5, recovery: 15,
    damage: 0, baseKB: 0, kbGrowth: 0, angleDeg: 0,
    radius: 0.65, offsetX: 0.88, offsetY: 0.85, heavy: false, color: 0xc084fc
  }
};

// =============================================================================
// HEX -> BABYLON COLOR3 HELPER
// =============================================================================
function hexToColor3(hex) {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  return new BABYLON.Color3(r, g, b);
}

// =============================================================================
// PROCEDURAL WEB AUDIO SYNTHESIZER + ELECTRO STEP SEQUENCER BGM
// =============================================================================
class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmRunning = false;
    this.bgmPinch = false;
    this.bgmStep = 0;
    this.bgmTimer = null;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  playTone(freqStart, freqEnd, duration, type = 'sine', volume = 0.2, delay = 0) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playNoise(duration, volume = 0.25, filterFreq = 900, filterType = 'lowpass') {
    if (this.muted || !this.ctx) return;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, this.ctx.currentTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start();
  }

  uiClick() {
    this.playTone(620, 960, 0.06, 'triangle', 0.11);
  }

  uiConfirm() {
    this.playTone(523.25, 783.99, 0.1, 'triangle', 0.15, 0);
    this.playTone(783.99, 1046.5, 0.14, 'sine', 0.14, 0.05);
  }

  jump(isDouble = false) {
    if (isDouble) this.playTone(300, 620, 0.16, 'triangle', 0.18);
    else this.playTone(190, 420, 0.14, 'sine', 0.16);
  }

  swing(heavy = false) {
    if (heavy) {
      this.playTone(220, 80, 0.22, 'sawtooth', 0.15);
      this.playNoise(0.18, 0.14, 700);
    } else {
      this.playTone(360, 140, 0.12, 'triangle', 0.12);
    }
  }

  hit(heavy = false, damage = 0) {
    const pitchBoost = Math.min(180, damage * 1.2);
    if (heavy || damage > 85) {
      this.playNoise(0.28, 0.36, 1200);
      this.playTone(140, 38, 0.3, 'sawtooth', 0.32);
      this.playTone(880 + pitchBoost, 1320 + pitchBoost, 0.22, 'sine', 0.22);
    } else {
      this.playNoise(0.15, 0.24, 1500);
      this.playTone(210 + pitchBoost * 0.5, 65, 0.16, 'square', 0.22);
    }
  }

  finishZoom() {
    this.playTone(62, 24, 0.55, 'sine', 0.45);
    this.playTone(110, 32, 0.48, 'sawtooth', 0.34);
    this.playNoise(0.45, 0.38, 420, 'lowpass');
    this.playNoise(0.24, 0.28, 3200, 'highpass');
    this.playTone(1480, 420, 0.22, 'square', 0.18, 0.04);
  }

  ledgeGrab() { this.playTone(520, 780, 0.09, 'sine', 0.16); }

  shieldBlock() {
    this.playNoise(0.1, 0.22, 2200);
    this.playTone(540, 320, 0.11, 'triangle', 0.24);
  }

  shieldBreak() {
    this.playNoise(0.45, 0.38, 1800);
    this.playTone(720, 110, 0.55, 'sawtooth', 0.34);
    this.playTone(980, 220, 0.4, 'square', 0.22);
  }

  grab() { this.playTone(320, 560, 0.09, 'sine', 0.2); }
  specialShot() { this.playTone(680, 290, 0.16, 'sawtooth', 0.16); }

  upSpecial() {
    this.playTone(260, 880, 0.26, 'sawtooth', 0.22);
    this.playNoise(0.22, 0.18, 1400);
  }

  ko() {
    this.playNoise(0.55, 0.42, 600);
    this.playTone(180, 32, 0.65, 'sawtooth', 0.35);
    this.playTone(440, 110, 0.45, 'triangle', 0.22, 0.05);
  }

  gameSet() {
    this.playTone(523.25, 523.25, 0.14, 'square', 0.2, 0.0);
    this.playTone(659.25, 659.25, 0.14, 'square', 0.2, 0.12);
    this.playTone(783.99, 783.99, 0.14, 'square', 0.2, 0.24);
    this.playTone(1046.5, 1046.5, 0.45, 'square', 0.25, 0.36);
  }

  startBGM() {
    if (this.bgmRunning) return;
    this.bgmRunning = true;
    this.bgmStep = 0;
    this.scheduleNextBGMStep();
  }

  stopBGM() {
    this.bgmRunning = false;
    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  setBGMPinch(isPinch) {
    if (this.bgmPinch !== isPinch) {
      this.bgmPinch = isPinch;
      const badge = document.getElementById('bpm-badge');
      if (badge) {
        badge.textContent = isPinch ? '🔥 165 BPM PINCH!' : '♪ 132 BPM';
        badge.classList.toggle('text-rose-300', isPinch);
        badge.classList.toggle('border-rose-500/70', isPinch);
        badge.classList.toggle('text-purple-300', !isPinch);
      }
    }
  }

  scheduleNextBGMStep() {
    if (!this.bgmRunning) return;
    const bpm = this.bgmPinch ? 165 : 132;
    const stepMs = (60 / bpm / 4) * 1000;

    if (!this.muted && this.ctx && this.ctx.state === 'running') {
      const s = this.bgmStep % 16;
      const keyShift = this.bgmPinch ? Math.pow(2, 1 / 12) : 1.0;

      if (s % 4 === 0) this.playTone(125, 38, 0.11, 'sine', 0.14);
      if (s === 4 || s === 12) this.playNoise(0.08, 0.085, 2400, 'highpass');
      if (s % 4 === 2) this.playNoise(0.035, 0.04, 6500, 'highpass');

      const bassNotes = [82.41, 82.41, 164.81, 82.41, 98.0, 98.0, 110.0, 98.0,
                         82.41, 82.41, 146.83, 123.47, 110.0, 98.0, 123.47, 146.83];
      const bf = bassNotes[s] * keyShift;
      this.playTone(bf, bf * 0.98, 0.11, 'sawtooth', 0.048);

      const leadNotes = [329.63, 0, 392.0, 493.88, 0, 392.0, 587.33, 493.88,
                         329.63, 0, 440.0, 493.88, 659.25, 0, 587.33, 493.88];
      if (leadNotes[s] > 0) {
        const lf = leadNotes[s] * keyShift;
        this.playTone(lf, lf, 0.09, 'triangle', this.bgmPinch ? 0.055 : 0.04);
      }
    }

    this.bgmStep++;
    this.bgmTimer = setTimeout(() => this.scheduleNextBGMStep(), stepMs);
  }

  playByName(name, arg1 = false, arg2 = 0) {
    if (name === 'jump') this.jump(arg1);
    else if (name === 'swing') this.swing(arg1);
    else if (name === 'hit') this.hit(arg1, arg2);
    else if (name === 'finishZoom') this.finishZoom();
    else if (name === 'ledgeGrab') this.ledgeGrab();
    else if (name === 'shieldBlock') this.shieldBlock();
    else if (name === 'shieldBreak') this.shieldBreak();
    else if (name === 'grab') this.grab();
    else if (name === 'specialShot') this.specialShot();
    else if (name === 'upSpecial') this.upSpecial();
    else if (name === 'ko') this.ko();
    else if (name === 'gameSet') this.gameSet();
  }
}

const sfx = new SoundFX();
