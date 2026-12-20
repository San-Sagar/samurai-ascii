// ─────────────────────────────────────────────────────────────────────────────
// 3D samurai: the side-plane rig (rig.js) is lifted into 3D and dressed in
// primitive armour pieces, every one wrapped in the glyph surface shader.
// Local space: +X = forward, +Y = up, +Z = the character's near (left) side.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { glyphMaterial } from './shaders.js';
import { lerp, hash } from '../engine/util.js';

const UP = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
const DS = THREE.DoubleSide;
export const SAYA_Z = 24;

export const HERO = {
  armor: [0.95, 0.96, 0.99], armorB: 1.3, cloth: [0.78, 0.8, 0.86], clothB: 0.8, dark: [0.62, 0.63, 0.68],
  gold: [1, 0.76, 0.32], skin: [0.72, 0.7, 0.68], mask: [0.85, 0.86, 0.9], eye: [1, 1, 1],
  accentRows: 0, accent: [1, 1, 1], ribbon: [1, 1, 1], oni: false,
};
export const ENEMY = {
  armor: [0.55, 0.55, 0.6], armorB: 1.15, cloth: [0.4, 0.4, 0.46], clothB: 0.6, dark: [0.42, 0.42, 0.48],
  gold: [0.9, 0.86, 0.78], skin: [0.95, 0.16, 0.13], mask: [0.95, 0.16, 0.13], eye: [1, 0.3, 0.25],
  accentRows: 3, accent: [1, 0.1, 0.1], ribbon: [0.5, 0.5, 0.56], oni: true,
};

export function zLayout(p) {
  const grip = p.onHilt * (1 - p.free);
  const hrz = lerp(lerp(-14, SAYA_Z, grip), 6, p.free);
  const hlz = lerp(SAYA_Z - 2, hrz + 1.5, p.twoHand * p.free);
  const swz = p.onHilt > 0.97 || p.free > 0.001 ? hrz : SAYA_Z;
  return { hrz, hlz, swz };
}

// blade (tsuba → tip) in world space, also used for trails and clash points
export function blade3(rig, facing) {
  const { swz } = zLayout(rig.p);
  const g = rig.groundY, fs = rig.fs;
  const dx = rig.dir[0] * fs, dy = -rig.dir[1] * fs, dz = Math.sqrt(Math.max(0, 1 - fs * fs));
  const lx = rig.ts[0], ly = g - rig.ts[1], lz = swz, L = rig.vis;
  return {
    ts: new THREE.Vector3(rig.p.x + facing * lx, ly + rig.p.air, facing * lz + rig.p.z),
    tip: new THREE.Vector3(rig.p.x + facing * (lx + dx * L), ly + dy * L + rig.p.air, facing * (lz + dz * L) + rig.p.z),
  };
}

function seg(mesh, a, b, rx = 1, rz = 1) {
  _d.subVectors(b, a);
  const len = Math.max(0.01, _d.length());
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, _d.multiplyScalar(1 / len));
  mesh.scale.set(rx, len, rz);
}

function strip(n) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((n + 1) * 2 * 3);
  const uv = new Float32Array((n + 1) * 2 * 2);
  const idx = [];
  for (let i = 0; i <= n; i++) {
    uv.set([0, 1 - i / n, 1, 1 - i / n], i * 4);
    if (i < n) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export class Samurai3D {
  constructor(shared, S) {
    this.S = S;
    this.root = new THREE.Group();
    this.meshes = [];
    this.reveal = { value: 1.01 };
    this.dis = { value: 0 };
    this.disX = { value: 0 };
    this.cut = { on: { value: 0 }, p: { value: new THREE.Vector3() }, n: { value: new THREE.Vector3(0, 1, 0) }, off: { value: new THREE.Vector3() } };
    const mat = (o) => glyphMaterial(shared, { reveal: this.reveal, dis: this.dis, disX: this.disX, cut: this.cut, ...o });
    const add = (geo, m, parent = this.root) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.frustumCulled = false;
      parent.add(mesh);
      this.meshes.push(mesh);
      return mesh;
    };
    const A = { tint: S.armor, bright: S.armorB, emis: S.oni ? 0.02 : 0.1, accent: S.accent, accentRows: S.accentRows };
    const C = { tint: S.cloth, bright: S.clothB };

    // torso (dō) + belt
    this.torso = add(new THREE.CylinderGeometry(1, 0.8, 1, 22, 1), mat({ ...A, rep: [48, 13] }));
    this.obi = add(new THREE.CylinderGeometry(1, 1, 1, 22, 1), mat({ tint: S.dark, bright: 0.75, rep: [44, 2] }));
    // kusazuri (tassets)
    this.hip = new THREE.Group();
    this.root.add(this.hip);
    for (let i = 0; i < 6; i++) {
      const t0 = i * (Math.PI / 3) + 0.03;
      const m = add(new THREE.CylinderGeometry(1, 1.32, 1, 4, 1, true, t0, Math.PI / 3 - 0.06), mat({ ...A, rep: [8, 5], side: DS }), this.hip);
      m.scale.set(18.5, 28, 23.5);
      m.position.y = -15;
    }
    // hakama legs
    this.legs = [0, 1].map(() => ({
      thigh: add(new THREE.CylinderGeometry(10.5, 12.5, 1, 14), mat({ ...C, rep: [26, 9] })),
      knee: add(new THREE.SphereGeometry(12.6, 14, 8), mat({ ...C, rep: [26, 8] })),
      shin: add(new THREE.CylinderGeometry(12.6, 17.5, 1, 16, 1, true), mat({ ...C, rep: [32, 10], side: DS })),
      foot: add(new THREE.BoxGeometry(17, 5, 9), mat({ tint: S.dark, bright: 0.7, rep: [5, 2] })),
    }));
    for (const leg of this.legs) {
      leg.sune = add(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true, Math.PI / 2 - 1.1, 2.2), mat({ ...A, rep: [8, 6], side: DS }));
    }
    this.knot = add(new THREE.TorusKnotGeometry(3.2, 1.1, 40, 6, 2, 3), mat({ tint: S.oni ? S.accent : S.gold, bright: 1, rep: [20, 2] }));
    this.cord = add(new THREE.TorusGeometry(15, 0.9, 6, 30, Math.PI), mat({ tint: S.oni ? S.accent : S.gold, bright: 0.95, rep: [30, 1] }));
    // arms + sode (shoulder plates). [0] = sword arm (far side), [1] = near arm
    this.arms = [0, 1].map((i) => {
      const a = {
        up: add(new THREE.CylinderGeometry(7.4, 6.4, 1, 12), mat({ ...C, bright: S.clothB * 1.2, rep: [16, 7] })),
        elbow: add(new THREE.SphereGeometry(6.3, 10, 8), mat({ ...A, rep: [12, 5] })),
        fore: add(new THREE.CylinderGeometry(6, 4.8, 1, 12), mat({ ...A, rep: [14, 7] })),
        hand: add(new THREE.SphereGeometry(5.2, 10, 8), mat({ tint: S.dark, bright: 0.9, rep: [10, 5] })),
        sodeG: new THREE.Group(),
      };
      this.root.add(a.sodeG);
      const t0 = i === 0 ? Math.PI - 0.85 : -0.85;
      a.sode = add(new THREE.CylinderGeometry(1, 1.14, 1, 6, 1, true, t0, 1.7), mat({ ...A, rep: [10, 7], side: DS }), a.sodeG);
      a.sode.scale.set(15, 28, 15);
      a.sode.position.y = -13;
      return a;
    });

    // head
    const H = (this.head = new THREE.Group());
    H.rotation.order = 'YZX';
    H.scale.setScalar(1.3);
    this.root.add(H);
    const face = add(new THREE.SphereGeometry(9.5, 18, 12), mat({ tint: S.skin, bright: S.oni ? 0.95 : 0.72, rep: [22, 10] }), H);
    face.position.set(2, -1, 0);
    if (!S.oni) {
      const menpo = add(new THREE.SphereGeometry(10.3, 16, 8, Math.PI - 1.15, 2.3, Math.PI / 2 + 0.05, 1.0), mat({ tint: S.mask, bright: 0.9, rep: [16, 4], side: DS }), H);
      menpo.position.set(2, -1, 0);
      const nose = add(new THREE.ConeGeometry(1.6, 4.4, 6), mat({ tint: S.mask, bright: 1.1, rep: [4, 2] }), H);
      nose.position.set(12.4, -1.2, 0);
      nose.rotation.z = -Math.PI / 2 - 0.4;
      for (const s of [-1, 1]) {
        const mus = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(12.2, -3.6, 0), new THREE.Vector3(11.8, -4.2, s * 3), new THREE.Vector3(10.4, -6.4, s * 5.8)]), 8, 0.6, 5), mat({ tint: [1, 1, 1], bright: 1.2, emis: 0.2, rep: [8, 1] }), H);
        mus.userData.k = s;
      }
    } else {
      for (const s of [-1, 0, 1]) {
        const f = add(new THREE.ConeGeometry(0.9, 3.4, 6), mat({ tint: [1, 1, 1], bright: 1.2, rep: [3, 2] }), H);
        f.position.set(11, -5.5, s * 2.4);
        f.rotation.x = Math.PI;
      }
    }
    this.eyes = [-1, 1].map((s) => {
      const e = add(new THREE.BoxGeometry(1.4, 1.2, 3.6), mat({ tint: S.eye, bright: 0, emis: 1.5, amb: 0, rep: [1, 1], flick: 0 }), H);
      e.position.set(12.1, 1.3, s * 3.8);
      const brow = add(new THREE.BoxGeometry(1.2, 1, 5), mat({ tint: S.oni ? S.eye : S.armor, bright: 1, emis: 0.3, rep: [2, 1] }), H);
      brow.position.set(12.0, 3.7, s * 4.0);
      brow.rotation.x = s * 0.45;
      return e;
    });
    const bowl = add(new THREE.SphereGeometry(16.5, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat({ ...A, rep: [42, 7] }), H);
    bowl.position.y = 1.5;
    const top = add(new THREE.SphereGeometry(2.2, 8, 6), mat({ tint: S.gold, bright: 1.2, emis: 0.3, rep: [4, 2] }), H);
    top.position.y = 18;
    const visor = add(new THREE.CylinderGeometry(17.8, 19.5, 3, 22, 1, true, Math.PI / 2 - 1.45, 2.9), mat({ ...A, bright: 1.15, rep: [26, 1], side: DS }), H);
    visor.position.y = 1.4;
    for (let i = 0; i < 3; i++) {
      const r = 16 + i * 3.6;
      const t = add(new THREE.CylinderGeometry(r, r + 3.4, 5.4, 26, 1, true, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9), mat({ ...A, rep: [44 + i * 6, 2], side: DS }), H);
      t.position.y = -2 - i * 4.7;
    }
    for (const s of [-1, 1]) {
      const fk = add(new THREE.BoxGeometry(2, 7.5, 7), mat({ ...A, bright: 1.1, rep: [3, 3] }), H);
      fk.position.set(12.5, -1, s * 16.5);
      fk.rotation.y = s * 0.55;
    }
    const horn = (pts, r, o) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 20, r, 6), mat(o), H);
    if (!S.oni) {
      for (const s of [-1, 1]) horn([[15, 3, 0], [19, 12, s * 4], [22, 26, s * 13], [21, 39, s * 21]], 1.5, { tint: S.gold, bright: 1.1, emis: 0.3, rep: [18, 2] });
      const disc = add(new THREE.CylinderGeometry(3.8, 3.8, 1.2, 18), mat({ tint: S.gold, bright: 1.2, emis: 0.35, rep: [8, 1] }), H);
      disc.position.set(16.8, 3, 0);
      disc.rotation.z = Math.PI / 2;
    } else {
      for (const s of [-1, 1]) horn([[0, 10, s * 13], [-1, 22, s * 24], [-5, 35, s * 28], [-11, 45, s * 23]], 2.3, { tint: S.gold, bright: 1.05, rep: [22, 3] });
    }

    // katana
    this.katana = new THREE.Group();
    this.root.add(this.katana);
    const bg = new THREE.BoxGeometry(2.7, 1, 0.7);
    bg.translate(0, 0.5, 0);
    this.blade = add(bg, mat({ tint: [1, 1, 1], bright: 1.15, emis: 0.45, rep: [1, 26], flick: 0.06 }), this.katana);
    const hg = new THREE.CylinderGeometry(2.3, 2.3, 22, 8);
    hg.translate(0, -11, 0);
    add(hg, mat({ tint: S.dark, bright: 0.9, rep: [6, 9], accent: [1, 1, 1], accentRows: 2 }), this.katana);
    add(new THREE.CylinderGeometry(5.6, 5.6, 1.4, 18), mat({ tint: S.gold, bright: 1, rep: [12, 1] }), this.katana);
    const pom = add(new THREE.SphereGeometry(2.6, 8, 6), mat({ tint: S.gold, bright: 1, rep: [4, 2] }), this.katana);
    pom.position.y = -22;
    // saya
    const sg = new THREE.CylinderGeometry(3, 2.3, 82, 8);
    sg.translate(0, 41, 0);
    this.saya = add(sg, mat({ tint: S.dark, bright: 0.75, rep: [6, 22] }));

    // ribbon (hero) / cape (rival)
    this.nStrip = S.oni ? 10 : 12;
    this.tails = (S.oni ? [0] : [0, 1]).map(() => add(strip(this.nStrip), mat({ tint: S.ribbon, bright: S.oni ? 0.7 : 1.05, rep: [S.oni ? 14 : 2, S.oni ? 16 : 20], side: DS })));
    this.tails.forEach((m) => (m.userData.noSample = true));

    // contact shadow
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(34, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false }));
    this.shadow.renderOrder = 1;
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.scale.set(1.25, 0.8, 1);
    this.root.add(this.shadow);

    // surface samples for assembly / dissolve particles (≈ one per glyph cell)
    this.samples = [];
    for (const m of this.meshes) {
      if (m.userData.noSample) continue;
      const rep = m.material.uniforms.uRep.value;
      const n = Math.min(160, Math.round(rep.x * rep.y * 0.32));
      if (n < 1) continue;
      const sampler = new MeshSurfaceSampler(m).build();
      for (let k = 0; k < n; k++) {
        const v = new THREE.Vector3();
        sampler.sample(v);
        this.samples.push({ m, v, h1: hash(this.samples.length * 1.37 + (S.oni ? 50 : 0)), h2: hash(this.samples.length * 2.91 + 7), h3: hash(this.samples.length * 0.53 + 3) });
      }
    }
    this._w = new THREE.Vector3();
  }

  sampleWorld(i, out) {
    const s = this.samples[i];
    return out.copy(s.v).applyMatrix4(s.m.matrixWorld);
  }

  update(rig, facing, time, wind) {
    const p = rig.p, g = rig.groundY, S = this.S;
    this.root.visible = p.vis > 0.01;
    if (!this.root.visible) return;
    this.root.position.set(p.x, p.air, p.z);
    this.root.rotation.y = facing > 0 ? 0 : Math.PI;
    const { hrz, hlz, swz } = zLayout(p);
    const V = (pt, z) => new THREE.Vector3(pt[0], g - pt[1], z);

    const neck = V(rig.N, 0);
    seg(this.torso, V([0, 4], 0), neck, 17.5, 22.5);
    seg(this.obi, V([0, -1], 0), V([0, -8], 0), 19, 24);
    this.hip.position.copy(V([0, -2], 0));
    this.hip.rotation.z = -rig.lean * 0.5;

    const L = [[rig.hipA, rig.KA, rig.FA, 9], [rig.hipB, rig.KB, rig.FB, -9]];
    L.forEach(([hp, kn, ft, z], i) => {
      const leg = this.legs[i];
      const K = V(kn, z * 1.1), F = V(ft, z * 1.25);
      seg(leg.thigh, V(hp, z), K);
      leg.knee.position.copy(K);
      seg(leg.shin, K, F.clone().add(new THREE.Vector3(0, -1, 0)));
      leg.foot.position.copy(F).add(new THREE.Vector3(4, 2, 0));
    });

    L.forEach(([hp, kn, ft, z], i) => {
      const K = V(kn, z * 1.1), F = V(ft, z * 1.25);
      const sn = this.legs[i].sune;
      seg(sn, K.clone().lerp(F, 0.15), K.clone().lerp(F, 0.78), 13.5, 13.5);
    });
    const back = V(rig.N, 0).lerp(V([0, 0], 0), 0.35).add(new THREE.Vector3(-19, 0, 0));
    this.knot.position.copy(back);
    this.cord.position.copy(V(rig.N, 0)).add(new THREE.Vector3(0, -12, 0));
    this.cord.rotation.set(Math.PI / 2, 0, -rig.lean);
    this.shadow.position.set(0, 0.8 - p.air, 0);
    const shs = Math.max(0.35, 1 - p.air / 260);
    this.shadow.scale.set(1.25 * shs, 0.8 * shs, 1);
    this.shadow.material.opacity = 0.62 * shs;
        const sh = [rig.SR, rig.SL], el = [rig.ER, rig.EL], hd = [rig.HR, rig.HL];
    const sz = [-19, 19], hz = [hrz, hlz];
    this.arms.forEach((a, i) => {
      const Sh = V(sh[i], sz[i]);
      const E = V(el[i], lerp(sz[i], hz[i], 0.45) + Math.sign(sz[i]) * 5);
      const Hd = V(hd[i], hz[i]);
      seg(a.up, Sh, E);
      a.elbow.position.copy(E);
      seg(a.fore, E, Hd);
      a.hand.position.copy(Hd);
      a.sodeG.position.set(Sh.x, Sh.y + 3, sz[i] * 0.62);
      const ang = Math.atan2(E.x - Sh.x, -(E.y - Sh.y));
      a.sodeG.rotation.z = ang * 0.5;
    });

    this.head.position.copy(V(rig.Hc, 0)).add(new THREE.Vector3(0, 2, 0));
    this.head.rotation.set(0, -(1 - p.headYaw) * Math.PI * 0.5, -rig.headRot);
    const blink = p.eyes > 0.5 ? 1 : 0.15;
    this.eyes.forEach((e) => (e.scale.y = blink));

    // katana
    const fs = rig.fs;
    const d3 = new THREE.Vector3(rig.dir[0] * fs, -rig.dir[1] * fs, Math.sqrt(Math.max(0, 1 - fs * fs))).normalize();
    this.katana.position.copy(V(rig.ts, swz));
    this.katana.quaternion.setFromUnitVectors(UP, d3);
    this.blade.scale.y = Math.max(0.01, rig.vis);
    this.blade.visible = rig.vis > 0.5;
    // saya
    this.saya.position.copy(V(rig.M, SAYA_Z));
    this.saya.quaternion.setFromUnitVectors(UP, new THREE.Vector3(rig.sd[0], -rig.sd[1], 0).normalize());

    // cloth strips
    this.head.updateMatrix();
    if (!S.oni) {
      this.tails.forEach((m, t) => {
        const base = new THREE.Vector3(-15, 3 - t * 2.5, t ? -3 : 3).applyMatrix4(this.head.matrix);
        const pos = m.geometry.attributes.position;
        let x = base.x, y = base.y, z = base.z;
        let ang = Math.PI + 1.05 - wind * 0.85 + t * 0.12;
        for (let i = 0; i <= this.nStrip; i++) {
          const w = (2.6 - i * 0.14) * (t ? 0.8 : 1);
          ang += Math.sin(time * (3.1 + t) - i * 0.55 + t) * 0.11 * (0.4 + wind) + (i > 6 ? 0.025 : 0);
          const nx = -Math.sin(ang), ny = Math.cos(ang);
          const zz = z + Math.sin(time * 2.3 - i * 0.6 + t * 2) * i * 0.9 * (0.3 + wind);
          pos.setXYZ(i * 2, x + nx * w, y + ny * w, zz);
          pos.setXYZ(i * 2 + 1, x - nx * w, y - ny * w, zz);
          x += Math.cos(ang) * 6;
          y += Math.sin(ang) * 6;
        }
        pos.needsUpdate = true;
        m.geometry.computeVertexNormals();
      });
    } else {
      const m = this.tails[0];
      const pos = m.geometry.attributes.position;
      const top = V(rig.N, 0);
      const n = this.nStrip;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const sway = Math.sin(time * 2.6 - t * 4) * (2 + wind * 6) * t;
        const x = top.x - 14 - t * 16 - wind * 22 * t + sway;
        const y = lerp(top.y + 2, 26, t) + (i === n ? Math.sin(time * 3) * 2 : 0);
        const wdt = lerp(18, 26, t);
        pos.setXYZ(i * 2, x, y, -wdt + Math.sin(time * 3 + t * 5) * 2);
        pos.setXYZ(i * 2 + 1, x, y, wdt + Math.sin(time * 2.7 + t * 6) * 2);
      }
      pos.needsUpdate = true;
      m.geometry.computeVertexNormals();
    }
    this.root.updateMatrixWorld(true);
  }
}
