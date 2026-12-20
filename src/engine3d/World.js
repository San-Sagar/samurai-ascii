// ─────────────────────────────────────────────────────────────────────────────
// The world: glyph-textured moon, mountains, pagoda, torii, lanterns and
// bamboo; thin-stroke grass and rain; and a pond whose reflection is re-drawn
// as a coarse screen-grid ASCII image.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glyphMaterial, GlyphPoints, gridFrag } from './shaders.js';
import { hash, noise1, lerp } from '../engine/util.js';

export const POND = { x: 150, z: 165, rx: 360, rz: 118 };

// terrain height: a flat valley floor for the road and the duel, rising into
// rolling hills all around
export function terrainH(x, z) {
  const dx = Math.max(0, Math.abs(x - 50) - 1250), dz = Math.max(0, z < 0 ? -z - 820 : z - 700);
  const d = Math.hypot(dx, dz);
  const rise = Math.min(1, d / 700);
  const n = noise1(x * 0.0021 + 7) * 0.6 + noise1(z * 0.0027 + 3) * 0.4 + noise1((x + z) * 0.006) * 0.25;
  return d <= 0 ? -3 : -3 + rise * rise * (140 + n * 320) + Math.sin(d * 0.004) * 30 * rise;
}

const WaterShader = {
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    uAtlas: { value: null }, uCount: { value: 1 }, uCell: { value: 10 }, uTime: { value: 0 }, uRain: { value: 0 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
    void main() { vUv = textureMatrix * vec4(position, 1.0); vW = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: gridFrag(
    /* glsl */ `uniform sampler2D tDiffuse; uniform float uRain; uniform vec3 color; varying vec4 vUv; varying vec3 vW;`,
    /* glsl */ `
    vec2 uv = vUv.xy / vUv.w;
    vec2 uvc = uv + dFdx(uv) * dc.x + dFdy(uv) * dc.y;
    uvc.x += sin(vW.x * 0.05 + uTime * 1.3) * 0.003 + sin(vW.z * 0.12 - uTime * 2.2) * 0.004 * (1.0 + uRain * 2.0);
    vec3 s = texture2D(tDiffuse, uvc).rgb;
    float L = max(s.r, max(s.g, s.b));
    float Lg = pow(clamp(L * 1.7, 0.0, 1.0), 0.8);
    float m = glyphCell(Lg, f, c);
    vec3 hue = s / max(L, 0.02);
    vec3 col = mix(vec3(0.55, 0.62, 0.74), hue, 0.55) * Lg * m * 0.9;
    float drop = step(0.996 - uRain * 0.012, h21(c + floor(uTime * 6.0)));
    col += vec3(0.45, 0.5, 0.58) * drop * (0.4 + m);
    col += vec3(0.008, 0.01, 0.016);
    gl_FragColor = vec4(col, 1.0);`
  ),
};

const grassVert = /* glsl */ `
attribute float aTip; attribute float aPh;
uniform float uTime; uniform float uWind; uniform float uShock; uniform vec3 uF1; uniform vec3 uF2; uniform vec3 uM;
varying float vT; varying float vD; varying float vPh;
vec3 push(vec3 p, vec3 F, float r) { vec2 d = p.xz - F.xz; float l = length(d); if (l < r) p.xz += d / max(l, 1.0) * (r - l) * 0.7; return p; }
void main() {
  vec3 p = position;
  if (aTip > 0.5) {
    p.x += sin(uTime * 1.7 + aPh) * (1.5 + uWind * 5.0) - uWind * 10.0 + sin(uTime * 23.0 + aPh) * uShock * 5.0;
    p.z += cos(uTime * 1.3 + aPh) * 1.6;
    p = push(p, uF1, 32.0); p = push(p, uF2, 32.0); p = push(p, uM, 26.0);
  }
  vT = aTip; vPh = fract(aPh * 0.37);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const grassFrag = /* glsl */ `
uniform vec3 uCol; uniform float uK; varying float vT; varying float vD; varying float vPh;
void main() { float fade = clamp(1.5 - vD / 2400.0, 0.12, 1.0);
  gl_FragColor = vec4(uCol * mix(0.12, 1.15, vT * vT) * fade * (0.55 + vPh * 0.7) * uK, 1.0); }`;

const rainVert = /* glsl */ `
attribute float aTip; attribute float aPh;
uniform float uTime; uniform float uWind; uniform vec3 uO;
varying float vT;
void main() {
  float sp = 950.0 * (0.8 + fract(aPh) * 0.5);
  float y = mod(position.y - uTime * sp, 900.0);
  vec3 p = vec3(position.x + uO.x + (y - 450.0) * uWind * 0.35, y + aTip * 24.0, position.z + uO.z * 0.5);
  p.x += aTip * uWind * 9.0;
  vT = aTip;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const rainFrag = /* glsl */ `uniform float uRain; varying float vT;
void main() { gl_FragColor = vec4(vec3(0.5, 0.62, 1.0) * uRain * mix(0.12, 0.6, vT), 1.0); }`;

function lines(n, fill) {
  const pos = new Float32Array(n * 6), tip = new Float32Array(n * 2), ph = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const [a, b, p] = fill(i);
    pos.set(a, i * 6);
    pos.set(b, i * 6 + 3);
    tip[i * 2 + 1] = 1;
    ph[i * 2] = ph[i * 2 + 1] = p;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aTip', new THREE.BufferAttribute(tip, 1));
  g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  return g;
}

export class World {
  constructor(scene, shared, atlas) {
    this.shared = shared;
    this.atlas = atlas;
    const G = (o) => glyphMaterial(shared, { flick: 0.004, fade: shared.uWorldFade, ...o, rep: o.rep ? o.rep.map((v) => v * 1.9) : undefined });
    const add = (geo, m, parent = scene) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.userData.bake = true;
      parent.add(mesh);
      return mesh;
    };

    // stars
    this.stars = new GlyphPoints(shared, 500);
    const sg = ['.', '+', '*', "'", '`'].map(atlas.idx);
    this.stars.begin();
    for (let i = 0; i < 500; i++) {
      const a = hash(i) * Math.PI * 1.4 - Math.PI * 0.7, e = 0.08 + hash(i + 0.3) * 0.9;
      const r = 7000;
      const v = 0.25 + hash(i + 0.7) * 0.6;
      this.stars.push(Math.sin(a) * Math.cos(e) * r, Math.sin(e) * r, -Math.cos(a) * Math.cos(e) * r, v, v, v * 1.05, sg[i % 5], 60 + hash(i * 3) * 40);
    }
    this.stars.end();
    scene.add(this.stars.obj);

    // moon + halo
    this.moonMat = G({ tint: [0.96, 0.96, 0.92], bright: 1.05, amb: 0.45, emis: 0.22, rep: [96, 46], haze: 0 });
    this.moon = add(new THREE.SphereGeometry(330, 48, 24), this.moonMat);
    this.moon.userData.bake = false;
    this.moon.position.set(-1250, 1250, -4300);
    this.halo = new GlyphPoints(shared, 600, true);
    this.halo.begin();
    for (let i = 0; i < 600; i++) {
      const a = hash(i * 1.1) * Math.PI * 2, r = 360 + Math.pow(hash(i * 2.2), 2) * 520;
      const v = 0.32 * (1 - (r - 360) / 560);
      this.halo.push(-1250 + Math.cos(a) * r, 1250 + Math.sin(a) * r, -4350, v, v, v, sg[i % 3], 90);
    }
    this.halo.end();
    scene.add(this.halo.obj);

    // mountain curtains
    const ridge = (z, w, base, amp, sc, seed, bright) => {
      const geo = new THREE.PlaneGeometry(w, 1, 220, 1);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        if (p.getY(i) > 0) p.setY(i, base + noise1(x * sc + seed) * amp + noise1(x * sc * 3.3 + seed * 2) * amp * 0.35 + noise1(x * sc * 11 + seed) * amp * 0.07);
        else p.setY(i, -300);
      }
      geo.computeVertexNormals();
      const m = add(geo, G({ tint: [0.42, 0.48, 0.95], bright: bright, amb: 0.55, rep: [w / 8, 110], haze: 0.4 }));
      m.position.z = z;
    };
    ridge(-3000, 11000, 420, 900, 0.0011, 3, 0.24);
    ridge(-1700, 8000, 120, 420, 0.002, 17, 0.2);

    // pagoda
    const stone = { tint: [0.58, 0.62, 1.0], bright: 0.6 };
    const pg = new THREE.Group();
    pg.position.set(-430, 0, -560);
    scene.add(pg);
    let y = 0;
    add(new THREE.BoxGeometry(110, 10, 110), G({ ...stone, rep: [30, 2] }), pg).position.y = 5;
    y = 10;
    this.windows = [];
    for (let k = 0; k < 5; k++) {
      const w = 74 - k * 10, h = 24 - k * 1.5;
      const b = add(new THREE.BoxGeometry(w, h, w), G({ ...stone, bright: 0.45, rep: [w / 4, h / 6] }), pg);
      b.position.y = y + h / 2;
      for (const s of [-1, 1]) {
        const win = add(new THREE.BoxGeometry(4, 6, 1), G({ tint: [1, 0.78, 0.42], bright: 0, emis: 1.2, amb: 0, rep: [1, 1] }), pg);
        win.position.set(s * w * 0.2, y + h * 0.5, w / 2 + 0.6);
        this.windows.push(win);
      }
      y += h;
      const roof = add(new THREE.CylinderGeometry(w * 0.36, w * 0.72 + 22, 12, 4, 1), G({ ...stone, bright: 0.85, rep: [40, 3] }), pg);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = y + 4;
      y += 12;
    }
    add(new THREE.CylinderGeometry(1.6, 1.6, 60, 6), G({ ...stone, rep: [2, 14] }), pg).position.y = y + 30;
    add(new THREE.SphereGeometry(4, 8, 6), G({ tint: [1, 0.8, 0.45], bright: 1, emis: 0.4, rep: [4, 2] }), pg).position.y = y + 62;

    // torii
    const tg = new THREE.Group();
    tg.position.set(640, 0, -430);
    tg.rotation.y = -0.35;
    scene.add(tg);
    for (const s of [-1, 1]) add(new THREE.CylinderGeometry(5.5, 6.5, 130, 10), G({ ...stone, bright: 0.7, rep: [10, 22] }), tg).position.set(s * 48, 65, 0);
    add(new THREE.BoxGeometry(160, 9, 12), G({ ...stone, bright: 0.9, rep: [40, 2] }), tg).position.y = 134;
    add(new THREE.BoxGeometry(120, 6, 7), G({ ...stone, bright: 0.75, rep: [30, 1] }), tg).position.y = 110;

    // stone lanterns
    this.glows = new GlyphPoints(shared, 400, true);
    this.lanterns = [[-160, -70], [520, -90], [-40, -330], [360, -360]];
    for (const [x, z] of this.lanterns) {
      const lg = new THREE.Group();
      lg.position.set(x, 0, z);
      scene.add(lg);
      add(new THREE.BoxGeometry(22, 6, 22), G({ ...stone, rep: [6, 1] }), lg).position.y = 3;
      add(new THREE.CylinderGeometry(3.4, 3.4, 24, 8), G({ ...stone, rep: [4, 5] }), lg).position.y = 18;
      add(new THREE.BoxGeometry(16, 13, 16), G({ ...stone, bright: 0.5, rep: [4, 3] }), lg).position.y = 36;
      const win = add(new THREE.BoxGeometry(8, 7, 16.4), G({ tint: [1, 0.8, 0.45], bright: 0, emis: 1.25, amb: 0, rep: [2, 1] }), lg);
      win.position.y = 36;
      this.windows.push(win);
      const r = add(new THREE.CylinderGeometry(1, 16, 9, 4), G({ ...stone, bright: 0.8, rep: [10, 2] }), lg);
      r.rotation.y = Math.PI / 4;
      r.position.y = 47;
    }

    // bamboo
    this.bamboo = [];
    const bgeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
    bgeo.translate(0, 0.5, 0);
    const bmat = G({ tint: [0.36, 0.9, 0.72], bright: 0.5, rep: [6, 150], flick: 0.006 });
    const groves = [[-1000, -170, -560, -55, 56], [470, 1100, -560, -50, 40], [-220, 470, -780, -420, 22], [-1050, -620, 230, 520, 10], [760, 1150, 240, 520, 10]];
    let bi = 0;
    for (const [x0, x1, z0, z1, n] of groves) {
      for (let i = 0; i < n; i++, bi++) {
        const m = add(bgeo, bmat);
        const h = 300 + hash(bi * 3.1) * 220, r = 2.4 + hash(bi * 5.3) * 2.4;
        m.position.set(lerp(x0, x1, hash(bi * 1.7)), 0, lerp(z0, z1, hash(bi * 2.9)));
        m.scale.set(r, h, r);
        m.userData.bake = false;
        this.bamboo.push({ m, h, ph: hash(bi) * 6.28 });
      }
    }
    this.leaves = new GlyphPoints(shared, this.bamboo.length * 14);
    scene.add(this.leaves.obj);
    this.leafG = ['/', '\\', '-', '~', '<', '>'].map(atlas.idx);

    // ground with a pond-shaped hole
    const shape = new THREE.Shape();
    shape.moveTo(-3000, -3000);
    shape.lineTo(3000, -3000);
    shape.lineTo(3000, 3000);
    shape.lineTo(-3000, 3000);
    const hole = new THREE.Path();
    hole.absellipse(POND.x, -POND.z, POND.rx, POND.rz, 0, Math.PI * 2, false);
    shape.holes.push(hole);
    const ground = add(new THREE.ShapeGeometry(shape, 64), G({ tint: [0.4, 0.46, 0.9], bright: 0.3, amb: 0.4, rep: [1 / 6, 1 / 9], flick: 0 }));
    ground.rotation.x = -Math.PI / 2;
    // pond rim stones
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2;
      const s = add(new THREE.SphereGeometry(1, 8, 6), G({ ...stone, bright: 0.55, rep: [8, 4] }));
      s.position.set(POND.x + Math.cos(a) * (POND.rx + 6), 0, POND.z + Math.sin(a) * (POND.rz + 4));
      s.scale.set(10 + hash(i) * 10, 4 + hash(i * 2) * 5, 8 + hash(i * 3) * 6);
    }
    // rolling terrain
    const terr = new THREE.PlaneGeometry(7000, 7000, 180, 180);
    terr.rotateX(-Math.PI / 2);
    const tp = terr.attributes.position;
    for (let i = 0; i < tp.count; i++) tp.setY(i, terrainH(tp.getX(i), tp.getZ(i)));
    terr.computeVertexNormals();
    const tuv = terr.attributes.uv;
    for (let i = 0; i < tuv.count; i++) tuv.setXY(i, tp.getX(i), tp.getZ(i));
    add(terr, G({ tint: [0.36, 0.48, 0.88], bright: 0.4, amb: 0.3, rep: [1 / 7, 1 / 10], flick: 0 }));

    // cedar and maple trees on the slopes and around the valley
    const bark = G({ tint: [0.6, 0.5, 0.75], bright: 0.5, rep: [6, 30] });
    const cedar = G({ tint: [0.3, 0.82, 0.7], bright: 0.55, rep: [26, 9] });
    const maple = G({ tint: [1, 0.55, 0.28], bright: 0.62, rep: [18, 10] });
    this.trees = [];
    for (let i = 0; i < 120; i++) {
      const a = hash(i * 3.7) * Math.PI * 2, r = 1150 + hash(i * 5.1) * 1900;
      let x = 50 + Math.cos(a) * r * 1.25, z = Math.sin(a) * r * 0.8 - 150;
      if (z > 600 && Math.abs(x - 50) < 1500) z = -z;
      const y = terrainH(x, z), tgp = new THREE.Group();
      tgp.position.set(x, y, z);
      scene.add(tgp);
      const s = 0.8 + hash(i * 9.3) * 0.9;
      const tr = add(new THREE.CylinderGeometry(4 * s, 7 * s, 90 * s, 8), bark, tgp);
      tr.position.y = 45 * s;
      if (hash(i * 2.2) < 0.72) {
        for (let k = 0; k < 4; k++) {
          const c = add(new THREE.ConeGeometry((70 - k * 14) * s, 70 * s, 10), cedar, tgp);
          c.position.y = (70 + k * 42) * s;
        }
      } else {
        for (let k = 0; k < 4; k++) {
          const f = add(new THREE.DodecahedronGeometry((38 - k * 4) * s, 1), maple, tgp);
          f.position.set((hash(i + k) - 0.5) * 60 * s, (95 + k * 18) * s, (hash(i * 2 + k) - 0.5) * 50 * s);
        }
      }
      this.trees.push(tgp);
    }

    // a small village along the road
    const wood = G({ tint: [0.68, 0.56, 1.0], bright: 0.62, rep: [0.12, 0.12] });
    const thatch = G({ tint: [0.5, 0.55, 0.95], bright: 0.7, rep: [30, 10] });
    const houses = [[820, -200, 0.1], [1010, -150, -0.2], [930, 230, 0.15], [-920, -240, 0.25], [-1120, -120, -0.1]];
    for (const [x, z, ry] of houses) {
      const hg = new THREE.Group();
      hg.position.set(x, 0, z);
      hg.rotation.y = ry;
      scene.add(hg);
      const body = add(new THREE.BoxGeometry(120, 52, 80), G({ tint: [0.55, 0.58, 0.95], bright: 0.5, rep: [30, 6] }), hg);
      body.position.y = 26;
      const roof = add(new THREE.CylinderGeometry(62, 62, 140, 3, 1), thatch, hg);
      roof.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
      roof.position.y = 80;
      for (const s of [-1, 1]) {
        const win = add(new THREE.BoxGeometry(18, 14, 1), G({ tint: [1, 0.78, 0.42], bright: 0, emis: 1.15, amb: 0, rep: [3, 2] }), hg);
        win.position.set(s * 30, 28, 40.6);
        this.windows.push(win);
      }
      const door = add(new THREE.BoxGeometry(22, 36, 1), wood, hg);
      door.position.set(0, 18, 40.7);
    }
    // wooden fence lining the road
    const post = new THREE.CylinderGeometry(2, 2.4, 30, 6);
    for (let x = -1150; x < 1150; x += 46) {
      if (x > -260 && x < 560) continue;
      for (const z of [-58, 58]) {
        const pm = add(post, wood);
        pm.position.set(x, 15, z + (hash(x) - 0.5) * 6);
        pm.rotation.z = (hash(x * 3 + z) - 0.5) * 0.12;
      }
    }
    for (const z of [-58, 58]) for (const [x0, x1] of [[-1150, -260], [560, 1150]]) {
      const rail = add(new THREE.BoxGeometry(x1 - x0, 2.6, 2.4), wood);
      rail.position.set((x0 + x1) / 2, 22, z);
      const rail2 = rail.clone();
      rail2.position.y = 10;
      scene.add(rail2);
    }
    // stone steps climbing toward the pagoda
    for (let k = 0; k < 9; k++) {
      const st = add(new THREE.BoxGeometry(70, 6, 22), G({ ...stone, bright: 0.5, rep: [14, 1] }));
      st.position.set(-410, 3 + k * 0.1, -300 - k * 24);
    }

    // flagstone road the samurai walks along
    const pathMat = G({ ...stone, bright: 0.5, amb: 0.35, rep: [0.16, 0.16], flick: 0 });
    for (let x = -1100, i = 0; x < 1100; i++) {
      const len = 24 + hash(i * 3.3) * 18;
      const st = add(new THREE.BoxGeometry(1, 1, 1), pathMat);
      st.scale.set(len - 4, 2.4, 20 + hash(i * 1.7) * 14);
      st.position.set(x + len / 2, 1.1, (hash(i * 5.9) - 0.5) * 10);
      st.rotation.y = (hash(i * 7.1) - 0.5) * 0.25;
      x += len;
    }
    const rockMat = G({ ...stone, bright: 0.55, rep: [10, 6] });
    for (let i = 0; i < 46; i++) {
      const rk = add(new THREE.DodecahedronGeometry(1, 1), rockMat);
      let x = -1000 + hash(i * 2.3) * 2100, z = -480 + hash(i * 4.1) * 760;
      if (Math.abs(z) < 60) z += z < 0 ? -70 : 70;
      if (((x - POND.x) / (POND.rx + 30)) ** 2 + ((z - POND.z) / (POND.rz + 30)) ** 2 < 1) continue;
      const sc = 6 + hash(i * 6.7) * 16;
      rk.position.set(x, sc * 0.3, z);
      rk.scale.set(sc * (1 + hash(i) * 0.6), sc * 0.7, sc);
      rk.rotation.set(hash(i * 9) * 3, hash(i * 11) * 3, 0);
    }
    // flowers in the grass: red spider lilies and small white blossoms
    this.flowers = [];
    for (let i = 0; i < 1100; i++) {
      const x = -1100 + hash(i * 7.31) * 2300, z = -620 + hash(i * 3.17) * 1250;
      if (Math.abs(z) < 44) continue;
      if (((x - POND.x) / (POND.rx + 20)) ** 2 + ((z - POND.z) / (POND.rz + 18)) ** 2 < 1) continue;
      const red = hash(i * 1.9) < 0.45;
      this.flowers.push({ x, z, h: 10 + hash(i * 4.4) * 16, red, ph: hash(i * 7.7) * 40, s: hash(i * 5.5) });
    }
    const stems = lines(this.flowers.length, (i) => {
      const f = this.flowers[i];
      return [[f.x, 0, f.z], [f.x, f.h, f.z], f.ph];
    });
    this.stemGeo = stems;
    this.tips = [];
    for (let i = 0; i < 3200; i++) {
      const x = -1000 + hash(i * 9.13) * 2200, z = -560 + hash(i * 4.71) * 1000;
      if (Math.abs(z) < 40) continue;
      if (((x - POND.x) / (POND.rx + 14)) ** 2 + ((z - POND.z) / (POND.rz + 12)) ** 2 < 1) continue;
      this.tips.push({ x, z, h: 16 + hash(i * 2.9) * 24, ph: hash(i * 6.1) * 40, s: hash(i * 8.3) });
    }
    this.tipPts = new GlyphPoints(shared, this.tips.length);
    scene.add(this.tipPts.obj);
    this.petals = new GlyphPoints(shared, this.flowers.length * 6);
    scene.add(this.petals.obj);
    this.petalG = { red: ['*', '^', '~', '>', '<'].map(atlas.idx), white: ['o', '*', '@', '.'].map(atlas.idx) };

    // water
    const wshape = new THREE.Shape();
    wshape.absellipse(POND.x, -POND.z, POND.rx + 2, POND.rz + 2, 0, Math.PI * 2, false);
    this.water = new Reflector(new THREE.ShapeGeometry(wshape, 64), { shader: WaterShader, textureWidth: 384, textureHeight: 384, clipBias: 0.003 });
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = 0.4;
    const wu = this.water.material.uniforms;
    wu.uAtlas.value = atlas.tex;
    wu.uCount.value = atlas.count;
    scene.add(this.water);

    // grass strokes
    const grassGeo = lines(8500, (i) => {
      let x, z, tries = 0;
      do {
        x = -900 + hash(i * 1.31 + tries) * 2100;
        z = -700 + hash(i * 2.17 + tries * 3) * 1050;
        tries++;
      } while (((x - POND.x) / (POND.rx + 14)) ** 2 + ((z - POND.z) / (POND.rz + 12)) ** 2 < 1 && tries < 8);
      let h = 9 + hash(i * 3.7) * 26;
      if (Math.abs(z) < 34) h *= 0.22;
      else if (Math.abs(z) < 60 && x > -70 && x < 390) h *= 0.4;
      return [[x, 0, z], [x + (hash(i * 5.1) - 0.5) * 12, h, z + (hash(i * 6.3) - 0.5) * 6], hash(i * 7.7) * 40];
    });
    this.grassU = {
      uTime: shared.uTime, uWind: { value: 0.2 }, uShock: { value: 0 },
      uF1: { value: new THREE.Vector3(0, 0, 0) }, uF2: { value: new THREE.Vector3(9999, 0, 0) }, uM: { value: new THREE.Vector3(9999, 0, 0) },
      uCol: { value: new THREE.Color(0.22, 0.7, 0.58) }, uK: { value: 1 },
    };
    scene.add(new THREE.LineSegments(grassGeo, new THREE.ShaderMaterial({ uniforms: this.grassU, vertexShader: grassVert, fragmentShader: grassFrag })));
    scene.add(new THREE.LineSegments(this.stemGeo, new THREE.ShaderMaterial({ uniforms: this.grassU, vertexShader: grassVert, fragmentShader: grassFrag })));

    // rain
    const rainGeo = lines(2600, (i) => {
      const x = -900 + hash(i * 1.9) * 1800, y = hash(i * 2.3) * 900, z = -500 + hash(i * 3.3) * 1000;
      return [[x, y, z], [x, y, z], hash(i * 4.1)];
    });
    this.rainU = { uTime: shared.uTime, uWind: { value: 0 }, uRain: { value: 0 }, uO: { value: new THREE.Vector3() } };
    this.rain = new THREE.LineSegments(rainGeo, new THREE.ShaderMaterial({ uniforms: this.rainU, vertexShader: rainVert, fragmentShader: rainFrag, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.rain.frustumCulled = false;
    scene.add(this.rain);
    scene.add(this.glows.obj);
    this.windows.forEach((m) => (m.userData.bake = false));

    // merge all static scenery per material: hundreds of draw calls → a few
    scene.updateMatrixWorld(true);
    const groups = new Map();
    scene.traverse((o) => {
      if (o.isMesh && o.userData.bake) {
        if (!groups.has(o.material)) groups.set(o.material, []);
        groups.get(o.material).push(o);
      }
    });
    for (const [mat, list] of groups) {
      if (list.length < 2) continue;
      const geos = list.map((o) => {
        let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        return g.applyMatrix4(o.matrixWorld);
      });
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      list.forEach((o) => o.parent.remove(o));
      scene.add(new THREE.Mesh(merged, mat));
    }
  }

  update(t, fx, shock, mouseW, f1, f2, target, lightning, cell) {
    const wind = fx.wind;
    // moon
    const red = fx.moonRed;
    this.moonMat.uniforms.uTint.value.setRGB(lerp(0.96, 1, red), lerp(0.96, 0.22, red), lerp(0.92, 0.18, red));
    this.moonMat.uniforms.uEmis.value = 0.22 + lightning * 0.6;
    // reveal: the world fades in after the samurai forms
    const k = fx.envReveal;
    this.shared.uWorldFade.value = k;
    this.stars.obj.visible = this.halo.obj.visible = this.leaves.obj.visible = this.glows.obj.visible = k > 0.25;
    this.water.visible = k > 0.05;
    this.grassU.uK.value = k * (1 + lightning * 1.5);
    this.grassU.uWind.value = wind;
    this.grassU.uShock.value = shock;
    this.grassU.uF1.value.copy(f1);
    this.grassU.uF2.value.copy(f2);
    this.grassU.uM.value.copy(mouseW);
    this.rainU.uRain.value = fx.rain;
    this.rainU.uWind.value = -wind;
    this.rainU.uO.value.copy(target);
    this.rain.visible = fx.rain > 0.01;
    const wu = this.water.material.uniforms;
    wu.uTime.value = t;
    wu.uRain.value = fx.rain;
    wu.uCell.value = cell;
    this.windows.forEach((w, i) => (w.material.uniforms.uEmis.value = 1.0 + Math.sin(t * 2.3 + i) * 0.25));
    // bamboo sway (+ cursor bend) and leaves
    this.leaves.begin();
    for (let i = 0; i < this.bamboo.length; i++) {
      const b = this.bamboo[i];
      const p = b.m.position;
      const md = p.x - mouseW.x;
      const bend = Math.abs(md) < 120 && Math.abs(p.z - mouseW.z) < 260 ? Math.sign(md) * (1 - Math.abs(md) / 120) * 0.06 : 0;
      const sw = (Math.sin(t * 0.9 + b.ph) * 0.5 + Math.sin(t * 2.1 + b.ph * 3) * 0.25) * (0.012 + wind * 0.03) + wind * 0.035 + shock * Math.sin(t * 24 + i) * 0.03 - bend;
      b.m.rotation.z = sw;
      b.m.rotation.x = Math.sin(t * 0.7 + b.ph) * 0.01;
      for (let j = 0; j < 14; j++) {
        const tt = 0.55 + (j / 14) * 0.45;
        const h = b.h * tt;
        const s = (j % 2 ? 1 : -1) * (8 + (j % 5) * 3);
        const v = 0.18 + 0.16 * k;
        this.leaves.push(p.x - Math.sin(sw) * h + s + Math.sin(t * 3 + j + i) * 2, Math.cos(sw) * h - 4, p.z + ((j * 7) % 5 - 2) * 4, v * 0.85, v, v * 0.8, this.leafG[(i + j) % 6], 9);
      }
    }
    this.leaves.end();
    // bright dots at grass tips (teal), swaying with the wind
    this.tipPts.begin();
    for (const g of this.tips) {
      if (Math.abs(g.x - target.x) > 1300) continue;
      let tx = g.x + Math.sin(t * 1.7 + g.ph) * (1.5 + wind * 5) - wind * 10 + Math.sin(t * 23 + g.ph) * shock * 5;
      let tz = g.z;
      for (const F of [f1, f2, mouseW]) {
        const dx = tx - F.x, dz = tz - F.z, l = Math.hypot(dx, dz);
        if (l < 32 && l > 0.5) { tx += (dx / l) * (32 - l) * 0.7; tz += (dz / l) * (32 - l) * 0.7; }
      }
      const v = (0.45 + g.s * 0.55) * k;
      this.tipPts.push(tx, g.h, tz, 0.35 * v, 0.95 * v, 0.8 * v, this.atlas.idx('.'), 9);
    }
    this.tipPts.end();
    this.tipPts.obj.visible = k > 0.05;
    // flower heads follow the same sway as their stems
    this.petals.begin();
    const sh = shock;
    for (const f of this.flowers) {
      if (Math.abs(f.x - target.x) > 1400) continue;
      let tx = f.x + Math.sin(t * 1.7 + f.ph) * (1.5 + wind * 5) - wind * 10 + Math.sin(t * 23 + f.ph) * sh * 5;
      let tz = f.z + Math.cos(t * 1.3 + f.ph) * 1.6;
      for (const F of [f1, f2, mouseW]) {
        const dx = tx - F.x, dz = tz - F.z, l = Math.hypot(dx, dz);
        if (l < 32 && l > 0.5) { tx += (dx / l) * (32 - l) * 0.7; tz += (dz / l) * (32 - l) * 0.7; }
      }
      const y = f.h, k = (0.55 + 0.45 * f.s) * Math.min(1, fx.envReveal * 1.2);
      if (f.red) {
        const gl = this.petalG.red;
        this.petals.push(tx, y + 2, tz, 0.95 * k, 0.12 * k, 0.1 * k, gl[0], 7);
        for (let j = 0; j < 4; j++) {
          const a = j * 1.57 + f.ph;
          this.petals.push(tx + Math.cos(a) * 3.2, y + 3.5, tz + Math.sin(a) * 3.2, 0.9 * k, 0.1 * k, 0.08 * k, gl[1 + j], 5.5);
        }
      } else {
        const gl = this.petalG.white;
        this.petals.push(tx, y + 1.5, tz, 0.92 * k, 0.92 * k, 0.86 * k, gl[(f.s * 3) | 0], 6.5);
        this.petals.push(tx, y + 1.5, tz, 0.95 * k, 0.8 * k, 0.35 * k, gl[3], 4);
      }
    }
    this.petals.end();
    this.petals.obj.visible = k > 0.2;
    // lantern glows
    this.glows.begin();
    for (let li = 0; li < this.lanterns.length; li++) {
      const [x, z] = this.lanterns[li];
      for (let j = 0; j < 40; j++) {
        const a = hash(j * 1.7 + li) * 6.28, r = 6 + hash(j * 2.9 + li) * 26 * (0.85 + 0.15 * Math.sin(t * 3 + j));
        const v = 0.35 * (1 - r / 34);
        this.glows.push(x + Math.cos(a) * r, 36 + Math.sin(a) * r * 0.8, z + 10, v, v * 0.75, v * 0.4, this.atlas.idx('.'), 7);
      }
    }
    this.glows.end();
  }
}
