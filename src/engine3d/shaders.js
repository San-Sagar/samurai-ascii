// ─────────────────────────────────────────────────────────────────────────────
// Glyph shaders. Surfaces are tiled with character cells in UV space, so rows
// of glyphs wrap around limbs, plates and folds. Lighting picks each cell's
// glyph (density) and brightness; gaps between glyphs stay black.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';

const HASH = `float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`;

const surfVert = /* glsl */ `
uniform float uCutOn; uniform vec3 uCutP; uniform vec3 uCutN; uniform vec3 uCutOff;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  if (uCutOn > 0.5 && dot(w.xyz - uCutP, uCutN) > 0.0) w.xyz += uCutOff;
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const surfFrag = /* glsl */ `
uniform sampler2D uAtlas; uniform float uCount; uniform vec2 uRep;
uniform vec3 uTint; uniform vec3 uAccent; uniform float uAccentRows;
uniform float uBright; uniform float uEmis; uniform float uAmb;
uniform vec3 uLight; uniform vec3 uCam; uniform float uTime; uniform float uSeed;
uniform float uReveal; uniform float uDis; uniform float uDisX;
uniform vec3 uHitP; uniform float uHit; uniform float uFlash; uniform float uRed; uniform float uFlick; uniform float uFade; uniform float uHaze;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
${HASH}
void main() {
  if (uFade < 0.003) discard;
  vec2 g = vUv * uRep;
  vec2 c = floor(g);
  vec2 f = fract(g);
  float h = h21(c + uSeed);
  if (h > uReveal) discard;
  if (uDis > 0.0) {
    float order = h * 0.6 + clamp((uDisX - vW.x) / 140.0 + 0.5, 0.0, 1.0) * 0.4;
    if (order < uDis) discard;
  }
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(uCam - vW);
  float dif = max(dot(n, uLight), 0.0);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float L = (uAmb + dif * 0.78 + rim * 0.6) * uBright + uEmis;
  float fl = step(1.0 - uFlick, h21(c + floor(uTime * 7.0 + uSeed)));
  float idx = floor(clamp(L + (h - 0.5) * 0.16, 0.0, 0.999) * uCount);
  idx = mod(idx + fl * 9.0, uCount);
  float px = 1.0 / max(max(fwidth(g.x), fwidth(g.y)), 1e-4);
  float m = texture2D(uAtlas, vec2((idx + 0.06 + f.x * 0.88) / uCount, 0.04 + f.y * 0.92)).r;
  m = mix(0.3 * smoothstep(0.05, 0.5, L), m, smoothstep(2.5, 5.0, px));
  vec3 tint = uTint;
  if (uAccentRows > 0.5 && mod(c.y, uAccentRows) < 1.0) tint = uAccent;
  float hd = length(vW - uHitP);
  float hit = uHit * exp(-hd * hd / 2600.0);
  vec3 col = tint * min(L, 1.6) * m * 1.2;
  col += vec3(1.0, 0.45, 0.12) * hit * m * 1.3;
  col = mix(col, col * vec3(1.25, 0.45, 0.45), uRed * 0.55);
  col += uFlash * m * 0.5;
  col += tint * 0.018;
  float hz = smoothstep(700.0, 3800.0, length(uCam - vW)) * uHaze;
  col = mix(col, col * 0.32 + vec3(0.02, 0.024, 0.032), hz);
  gl_FragColor = vec4(col * uFade, 1.0);
}`;

export function glyphMaterial(shared, o = {}) {
  const u = {
    uAtlas: shared.uAtlas, uCount: shared.uCount, uLight: shared.uLight, uCam: shared.uCam,
    uTime: shared.uTime, uHitP: shared.uHitP, uHit: shared.uHit, uFlash: shared.uFlash, uRed: o.red || shared.uRed,
    uRep: { value: new THREE.Vector2(...(o.rep || [10, 10])) },
    uTint: { value: new THREE.Color(...(o.tint || [1, 1, 1])) },
    uAccent: { value: new THREE.Color(...(o.accent || [1, 0.15, 0.15])) },
    uAccentRows: { value: o.accentRows || 0 },
    uBright: { value: o.bright ?? 1 },
    uEmis: { value: o.emis ?? 0 },
    uAmb: { value: o.amb ?? 0.16 },
    uSeed: { value: o.seed ?? Math.random() * 97 },
    uFlick: { value: o.flick ?? 0.012 },
    uFade: o.fade || { value: 1 },
    uHaze: { value: o.haze ?? 1 },
    uReveal: o.reveal || { value: 1.01 },
    uDis: o.dis || { value: 0 },
    uDisX: o.disX || { value: 0 },
    uCutOn: o.cut ? o.cut.on : { value: 0 },
    uCutP: o.cut ? o.cut.p : { value: new THREE.Vector3() },
    uCutN: o.cut ? o.cut.n : { value: new THREE.Vector3(0, 1, 0) },
    uCutOff: o.cut ? o.cut.off : { value: new THREE.Vector3() },
  };
  return new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: surfVert,
    fragmentShader: surfFrag,
    side: o.side ?? THREE.FrontSide,
  });
}

// ── glyph point sprites (particles, leaves, sparks, assembly) ────────────────
const ptVert = /* glsl */ `
attribute float aGlyph; attribute vec3 aColor; attribute float aSize;
uniform float uScale;
varying float vGlyph; varying vec3 vColor;
void main() {
  vGlyph = aGlyph; vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(1.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const ptFrag = /* glsl */ `
uniform sampler2D uAtlas; uniform float uCount;
varying float vGlyph; varying vec3 vColor;
void main() {
  vec2 p = gl_PointCoord;
  float x = (p.x - 0.2) / 0.6;
  if (x < 0.0 || x > 1.0) discard;
  float m = texture2D(uAtlas, vec2((vGlyph + 0.06 + x * 0.88) / uCount, 0.04 + (1.0 - p.y) * 0.92)).r;
  if (m < 0.05) discard;
  gl_FragColor = vec4(vColor * m, 1.0);
}`;

export class GlyphPoints {
  constructor(shared, cap, additive = false) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.gly = new Float32Array(cap);
    this.siz = new Float32Array(cap);
    const geo = new THREE.BufferGeometry();
    this.attrs = {
      position: new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage),
      aColor: new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage),
      aGlyph: new THREE.BufferAttribute(this.gly, 1).setUsage(THREE.DynamicDrawUsage),
      aSize: new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage),
    };
    for (const k in this.attrs) geo.setAttribute(k, this.attrs[k]);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uAtlas: shared.uAtlas, uCount: shared.uCount, uScale: shared.uPtScale },
      vertexShader: ptVert,
      fragmentShader: ptFrag,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.obj = new THREE.Points(geo, this.mat);
    this.obj.frustumCulled = false;
    this.n = 0;
  }
  begin() {
    this.n = 0;
  }
  push(x, y, z, r, g, b, glyph, size) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.gly[i] = glyph;
    this.siz[i] = size;
  }
  end() {
    this.obj.geometry.setDrawRange(0, this.n);
    for (const k in this.attrs) this.attrs[k].needsUpdate = true;
  }
}

// ── additive glyph ribbons (sword trails, shock rings) ───────────────────────
const fxVert = /* glsl */ `
attribute float aI;
varying vec2 vUv; varying float vI;
void main() { vUv = uv; vI = aI; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const fxFrag = /* glsl */ `
uniform sampler2D uAtlas; uniform float uCount; uniform vec2 uRep; uniform vec3 uCore; uniform vec3 uEdge; uniform float uAlpha; uniform float uTime;
varying vec2 vUv; varying float vI;
${HASH}
void main() {
  vec2 g = vUv * uRep; vec2 c = floor(g); vec2 f = fract(g);
  float h = h21(c + floor(uTime * 12.0));
  float L = clamp(vI * uAlpha, 0.0, 1.0);
  if (h > L * 1.3 + 0.1) discard;
  float idx = floor(clamp(L * 0.8 + h * 0.3, 0.0, 0.999) * uCount);
  float m = texture2D(uAtlas, vec2((idx + 0.06 + f.x * 0.88) / uCount, 0.04 + f.y * 0.92)).r;
  vec3 col = mix(uEdge, uCore, smoothstep(0.55, 1.0, L));
  gl_FragColor = vec4(col * m * L * 1.6, 1.0);
}`;
export function fxMaterial(shared, rep, core, edge) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: shared.uAtlas, uCount: shared.uCount, uTime: shared.uTime,
      uRep: { value: new THREE.Vector2(...rep) },
      uCore: { value: new THREE.Color(...core) },
      uEdge: { value: new THREE.Color(...edge) },
      uAlpha: { value: 1 },
    },
    vertexShader: fxVert,
    fragmentShader: fxFrag,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

// ── screen-grid ASCII of a texture (water reflection, kanji, title) ──────────
export const gridFrag = (sampleExpr, colorExpr) => /* glsl */ `
uniform sampler2D uAtlas; uniform float uCount; uniform float uCell; uniform float uTime;
${HASH}
float glyphCell(float L, vec2 f, vec2 c) {
  float idx = floor(clamp(L + (h21(c) - 0.5) * 0.08, 0.0, 0.999) * uCount);
  return texture2D(uAtlas, vec2((idx + 0.06 + f.x * 0.88) / uCount, 0.04 + f.y * 0.92)).r;
}
${sampleExpr}
void main() {
  vec2 cs = vec2(uCell * 0.6, uCell);
  vec2 q = gl_FragCoord.xy / cs;
  vec2 c = floor(q); vec2 f = fract(q);
  vec2 dc = (c + 0.5) * cs - gl_FragCoord.xy;
  ${colorExpr}
}`;
