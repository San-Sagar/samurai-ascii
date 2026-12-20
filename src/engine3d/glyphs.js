// Glyph atlas: one row of characters sorted by ink coverage, so a brightness
// value 0..1 maps straight to a glyph index (sparse "." → dense "@").
import * as THREE from 'three';

const CHARS = ".,'`:;-~=+*!ilI1tfjrxnuvczXYUJCLQ0OZmwqpdbkhao#MW&8%B@$7?<>/\\|(){}[]^23456789AEFGHKNPRSTVgsye";
const FONT = '700 44px "JetBrains Mono","SF Mono",Menlo,Consolas,"Courier New",monospace';

export function makeAtlas() {
  const cw = 32, ch = 52;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.font = FONT;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const uniq = [...new Set(CHARS)];
  const cov = uniq.map((chr) => {
    x.clearRect(0, 0, cw, ch);
    x.fillStyle = '#fff';
    x.fillText(chr, cw / 2, ch / 2 + 2);
    const d = x.getImageData(0, 0, cw, ch).data;
    let s = 0;
    for (let i = 3; i < d.length; i += 4) s += d[i];
    return { chr, s };
  });
  cov.sort((a, b) => a.s - b.s);
  const list = cov.map((o) => o.chr);
  const N = list.length;
  const a = document.createElement('canvas');
  a.width = cw * N;
  a.height = ch;
  const ax = a.getContext('2d');
  ax.fillStyle = '#000';
  ax.fillRect(0, 0, a.width, ch);
  ax.font = FONT;
  ax.textAlign = 'center';
  ax.textBaseline = 'middle';
  ax.fillStyle = '#fff';
  list.forEach((chr, i) => ax.fillText(chr, i * cw + cw / 2, ch / 2 + 2));
  const tex = new THREE.CanvasTexture(a);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  const idx = (chr) => Math.max(0, list.indexOf(chr));
  return { tex, count: N, list, idx };
}
