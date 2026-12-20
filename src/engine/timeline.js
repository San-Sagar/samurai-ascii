// ─────────────────────────────────────────────────────────────────────────────
// The film. Scroll progress 0..1 maps to 100 "beats". Every channel is
// keyframed and interpolated, so scrolling up plays the film backwards exactly.
//
// Story: a samurai walks a moonlit bamboo road → senses danger → a rival leaps
// from the bamboo and strikes → a long duel → one flash → the rival scatters →
// the blade is returned → he walks on. Title: SAMURAI. Credit: Built by Sagar.
// ─────────────────────────────────────────────────────────────────────────────
import { BASE_POSE } from './rig.js';
import { easeInOut, easeOut, easeIn, smoothstep } from './util.js';

export const SCENES = [
  { b: 0, en: 'AWAKENING' },
  { b: 5, en: 'THE ROAD' },
  { b: 18, en: 'STILLNESS' },
  { b: 22.8, en: 'AMBUSH' },
  { b: 30, en: 'FIRST STEEL' },
  { b: 34, en: 'STORM OF BLADES' },
  { b: 50, en: 'THE LEAP' },
  { b: 54.5, en: 'THE CIRCLE' },
  { b: 60, en: 'ONE FLASH' },
  { b: 66, en: 'SCATTER' },
  { b: 72, en: 'RETURN THE BLADE' },
  { b: 80, en: 'THE ROAD ON' },
  { b: 88, en: 'SAMURAI' },
].map((s, i) => ({ ...s, n: String(i + 1).padStart(2, '0') }));

const EASE = { io: easeInOut, o: easeOut, i: easeIn, l: (t) => t, s: smoothstep };

function build(keys, base) {
  let cur = { ...base };
  return keys.map(([b, o, e]) => {
    cur = { ...cur, ...o };
    return { b, v: { ...cur }, e: EASE[e || 'io'] };
  });
}

function sampleKeys(K, beat) {
  if (beat <= K[0].b) return { ...K[0].v };
  const last = K[K.length - 1];
  if (beat >= last.b) return { ...last.v };
  let i = 0;
  while (K[i + 1].b <= beat) i++;
  const a = K[i], c = K[i + 1];
  const u = c.e((beat - a.b) / (c.b - a.b));
  const out = {};
  for (const k in a.v) out[k] = a.v[k] + (c.v[k] - a.v[k]) * u;
  return out;
}

const STANCE = { hrx: 26, hry: -28, hlx: 16, hly: -22, swAng: -0.6, crouch: 12, lean: 0.1, fax: 26, fbx: -24 };

// ── hero ─────────────────────────────────────────────────────────────────────
const HERO = build([
  // the road
  [0, { x: -540, walk: 1, headYaw: 1, headPitch: 0.06, crouch: 4, lean: 0.06, fax: 6, fbx: -6 }],
  [17, { x: 28 }, 'l'],
  [18.2, { x: 40, walk: 0, fax: 12, fbx: -12 }, 'o'],
  // stillness: he senses the rival above the bamboo
  [19.6, { headYaw: 0.35, headPitch: -0.16, lean: 0.02 }],
  [21, { onHilt: 1, crouch: 10, lean: 0.08, fax: 18, fbx: -18 }],
  [23.4, { headYaw: 0.92, headPitch: -0.24 }],
  // ambush: iai draw into an overhead guard
  [24.6, { crouch: 14, fax: 26, fbx: -24, drawn: 0.12 }],
  [26.8, { drawn: 1, sayaAng: 3.0, sayaPull: 7, lean: 0.12 }, 'i'],
  [28, { free: 1, hrx: 24, hry: -84, swAng: -0.15, twoHand: 1, crouch: 18, lean: 0, headPitch: -0.12 }, 'o'],
  [30, { hrx: 22, hry: -86, swAng: -0.12, crouch: 22, headPitch: -0.05 }, 'i'],
  [32.5, { hrx: 30, hry: -70, swAng: -0.6, crouch: 18, lean: 0.12, x: 44, headPitch: 0 }, 'l'],
  [34, { ...STANCE, x: 20, sayaAng: 2.75, sayaPull: 0 }, 'o'],
  // storm of blades
  [35.4, { hrx: 20, hry: -50, swAng: -1.2 }],
  [36.2, { hrx: 22, hry: -86, swAng: -0.12, crouch: 18, lean: 0 }, 'i'],
  [37.2, { hrx: -10, hry: -48, swAng: 0, swFs: -1, lean: -0.05, crouch: 12 }],
  [38.8, { hrx: 48, hry: -44, swFs: 1, swAng: 0.05, lean: 0.28, fax: 36, x: 34 }, 'i'],
  [39.8, { ...STANCE, x: 30 }, 'o'],
  [41.2, { crouch: 36, lean: 0.42, hrx: 18, hry: -8, swAng: 0.5, x: 22, headPitch: 0.1 }, 'i'],
  [43.2, { crouch: 10, lean: 0.05, hrx: 34, hry: -70, swAng: -1.1, x: 42, headPitch: 0 }, 'i'],
  [44.4, { hrx: 22, hry: -40, swAng: -1.5, crouch: 14 }],
  [45.7, { hrx: 24, hry: -44, swAng: -1.45, lean: -0.08, x: 36 }, 'i'],
  [46.8, { hrx: 30, hry: -60, swAng: -1.2, x: 40, lean: 0.15 }],
  [47.4, { hrx: 40, hry: -36, swAng: -0.4, lean: 0.22 }, 'i'],
  [48, { hrx: 34, hry: -70, swAng: -1.6, lean: 0.05 }, 'i'],
  [48.6, { hrx: 44, hry: -30, swAng: 0.1, lean: 0.25 }, 'i'],
  [49.8, { ...STANCE, x: 30 }, 'o'],
  // the leap: rival sweeps low, hero jumps over and cuts down
  [50.8, { crouch: 20, lean: 0.05, hrx: 10, hry: -60, swAng: -1.9 }],
  [51.6, { air: 42, crouch: 26, lean: 0.1, hrx: 12, hry: -90, swAng: -2.4, fax: 18, fbx: -14, x: 46 }, 'o'],
  [52.8, { air: 0, crouch: 20, lean: 0.3, hrx: 46, hry: -42, swAng: -0.65, fax: 34, fbx: -26, x: 60 }, 'i'],
  [54.2, { ...STANCE, x: 10 }, 'o'],
  // the circle
  [56.5, { z: 44, x: 30, walk: 0.6 }],
  [58.5, { z: 0, x: 20, walk: 0 }],
  // one flash
  [60, { hrx: -6, hry: -24, swAng: 2.7, crouch: 24, lean: 0.3, fax: 30, fbx: -30 }],
  [62.6, { crouch: 26, lean: 0.34 }],
  [63.2, { x: 300, hrx: 46, hry: -52, swAng: -0.45, crouch: 18, lean: 0.3 }, 'i'],
  [65, { hrx: 38, hry: -30, swAng: 2.95, crouch: 26, lean: 0.32, twoHand: 0, hlx: 6, hly: -20 }, 'o'],
  [70, {}],
  // return the blade
  [72, { crouch: 12, lean: 0.08, hrx: 30, hry: -34, swAng: -0.5, fax: 22, fbx: -20 }],
  [73.6, { hrx: 42, hry: -26, swAng: 0.95 }, 'i'],
  [75.2, { free: 0, onHilt: 1, drawn: 1, hlx: 14, hly: -4 }],
  [78, { drawn: 0 }],
  [79, { onHilt: 0, hrx: -3, hry: -6, crouch: 4, lean: 0.06, fax: 6, fbx: -6, headPitch: 0.1 }],
  // the road on
  [81, { walk: 1, x: 316 }, 'i'],
  [94, { x: 640, walk: 1 }, 'l'],
  [95, { x: 652, walk: 0 }, 'o'],
  [100, { headPitch: 0.15 }],
], BASE_POSE);

// ── rival ────────────────────────────────────────────────────────────────────
const RIVAL_JUMP = { free: 1, drawn: 1, onHilt: 1, twoHand: 1, hrx: 14, hry: -90, swAng: -2.4, crouch: 24, lean: 0.1 };
const ENEMY = build([
  [0, { x: 300, z: -260, air: 120, vis: 0, ...RIVAL_JUMP }],
  [22.7, { vis: 0 }],
  [22.8, { vis: 1 }],
  [25.5, { x: 230, z: -140, air: 190, crouch: 30 }, 'o'],
  [28, { x: 165, z: -30, air: 90, crouch: 22, hrx: 12, hry: -94, swAng: -2.5 }, 'i'],
  [30, { x: 150, z: 0, air: 0, hrx: 46, hry: -60, swAng: -0.3, lean: 0.3, crouch: 18, fax: 36, fbx: -24 }, 'i'],
  [32.5, { hrx: 44, hry: -56, swAng: -0.5, x: 146 }, 'l'],
  [34, { ...STANCE, x: 170 }, 'o'],
  [35, { hrx: 14, hry: -90, swAng: -2.4, crouch: 8, lean: 0 }],
  [36.2, { hrx: 46, hry: -60, swAng: -0.3, lean: 0.3, crouch: 14, x: 134, fax: 36 }, 'i'],
  [37.6, { hrx: 30, hry: -40, swAng: -0.8, lean: 0.1, x: 136 }, 'o'],
  [38.8, { x: 200, lean: -0.25, crouch: 20, hrx: 20, hry: -50, swAng: -1.3, fax: 20 }, 'o'],
  [40, { lean: 0.05, crouch: 14, hrx: 20, hry: -34, swAng: -0.3 }],
  [41.2, { x: 126, hrx: 54, hry: -48, swAng: -0.05, lean: 0.32, fax: 44, crouch: 16 }, 'i'],
  [42.4, { x: 136, hrx: 30, hry: -40, swAng: -0.6, lean: 0.12, fax: 28 }, 'o'],
  [43.2, { hrx: 22, hry: -56, swAng: -1.5, lean: 0, x: 140 }, 'i'],
  [44.4, { hrx: -8, hry: -46, swAng: 0, swFs: -1, lean: -0.06 }],
  [45.7, { hrx: 44, hry: -44, swFs: 1, swAng: 0.05, lean: 0.26, x: 130 }, 'i'],
  [46.8, { hrx: 30, hry: -50, swAng: -1.0, x: 134, lean: 0.1 }],
  [47.4, { hrx: 38, hry: -40, swAng: -0.5, lean: 0.2 }, 'i'],
  [48, { hrx: 30, hry: -66, swAng: -1.5 }, 'i'],
  [48.6, { hrx: 42, hry: -34, swAng: -0.1, lean: 0.22 }, 'i'],
  [49.8, { ...STANCE, x: 170 }, 'o'],
  [50.6, { hrx: -8, hry: -14, swAng: 0.2, swFs: -1, crouch: 28, lean: 0.22, x: 160 }],
  [51.6, { hrx: 44, hry: -16, swFs: 1, swAng: 0.2, lean: 0.35, fax: 40, x: 150 }, 'i'],
  [52.8, { hrx: 24, hry: -72, swAng: -0.22, crouch: 22, lean: 0.02, fax: 26 }, 'i'],
  [54.2, { ...STANCE, x: 190 }, 'o'],
  [56.5, { z: -44, x: 180, walk: 0.6 }],
  [58.5, { z: 0, x: 200, walk: 0 }],
  [60, {}],
  [61.4, { hrx: 14, hry: -92, swAng: -2.5, crouch: 6, lean: -0.02 }],
  [63.2, { x: 165, hrx: 24, hry: -86, swAng: -1.9, lean: 0.15, crouch: 12, fax: 34 }, 'i'],
  [66, { lean: 0.25, crouch: 24, headPitch: 0.25, hrx: 26, hry: -50, swAng: -0.5 }],
  [72, {}],
  [72.2, { vis: 0 }],
], BASE_POSE);

// ── camera: x,y = framing target (2D convention, y up negative), z = zoom ────
const CAM = build([
  [0, { x: -520, y: -110, z: 1.05 }],
  [5, { x: -440, y: -105, z: 0.95 }],
  [12, { x: -220, y: -110, z: 0.82 }],
  [17, { x: 10, y: -105, z: 1.0 }],
  [19.6, { x: 42, y: -160, z: 2.3 }],
  [21, { x: 46, y: -95, z: 1.6 }],
  [23, { x: 130, y: -150, z: 0.66 }],
  [25.5, { x: 150, y: -175, z: 0.62 }],
  [28, { x: 100, y: -130, z: 0.9 }],
  [29.8, { x: 95, y: -140, z: 1.65 }],
  [32.5, { x: 95, y: -130, z: 1.45 }, 'l'],
  [34, { x: 95, y: -106, z: 0.98 }, 'o'],
  [49.8, { x: 100, y: -104, z: 0.9 }],
  [51.6, { x: 100, y: -125, z: 0.82 }],
  [52.8, { x: 105, y: -125, z: 1.45 }],
  [54.2, { x: 100, y: -104, z: 0.9 }, 'o'],
  [58.5, { x: 105, y: -104, z: 0.86 }],
  [60, { x: 90, y: -104, z: 1.0 }],
  [62.6, { x: 120, y: -108, z: 1.0 }],
  [63.2, { x: 190, y: -108, z: 0.78 }, 'o'],
  [65, { x: 165, y: -130, z: 1.35 }],
  [68, { x: 185, y: -115, z: 1.05 }],
  [71.6, { x: 260, y: -104, z: 1.05 }],
  [75.6, { x: 300, y: -92, z: 1.55 }],
  [79, { x: 300, y: -100, z: 1.2 }],
  [88, { x: 480, y: -120, z: 0.82 }],
  [94, { x: 520, y: -230, z: 0.6 }],
  [100, { x: 520, y: -260, z: 0.55 }],
], {});

// ── fx channels: [beat, value, ease] ─────────────────────────────────────────
const FX = {
  heroAsm: [[0.2, 0], [5, 1]],
  envReveal: [[1.5, 0], [7, 1]],
  enemyAsm: [[22.8, 0], [24.8, 1]],
  enemyDis: [[66.2, 0], [71.6, 1, 'l']],
  rain: [[0, 0.3], [18, 0.4], [24, 0.65], [30, 1], [64, 1], [72, 0.55], [100, 0.4]],
  wind: [[0, 0.3], [8, 0.55], [12, 0.8], [17, 0.35], [23, 1], [25, 0.6], [55, 0.6], [57, 0.9], [59, 0.5], [63.2, 1], [66, 0.8], [74, 0.3]],
  fog: [[0, 0.6], [30, 0.45], [74, 0.7], [100, 0.55]],
  moonRed: [[60, 0], [63.2, 1], [72, 0.6], [80, 0.12]],
  bars: [[21, 0], [24, 1], [72, 1], [76, 0]],
  title: [[84, 0], [86.5, 1], [91.5, 1], [92.6, 0]],
  credit: [[93, 0], [95.5, 1]],
  cut: [[63.5, 0], [64.1, 1], [66.4, 1], [68, 0]],
  speed: [[62.6, 0], [63, 1], [63.6, 1], [64.4, 0]],
  swirl: [[8, 0], [10.5, 1], [14.5, 1], [17, 0]],
  battle: [[29, 0], [30, 1], [66, 1], [70, 0]],
  az: [[0, 0.05], [8, 0.25], [17, 0.12], [19.6, 0.15], [21, 0.4], [23, -0.3], [25.5, -0.25], [28, 0.2], [29.8, 0.45], [32.5, 0.6], [34, 0.15], [42, 0.3], [49.8, 0.12], [51.6, -0.15], [52.8, 0.4], [54.2, 0.15], [56.5, 0.9], [58.5, 0.2], [62.6, 0.12], [63.2, -0.25], [65, 0.55], [71.6, 0.3], [75.6, 0.6], [79, 0.2], [88, -0.2], [100, 0.05]],
  el: [[0, 0.07], [12, 0.14], [17, 0.06], [19.6, 0.0], [21, 0.1], [23, 0.22], [25.5, 0.3], [29.8, 0.04], [34, 0.18], [49.8, 0.16], [51.6, 0.05], [54.2, 0.2], [56.5, 0.3], [60, 0.14], [63.2, 0.1], [65, 0.02], [72, 0.12], [88, 0.18], [100, 0.06]],
};
const FXK = Object.fromEntries(
  Object.entries(FX).map(([k, arr]) => [k, build(arr.map(([b, v, e]) => [b, { v }, e]), { v: 0 })])
);

// events: sounds + impacts (impact = visual power)
export const EVENTS = [
  { b: 0.5, s: 'drone' },
  { b: 9, s: 'gust' },
  { b: 19.6, s: 'eyes' },
  { b: 21, s: 'grip' },
  { b: 22.9, s: 'thunder', lightning: 1 },
  { b: 24.6, s: 'click' },
  { b: 25, s: 'unsheath' },
  { b: 27.6, s: 'swish' },
  { b: 30, s: 'clash', impact: 1.0 },
  { b: 36.2, s: 'clash', impact: 0.7 },
  { b: 38.4, s: 'swish' },
  { b: 40.9, s: 'swish' },
  { b: 43.2, s: 'clash', impact: 0.75 },
  { b: 45.7, s: 'clash', impact: 0.7 },
  { b: 47.4, s: 'clash', impact: 0.45 },
  { b: 48, s: 'clash', impact: 0.45 },
  { b: 48.6, s: 'clash', impact: 0.5 },
  { b: 51.3, s: 'swish' },
  { b: 52.8, s: 'clash', impact: 0.9 },
  { b: 56, s: 'gust' },
  { b: 63.1, s: 'slash', impact: 1.25, finish: true },
  { b: 64.2, s: 'cut' },
  { b: 66.4, s: 'dissolve' },
  { b: 73.4, s: 'swish' },
  { b: 77.8, s: 'click' },
  { b: 86, s: 'gong' },
  { b: 94, s: 'taiko' },
];

export const BIGTEXT = [];

export const posesAt = (beat) => ({ hero: sampleKeys(HERO, beat), enemy: sampleKeys(ENEMY, beat) });
export const poseAt = (who, beat) => sampleKeys(who === 'hero' ? HERO : ENEMY, beat);

export function evaluate(beat) {
  const fx = {};
  for (const k in FXK) fx[k] = sampleKeys(FXK[k], beat).v;
  return { hero: sampleKeys(HERO, beat), enemy: sampleKeys(ENEMY, beat), cam: sampleKeys(CAM, beat), fx };
}
