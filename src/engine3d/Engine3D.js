// ─────────────────────────────────────────────────────────────────────────────
// Engine3D: WebGL scene of glyph-textured 3D models driven by the scroll
// timeline. Scene → render target → post pass (glitch, red split, flash,
// speed streaks, vignette) → screen.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { clamp, noise1, range } from '../engine/util.js';
import { computeRig } from '../engine/rig.js';
import { evaluate, poseAt, EVENTS, SCENES } from '../engine/timeline.js';
import { makeAtlas } from './glyphs.js';
import { Samurai3D, HERO, ENEMY, blade3 } from './Samurai.js';
import { World } from './World.js';
import { Fx, Overlay } from './Fx.js';

const postFrag = /* glsl */ `
uniform sampler2D tScene; uniform vec2 uRes; uniform float uTime; uniform float uGlitch; uniform float uFlash; uniform float uSpeed;
uniform sampler2D uAtlas; uniform float uCount; uniform float uCellPx; uniform float uAscii;
varying vec2 vUv;
// screen-space ASCII: every cell of the frame becomes one character whose
// density follows the brightness underneath and whose colour keeps the hue
vec3 asciiPass(vec2 uv, vec3 base) {
  vec2 cs = vec2(uCellPx * 0.6, uCellPx);
  vec2 q = uv * uRes / cs;
  vec2 c = floor(q), f = fract(q);
  vec2 cc = (c + 0.5) * cs / uRes;
  vec2 o = cs / uRes * 0.25;
  vec3 s = texture2D(tScene, cc).rgb * 0.4 + (texture2D(tScene, cc + o).rgb + texture2D(tScene, cc - o).rgb
         + texture2D(tScene, cc + vec2(o.x, -o.y)).rgb + texture2D(tScene, cc + vec2(-o.x, o.y)).rgb) * 0.15;
  float L = max(s.r, max(s.g, s.b));
  float Lg = clamp(pow(L, 1.25) * 2.1, 0.0, 0.999);
  float jit = fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453);
  float idx = floor(clamp(Lg + (jit - 0.5) * 0.06, 0.0, 0.999) * uCount);
  float m = texture2D(uAtlas, vec2((idx + 0.06 + f.x * 0.88) / uCount, 0.04 + f.y * 0.92)).r;
  float mn = min(s.r, min(s.g, s.b));
  float sat = (L - mn) / max(L, 1e-3);
  vec3 hue = mix(vec3(1.0), s / max(L, 1e-3), smoothstep(0.25, 0.6, sat) * smoothstep(0.06, 0.2, L));
  return hue * min(1.0, pow(L, 1.1) * 2.0) * m * smoothstep(0.05, 0.1, L) * 1.3;
}
float h(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  vec2 uv = vUv;
  float row = floor(uv.y * uRes.y / 7.0);
  float tb = floor(uTime * 20.0);
  float r = h(row * 13.1 + tb * 7.7);
  bool g = r < uGlitch * 0.32;
  if (g) uv.x += (h(row * 3.1 + tb) - 0.5) * uGlitch * 0.12;
  vec3 c = texture2D(tScene, uv).rgb;
  if (uSpeed > 0.01) {
    vec3 acc = c; float w = 1.0;
    for (int i = 1; i < 8; i++) { float k = 1.0 - float(i) / 8.0; acc += texture2D(tScene, uv + vec2(float(i) * 0.007 * uSpeed, 0.0)).rgb * k; w += k; }
    c = mix(c, acc / w * 1.3, uSpeed * 0.8);
  }
  if (uAscii > 0.001) c = mix(c, asciiPass(uv, c), uAscii);
  // soft glow around bright glyphs (lanterns, blades, sparks, the hero)
  vec3 gl = vec3(0.0);
  vec2 px = 1.0 / uRes;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785;
    vec2 d = vec2(cos(a), sin(a));
    gl += max(texture2D(tScene, uv + d * px * 5.0).rgb - 0.45, 0.0);
    gl += max(texture2D(tScene, uv + d * px * 12.0).rgb - 0.45, 0.0) * 0.6;
  }
  c += gl * 0.11;
  if (uGlitch > 0.01) c.r = max(c.r, texture2D(tScene, uv + vec2(uGlitch * 0.008, 0.0)).r * 0.8);
  if (g && r < uGlitch * 0.1) c = vec3(dot(c, vec3(0.4)) * 1.4, c.g * 0.2, c.b * 0.2);
  c += uFlash * 0.22;
  vec2 q = vUv - 0.5;
  c *= 1.0 - smoothstep(0.42, 0.85, length(q * vec2(1.0, 1.15)));
  gl_FragColor = vec4(c, 1.0);
}`;

export class Engine3D {
  constructor(canvas, opts = {}) {
    this.opts = opts;
    this.audio = opts.audio;
    this.target = 0;
    this.progress = 0;
    this.time = 0;
    this.last = performance.now();
    this.lastBeat = 0;
    this.sceneIdx = -1;
    this.pan = 0;
    this.panT = 0;
    this.mouse = { x: 0, y: 0, nx: 0, ny: 0, sx: 0, sy: 0, active: false };
    this.steps = { hero: 0, enemy: 0 };
    this.events = EVENTS.map((e) => ({ ...e }));
    this.hud = {};

    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.setClearColor(0x000000, 1);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 2, 14000);
    this.camera.layers.enable(1);
    this.scene.add(this.camera);
    this.atlas = makeAtlas();
    this.shared = {
      uAtlas: { value: this.atlas.tex }, uCount: { value: this.atlas.count },
      uLight: { value: new THREE.Vector3(-0.45, 0.72, 0.52).normalize() },
      uCam: { value: new THREE.Vector3() }, uTime: { value: 0 },
      uHitP: { value: new THREE.Vector3() }, uHit: { value: 0 }, uFlash: { value: 0 }, uRed: { value: 0 },
      uPtScale: { value: 600 }, uCell: { value: 10 }, uWorldFade: { value: 0 },
    };
    this.world = new World(this.scene, this.shared, this.atlas);
    this.hero = new Samurai3D(this.shared, HERO);
    this.enemy = new Samurai3D(this.shared, ENEMY);
    this.scene.add(this.hero.root, this.enemy.root);
    this.fx = new Fx(this.scene, this.shared, this.atlas, this.hero, this.enemy);
    this.overlay = new Overlay(this.shared, this.camera);

    this.rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
    this.postU = { tScene: { value: this.rt.texture }, uRes: { value: new THREE.Vector2() }, uTime: this.shared.uTime, uGlitch: { value: 0 }, uFlash: { value: 0 }, uSpeed: { value: 0 }, uAtlas: this.shared.uAtlas, uCount: this.shared.uCount, uCellPx: { value: 12 }, uAscii: { value: 0.0 } };
    this.postScene = new THREE.Scene();
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.postU,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: postFrag,
      depthTest: false,
    })));

    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.mouseW = new THREE.Vector3(9999, 0, 0);
    this.camTarget = new THREE.Vector3();

    this.resize = this.resize.bind(this);
    this.loop = this.loop.bind(this);
    this.onMove = (e) => {
      const m = this.mouse;
      m.x = e.clientX;
      m.y = e.clientY;
      m.nx = (e.clientX / this.W) * 2 - 1;
      m.ny = (e.clientY / this.H) * 2 - 1;
      m.active = e.pointerType !== 'touch';
    };
    this.onLeave = () => (this.mouse.active = false);
    window.addEventListener('resize', this.resize);
    window.addEventListener('pointermove', this.onMove);
    document.addEventListener('pointerleave', this.onLeave);
    this.resize();
  }

  start() {
    this.raf = requestAnimationFrame(this.loop);
  }
  destroy() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('pointermove', this.onMove);
    document.removeEventListener('pointerleave', this.onLeave);
    this.renderer.dispose();
  }
  setProgress(p) {
    this.target = clamp(p);
  }
  panBy(d) {
    this.panT = clamp(this.panT + d / 90, -0.8, 0.8);
  }
  worldAt(x, y) {
    const v = new THREE.Vector2((x / this.W) * 2 - 1, -(y / this.H) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const out = new THREE.Vector3();
    return this.ray.ray.intersectPlane(this.plane, out) ? out : null;
  }
  strike(x, y) {
    const p = this.worldAt(x, y);
    if (!p) return;
    this.fx.slash(p);
    this.fx.burst(p, 0.5, 70);
    this.clickFlash = 1;
    this.audio?.play('swish', 0.8);
    this.audio?.play('clash', 0.25);
  }

  resize() {
    const W = (this.W = window.innerWidth), H = (this.H = window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, W < 760 ? 1.25 : 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(W, H);
    this.camera.aspect = W / H;
    this.camera.fov = W < H ? 46 : 32;
    this.camera.updateProjectionMatrix();
    this.rt.setSize(Math.round(W * dpr), Math.round(H * dpr));
    this.postU.uRes.value.set(W * dpr, H * dpr);
    this.shared.uPtScale.value = (H * dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    this.shared.uCell.value = Math.max(9, Math.round((H * dpr) / 70));
    this.postU.uCellPx.value = Math.max(7, Math.round((H * dpr) / 108));
    this.overlay.fit(this.camera);
  }

  bladeAt(who, b) {
    const pose = poseAt(who, b);
    if (pose.free < 0.5 || pose.vis < 0.5) return null;
    return blade3(computeRig(pose, this.time), who === 'hero' ? 1 : -1);
  }

  impactPos(e) {
    if (e.pos) return e.pos;
    if (e.finish) {
      const p = poseAt('enemy', e.b);
      return (e.pos = new THREE.Vector3(p.x, 84 - p.crouch + 48 + p.air, p.z));
    }
    const A = this.bladeAt('hero', e.b), B = this.bladeAt('enemy', e.b);
    if (!A || !B) return (e.pos = new THREE.Vector3(145, 130, 0));
    let best = 1e9, pos = new THREE.Vector3();
    const a = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i <= 16; i++) {
      a.lerpVectors(A.ts, A.tip, i / 16);
      for (let j = 0; j <= 16; j++) {
        c.lerpVectors(B.ts, B.tip, j / 16);
        const d = a.distanceToSquared(c);
        if (d < best) {
          best = d;
          pos.addVectors(a, c).multiplyScalar(0.5);
        }
      }
    }
    return (e.pos = pos);
  }

  impacts(beat) {
    let shake = 0, glitch = 0, flash = 0, lightning = 0;
    const list = [];
    for (const e of this.events) {
      const age = beat - e.b;
      if (e.lightning && age > -0.05 && age < 0.9) lightning = Math.max(lightning, (1 - Math.max(0, age) / 0.9) * (0.55 + 0.45 * Math.sign(Math.sin(this.time * 47))));
      if (!e.impact || age < -0.05 || age > 2) continue;
      const p = e.impact, a = Math.max(0, age);
      shake += p * Math.max(0, 1 - a / 0.9);
      glitch += p * Math.max(0, 1 - a / 0.7);
      flash += p * Math.max(0, 1 - a / 0.35);
      list.push({ e, pos: this.impactPos(e), age: a, power: p });
    }
    flash += (this.clickFlash || 0) * 0.3;
    return { shake: Math.min(1.2, shake), glitch: Math.min(0.8, glitch * 0.8), flash: Math.min(1, flash + lightning * 0.5), lightning, list };
  }

  trailFor(who, beat, pose) {
    if (pose.free < 0.6 || pose.vis < 0.5) return [];
    const out = [];
    let prev = this.bladeAt(who, beat);
    if (!prev) return out;
    const N = 14, step = 0.05;
    for (let k = 0; k < N; k++) {
      const cur = k ? this.bladeAt(who, beat - k * step) : prev;
      if (!cur) break;
      const move = k ? cur.tip.distanceTo(prev.tip) : 0;
      const i = k ? Math.min(1, move / 8) * (1 - k / N) * (move > 60 ? 0.6 : 1) : 0.8 * (out.length ? 1 : 0);
      out.push({ a: cur.ts.clone().lerp(cur.tip, 0.3), b: cur.tip.clone(), i });
      prev = cur;
    }
    if (out.length > 1) out[0].i = out[1].i;
    return out.some((s) => s.i > 0.05) ? out : [];
  }

  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.progress += (this.target - this.progress) * Math.min(1, dt * 10);
    if (Math.abs(this.target - this.progress) < 1e-5) this.progress = this.target;
    this.frame(this.progress * 100, dt);
  }

  frame(beat, dt) {
    const t = this.time;
    const S = evaluate(beat);
    const fx = S.fx, m = this.mouse;
    const k = Math.min(1, dt * 2.5);
    m.sx += ((m.active ? m.nx : 0) - m.sx) * k;
    m.sy += ((m.active ? m.ny : 0) - m.sy) * k;
    this.pan += (this.panT - this.pan) * Math.min(1, dt * 3);
    this.clickFlash = Math.max(0, (this.clickFlash || 0) - dt * 4);
    this.shared.uTime.value = t;

    // characters
    const hr = computeRig(S.hero, t);
    this.hero.update(hr, 1, t, fx.wind);
    const ev = S.enemy.vis > 0.01;
    this.enemy.root.visible = ev;
    if (ev) this.enemy.update(computeRig(S.enemy, t + 1.3), -1, t, fx.wind);
    this.hero.reveal.value = fx.heroAsm >= 1 ? 1.01 : clamp((fx.heroAsm - 0.3) / 0.7) * 1.01;
    this.enemy.reveal.value = fx.enemyAsm >= 1 ? 1.01 : clamp((fx.enemyAsm - 0.3) / 0.7) * 1.01;
    this.enemy.dis.value = fx.enemyDis > 0 ? fx.enemyDis * 1.05 : 0;
    this.enemy.disX.value = S.enemy.x;
    const cu = this.enemy.cut;
    cu.on.value = fx.cut > 0.01 ? 1 : 0;
    if (cu.on.value) {
      const ex = S.enemy.x;
      const p0 = new THREE.Vector3(ex - 56, 188, 0), p1 = new THREE.Vector3(ex + 54, 26, 0);
      const d = p1.clone().sub(p0).normalize();
      cu.p.value.copy(p0);
      cu.n.value.set(-d.y, d.x, 0);
      if (cu.n.value.y < 0) cu.n.value.negate();
      cu.off.value.copy(d).multiplyScalar(fx.cut * (6 + fx.enemyDis * 26));
    }

    // camera
    const imp = this.impacts(beat);
    const c = S.cam;
    const az = fx.az + m.sx * 0.16 + this.pan + Math.sin(t * 0.21) * 0.01;
    const el = fx.el + 0.14 - m.sy * 0.06 + Math.sin(t * 0.17) * 0.005;
    const D = 800 / c.z;
    this.camTarget.set(c.x, -c.y, 0);
    const cam = this.camera;
    cam.position.set(c.x + Math.sin(az) * Math.cos(el) * D, -c.y + Math.sin(el) * D, Math.cos(az) * Math.cos(el) * D);
    cam.lookAt(this.camTarget);
    const amp = imp.shake * 5 + (fx.speed > 0.5 ? 1 : 0);
    cam.position.x += (noise1(t * 38) - 0.5) * 2 * amp;
    cam.position.y += (noise1(t * 41 + 7) - 0.5) * 2 * amp;
    cam.updateMatrixWorld();
    this.shared.uCam.value.copy(cam.position);

    // cursor in world (plane through the duel)
    const mw = m.active ? this.worldAt(m.x, m.y) : null;
    if (mw) this.mouseW.copy(mw);
    else this.mouseW.set(9999, 0, 0);

    // impact lighting / mood
    let best = null;
    for (const im of imp.list) if (!best || im.power * (1 - im.age / 1.2) > best.power * (1 - best.age / 1.2)) best = im;
    this.shared.uHit.value = best ? Math.max(0, 1 - best.age / 1.2) * best.power : 0;
    if (best) this.shared.uHitP.value.copy(best.pos);
    this.shared.uFlash.value = imp.flash * 0.5;
    this.shared.uRed.value = fx.moonRed * 0.45;

    const f1 = new THREE.Vector3(S.hero.x, 0, S.hero.z), f2 = ev ? new THREE.Vector3(S.enemy.x, 0, S.enemy.z) : new THREE.Vector3(9999, 0, 0);
    this.world.update(t, fx, imp.shake, this.mouseW, f1, f2, this.camTarget, imp.lightning, this.shared.uCell.value);

    const heroChest = new THREE.Vector3(S.hero.x, 120, S.hero.z);
    this.fx.update(dt, t, S, {
      mouseW: this.mouseW, target: this.camTarget, impacts: imp.list, heroChest, camera: cam,
      trails: [this.trailFor('hero', beat, S.hero), ev && fx.enemyDis < 0.05 && fx.enemyAsm > 0.95 ? this.trailFor('enemy', beat, S.enemy) : []],
    });

    // ASCII title / credit overlay
    const text = (key, big, small, a) =>
      this.overlay.show(key, (g, w, h) => {
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const s = Math.min(h * 0.24, (w * 0.9) / (big.length * 0.72));
        g.font = `900 ${s}px "Arial Black","Helvetica Neue",Arial,sans-serif`;
        g.fillText(big, w / 2, h * 0.3);
        if (small) {
          g.font = `700 ${s * 0.3}px Menlo,Consolas,monospace`;
          g.fillText(small, w / 2, h * 0.3 + s * 0.78);
        }
      }, [1, 1, 1], a);
    if (fx.title > 0.01) text('title', 'SAMURAI', 'A N   A S C I I   F I L M', fx.title);
    else this.overlay.show('credit3', (g, w, h) => {
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const s1 = Math.min(h * 0.15, (w * 0.8) / (8 * 0.72));
      const s2 = Math.min(h * 0.27, (w * 0.86) / (5 * 0.74));
      g.font = `900 ${s1}px "Arial Black","Helvetica Neue",Arial,sans-serif`;
      g.fillText('BUILT BY', w / 2, h * 0.2);
      g.font = `900 ${s2}px "Arial Black","Helvetica Neue",Arial,sans-serif`;
      g.fillText('SAGAR', w / 2, h * 0.2 + s1 * 0.62 + s2 * 0.6);
    }, [1, 1, 1], fx.credit);

    // post
    this.postU.uGlitch.value = imp.glitch;
    this.postU.uFlash.value = imp.flash;
    this.postU.uSpeed.value = fx.speed;
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.render(this.scene, cam);
    r.setRenderTarget(null);
    r.render(this.postScene, this.postCam);

    this.triggers(beat, S, imp);
    this.updateHud(beat, S);
    this.lastBeat = beat;
  }

  triggers(beat, S) {
    const lb = this.lastBeat;
    if (beat !== lb && Math.abs(beat - lb) < 6) {
      const fwd = beat > lb;
      for (const e of this.events) {
        if (!((lb < e.b && beat >= e.b) || (lb > e.b && beat <= e.b))) continue;
        if (e.s) this.audio?.play(e.s, fwd ? 1 : 0.55);
        if (e.impact) this.fx.burst(this.impactPos(e), e.impact, 130);
      }
    }
    for (const who of ['hero', 'enemy']) {
      const p = S[who];
      const st = Math.floor(p.x / 36);
      if (p.walk > 0.3 && st !== this.steps[who]) this.audio?.play('step', who === 'hero' ? 0.8 : 0.6);
      this.steps[who] = st;
    }
    this.audio?.setEnv(S.fx.rain, S.fx.wind, S.fx.battle);
  }

  updateHud(beat, S) {
    let idx = 0;
    for (let i = 0; i < SCENES.length; i++) if (beat >= SCENES[i].b - 0.001) idx = i;
    if (idx !== this.sceneIdx) {
      this.sceneIdx = idx;
      this.opts.onScene?.(idx);
    }
    const n = 24, f = Math.round((beat / 100) * n);
    const bar = '[' + '#'.repeat(f) + '.'.repeat(n - f) + '] ' + String(Math.round(beat)).padStart(3, '0') + '%';
    if (bar !== this.hud.bar && this.opts.bar) this.opts.bar.textContent = this.hud.bar = bar;
    const bars = S.fx.bars.toFixed(3);
    if (bars !== this.hud.bars) document.documentElement.style.setProperty('--bars', (this.hud.bars = bars));
    const started = beat > 0.25;
    if (started !== this.hud.started) this.opts.onStart?.((this.hud.started = started));
    const end = beat > 98.2;
    if (end !== this.hud.end) this.opts.onEnd?.((this.hud.end = end));
  }
}
