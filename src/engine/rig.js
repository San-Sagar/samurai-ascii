// ─────────────────────────────────────────────────────────────────────────────
// Samurai rig: a skeleton (FK torso + two-bone IK limbs) solved in the body's
// side plane. Samurai3D lifts it into 3D and dresses it in glyph-textured
// armour, so proportions stay identical in every pose.
// ─────────────────────────────────────────────────────────────────────────────
import { clamp, lerp, lerpAngle } from './util.js';

export const LEN = { thigh: 44, shin: 44, torso: 60, up: 30, fore: 28, blade: 80, handle: 22, hip: 84 };

export const BASE_POSE = {
  x: 0, crouch: 2, lean: 0.02, headYaw: 0, headPitch: 0, eyes: 1,
  hrx: -3, hry: -6, hlx: 14, hly: -4,
  fax: 10, fay: 0, fbx: -10, fby: 0,
  onHilt: 0, drawn: 0, free: 0, swAng: -0.5, swFs: 1, twoHand: 0,
  sayaAng: 2.75, sayaPull: 0, walk: 0, vis: 1, air: 0, z: 0,
};

const rot = (x, y, a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
};

// two-bone IK; picks the elbow/knee candidate with the highest score
function ik(sx, sy, tx, ty, a, b, score) {
  const dx = tx - sx, dy = ty - sy;
  const d = clamp(Math.hypot(dx, dy), Math.abs(a - b) + 0.5, a + b - 0.3);
  const ang = Math.atan2(dy, dx);
  const A = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const e1 = [sx + Math.cos(ang + A) * a, sy + Math.sin(ang + A) * a];
  const e2 = [sx + Math.cos(ang - A) * a, sy + Math.sin(ang - A) * a];
  const e = score(e1) >= score(e2) ? e1 : e2;
  return { e, h: [sx + Math.cos(ang) * d, sy + Math.sin(ang) * d] };
}
const elbowScore = (p) => p[1] + p[0] * 0.25;
const kneeScore = (p) => p[0];

export function computeRig(p, time = 0) {
  const w = p.walk || 0;
  const phase = (p.x / 36) * Math.PI;
  const bob = w * Math.abs(Math.sin(phase)) * 2.5;
  const groundY = LEN.hip - p.crouch + bob; // ground, in pelvis-local coords (y down)
  const lean = p.lean + Math.sin(time * 0.7) * 0.008;
  const br = Math.sin(time * 1.6);
  const R = (x, y) => rot(x, y, lean);

  const N = R(0, -LEN.torso + br * 0.3);
  const SR = R(-11, -52 - br * 0.6);
  const SL = R(9, -51 - br * 0.6);
  const pitch = p.headPitch;
  const Hc = R(2 + pitch * 8, -77 + pitch * 4);

  // legs + procedural walk cycle
  const sA = Math.sin(phase) * 15 * w;
  const lA = -Math.max(0, Math.cos(phase)) * 7 * w;
  const lB = -Math.max(0, -Math.cos(phase)) * 7 * w;
  const hipA = [7, 2], hipB = [-8, 1];
  const legA = ik(hipA[0], hipA[1], p.fax + sA, groundY + p.fay + lA, LEN.thigh, LEN.shin, kneeScore);
  const legB = ik(hipB[0], hipB[1], p.fbx - sA, groundY + p.fby + lB, LEN.thigh, LEN.shin, kneeScore);

  // saya (scabbard) on the near hip
  const M = R(13 - p.sayaPull, -3);
  const sAng = p.sayaAng + lean * 0.6;
  const sd = [Math.cos(sAng), Math.sin(sAng)];

  // sword arm
  const hiltOff = 5 + p.drawn * 76;
  const k = p.onHilt * (1 - p.free);
  const swing = Math.sin(phase) * 11 * w * (1 - p.onHilt) * (1 - p.free);
  const tx = lerp(p.hrx + swing, M[0] - sd[0] * hiltOff, k);
  const ty = lerp(p.hry, M[1] - sd[1] * hiltOff, k);
  const armR = ik(SR[0], SR[1], tx, ty, LEN.up, LEN.fore, elbowScore);
  const HR = armR.h;

  // sword: saya-bound frame
  let tsS, dS, visS;
  const attached = p.onHilt > 0.97 || p.free > 0.001;
  if (attached) {
    const dx = M[0] - HR[0], dy = M[1] - HR[1];
    const dl = Math.hypot(dx, dy);
    dS = dl > 3 ? [dx / dl, dy / dl] : sd;
    tsS = [HR[0] + dS[0] * 4, HR[1] + dS[1] * 4];
    visS = clamp(dl - 4, 0, LEN.blade);
  } else {
    tsS = [M[0] - sd[0], M[1] - sd[1]];
    dS = sd;
    visS = 0;
  }
  // blend into free (hand-held) frame
  const f = p.free;
  const ang = lerpAngle(Math.atan2(dS[1], dS[0]), p.swAng, f);
  const dir = [Math.cos(ang), Math.sin(ang)];
  const ts = [lerp(tsS[0], HR[0] + dir[0] * 4, f), lerp(tsS[1], HR[1] + dir[1] * 4, f)];
  const vis = lerp(visS, LEN.blade, f);
  let fs = lerp(1, p.swFs, f);
  if (Math.abs(fs) < 0.12) fs = fs < 0 ? -0.12 : 0.12;
  const tip = [ts[0] + dir[0] * vis * fs, ts[1] + dir[1] * vis * fs];
  const pommel = [ts[0] - dir[0] * LEN.handle * fs, ts[1] - dir[1] * LEN.handle * fs];

  // off hand
  const lt = p.twoHand * f;
  const gl = [ts[0] - dir[0] * 15 * fs, ts[1] - dir[1] * 15 * fs];
  const armL = ik(SL[0], SL[1], lerp(p.hlx, gl[0], lt), lerp(p.hly, gl[1], lt), LEN.up, LEN.fore, elbowScore);

  return {
    p, groundY, lean, br, N, SR, SL, Hc, headRot: lean * 0.4 + pitch * 0.5,
    hipA, hipB, KA: legA.e, FA: legA.h, KB: legB.e, FB: legB.h,
    ER: armR.e, HR, EL: armL.e, HL: armL.h,
    M, sd, ts, dir, vis, fs, tip, pommel, look: [0, 0],
  };
}

export const toWorld = (rig, facing, pt) => [rig.p.x + facing * pt[0], -rig.groundY + pt[1]];
