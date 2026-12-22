// Generates the app icons with no dependencies: tiny PNG encoder + ICO writer.
// Run: node src-tauri/scripts/gen-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'icons');
mkdirSync(outDir, { recursive: true });

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// Shape helpers in normalized [0,1] coordinates
function sdRoundRect(px, py, half, radius) {
  const qx = Math.abs(px) - half + radius;
  const qy = Math.abs(py) - half + radius;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}
function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];

function render(size) {
  const buf = Buffer.alloc(size * size * 4);
  const S = 4; // supersampling
  const amber = [255, 184, 107];
  const coral = [255, 107, 74];
  const bg = [11, 12, 15];
  const white = [255, 255, 255];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const u = (x + (sx + 0.5) / S) / size * 2 - 1; // -1..1
          const v = (y + (sy + 0.5) / S) / size * 2 - 1;
          // rounded square background
          let col = [0, 0, 0];
          let alpha = 0;
          const rectD = sdRoundRect(u, v, 0.96, 0.42);
          if (rectD <= 0.02) {
            alpha = clamp01((0.02 - rectD) * 60);
            const glow = clamp01(1 - Math.hypot(u + 0.25, v + 0.35) * 0.9);
            col = mix(bg, [26, 30, 42], glow * 0.7);
          }
          // ring
          const dc = Math.hypot(u, v);
          const ring = Math.abs(dc - 0.6) - 0.062;
          if (ring <= 0.015) {
            const ra = clamp01((0.015 - ring) * 70) * alpha;
            const t = clamp01((u + v + 0.85) / 1.7);
            const rc = mix(amber, coral, t);
            col = mix(col, rc, ra);
          }
          // hands (white)
          const dMin = distToSegment(u, v, 0, 0, 0, -0.4);
          const dHr = distToSegment(u, v, 0, 0, 0.26, 0.16);
          const hand = Math.min(dMin - 0.05, dHr - 0.058);
          if (hand <= 0.012) {
            const ha = clamp01((0.012 - hand) * 80) * alpha;
            col = mix(col, white, ha);
          }
          // center dot
          if (dc <= 0.085) col = mix(col, amber, clamp01((0.085 - dc) * 90) * alpha);
          // premultiplied accumulation
          r += col[0] * alpha;
          g += col[1] * alpha;
          b += col[2] * alpha;
          a += alpha;
        }
      }
      const n = S * S;
      const alpha = a / n;
      const i = (y * size + x) * 4;
      buf[i] = alpha > 0 ? Math.round(r / a) : 0;
      buf[i + 1] = alpha > 0 ? Math.round(g / a) : 0;
      buf[i + 2] = alpha > 0 ? Math.round(b / a) : 0;
      buf[i + 3] = Math.round(alpha * 255);
    }
  }
  return encodePng(size, size, buf);
}

const png32 = render(32);
const png128 = render(128);
const png256 = render(256);
writeFileSync(join(outDir, '32x32.png'), png32);
writeFileSync(join(outDir, '128x128.png'), png128);
writeFileSync(join(outDir, '128x128@2x.png'), png256);
writeFileSync(join(outDir, 'icon.png'), png256);

function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, data } of images) {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e[2] = 0;
    e[3] = 0;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}
writeFileSync(join(outDir, 'icon.ico'), ico([{ size: 32, data: png32 }, { size: 256, data: png256 }]));
console.log('Icons written to', outDir);
