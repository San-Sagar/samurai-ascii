// ─────────────────────────────────────────────────────────────────────────────
// Effects: floating glyph dust, leaves, fog, embers, sparks; the particle
// assembly / dissolve of both warriors; sword-trail ribbons, shock rings, the
// cut line; and a screen-grid ASCII overlay for kanji and the title.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { GlyphPoints, fxMaterial, gridFrag } from './shaders.js';
import { hash, clamp, lerp, easeInOut, easeOut } from '../engine/util.js';

const R = Math.random;

class Trail {
  constructor(shared, n = 14) {
    this.n = n;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 2 * 3);
    this.ai = new Float32Array(n * 2);
    const uv = new Float32Array(n * 4), idx = [];
    for (let k = 0; k < n; k++) {
      uv.set([k / (n - 1), 0, k / (n - 1), 1], k * 4);
      if (k < n - 1) idx.push(2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 1, 2 * k + 3, 2 * k + 2);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aI', new THREE.BufferAttribute(this.ai, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, fxMaterial(shared, [n * 2.2, 5], [1, 1, 1], [1, 0.42, 0.1]));
    this.mesh.frustumCulled = false;
  }
  set(samples) {
    const n = Math.min(this.n, samples.length);
    this.mesh.visible = n > 1;
    if (n < 2) return;
    for (let k = 0; k < this.n; k++) {
      const s = samples[Math.min(k, n - 1)];
      this.pos.set([s.a.x, s.a.y, s.a.z, s.b.x, s.b.y, s.b.z], k * 6);
      const i = k < n ? s.i : 0;
      this.ai[k * 2] = i * 0.45;
      this.ai[k * 2 + 1] = i;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.aI.needsUpdate = true;
  }
}

export class Overlay {
  constructor(shared, camera) {
    this.cv = document.createElement('canvas');
    this.cv.width = 1024;
    this.cv.height = 576;
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.NoColorSpace;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uAtlas: shared.uAtlas, uCount: shared.uCount, uCell: shared.uCell, uTime: shared.uTime, uSrc: { value: this.tex }, uColor: { value: new THREE.Color(1, 1, 1) }, uAlpha: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: gridFrag(
        'uniform sampler2D uSrc; uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv;',
        `vec2 uvc = vUv + dFdx(vUv) * dc.x + dFdy(vUv) * dc.y;
         float L = texture2D(uSrc, uvc).r * uAlpha;
         if (L < 0.03) discard;
         float m = glyphCell(L, f, c);
         gl_FragColor = vec4(uColor * m * min(1.0, L * 1.7), 1.0);`
      ),
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.mesh.position.z = -10;
    this.mesh.renderOrder = 999;
    this.mesh.layers.set(1);
    this.mesh.frustumCulled = false;
    camera.add(this.mesh);
    this.key = '';
  }
  fit(camera) {
    const h = 2 * 10 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    this.mesh.scale.set(h * camera.aspect, h, 1);
    this.aspect = camera.aspect;
  }
  show(key, draw, color, alpha) {
    this.mat.uniforms.uAlpha.value = alpha;
    this.mesh.visible = alpha > 0.01;
    if (!this.mesh.visible) return;
    this.mat.uniforms.uColor.value.setRGB(...color);
    const k = key + this.aspect.toFixed(2);
    if (k === this.key) return;
    this.key = k;
    const c = this.cv.getContext('2d');
    const W = this.cv.width, H = this.cv.height;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    // keep text undistorted when the canvas is stretched over the screen
    const ca = W / H, A = this.aspect;
    const sx = A > ca ? ca / A : 1, sy = A > ca ? 1 : A / ca;
    c.setTransform(sx, 0, 0, sy, 0, 0);
    draw(c, W / sx, H / sy);
    this.tex.needsUpdate = true;
  }
}

export class Fx {
  constructor(scene, shared, atlas, hero, enemy) {
    this.atlas = atlas;
    this.hero = hero;
    this.enemy = enemy;
    this.norm = new GlyphPoints(shared, 14000);
    this.add = new GlyphPoints(shared, 5000, true);
    scene.add(this.norm.obj, this.add.obj);
    this.trails = [new Trail(shared), new Trail(shared)];
    this.trails.forEach((t) => scene.add(t.mesh));
    this.rings = [0, 1, 2].map(() => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 64, 1), fxMaterial(shared, [64, 1], [1, 0.95, 0.7], [1, 0.45, 0.1]));
      const ai = new Float32Array(m.geometry.attributes.position.count).fill(1);
      m.geometry.setAttribute('aI', new THREE.BufferAttribute(ai, 1));
      m.frustumCulled = false;
      scene.add(m);
      return m;
    });
    const cg = new THREE.PlaneGeometry(1, 1);
    cg.setAttribute('aI', new THREE.BufferAttribute(new Float32Array(4).fill(1), 1));
    this.cutLine = new THREE.Mesh(cg, fxMaterial(shared, [60, 1], [1, 1, 1], [1, 0.1, 0.08]));
    this.cutLine.frustumCulled = false;
    scene.add(this.cutLine);

    const I = (s) => [...s].map(atlas.idx);
    this.G = {
      dust: I(".,'`:;"), leaf: I('*%&v<>~^'), fog: I('~-=._:'), burst: I('*+x#%@0136/\\-|=!$&'),
      any: I('abcdefghkmnopqrstuvwxyzABCDEFGHKMNPRSTXYZ0123456789#%&@$*+=?'),
    };
    const box = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    this.dust = box(900, () => ({ p: new THREE.Vector3(-700 + R() * 1400, R() * 420, -350 + R() * 700), v: new THREE.Vector3(), g: this.G.dust[(R() * 6) | 0], s: R() }));
    this.leaves = box(160, () => ({ p: new THREE.Vector3(-600 + R() * 1200, R() * 300, -250 + R() * 400), v: new THREE.Vector3(), g: this.G.leaf[(R() * 8) | 0], s: R(), ph: R() * 6 }));
    this.fog = box(320, () => ({ p: new THREE.Vector3(-900 + R() * 1800, R() * 55, -500 + R() * 650), g: this.G.fog[(R() * 6) | 0], s: R() }));
    this.rain = box(2600, () => ({ p: new THREE.Vector3(-800 + R() * 1600, R() * 700, -450 + R() * 900), sp: 620 + R() * 380, s: R() }));
    this.G.rain = I('|!:\'');
    this.G.slant = I('/');
    this.parts = [];
    this._v = new THREE.Vector3();
  }

  burst(p, power = 1, n = 120) {
    for (let i = 0; i < n * power; i++) {
      const v = new THREE.Vector3(R() - 0.5, R() - 0.35, R() - 0.5).normalize().multiplyScalar((120 + R() * 650) * (0.5 + power * 0.6));
      const life = 0.5 + R() * 1.1;
      this.parts.push({ p: p.clone(), v, life, max: life, g: this.G.burst[(R() * 18) | 0], red: R() < 0.62, s0: R(), drag: 2.2 + R() * 2, grav: -320 });
    }
    if (this.parts.length > 2500) this.parts.splice(0, this.parts.length - 2500);
  }
  slash(p) {
    const a = -0.6 - R() * 0.6 + (R() < 0.5 ? Math.PI : 0);
    for (let i = -24; i <= 24; i++) {
      const life = 0.3 + (1 - Math.abs(i) / 24) * 0.5;
      const q = p.clone().add(new THREE.Vector3(Math.cos(a) * i * 6, Math.sin(a) * i * 6, 0));
      this.parts.push({ p: q, v: new THREE.Vector3(Math.cos(a) * 40, Math.sin(a) * 40, 0), life, max: life, g: this.atlas.idx(Math.abs(Math.sin(a)) > 0.5 ? (Math.sin(a) * Math.cos(a) > 0 ? '/' : '\\') : '-'), red: R() < 0.45, s0: R(), drag: 3, grav: 0 });
    }
  }

  assemble(sam, prog, mode, t, wind, disX) {
    const P = this.norm, v = this._v, any = this.G.any, n = sam.samples.length;
    for (let i = 0; i < n; i++) {
      const s = sam.samples[i];
      let loc;
      if (mode === 'dis') loc = clamp((prog - (s.h1 * 0.6 + clamp((disX - s.m.matrixWorld.elements[12]) / 140 + 0.5) * 0.4)) / 0.35);
      else loc = clamp((prog - s.h1 * 0.55) / 0.45);
      if (mode !== 'dis' && loc >= 1) continue;
      if (mode === 'dis' && (loc <= 0 || loc >= 1)) continue;
      sam.sampleWorld(i, v);
      const e = easeInOut(loc);
      let x, y, z, r = 1, g = 1, b = 1, gl = any[((hash(i + Math.floor(t * 7 + s.h1 * 9)) * any.length) | 0)], sz = 7;
      if (mode === 'hero') {
        const sx = v.x + (s.h2 - 0.5) * 1100 + Math.sin(t * 0.4 + s.h1 * 30) * 30;
        const sy = 30 + s.h3 * 480 + Math.cos(t * 0.33 + s.h2 * 20) * 24;
        const sz0 = (s.h1 - 0.5) * 700 + Math.sin(t * 0.3 + s.h3 * 9) * 20;
        const sw = Math.sin(e * Math.PI);
        x = lerp(sx, v.x, e) + sw * (s.h1 - 0.5) * 200;
        y = lerp(sy, v.y, e) + sw * (s.h3 - 0.5) * 140;
        z = lerp(sz0, v.z, e);
        const k = 0.35 + e * 0.65;
        r = g = b = k;
      } else if (mode === 'enemy') {
        x = v.x + (1 - e) * ((s.h2 - 0.5) * 140 - 80);
        y = v.y + (1 - e) * (260 + s.h3 * 520);
        z = v.z + (1 - e) * (s.h1 - 0.5) * 90;
        if (loc < 0.5) gl = this.atlas.idx('|');
        r = 0.55 + e * 0.4; g = b = 0.5 + e * 0.3;
      } else {
        const ee = loc * loc;
        x = v.x - ee * (260 + s.h2 * 640) * (0.6 + wind * 0.6) + Math.sin(t * 2 + s.h1 * 40) * ee * 36;
        y = v.y + ee * (60 + s.h3 * 280) + Math.cos(t * 1.7 + s.h2 * 30) * ee * 20;
        z = v.z + Math.sin(t * 1.3 + s.h3 * 20) * ee * 60;
        const red = clamp(1 - loc * 1.6);
        const k = 1 - loc * 0.85;
        r = lerp(0.6, 1, red) * k; g = lerp(0.6, 0.12, red) * k; b = lerp(0.62, 0.1, red) * k;
        sz = 7 + ee * 4;
      }
      P.push(x, y, z, r, g, b, gl, sz);
    }
  }

  update(dt, t, S, ctx) {
    const { fx } = S;
    const { mouseW, target, impacts, heroChest } = ctx;
    const wind = fx.wind, rev = fx.envReveal;
    this.norm.begin();
    this.add.begin();
    const N = this.norm, A = this.add;

    // floating glyph dust (cursor pushes it away)
    for (const d of this.dust) {
      d.v.x += (-wind * 90 - 8 - d.v.x) * 0.6 * dt + Math.sin(t * 0.7 + d.s * 20) * 6 * dt;
      d.v.y += (Math.cos(t * 0.5 + d.s * 30) * 8 - d.v.y) * 0.6 * dt;
      const dx = d.p.x - mouseW.x, dy = d.p.y - mouseW.y, dz = d.p.z - mouseW.z;
      const dd = dx * dx + dy * dy + dz * dz;
      if (dd < 9000 && dd > 1) {
        const l = Math.sqrt(dd), f = (1 - l / 95) * 900 * dt;
        d.v.x += (dx / l) * f; d.v.y += (dy / l) * f; d.v.z += (dz / l) * f;
      }
      d.v.multiplyScalar(1 - 0.8 * dt);
      d.p.addScaledVector(d.v, dt);
      if (d.p.x < target.x - 750) d.p.x += 1500;
      if (d.p.x > target.x + 750) d.p.x -= 1500;
      if (d.p.y < 0) d.p.y += 420;
      if (d.p.y > 420) d.p.y -= 420;
      const k = (0.22 + d.s * 0.3) * Math.max(0.5, rev);
      N.push(d.p.x, d.p.y, d.p.z, k, k, k * 1.05, d.g, 6);
    }
    // leaves: drift with the wind, orbit the samurai during the wind scene
    const nl = Math.round(rev * (10 + wind * 90 + fx.swirl * 50));
    for (let i = 0; i < nl && i < this.leaves.length; i++) {
      const l = this.leaves[i];
      l.ph += dt * (2 + l.s * 3);
      l.v.x += (-wind * 320 - 30 - l.v.x) * 0.9 * dt;
      l.v.y += (-25 + Math.sin(l.ph) * 70 - l.v.y) * 1.2 * dt;
      if (fx.swirl > 0) {
        const dx = l.p.x - heroChest.x, dz = l.p.z - heroChest.z;
        const d = Math.hypot(dx, dz) + 1;
        l.v.x += (-dz / d) * fx.swirl * 700 * dt - (dx / d) * fx.swirl * 90 * dt;
        l.v.z += (dx / d) * fx.swirl * 700 * dt - (dz / d) * fx.swirl * 90 * dt;
        l.v.y += (heroChest.y + Math.sin(l.ph) * 60 - l.p.y) * fx.swirl * 1.5 * dt;
      }
      l.v.z *= 1 - 0.5 * dt;
      l.p.addScaledVector(l.v, dt);
      if (l.p.x < target.x - 700) { l.p.x = target.x + 650; l.p.y = 60 + R() * 300; l.p.z = -250 + R() * 400; }
      if (l.p.x > target.x + 750) l.p.x = target.x - 650;
      if (l.p.y < 1) l.p.y = 300;
      N.push(l.p.x, l.p.y, l.p.z, 0.72, 0.74, 0.66, l.g, 9);
    }
    // ground fog
    const fk = fx.fog * rev;
    if (fk > 0.02)
      for (const f of this.fog) {
        f.p.x += (-wind * 40 - 6) * dt * (0.5 + f.s);
        if (f.p.x < target.x - 950) f.p.x += 1900;
        if (f.p.x > target.x + 950) f.p.x -= 1900;
        const k = fk * (0.12 + 0.18 * (0.5 + 0.5 * Math.sin(t * 0.6 + f.s * 30)));
        N.push(f.p.x, f.p.y + Math.sin(t * 0.4 + f.s * 9) * 6, f.p.z, k, k * 1.02, k * 1.1, f.g, 22 + f.s * 16);
      }

    // ASCII rain: falling '|' glyphs (slanted '/' in strong wind) + splashes
    const nr = Math.round(fx.rain * this.rain.length);
    const slant = -(40 + wind * 220);
    for (let i = 0; i < nr; i++) {
      const d = this.rain[i];
      d.p.y -= d.sp * dt;
      d.p.x += slant * dt;
      if (d.p.y < 0) {
        if (R() < 0.25) {
          const life = 0.18 + R() * 0.22;
          this.parts.push({ p: new THREE.Vector3(d.p.x, 0.5, d.p.z), v: new THREE.Vector3((R() - 0.5) * 60, 40 + R() * 60, (R() - 0.5) * 60), life, max: life, g: this.G.dust[(R() * 4) | 0], red: false, drag: 2, grav: -400, dim: true });
        }
        d.p.y += 700;
        d.p.x = target.x - 800 + R() * 1600;
        d.p.z = -450 + R() * 900;
      }
      if (d.p.x < target.x - 850) d.p.x += 1700;
      if (d.p.x > target.x + 850) d.p.x -= 1700;
      const k = 0.32 + d.s * 0.3;
      const g = wind > 0.6 ? this.G.slant[0] : this.G.rain[d.s < 0.75 ? 0 : 1 + ((d.s * 10) | 0) % 3];
      N.push(d.p.x, d.p.y, d.p.z, k * 0.85, k * 0.92, k * 1.05, g, 9 + d.s * 5);
      if (d.s > 0.5) N.push(d.p.x - slant * 0.012, d.p.y + 10, d.p.z, k * 0.5, k * 0.55, k * 0.65, g, 8);
    }

    // assembly / dissolve
    if (fx.heroAsm < 1) this.assemble(this.hero, fx.heroAsm, 'hero', t, wind);
    if (S.enemy.vis > 0.01) {
      if (fx.enemyAsm < 1) this.assemble(this.enemy, fx.enemyAsm, 'enemy', t, wind);
      if (fx.enemyDis > 0) this.assemble(this.enemy, fx.enemyDis * 1.05, 'dis', t, wind, S.enemy.x);
    }

    // embers during the duel
    if (fx.battle > 0 && R() < fx.battle * 0.7) {
      const life = 1.5 + R() * 2;
      this.parts.push({ p: new THREE.Vector3(target.x - 500 + R() * 1000, 0, -200 + R() * 300), v: new THREE.Vector3(-wind * 50, 30 + R() * 50, 0), life, max: life, g: this.atlas.idx('.'), red: true, s0: R(), drag: 0.1, grav: 6 });
    }
    // real-time sparks
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.v.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.v.y += p.grav * dt;
      p.p.addScaledVector(p.v, dt);
      if (p.p.y < 0) { p.p.y = 0; p.v.y *= -0.3; }
      const k = p.life / p.max;
      if (p.red) A.push(p.p.x, p.p.y, p.p.z, k, k * (0.35 + p.s0 * 0.45), k * 0.08, p.g, 8);
      else if (p.dim) A.push(p.p.x, p.p.y, p.p.z, k * 0.45, k * 0.5, k * 0.6, p.g, 6);
      else A.push(p.p.x, p.p.y, p.p.z, k, k, k, p.g, 8);
    }

    // impacts: deterministic (scroll-synced) debris + shock rings
    this.rings.forEach((r) => (r.visible = false));
    impacts.forEach((im, j) => {
      const { pos, age: a, power, e } = im;
      const sd = e.b * 7.13;
      if (a < 1.9) {
        const n = Math.round(70 * power), life = 1 - a / 1.9;
        for (let k = 0; k < n; k++) {
          const th = hash(k * 1.31 + sd) * Math.PI * 2, ph = (hash(k * 0.77 + sd) - 0.5) * 2.4;
          const d = (20 + hash(k * 2.7 + sd) * 170) * power * easeOut(Math.min(1, a / 1.6));
          const x = pos.x + Math.cos(th) * Math.cos(ph) * d, y = pos.y + Math.sin(ph) * d * 0.8 - a * a * 30, z = pos.z + Math.sin(th) * Math.cos(ph) * d;
          const w = k % 3 === 0;
          A.push(x, y, z, life, w ? life : life * (0.4 + (k % 5) * 0.1), w ? life : life * 0.06, this.G.burst[k % 18], 7 + 6 * life);
        }
      }
      const r = this.rings[j];
      if (r && a < 1.4) {
        const k = 1 - a / 1.4;
        r.visible = true;
        r.position.copy(pos);
        r.lookAt(ctx.camera.position);
        r.scale.setScalar(8 + easeOut(a / 1.4) * 85 * power);
        r.material.uniforms.uAlpha.value = k * 0.8;
      }
    });

    // sword trails
    ctx.trails.forEach((s, i) => this.trails[i].set(s));

    // the cut across the rival
    const c = fx.cut;
    this.cutLine.visible = c > 0.01;
    if (this.cutLine.visible) {
      const ex = S.enemy.x;
      const p0 = new THREE.Vector3(ex - 56, 188, 6), p1 = new THREE.Vector3(ex + 54, 26, 6);
      const d = p1.clone().sub(p0);
      this.cutLine.position.copy(p0).add(p1).multiplyScalar(0.5);
      this.cutLine.rotation.set(0, 0, Math.atan2(d.y, d.x));
      this.cutLine.scale.set(d.length() * 1.2, 3.2, 1);
      this.cutLine.material.uniforms.uAlpha.value = c * 1.3;
    }
    this.norm.end();
    this.add.end();
  }
}
